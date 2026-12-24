/* Subtitle Studio Pro — utils/quizmake.js
   Four-option questions from subtitle lines. Pure: no page, no clock; the
   random source can be passed in. Wrong options come from other lines of the
   film with a similar length, never from a line that says the same thing. */
"use strict";
SSP.quizMake = (() => {
  const flat = s => s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
  const len = s => Array.from(s).length;
  const clean = s => s.replace(/<[^>]+>|\{[^}]*\}/g, "").replace(/\s+/g, " ").replace(/^[-–—]\s*/, "").trim();

  function shuffle(a, rand) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /** lines: [{ id, zh, tr }] → those a question can be asked about. */
  const usable = lines => lines.map(l => ({ ...l, zh: clean(l.zh), tr: clean(l.tr) }))
    .filter(l => { const z = len(flat(l.zh)), t = len(flat(l.tr)); return z >= 2 && z <= 24 && t >= 2 && l.tr.length <= 90 && !/^[\[(【（]/.test(l.zh); });

  /** Three wrong answers near the length of the right one. */
  function wrong(right, all, rand) {
    const seen = new Set([flat(right)]), list = [];
    for (const x of all) { const f = flat(x); if (f && !seen.has(f)) { seen.add(f); list.push(x); } }
    const n = len(right);
    return shuffle(list.map(x => [Math.abs(len(x) - n) + rand() * 2, x]).sort((a, b) => a[0] - b[0]).slice(0, 14).map(x => x[1]), rand).slice(0, 3);
  }
  function pack(q, right, others, rand) {
    if (others.length < 3) return null;
    const options = shuffle([right, ...others], rand);
    return { ...q, options, right: options.indexOf(right) };
  }

  function one(l, kind, pool, words, segment, rand) {
    const rest = pool.filter(x => flat(x.zh) !== flat(l.zh) && flat(x.tr) !== flat(l.tr));
    if (kind === "zh") return pack({ kind, id: l.id, text: l.tr }, l.zh, wrong(l.zh, rest.map(x => x.zh), rand), rand);
    if (kind === "gap") {
      const mine = segment(l.zh).filter(w => w.han && len(w.t) >= 2);
      if (!mine.length || len(flat(l.zh)) < 4) return null;
      const w = mine[Math.floor(rand() * mine.length)], c = Array.from(l.zh);
      const text = c.slice(0, w.at).join("") + "＿".repeat(len(w.t)) + c.slice(w.at + len(w.t)).join("");
      return pack({ kind, id: l.id, text, hint: l.tr }, w.t, wrong(w.t, words.filter(x => len(x) === len(w.t) && !l.zh.includes(x)), rand), rand);
    }
    return pack({ kind, id: l.id, text: kind === "listen" ? "" : l.zh, answer: l.zh }, l.tr, wrong(l.tr, rest.map(x => x.tr), rand), rand);
  }

  /** kinds: any of "tr", "zh", "gap", "listen". canHear(id) says whether the film has that line. */
  function make(lines, all, { n = 10, kinds = ["tr"], rand = Math.random, segment, canHear = () => false }) {
    const pool = usable(all), out = [], used = new Set();
    const words = kinds.includes("gap") ? [...new Set(pool.flatMap(l => segment(l.zh).filter(w => w.han && len(w.t) >= 2).map(w => w.t)))] : [];
    const left = shuffle(usable(lines), rand).filter(l => !used.has(flat(l.zh)) && used.add(flat(l.zh)));
    const take = k => {                                       // the first line this kind of question suits
      for (let i = 0; i < left.length; i++) {
        if (k === "listen" && !canHear(left[i].id)) continue;
        const q = one(left[i], k, pool, words, segment, rand);
        if (q) { left.splice(i, 1); return q; }
      }
      return null;
    };
    for (let turn = 0, missed = 0; out.length < n && left.length && missed < kinds.length; turn++) {
      const q = take(kinds[turn % kinds.length]);
      if (q) { out.push(q); missed = 0; } else missed++;
    }
    return out;
  }
  return { make, usable };
})();
