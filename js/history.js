/* Subtitle Studio Pro — history.js
   Undo / redo buttons and the list of actions. The steps live in the model and
   are saved with the project. */
"use strict";
SSP.history = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);

  /** What a step did: { label, what } in the current language. */
  function describe(step) {
    const ops = step.ops.map(o => o.do), n = ops.length;
    const has = x => ops.some(o => o.type === x);
    const one = ops[0], s = SSP.model.get(one.id ?? one.sub?.id);
    const nr = s ? `#${SSP.model.index(s.id) + 1} ` : "";
    const lines = n > 1 ? " · " + t("hs_lines").replace("{n}", n) : "";
    if (has("add") && has("patch") || has("remove") && has("patch")) return { label: t("hs_split"), what: nr + (s?.text || "") };
    if (has("add") && n > 1) return { label: t("hs_import"), what: t("hs_lines").replace("{n}", ops.filter(o => o.type === "add").length) };
    if (has("add")) return { label: t("hs_add"), what: one.sub.text };
    if (has("remove")) return { label: t("hs_remove") + lines, what: step.ops[0].undo.sub?.text || "" };
    const f = new Set(ops.flatMap(o => Object.keys(o.fields)));
    const key = f.has("text") ? "text" : f.has("start") || f.has("end") ? "time" : f.has("note") ? "note" : f.has("speaker") ? "speaker" : f.has("variants") ? "variants" : "base";
    const v = one.fields;
    const what = key === "text" ? v.text : key === "note" ? v.note : key === "speaker" ? v.speaker : key === "variants" ? Object.values(v.variants || {}).join(" / ") : s ? s.text : "";
    return { label: t("hs_" + key) + lines, what: (n > 1 ? "" : nr) + (what || "—") };
  }

  /** Bring the cue the step touched into view. */
  function show(step) {
    const o = step.ops[0].do, id = o.id ?? o.sub?.id, s = SSP.model.get(id);
    if (step.ops.length > 50 || !s) return;
    document.activeElement?.blur?.();
    SSP.model.select(id, false);
  }
  function run(step, sign) {
    if (!step) { SSP.toast(t("hs_nothing")); return; }
    show(step);
    const d = describe(step);
    SSP.toast(`${sign} ${d.label}`, "", 1800);
  }
  const undo = () => run(SSP.model.undo(), "↩");
  const redo = () => run(SSP.model.redo(), "↪");

  function sync() {
    const { done, undone } = SSP.model.history();
    for (const [id, list, k] of [["#btnUndo", done, "undo"], ["#btnRedo", undone, "redo"]]) {
      const b = $(id), last = list[list.length - 1];
      b.disabled = !last;
      b.title = t(k) + (last ? ": " + describe(last).label : "") + (k === "undo" ? " (Ctrl/⌘+Z)" : " (Ctrl/⌘+Shift+Z)");
      b.setAttribute("aria-label", t(k));
    }
    if (!$("#hsModal").classList.contains("hidden")) render();
  }

  function render() {
    const { done, undone } = SSP.model.history();
    const clock = x => { const d = new Date(x), day = d.toDateString() === new Date().toDateString(); return (day ? "" : d.toLocaleDateString(undefined, { day: "2-digit", month: "2-digit" }) + " ") + d.toTimeString().slice(0, 5); };
    const row = (step, n) => {
      const d = step ? describe(step) : { label: t("hs_start"), what: "" };
      return el("div", { class: "item" + (n > done.length ? " undone" : n === done.length ? " now" : ""), onclick: () => { const s = SSP.model.travel(n); if (s) show(s); } }, [
        el("span", { class: "meta", text: step ? clock(step.t) : "—" }),
        el("div", { class: "grow" }, [el("div", { text: d.label + (n === done.length ? ` (${t("hs_now")})` : "") }), el("div", { class: "what", text: d.what.replace(/\n/g, " / ") })])]);
    };
    // newest first; undone steps are still ahead of "now"
    const all = [...done, ...[...undone].reverse()];
    $("#hsList").replaceChildren(...all.map((s, i) => row(s, i + 1)).reverse(), row(null, 0));
  }
  const open = () => { $("#hsModal").classList.remove("hidden"); render(); $("#hsList .now")?.scrollIntoView({ block: "center" }); };
  const close = () => $("#hsModal").classList.add("hidden");

  function init() {
    $("#btnUndo").addEventListener("click", undo);
    $("#btnRedo").addEventListener("click", redo);
    $("#hsClose").addEventListener("click", close);
    $("#hsModal").addEventListener("click", e => { if (e.target.id === "hsModal") close(); });
    ["model:change", "history:change", "i18n:change"].forEach(ev => SSP.bus.on(ev, sync));
    sync();
  }
  return { init, undo, redo, open, describe };
})();
