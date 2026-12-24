/* Subtitle Studio Pro — components/word-table.js
   Subtitle rows as a Word table: number, time, Chinese, pinyin, translation,
   note and an empty column for the analysis. */
"use strict";
SSP.wordTable = (() => {
  const $ = SSP.dom.$;
  const t = k => SSP.i18n.t(k);

  function rowsOf(src) {
    if (src === "picked") return SSP.picks.subs();
    if (src === "noted") return SSP.notes.noted();
    if (src === "clip") { const r = SSP.cutter.range; return r ? SSP.model.all().filter(s => s.end > r.start && s.start < r.end) : []; }
    return SSP.model.all();
  }

  /** Subtitle rows → Word. opts: { caption, size, cols: Set, extra } */
  async function build(subs, opts) {
    if (opts.cols.has("py")) await SSP.cueText.loadPinyin();
    const hms = x => SSP.time.fmt(x).slice(0, 8);
    const V = k => s => s.variants?.[k] || "";
    const columns = [
      ["num", { title: "№", weight: 0.55, center: true, get: s => String(SSP.model.index(s.id) + 1) }],
      ["time", { title: t("col_time"), weight: 1.05, center: true, get: s => `${hms(s.start)} – ${hms(s.end)}` }],
      ["speaker", { title: t("speaker"), weight: 1.1, get: s => s.speaker || "" }],
      ["zh", { title: t("col_zh"), weight: 2, get: s => SSP.cueText.part(s.text, "zh") }],
      ["py", { title: t("col_py"), weight: 2, get: s => SSP.cueText.pinyinLine(SSP.cueText.part(s.text, "zh")) }],
      ["lit", { title: t("var_lit"), weight: 2, get: V("lit") }],
      ["ada", { title: t("var_ada"), weight: 2, get: V("ada") }],
      ["tr", { title: opts.cols.has("lit") || opts.cols.has("ada") ? t("var_final") : t("col_tr"), weight: 2.4, get: s => SSP.cueText.part(s.text, "tr") }],
      ["why", { title: t("var_why"), weight: 1.8, get: V("why") }],
      ["note", { title: t("note"), weight: 1.6, get: s => s.note || "" }],
      ["extra", { title: opts.extra, weight: 1.8, get: () => "" }]
    ].filter(c => opts.cols.has(c[0])).map(c => c[1]);
    return SSP.wordDoc.table(subs, { caption: opts.caption, size: opts.size, columns });
  }

  function refresh() {
    const n = rowsOf($("#wtSource").value).length;
    $("#wtCount").textContent = t("wt_rows").replace("{n}", n);
    $("#btnWtSave").disabled = !n;
  }

  function open() {
    $("#exportModal").classList.add("hidden");
    $("#wtSource").value = SSP.picks.size ? "picked" : SSP.cutter.range ? "clip" : "all";
    $("#wordModal").classList.remove("hidden");
    refresh();
  }
  const close = () => $("#wordModal").classList.add("hidden");

  async function save() {
    const cols = new Set(SSP.dom.$$("#wordModal [data-col]").filter(c => c.checked).map(c => c.dataset.col));
    if (!cols.size) return;
    $("#btnWtSave").disabled = true;
    try {
      const blob = await build(rowsOf($("#wtSource").value), {
        cols, caption: $("#wtCaption").value.trim(), size: +$("#wtSize").value, extra: $("#wtExtra").value.trim() || t("col_extra")
      });
      SSP.download(`${SSP.basename(SSP.player.sourceName?.split("/").pop() || SSP.project.name() || "subtitles")}_${t("wt_file")}.docx`, blob);
      SSP.toast(t("exported") + ": Word", "ok");
      close();
    } catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
    refresh();
  }

  function init() {
    $("#btnWordTable").addEventListener("click", open);
    $("#wordClose").addEventListener("click", close);
    $("#wordModal").addEventListener("click", e => { if (e.target.id === "wordModal") close(); });
    $("#wtSource").addEventListener("change", refresh);
    $("#btnWtSave").addEventListener("click", save);
    ["#wtCaption", "#wtExtra"].forEach(q => $(q).addEventListener("keydown", e => e.stopPropagation()));
    $("#wtExtra").addEventListener("input", () => { $("#wordModal [data-col=extra]").checked = !!$("#wtExtra").value.trim(); });
  }
  return { init, open, build };
})();
