/* Subtitle Studio Pro — components/scenes.js
   The film as scenes: first guessed from the long pauses between lines, then
   named, joined and divided by hand. A scene can be opened, played, marked for
   the cutter or ticked as rows. Saved with the project. */
"use strict";
SSP.scenes = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const MIN = 5, GAPS = [5, 8, 10, 15, 20, 30];        // fewest lines of a guessed scene; pauses to choose from, seconds
  let marks = [];                                      // [{ id, start, name }]: the line each scene begins with
  let first = new Map();                               // cue id → number of the scene it begins
  let now = -1, offer = null;

  /* ---------------- Guessing ---------------- */
  /** Indexes of the lines that open a scene. Pure. */
  function guess(subs, gap) {
    if (!subs.length) return [];
    const s = [{ i: 0, g: Infinity }];
    let end = subs[0].end;
    for (let i = 1; i < subs.length; i++) { if (subs[i].start - end >= gap) s.push({ i, g: subs[i].start - end }); end = Math.max(end, subs[i].end); }
    for (;;) {                                         // a few stray lines join the nearer neighbour
      const k = s.findIndex((x, n) => (s[n + 1]?.i ?? subs.length) - x.i < MIN);
      if (k < 0 || s.length < 2) return s.map(x => x.i);
      s.splice(k > 0 && s[k].g <= (s[k + 1]?.g ?? Infinity) ? k : k + 1, 1);
    }
  }

  /* ---------------- The scenes ---------------- */
  function list() {
    const subs = SSP.model.all(); if (!marks.length || !subs.length) return [];
    return marks.map((m, n) => {
      const a = n ? m.start : -1, b = marks[n + 1]?.start ?? Infinity;
      const ls = subs.filter(s => s.start >= a - 0.001 && s.start < b - 0.001);
      return { n, name: m.name, lines: ls, start: ls[0]?.start ?? m.start, end: ls.reduce((x, s) => Math.max(x, s.end), m.start) };
    });
  }
  function index() { first = new Map(marks.map((m, n) => [m.id, n])); }
  function follow() {                                  // moved times, deleted lines, reopened files
    if (!marks.length) return;
    const all = SSP.model.all(); if (!all.length) return;
    for (const m of marks) {
      if (m.lost && SSP.model.get(m.lost)) { m.id = m.lost; delete m.lost; }      // the deletion was undone
      const s = SSP.model.get(m.id);
      if (s) m.start = s.start;
      else { const x = all.find(c => c.start >= m.start - 0.02); if (x) { m.lost = m.id; m.id = x.id; m.start = x.start; } }
    }
    marks.sort((a, b) => a.start - b.start);
    marks = marks.filter((m, i) => !i || m.id !== marks[i - 1].id);
    index(); bar(); render();
  }
  const copy = () => marks.map(m => ({ ...m }));
  function changed() { offer?.remove(); offer = null; index(); now = -1; bar(); render(); SSP.bus.emit("scenes:change"); SSP.project.saveNow(false); }
  function undoable(text, change) { const old = copy(); change(); changed(); offer = SSP.toastAction(text, t("undo"), () => { marks = old; changed(); }); }

  function auto() {
    const subs = SSP.model.all(); if (!subs.length) return;
    const gap = +$("#scGap").value, names = new Map(marks.filter(m => m.name).map(m => [m.id, m.name]));
    undoable(t("sc_made"), () => { marks = guess(subs, gap).map(i => ({ id: subs[i].id, start: subs[i].start, name: names.get(subs[i].id) || "" })); });
  }
  /** A scene starts at the selected line. */
  function divide() {
    const s = SSP.model.selected; if (!s) { SSP.toast(t("nothing_selected"), "err"); return; }
    if (first.has(s.id)) return;
    const head = SSP.model.all()[0];
    undoable(t("sc_divided"), () => {
      if (!marks.length) marks.push({ id: head.id, start: head.start, name: "" });
      if (s !== head) marks.push({ id: s.id, start: s.start, name: "" });
      marks.sort((a, b) => a.start - b.start);
    });
  }
  const join = n => undoable(t("sc_joined"), () => { const [m] = marks.splice(n, 1); if (!marks[n - 1].name) marks[n - 1].name = m.name; });
  const nth = n => t("sc_scene").replace("{n}", n + 1);
  const label = n => marks[n].name || nth(n);

  /* ---------------- Going there ---------------- */
  const at = () => of(SSP.player.duration ? SSP.player.time : SSP.model.selected?.start ?? 0);
  function of(x) {
    let n = 0; while (n + 1 < marks.length && marks[n + 1].start <= x + 0.05) n++;
    return n;
  }
  function go(n) {
    const m = marks[n]; if (!m) return;
    SSP.nav.jump(() => { close(); SSP.model.select(m.id, false); SSP.player.seek(m.start + 0.01); });
    bar();
  }
  function bar() {
    $("#sceneBar").classList.toggle("hidden", !marks.length); if (!marks.length) return;
    const n = at(); if (n === now) return;
    now = n;
    $("#btnScene").textContent = `${n + 1} / ${marks.length} · ${label(n)}`;
    $("#btnScPrev").disabled = n === 0; $("#btnScNext").disabled = n === marks.length - 1;
    for (const r of SSP.dom.$$("#scList .sc")) r.classList.toggle("now", +r.dataset.n === n);
  }

  /* ---------------- Window ---------------- */
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  function render() {
    if ($("#scModal").classList.contains("hidden")) return;
    const subs = SSP.model.all(), g = $("#scGap"), v = g.value || "10";
    g.replaceChildren(...GAPS.map(x => el("option", { value: x, text: t("sc_gapopt").replace("{s}", x).replace("{n}", guess(subs, x).length) }))); g.value = v;
    $("#btnScAuto").disabled = !subs.length;
    $("#btnScAuto").textContent = t(marks.length ? "sc_again" : "sc_auto");
    const all = list(), here = marks.length ? at() : -1;
    $("#scList").replaceChildren(...all.map(x => {
      const name = el("input", { class: "inp", type: "text", maxlength: 80, placeholder: nth(x.n), "aria-label": t("sc_name"), onchange: e => { marks[x.n].name = e.target.value.trim(); changed(); }, onkeydown: e => { e.stopPropagation(); if (e.key === "Enter") e.target.blur(); } });
      name.value = x.name;
      return el("div", { class: "sc" + (x.n === here ? " now" : ""), "data-n": x.n }, [
        el("button", { class: "btn mono sc-n", title: t("sc_go"), onclick: () => go(x.n) }, [el("b", { text: x.n + 1 }), el("span", { text: SSP.time.fmt(x.start).slice(0, 8) })]),
        el("div", { class: "grow" }, [name, el("div", { class: "muted sc-first", text: `${t("hs_lines").replace("{n}", x.lines.length)} · ${mmss(x.end - x.start)} · ${SSP.cueText.listText(x.lines[0]?.text || "").replace(/\n/g, " ")}` })]),
        el("span", { class: "fv-in" }, [
          el("button", { class: "btn icon", title: t("sc_play"), "aria-label": t("sc_play"), text: "▶", onclick: () => { close(); SSP.favs.play([{ start: Math.max(0, x.start - 0.3), end: Math.min(SSP.player.duration, x.end + 0.5) }].filter(p => p.start < SSP.player.duration), true); } }),
          el("button", { class: "btn icon", title: t("sc_cut"), "aria-label": t("sc_cut"), text: "✂", onclick: () => { close(); SSP.cutter.setRange(x.start, x.end); } }),
          el("button", { class: "btn icon", title: t("cc_pick"), "aria-label": t("cc_pick"), text: "☑", onclick: () => { SSP.picks.set(x.lines.map(s => s.id)); go(x.n); } }),
          ...(x.n ? [el("button", { class: "btn icon", title: t("sc_join"), "aria-label": t("sc_join"), text: "⤴", onclick: () => join(x.n) })] : [])])
      ]);
    }));
    if (!marks.length) $("#scList").append(el("p", { class: "hint", text: t("sc_empty") }));
    $("#btnScWord").disabled = $("#btnScClear").disabled = !marks.length;
  }
  async function word() {
    try {
      const reg = SSP.realia.size ? SSP.realia.register() : null;
      const rows = list().map(x => { const ids = new Set(x.lines.map(s => s.id)); return { ...x, who: [...new Set(x.lines.map(s => s.speaker).filter(Boolean))].join(", "), re: reg?.filter(r => ids.has(r.s.id)).length }; });
      SSP.download(SSP.wordDoc.fileName(t("sc_file")), await SSP.wordDoc.table(rows, { size: 11, caption: t("sc_title"), columns: [
        { title: "№", weight: 0.5, center: true, get: r => String(r.n + 1) }, { title: t("sc_name"), weight: 2.4, get: r => r.name || nth(r.n) },
        { title: t("start"), weight: 1, center: true, get: r => SSP.time.fmt(r.start).slice(0, 8) }, { title: t("end"), weight: 1, center: true, get: r => SSP.time.fmt(r.end).slice(0, 8) },
        { title: t("sp_lines"), weight: 0.8, center: true, get: r => String(r.lines.length) }, ...(rows.some(r => r.who) ? [{ title: t("speaker"), weight: 2, get: r => r.who }] : []), ...(reg ? [{ title: t("sc_realia"), weight: 1, center: true, get: r => String(r.re) }] : [])] }));
      SSP.toast(t("exported") + ": Word", "ok");
    } catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
  }
  function open() { $("#scModal").classList.remove("hidden"); render(); $("#scList .now")?.scrollIntoView({ block: "center" }); }
  const close = () => $("#scModal").classList.add("hidden");

  function init() {
    $("#scClose").addEventListener("click", close);
    $("#scModal").addEventListener("click", e => { if (e.target.id === "scModal") close(); });
    $("#btnScAuto").addEventListener("click", auto); $("#btnScHere").addEventListener("click", divide); $("#btnScWord").addEventListener("click", word);
    $("#btnScClear").addEventListener("click", () => undoable(t("hs_deleted"), () => { marks = []; }));
    $("#btnScene").addEventListener("click", open);
    $("#btnScPrev").addEventListener("click", () => go(at() - 1)); $("#btnScNext").addEventListener("click", () => go(at() + 1));
    document.addEventListener("keydown", e => {
      if (!marks.length || !/^Page(Up|Down)$/.test(e.key) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector(".modal-backdrop:not(.hidden)")) return;
      e.preventDefault(); go(at() + (e.key === "PageUp" ? -1 : 1));
    });
    SSP.bus.on("model:change", follow); SSP.bus.on("model:select", bar); SSP.bus.on("player:time", bar);
    SSP.bus.on("i18n:change", () => { now = -1; bar(); render(); });
    bar();
  }
  return {
    init, open, go, of, divide, guess, list, all: copy, label,
    load(l) { marks = (l || []).filter(m => isFinite(m.start)).map(m => ({ id: m.id, start: +m.start, name: m.name || "" })); index(); now = -1; follow(); bar(); render(); SSP.bus.emit("scenes:change"); },
    /** Name of the scene that begins with this line, or "". */
    begins: id => first.has(id) ? label(first.get(id)) : "",
    get marks() { return marks; }, get size() { return marks.length; }
  };
})();
