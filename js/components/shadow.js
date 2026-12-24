/* Subtitle Studio Pro — components/shadow.js
   Repeat after the actor: the line plays, the student's voice is recorded, then
   both are played one after the other. Recordings stay in memory only. */
"use strict";
SSP.shadow = (() => {
  const $ = SSP.dom.$;
  const t = k => SSP.i18n.t(k);
  const takes = new Map();                 // cue id → object URL
  let busy = null;                         // { stop }

  /** Play one cue to its end; resolves early when the run is stopped. */
  function playCue(s, run) {
    return new Promise(res => {
      const v = SSP.player.video;
      const off = () => { v.pause(); clearInterval(id); res(); };
      SSP.player.seek(s.start + 0.001);
      v.play().catch(() => {});
      const id = setInterval(() => { if (run.stopped || v.currentTime >= s.end - 0.03) off(); }, 25);
    });
  }
  function playTake(url, run) {
    return new Promise(res => { const a = new Audio(url); run.audio = a; a.onended = a.onerror = res; a.play().catch(res); });
  }
  async function record(s, run) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      const rec = new MediaRecorder(stream), parts = [];
      rec.ondataavailable = e => parts.push(e.data);
      const ended = new Promise(r => { rec.onstop = r; });
      rec.start();
      state(t("sh_speak"), true);
      await new Promise(r => { run.finish = r; setTimeout(r, ((s.end - s.start) * 1.6 + 1.2) * 1000); });
      rec.stop(); await ended;
      if (run.stopped) return null;
      const old = takes.get(s.id); if (old) URL.revokeObjectURL(old);
      const url = URL.createObjectURL(new Blob(parts, { type: rec.mimeType }));
      takes.set(s.id, url);
      return url;
    } finally { stream.getTracks().forEach(x => x.stop()); }
  }

  function state(text, rec = false) {
    $("#shState").textContent = text || "";
    $("#btnShadow").classList.toggle("rec", rec);
    $("#btnShadow").textContent = rec ? "■ " + t("sh_stop") : "● " + t("sh_record");
    const s = SSP.lesson.current();
    $("#btnCompare").disabled = !!busy || !(s && takes.has(s.id));
  }

  async function start(job) {
    if (busy) { busy.finish ? busy.finish() : stop(); return; }
    const s = SSP.lesson.current();
    if (!s || !SSP.player.duration) { SSP.toast(t(s ? "asr_no_video" : "nothing_selected"), "err"); return; }
    const run = busy = {};
    SSP.model.select(s.id, false);
    SSP.lesson.hold = true;
    try { await job(s, run); }
    catch (e) { SSP.toast(e.name === "NotAllowedError" ? t("sh_denied") : e.message, "err", 5000); }
    busy = null; SSP.lesson.hold = false; state("");
  }
  function stop() { if (!busy) return; busy.stopped = true; busy.finish?.(); busy.audio?.pause(); }

  async function both(s, run, url) {
    state(t("sh_actor")); await playCue(s, run);
    if (run.stopped) return;
    state(t("sh_you")); await playTake(url, run);
  }
  const shadow = () => start(async (s, run) => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error(t("sh_denied"));
    state(t("sh_listen")); await playCue(s, run);
    if (run.stopped) return;
    const url = await record(s, run);
    run.finish = null;
    if (url) await both(s, run, url);
  });
  const compare = () => start((s, run) => both(s, run, takes.get(s.id)));

  function init() {
    $("#btnShadow").addEventListener("click", shadow);
    $("#btnCompare").addEventListener("click", compare);
    SSP.bus.on("model:select", () => { if (!busy) state(""); });
    SSP.bus.on("i18n:change", () => { if (!busy) state(""); });
    state("");
  }
  return { init, shadow, compare };
})();
