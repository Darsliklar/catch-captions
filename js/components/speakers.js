/* Subtitle Studio Pro — components/speakers.js
   Who speaks how: number of lines, time, pace, sen / siz and the words that set
   a character apart. Digits 1–9 name the speaker of the selected line quickly. */
"use strict";
SSP.speakers = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const STOP = new Set("bu shu va ham men sen siz biz u ular uni bilan uchun emas yo'q ha nima kim bor edi ekan deb lekin agar kerak o'zi mana endi faqat hali juda qanday qayerda".split(" "));
  const uz = s => (SSP.cueText.part(s.text, "tr").match(/[\p{L}ʻʼ'‘’`-]+/gu) || []).map(w => w.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'"));
  const zh = s => SSP.cueText.segment(SSP.cueText.part(s.text, "zh")).filter(w => w.han && w.t.length > 1).map(w => w.t);

  /** Words said more often by one speaker than by the others. */
  function typical(mine, others, min = 2) {
    const c = l => l.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map());
    const a = c(mine), b = c(others), A = mine.length || 1, B = others.length || 1;
    return [...a].filter(([w, k]) => k >= min && w.length > 1 && !STOP.has(w)).map(([w, k]) => [w, k, k * Math.log((k / A) / (((b.get(w) || 0) + 0.5) / B))])
      .filter(x => x[2] > 0).sort((x, y) => y[2] - x[2]).slice(0, 6).map(([w, k]) => `${w} (${k})`);
  }
  function profile() {
    const all = SSP.model.all().filter(s => s.speaker), names = order();
    return names.map(name => {
      const m = all.filter(s => s.speaker === name), o = all.filter(s => s.speaker !== name);
      const sec = m.reduce((a, s) => a + s.end - s.start, 0), words = m.flatMap(uz), f = m.flatMap(s => SSP.address.forms(s.text));
      const chars = m.reduce((a, s) => a + (SSP.cueText.part(s.text, "zh").match(/[\u3400-\u9fff]/g) || []).length, 0);
      return { name, lines: m.length, share: m.length / all.length, sec, perLine: words.length / (m.length || 1), pace: chars / (sec || 1),
        T: f.filter(x => x.kind === "T").length, V: f.filter(x => x.kind === "V").length, uz: typical(words, o.flatMap(uz)), zh: typical(m.flatMap(zh), o.flatMap(zh)) };
    }).sort((a, b) => b.lines - a.lines);
  }
  /** Names in the order they first appear: that is their digit. */
  const order = () => [...new Set(SSP.model.all().map(s => s.speaker).filter(Boolean))];

  const num = (x, d = 1) => { const s = x.toFixed(d); return /^(uz|ru)$/.test(SSP.settings.get().lang) ? s.replace(".", ",") : s; };
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  function render() {
    const p = profile(), left = SSP.model.all().filter(s => !s.speaker).length, names = order();
    $("#spLeft").textContent = t("sp_left").replace("{n}", left).replace("{m}", SSP.model.count());
    $("#spKeys").replaceChildren(...names.slice(0, 9).map((n, i) => el("span", { class: "tag" }, [el("b", { text: i + 1 }), document.createTextNode(" " + n)])));
    $("#spList").replaceChildren(...p.map(x => el("div", { class: "sp" }, [
      el("div", { class: "sp-head" }, [el("b", { text: x.name }), el("span", { class: "muted", text: `${t("hs_lines").replace("{n}", x.lines)} · ${num(x.share * 100)} % · ${mmss(x.sec)}` })]),
      el("div", { class: "sp-bar" }, [el("i", { style: `width:${x.lines / p[0].lines * 100}%` })]),
      el("div", { class: "sp-facts" }, [el("span", { text: `${t("sp_perline")}: ${num(x.perLine)}` }), el("span", { text: `${t("sp_pace")}: ${num(x.pace)}` }), el("span", { text: `sen ${x.T} / siz ${x.V}` })]),
      ...(x.zh.length ? [el("div", { class: "sp-words", text: x.zh.join(", ") })] : []), ...(x.uz.length ? [el("div", { class: "sp-words tr", text: x.uz.join(", ") })] : [])
    ])));
    $("#btnSpWord").disabled = !p.length;
  }
  async function word() {
    try {
      SSP.download(SSP.wordDoc.fileName(t("sp_file")), await SSP.wordDoc.table(profile(), { size: 10, caption: t("sp_title"), columns: [
        { title: t("speaker"), weight: 1.3, bold: true, get: r => r.name }, { title: t("sp_lines"), weight: 0.8, center: true, get: r => String(r.lines) }, { title: t("ex_share"), weight: 0.8, center: true, get: r => num(r.share * 100) + " %" },
        { title: t("col_time"), weight: 0.8, center: true, get: r => mmss(r.sec) }, { title: t("sp_perline"), weight: 1, center: true, get: r => num(r.perLine) }, { title: t("sp_pace"), weight: 1, center: true, get: r => num(r.pace) },
        { title: "sen / siz", weight: 0.8, center: true, get: r => `${r.T} / ${r.V}` }, { title: t("sp_words"), weight: 3.2, get: r => [r.zh.join(", "), r.uz.join(", ")].filter(Boolean).join("\n") }] }));
      SSP.toast(t("exported") + ": Word", "ok");
    } catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
  }

  const open = () => { $("#spModal").classList.remove("hidden"); render(); };
  const close = () => $("#spModal").classList.add("hidden");
  function init() {
    $("#spClose").addEventListener("click", close);
    $("#spModal").addEventListener("click", e => { if (e.target.id === "spModal") close(); });
    $("#btnSpWord").addEventListener("click", word);
    document.addEventListener("keydown", e => {
      if (!/^[1-9]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || SSP.cueText.view.on) return;
      const name = order()[+e.key - 1], s = SSP.model.selected; if (!name || !s) return;
      SSP.model.update(s.id, { speaker: name }); SSP.toast(`#${SSP.model.index(s.id) + 1} → ${name}`, "ok", 900);
      const next = SSP.model.all()[SSP.model.index(s.id) + 1];
      if (next && SSP.player.video.paused) { SSP.model.select(next.id, false); SSP.player.seek(next.start + 0.01); }
    });
  }
  return { init, open, profile, order };
})();
