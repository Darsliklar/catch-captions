/* Subtitle Studio Pro — components/vocab.js
   Click a Chinese word on the picture: pinyin and meaning. Uzbek meanings and
   HSK levels come from js/dict/hsk-uz.json; other words from CC-CEDICT
   (English, CC BY-SA 4.0). Saved words form a vocabulary list for the lesson. */
"use strict";
SSP.vocab = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const KEY = "ssp-vocab";
  let list = read(), hsk = null, cedict = null, open_ = null;

  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
  function write() { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (_) {} SSP.bus.emit("vocab:change", list.length); }

  /* ---------------- Dictionary ---------------- */
  const loadHsk = () => hsk || (hsk = fetch("js/dict/hsk-uz.json").then(r => r.json()).catch(e => { hsk = null; throw e; }));
  const loadCedict = () => cedict || (cedict = fetch("js/dict/cedict-en.txt").then(r => r.text()).then(x => {
    const m = new Map(); for (const l of x.split("\n")) { const [w, p, e] = l.split("\t"); m.set(w, [p, e]); } return m;
  }).catch(e => { cedict = null; throw e; }));
  const MARKS = { a: "āáǎà", e: "ēéěè", i: "īíǐì", o: "ōóǒò", u: "ūúǔù", v: "ǖǘǚǜ" };
  /** "ma3 zai3" → "mǎ zǎi" */
  function tone(p) {
    return p.split(" ").map(x => {
      const m = /^([a-zv]+)([1-5])$/.exec(x); if (!m) return x;
      const b = m[1], n = +m[2];
      if (n === 5) return b.replace(/v/g, "ü");
      const i = /[ae]/.test(b) ? b.search(/[ae]/) : b.includes("ou") ? b.indexOf("o") : Math.max(...["i", "o", "u", "v"].map(c => b.lastIndexOf(c)));
      return (i < 0 ? b : b.slice(0, i) + MARKS[b[i]][n - 1] + b.slice(i + 1)).replace(/v/g, "ü");
    }).join(" ");
  }
  async function lookup(w) {
    const h = await loadHsk().catch(() => ({}));
    if (h[w]) return { w, py: h[w][0], mean: h[w][1], hsk: h[w][2], lang: "uz" };
    const c = await loadCedict().catch(() => new Map());
    if (c.has(w)) return { w, py: tone(c.get(w)[0]), mean: c.get(w)[1], lang: "en" };
    await SSP.cueText.loadPinyin().catch(() => {});
    return { w, py: SSP.cueText.pinyinLine(w), mean: "", lang: "" };
  }
  /** The word itself, or its characters when the dictionaries do not know it. */
  async function explain(w) {
    const r = await lookup(w);
    if (r.mean || Array.from(w).length < 2) return [r];
    return [r, ...await Promise.all(Array.from(w).map(lookup))];
  }

  function speak(w) {
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(w); u.lang = "zh-CN"; u.rate = 0.85;
    const v = speechSynthesis.getVoices().find(x => /^zh[-_]CN/i.test(x.lang)); if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }

  /* ---------------- Popup on the picture ---------------- */
  async function show(w) {
    SSP.player.video.pause();
    const pop = $("#wordPop");
    open_ = w;
    pop.classList.remove("hidden");
    pop.replaceChildren(el("div", { class: "wp-w", text: w }), el("div", { class: "muted", text: "…" }));
    const cue = SSP.model.atTime(SSP.player.time);
    const res = await explain(w);
    if (open_ !== w) return;
    const main = res[0], saved = () => list.some(x => x.w === w);
    const star = el("button", { class: "btn primary", text: saved() ? "★ " + t("vc_saved") : "☆ " + t("vc_save"), onclick: () => {
      if (saved()) list = list.filter(x => x.w !== w);
      else list.push({ w, py: main.py, mean: main.mean, hsk: main.hsk || 0, zh: cue ? SSP.cueText.part(cue.text, "zh") : "", tr: cue ? SSP.cueText.part(cue.text, "tr") : "", at: cue?.start ?? 0 });
      write(); star.textContent = saved() ? "★ " + t("vc_saved") : "☆ " + t("vc_save");
    } });
    pop.replaceChildren(
      el("button", { class: "btn icon x", "aria-label": t("close"), text: "✕", onclick: hide }),
      el("div", { class: "wp-head" }, [el("span", { class: "wp-w", text: w }), el("span", { class: "wp-p", text: main.py }), ...(main.hsk ? [el("span", { class: "chip info", text: "HSK " + main.hsk })] : [])]),
      ...res.filter(x => x.mean).map(x => el("div", { class: "wp-m" }, [...(x !== main ? [el("b", { text: `${x.w} ${x.py}  ` })] : []), document.createTextNode(x.mean), ...(x.lang === "en" ? [el("span", { class: "muted", text: "  EN" })] : [])])),
      ...(res.some(x => x.mean) ? [] : [el("div", { class: "muted", text: t("vc_unknown") })]),
      el("div", { class: "wp-act" }, [el("button", { class: "btn outline", text: "▶ " + t("vc_listen"), onclick: () => speak(w) }), star,
        el("button", { class: "btn outline", text: t("cc_title"), onclick: () => { hide(); SSP.concord.open(w); } })])
    );
  }
  function hide() { open_ = null; $("#wordPop").classList.add("hidden"); }

  /* ---------------- List ---------------- */
  function render() {
    $("#vcList").replaceChildren(...list.map((x, i) => {
      const m = el("input", { class: "inp", "aria-label": t("vc_meaning"), placeholder: t("vc_meaning"), onchange: e => { x.mean = e.target.value.trim(); write(); }, onkeydown: e => e.stopPropagation() });
      m.value = x.mean;
      return el("div", { class: "vc" }, [
        el("button", { class: "btn vc-w", title: t("vc_listen"), text: x.w, onclick: () => speak(x.w) }),
        el("div", { class: "grow" }, [el("div", { class: "vc-p", text: x.py + (x.hsk ? `  · HSK ${x.hsk}` : "") }), m, el("div", { class: "muted vc-ex", text: [x.zh, x.tr].filter(Boolean).join(" — ") })]),
        el("button", { class: "btn icon", "aria-label": t("delete_sub"), text: "✕", onclick: () => { list.splice(i, 1); write(); render(); back([x]); } })
      ]);
    }));
    if (!list.length) $("#vcList").append(el("p", { class: "hint", text: t("vc_empty") }));
    $("#btnVcWord").disabled = $("#btnVcCopy").disabled = $("#btnVcClear").disabled = !list.length;
  }
  const back = words => SSP.toastAction(t("hs_deleted"), t("undo"), () => { list.push(...words.filter(w => !list.some(x => x.w === w.w))); write(); render(); });
  const open = () => { $("#vcModal").classList.remove("hidden"); render(); };
  const close = () => $("#vcModal").classList.add("hidden");
  async function word() {
    try {
      SSP.download(SSP.wordDoc.fileName(t("vc_file")), await SSP.wordDoc.table(list, { size: 12, columns: [
        { title: "№", weight: 0.5, center: true, get: (r, i) => String(i + 1) }, { title: t("vc_word"), weight: 1.1, get: r => r.w }, { title: t("col_py"), weight: 1.3, get: r => r.py },
        { title: t("vc_meaning"), weight: 2, get: r => r.mean }, { title: t("vc_example"), weight: 3, get: r => [r.zh, r.tr].filter(Boolean).join("\n") }] }));
      SSP.toast(t("exported") + ": Word", "ok");
    } catch (e) { console.error(e); SSP.toast("Word: " + e.message, "err", 5000); }
  }

  function init() {
    $("#subOverlayText").addEventListener("click", e => { const w = e.target.closest("[data-w]"); if (w) { e.stopPropagation(); show(w.dataset.w); } });
    $("#wordPop").addEventListener("click", e => e.stopPropagation());
    $("#vcClose").addEventListener("click", close);
    $("#vcModal").addEventListener("click", e => { if (e.target.id === "vcModal") close(); });
    $("#btnVcWord").addEventListener("click", word);
    $("#btnVcCopy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(list.map(x => [x.w, x.py, x.mean].join("\t")).join("\n")); SSP.toast(t("copied"), "ok"); } catch (e) { SSP.toast(e.message, "err"); }
    });
    $("#btnVcClear").addEventListener("click", () => { const old = list; list = []; write(); render(); back(old); });
    SSP.bus.on("player:playstate", p => { if (p) hide(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") hide(); });
  }
  return { init, open, show, hide, explain, tone, data: () => Promise.all([loadHsk(), loadCedict()]), get size() { return list.length; } };
})();
