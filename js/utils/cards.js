/* Subtitle Studio Pro — utils/cards.js
   The analysis card of the dissertation as plain data: the three-criteria
   grade, the statistics, and the time shift between two subtitle files. Pure. */
"use strict";
SSP.cards = (() => {
  const GROUPS = ["A", "B", "C", "D", "E", "F"];
  /* numbered as in the working model of strategies; pole: f(oreignizing), d(omesticating), m(iddle), 0 */
  const STRATEGIES = [["st_transcription", "f"], ["st_calque", "f"], ["st_explicit", "m"], ["st_general", "m"], ["st_cultural", "d"], ["st_compens", "d"], ["st_omission", "0"]];
  const OMITTED = 7;

  /** full: every criterion is fully met; part: at least two are met fully or partly; loss: fewer,
      or the translation adds a negative meaning the source does not have. null while something is open. */
  function grade(c) {
    if (c.neg) return "loss";
    if (!c.den || !c.prag || (!c.tech && c.st !== OMITTED)) return null;
    const tech = c.st === OMITTED ? "na" : c.tech;
    if (c.den === "full" && c.prag === "full" && tech === "yes") return "full";
    return [c.den !== "no", c.prag !== "no", tech === "yes"].filter(Boolean).length >= 2 ? "part" : "loss";
  }
  const done = c => !!(c.zh && c.group && c.st && grade(c));

  const tally = (list, key, names) => names.map(n => ({ key: n, k: list.filter(c => key(c) === n).length }));
  const cross = (list, row, rows, col, cols) => rows.map(r => ({ key: r, n: list.filter(c => row(c) === r).length, cells: cols.map(x => list.filter(c => row(c) === r && col(c) === x).length) })).filter(r => r.n);
  function stats(cards) {
    const st = cards.filter(c => c.st), gr = cards.filter(c => grade(c)), pole = p => st.filter(c => STRATEGIES[c.st - 1][1] === p).length;
    return {
      n: cards.length, done: cards.filter(done).length, st: st.length, gr: gr.length,
      strategies: tally(st, c => c.st, [1, 2, 3, 4, 5, 6, 7]).sort((a, b) => b.k - a.k || a.key - b.key), poles: { f: pole("f"), m: pole("m"), d: pole("d"), o: pole("0") },
      grades: tally(gr, grade, ["full", "part", "loss"]),
      byGroup: cross(gr, c => c.group, GROUPS, grade, ["full", "part", "loss"]), groupStrategy: cross(st, c => c.group, GROUPS, c => c.st, [1, 2, 3, 4, 5, 6, 7]),
      byFunc: cross(st.filter(c => c.func), c => c.func, [...new Set(st.map(c => c.func).filter(Boolean))], c => c.st, [1, 2, 3, 4, 5, 6, 7])
    };
  }

  /** Seconds to add to the times of `a` so that they fall on those of `b`: [[start, end], …] both.
      Found from how many lines begin together; null when the files do not match. */
  function shift(a, b) {
    if (a.length < 10 || b.length < 10) return null;
    const step = 0.05, max = 90, votes = new Map(), at = b.map(x => x[0]);
    const pick = a.length > 900 ? a.filter((_, i) => i % Math.ceil(a.length / 900) === 0) : a;
    for (const [s] of pick) {
      let lo = 0, hi = at.length; while (lo < hi) { const m = (lo + hi) >> 1; at[m] < s - max ? lo = m + 1 : hi = m; }
      for (; lo < at.length && at[lo] <= s + max; lo++) { const k = Math.round((at[lo] - s) / step); votes.set(k, (votes.get(k) || 0) + 1); }
    }
    let best = 0, top = 0;
    for (const k of votes.keys()) { const n = [k - 2, k - 1, k, k + 1, k + 2].reduce((x, i) => x + (votes.get(i) || 0), 0); if (n > top || (n === top && Math.abs(k) < Math.abs(best))) { top = n; best = k; } }
    if (top < pick.length * 0.25) return null;
    let sum = 0, w = 0; for (let i = best - 2; i <= best + 2; i++) { const n = votes.get(i) || 0; sum += i * n; w += n; }
    return Math.round(sum / w * step * 100) / 100;
  }
  return { GROUPS, STRATEGIES, OMITTED, grade, done, stats, shift };
})();
