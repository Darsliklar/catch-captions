/* Subtitle Studio Pro — components/realia.js
   Register of culture-specific items: the user lists the units once (word,
   pinyin, meaning, group, function); the app finds every line with them, in
   simplified or traditional script, and builds the register and the statistics.
   Saved with the project. */
"use strict";
SSP.realia = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const GROUPS = ["A", "B", "C", "D", "E", "F"];
  let units = [];                    // [{ zh, py, mean, group, func, off: [cue ids] }]
  let openUnit = null;

  const simp = s => SSP.hanzi.convert(s, "simp");
  function lines(u) {
    const q = simp(u.zh);
    return q ? SSP.model.all().filter(s => simp(SSP.cueText.part(s.text, "zh")).includes(q)) : [];
  }
  const used = u => lines(u).filter(s => !u.off.includes(s.id));
  /** Every use in film order: [{ u, s }] */
  const register = () => units.flatMap(u => used(u).map(s => ({ u, s }))).sort((a, b) => a.s.start - b.s.start || a.u.group.localeCompare(b.u.group));

  const keep = () => { SSP.bus.emit("realia:change"); return SSP.project.saveNow(false); };
  const pct = (k, n) => { const c = /^(uz|ru)$/.test(SSP.settings.get().lang); return (n ? k / n * 100 : 0).toFixed(1).replace(".", c ? "," : ".") + " %"; };
  function stats() {
    const total = units.reduce((a, u) => a + (u.n = used(u).length), 0);
    return { total, rows: GROUPS.map(g => { const us = units.filter(u => u.group === g), k = us.reduce((a, u) => a + u.n, 0); return { g, units: us.length, k, pct: pct(k, total) }; }) };
  }

  /* ---------------- Window ---------------- */
  function render() {
    const st = stats();
    $("#reStats").replaceChildren(
      el("span", { class: "tag" }, [document.createTextNode(t("re_total") + " "), el("b", { text: units.length }), document.createTextNode(` · ${t("re_uses")} `), el("b", { text: st.total })]),
      ...st.rows.filter(r => r.units).map(r => el("span", { class: "tag", title: t("re_" + r.g) }, [document.createTextNode(r.g + " "), el("b", { text: `${r.units} / ${r.k}` }), document.createTextNode(" · " + r.pct)])));
    const field = (u, k, ph, list) => { const n = el("input", { class: "inp", type: "text", placeholder: ph, "aria-label": ph, ...(list && { list }), onchange: e => { u[k] = e.target.value.trim(); keep(); if (k === "zh") render(); }, onkeydown: e => { e.stopPropagation(); if (e.key === "Enter") e.target.blur(); } }); n.value = u[k] || ""; return n; };
    $("#reList").replaceChildren(...units.map((u, i) => {
      const g = el("select", { "aria-label": t("re_group"), onchange: e => { u.group = e.target.value; keep(); render(); } }, GROUPS.map(x => el("option", { value: x, text: x + ". " + t("re_" + x) }))); g.value = u.group;
      const row = el("div", { class: "re" }, [
        field(u, "zh", t("vc_word")), field(u, "py", t("col_py")), field(u, "mean", t("vc_meaning")), g, field(u, "func", t("re_func"), "reFuncs"),
        el("button", { class: "btn mono" + (u.n ? "" : " muted"), title: t("re_show"), text: u.n + "×", onclick: () => { openUnit = openUnit === u ? null : u; render(); } }),
        el("button", { class: "btn icon", "aria-label": t("delete_sub"), text: "✕", onclick: () => { units.splice(i, 1); keep(); render(); SSP.toastAction(t("hs_deleted"), t("undo"), () => { units.splice(i, 0, u); keep(); render(); }); } })
      ]);
      if (openUnit !== u) return row;
      return el("div", { class: "re-open" }, [row, el("div", { class: "re-lines" }, lines(u).map(s => {
        const c = el("input", { type: "checkbox", "aria-label": t("re_count"), onchange: e => { u.off = e.target.checked ? u.off.filter(x => x !== s.id) : [...u.off, s.id]; keep(); render(); } }); c.checked = !u.off.includes(s.id);
        return el("div", { class: "re-line" }, [c, el("button", { class: "btn mono", text: SSP.time.fmt(s.start).slice(0, 8), onclick: () => SSP.nav.jump(() => { close(); SSP.model.select(s.id, false); SSP.player.seek(s.start + 0.01); }) }), el("span", { text: s.text.replace(/\n/g, " — ") })]);
      }))]);
    }));
    $("#reFuncs").replaceChildren(...[...new Set(units.map(u => u.func).filter(Boolean))].map(v => el("option", { value: v })));
    if (!units.length) $("#reList").append(el("p", { class: "hint", text: t("re_empty") }));
    $("#btnReWord").disabled = !st.total;
  }

  async function add(zh) {
    zh = zh.trim(); if (!zh) return;
    if (units.some(u => simp(u.zh) === simp(zh))) { SSP.toast(t("re_dup")); return; }
    const d = (await SSP.vocab.explain(zh).catch(() => []))[0];
    const u = { zh, py: d?.py || "", mean: d?.lang === "uz" ? d.mean : "", group: "A", func: "", off: [] };
    units.push(u); openUnit = u; keep(); render();
    $("#reList").lastElementChild?.scrollIntoView({ block: "nearest" });
  }
  /** Rows of "unit, pinyin, meaning, group, function" from CSV, TSV or plain text. */
  function importText(text) {
    let n = 0;
    for (const l of text.replace(/^\ufeff/, "").split(/\r?\n/)) {
      const sep = l.includes("\t") ? "\t" : l.includes(";") ? ";" : ",";
      const c = (l.match(new RegExp(`("([^"]|"")*"|[^${sep}]*)(${sep}|$)`, "g")) || []).map(x => x.replace(new RegExp(sep + "$"), "").trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
      if (!/[\u3400-\u9fff]/.test(c[0] || "") || units.some(u => simp(u.zh) === simp(c[0]))) continue;
      units.push({ zh: c[0], py: c[1] || "", mean: c[2] || "", group: GROUPS.includes((c[3] || "").toUpperCase()) ? c[3].toUpperCase() : "A", func: c[4] || "", off: [] }); n++;
    }
    keep(); render(); SSP.toast(`${t("imported")}: ${n}`, n ? "ok" : "err");
  }

  async function word() {
    try {
      const reg = register(), st = stats();
      const blob = await SSP.wordDoc.compose(async (k, page) => [
        k.caption(`${t("re_title")} (${reg.length})`),
        k.table(reg, [
          { title: "№", weight: 0.55, center: true, get: (r, i) => String(i + 1) }, { title: t("re_time"), weight: 0.95, center: true, get: r => SSP.time.fmt(r.s.start).slice(0, 8) },
          { title: t("re_unit"), weight: 1.1, get: r => r.u.zh }, { title: t("col_py"), weight: 1.4, get: r => r.u.py }, { title: t("vc_meaning"), weight: 1.7, get: r => r.u.mean },
          { title: t("re_group"), weight: 0.7, center: true, get: r => r.u.group }, ...(units.some(u => u.func) ? [{ title: t("re_func"), weight: 1.3, get: r => r.u.func }] : [])], page),
        k.para("", { before: 200 }), k.caption(t("re_stats")),
        k.table([...st.rows, { g: "", units: units.length, k: st.total, pct: pct(st.total, st.total) }], [
          { title: t("re_group"), weight: 3, get: r => r.g ? `${r.g}. ${t("re_" + r.g)}` : t("re_total") }, { title: t("re_units"), weight: 1, center: true, get: r => String(r.units) },
          { title: t("re_uses"), weight: 1, center: true, get: r => String(r.k) }, { title: t("ex_share"), weight: 1, center: true, get: r => r.pct }], page),
        k.para("")], 10);
      SSP.download(SSP.wordDoc.fileName(t("re_file")), blob); SSP.toast(t("exported") + ": Word", "ok");
    } catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
  }

  const open = () => { $("#reModal").classList.remove("hidden"); render(); };
  const close = () => $("#reModal").classList.add("hidden");
  function init() {
    $("#reClose").addEventListener("click", close);
    $("#reModal").addEventListener("click", e => { if (e.target.id === "reModal") close(); });
    const n = $("#reNew"), go = () => { add(n.value); n.value = ""; };
    n.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter" && !e.isComposing) go(); });
    $("#btnReAdd").addEventListener("click", go);
    $("#btnReImport").addEventListener("click", async () => { const f = await SSP.pickFile(".csv,.tsv,.txt"); if (f) importText(await SSP.readText(f)); });
    $("#btnReWord").addEventListener("click", word);
  }
  return { init, open, add, importText, register, stats, all: () => units.map(({ n, ...u }) => ({ ...u, off: [...u.off] })), load(l) { units = (l || []).map(u => ({ off: [], ...u })); openUnit = null; }, get size() { return units.length; } };
})();
