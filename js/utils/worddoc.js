/* Subtitle Studio Pro — utils/worddoc.js
   Small layer over the docx library: every Word file of the app shares one look
   (Times New Roman, grey header row, right-aligned italic table title). */
"use strict";
SSP.wordDoc = (() => {
  const FONT = { ascii: "Times New Roman", hAnsi: "Times New Roman", cs: "Times New Roman", eastAsia: "SimSun" };
  const PORTRAIT = 11906 - 1701 - 850, LANDSCAPE = 16838 - 1134 * 2;
  const lib = () => SSP.loadLib("js/vendor/docx.min.js", "docx");

  function kit(D, size) {
    const run = (text, o = {}) => new D.TextRun({ text, font: FONT, size: (o.size || size) * 2, bold: !!o.bold, italics: !!o.italics, strike: !!o.strike });
    const para = (text, o = {}) => new D.Paragraph({
      alignment: o.align || D.AlignmentType.LEFT, keepNext: !!o.keepNext, spacing: { before: o.before || 0, after: o.after || 0, line: 240 },
      children: Array.isArray(text) ? text : String(text).split("\n").flatMap((l, i) => i ? [new D.TextRun({ break: 1 }), run(l, o)] : [run(l, o)])
    });
    const caption = text => para(text, { italics: true, size: 12, align: D.AlignmentType.RIGHT, before: 180, after: 80, keepNext: true });
    /** columns: [{ title, weight, center, bold, get(row, i) }] */
    const table = (rows, columns, page, head = true) => {
      const sum = columns.reduce((a, c) => a + c.weight, 0);
      const widths = columns.map(c => Math.floor(page * c.weight / sum));
      const cell = (content, i, isHead) => new D.TableCell({
        width: { size: widths[i], type: D.WidthType.DXA }, margins: { top: 40, bottom: 40, left: 80, right: 80 },
        verticalAlign: isHead ? D.VerticalAlign.CENTER : D.VerticalAlign.TOP,
        shading: isHead || columns[i].shade ? { type: D.ShadingType.CLEAR, color: "auto", fill: "D9D9D9" } : undefined,
        children: [para(content, { bold: isHead || columns[i].bold, align: isHead || columns[i].center ? D.AlignmentType.CENTER : undefined })]
      });
      return new D.Table({
        width: { size: widths.reduce((a, b) => a + b, 0), type: D.WidthType.DXA }, columnWidths: widths, layout: D.TableLayoutType.FIXED,
        rows: [
          ...(head ? [new D.TableRow({ tableHeader: true, cantSplit: true, children: columns.map((c, i) => cell(c.title, i, true)) })] : []),
          ...rows.map((r, n) => new D.TableRow({ cantSplit: true, children: columns.map((c, i) => cell(c.get(r, n), i, false)) }))
        ]
      });
    };
    return { D, run, para, caption, table };
  }

  function pack(D, children, wide) {
    return D.Packer.toBlob(new D.Document({
      styles: { default: { document: { run: { font: FONT, size: 24 } } } },
      sections: [{
        properties: { page: {
          size: { width: 11906, height: 16838, orientation: wide ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT },
          margin: wide ? { top: 1701, bottom: 850, left: 1134, right: 1134 } : { top: 1134, bottom: 1134, left: 1701, right: 850 }
        } },
        children
      }]
    }));
  }

  /** One table; six columns or more turn the page to landscape. */
  async function table(rows, { caption, size = 12, columns }) {
    const D = await lib(), k = kit(D, size), wide = columns.length >= 6;
    return pack(D, [...(caption ? [k.caption(caption)] : []), k.table(rows, columns, wide ? LANDSCAPE : PORTRAIT), k.para("")], wide);
  }
  /** Free layout: fill(kit, pageWidth) returns the body. */
  async function compose(fill, size = 12) {
    const D = await lib();
    return pack(D, await fill(kit(D, size), PORTRAIT), false);
  }
  const fileName = suffix => `${SSP.basename(SSP.player.sourceName?.split("/").pop() || SSP.project.name() || "subtitles")}_${suffix}.docx`;
  return { table, compose, fileName };
})();
