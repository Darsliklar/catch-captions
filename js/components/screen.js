/* Subtitle Studio Pro — components/screen.js
   The big screen of a class: only the film and its text (projector view), a
   word shown large with its meaning, and the light dot moved from the phone. */
"use strict";
SSP.screen = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  let on = false, word = null, wordLine = null, dotTimer = 0;

  function theater(x = !on) {
    if (on === x) return;
    on = x;
    document.body.classList.toggle("theater", on);
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    SSP.bus.emit("ui:change"); SSP.bus.emit("cuetext:change"); SSP.bus.emit("screen:change");
  }
  /** From a click on this computer the browser also allows real full screen. */
  function start() { theater(true); document.documentElement.requestFullscreen?.().catch(() => {}); }

  async function show(w) {
    const line = SSP.lesson.current()?.id;
    const r = await SSP.vocab.explain(w), main = r[0];
    const short = x => x.lang === "en" ? x.mean.split(/;\s*/).filter(m => !/^\(/.test(m)).slice(0, 2).join("; ").replace(/\s*\([^)]*\)/g, "") || x.mean : x.mean;
    word = { w, py: main.py || "", mean: main.mean ? short(main) : r.slice(1).filter(x => x.mean).map(x => `${x.w}: ${short(x)}`).join("; "), hsk: main.hsk || 0 };
    wordLine = line; SSP.player.video.pause();
    $("#bigWord").replaceChildren(el("div", { class: "bw-p", text: word.py }), el("div", { class: "bw-w", text: w }), el("div", { class: "bw-m", text: word.mean || SSP.i18n.t("vc_unknown") }));
    $("#bigWord").classList.remove("hidden"); SSP.bus.emit("screen:change");
  }
  function hide() { if (!word) return; word = null; $("#bigWord").classList.add("hidden"); SSP.bus.emit("screen:change"); }

  /** x, y: 0–1 of the stage; without them the dot goes away. */
  function dot(x, y) {
    const n = $("#laser"); clearTimeout(dotTimer);
    if (!Number.isFinite(x) || !Number.isFinite(y)) { n.classList.add("hidden"); return; }
    n.style.left = SSP.time.clamp(x, 0, 1) * 100 + "%"; n.style.top = SSP.time.clamp(y, 0, 1) * 100 + "%"; n.classList.remove("hidden");
    dotTimer = setTimeout(() => n.classList.add("hidden"), 2500);
  }

  function init() {
    $("#thExit").addEventListener("click", () => theater(false));
    $("#bigWord").addEventListener("click", hide);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && on && !document.querySelector(".modal-backdrop:not(.hidden)")) { word ? hide() : theater(false); } });
    let full = false;
    document.addEventListener("fullscreenchange", () => { const now = !!document.fullscreenElement; if (full && !now && on) theater(false); full = now; });
    let idle; document.addEventListener("mousemove", () => { if (!on) return; document.body.classList.add("mouse"); clearTimeout(idle); idle = setTimeout(() => document.body.classList.remove("mouse"), 2000); });
    SSP.bus.on("player:playstate", p => { if (p) hide(); });
    SSP.bus.on("model:select", id => { if (word && id !== wordLine) hide(); });
  }
  return { init, theater, start, show, hide, dot, get on() { return on; }, get word() { return word; } };
})();
