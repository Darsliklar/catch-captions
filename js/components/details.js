/* Subtitle Studio Pro — components/details.js
   Extra fields of the selected cue: who speaks, and the translation variants
   (literal, adapted, reason for the choice). The cue text itself is the final variant. */
"use strict";
SSP.details = (() => {
  const $ = SSP.dom.$;
  const F = { lit: "#varLit", ada: "#varAda", why: "#varWhy" };
  let editing = null;

  function sync() {
    const s = SSP.model.selected;
    for (const [k, q] of Object.entries(F)) {
      const n = $(q); n.disabled = !s;
      if (n !== document.activeElement) n.value = s?.variants?.[k] || "";
    }
    const sp = $("#edSpeaker"); sp.disabled = !s;
    if (sp !== document.activeElement) sp.value = s?.speaker || "";
    $("#btnVarLit").disabled = !s?.variants?.lit; $("#btnVarAda").disabled = !s?.variants?.ada;
    $("#varBox").classList.toggle("has", !!s?.variants);
    $("#btnExample").disabled = !s;
    $("#speakerNames").replaceChildren(...SSP.model.speakers().map(v => SSP.dom.el("option", { value: v })));
  }

  function save(k, value) {
    const s = SSP.model.get(editing); if (!s) return;
    if (k === "speaker") { SSP.model.update(s.id, { speaker: value }); return; }
    const v = { ...(s.variants || {}), [k]: value };
    for (const x in v) if (!v[x]) delete v[x];
    SSP.model.update(s.id, { variants: Object.keys(v).length ? v : undefined });
  }

  /** Put a variant into the subtitle: replaces the translation lines, keeps the Chinese. */
  function makeFinal(k) {
    const s = SSP.model.selected, v = s?.variants?.[k]; if (!v) return;
    const zh = SSP.cueText.lines(s.text).filter(l => l.kind === "zh").map(l => l.text);
    SSP.model.update(s.id, { text: [...zh, v].join("\n") });
    SSP.toast(SSP.i18n.t("var_applied"), "ok");
  }

  function init() {
    for (const [k, q] of [...Object.entries(F), ["speaker", "#edSpeaker"]]) {
      const n = $(q);
      n.addEventListener("focus", () => { editing = SSP.model.selectedId; });
      n.addEventListener("change", () => save(k, n.value.trim()));
      n.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") n.blur(); });
    }
    $("#btnVarLit").addEventListener("click", () => makeFinal("lit"));
    $("#btnVarAda").addEventListener("click", () => makeFinal("ada"));
    ["model:select", "model:change", "i18n:change"].forEach(ev => SSP.bus.on(ev, sync));
    sync();
  }
  return { init };
})();
