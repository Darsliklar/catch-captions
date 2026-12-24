/* Subtitle Studio Pro — utils/hsklevel.js
   An estimate of how hard a Chinese line is: it is divided into words, each word
   gets its HSK level from the author's own list, words outside the list count as
   new. Names from the register of realia (group A) are not counted. */
"use strict";
SSP.hskLevel = (() => {
  const HAN = /[\u3400-\u9fff]/;
  /* words like 这个 or 你的 are not in any list, their parts are */
  const PLAIN = /[的了着过吗吧呢啊呀嘛啦是不没我你他她它们这那哪一二两三四五六七八九十百几个么就也都还在有来去到得地跟和把被给]/;
  /* the words of numbers and a few basics that the list leaves out (levels of the classic HSK) */
  const MORE = { 零: 1, 一: 1, 二: 1, 三: 1, 四: 1, 五: 1, 六: 1, 七: 1, 八: 1, 九: 1, 十: 1, 年: 1, 两: 2, 百: 2, 千: 2, 进: 2, 万: 3, 又: 3, 放: 3, 用: 3, 老: 3, 马上: 3, 关系: 3 };
  const lvl = w => (w === "啦" ? 2 : 0) || dict[w]?.[2] || MORE[w] || (w.length === 1 && dict[w + w]?.[2]) || 0;      // 妈 as 妈妈
  let dict = null, big = null, names = new Set();
  const cache = new Map();

  async function load() {
    if (!dict) [dict, big] = await SSP.vocab.data();
    const now = new Set(SSP.realia.all().filter(u => u.group === "A").map(u => SSP.hanzi.convert(u.zh, "simp")));
    if ([...now].join() !== [...names].join()) { names = now; cache.clear(); }
  }

  /** Cheapest division into words: known words 1, other dictionary words 1.5, single unknown characters 3. */
  function divide(chars) {
    const n = chars.length, cost = Array(n + 1).fill(Infinity), from = Array(n + 1).fill(0); cost[0] = 0;
    for (let i = 0; i < n; i++) {
      if (cost[i] === Infinity) continue;
      for (let k = 1; k <= 8 && i + k <= n; k++) {
        const w = chars.slice(i, i + k).join("");
        const c = names.has(w) ? 0.5 : lvl(w) ? 1 : k > 1 && big.has(w) && !PLAIN.test(w) ? 1.5 : k === 1 ? 3 : 0;
        if (c && cost[i] + c < cost[i + k]) { cost[i + k] = cost[i] + c; from[i + k] = i; }
      }
    }
    const out = []; for (let j = n; j > 0; j = from[j]) out.unshift(chars.slice(from[j], j).join(""));
    return out;
  }
  /** 0 = a name, 1–6 = HSK, 9 = outside the list. */
  function level(w) {
    if (names.has(w)) return 0;
    if (lvl(w)) return lvl(w);
    const c = Array.from(w); if (c.length < 3) return 9;              // 火车票 = 火车 + 票: clear from its parts
    let best = 9;
    for (let i = 1; i < c.length; i++) { const a = lvl(c.slice(0, i).join("")), b = lvl(c.slice(i).join("")); if (a && b) best = Math.min(best, Math.max(a, b)); }
    return best;
  }
  /** [{ w, lv }] of a Chinese text; script does not matter. */
  function words(text) {
    if (!dict) return [];
    if (cache.has(text)) return cache.get(text);
    const out = [];
    for (const run of SSP.hanzi.convert(text, "simp").match(/[\u3400-\u9fff]+/g) || []) for (const w of divide(Array.from(run))) out.push({ w, lv: level(w) });
    cache.set(text, out); return out;
  }
  /** { level, fresh } — level of the hardest listed word, and how many words are outside the list. */
  function line(text) {
    const ws = words(text); if (!ws.length) return null;
    return { level: Math.max(1, ...ws.filter(x => x.lv < 9).map(x => x.lv)), fresh: new Set(ws.filter(x => x.lv === 9).map(x => x.w)).size, n: ws.length, words: ws };
  }
  /** Words above a group's level; that is what the group has not learned. */
  const above = (l, lv) => new Set(l.words.filter(x => x.lv > lv).map(x => x.w)).size;
  const info = w => dict?.[w] ? { py: dict[w][0], mean: dict[w][1], lang: "uz" } : big?.has(w) ? { py: SSP.vocab.tone(big.get(w)[0]), mean: big.get(w)[1], lang: "en" } : null;

  return { load, line, words, above, info, get ready() { return !!dict; } };
})();
