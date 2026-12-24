/* Subtitle Studio Pro — components/hsk.js
   Lines that suit a class: filter by the group's HSK level and the number of
   words it has not learned, then play them, keep them in a folder of favourites
   or print the new words. The estimate itself is in utils/hsklevel.js. */
"use strict";
SSP.hsk = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k), H = SSP.hskLevel;
  const KEY = "ssp-hsk", SHOWN = 300;
  const cfg = { level: 2, fresh: "0", min: 3, show: false, ...(() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })() };
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (_) {} };
  const zh = s => SSP.cueText.part(s.text, "zh");

  /** The small level mark of a row in the subtitle list, or null. */
  function badge(s) {
    if (!cfg.show || !H.ready) return null;
    const l = H.line(zh(s)); if (!l) return null;
    return { level: l.level, text: `HSK ${l.level}${l.fresh ? " +" + l.fresh : ""}`, title: l.fresh ? t("hk_plus").replace("{n}", l.fresh) : "" };
  }
  function fits() {
    const out = []; let all = 0;
    for (const s of SSP.model.all()) {
      const l = H.line(zh(s)); if (!l) continue;
      all++;
      const n = H.above(l, cfg.level);
      if (l.n >= cfg.min && (cfg.fresh === "=1" ? n === 1 : n <= +cfg.fresh)) out.push({ s, l });
    }
    return { out, all };
  }

  function render() {
    if ($("#hkModal").classList.contains("hidden") || !H.ready) return;
    const { out, all } = fits(), name = "HSK " + cfg.level;
    $("#hkSum").textContent = t("hk_sum").replace("{n}", out.length).replace("{m}", all) + (out.length > SHOWN ? " " + t("hk_first").replace("{n}", SHOWN) : "");
    const list = SSP.favs.folders(), f = $("#hkFolder");
    f.replaceChildren(...(list.some(x => x.name === name) ? [] : [el("option", { value: "", text: `+ ${name}` })]), ...list.map(x => el("option", { value: x.id, text: x.name })));
    f.value = list.find(x => x.name === name)?.id || "";
    $("#btnHkAdd").textContent = t("hk_add").replace("{n}", out.length);
    for (const id of ["#btnHkAdd", "#btnHkPlay", "#btnHkWord"]) $(id).disabled = !out.length;
    $("#hkList").replaceChildren(...out.slice(0, SHOWN).map(({ s, l }) => {
      const star = SSP.favs.look(s.id);
      return el("div", { class: "item hkr" }, [
        el("button", { class: "btn icon", "aria-label": t("fv_play1"), title: t("fv_play1"), text: "▶", onclick: () => SSP.favs.watch([s], true) }),
        el("div", { class: "grow" }, [
          el("div", { class: "mono muted" }, [document.createTextNode(`#${SSP.model.index(s.id) + 1}  ${SSP.time.fmt(s.start).slice(0, 8)}`), el("span", { class: "hk hk" + l.level, text: `HSK ${l.level}${l.fresh ? " +" + l.fresh : ""}` })]),
          el("div", { class: "zh" }, l.words.flatMap((x, i) => { const i2 = H.info(x.w); return [el(x.lv > cfg.level ? "mark" : "span", { text: x.w, title: `${i2 ? `${i2.py} — ${i2.mean}` : ""}${x.lv && x.lv < 9 ? ` (HSK ${x.lv})` : ""}` })]; })),
          el("div", { class: "muted", text: SSP.cueText.part(s.text, "tr") })]),
        el("button", { class: "star" + (star.faint ? " faint" : ""), style: star.color ? `color:${star.color}` : "", title: star.title, "aria-label": star.title, "aria-pressed": star.on, text: star.on ? "★" : "☆", onclick: () => SSP.favs.toggle(s.id) })
      ]);
    }));
    if (!out.length) $("#hkList").append(el("p", { class: "hint", text: t("hk_none") }));
  }

  /** Words the group has not learned, from the lines that fit. */
  function fresh() {
    const m = new Map();
    for (const { s, l } of fits().out) for (const x of l.words) if (x.lv > cfg.level) { const w = m.get(x.w) || { ...x, n: 0, s }; w.n++; m.set(x.w, w); }
    return [...m.values()].sort((a, b) => a.lv - b.lv || b.n - a.n);
  }
  async function word() {
    const rows = fresh(); if (!rows.length) { SSP.toast(t("hk_none")); return; }
    try {
      await SSP.cueText.loadPinyin().catch(() => {});
      SSP.download(SSP.wordDoc.fileName(`${t("hk_file")}_HSK${cfg.level}`), await SSP.wordDoc.table(rows, { size: 11, columns: [
        { title: "№", weight: 0.5, center: true, get: (r, i) => String(i + 1) }, { title: t("vc_word"), weight: 1, get: r => r.w }, { title: t("col_py"), weight: 1.2, get: r => H.info(r.w)?.py || SSP.cueText.pinyinLine(r.w) },
        { title: t("vc_meaning"), weight: 2.2, get: r => { const i = H.info(r.w); return i ? i.mean + (i.lang === "en" ? " (EN)" : "") : ""; } }, { title: "HSK", weight: 0.8, center: true, get: r => r.lv < 9 ? String(r.lv) : "—" },
        { title: t("vc_example"), weight: 3, get: r => [zh(r.s), SSP.cueText.part(r.s.text, "tr")].filter(Boolean).join("\n") }] }));
      SSP.toast(t("exported") + ": Word", "ok");
    } catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
  }

  const load = () => H.load().catch(e => { SSP.toast(`HSK: ${e.message}`, "err"); throw e; });
  async function open() {
    $("#hkModal").classList.remove("hidden");
    $("#hkLevel").value = cfg.level; $("#hkNew").value = cfg.fresh; $("#hkMin").value = cfg.min; $("#hkShow").checked = cfg.show;
    if (!H.ready) $("#hkSum").textContent = "…";
    await load().then(render, () => {});
  }
  const close = () => $("#hkModal").classList.add("hidden");
  function init() {
    $("#hkClose").addEventListener("click", close);
    $("#hkModal").addEventListener("click", e => { if (e.target.id === "hkModal") close(); });
    for (const [id, set] of [["#hkLevel", v => { cfg.level = +v; }], ["#hkNew", v => { cfg.fresh = v; }], ["#hkMin", v => { cfg.min = +v; }]]) $(id).addEventListener("change", e => { set(e.target.value); keep(); render(); });
    $("#hkShow").addEventListener("change", e => { cfg.show = e.target.checked; keep(); SSP.bus.emit("hsk:change"); });
    $("#btnHkAdd").addEventListener("click", () => { const id = $("#hkFolder").value; SSP.favs.addTo(id ? { id } : { name: "HSK " + cfg.level }, fits().out.map(x => x.s.id)); });
    $("#btnHkPlay").addEventListener("click", () => SSP.favs.watch(fits().out.map(x => x.s), true));
    $("#btnHkWord").addEventListener("click", word);
    SSP.bus.on("favs:change", render); SSP.bus.on("i18n:change", render);
    SSP.bus.on("realia:change", () => { if (H.ready) load().then(() => SSP.bus.emit("hsk:change")); });
    if (cfg.show) load().then(() => SSP.bus.emit("hsk:change"), () => {});
  }
  return { init, open, badge, fits, fresh, set(o) { Object.assign(cfg, o); render(); } };
})();
