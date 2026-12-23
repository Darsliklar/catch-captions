/* Subtitle Studio Pro — components/lesson.js
   Lesson mode for the classroom screen: choose what is visible (characters,
   pinyin, translation), repeat every line N times, stop after each line. */
"use strict";
SSP.lesson = (() => {
  const $ = SSP.dom.$;
  const V = SSP.cueText.view;
  let cur = null, left = 0, done = null;       // line being played, repeats left, line just finished

  function apply() {
    document.body.classList.toggle("lesson", V.on);
    $("#lessonBar").classList.toggle("hidden", !V.on);
    $("#btnLesson").classList.toggle("primary", V.on);
    for (const [id, k] of [["#lsZh", "zh"], ["#lsPy", "py"], ["#lsTr", "tr"]]) $(id).checked = V[k];
    if (V.on && V.py) SSP.cueText.loadPinyin().catch(e => SSP.toast("Pinyin: " + e.message, "err"));
    SSP.bus.emit("cuetext:change");
  }
  function toggle() {
    V.on = !V.on; cur = done = null;
    if (V.on) SSP.cutter.close();              // leave the picture as large as possible
    apply();
  }
  function set(k, v) { V[k] = v; apply(); }

  function current() { return SSP.model.atTime(SSP.player.time) || SSP.model.selected; }
  function go(s, play = true) {
    if (!s) return;
    cur = done = null;
    SSP.model.select(s.id, false);
    SSP.player.seek(s.start + 0.001);
    if (play && SSP.player.duration) SSP.player.video.play().catch(() => {});
  }
  function step(d) {
    const c = current(), all = SSP.model.all();
    go(all[SSP.time.clamp((c ? SSP.model.index(c.id) : -1) + d, 0, all.length - 1)]);
  }

  function onTime(t) {
    if (!V.on || SSP.player.video.paused) return;
    const s = cur != null ? SSP.model.get(cur) : null;
    if (!s || t < s.start - 0.4 || t > s.end + 0.4) {
      cur = null;
      const c = SSP.model.atTime(t);
      if (!c || (c.id === done && t > c.end - 0.3)) return;
      cur = c.id; done = null; left = +$("#lsRepeat").value - 1;
      if (SSP.model.selectedId !== c.id) SSP.model.select(c.id, false);
      return;
    }
    if (t < s.end - 0.05) return;
    if (left > 0) { left--; SSP.player.seek(s.start + 0.001); return; }
    done = s.id; cur = null;
    // stay just inside the line so its text remains on screen while paused
    if ($("#lsPause").checked) { SSP.player.video.pause(); SSP.player.seek(Math.max(s.start, s.end - 0.05)); }
  }

  function init() {
    $("#btnLesson").addEventListener("click", toggle);
    $("#lsClose").addEventListener("click", toggle);
    $("#lsZh").addEventListener("change", e => set("zh", e.target.checked));
    $("#lsPy").addEventListener("change", e => set("py", e.target.checked));
    $("#lsTr").addEventListener("change", e => set("tr", e.target.checked));
    $("#lsPrev").addEventListener("click", () => step(-1));
    $("#lsAgain").addEventListener("click", () => go(current()));
    $("#lsNext").addEventListener("click", () => step(1));
    SSP.bus.on("player:time", onTime);
    document.addEventListener("keydown", e => {
      if (!V.on || e.ctrlKey || e.metaKey || e.altKey) return;
      const f = document.activeElement;
      if (f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) && !/^(range|checkbox)$/.test(f.type)) return;
      if (e.key === "t") set("tr", !V.tr);
      else if (e.key === "p") set("py", !V.py);
      else if (e.key === "h") set("zh", !V.zh);
      else if (e.key === "r") go(current());
      else if (e.key === ",") step(-1);
      else if (e.key === ".") step(1);
    });
    apply();
  }
  return { init, toggle, set };
})();
