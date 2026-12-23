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
  let job = null;                       // { cancelled, conversion }

  const isOpen = () => !$("#cutBar").classList.contains("hidden");
  const valid = () => start != null && end != null && end - start >= 0.05;

  /* ---------------- Library (loaded on first use) ---------------- */
  let libP = null;
  function lib() {
    if (window.Mediabunny) return Promise.resolve(window.Mediabunny);
    return libP || (libP = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "js/vendor/mediabunny.min.js";
      s.onload = () => res(window.Mediabunny);
      s.onerror = () => { libP = null; s.remove(); rej(new Error("mediabunny.min.js")); };
      document.head.append(s);
    }));
  }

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

  /* ---------------- Burned-in text ---------------- */
  const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;

  function wrapLine(ctx, line, max) {
    // Latin breaks at spaces, Chinese may break between any two characters
    const parts = line.match(/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]|[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+|\s+/g) || [];
    const rows = []; let row = "";
    for (const p of parts) {
      if (row && ctx.measureText(row + p).width > max) {
        // never start a row with closing punctuation
        if (CJK.test(p) && /[，。！？、；：）》」』…]/.test(p)) { row += p; continue; }
        rows.push(row.trim()); row = p.trim() ? p : "";
      } else row += p;
    }
    if (row.trim()) rows.push(row.trim());
    return rows;
  }

  function drawCue(ctx, W, H, text, st) {
    const px = Math.max(10, Math.round(st.size * (H / 480)));
    ctx.save();
    ctx.font = `600 ${px}px ${st.font}`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.globalAlpha = +st.opacity;
    const rows = text.split("\n").flatMap(l => wrapLine(ctx, l, W * 0.9));
    const lh = px * 1.35, total = rows.length * lh, pad = px * 0.4;
    const top = st.position === "top" ? H * 0.06
      : st.position === "middle" ? (H - total) / 2 : H * 0.94 - total;
    if (st.bg) {
      const w = Math.max(...rows.map(r => ctx.measureText(r).width)) + pad * 2;
      ctx.fillStyle = `rgba(0,0,0,${st.bgOpacity})`;
      ctx.fillRect((W - w) / 2, top - pad / 2, w, total + pad);
    }
    rows.forEach((r, i) => {
      const y = top + lh * (i + 0.5);
      if (st.shadow) { ctx.shadowColor = "rgba(0,0,0,.85)"; ctx.shadowBlur = px * 0.25; ctx.shadowOffsetX = ctx.shadowOffsetY = px * 0.08; }
      if (st.outline) {
        ctx.strokeStyle = st.outlineColor; ctx.lineWidth = Math.max(2, px * 0.14);
        ctx.strokeText(r, W / 2, y);
        ctx.shadowColor = "transparent";
      }
      ctx.fillStyle = st.color;
      ctx.fillText(r, W / 2, y);
    });
    ctx.restore();
  }

  function burner(cues, st) {
    let canvas, ctx;
    return sample => {
      const W = sample.displayWidth, H = sample.displayHeight;
      if (!canvas) { canvas = new OffscreenCanvas(W, H); ctx = canvas.getContext("2d", { alpha: false }); }
      sample.draw(ctx, 0, 0, W, H);
      const at = Math.max(0, sample.timestamp);
      const c = cues.find(q => at >= q.start - 0.001 && at < q.end);
      if (c) drawCue(ctx, W, H, c.text, st);
      return canvas;
    };
  }

  /* ---------------- Encoding ---------------- */
  class NeedsFFmpeg extends Error {}

  async function encode(j, source, a, b, cues, burn) {
    const M = await lib();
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
      if (burn && cues.length) video.process = burner(cues, SSP.settings.get().style);
      const audio = { quality: M.QUALITY_HIGH };
      if (await M.canEncodeAudio("aac")) audio.codec = "aac";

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
  async function cut(j, a, b, burn) {
    const cues = clipCues(SSP.model.all(), a, b);
    const source = SSP.player.source;
    try {
      return { video: await encode(j, source, a, b, cues, burn), cues };
    } catch (e) {
      if (!(e instanceof NeedsFFmpeg) || j.cancelled || !source.file) throw e;
      const clip = await ffmpegClip(j, source.file, a, b);
      if (j.cancelled) throw new Error("cancelled");
      if (!burn || !cues.length) return { video: clip, cues };
      return { video: await encode(j, { file: clip }, 0, b - a, cues, true), cues };
    }
  }

  /* ---------------- UI ---------------- */
  function progress(p) {
    const pct = Math.round(SSP.time.clamp(p || 0, 0, 1) * 100);
    $("#cutProgress").value = pct;
    $("#cutPct").textContent = pct + "%";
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
    $("#btnCut").classList.toggle("primary", isOpen());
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
    SSP.player.video.play();
  }

  async function run() {
    if (job || !valid()) return;
    if (!SSP.player.duration) { SSP.toast(t("asr_no_video"), "err"); return; }
    if (end - start > LONG && !confirm(t("cut_long"))) return;
    const a = start, b = end;
    const burn = $("#cutBurn").checked, srt = $("#cutSrt").checked;
    SSP.player.video.pause();
    previewing = false;
    const mine = job = { cancelled: false, conversion: null };
    progress(0); render();
    try {
      const { video, cues } = await cut(mine, a, b, burn);
      if (mine.cancelled) return;
      const tag = x => SSP.time.fmt(x).slice(0, 8).replace(/:/g, "-");
      const base = `${SSP.basename(SSP.player.sourceName.split("/").pop())}_${tag(a)}_${tag(b)}`;
      SSP.download(base + ".mp4", video, "video/mp4");
      if (srt && cues.length) SSP.download(base + ".srt", SSP.parsers.serialize("srt", cues), "application/x-subrip;charset=utf-8");
      SSP.toast(`${t("cut_done")} · ${(video.size / 1048576).toFixed(1)} MB`, "ok", 5000);
    } catch (e) {
      if (!mine.cancelled) { console.error(e); SSP.toast(t("cut_fail") + ": " + (e?.message || e), "err", 7000); }
    } finally {
      if (job === mine) job = null;
      SSP.bus.emit("status", "");
      render();
    }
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
    $("#btnCutRun").addEventListener("click", run);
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
    SSP.bus.on("model:change", () => { if (isOpen()) render(); });
    SSP.bus.on("i18n:change", render);
    SSP.bus.on("ffmpeg:progress", p => { if (job && !job.conversion) progress(p); });
    render();
  }

  return {
    init, clipCues, setStart, setEnd, run,
    /** Marked range for the timeline, or null while the cutter is closed. */
    get range() { return isOpen() && valid() ? { start, end } : null; }
  };
})();
