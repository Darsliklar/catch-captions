/* Subtitle Studio Pro — components/picks.js
   Ticked rows of the subtitle list: the input for the Word table and for
   turning a dialogue into a clip. Shift-click ticks a whole range. */
"use strict";
SSP.picks = (() => {
  const $ = SSP.dom.$;
  const ids = new Set();
  let anchor = null;

  function toggle(id, shift) {
    const on = !ids.has(id);
    const a = shift && anchor != null ? SSP.model.index(anchor) : -1, b = SSP.model.index(id);
    if (a >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) ids.add(SSP.model.all()[i].id);
    else on ? ids.add(id) : ids.delete(id);
    anchor = id;
    changed();
  }
  function set(list) { ids.clear(); list.forEach(i => ids.add(i)); anchor = null; changed(); }
  /** Name the speaker of every ticked row in one undo step. */
  function speaker(name) {
    if (!ids.size) return;
    SSP.model.batch(() => { for (const id of ids) SSP.model.update(id, { speaker: name }, { silent: true }); });
    SSP.toast(`${name || "—"} · ${ids.size}`, "ok");
    clear();
  }
  function clear() { ids.clear(); anchor = null; changed(); }
  function changed() { render(); SSP.bus.emit("picks:change"); }
  const subs = () => ids.size ? SSP.model.all().filter(s => ids.has(s.id)) : [];

  function render() {
    $("#pickBar").classList.toggle("hidden", !ids.size);
    $("#pickCount").textContent = SSP.i18n.t("picked_n").replace("{n}", ids.size);
  }

  function init() {
    $("#btnPickClear").addEventListener("click", clear);
    const sp = $("#pickSpeaker");
    sp.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") { speaker(sp.value.trim()); sp.value = ""; sp.blur(); } });
    $("#btnPickSpeaker").addEventListener("click", () => { speaker(sp.value.trim()); sp.value = ""; });
    $("#btnPickClip").addEventListener("click", () => {
      const s = subs(); if (!s.length) return;
      SSP.cutter.setRange(s[0].start, Math.max(...s.map(x => x.end)));
    });
    $("#btnPickWord").addEventListener("click", () => SSP.wordTable.open());
    SSP.bus.on("model:change", () => {
      if (!ids.size) return;
      const live = new Set(SSP.model.all().map(s => s.id));
      let gone = false;
      for (const id of ids) if (!live.has(id)) { ids.delete(id); gone = true; }
      if (gone) changed();
    });
    SSP.bus.on("i18n:change", render);
  }
  return { init, toggle, set, clear, subs, has: id => ids.has(id), get size() { return ids.size; } };
})();
