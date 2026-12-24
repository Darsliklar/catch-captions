/* Subtitle Studio Pro — components/classroom.js
   Students' phones: a live quiz made from the film's lines and the "I did not
   understand" mark. Students join with their own code, which cannot control the
   film. Names and answers live in this tab only; nothing is stored or sent on. */
"use strict";
SSP.classroom = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k), MAX = 60, ABCD = "ABCD";
  const people = new Map();                    // sid → { c, name, got: right answers, ans: [option per question] }
  const marks = new Map();                     // cue id → Set of sid
  let quiz = null;                             // { list, i, open, stats }
  let joinOn = false;

  const send = (p, m) => { if (p.c?.open) p.c.send(JSON.stringify(m)); };
  const here = () => [...people.values()].filter(p => p.c?.open);
  const all = m => { for (const p of people.values()) send(p, typeof m === "function" ? m(p) : m); };

  /* ---------------- Joining ---------------- */
  function join(c) {
    const m = c.metadata || {}, sid = String(m.sid || "").slice(0, 40), name = String(m.name || "").replace(/\s+/g, " ").trim().slice(0, 24);
    if (!sid || !name || (!people.has(sid) && people.size >= MAX)) { c.close(); return; }
    const p = people.get(sid) || { sid, got: 0, ans: [] };
    if (p.c && p.c !== c) p.c.close();
    Object.assign(p, { c, name }); people.set(sid, p);
    c.on("data", raw => { let x; try { x = JSON.parse(raw); } catch (_) { return; } if (people.get(sid)?.c === c) receive(p, x); });
    const gone = () => { if (p.c === c) { p.c = null; changed(); } };
    c.on("close", gone); c.on("error", gone);
    current(p); changed();
  }
  function receive(p, x) {
    if (x?.c === "ans" && quiz?.open && x.k === quiz.i && Number.isInteger(x.o) && x.o >= 0 && x.o < 4 && p.ans[quiz.i] === undefined) {
      p.ans[quiz.i] = x.o; if (x.o === quiz.list[quiz.i].right) p.got++;
      changed();
      const now = here(); if (now.length && now.every(q => q.ans[quiz.i] !== undefined)) reveal();
    } else if (x?.c === "hm" && SSP.model.get(x.id)) {
      const s = marks.get(x.id) || new Set(); x.on ? s.add(p.sid) : s.delete(p.sid);
      s.size ? marks.set(x.id, s) : marks.delete(x.id);
      send(p, lines(p)); changed();
    }
  }

  /* ---------------- What a student sees ---------------- */
  function lines(p) {
    const s = SSP.lesson.current(), i = s ? SSP.model.index(s.id) : -1, v = SSP.remote.shown();
    return { t: "now", lines: i < 0 ? [] : SSP.model.all().slice(Math.max(0, i - 3), i + 1).map(x => [x.id, v.zh ? SSP.cueText.part(x.text, "zh") : "", v.tr ? SSP.cueText.part(x.text, "tr") : ""]).filter(x => x[1] || x[2]), marked: [...marks].filter(([, set]) => set.has(p.sid)).map(([id]) => id) };
  }
  function current(p) {
    if (!quiz) { send(p, lines(p)); return; }
    if (quiz.i < 0) { send(p, { t: "wait" }); return; }
    const q = quiz.list[quiz.i];
    if (!q) { send(p, end(p)); return; }
    send(p, { t: "q", k: quiz.i, n: quiz.list.length, kind: q.kind, text: q.text, hint: q.hint || "", options: q.options, mine: p.ans[quiz.i] ?? null, right: quiz.open ? null : q.right, got: p.got });
  }
  let lastLine = "";
  const pushLines = SSP.debounce(() => { if (quiz || !people.size) return; const k = JSON.stringify([SSP.lesson.current()?.id, SSP.remote.shown()]); if (k !== lastLine) { lastLine = k; all(lines); } }, 80);
  function ranking() { return [...people.values()].filter(p => p.ans.length).sort((a, b) => b.got - a.got || a.name.localeCompare(b.name)); }
  const place = p => 1 + [...people.values()].filter(x => x.got > p.got).length;
  const end = p => ({ t: "end", got: p.got, n: quiz.list.length, place: place(p), of: ranking().length });

  /* ---------------- Quiz ---------------- */
  const cue = s => ({ id: s.id, zh: SSP.cueText.part(s.text, "zh"), tr: SSP.cueText.part(s.text, "tr") });
  function source(src) {
    if (src === "fav") return SSP.favs.subs();
    if (src === "scene") { const id = SSP.lesson.current()?.id; return SSP.scenes.list().find(x => x.lines.some(s => s.id === id))?.lines || []; }
    return SSP.model.all();
  }
  function start({ src = "all", kind = "tr", n = 10 } = {}) {
    const kinds = kind === "mix" ? ["tr", "gap", "zh", "listen"] : [kind];
    const list = SSP.quizMake.make(source(src).map(cue), SSP.model.all().map(cue), { n, kinds, segment: SSP.cueText.segment, canHear: id => SSP.model.get(id).end <= SSP.player.duration });
    if (!list.length) { SSP.toast(t("cl_noq"), "err", 5000); return false; }
    SSP.player.video.pause(); SSP.favs.stop(); SSP.screen.hide();
    for (const [sid, p] of people) { if (!p.c?.open) people.delete(sid); else { p.got = 0; p.ans = []; } }
    quiz = { list, i: -1, open: false, src, kind }; joinOn = false;
    close(); SSP.screen.theater(true); next(); return true;
  }
  function next() {
    if (!quiz) return;
    if (quiz.open) { reveal(); return; }
    SSP.favs.stop(); SSP.player.video.pause();
    quiz.i = Math.min(quiz.i + 1, quiz.list.length); quiz.open = quiz.i < quiz.list.length;
    people.forEach(current); changed();
    if (quiz.open && quiz.list[quiz.i].kind === "listen") hear();
  }
  function reveal() { if (!quiz?.open) return; quiz.open = false; people.forEach(current); changed(); }
  function stop() { if (!quiz && !joinOn) return; quiz = null; joinOn = false; SSP.favs.stop(); SSP.player.video.pause(); lastLine = ""; all(lines); changed(); }
  function hear() { const s = SSP.model.get(quiz?.list[quiz.i]?.id); if (s && s.end <= SSP.player.duration) SSP.favs.play([{ start: Math.max(0, s.start - 0.1), end: s.end + 0.15 }], true, "quiz"); }
  const count = () => { const c = [0, 0, 0, 0]; for (const p of people.values()) if (p.ans[quiz.i] !== undefined) c[p.ans[quiz.i]]++; return c; };

  /* ---------------- The big screen ---------------- */
  function draw() {
    const box = $("#quizScreen"); box.classList.toggle("hidden", !quiz && !joinOn);
    if (!quiz) { if (joinOn) lobby(box); return; }
    const q = quiz.list[quiz.i];
    if (!q) { podium(box); return; }
    const c = count(), sum = c.reduce((a, b) => a + b, 0), top = Math.max(1, ...c);
    box.replaceChildren(
      el("div", { class: "qz-top" }, [el("span", { text: `${quiz.i + 1} / ${quiz.list.length} · ${t("cl_k_" + q.kind)}` }), el("span", { text: t("cl_answered").replace("{n}", sum).replace("{m}", Math.max(sum, here().length)) })]),
      el("div", { class: "qz-q" + (q.kind === "zh" ? " tr" : "") }, [...(q.kind === "listen" ? [el("button", { class: "btn primary qz-hear", text: "▶ " + t("vc_listen"), onclick: hear })] : []),
        el("div", { text: q.kind === "listen" && !quiz.open ? q.answer : q.text }), ...(q.hint ? [el("small", { text: q.hint })] : [])]),
      el("div", { class: "qz-o" }, q.options.map((o, i) => el("div", { class: `qz-a q${i}` + (quiz.open ? "" : i === q.right ? " right" : " wrong") }, [
        el("b", { text: ABCD[i] }), el("span", { text: o }), ...(quiz.open ? [] : [el("i", { style: `width:${c[i] / top * 100}%` }), el("em", { text: c[i] })])]))),
      el("div", { class: "qz-act" }, [el("button", { class: "btn primary", text: t(quiz.open ? "cl_reveal" : quiz.i + 1 < quiz.list.length ? "cl_next" : "cl_results"), onclick: next }), el("button", { class: "btn outline", text: t("cl_stop"), onclick: stop })]));
  }
  function podium(box) {
    const r = ranking();
    box.replaceChildren(el("div", { class: "qz-q" }, [el("div", { text: t("cl_results") })]),
      el("ol", { class: "qz-rank" }, r.slice(0, 10).map(p => el("li", {}, [el("b", { text: place(p) }), el("span", { text: p.name }), el("em", { text: `${p.got} / ${quiz.list.length}` })]))),
      ...(r.length ? [] : [el("p", { class: "muted", text: t("cl_nobody") })]),
      el("div", { class: "qz-act" }, [...(r.length ? [el("button", { class: "btn primary", text: t("pick_word"), onclick: word })] : []), el("button", { class: "btn outline", text: t("close"), onclick: stop })]));
  }
  function lobby(box) {
    const names = here().map(p => p.name), qr = el("div", { class: "qz-qr" });
    box.replaceChildren(el("div", { class: "qz-q" }, [el("div", { text: t("cl_scan") })]), qr, el("p", { class: "qz-names", text: names.length ? `${names.length}: ${names.join(", ")}` : t("cl_nobody") }),
      el("div", { class: "qz-act" }, [el("button", { class: "btn outline", text: t("close"), onclick: stop })]));
    SSP.remote.start().then(() => SSP.remote.qr(qr, SSP.remote.studentUrl())).catch(() => { qr.textContent = t("rm_fail"); });
  }
  function showJoin(x = !joinOn) { if (quiz) return; joinOn = x; if (x) { close(); SSP.player.video.pause(); } changed(); }
  async function word() {
    try {
      const n = quiz.list.length, r = ranking();
      SSP.download(SSP.wordDoc.fileName(t("cl_file")), await SSP.wordDoc.compose(async (k, page) => [
        k.caption(t("cl_results")), k.table(r, [{ title: t("cl_place"), weight: 0.7, center: true, get: p => String(place(p)) }, { title: t("cl_name"), weight: 3, get: p => p.name }, { title: t("cl_right"), weight: 1.2, center: true, get: p => `${p.got} / ${n}` }, { title: t("ex_share"), weight: 1, center: true, get: p => Math.round(p.got / n * 100) + " %" }], page),
        k.para("", { before: 200 }), k.caption(t("cl_byq")),
        k.table(quiz.list, [{ title: "№", weight: 0.5, center: true, get: (q, i) => String(i + 1) }, { title: t("cl_question"), weight: 3, get: q => q.text || q.answer }, { title: t("cl_answer"), weight: 2.6, get: q => q.options[q.right] },
          { title: t("cl_right"), weight: 1, center: true, get: (q, i) => `${r.filter(p => p.ans[i] === q.right).length} / ${r.length}` }], page), k.para("")], 11));
      SSP.toast(t("exported") + ": Word", "ok");
    } catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
  }

  /* ---------------- Window ---------------- */
  const hard = () => [...marks].map(([id, s]) => ({ s: SSP.model.get(id), n: s.size })).filter(x => x.s).sort((a, b) => b.n - a.n || a.s.start - b.s.start);
  function render() {
    if ($("#clModal").classList.contains("hidden")) return;
    const names = here().map(p => p.name), list = hard();
    $("#clNames").textContent = names.length ? `${names.length}: ${names.join(", ")}` : t("cl_nobody");
    $("#clSrc").querySelector("[value=scene]").disabled = !SSP.scenes.size; $("#clSrc").querySelector("[value=fav]").disabled = !SSP.favs.subs().length;
    if ($("#clSrc").selectedOptions[0]?.disabled) $("#clSrc").value = "all";
    $("#clHard").replaceChildren(...list.map(x => el("div", { class: "item hkr", onclick: () => SSP.nav.jump(() => { close(); SSP.model.select(x.s.id, false); SSP.player.seek(x.s.start + 0.01); }) }, [
      el("b", { class: "cl-n", text: x.n }), el("div", { class: "grow" }, [el("div", { class: "mono muted", text: `#${SSP.model.index(x.s.id) + 1}  ${SSP.time.fmt(x.s.start).slice(0, 8)}` }), el("div", { text: SSP.cueText.listText(x.s.text) })])])));
    if (!list.length) $("#clHard").append(el("p", { class: "hint", text: t("cl_nohard") }));
    $("#btnClFav").disabled = $("#btnClWord").disabled = !list.length;
  }
  async function hardWord() {
    try {
      SSP.download(SSP.wordDoc.fileName(t("cl_hardfile")), await SSP.wordDoc.table(hard(), { size: 12, caption: t("cl_hard"), columns: [
        { title: t("re_time"), weight: 1, center: true, get: r => SSP.time.fmt(r.s.start).slice(0, 8) }, { title: t("col_zh"), weight: 3, get: r => cue(r.s).zh }, { title: t("col_tr"), weight: 3, get: r => cue(r.s).tr }, { title: t("cl_people"), weight: 0.9, center: true, get: r => String(r.n) }] }));
      SSP.toast(t("exported") + ": Word", "ok");
    } catch (e) { SSP.toast("Word: " + e.message, "err", 5000); }
  }
  let raf = 0;
  function changed() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); render(); }); SSP.bus.emit("classroom:change"); }
  function open() {
    $("#clModal").classList.remove("hidden"); render();
    $("#clQr").textContent = t("rm_connecting");
    SSP.remote.start().then(() => { SSP.remote.qr($("#clQr"), SSP.remote.studentUrl()); const a = $("#clLink"); a.href = SSP.remote.studentUrl(); a.textContent = a.host + a.pathname; }).catch(() => { $("#clQr").textContent = t("rm_fail"); });
  }
  function close() { $("#clModal").classList.add("hidden"); }
  function init() {
    $("#clClose").addEventListener("click", close); $("#clModal").addEventListener("click", e => { if (e.target.id === "clModal") close(); });
    $("#btnClJoin").addEventListener("click", () => { SSP.screen.theater(true); showJoin(true); });
    $("#btnClStart").addEventListener("click", () => start({ src: $("#clSrc").value, kind: $("#clKind").value, n: +$("#clCount").value }));
    $("#btnClFav").addEventListener("click", () => SSP.favs.addTo({ name: t("cl_hard") }, hard().map(x => x.s.id)));
    $("#btnClWord").addEventListener("click", hardWord);
    for (const ev of ["model:select", "player:playstate", "lesson:change"]) SSP.bus.on(ev, pushLines);
    SSP.bus.on("line:now", pushLines); SSP.bus.on("i18n:change", changed);
    SSP.bus.on("project:open", () => { marks.clear(); if (quiz) stop(); });
  }
  return { init, open, join, start, next, reveal, stop, showJoin, hear,
    marksOf: id => marks.get(id)?.size || 0,
    /** For the teacher's phone. */
    get brief() { const q = quiz?.list[quiz.i]; return { people: here().length, join: joinOn, hard: marks.size, quiz: quiz && { i: quiz.i, n: quiz.list.length, open: quiz.open, end: !q, kind: q?.kind || "", text: q ? q.text || q.answer : "", right: q ? `${ABCD[q.right]}. ${q.options[q.right]}` : "", answered: q ? count().reduce((a, b) => a + b, 0) : 0, top: q ? [] : ranking().slice(0, 5).map(p => [p.name, p.got]) } }; }
  };
})();
