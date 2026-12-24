/* Subtitle Studio Pro — components/thesis.js
   Dissertation mode. Next to the film stands an analysis card: the unit, its
   group and function, the English and the Uzbek solution, the strategy and the
   three criteria; the overall grade follows from them by the rule of the work.
   From the cards come the tables of the chapter and the appendices. The app
   counts and lays out; every judgement on the card is the researcher's. */
"use strict";
SSP.thesis = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el, C = SSP.cards;
  const t = k => SSP.i18n.t(k);
  const FUNCS = ["fn_symbol", "fn_plot", "fn_char", "fn_comic", "fn_place", "fn_address"];
  let on = false, tab = "card", cards = [], ref = null, cur = null, only = "all";     // cur: the open card
  let offer = null;

  const keep = () => { offer?.remove(); offer = null; SSP.bus.emit("thesis:change", cards.length); return SSP.project.saveNow(false); };
  const simp = s => SSP.hanzi.convert(s, "simp");
  const zhOf = s => SSP.cueText.part(s.text, "zh"), trOf = s => SSP.cueText.part(s.text, "tr");
  const cueOf = c => SSP.model.get(c.id);
  const inOrder = () => [...cards].sort((a, b) => a.start - b.start);
  const nth = c => inOrder().indexOf(c) + 1;
  const stName = n => n ? t(C.STRATEGIES[n - 1][0]) : "";
  const pct = (k, n) => { const c = /^(uz|ru)$/.test(SSP.settings.get().lang); return (n ? k / n * 100 : 0).toFixed(1).replace(".", c ? "," : ".") + " %"; };

  /* ---------------- The second subtitle file (TM-1) ---------------- */
  async function openRef() {
    const f = await SSP.pickFile(".srt,.vtt,.ass,.ssa,.sbv"); if (!f) return;
    try {
      const subs = SSP.parsers.detectAndParse(f.name, await SSP.readText(f)); if (!subs.length) throw new Error("0");
      const list = subs.map(s => [+s.start, +s.end, String(s.text).replace(/<[^>]+>/g, "").replace(/\s*\n\s*/g, " ").trim()]);
      const d = C.shift(list, SSP.model.all().map(s => [s.start, s.end]));
      ref = { name: f.name, shift: d ?? 0, list }; keep(); render();
      SSP.toast(d == null ? t("th_noshift") : t("th_shift").replace("{s}", (d > 0 ? "+" : "") + d), d == null ? "err" : "ok", 6000);
    } catch (e) { SSP.toast("SRT: " + e.message, "err", 5000); }
  }
  function refText(s) {
    if (!ref) return "";
    return ref.list.filter(([a, b]) => { const o = Math.min(b + ref.shift, s.end) - Math.max(a + ref.shift, s.start); return o > 0.3 || o > (s.end - s.start) * 0.4 || o > (b - a) * 0.5; }).map(x => x[2]).join(" ");
  }

  /* ---------------- Cards ---------------- */
  /** Register units inside a line, longest first. */
  const unitsIn = s => { const z = simp(zhOf(s)); return SSP.realia.all().filter(u => !u.off.includes(s.id) && z.includes(simp(u.zh))).sort((a, b) => b.zh.length - a.zh.length); };
  const cardOf = (s, zh) => cards.find(c => c.id === s.id && simp(c.zh) === simp(zh));
  function make(s, u) {
    const c = { id: s.id, start: s.start, zh: u.zh, py: u.py || SSP.cueText.pinyinLine(u.zh), mean: u.mean || "", group: u.group || "", func: u.func || "", vis: "", visNote: "", en: refText(s), st: 0, den: "", prag: "", tech: "", neg: false, uz: trOf(s), why: "" };
    cards.push(c); cur = c; keep(); render(); return c;
  }
  function openCard(c) { cur = c; const s = cueOf(c); if (s) SSP.nav.jump(() => { SSP.model.select(s.id, false); SSP.player.seek(s.start + 0.01); }); tab = "card"; render(); }
  function drop(c) { const i = cards.indexOf(c); cards.splice(i, 1); cur = null; keep(); render(); offer = SSP.toastAction(t("hs_deleted"), t("undo"), () => { cards.splice(i, 0, c); cur = c; keep(); render(); }); }
  function follow() {
    for (const c of cards) { const s = cueOf(c); if (s) c.start = s.start; else { const x = SSP.model.all().find(q => Math.abs(q.start - c.start) < 0.02); if (x) c.id = x.id; } }
    if (on) render();
  }
  /** The line the pane is about: the one chosen last, or where the film was stopped. */
  let shown = null;
  const here = () => SSP.model.get(shown) || SSP.lesson.current();
  /** Places to work on: every use from the register, and lines that already have a card. */
  function places() {
    const ids = new Set(cards.map(c => c.id));
    const all = SSP.realia.register().filter(r => only === "all" || only === r.u.group || (only === "open" && !cardOf(r.s, r.u.zh))).map(r => r.s);
    if (only === "cards" || only === "all") for (const id of ids) { const s = SSP.model.get(id); if (s) all.push(s); }
    return [...new Set(all)].sort((a, b) => a.start - b.start);
  }
  function step(d) {
    const p = places(); if (!p.length) { SSP.toast(t(SSP.realia.size ? "th_none" : "th_noreg"), "", 5000); return; }
    const at = here()?.start ?? 0;
    const s = d > 0 ? p.find(x => x.start > at + 0.01) || p[0] : [...p].reverse().find(x => x.start < at - 0.01) || p[p.length - 1];
    SSP.player.video.pause(); SSP.model.select(s.id, false); SSP.player.seek(s.start + 0.01);
  }

  /* ---------------- The card on the page ---------------- */
  const F = (label, node, cls = "") => el("label", { class: "tf " + cls }, [el("span", { text: t(label) }), node]);
  const quiet = e => e.stopPropagation();
  const input = (c, k, o = {}) => { const n = el(o.area ? "textarea" : "input", { class: "inp", ...(!o.area && { type: "text" }), ...(o.list && { list: o.list }), ...(o.ph && { placeholder: o.ph }), onchange: e => { c[k] = e.target.value.trim(); keep(); if (o.redraw) render(); }, onkeydown: quiet }); n.value = c[k] || ""; return n; };
  const choose = (c, k, list, after) => { const n = el("select", { onchange: e => { c[k] = k === "st" ? +e.target.value : e.target.value; after?.(); keep(); render(); } }, [el("option", { value: k === "st" ? "0" : "", text: "—" }), ...list.map(([v, x]) => el("option", { value: v, text: x }))]); n.value = c[k] || (k === "st" ? "0" : ""); return n; };
  const DEG = () => [["full", t("dg_full")], ["part", t("dg_part")], ["no", t("dg_no")]];
  const gradeTag = c => { const g = C.grade(c); return el("span", { class: "grade g-" + (g || "none"), text: g ? t("gr_" + g) : t("gr_open") }); };

  function cardForm(c) {
    const om = c.st === C.OMITTED, s = cueOf(c), same = SSP.realia.register().filter(r => simp(r.u.zh) === simp(c.zh) && r.s.id !== c.id);
    const neg = el("input", { type: "checkbox", onchange: e => { c.neg = e.target.checked; keep(); render(); } }); neg.checked = !!c.neg;
    const vis = choose(c, "vis", [["yes", t("vs_yes")], ["no", t("vs_no")]]);
    return el("div", { class: "tcard" }, [
      el("div", { class: "tc-head" }, [el("b", { text: `№ ${nth(c)}` }), el("span", { class: "mono muted", text: SSP.time.fmt(c.start).slice(0, 8) }), gradeTag(c)]),
      el("div", { class: "tgrid" }, [
        F("re_unit", input(c, "zh", { redraw: true })), F("col_py", input(c, "py")), F("th_mean", input(c, "mean")),
        F("re_group", choose(c, "group", C.GROUPS.map(g => [g, `${g}. ${t("re_" + g)}`]))), F("re_func", input(c, "func", { list: "thFuncs" })),
        F("th_vis", el("span", { class: "two" }, [vis, input(c, "visNote", { ph: t("th_visnote") })])),
        F("th_tm1", input(c, "en", { area: true, ph: om ? t("th_omitted") : "" }), "wide"),
        F("strategy", choose(c, "st", C.STRATEGIES.map(([k], i) => [i + 1, `${i + 1}. ${t(k)}`]), () => { if (c.st === C.OMITTED) c.tech = ""; }), "wide"),
        ...(c.st ? [el("p", { class: "hint wide", text: t("sd_" + c.st) + " · " + t("pl_" + C.STRATEGIES[c.st - 1][1]) })] : []),
        F("th_den", choose(c, "den", DEG())), F("th_prag", choose(c, "prag", DEG())),
        F("th_tech", om ? el("span", { class: "muted na", text: t("th_na") }) : choose(c, "tech", [["yes", t("yes_")], ["no", t("no_")]])),
        el("label", { class: "check wide" }, [neg, el("span", { text: t("th_neg") })]),
        F("th_tm2", input(c, "uz", { area: true }), "wide"), F("th_why", input(c, "why", { area: true }), "wide")
      ]),
      ...(same.length ? [el("details", { class: "same" }, [el("summary", { text: t("th_same").replace("{n}", same.length) }), ...same.slice(0, 60).map(r => el("button", { class: "same-l", onclick: () => { SSP.nav.jump(() => { SSP.model.select(r.s.id, false); SSP.player.seek(r.s.start + 0.01); }); } }, [el("span", { class: "mono muted", text: SSP.time.fmt(r.s.start).slice(0, 8) }), el("span", { text: zhOf(r.s) }), ...(ref ? [el("em", { text: refText(r.s) })] : []), el("span", { class: "tr", text: trOf(r.s) })]))])] : []),
      el("div", { class: "row" }, [
        el("button", { class: "btn outline", text: t("ex_add"), title: t("ex_add_hint"), onclick: async () => { if (!s) return; SSP.model.select(s.id, false); await SSP.examples.addSelected(); SSP.examples.note(s, { strategy: stName(c.st), analysis: c.why }); } }),
        el("button", { class: "btn outline", text: "Word", title: t("th_cardword"), onclick: () => cardWord(c) }),
        el("button", { class: "btn danger", text: t("delete_sub"), onclick: () => drop(c) })])
    ]);
  }
  function renderCard(box) {
    const s = here(); if (!s) { box.replaceChildren(el("p", { class: "hint", text: t("no_subs") })); return; }
    const units = unitsIn(s), own = cards.filter(c => c.id === s.id), extra = own.filter(c => !units.some(u => simp(u.zh) === simp(c.zh)));
    if (!cur || cur.id !== s.id) cur = own[0] || null;
    const chip = (zh, group, c, u) => el("button", { class: "tag" + (c && c === cur ? " on" : ""), "aria-pressed": !!c && c === cur, title: t(c ? "th_opencard" : "th_newcard"), onclick: () => { c ? (cur = c, render()) : make(s, u); } }, [document.createTextNode(`${c ? "✓ " : "+ "}${zh}`), ...(group ? [el("b", { text: " " + group })] : [])]);
    const free = el("input", { class: "inp", type: "text", placeholder: t("th_free"), onkeydown: e => { quiet(e); if (e.key === "Enter" && !e.isComposing) add(); } });
    const add = () => { const v = free.value.trim(); if (!v) return; const c = cardOf(s, v); c ? (cur = c, render()) : make(s, { zh: v }); };
    box.replaceChildren(
      el("div", { class: "tline" }, [el("div", { class: "tl-zh", text: zhOf(s) || "—" }), ...(ref ? [el("div", { class: "tl-en", text: refText(s) || "—" })] : []), el("div", { class: "tl-tr", text: trOf(s) })]),
      el("div", { class: "tags" }, [...units.map(u => chip(u.zh, u.group, cardOf(s, u.zh), u)), ...extra.map(c => chip(c.zh, c.group, c))]),
      ...(cur ? [cardForm(cur)] : [el("p", { class: "hint", text: t(units.length ? "th_pick" : SSP.realia.size ? "th_empty" : "th_noreg") })]),
      el("div", { class: "row" }, [free, el("button", { class: "btn outline", text: t("re_add"), onclick: add })]));
  }

  /* ---------------- Results ---------------- */
  const table = (head, rows) => el("table", { class: "tt" }, [el("tr", {}, head.map(h => el("th", { text: h }))), ...rows.map(r => el("tr", {}, r.map((x, i) => el(i ? "td" : "th", { text: x }))))]);
  const GR = ["full", "part", "loss"], SEVEN = [1, 2, 3, 4, 5, 6, 7];
  function sceneMap() {
    if (!SSP.scenes.size || !SSP.realia.size) return [el("p", { class: "hint", text: t("th_mapneed") })];
    const reg = SSP.realia.register(), rows = SSP.scenes.list().map(x => { const ids = new Set(x.lines.map(l => l.id)), r = reg.filter(q => ids.has(q.s.id)); return { x, n: r.length, per: x.lines.length ? r.length / x.lines.length * 100 : 0, g: C.GROUPS.map(g => r.filter(q => q.u.group === g).length) }; });
    const top = Math.max(1, ...rows.map(r => r.n));
    return [el("div", { class: "tmap" }, rows.map(r => el("button", { title: `${SSP.scenes.label(r.x.n)} · ${SSP.time.fmt(r.x.start).slice(0, 8)} · ${r.n} ${t("re_uses").toLowerCase()} / ${r.x.lines.length}`, "aria-label": `${SSP.scenes.label(r.x.n)}: ${r.n}`, onclick: () => SSP.scenes.go(r.x.n) }, r.g.map((k, i) => k ? el("i", { class: "m" + C.GROUPS[i], style: `height:${k / top * 100}%` }) : null).filter(Boolean)))),
      el("div", { class: "tleg" }, C.GROUPS.map(g => el("span", {}, [el("i", { class: "m" + g }), document.createTextNode(`${g}. ${t("re_" + g)}`)]))),
      el("p", { class: "hint", text: t("th_maptop") + " " + [...rows].sort((a, b) => b.n - a.n).slice(0, 5).filter(r => r.n).map(r => `${SSP.scenes.label(r.x.n)} (${r.n})`).join(", ") })];
  }
  function renderResults(box) {
    const st = C.stats(cards), open = inOrder().filter(c => !C.done(c));
    box.replaceChildren(
      el("div", { class: "tags" }, [el("span", { class: "tag" }, [document.createTextNode(t("th_cards") + " "), el("b", { text: st.n })]), el("span", { class: "tag" }, [document.createTextNode(t("th_done") + " "), el("b", { text: st.done })]), ...st.grades.map(g => el("span", { class: "grade g-" + g.key, text: `${t("gr_" + g.key)}: ${g.k}` }))]),
      el("div", { class: "row" }, [el("button", { class: "btn primary", text: t("th_word"), ...(st.n || SSP.realia.size ? {} : { disabled: "" }), onclick: word }), el("button", { class: "btn outline", text: t("th_import"), onclick: importCards }), el("button", { class: "btn outline", text: t("re_title"), onclick: () => SSP.realia.open() })]),
      ...(open.length ? [el("details", { class: "same" }, [el("summary", { text: t("th_todo").replace("{n}", open.length) }), ...open.map(c => el("button", { class: "same-l", onclick: () => openCard(c) }, [el("span", { class: "mono muted", text: SSP.time.fmt(c.start).slice(0, 8) }), el("span", { text: c.zh }), el("em", { text: missing(c) })]))])] : []),
      ...(st.st ? [el("h4", { text: `${t("th_t_st")} (${st.st})` }), table([t("strategy"), t("ex_cases"), t("ex_share")], st.strategies.filter(r => r.k).map(r => [`${r.key}. ${stName(r.key)}`, r.k, pct(r.k, st.st)])),
        el("p", { class: "hint", text: `${t("pl_f")}: ${st.poles.f} · ${t("pl_m")}: ${st.poles.m} · ${t("pl_d")}: ${st.poles.d}${st.poles.o ? ` · ${t("pl_0")}: ${st.poles.o}` : ""}` }),
        el("h4", { text: t("th_t_gs") }), table([t("re_group"), ...SEVEN], st.groupStrategy.map(r => [r.key, ...r.cells.map(x => x || "")]))] : [el("p", { class: "hint", text: t("th_nocards") })]),
      ...(st.gr ? [el("h4", { text: `${t("th_t_gg")} (${st.gr})` }), table([t("re_group"), ...GR.map(g => t("gr_" + g))], st.byGroup.map(r => [`${r.key}. ${t("re_" + r.key)}`, ...r.cells.map(x => x || "")]))] : []),
      ...(st.byFunc.length ? [el("h4", { text: t("th_t_fs") }), table([t("re_func"), ...SEVEN], st.byFunc.map(r => [r.key, ...r.cells.map(x => x || "")]))] : []),
      el("h4", { text: t("th_map") }), ...sceneMap(),
      el("h4", { text: t("th_ref") }), el("div", { class: "row" }, [el("button", { class: "btn outline", text: t(ref ? "th_refnew" : "th_refopen"), onclick: openRef }), ...(ref ? [el("span", { class: "muted", text: ref.name }), shiftBox()] : [el("span", { class: "hint", text: t("th_refhint") })])]));
  }
  function shiftBox() { const n = el("input", { class: "inp", type: "number", step: "0.05", style: "width:6rem", onchange: e => { ref.shift = +e.target.value || 0; keep(); render(); }, onkeydown: quiet }); n.value = ref.shift; return el("label", { class: "check" }, [el("span", { text: t("th_shiftlab") }), n]); }
  const missing = c => [!c.group && "re_group", !c.st && "strategy", !c.neg && !c.den && "th_den", !c.neg && !c.prag && "th_prag", !c.neg && !c.tech && c.st !== C.OMITTED && "th_tech"].filter(Boolean).map(t).join(", ");

  /* ---------------- Word ---------------- */
  const deg = v => v ? t("dg_" + v) : "";
  const tech = c => c.st === C.OMITTED ? t("th_na") : c.tech ? t(c.tech === "yes" ? "yes_" : "no_") : "";
  const visual = c => c.vis ? t("vs_" + c.vis) + (c.visNote ? ` (${c.visNote})` : "") : "";
  const english = c => c.st === C.OMITTED && !c.en ? `(${t("th_omitted")})` : c.en;
  const overall = c => { const g = C.grade(c); return g ? t("gr_" + g) : ""; };
  const cardRows = c => [["th_no", `№ ${nth(c)}`], ["re_time", SSP.time.fmt(c.start).slice(0, 8)], ["re_unit", c.zh], ["col_py", c.py], ["th_mean", c.mean], ["re_group", c.group ? `${c.group}. ${t("re_" + c.group)}` : ""], ["re_func", c.func], ["th_vis", visual(c)],
    ["th_tm1", english(c) + (c.st ? ` → ${c.st}. ${stName(c.st)}` : "")], ["th_den", deg(c.den)], ["th_prag", deg(c.prag)], ["th_tech", tech(c)], ["gr_all", overall(c)], ["th_tm2", c.uz], ["th_why", c.why]].filter(r => r[1]);
  const cardTable = (k, c, page) => k.table(cardRows(c), [{ title: t("th_field"), weight: 1, get: r => t(r[0]) }, { title: t("th_value"), weight: 1.6, get: r => r[1] }], page);
  async function save(suffix, fill) {
    try { await SSP.cueText.loadPinyin().catch(() => {}); SSP.download(SSP.wordDoc.fileName(suffix), await SSP.wordDoc.compose(fill, 11)); SSP.toast(t("exported") + ": Word", "ok"); }
    catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
  }
  const cardWord = c => save(`${t("th_cardfile")}_${nth(c)}`, async (k, page) => [k.caption(`${t("th_card")} № ${nth(c)}`), cardTable(k, c, page), k.para("")]);
  function word() {
    const list = inOrder(), st = C.stats(cards), reg = SSP.realia.size ? SSP.realia.register() : [], num = (x, w = 0.6) => ({ weight: w, center: true, ...x });
    return save(t("th_file"), async (k, page) => {
      const out = [], put = (cap, ...body) => out.push(k.caption(cap), ...body, k.para("", { before: 160 }));
      if (st.st) {
        put(`${t("th_t_st")} (${st.st})`, k.table(st.strategies.filter(r => r.k), [{ title: t("strategy"), weight: 3, get: r => stName(r.key) }, num({ title: t("ex_cases"), get: r => String(r.k) }, 1.2), num({ title: t("ex_share"), get: r => pct(r.k, st.st) }, 1.2)], page));
        put(t("th_t_gs"), k.table(st.groupStrategy, [{ title: t("re_group"), weight: 2.4, get: r => `${r.key}. ${t("re_" + r.key)}` }, ...SEVEN.map((n, i) => num({ title: String(n), get: r => r.cells[i] ? String(r.cells[i]) : "–" })), num({ title: t("re_total"), get: r => String(r.n) }, 0.8)], page), k.para(SEVEN.map(n => `${n} – ${stName(n).toLowerCase()}`).join(", ") + "."));
      }
      if (st.gr) put(`${t("th_t_gg")} (${st.gr})`, k.table([...st.byGroup, { key: "", n: st.gr, cells: st.grades.map(g => g.k) }], [{ title: t("re_group"), weight: 2.4, get: r => r.key ? `${r.key}. ${t("re_" + r.key)}` : t("re_total") }, ...GR.map((g, i) => num({ title: t("gr_" + g), get: r => String(r.cells[i]) }, 1)), num({ title: t("re_total"), get: r => String(r.n) }, 0.8)], page));
      if (st.byFunc.length) put(t("th_t_fs"), k.table(st.byFunc, [{ title: t("re_func"), weight: 2.4, get: r => r.key }, ...SEVEN.map((n, i) => num({ title: String(n), get: r => r.cells[i] ? String(r.cells[i]) : "–" })), num({ title: t("re_total"), get: r => String(r.n) }, 0.8)], page));
      const uz = list.filter(c => c.uz && c.why);
      if (uz.length) put(t("th_t_uz"), k.table(uz, [{ title: t("re_unit"), weight: 1.5, get: c => c.zh + (c.py ? ` (${c.py})` : "") }, { title: t("th_tm1"), weight: 1.4, get: english }, { title: t("th_tm2"), weight: 1.8, get: c => c.uz }, { title: t("th_why"), weight: 2, get: c => c.why }], page));
      if (list.length) {
        put(`${t("th_t_3")} (1). ${t("th_t_src")}`, k.table(list, [num({ title: "№", get: (c, i) => String(i + 1) }), num({ title: t("re_time"), get: c => SSP.time.fmt(c.start).slice(0, 8) }, 1.1), { title: t("re_unit"), weight: 1.4, get: c => c.zh }, { title: t("th_pymean"), weight: 2.4, get: c => [c.py, c.mean].filter(Boolean).join(" – ") }, num({ title: t("re_group"), get: c => c.group }, 0.8), { title: t("re_func"), weight: 1.3, get: c => c.func }], page));
        put(`${t("th_t_3")} (2). ${t("th_t_ev")}`, k.table(list, [num({ title: "№", get: (c, i) => String(i + 1) }), { title: t("th_vis1"), weight: 1.1, get: visual }, { title: t("th_tm1"), weight: 1.9, get: english }, num({ title: t("th_s1"), get: c => c.st ? String(c.st) : "" }), num({ title: t("th_s2"), get: c => deg(c.den) }, 0.95), num({ title: t("th_s3"), get: c => deg(c.prag) }, 0.95), num({ title: t("th_s4"), get: tech }, 1.45), num({ title: t("gr_all"), get: overall }, 1.2)], page), k.para(SEVEN.map(n => `${n} – ${stName(n).toLowerCase()}`).join(", ") + "."));
      }
      if (reg.length) put(`${t("re_title")} (${reg.length})`, k.table(reg, [num({ title: "№", get: (r, i) => String(i + 1) }), num({ title: t("re_time"), get: r => SSP.time.fmt(r.s.start).slice(0, 8) }, 1.1), { title: t("re_unit"), weight: 1.3, get: r => r.u.zh }, { title: t("col_py"), weight: 1.6, get: r => r.u.py }, { title: t("vc_meaning"), weight: 2, get: r => r.u.mean }, num({ title: t("re_group"), get: r => r.u.group }, 0.8)], page));
      return out;
    });
  }

  /* ---------------- Cards from a file ---------------- */
  const pickKey = (v, keys) => { const x = v.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").trim(); return keys.find(([, list]) => list.some(p => x.startsWith(p)))?.[0] || ""; };
  const D3 = [["full", ["to'liq", "full", "полн", "完全"]], ["part", ["qisman", "part", "части", "部分"]], ["no", ["yo'q", "no", "нет", "无"]]], YN = [["yes", ["ha", "bor", "yes", "да", "есть", "是", "有"]], ["no", ["yo'q", "no", "нет", "否", "无"]]];
  /** time; unit; pinyin; meaning; group; function; visual; TM-1; strategy no.; den.; prag.; tech.; negative; TM-2; reason */
  function importText(text) {
    let n = 0, lost = 0;
    for (const l of text.replace(/^\ufeff/, "").split(/\r?\n/)) {
      const c = (l.match(/("([^"]|"")*"|[^;]*)(;|$)/g) || []).map(x => x.replace(/;$/, "").trim().replace(/^"|"$/g, "").replace(/""/g, '"')), at = SSP.time.parse(c[0] || "");
      if (!c[1] || !Number.isFinite(at)) continue;
      const q = simp(c[1]), s = SSP.model.all().filter(x => simp(zhOf(x)).includes(q)).sort((a, b) => Math.abs(a.start - at) - Math.abs(b.start - at))[0];
      if (!s || Math.abs(s.start - at) > 60) { lost++; continue; }
      if (cardOf(s, c[1])) continue;
      const vis = /^(.*?)(?:\s*\((.*)\))?$/.exec(c[6] || "");
      cards.push({ id: s.id, start: s.start, zh: c[1], py: c[2] || "", mean: c[3] || "", group: C.GROUPS.includes(c[4]) ? c[4] : "", func: c[5] || "", vis: pickKey(vis[1] || "", YN), visNote: vis[2] || "", en: c[7] || "", st: +c[8] >= 1 && +c[8] <= 7 ? +c[8] : 0, den: pickKey(c[9] || "", D3), prag: pickKey(c[10] || "", D3), tech: +c[8] === 7 ? "" : pickKey(c[11] || "", YN), neg: pickKey(c[12] || "", YN) === "yes", uz: c[13] || "", why: c[14] || "" }); n++;
    }
    keep(); render(); return { n, lost };
  }
  async function importCards() { const f = await SSP.pickFile(".csv,.txt"); if (!f) return; const r = importText(await SSP.readText(f)); SSP.toast(`${t("imported")}: ${r.n}${r.lost ? ` · ${t("th_lost").replace("{n}", r.lost)}` : ""}`, r.n ? "ok" : "err", 6000); }

  /* ---------------- Mode ---------------- */
  function render() {
    if (!on) return;
    const pane = $("#thBody"), keepTop = pane.scrollTop, a = document.activeElement;
    if (pane.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== "checkbox") { if (render.wait) return; render.wait = true; a.addEventListener("blur", () => { render.wait = false; setTimeout(render, 0); }, { once: true }); return; }   // never redraw under the hands
    for (const b of SSP.dom.$$("#thTabs button")) { b.classList.toggle("primary", b.dataset.tab === tab); b.setAttribute("aria-pressed", b.dataset.tab === tab); }
    $("#thNav").classList.toggle("hidden", tab !== "card");
    tab === "card" ? renderCard(pane) : renderResults(pane);
    pane.scrollTop = keepTop;
    $("#thFuncs").replaceChildren(...[...new Set([...FUNCS.map(t), ...cards.map(c => c.func)].filter(Boolean))].map(v => el("option", { value: v })));
    $("#thCount").textContent = `${cards.filter(C.done).length} / ${cards.length}`;
  }
  function toggle(x = !on) {
    on = x; if (on) SSP.lesson.toggle(false);
    document.body.classList.toggle("thesis", on); $("#btnThesis").classList.toggle("primary", on); $("#btnThesis").setAttribute("aria-pressed", on);
    if (on) { SSP.cueText.loadPinyin().catch(() => {}); if (document.body.classList.contains("phone")) SSP.ui.tab("edit"); shown = SSP.lesson.current()?.id ?? null; render(); }
    SSP.bus.emit("ui:change");
  }
  function init() {
    $("#btnThesis").addEventListener("click", () => toggle());
    $("#thClose").addEventListener("click", () => toggle(false));
    for (const b of SSP.dom.$$("#thTabs button")) b.addEventListener("click", () => { tab = b.dataset.tab; $("#thBody").scrollTop = 0; render(); });
    $("#thPrev").addEventListener("click", () => step(-1)); $("#thNext").addEventListener("click", () => step(1));
    $("#thOnly").addEventListener("change", e => { only = e.target.value; });
    const line = id => { if (id == null || id === shown) return; shown = id; if (on && tab === "card") { $("#thBody").scrollTop = 0; render(); } };
    SSP.bus.on("model:select", line); SSP.bus.on("player:playstate", playing => { if (!playing) line(SSP.lesson.current()?.id); }); SSP.bus.on("model:change", follow);
    ["realia:change", "scenes:change", "i18n:change"].forEach(e => SSP.bus.on(e, render));
    SSP.bus.on("lesson:change", () => { if (on && SSP.cueText.view.on) toggle(false); });
  }
  return { init, toggle, importText, openCard, make, refText, get on() { return on; }, get cards() { return cards; }, get size() { return cards.length; },
    all: () => ({ cards: cards.map(c => ({ ...c })), ref }), load(d) { cards = (d?.cards || []).map(c => ({ ...c })); ref = d?.ref || null; cur = null; shown = null; follow(); if (on) render(); } };
})();
