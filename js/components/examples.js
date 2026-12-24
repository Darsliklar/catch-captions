/* Subtitle Studio Pro — components/examples.js
   Bank of examples for a paper: the frame, time, both languages, variants,
   strategy and analysis of a cue. Saved with the project, exported to Word
   together with a table that counts the strategies. */
"use strict";
SSP.examples = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  let list = [];
  const STRATEGIES = ["st_transcription", "st_calque", "st_explicit", "st_general", "st_cultural", "st_compens", "st_omission"];

  /* ---------------- Frame ---------------- */
  const once = (n, ev, ms = 4000) => new Promise(r => { const d = () => { clearTimeout(x); n.removeEventListener(ev, d); r(); }; const x = setTimeout(d, ms); n.addEventListener(ev, d); });
  async function grab(s) {
    const v = SSP.player.video;
    if (!v.videoWidth) return null;
    v.pause();
    const back = v.currentTime;
    const inside = back >= s.start && back < s.end;
    if (!inside) { const p = once(v, "seeked"); v.currentTime = (s.start + s.end) / 2; await p; await new Promise(r => setTimeout(r, 60)); }
    const w = Math.min(960, v.videoWidth), h = Math.round(w * v.videoHeight / v.videoWidth);
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    let url = null;
    try { c.getContext("2d").drawImage(v, 0, 0, w, h); url = c.toDataURL("image/jpeg", 0.86); } catch (_) { SSP.toast(t("cors_note"), "err"); }
    if (!inside) v.currentTime = back;
    return url && { url, w, h };
  }

  /* ---------------- Store ---------------- */
  const keep = () => { count(); return SSP.project.saveNow(false); };
  const near = (x, s) => Math.abs(x.start - s.start) < 0.02;
  async function addSelected() {
    const s = SSP.model.selected;
    if (!s) { SSP.toast(t("nothing_selected"), "err"); return; }
    const frame = await grab(s);
    const old = list.find(x => near(x, s));
    if (old) { old.frame = frame || old.frame; refresh(old, s); }
    else {
      const x = { start: s.start, end: s.end, strategy: "", analysis: "", frame };
      refresh(x, s); list.push(x); list.sort((a, b) => a.start - b.start);
    }
    await keep();
    SSP.toast(`★ ${t(old ? "ex_updated" : "ex_added")} (${list.length})`, "ok");
  }
  /** Copy the current text of the cue, so later corrections reach the example. */
  function refresh(x, s) {
    x.end = s.end; x.zh = SSP.cueText.part(s.text, "zh"); x.tr = SSP.cueText.part(s.text, "tr"); x.text = s.text;
    x.variants = s.variants || null; x.speaker = s.speaker || "";
  }
  function refreshAll() {
    for (const x of list) { const s = SSP.model.all().find(c => near(x, c)); if (s) refresh(x, s); }
  }

  /* ---------------- Statistics ---------------- */
  function stats() {
    const m = new Map();
    for (const x of list) if (x.strategy) m.set(x.strategy, (m.get(x.strategy) || 0) + 1);
    const n = [...m.values()].reduce((a, b) => a + b, 0);
    const comma = /^(uz|ru)$/.test(SSP.settings.get().lang);
    return { n, rows: [...m].sort((a, b) => b[1] - a[1]).map(([name, k]) => ({ name, k, pct: (k / n * 100).toFixed(1).replace(".", comma ? "," : ".") + " %" })) };
  }
  function renderStats() {
    const s = stats();
    $("#exStats").replaceChildren(...s.rows.map(r => el("span", { class: "tag" }, [el("b", { text: r.k }), document.createTextNode(` ${r.name} · ${r.pct}`)])));
    $("#exStats").classList.toggle("hidden", !s.n);
  }

  /* ---------------- Modal ---------------- */
  function count() { SSP.bus.emit("examples:change", list.length); }
  function render() {
    $("#stratNames").replaceChildren(...STRATEGIES.map(k => el("option", { value: t(k) })));
    const box = $("#exList");
    box.replaceChildren(...list.map((x, i) => {
      const strat = el("input", { class: "inp", list: "stratNames", placeholder: t("strategy"), "aria-label": t("strategy"), onchange: e => { x.strategy = e.target.value.trim(); renderStats(); keep(); }, onkeydown: e => e.stopPropagation() });
      strat.value = x.strategy;
      const an = el("textarea", { class: "inp", rows: 2, placeholder: t("ex_analysis"), "aria-label": t("ex_analysis"), onchange: e => { x.analysis = e.target.value.trim(); keep(); }, onkeydown: e => e.stopPropagation() });
      an.value = x.analysis;
      return el("div", { class: "ex" }, [
        x.frame ? el("img", { src: x.frame.url, alt: "", loading: "lazy", onclick: () => go(x) }) : el("div", { class: "noimg", text: "—" }),
        el("div", { class: "ex-body" }, [
          el("div", { class: "ex-head" }, [
            el("button", { class: "btn mono", text: `${i + 1} · ${SSP.time.fmt(x.start).slice(0, 8)}`, onclick: () => go(x) }),
            el("span", { class: "grow" }),
            el("button", { class: "btn icon", "aria-label": t("delete_sub"), text: "✕", onclick: () => { list.splice(i, 1); keep(); render(); SSP.toastAction(t("hs_deleted"), t("undo"), () => { list.push(x); list.sort((a, b) => a.start - b.start); keep(); render(); }); } })
          ]),
          el("div", { class: "zh", text: x.zh }), el("div", { class: "tr", text: x.tr }), strat, an
        ])
      ]);
    }));
    if (!list.length) box.append(el("p", { class: "hint", text: t("ex_empty") }));
    $("#btnExWord").disabled = $("#btnExSlides").disabled = !list.length;
    renderStats();
  }
  const go = x => SSP.nav.jump(() => {
    close();
    const s = SSP.model.all().find(c => near(x, c)); if (s) SSP.model.select(s.id, false);
    SSP.player.seek(x.start + 0.01);
  });
  const open = () => { refreshAll(); $("#exModal").classList.remove("hidden"); render(); };
  const close = () => $("#exModal").classList.add("hidden");

  /* ---------------- Word ---------------- */
  async function picture(x, withSubs) {
    const img = new Image(); img.src = x.frame.url; await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: x.frame.w, height: x.frame.h }), g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    if (withSubs) SSP.cueText.draw(g, c.width, c.height, x.text);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.9));
    return new Uint8Array(await blob.arrayBuffer());
  }
  async function build(withSubs) {
    refreshAll();
    await SSP.cueText.loadPinyin();
    return SSP.wordDoc.compose(async (k, page) => {
      const D = k.D, out = [];
      for (const [i, x] of list.entries()) {
        out.push(k.para([k.run(`${i + 1}-${t("ex_word")}. `, { bold: true }), k.run(`${SSP.time.fmt(x.start).slice(0, 8)} – ${SSP.time.fmt(x.end).slice(0, 8)}${x.speaker ? ", " + x.speaker : ""}`)], { before: i ? 360 : 0, after: 100, keepNext: true }));
        if (x.frame) out.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, keepNext: true, spacing: { after: 100 }, children: [
          new D.ImageRun({ type: "jpg", data: await picture(x, withSubs), transformation: { width: 400, height: Math.round(400 * x.frame.h / x.frame.w) } })] }));
        const v = x.variants || {};
        const rows = [[t("col_zh"), x.zh], [t("col_py"), SSP.cueText.pinyinLine(x.zh)], [t("var_lit"), v.lit], [t("var_ada"), v.ada],
          [v.lit || v.ada ? t("var_final") : t("col_tr"), x.tr], [t("var_why"), v.why], [t("strategy"), x.strategy], [t("ex_analysis"), x.analysis]].filter(r => r[1]);
        out.push(k.table(rows, [{ title: "", weight: 1, bold: true, shade: true, get: r => r[0] }, { title: "", weight: 2.6, get: r => r[1] }], page, false));
      }
      const s = stats();
      if (s.n) {
        out.push(k.para("", { before: 240 }), k.caption(`${t("ex_stats")} (${s.n})`));
        out.push(k.table(s.rows, [{ title: t("strategy"), weight: 2, get: r => r.name }, { title: t("ex_cases"), weight: 1, center: true, get: r => String(r.k) }, { title: t("ex_share"), weight: 1, center: true, get: r => r.pct }], page));
      }
      out.push(k.para(""));
      return out;
    });
  }
  async function save() {
    const b = $("#btnExWord"); b.disabled = true;
    try { SSP.download(SSP.wordDoc.fileName(t("ex_file")), await build($("#exSubs").checked)); SSP.toast(t("exported") + ": Word", "ok"); }
    catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
    b.disabled = false;
  }

  async function slides() {
    const b = $("#btnExSlides"); b.disabled = true;
    try {
      refreshAll();
      const blob = await SSP.slides.build(list, stats(), { subs: $("#exSubs").checked, video: $("#exVideo").checked, onStep: (i, n) => { b.textContent = `${i} / ${n}`; } });
      SSP.download(SSP.wordDoc.fileName(t("sl_file")).replace(/docx$/, "pptx"), blob); SSP.toast(t("exported") + ": PowerPoint", "ok");
    } catch (e) { console.error(e); SSP.toast("PowerPoint: " + e.message, "err", 6000); }
    b.textContent = t("sl_save"); b.disabled = false;
  }

  function init() {
    $("#btnExSlides").addEventListener("click", slides);
    $("#btnExample").addEventListener("click", addSelected);
    $("#exClose").addEventListener("click", close);
    $("#exModal").addEventListener("click", e => { if (e.target.id === "exModal") close(); });
    $("#btnExWord").addEventListener("click", save);
    document.addEventListener("keydown", e => {
      if (e.key !== "e" || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
      if (SSP.model.selected) addSelected();
    });
  }
  /** Fill in strategy and analysis of the example at this cue, without touching what is already written. */
  function note(s, o) { const x = list.find(q => near(q, s)); if (!x) return; for (const k of ["strategy", "analysis"]) if (!x[k] && o[k]) x[k] = o[k]; keep(); }
  return { init, open, build, picture, addSelected, note, all: () => list.map(x => ({ ...x })), load(l) { list = (l || []).map(x => ({ ...x })); count(); }, get size() { return list.length; } };
})();
