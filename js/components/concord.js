/* Subtitle Studio Pro — components/concord.js
   Concordance: every cue with a word, side by side with its translation, and a
   guess at how the word was translated (words that appear in those cues far more
   often than in the rest of the film). */
"use strict";
SSP.concord = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  let rows = [], chips = [], active = null;

  const norm = w => w.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'");
  /* Uzbek and Russian add endings, so words are grouped by their first letters */
  const trWords = s => [...new Map((SSP.cueText.part(s.text, "tr").match(/[\p{L}ʻʼ'‘’`-]+/gu) || []).filter(w => w.length > 2)
    .map(w => { const n = norm(w); return [n.slice(0, 5), n]; }))];
  const zhWords = s => [...new Map(SSP.cueText.segment(SSP.cueText.part(s.text, "zh")).filter(w => w.han && w.t.length > 1).map(w => [w.t, w.t]))];

  function suggest(hits, all, zhQuery, q) {
    const get = zhQuery ? trWords : zhWords, inHits = new Map(), inAll = new Map(), form = new Map();
    const tally = (list, m, forms) => { for (const s of list) for (const [k, w] of get(s)) {
      m.set(k, (m.get(k) || 0) + 1);
      if (forms) { const f = form.get(k) || new Map(); f.set(w, (f.get(w) || 0) + 1); form.set(k, f); }
    } };
    tally(hits, inHits, true); tally(all, inAll);
    const n = hits.length, N = all.length, out = [];
    for (const [k, c] of inHits) {
      const lift = (c / n) / (inAll.get(k) / N);
      if ((c < 2 && n > 2) || lift < 2 || norm(q).includes(k)) continue;
      out.push({ k, c, score: c * Math.log(lift), word: [...form.get(k)].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0] });
    }
    // "ren", "renni", "renga" are one word: keep the shortest form
    const kept = zhQuery ? out.filter(x => !out.some(y => y !== x && y.k.length >= 3 && x.k.startsWith(y.k))) : out;
    for (const x of kept) x.c = hits.filter(s => has(s, x.k, zhQuery)).length;
    return kept.sort((a, b) => b.score - a.score).slice(0, 8);
  }

  function search() {
    const q = $("#ccQuery").value.trim();
    const all = SSP.model.all();
    active = null;
    rows = q ? all.filter(s => norm(s.text).includes(norm(q))) : [];
    const zhQuery = /[\u3400-\u9fff]/.test(q);
    chips = rows.length ? suggest(rows, all, zhQuery, q) : [];
    render(q, zhQuery);
  }

  const has = (s, k, zhQuery) => zhQuery ? trWords(s).some(w => w[0].startsWith(k)) : zhWords(s).some(w => w[0] === k);
  function shown(zhQuery) {
    if (!active) return rows;
    if (active === "*rest") return rows.filter(s => !chips.some(c => has(s, c.k, zhQuery)));
    return rows.filter(s => has(s, active, zhQuery));
  }

  function mark(text, q) {
    const box = el("div"), low = norm(text), nq = norm(q);
    let i = 0, j;
    while (nq && (j = low.indexOf(nq, i)) >= 0) { box.append(text.slice(i, j), el("mark", { text: text.slice(j, j + nq.length) })); i = j + nq.length; }
    box.append(text.slice(i));
    return box;
  }

  function render(q, zhQuery) {
    const list = shown(zhQuery);
    $("#ccCount").textContent = q ? t("cc_found").replace("{n}", rows.length) : "";
    const chip = (key, label, c) => el("button", { class: "tag" + (active === key ? " on" : ""), onclick: () => { active = active === key ? null : key; render(q, zhQuery); } }, [document.createTextNode(label + " "), el("b", { text: c })]);
    const rest = rows.filter(s => !chips.some(c => has(s, c.k, zhQuery))).length;
    $("#ccChips").replaceChildren(...chips.map(c => chip(c.k, c.word, c.c)), ...(chips.length && rest ? [chip("*rest", t("cc_rest"), rest)] : []));
    $("#ccHint").classList.toggle("hidden", !chips.length);
    $("#ccList").replaceChildren(...list.slice(0, 400).map(s => el("div", { class: "item", onclick: () => SSP.nav.jump(() => { close(); SSP.model.select(s.id, false); SSP.player.seek(s.start + 0.01); }) }, [
      el("span", { class: "meta", text: `#${SSP.model.index(s.id) + 1}\n${SSP.time.fmt(s.start).slice(0, 8)}` }),
      el("div", { class: "grow pair" }, [mark(SSP.cueText.part(s.text, "zh"), q), mark(SSP.cueText.part(s.text, "tr"), q)])
    ])));
    $("#btnCcPick").disabled = $("#btnCcWord").disabled = !list.length;
    $("#btnCcPick").onclick = () => { SSP.picks.set(list.map(s => s.id)); close(); };
    $("#btnCcWord").onclick = () => { SSP.picks.set(list.map(s => s.id)); close(); SSP.wordTable.open(); };
  }

  function open(q) {
    $("#ccModal").classList.remove("hidden");
    if (typeof q === "string") $("#ccQuery").value = q;
    search(); $("#ccQuery").focus();
  }
  const close = () => $("#ccModal").classList.add("hidden");
  function init() {
    $("#ccClose").addEventListener("click", close);
    $("#ccModal").addEventListener("click", e => { if (e.target.id === "ccModal") close(); });
    $("#ccQuery").addEventListener("input", SSP.debounce(search, 200));
    $("#ccQuery").addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Escape") close(); });
  }
  return { init, open, suggest };
})();
