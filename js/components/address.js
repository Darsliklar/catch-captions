/* Subtitle Studio Pro — components/address.js
   Uzbek "sen" / "siz" check: finds the places where the polite and the familiar
   form stand close together, so the same person is not addressed in two ways. */
"use strict";
SSP.address = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const NEAR = 20;                              // seconds: one stretch of dialogue

  /* ---------------- Recognising the forms ---------------- */
  const T_WORD = /^(sen|seni|senga|sening|senda|sendan|sensan|senam|seniki|sen-ku|sen-chi|o'zing(ni|ga|da|dan|ning)?)$/;
  const V_WORD = /^(siz|sizni|sizga|sizning|sizda|sizdan|sizsiz|sizam|o'zingiz.*)$/;
  const PLURAL = /(sizlar|senlar|ngizlar|inglar|ikkov|ikkala|hamma)/;
  /* -siz also means "without": those words are not an address */
  const WITHOUT = /^(shubha|foyda|natija|chora|xato|odob|aql|ish|uy|kerak|imkon|adolat|umid|qiyinchilik|tartib|cheksiz|chek|son|sabab|ma'no|ahamiyat|e'tibor|vijdon|insof|ilinj|yurak|kuch|pul|suv|ota-ona|bemaza|namoyon|to'xtov|gumon|guvoh|ayb|gunoh|dalil|iz|nom|ruxsat|asos|xavf|rahm|quvvat|sharm|uyat|or|aqcha|savod|kemtik|nuqson)siz/;
  const V_ASK = /^(keling|boring|oling|qarang|ayting|kiring|turing|qo'ying|bering|ko'ring|kuting|to'xtang|eshiting|gapiring|kechiring|ishoning|o'tiring|chiqing|tushing|qiling|bo'ling|yuring|to'xtating|qo'ying-chi|ayting-chi|qarang-a|marhamat)$/;
  const norm = w => w.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'");
  const bare = w => w.replace(/(-?(mi|chi|ku|da|a|ya|u|yu|ki))+$/, "") || w;

  function kind(word) {
    const w = norm(word), b = bare(w);
    if (PLURAL.test(w)) return null;                                  // several people: neutral
    if (T_WORD.test(w) || T_WORD.test(b)) return "T";
    if (V_WORD.test(w) || V_WORD.test(b)) return "V";
    if (WITHOUT.test(w)) return null;
    if (/(a|y|r|g'a|gan|kan|qan|moqchi|kerak|emas|yo'q|mas)siz$/.test(b) && b.length > 5 || /ngiz(ni|ga|da|dan|ning)?$/.test(b) && !/^(dengiz|chingiz)/.test(b) || /[lrytazo']ting$/.test(b) && b.length > 4 && !/^olting/.test(b) || V_ASK.test(w.replace(/-(chi|a)$/, ""))) return "V";
    if (/^(insan|hasan|ehson|masalan|xusan|asosan|xususan|taxminan)/.test(b)) return null;
    if (/(a|y|r|gan|kan|qan|moqchi|emas|mas|kim|bor|yo'q)san$/.test(b) || /ding$/.test(b) && b.length > 4 && !/^(tartib|olding|orqa)/.test(b) || /sang$/.test(b) && b.length > 4) return "T";
    return null;
  }
  /** [{ word, kind }] for one cue's translation. */
  function forms(text) {
    return (SSP.cueText.part(text, "tr").match(/[\p{L}ʻʼ'‘’`-]+/gu) || []).map(word => ({ word, kind: kind(word) })).filter(x => x.kind);
  }

  /* ---------------- Stretches with both forms ---------------- */
  const store = "ssp-address-ok";                                      // places the user has approved
  const okRead = () => { try { return JSON.parse(localStorage.getItem(store)) || {}; } catch { return {}; } };
  const okKey = g => (SSP.project.current?.id || "") + ":" + g.map(x => x.s.id).join("-");

  function groups() {
    const hits = [];
    for (const s of SSP.model.all()) {
      const f = forms(s.text);
      if (f.length) hits.push({ s, f, T: f.some(x => x.kind === "T"), V: f.some(x => x.kind === "V") });
    }
    const out = [];
    for (let i = 0; i < hits.length;) {
      let j = i + 1;
      while (j < hits.length && hits[j].s.start - hits[j - 1].s.end < NEAR) j++;
      const run = hits.slice(i, j); i = j;
      // with names: only one speaker mixing both counts; without: neighbours that differ
      const named = new Map(); const rest = [];
      for (const h of run) h.s.speaker ? named.set(h.s.speaker, [...(named.get(h.s.speaker) || []), h]) : rest.push(h);
      for (const g of [...named.values(), rest]) if (g.some(h => h.T) && g.some(h => h.V)) out.push(...tighten(g));
    }
    return { hits, out };
  }
  /** Keep only lines next to a switch from one form to the other. */
  function tighten(g) {
    const parts = []; let cur = [];
    for (let i = 0; i < g.length; i++) {
      const near = [g[i - 1], g[i + 1]].some(n => n && Math.abs(n.s.start - g[i].s.start) < NEAR && ((n.T && g[i].V) || (n.V && g[i].T))) || (g[i].T && g[i].V);
      if (near) cur.push(g[i]); else if (cur.length) { parts.push(cur); cur = []; }
    }
    if (cur.length) parts.push(cur);
    return parts;
  }

  /* ---------------- Window ---------------- */
  function render() {
    const { hits, out } = groups(), ok = okRead();
    const open = out.filter(g => !ok[okKey(g)]);
    const n = k => hits.reduce((a, h) => a + h.f.filter(x => x.kind === k).length, 0);
    $("#adStats").replaceChildren(
      el("span", { class: "tag" }, [document.createTextNode("sen "), el("b", { text: n("T") })]), el("span", { class: "tag" }, [document.createTextNode("siz "), el("b", { text: n("V") })]),
      el("span", { class: "tag" }, [document.createTextNode(t("ad_places") + " "), el("b", { text: open.length })]));
    $("#adList").replaceChildren(...open.slice(0, 200).map(g => el("div", { class: "group" }, [
      ...g.map(h => el("div", { class: "item", onclick: () => SSP.nav.jump(() => { close(); SSP.model.select(h.s.id, false); SSP.player.seek(h.s.start + 0.01); }) }, [
        el("span", { class: "meta", text: `#${SSP.model.index(h.s.id) + 1}\n${SSP.time.fmt(h.s.start).slice(0, 8)}` }),
        el("span", { class: "chip " + (h.T && h.V ? "err" : h.T ? "warn" : "info"), text: h.T && h.V ? "sen + siz" : h.T ? "sen" : "siz" }),
        el("div", { class: "grow pair one" }, [line(h)])])),
      el("button", { class: "btn", text: "✓ " + t("ad_ok"), onclick: () => { const o = okRead(); o[okKey(g)] = 1; try { localStorage.setItem(store, JSON.stringify(o)); } catch (_) {} render(); } })
    ])));
    if (!open.length) $("#adList").append(el("p", { class: "hint", text: t("ad_none") }));
  }
  function line(h) {
    const box = el("div"); let rest = SSP.cueText.part(h.s.text, "tr");
    if (h.s.speaker) box.append(el("b", { text: h.s.speaker + ": " }));
    for (const f of h.f) { const i = rest.indexOf(f.word); if (i < 0) continue; box.append(rest.slice(0, i), el("mark", { class: f.kind, text: f.word })); rest = rest.slice(i + f.word.length); }
    box.append(rest); return box;
  }
  const open = () => { $("#adModal").classList.remove("hidden"); render(); };
  const close = () => $("#adModal").classList.add("hidden");
  function init() {
    $("#adClose").addEventListener("click", close);
    $("#adModal").addEventListener("click", e => { if (e.target.id === "adModal") close(); });
  }
  return { init, open, forms, groups, kind };
})();
