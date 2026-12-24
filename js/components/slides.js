/* Subtitle Studio Pro — components/slides.js
   Example bank → PowerPoint: one slide per example (frame or a short video
   clip, both languages, variants, strategy, analysis) and a strategy chart. */
"use strict";
SSP.slides = (() => {
  const t = k => SSP.i18n.t(k);
  const INK = "1C2430", SOFT = "5A6575", ACC = "0D9488", BG = "FFFFFF", TINT = "E8F4F2";
  const LATIN = "Arial", HAN = "Microsoft YaHei";

  const dataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

  const jpg = async (x, subs) => dataUrl(new Blob([await SSP.examples.picture(x, subs)], { type: "image/jpeg" }));

  /** opts: { subs, video, onStep(i, n) } */
  async function build(list, stats, opts = {}) {
    const P = await SSP.loadLib("js/vendor/pptxgen.min.js", "PptxGenJS");
    await SSP.cueText.loadPinyin();
    const p = new P(); p.layout = "LAYOUT_WIDE"; p.title = SSP.project.name();
    const W = 13.33, M = 0.6;

    let s = p.addSlide(); s.background = { color: INK };
    s.addText(SSP.project.name(), { x: M, y: 2.5, w: W - 2 * M, h: 1.3, fontFace: LATIN, fontSize: 40, bold: true, color: "FFFFFF", valign: "bottom", fit: "shrink" });
    s.addText(`${t("ex_title")}: ${list.length}`, { x: M, y: 3.95, w: W - 2 * M, h: 0.6, fontFace: LATIN, fontSize: 20, color: "7FD6CB" });

    for (const [i, x] of list.entries()) {
      opts.onStep?.(i + 1, list.length);
      s = p.addSlide(); s.background = { color: BG };
      s.addText(`${i + 1}-${t("ex_word")}`, { x: M, y: 0.35, w: 6, h: 0.6, fontFace: LATIN, fontSize: 26, bold: true, color: INK, margin: 0 });
      s.addText([x.speaker, SSP.time.fmt(x.start).slice(0, 8)].filter(Boolean).join(" · "), { x: W - M - 5, y: 0.35, w: 5, h: 0.6, fontFace: LATIN, fontSize: 16, color: SOFT, align: "right", margin: 0 });
      const v = x.variants || {};
      const facts = [[t("var_lit"), v.lit], [t("var_ada"), v.ada], [t("var_why"), v.why], [t("strategy"), x.strategy], [t("ex_analysis"), x.analysis]].filter(r => r[1]);
      const two = facts.length > 0, lw = two ? 7.1 : W - 2 * M;
      let y = 1.2;
      if (x.frame) {
        const r = x.frame.h / x.frame.w; let w = lw, h = w * r; const max = two ? 3.75 : 4.1;
        if (h > max) { h = max; w = h / r; }
        const at = { x: M + (two ? 0 : (lw - w) / 2), y, w, h };
        let done = false;
        if (opts.video && SSP.player.duration > x.start) {
          const clip = await SSP.cutter.makeClip(Math.max(0, x.start - 0.4), Math.min(SSP.player.duration, x.end + 0.4), { burn: opts.subs });
          s.addMedia({ type: "video", data: await dataUrl(clip), extn: "mp4", cover: await jpg(x, opts.subs), ...at }); done = true;
        }
        if (!done) s.addImage({ data: await jpg(x, opts.subs), altText: x.zh, ...at });
        y += h + 0.2;
      }
      const al = two ? "left" : "center";
      s.addText([
        { text: x.zh, options: { fontFace: HAN, fontSize: 26, bold: true, color: INK, breakLine: true } },
        { text: SSP.cueText.pinyinLine(x.zh), options: { fontFace: LATIN, fontSize: 14, color: SOFT, breakLine: true } },
        { text: x.tr, options: { fontFace: LATIN, fontSize: 22, color: ACC, bold: true } }
      ], { x: M, y, w: lw, h: 7.1 - y, valign: "top", align: al, margin: 0, fit: "shrink", paraSpaceAfter: 4 });
      if (two) s.addText(facts.flatMap(([k, val], n) => [
        { text: k, options: { fontSize: 13, color: SOFT, breakLine: true, paraSpaceBefore: n ? 12 : 0 } },
        { text: val, options: { fontSize: k === t("strategy") ? 20 : 17, bold: k === t("strategy"), color: k === t("strategy") ? ACC : INK, breakLine: true } }
      ]), { x: 8.05, y: 1.2, w: W - M - 8.05, h: facts.reduce((a, f) => a + f[1].length, 0) < 240 ? 3.75 : 5.7, fontFace: LATIN, valign: "top", margin: 14, fill: { color: TINT }, fit: "shrink" });
    }
    if (stats.n) {
      s = p.addSlide(); s.background = { color: BG };
      s.addText(t("ex_stats"), { x: M, y: 0.35, w: W - 2 * M, h: 0.7, fontFace: LATIN, fontSize: 26, bold: true, color: INK, margin: 0 });
      const r = [...stats.rows].reverse();                      // bar charts draw from the bottom up
      s.addChart(p.ChartType.bar, [{ name: t("ex_cases"), labels: r.map(x => `${x.name} (${x.pct})`), values: r.map(x => x.k) }], {
        x: M, y: 1.2, w: W - 2 * M, h: 5.7, barDir: "bar", chartColors: [ACC], barGapWidthPct: 45, showValue: true, dataLabelFontSize: 16, dataLabelColor: INK, dataLabelFormatCode: "0",
        catAxisLabelFontSize: 16, catAxisLabelFontFace: LATIN, catAxisLabelColor: INK, valAxisHidden: true, valGridLine: { style: "none" }, showLegend: false });
    }
    return p.write({ outputType: "blob" });
  }
  return { build };
})();
