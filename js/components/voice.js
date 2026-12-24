/* Subtitle Studio Pro — components/voice.js
   Uzbek voice over the film: one recording per line, from ElevenLabs (with the
   user's own key, sent to api.elevenlabs.io only), from a file, or from the
   microphone. Recordings stay in this browser. The film's own sound is lowered
   while a line is spoken; the cutter can write the mix into the clip. */
"use strict";
SSP.voice = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const API = "https://api.elevenlabs.io/v1/";
  const FAST = 1.12;                                   // up to this much overlong is hardly noticed

  /* ---------------- Recordings: one record per line ---------------- */
  let meta = {}, pid = null, busy = null, on = false;  // meta: cue id → { dur, src, text, voice }
  const key = id => `voice:${pid}:${id}`;
  const keepMeta = () => SSP.db.kvSet("voice:" + pid, meta);
  async function load(p) {
    stopPreview(); pid = p.id; meta = {};
    const m = await SSP.db.kvGet("voice:" + p.id).catch(() => null);
    if (pid === p.id) { meta = m || {}; SSP.bus.emit("voice:change"); }
  }
  async function put(id, blob, info) {
    const at = pid, dur = (await decode(blob)).duration;
    if (pid !== at) return;
    await SSP.db.kvSet(key(id), blob);
    meta[id] = { dur, ...info }; urls.delete(id);
    await keepMeta(); SSP.bus.emit("voice:change");
  }
  async function drop(id) { delete meta[id]; urls.delete(id); await SSP.db.kvDel(key(id)); await keepMeta(); SSP.bus.emit("voice:change"); }
  const forget = async p => { const m = await SSP.db.kvGet("voice:" + p).catch(() => null); for (const id of Object.keys(m || {})) SSP.db.kvDel(`voice:${p}:${id}`); SSP.db.kvDel("voice:" + p); };

  /* ---------------- Audio helpers ---------------- */
  const decode = async (blob, rate = 44100) => new OfflineAudioContext(1, 1, rate).decodeAudioData(await blob.arrayBuffer());
  function mono(b) {
    const out = new Float32Array(b.length);
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / b.numberOfChannels; }
    return out;
  }
  function wav(data, rate) {
    const v = new DataView(new ArrayBuffer(44 + data.length * 2)), s = (o, x) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    s(0, "RIFF"); v.setUint32(4, 36 + data.length * 2, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, data.length * 2, true);
    for (let i = 0; i < data.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 32767, true);
    return new Blob([v.buffer], { type: "audio/wav" });
  }
  /** Loud stretches of a recording as [from, to] in frames of 10 ms. */
  function spoken(data, rate) {
    const step = Math.round(rate / 100), n = Math.floor(data.length / step), rms = new Float32Array(n);
    for (let i = 0; i < n; i++) { let e = 0; for (let k = i * step; k < (i + 1) * step; k++) e += data[k] * data[k]; rms[i] = Math.sqrt(e / step); }
    const peak = rms.reduce((a, b) => Math.max(a, b), 0), limit = Math.max(peak * 0.04, 0.0015), out = [];
    for (let i = 0; i < n; i++) if (rms[i] > limit) { const l = out[out.length - 1]; l && i - l[1] < 12 ? l[1] = i : out.push([i, i]); }
    return { parts: out, step };
  }
  /** Cut one long recording into n lines at its n − 1 longest pauses. */
  function split(data, rate, n) {
    const { parts, step } = spoken(data, rate);
    if (parts.length < n || !n) return null;
    const cuts = parts.slice(1).map((p, i) => ({ i: i + 1, gap: p[0] - parts[i][1] })).sort((a, b) => b.gap - a.gap).slice(0, n - 1).map(x => x.i).sort((a, b) => a - b);
    const from = [0, ...cuts], pad = 5;
    return from.map((f, k) => { const a = parts[f][0], b = parts[(from[k + 1] ?? parts.length) - 1][1]; return data.slice(Math.max(0, a - pad) * step, (b + pad + 3) * step); });
  }

  /* ---------------- Which lines ---------------- */
  function scope() {
    const w = $("#voScope").value;
    if (w === "picked") return SSP.picks.subs();
    if (w === "clip") { const r = SSP.cutter.range; return r ? SSP.model.all().filter(s => s.start >= r.start - 0.05 && s.start < r.end) : []; }
    if (w === "done") return SSP.model.all().filter(s => meta[s.id]);
    return SSP.model.selected ? [SSP.model.selected] : [];
  }
  const say = s => SSP.cueText.part(s.text, "tr").replace(/<[^>]+>/g, "").replace(/\s*\n\s*/g, " ").replace(/^[-–—]\s*/, "").trim();
  function slot(s) { const n = SSP.model.all()[SSP.model.index(s.id) + 1]; return Math.max(s.end, Math.min(n ? n.start : Infinity, s.end + 1.5)) - s.start; }

  /* ---------------- ElevenLabs ---------------- */
  const KEY = "ssp-el-key", CFG = "ssp-el";
  const getKey = () => { try { return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || ""; } catch { return ""; } };
  function setKey(k, stay) { try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); if (k) (stay ? localStorage : sessionStorage).setItem(KEY, k); } catch (_) {} }
  const cfg = (() => { try { return JSON.parse(localStorage.getItem(CFG)) || {}; } catch { return {}; } })();
  cfg.voices ||= {}; cfg.duck ??= 0.15;
  const keepCfg = () => { try { localStorage.setItem(CFG, JSON.stringify(cfg)); } catch (_) {} };
  /* Uzbek voices of the public library; the API opens them on paid plans only */
  const LIBRARY = [["tQBN3grEhnGrrqn0n2Rw", "Samariddin (e)"], ["YY4lM0ZOtdbkftmYYnIQ", "Abdullox (e)"], ["AEQaBDmO9Yc9cZZjYgvW", "Umarbek (e)"], ["bDJQcOh7Vzvk2j8eRgfy", "Farrukh (e)"], ["nXdUXfIGcAbTyJ2kC04t", "Abror (e)"], ["Znb7CeSYbTJwksl1vVJz", "Guli (a)"], ["dQR1p9Ft6NUixxE7xn1l", "Dilzoda (a)"]];
  let mine = [], models = [], left = null;

  async function call(path, opt = {}) {
    let r;
    try { r = await fetch(API + path, { ...opt, headers: { "xi-api-key": getKey(), ...(opt.body && { "Content-Type": "application/json" }) } }); }
    catch (_) { throw new Error(t("vo_net")); }
    if (r.ok) return r;
    const d = (await r.json().catch(() => ({}))).detail || {}, code = d.status || d.code || "", msg = d.message || (typeof d === "string" ? d : "");
    if (r.status === 401 && !/quota|permission/.test(code + msg)) throw new Error(t("vo_badkey"));
    if (/quota/.test(code + msg)) throw new Error(t("vo_quota"));
    if (r.status === 402 || /free users|library voices|paid_plan/i.test(code + msg)) throw new Error(t("vo_paid"));
    throw new Error(`ElevenLabs ${r.status}: ${msg || code}`);
  }
  async function connect() {
    if (!getKey()) return;
    state("…");
    try {
      const v = await (await call("voices")).json();                 // proves the key works
      mine = (v.voices || []).map(x => [x.voice_id, x.name]);
      const m = await call("models").then(r => r.json()).catch(() => []);
      models = m.filter(x => x.can_do_text_to_speech && (x.languages || []).some(l => /^uzb?$/.test(l.language_id))).map(x => [x.model_id, x.name]);
      await credits(); state(t("vo_ready") + (left != null ? ` ${t("vo_left").replace("{n}", left.toLocaleString("fr-FR"))}` : ""));
    } catch (e) { mine = []; state(e.message, true); }
    render();
  }
  const credits = async () => { const s = await call("user/subscription").then(r => r.json()).catch(() => null); left = s ? s.character_limit - s.character_count : null; };
  function state(x, bad) { $("#voState").textContent = x; $("#voState").classList.toggle("bad", !!bad); }

  const voiceFor = s => cfg.voices[s.speaker || ""] || cfg.voices[""] || "";
  const upToDate = s => meta[s.id]?.src === "el" && meta[s.id].text === say(s) && meta[s.id].voice === voiceFor(s);
  const todo = () => scope().filter(s => say(s) && !upToDate(s));

  async function generate() {
    if (busy) { busy.stop = true; return; }
    const list = todo(); if (!list.length) return;
    if (list.some(s => !voiceFor(s))) { SSP.toast(t("vo_novoice"), "err"); return; }
    const chars = list.reduce((a, s) => a + say(s).length, 0);
    if (left != null && chars > left) { SSP.toast(t("vo_quota"), "err", 6000); return; }
    const run = busy = {}; let n = 0;
    for (const s of list) {
      if (run.stop) break;
      render(); state(`${n + 1} / ${list.length}`);
      try {
        const text = say(s), voice = voiceFor(s), model = $("#voModel").value || "eleven_v3";
        const r = await call(`text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, { method: "POST", body: JSON.stringify({ text, model_id: model }) });
        await put(s.id, await r.blob(), { src: "el", text, voice }); n++;
      } catch (e) { SSP.toast(e.message, "err", 8000); break; }      // never repeat: a second try could be charged again
    }
    busy = null; await credits();
    state(`${t("vo_made").replace("{n}", n)}${left != null ? " " + t("vo_left").replace("{n}", left.toLocaleString("fr-FR")) : ""}`); render();
  }

  /* ---------------- Files and microphone ---------------- */
  async function importFiles() {
    const files = await SSP.pickFile("audio/*,.mp3,.wav,.m4a,.ogg", true), rows = scope().filter(s => say(s));
    if (!files?.length) return;
    try {
      if (files.length === 1 && rows.length > 1) {
        const b = await decode(files[0]), parts = split(mono(b), b.sampleRate, rows.length);
        if (!parts) { SSP.toast(t("vo_nosplit").replace("{n}", rows.length), "err", 7000); return; }
        for (const [i, s] of rows.entries()) await put(s.id, wav(parts[i], b.sampleRate), { src: "file", text: say(s) });
        SSP.toast(t("vo_split").replace("{n}", rows.length), "ok", 6000);
      } else {
        let n = 0; const all = SSP.model.all();
        for (const [i, f] of files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).entries()) {
          const num = +(/^#?(\d+)/.exec(f.name)?.[1] || 0);
          const s = files.length === rows.length ? rows[i] : rows.find(x => SSP.model.index(x.id) + 1 === num) || all[num - 1];
          if (s) { await put(s.id, f, { src: "file", text: say(s) }); n++; }
        }
        SSP.toast(`${t("imported")}: ${n}`, n ? "ok" : "err", 5000);
      }
    } catch (e) { SSP.toast(`${t("vo_badfile")}: ${e.message}`, "err", 6000); }
    render();
  }
  async function record(s) {
    if (busy?.rec) { busy.rec.stop(); return; }
    if (busy) return;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (_) { SSP.toast(t("sh_denied"), "err", 5000); return; }
    try {
      stopPreview(); SSP.player.video.pause();
      const rec = new MediaRecorder(stream), parts = [], ended = new Promise(r => { rec.onstop = r; });
      rec.ondataavailable = e => parts.push(e.data); rec.start();
      busy = { rec, id: s.id }; const limit = setTimeout(() => rec.state !== "inactive" && rec.stop(), 60000);
      render(); await ended; clearTimeout(limit);
      const b = await decode(new Blob(parts, { type: rec.mimeType })), d = split(mono(b), b.sampleRate, 1);   // silence at both ends goes
      if (d) await put(s.id, wav(d[0], b.sampleRate), { src: "mic", text: say(s) }); else SSP.toast(t("vo_silent"), "err");
    } catch (e) { SSP.toast(e.message, "err", 5000); }
    stream.getTracks().forEach(x => x.stop()); busy = null; render();
  }
  async function copyLines() {
    const text = scope().filter(s => say(s)).map(s => `${SSP.model.index(s.id) + 1} | ${s.speaker || "—"} | ${say(s)}`).join("\n");
    try { await navigator.clipboard.writeText(text); SSP.toast(t("copied"), "ok"); } catch (e) { SSP.toast(e.message, "err"); }
  }

  /* ---------------- Hearing it with the film ---------------- */
  const urls = new Map();
  async function url(id) {
    if (!urls.has(id)) { const b = await SSP.db.kvGet(key(id)); if (!b) return null; urls.set(id, URL.createObjectURL(b)); }
    return urls.get(id);
  }
  let audio = null, playing = null, volume = null, last = -1;
  function hush() { audio?.pause(); audio = null; playing = null; if (volume != null) { SSP.player.video.volume = volume; volume = null; } }
  async function speak(s, offset = 0) {
    hush(); playing = s.id;
    const u = await url(s.id); if (!u || playing !== s.id) return;
    const v = SSP.player.video, a = audio = new Audio(u);
    a.volume = v.muted ? 0 : Math.max(v.volume, 0.3); a.playbackRate = v.playbackRate; if (offset > 0.05) a.currentTime = offset;
    volume = v.volume; v.volume = volume * cfg.duck;
    a.onended = a.onerror = () => { if (audio === a) hush(); };
    a.play().catch(hush);
  }
  function tick(time) {
    if (!on || SSP.player.video.paused) return;
    const s = SSP.model.all().find(x => meta[x.id] && time >= x.start && time < x.start + Math.min(meta[x.id].dur, x.end - x.start + 1));
    const jumped = Math.abs(time - last) > 0.7; last = time;
    if (s && (playing !== s.id && (jumped || time - s.start < 0.7) || jumped)) speak(s, time - s.start);
    else if (!s && jumped) hush();
  }
  function setOn(x) { on = x; $("#voOn").checked = x; if (!x) hush(); }
  function stopPreview() { hush(); }
  async function listen(s) { const u = await url(s.id); if (!u) return; hush(); audio = new Audio(u); audio.play().catch(() => {}); }
  function preview() {
    const s = scope().find(x => meta[x.id]); if (!s) { SSP.toast(t("vo_none"), "err"); return; }
    if (!SSP.player.duration) { SSP.toast(t("asr_no_video"), "err"); return; }
    setOn(true); SSP.nav.jump(() => { close(); SSP.model.select(s.id, false); SSP.player.seek(Math.max(0, s.start - 0.3)); }); last = -1; SSP.player.video.play().catch(() => {});
  }

  /* ---------------- Mixing into a clip ---------------- */
  /** Spoken lines inside [a, b): [{ at, data }] at the given rate, or null. */
  async function lines(a, b, rate) {
    const out = [];
    for (const s of SSP.model.all()) if (meta[s.id] && s.start < b && s.start + meta[s.id].dur > a) {
      const blob = await SSP.db.kvGet(key(s.id)); if (blob) out.push({ at: Math.round((s.start - a) * rate), data: mono(await decode(blob, rate)) });
    }
    return out.length ? out : null;
  }
  /** Adds the lines to one block of film sound (one Float32Array per channel). */
  function mix(planes, from, list, rate, duck = cfg.duck) {
    const n = planes[0].length, fade = rate * 0.08, live = list.filter(l => l.at - fade < from + n && l.at + l.data.length + fade > from);
    if (!live.length) return;
    for (let i = 0; i < n; i++) {
      const p = from + i; let near = 0, v = 0;
      for (const l of live) {
        const k = p - l.at; if (k >= 0 && k < l.data.length) { near = 1; v += l.data[k]; }
        else near = Math.max(near, 1 - (k < 0 ? -k : k - l.data.length + 1) / fade);
      }
      const g = 1 - (1 - duck) * Math.max(0, near);
      for (const c of planes) c[i] = Math.max(-1, Math.min(1, c[i] * g + v));
    }
  }

  /* ---------------- Window ---------------- */
  const opts = (node, list, value) => { node.replaceChildren(...list.map(([v, x]) => el("option", { value: v, text: x }))); node.value = value; if (node.selectedIndex < 0) node.selectedIndex = 0; };
  function render() {
    if ($("#voModal").classList.contains("hidden")) return;
    const rows = scope(), has = !!getKey(), ready = has && mine.length > 0;
    $("#voKeyRow").classList.toggle("hidden", has); $("#voForget").classList.toggle("hidden", !has); $("#voEl").classList.toggle("hidden", !ready);
    if (ready) {
      opts($("#voModel"), models.length ? models : [["eleven_v3", "Eleven v3"]], cfg.model || models[0]?.[0]);
      const names = [...new Set(rows.map(s => s.speaker || ""))].sort((a, b) => !a - !b);
      $("#voCast").replaceChildren(...(names.includes("") ? names : [...names, ""]).map(n => {
        const s = el("select", { "aria-label": n || t("vo_other"), onchange: e => { cfg.voices[n] = e.target.value; keepCfg(); render(); } });
        s.append(el("option", { value: "", text: "—" }), el("optgroup", { label: t("vo_mine") }, mine.map(([v, x]) => el("option", { value: v, text: x }))), el("optgroup", { label: t("vo_library") }, LIBRARY.map(([v, x]) => el("option", { value: v, text: x }))));
        s.value = cfg.voices[n] || ""; return el("label", { class: "check" }, [el("span", { text: n || t("vo_other") }), s]);
      }));
      const todoList = todo(); $("#btnVoMake").disabled = !busy && !todoList.length;
      $("#btnVoMake").textContent = busy && !busy.rec ? "■ " + t("cancel") : t("vo_make").replace("{n}", todoList.length).replace("{c}", todoList.reduce((a, s) => a + say(s).length, 0));
    }
    $("#btnVoImport").disabled = $("#btnVoCopy").disabled = !rows.length; $("#btnVoPlay").disabled = !rows.some(s => meta[s.id]);
    const many = rows.filter(s => say(s)).length; $("#voHint").textContent = !rows.length ? t("vo_pick") : many > 1 ? t("vo_onefile").replace("{n}", many) : "";
    $("#voList").replaceChildren(...rows.slice(0, 300).map(s => {
      const m = meta[s.id], room = slot(s), long = m && m.dur > room * FAST, rec = busy?.rec && busy.id === s.id, old = m && m.text !== say(s);
      return el("div", { class: "item vo" }, [
        el("span", { class: "meta", text: `#${SSP.model.index(s.id) + 1}\n${SSP.time.fmt(s.start).slice(0, 8)}` }),
        el("div", { class: "grow" }, [el("div", { text: (s.speaker ? s.speaker + ": " : "") + say(s) }),
          el("small", { class: long || old ? "warn" : "muted", text: m ? `${t("vo_" + m.src)} · ${m.dur.toFixed(1)} s / ${room.toFixed(1)} s${long ? " · " + t("vo_long") : ""}${old ? " · " + t("vo_old") : ""}` : `— / ${room.toFixed(1)} s` })]),
        ...(m ? [el("button", { class: "btn icon", "aria-label": t("vc_listen"), title: t("vc_listen"), text: "▶", onclick: () => listen(s) })] : []),
        el("button", { class: "btn" + (rec ? " danger" : " outline"), ...(busy && !rec && { disabled: "" }), text: rec ? "■ " + t("sh_stop") : "● " + t("vo_rec"), onclick: () => record(s) }),
        ...(m ? [el("button", { class: "btn icon", "aria-label": t("delete_sub"), text: "✕", onclick: async () => { const b = await SSP.db.kvGet(key(s.id)); await drop(s.id); SSP.toastAction(t("hs_deleted"), t("undo"), async () => { await SSP.db.kvSet(key(s.id), b); meta[s.id] = m; await keepMeta(); render(); }); } })] : [])
      ]);
    }));
  }
  function open() {
    $("#voModal").classList.remove("hidden");
    const s = $("#voScope"); if (!scope().length || s.value === "one") s.value = SSP.picks.size ? "picked" : SSP.cutter.range ? "clip" : "one";
    $("#voDuck").value = String(cfg.duck); $("#voOn").checked = on; render();
    if (getKey() && !mine.length) connect();
  }
  function close() { if (busy?.rec) busy.rec.stop(); $("#voModal").classList.add("hidden"); if (!on) hush(); }

  function init() {
    $("#voClose").addEventListener("click", close);
    $("#voModal").addEventListener("click", e => { if (e.target.id === "voModal") close(); });
    $("#voScope").addEventListener("change", render);
    const k = $("#voKey"), go = () => { const v = k.value.trim(); if (!v) return; setKey(v, $("#voStay").checked); k.value = ""; connect(); };
    k.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") go(); });
    $("#btnVoKey").addEventListener("click", go);
    $("#voForget").addEventListener("click", () => { setKey(""); mine = []; left = null; state(""); render(); });
    $("#voModel").addEventListener("change", e => { cfg.model = e.target.value; keepCfg(); });
    $("#voDuck").addEventListener("change", e => { cfg.duck = +e.target.value; keepCfg(); });
    $("#voOn").addEventListener("change", e => setOn(e.target.checked));
    $("#btnVoMake").addEventListener("click", generate); $("#btnVoImport").addEventListener("click", importFiles);
    $("#btnVoCopy").addEventListener("click", copyLines); $("#btnVoPlay").addEventListener("click", preview);
    SSP.bus.on("project:open", load); SSP.bus.on("voice:change", render); SSP.bus.on("i18n:change", render);
    SSP.bus.on("player:time", tick); SSP.bus.on("player:playstate", p => { if (!p) { last = -1; if (playing) hush(); } });
    if (SSP.project.current) load(SSP.project.current);
  }
  return { init, open, put, split, mix, lines, forget, has: id => !!meta[id], get size() { return Object.keys(meta).length; } };
})();
