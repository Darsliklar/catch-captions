/* Subtitle Studio Pro — components/cutter.js
   Video cutter: mark a range, download it as MP4 (frame-accurate, re-encoded
   with the browser's own hardware codecs through Mediabunny), optionally with
   the subtitles burned in and/or a matching SRT that starts at 00:00.
   Sources whose picture or sound the browser cannot decode (e.g. AC-3 audio)
   go through FFmpeg.wasm first. The video never leaves the device. */
"use strict";
SSP.cutter = (() => {
  const $ = SSP.dom.$;
  const t = k => SSP.i18n.t(k);
  const LONG = 20 * 60;                 // the clip is built in memory: warn above this

  let start = null, end = null;
  let previewing = false;
  let clips = [];                       // [{ name, start, end }], saved with the project
  let job = null;                       // { cancelled, conversion, label }

  const isOpen = () => !$("#cutBar").classList.contains("hidden");
  const valid = () => start != null && end != null && end - start >= 0.05;

  /* ---------------- Subtitles of the clip ---------------- */
  /** Cues inside [a,b), shifted so the clip starts at 0. Pure. */
  function clipCues(subs, a, b) {
    const out = [];
    for (const s of subs) {
      const cs = Math.max(s.start, a) - a, ce = Math.min(s.end, b) - a;
      if (ce - cs >= 0.05 && s.text.trim()) out.push({ start: cs, end: ce, text: s.text });
    }
    return out;
  }

  /* ---------------- Burned-in text: drawn exactly as the overlay shows it ---------------- */
  function burner(cues) {
    let canvas, ctx;
    return sample => {
      const W = sample.displayWidth, H = sample.displayHeight;
      if (!canvas) { canvas = new OffscreenCanvas(W, H); ctx = canvas.getContext("2d", { alpha: false }); }
      sample.draw(ctx, 0, 0, W, H);
      const at = Math.max(0, sample.timestamp);
      const c = cues.find(q => at >= q.start - 0.001 && at < q.end);
      if (c) SSP.cueText.draw(ctx, W, H, c.text);
      return canvas;
    };
  }

  /* ---------------- The Uzbek voice over the film sound ---------------- */
  const RATE = 48000;
  function dubber(M, said) {
    return s => {
      const n = s.numberOfFrames, ch = s.numberOfChannels, all = new Float32Array(n * ch), planes = [];
      for (let c = 0; c < ch; c++) { const p = all.subarray(c * n, (c + 1) * n); s.copyTo(p, { planeIndex: c, format: "f32-planar" }); planes.push(p); }
      SSP.voice.mix(planes, Math.round(s.timestamp * s.sampleRate), said, s.sampleRate);
      return new M.AudioSample({ data: all, format: "f32-planar", numberOfChannels: ch, sampleRate: s.sampleRate, timestamp: s.timestamp });
    };
  }

  /* ---------------- Encoding ---------------- */
  class NeedsFFmpeg extends Error {}

  async function encode(j, source, a, b, cues, burn, said) {
    const M = await SSP.loadLib("js/vendor/mediabunny.min.js", "Mediabunny");
    if (!window.VideoEncoder) throw new NeedsFFmpeg("WebCodecs");
    const input = new M.Input({
      formats: M.ALL_FORMATS,
      source: source.file ? new M.BlobSource(source.file) : new M.UrlSource(source.url)
    });
    try {
      let v = null, au = null;
      try { v = await input.getPrimaryVideoTrack(); au = await input.getPrimaryAudioTrack(); }
      catch (e) { throw new NeedsFFmpeg(e.message); }
      if (!v || !(await v.canDecode()) || (au && !(await au.canDecode()))) throw new NeedsFFmpeg("codec");

      const output = new M.Output({ format: new M.Mp4OutputFormat(), target: new M.BufferTarget() });
      const video = { forceTranscode: true, quality: M.QUALITY_HIGH };
      if (await M.canEncodeVideo("avc")) video.codec = "avc";     // plays everywhere (PowerPoint, Telegram)
      if (burn && cues.length) video.process = burner(cues);
      const audio = { quality: M.QUALITY_HIGH };
      if (await M.canEncodeAudio("aac")) audio.codec = "aac";
      if (said) {
        if (!au) throw new Error(t("vo_nosound"));
        Object.assign(audio, { sampleRate: RATE, numberOfChannels: 2, forceTranscode: true, process: dubber(M, said) });
      }

      const conv = await M.Conversion.init({
        input, output, tracks: "primary", copy: false, showWarnings: false,
        trim: { start: a, end: b }, video, audio
      });
      if (!conv.isValid || (au && !conv.utilizedTracks.some(x => x.type === "audio"))) throw new NeedsFFmpeg("tracks");
      if (j.cancelled) throw new Error("cancelled");
      j.conversion = conv;
      conv.onProgress = p => { if (!j.cancelled) progress(p); };
      await conv.execute();
      return new Blob([output.target.buffer], { type: "video/mp4" });
    } finally { input.dispose?.(); }
  }

  /** Exact cut by FFmpeg.wasm. The file is mounted, not copied, so film-size sources work. */
  async function ffmpegClip(j, file, a, b) {
    SSP.toast(t("cut_ffmpeg"), "", 7000);
    const { ff } = await SSP.ffmpeg.get();
    if (j.cancelled) throw new Error("cancelled");
    const dir = "/cut", out = "cut.mp4";
    try { await ff.createDir(dir); } catch (_) {}
    // plain name inside the mount: film names contain characters FFmpeg may misread
    const plain = new File([file], "in." + (SSP.extname(file.name) || "bin"));
    await ff.mount("WORKERFS", { files: [plain] }, dir);
    try {
      const code = await ff.exec(["-ss", a.toFixed(3), "-i", `${dir}/${plain.name}`, "-t", (b - a).toFixed(3),
        "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "19",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2", "-b:a", "192k", "-sn", "-movflags", "+faststart", out]);
      if (code) throw new Error("FFmpeg " + code);
      const data = await ff.readFile(out);
      return new Blob([data], { type: "video/mp4" });
    } finally {
      await SSP.ffmpeg.rm(ff, [out]);
      try { await ff.unmount(dir); } catch (_) {}
    }
  }

  /** Returns { video: Blob, cues }. */
  async function cut(j, a, b, burn, dub) {
    const cues = clipCues(SSP.model.all(), a, b);
    const source = SSP.player.source;
    const said = dub ? await SSP.voice.lines(a, b, RATE) : null;
    try {
      return { video: await encode(j, source, a, b, cues, burn, said), cues };
    } catch (e) {
      if (!(e instanceof NeedsFFmpeg) || j.cancelled || !source.file) throw e;
      const clip = await ffmpegClip(j, source.file, a, b);
      if (j.cancelled) throw new Error("cancelled");
      if (!(burn && cues.length) && !said) return { video: clip, cues };
      return { video: await encode(j, { file: clip }, 0, b - a, cues, burn, said), cues };
    }
  }

  /* ---------------- UI ---------------- */
  function progress(p) {
    const pct = Math.round(SSP.time.clamp(p || 0, 0, 1) * 100);
    $("#cutProgress").value = pct;
    $("#cutPct").textContent = (job?.label || "") + pct + "%";
  }

  function render() {
    for (const [id, v] of [["#cutStart", start], ["#cutEnd", end]]) {
      const n = $(id);
      if (n !== document.activeElement) n.value = v == null ? "" : SSP.time.fmt(v);
      n.classList.toggle("invalid", start != null && end != null && !valid());
    }
    $("#cutDur").textContent = valid() ? SSP.time.fmt(end - start) : "—";
    const n = valid() ? clipCues(SSP.model.all(), start, end).length : 0;
    $("#cutCount").textContent = n ? t("cut_cues").replace("{n}", n) : "";
    const ready = valid() && SSP.player.duration > 0;
    $("#btnCutRun").disabled = !ready || !!job;
    $("#btnCutPreview").disabled = !ready;
    $("#btnCutCancel").classList.toggle("hidden", !job);
    $("#cutBusy").classList.toggle("hidden", !job);
    $("#btnCutAdd").disabled = !valid();
    $("#btnCutAll").disabled = !!job || !(SSP.player.duration > 0);
    $("#btnCutPlay").disabled = !(SSP.player.duration > 0);
    $("#btnCut").classList.toggle("primary", isOpen());
    $("#cutVoiceBox").classList.toggle("hidden", !SSP.voice.size); if (!SSP.voice.size) $("#cutVoice").checked = false;
    SSP.bus.emit("cut:change");
  }

  const clampT = x => SSP.time.clamp(x, 0, SSP.player.duration || x);
  function setStart(x) { start = clampT(x); if (end != null && end <= start) end = null; render(); }
  function setEnd(x) { end = clampT(x); if (start != null && start >= end) start = null; render(); }

  function fromCue(which) {
    const s = SSP.model.selected;
    if (!s) { SSP.toast(t("nothing_selected"), "err"); return; }
    which === "start" ? setStart(s.start) : setEnd(s.end);
  }

  function toggle() {
    $("#cutBar").classList.toggle("hidden");
    previewing = false;
    if (isOpen() && start == null && end == null) {
      const s = SSP.model.selected;
      if (s) { start = clampT(s.start); end = clampT(s.end); }
    }
    render();
  }

  function preview() {
    SSP.player.seek(start);
    previewing = true;
    SSP.player.video.play().catch(() => {});
  }

  /* ---------------- List of clips ---------------- */
  function renderClips() {
    $("#cutClips").classList.toggle("hidden", !clips.length);
    $("#btnCutAll").textContent = t("cut_all").replace("{n}", clips.length);
    $("#cutList").replaceChildren(...clips.map((c, i) => SSP.dom.el("div", { class: "cut-item" }, [
      SSP.dom.el("span", { class: "mono muted", text: i + 1 }),
      (() => {
        const n = SSP.dom.el("input", { class: "tc-input name", placeholder: t("cut_name"), "aria-label": t("cut_name"),
          onchange: e => { c.name = e.target.value.trim(); keep(); }, onkeydown: e => { e.stopPropagation(); if (e.key === "Enter") e.target.blur(); } });
        n.value = c.name; return n;
      })(),
      SSP.dom.el("button", { class: "btn mono", title: t("cut_preview"), text: `${SSP.time.fmt(c.start)} → ${SSP.time.fmt(c.end)}`,
        onclick: () => { start = c.start; end = c.end; render(); if (SSP.player.duration) preview(); } }),
      SSP.dom.el("span", { class: "mono muted", text: (c.end - c.start).toFixed(1) + " s" }),
      SSP.dom.el("button", { class: "btn icon", "aria-label": t("delete_sub"), text: "✕", onclick: () => { clips.splice(i, 1); keep(); renderClips(); SSP.toastAction(t("hs_deleted"), t("undo"), () => { clips.push(c); clips.sort((x, y) => x.start - y.start); keep(); renderClips(); }); } })
    ])));
  }
  const keep = () => SSP.project.saveNow(false);
  function addClip() {
    if (!valid()) return;
    clips.push({ name: "", start, end });
    clips.sort((x, y) => x.start - y.start);
    keep(); renderClips();
  }

  /** Cuts each range in turn; one failing clip does not stop the others. */
  async function run(list) {
    if (job || !list.length) return;
    if (!SSP.player.duration) { SSP.toast(t("asr_no_video"), "err"); return; }
    if (list.some(c => c.end - c.start > LONG) && !confirm(t("cut_long"))) return;
    const burn = $("#cutBurn").checked, srt = $("#cutSrt").checked;
    SSP.player.video.pause();
    previewing = false;
    const mine = job = { cancelled: false, conversion: null, label: "" };
    let saved = 0, size = 0;
    const tag = x => SSP.time.fmt(x).slice(0, 8).replace(/:/g, "-");
    const film = SSP.basename(SSP.player.sourceName.split("/").pop());
    for (const [i, c] of list.entries()) {
      mine.conversion = null;
      mine.label = list.length > 1 ? `${i + 1}/${list.length} · ` : "";
      progress(0); render();
      try {
        if (c.start >= SSP.player.duration) throw new Error(t("cut_outside"));
        const { video, cues } = await cut(mine, c.start, Math.min(c.end, SSP.player.duration), burn, $("#cutVoice").checked);
        if (mine.cancelled) break;
        const name = (c.name || film).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
        const base = `${list.length > 1 ? String(i + 1).padStart(2, "0") + "_" : ""}${name}_${tag(c.start)}_${tag(c.end)}`;
        SSP.download(base + ".mp4", video, "video/mp4");
        if (srt && cues.length) SSP.download(base + ".srt", SSP.parsers.serialize("srt", cues), "application/x-subrip;charset=utf-8");
        saved++; size += video.size;
      } catch (e) {
        if (mine.cancelled) break;
        console.error(e);
        SSP.toast(`${mine.label}${t("cut_fail")}: ${e?.message || e}`, "err", 7000);
      }
    }
    if (saved && !mine.cancelled) SSP.toast(`${t("cut_done")}${list.length > 1 ? ` (${saved}/${list.length})` : ""} · ${(size / 1048576).toFixed(1)} MB`, "ok", 5000);
    if (job === mine) job = null;
    SSP.bus.emit("status", "");
    render();
  }

  async function cancel() {
    if (!job) return;
    job.cancelled = true;
    const c = job.conversion;
    job = null; render();
    try { c ? await c.cancel() : SSP.ffmpeg.stop(); } catch (_) {}
    SSP.toast(t("cut_cancelled"));
  }

  function init() {
    $("#btnCut").addEventListener("click", toggle);
    $("#cutClose").addEventListener("click", toggle);
    $("#btnCutIn").addEventListener("click", () => setStart(SSP.player.time));
    $("#btnCutOut").addEventListener("click", () => setEnd(SSP.player.time));
    $("#btnCutInCue").addEventListener("click", () => fromCue("start"));
    $("#btnCutOutCue").addEventListener("click", () => fromCue("end"));
    $("#btnCutPreview").addEventListener("click", preview);
    $("#btnCutRun").addEventListener("click", () => { if (valid()) run([{ start, end }]); });
    $("#btnCutAdd").addEventListener("click", addClip);
    $("#btnCutAll").addEventListener("click", () => run([...clips]));
    $("#btnCutCancel").addEventListener("click", cancel);
    for (const [id, set] of [["#cutStart", setStart], ["#cutEnd", setEnd]]) {
      const n = $(id);
      n.addEventListener("change", () => {
        const x = SSP.time.parse(n.value);
        if (isFinite(x)) { n.blur(); set(x); SSP.player.seek(x); } else n.classList.add("invalid");
      });
      n.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") n.blur(); });
    }
    document.addEventListener("keydown", e => {
      if (!isOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
      const f = document.activeElement;
      if (f && (/^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) && f.type !== "range")) return;
      if (e.key === "i") setStart(SSP.player.time);
      else if (e.key === "o") setEnd(SSP.player.time);
    });
    SSP.bus.on("player:time", x => {
      if (previewing && (x >= end || x < start - 0.5)) { previewing = false; if (x >= end) SSP.player.video.pause(); }
    });
    SSP.bus.on("video:loading", () => { start = end = null; previewing = false; render(); });
    SSP.bus.on("video:ready", render);
    SSP.bus.on("voice:change", render);
    SSP.bus.on("model:change", () => { if (isOpen()) render(); });
    SSP.bus.on("i18n:change", () => { render(); renderClips(); });
    SSP.bus.on("ffmpeg:progress", p => { if (job && !job.conversion) progress(p); });
    render();
  }

  return {
    init, clipCues,
    /** One clip as an MP4 Blob, for other exports. */
    async makeClip(a, b, { burn = false } = {}) { return (await cut({ cancelled: false }, a, b, burn)).video; },
    /** Open the cutter with this range marked. */
    setRange(a, b) { start = clampT(a); end = clampT(b); $("#cutBar").classList.remove("hidden"); render(); },
    close() { if (isOpen()) toggle(); },
    open() { if (!isOpen()) toggle(); },
    get isOpen() { return isOpen(); },
    get clips() { return clips.map(c => ({ ...c })); },
    /** Ranges for the list; those already there are skipped. */
    addClips(list) {
      const fresh = list.filter(r => !clips.some(c => Math.abs(c.start - r.start) < 0.05 && Math.abs(c.end - r.end) < 0.05));
      clips.push(...fresh.map(r => ({ name: "", start: r.start, end: r.end }))); clips.sort((x, y) => x.start - y.start);
      keep(); renderClips(); return fresh.length;
    },
    loadClips(list) { clips = (list || []).map(c => ({ name: c.name || "", start: +c.start, end: +c.end })); renderClips(); },
    /** Marked range for the timeline, or null while the cutter is closed. */
    get range() { return isOpen() && valid() ? { start, end } : null; }
  };
})();
