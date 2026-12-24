/* Subtitle Studio Pro — components/lesson.js
   Lesson mode for the classroom screen: choose what is visible (characters,
   pinyin, translation), repeat every line, stop after each line, and two drills:
   fill the missing word (cloze) and play a role (the character is muted). */
"use strict";
SSP.lesson = (() => {
  const $ = SSP.dom.$;
  const t = k => SSP.i18n.t(k);
  const V = SSP.cueText.view;
  let mode = "plain";                          // plain | cloze | role
  let cur = null, left = 0, done = null;       // line being played, repeats left, line just finished
  let hold = false;                            // another component (voice recording) drives the player

  function apply() {
    document.body.classList.toggle("lesson", V.on);
    $("#lessonBar").classList.toggle("hidden", !V.on);
    $("#btnLesson").classList.toggle("primary", V.on);
    for (const [id, k] of [["#lsZh", "zh"], ["#lsPy", "py"], ["#lsTr", "tr"]]) $(id).checked = V[k];
    $("#lsMode").value = mode;
    $("#lsCloze").classList.toggle("hidden", mode !== "cloze");
    $("#lsRoleBox").classList.toggle("hidden", mode !== "role");
    V.mask = V.on && mode === "cloze" ? maskLine : null;
    if (!(V.on && mode === "role")) unmute();
    if (V.on && V.py) SSP.cueText.loadPinyin().catch(e => SSP.toast("Pinyin: " + e.message, "err"));
    SSP.bus.emit("cuetext:change");
    SSP.bus.emit("lesson:change");
  }
  function toggle(on) {
    V.on = typeof on === "boolean" ? on : !V.on;
    cur = done = null;
    if (V.on) SSP.cutter.close();              // leave the picture as large as possible
    apply();
  }
  function set(k, v) { V[k] = v; apply(); }
  function setMode(m) {
    mode = m; cur = done = null;
    if (m === "cloze") { V.zh = true; blanks.clear(); score = [0, 0]; showScore(); }
    if (m === "role") roles();
    apply();
  }

  /** The line at this moment; between two lines, the one that was just said. */
  function current() {
    const x = SSP.player.time, now = SSP.model.atTime(x); if (now) return now;
    const all = SSP.model.all(); if (!SSP.player.duration || !all.length || x < all[0].start) return SSP.model.selected;
    let a = 0, b = all.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; all[m].start <= x ? a = m : b = m - 1; }
    return all[a];
  }
  function go(s, play = true) {
    if (!s) return;
    cur = done = null;
    SSP.model.select(s.id, false);
    SSP.player.seek(s.start + 0.001);
    if (play && SSP.player.duration) SSP.player.video.play().catch(() => {});
    if (mode === "cloze" && V.on) resetAnswer();
  }
  function step(d) {
    const c = current(), all = SSP.model.all();
    go(all[SSP.time.clamp((c ? SSP.model.index(c.id) : -1) + d, 0, all.length - 1)]);
  }

  /* ---------------- Cloze ---------------- */
  const blanks = new Map();                    // Chinese line → { a, b, word, solved }
  let score = [0, 0];                          // right at first try, asked
  function blankOf(text) {
    if (!blanks.has(text)) {
      const chars = Array.from(text), whole = $("#lsClozeWhat").value === "line";
      let words = SSP.cueText.segment(text).filter(w => w.han);
      if (words.some(w => w.t.length > 1)) words = words.filter(w => w.t.length > 1);
      const w = words[Math.floor(Math.random() * words.length)];
      blanks.set(text, !w ? { solved: true } : whole ? { a: 0, b: chars.length, word: text, solved: false } : { a: w.at, b: w.at + w.t.length, word: w.t, solved: false });
    }
    return blanks.get(text);
  }
  function maskLine(text) {
    const k = blankOf(text);
    return k.solved ? null : Array.from(text).map((c, i) => i >= k.a && i < k.b && /[\p{L}\p{N}]/u.test(c) ? "＿" : c).join("");
  }
  const zhOf = s => s ? SSP.cueText.lines(s.text).filter(l => l.kind === "zh").map(l => l.text) : [];
  const plain = x => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const toneless = x => plain(x.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  function resetAnswer() { const n = $("#lsAnswer"); n.value = ""; n.className = "inp"; }
  function showScore() { $("#lsScore").textContent = score[1] ? `${score[0]} / ${score[1]}` : ""; }
  function solve(ok) {
    const open = zhOf(current()).map(blankOf).filter(k => !k.solved);
    if (!open.length) return;
    if (!open[0].tried || ok) { if (!open[0].tried) { score[1]++; if (ok) score[0]++; } }
    open.forEach(k => { k.solved = true; });
    showScore(); SSP.bus.emit("cuetext:change");
  }
  async function check() {
    const s = current(), open = zhOf(s).map(blankOf).filter(k => !k.solved), n = $("#lsAnswer");
    if (!open.length) { step(1); return; }                 // Enter again → next line
    if (!n.value.trim()) return;
    await SSP.cueText.loadPinyin().catch(() => {});
    const word = open.map(k => k.word).join("");
    const ok = plain(n.value) === plain(word) || toneless(n.value) === toneless(SSP.cueText.pinyinLine(word));
    n.className = "inp " + (ok ? "right" : "wrong");
    if (ok) solve(true);
    else { if (!open[0].tried) { open[0].tried = true; score[1]++; showScore(); } go2(s); }
  }
  function go2(s) { cur = done = null; SSP.player.seek(s.start + 0.001); SSP.player.video.play().catch(() => {}); }
  const unsolved = s => V.mask && zhOf(s).some(x => !blankOf(x).solved);

  /* ---------------- Role ---------------- */
  let mutedByRole = false;
  function unmute() { if (mutedByRole) { SSP.player.video.muted = false; mutedByRole = false; } document.body.classList.remove("my-turn"); }
  function roles() {
    const n = $("#lsRole"), was = n.value;
    n.replaceChildren(...SSP.model.speakers().map(v => SSP.dom.el("option", { value: "s:" + v, text: v })),
      ...(SSP.picks.size ? [SSP.dom.el("option", { value: "picked", text: t("wt_picked") })] : []));
    if ([...n.options].some(o => o.value === was)) n.value = was;
    $("#lsRoleHint").classList.toggle("hidden", !!n.options.length);
    n.classList.toggle("hidden", !n.options.length);
  }
  function role(time) {
    const s = SSP.model.atTime(time), r = $("#lsRole").value;
    const mine = !!s && (r === "picked" ? SSP.picks.has(s.id) : !!r && "s:" + s.speaker === r);
    if (mine && !mutedByRole && !SSP.player.video.muted) { SSP.player.video.muted = true; mutedByRole = true; }
    if (!mine && mutedByRole) unmute();
    document.body.classList.toggle("my-turn", mine);
  }

  /* ---------------- Clock ---------------- */
  function onTime(time) {
    if (!V.on || hold) return;
    if (mode === "role") role(time);
    if (SSP.player.video.paused) return;
    const s = cur != null ? SSP.model.get(cur) : null;
    if (!s || time < s.start - 0.4 || time > s.end + 0.4) {
      cur = null;
      const c = SSP.model.atTime(time);
      if (!c || (c.id === done && time > c.end - 0.3)) return;
      cur = c.id; done = null; left = +$("#lsRepeat").value - 1;
      if (SSP.model.selectedId !== c.id) { SSP.model.select(c.id, false); if (mode === "cloze") resetAnswer(); }
      return;
    }
    if (time < s.end - 0.05) return;
    if (left > 0) { left--; SSP.player.seek(s.start + 0.001); return; }
    done = s.id; cur = null;
    // stay just inside the line so its text remains on screen while paused
    if ($("#lsPause").checked || unsolved(s)) {
      SSP.player.video.pause(); SSP.player.seek(Math.max(s.start, s.end - 0.05));
      if (unsolved(s) && !document.body.classList.contains("phone")) $("#lsAnswer").focus();
    }
  }

  function init() {
    $("#btnLesson").addEventListener("click", () => toggle());
    $("#lsClose").addEventListener("click", () => toggle(false));
    $("#lsZh").addEventListener("change", e => set("zh", e.target.checked));
    $("#lsPy").addEventListener("change", e => set("py", e.target.checked));
    $("#lsTr").addEventListener("change", e => set("tr", e.target.checked));
    $("#lsMode").addEventListener("change", e => setMode(e.target.value));
    $("#lsClozeWhat").addEventListener("change", () => { blanks.clear(); apply(); });
    $("#lsPrev").addEventListener("click", () => step(-1));
    $("#lsAgain").addEventListener("click", () => go(current()));
    $("#lsNext").addEventListener("click", () => step(1));
    $("#btnLsCheck").addEventListener("click", check);
    $("#btnLsShow").addEventListener("click", () => solve(false));
    $("#lsAnswer").addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter" && !e.isComposing) check(); if (e.key === "Escape") e.target.blur(); });
    SSP.bus.on("player:time", onTime);
    SSP.bus.on("picks:change", () => { if (mode === "role") roles(); });
    SSP.bus.on("model:change", () => { if (mode === "role") roles(); });
    document.addEventListener("keydown", e => {
      if (!V.on || e.ctrlKey || e.metaKey || e.altKey) return;
      const f = document.activeElement;
      if (f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) && !/^(range|checkbox)$/.test(f.type)) return;
      if (e.key === "t") set("tr", !V.tr);
      else if (e.key === "p") set("py", !V.py);
      else if (e.key === "h") set("zh", !V.zh);
      else if (e.key === "r") go(current());
      else if (e.key === ",") step(-1);
      else if (e.key === ".") step(1);
    });
    apply();
  }
  return { init, toggle, set, setMode, step, go, current, solve, get mode() { return mode; }, set hold(v) { hold = v; if (v) unmute(); cur = done = null; } };
})();
