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

  /** Builds the document. opts: { caption, size, cols: Set, extra } */
  async function build(subs, opts) {
    const D = await SSP.loadLib("js/vendor/docx.min.js", "docx");
    if (opts.cols.has("py")) await SSP.cueText.loadPinyin();
    const hms = x => SSP.time.fmt(x).slice(0, 8);
    const cols = [
      ["num", "№", 0.55, s => String(SSP.model.index(s.id) + 1)],
      ["time", t("col_time"), 1.05, s => `${hms(s.start)} – ${hms(s.end)}`],
      ["zh", t("col_zh"), 2, s => SSP.cueText.part(s.text, "zh")],
      ["py", t("col_py"), 2, s => SSP.cueText.pinyinLine(SSP.cueText.part(s.text, "zh"))],
      ["tr", t("col_tr"), 2.4, s => SSP.cueText.part(s.text, "tr")],
      ["note", t("note"), 1.6, s => s.note || ""],
      ["extra", opts.extra, 1.8, () => ""]
    ].filter(c => opts.cols.has(c[0]));

    const wide = cols.length >= 6;
    const page = wide ? 16838 - 1134 * 2 : 11906 - 1701 - 850;
    const sum = cols.reduce((a, c) => a + c[2], 0);
    const widths = cols.map(c => Math.floor(page * c[2] / sum));
    const font = { ascii: "Times New Roman", hAnsi: "Times New Roman", cs: "Times New Roman", eastAsia: "SimSun" };
    const para = (text, o = {}) => new D.Paragraph({
      alignment: o.align || D.AlignmentType.LEFT, keepNext: !!o.keepNext, spacing: { before: o.before || 0, after: o.after || 0, line: 240 },
      children: [new D.TextRun({ text, font, size: (o.size || opts.size) * 2, bold: !!o.bold, italics: !!o.italics })]
    });
    const cell = (text, i, head) => new D.TableCell({
      width: { size: widths[i], type: D.WidthType.DXA },
      margins: { top: 40, bottom: 40, left: 80, right: 80 },
      verticalAlign: head ? D.VerticalAlign.CENTER : D.VerticalAlign.TOP,
      shading: head ? { type: D.ShadingType.CLEAR, color: "auto", fill: "D9D9D9" } : undefined,
      children: [para(text, { bold: head, align: head || cols[i][0] === "num" || cols[i][0] === "time" ? D.AlignmentType.CENTER : undefined })]
    });
    const table = new D.Table({
      width: { size: widths.reduce((a, b) => a + b, 0), type: D.WidthType.DXA }, columnWidths: widths, layout: D.TableLayoutType.FIXED,
      rows: [
        new D.TableRow({ tableHeader: true, cantSplit: true, children: cols.map((c, i) => cell(c[1], i, true)) }),
        ...subs.map(s => new D.TableRow({ cantSplit: true, children: cols.map((c, i) => cell(c[3](s), i, false)) }))
      ]
    });
    const doc = new D.Document({
      styles: { default: { document: { run: { font, size: 24 } } } },
      sections: [{
        properties: { page: {
          size: { width: 11906, height: 16838, orientation: wide ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT },
          margin: wide ? { top: 1701, bottom: 850, left: 1134, right: 1134 } : { top: 1134, bottom: 1134, left: 1701, right: 850 }
        } },
        children: [
          ...(opts.caption ? [para(opts.caption, { italics: true, size: 12, align: D.AlignmentType.RIGHT, before: 180, after: 80, keepNext: true })] : []),
          table, para("")
        ]
      }]
    });
    return D.Packer.toBlob(doc);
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
