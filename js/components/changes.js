/* Subtitle Studio Pro — components/changes.js
   Before / after: what changed in the text since the file was imported, or
   against an older subtitle file. */
"use strict";
SSP.changes = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  let other = null;                      // { name, subs } when comparing with a file

  function rows() {
    if (!other) return SSP.model.changed().map(s => ({ id: s.id, start: s.start, end: s.end, old: s.orig, now: s.text }));
    const out = [], used = new Set(), old = other.subs;
    let from = 0;
    for (const s of SSP.model.all()) {
      while (from < old.length && old[from].end < s.start - 30) from++;
      let best = null, most = 0;
      for (let i = from; i < old.length && old[i].start < s.end; i++) {
        const o = Math.min(s.end, old[i].end) - Math.max(s.start, old[i].start);
        if (o > most) { most = o; best = i; }
      }
      if (best != null) used.add(best);
      const before = best != null ? old[best].text : "";
      if (before.trim() !== s.text.trim()) out.push({ id: s.id, start: s.start, end: s.end, old: before, now: s.text });
    }
    old.forEach((o, i) => { if (!used.has(i)) out.push({ start: o.start, end: o.end, old: o.text, now: "" }); });
    return out.sort((a, b) => a.start - b.start);
  }

  /** Word diff (characters for Chinese): [[kind, text]] with kind "=", "-", "+". */
  function diff(a, b) {
    const cut = s => s.match(/[\u2e80-\u9fff\uff00-\uffef]|[^\s\u2e80-\u9fff\uff00-\uffef]+|\s+/g) || [];
    const A = cut(a), B = cut(b), n = A.length, m = B.length;
    if (n * m > 250000) return [["-", a], ["+", b]];
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    const put = (k, s) => { const l = out[out.length - 1]; l && l[0] === k ? l[1] += s : out.push([k, s]); };
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) { put("=", A[i]); i++; j++; }
      else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) put("-", A[i++]);
      else put("+", B[j++]);
    }
    return out;
  }
  const side = (d, kind) => el("div", { class: "side" }, d.filter(x => x[0] === "=" || x[0] === kind).map(x => x[0] === "=" ? document.createTextNode(x[1]) : el(kind === "-" ? "del" : "ins", { text: x[1] })));

  function render() {
    const list = rows();
    $("#chWhat").textContent = (other ? t("ch_file").replace("{f}", other.name) : t("ch_since")) + " · " + t("ch_n").replace("{n}", list.length);
    $("#chList").replaceChildren(...list.slice(0, 500).map(r => {
      const d = diff(r.old, r.now);
      return el("div", { class: "item", onclick: () => { if (r.id == null) return; SSP.nav.jump(() => { close(); SSP.model.select(r.id, false); SSP.player.seek(r.start + 0.01); }); } }, [
        el("span", { class: "meta", text: SSP.time.fmt(r.start).slice(0, 8) }), el("div", { class: "grow diff" }, [side(d, "-"), side(d, "+")])]);
    }));
    if (!list.length) $("#chList").append(el("p", { class: "hint", style: "padding:10px", text: t("ch_none") }));
    $("#btnChWord").disabled = !list.length;
    $("#btnChReset").classList.toggle("hidden", !!other || !list.length);
    $("#btnChBack").classList.toggle("hidden", !other);
  }

  async function pick() {
    const f = await SSP.pickFile(".srt,.vtt,.ass,.ssa,.txt,.sbv,.json,.csv"); if (!f) return;
    try {
      const subs = SSP.parsers.detectAndParse(f.name, await SSP.readText(f));
      if (!subs.length) throw new Error("0");
      other = { name: f.name, subs: subs.sort((a, b) => a.start - b.start) }; render();
    } catch (e) { SSP.toast("Import: " + e.message, "err", 4000); }
  }
  async function word() {
    try {
      SSP.download(SSP.wordDoc.fileName(t("ch_filename")), await SSP.wordDoc.table(rows(), { size: 12, columns: [
        { title: "№", weight: 0.5, center: true, get: (r, i) => String(i + 1) },
        { title: t("col_time"), weight: 1, center: true, get: r => SSP.time.fmt(r.start).slice(0, 8) },
        { title: t("ch_old"), weight: 3, get: r => r.old }, { title: t("ch_new"), weight: 3, get: r => r.now }] }));
      SSP.toast(t("exported") + ": Word", "ok");
    } catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
  }

  const open = () => { other = null; $("#chModal").classList.remove("hidden"); render(); };
  const close = () => $("#chModal").classList.add("hidden");
  function init() {
    $("#chClose").addEventListener("click", close);
    $("#chModal").addEventListener("click", e => { if (e.target.id === "chModal") close(); });
    $("#btnChFile").addEventListener("click", pick);
    $("#btnChBack").addEventListener("click", () => { other = null; render(); });
    $("#btnChWord").addEventListener("click", word);
    $("#btnChReset").addEventListener("click", () => { if (confirm(t("ch_reset_ask"))) { SSP.model.resetBaseline(); render(); } });
  }
  return { init, open, diff, rows };
})();
