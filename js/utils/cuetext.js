/* Subtitle Studio Pro — utils/cuetext.js
   One place that knows how a cue looks: which line is Chinese and which is the
   translation, the two-language style, and the lesson view (hide a language,
   pinyin over the characters). Used by the live overlay, burned-in clips, the
   list, ASS export and the Word table, so all of them agree. */
"use strict";
SSP.cueText = (() => {
  const HAN = /[\u3400-\u9fff\uf900-\ufaff]|[\ud840-\ud88d][\udc00-\udfff]/g;
  const HAN_ANY = /[\u3400-\u9fff]/;
  const TOKENS = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]|[\ud840-\ud88d][\udc00-\udfff]|[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\ud840-\ud88d]+|\s+/g;
  const CLOSING = /^[，。！？、；：）》」』…]$/;

  /* What the lesson mode shows; ignored while `on` is false */
  const view = { on: false, zh: true, py: true, tr: false, mask: null };   // mask(text) → text with blanks, or null

  /* ---------------- Languages ---------------- */
  function kindOf(line) {
    const han = (line.match(HAN) || []).length;
    const other = (line.match(/\p{L}/gu) || []).length - han;
    return han && han * 2 >= other ? "zh" : other > 0 ? "tr" : null;
  }

  /** [{ text, kind: "zh" | "tr" }] — lines without letters follow their neighbour. */
  function lines(text) {
    const out = text.split("\n").filter(l => l.trim()).map(l => ({ text: l.trim(), kind: kindOf(l) }));
    out.forEach((l, i) => { if (!l.kind) l.kind = out[i - 1]?.kind || out.slice(i).find(x => x.kind)?.kind || "tr"; });
    return out;
  }
  const part = (text, kind) => lines(text).filter(l => l.kind === kind).map(l => l.text).join(" ");

  /* ---------------- Pinyin (library loads on first use) ---------------- */
  let py = null;
  const pyCache = new Map();
  async function loadPinyin() {
    if (py) return;
    py = await SSP.loadLib("js/vendor/pinyin-pro.min.js", "pinyinPro");
    SSP.bus.emit("cuetext:change");
  }
  /** Reading per character, aligned with Array.from(text); null until loaded. */
  function readings(text) {
    if (!py) return null;
    if (!pyCache.has(text)) {
      const chars = Array.from(text);
      const all = py.pinyin(text, { type: "all" });
      pyCache.set(text, all.length === chars.length ? all.map(x => x.isZh ? x.pinyin : "") : chars.map(c => (HAN.lastIndex = 0, HAN.test(c)) ? py.pinyin(c) : ""));
      if (pyCache.size > 5000) pyCache.delete(pyCache.keys().next().value);
    }
    return pyCache.get(text);
  }
  function pinyinLine(text) {
    const r = readings(text); if (!r) return "";
    let out = "";
    Array.from(text).forEach((c, i) => { out += r[i] ? (out && !/\s$/.test(out) ? " " : "") + r[i] : c; });
    return out.trim();
  }

  /* ---------------- Words ---------------- */
  const segmenter = window.Intl?.Segmenter ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
  const isHan = c => (HAN.lastIndex = 0, HAN.test(c));
  /** [{ t, at, han }] — `at` counts characters, like readings(). */
  function segment(text) {
    let at = 0;
    const parts = segmenter ? [...segmenter.segment(text)].map(x => x.segment) : Array.from(text);
    return parts.map(t => { const w = { t, at, han: Array.from(t).every(isHan) }; at += Array.from(t).length; return w; });
  }

  /* ---------------- What to show ---------------- */
  function visible(text) {
    const st = SSP.settings.get().style;
    let all = lines(text);
    if (view.on && view.mask) all = all.map(l => l.kind === "zh" ? { ...l, text: view.mask(l.text) ?? l.text } : l);
    const both = all.some(l => l.kind === "zh") && all.some(l => l.kind === "tr");
    const out = [];
    for (const l of all) {
      const small = st.dual && both && l.kind === "tr";
      if (!view.on) { out.push({ ...l, small }); continue; }
      if (l.kind === "tr") { if (view.tr) out.push({ ...l, small }); }
      else if (view.zh) out.push({ ...l, small, ruby: view.py ? readings(l.text) : null });
      else if (view.py) out.push({ text: pinyinLine(l.text), kind: "zh", small });
    }
    return out.filter(l => l.text);
  }
  const listText = text => view.on ? visible(text).map(l => l.text).join("\n") : text;

  /** [{ t, py }] — Latin words stay whole, Chinese is one token per character. */
  function tokens(line) {
    let i = 0;
    return (line.text.match(TOKENS) || []).map(t => {
      const n = Array.from(t).length, p = line.ruby && n === 1 ? line.ruby[i] : "";
      i += n;
      return { t, py: p || "" };
    });
  }

  /* ---------------- Live overlay ---------------- */
  function renderInto(node, text, px) {
    const st = SSP.settings.get().style;
    const rows = visible(text);
    const key = JSON.stringify([rows, px, st.size, st.size2, st.color, st.color2]);
    if (node._key === key) return rows.length;
    node._key = key;
    node.replaceChildren(...rows.map(l => {
      const row = SSP.dom.el("div");
      if (l.small) { row.style.fontSize = (st.size2 / st.size) + "em"; row.style.color = st.color2; }
      if (l.kind !== "zh" || !HAN_ANY.test(l.text)) { row.textContent = l.text; return row; }
      for (const w of segment(l.text)) {             // words are clickable: dictionary
        const box = w.han ? SSP.dom.el("span", { class: "w", "data-w": w.t }) : row;
        Array.from(w.t).forEach((c, i) => {
          const p = l.ruby?.[w.at + i];
          box.append(p ? SSP.dom.el("ruby", {}, [document.createTextNode(c), SSP.dom.el("rt", { text: p })]) : c);
        });
        if (box !== row) row.append(box);
      }
      return row;
    }));
    return rows.length;
  }

  /* ---------------- Canvas (burned-in clips) ---------------- */
  function layout(ctx, l, px, font, max) {
    ctx.font = `600 ${px * 0.5}px ${font}`;
    const toks = tokens(l);
    if (l.ruby) for (const k of toks) k.pw = k.py ? ctx.measureText(k.py).width : 0;
    ctx.font = `600 ${px}px ${font}`;
    for (const k of toks) { k.tw = ctx.measureText(k.t).width; k.w = l.ruby && k.py ? Math.max(k.tw, k.pw + px * 0.14) : k.tw; }
    const rows = []; let row = [], w = 0;
    const flush = () => {
      while (row.length && !row[row.length - 1].t.trim()) w -= row.pop().w;
      if (row.length) rows.push({ toks: row, w });
      row = []; w = 0;
    };
    for (const k of toks) {
      if (w + k.w > max && row.length && !CLOSING.test(k.t)) flush();
      if (!row.length && !k.t.trim()) continue;
      row.push(k); w += k.w;
    }
    flush();
    return rows;
  }

  function draw(ctx, W, H, text) {
    const st = SSP.settings.get().style;
    const base = Math.max(10, Math.round(st.size * (H / 480)));
    const rows = [];
    ctx.save();
    for (const l of visible(text)) {
      const px = l.small ? base * st.size2 / st.size : base;
      for (const r of layout(ctx, l, px, st.font, W * 0.9))
        rows.push({ ...r, px, ruby: !!l.ruby, color: l.small ? st.color2 : st.color, h: px * (l.ruby ? 1.95 : 1.35) });
    }
    if (!rows.length) { ctx.restore(); return; }
    const total = rows.reduce((a, r) => a + r.h, 0), pad = base * 0.4;
    let y = st.position === "top" ? H * 0.06 : st.position === "middle" ? (H - total) / 2 : H * 0.94 - total;
    ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.lineJoin = "round";
    ctx.globalAlpha = +st.opacity;
    if (st.bg) {
      const w = Math.max(...rows.map(r => r.w)) + pad * 2;
      ctx.fillStyle = `rgba(0,0,0,${st.bgOpacity})`;
      ctx.fillRect((W - w) / 2, y - pad / 2, w, total + pad);
    }
    for (const r of rows) {
      const parts = [];                          // [text, x, y, px]
      const ty = y + r.h - r.px * 0.675;
      if (r.ruby) {
        let x = (W - r.w) / 2;
        for (const k of r.toks) {
          parts.push([k.t, x + k.w / 2, ty, r.px]);
          if (k.py) parts.push([k.py, x + k.w / 2, ty - r.px * 0.83, r.px * 0.5]);
          x += k.w;
        }
      } else parts.push([r.toks.map(k => k.t).join(""), W / 2, ty, r.px]);
      if (st.outline) for (const [t, x, ry, px] of parts) {
        ctx.font = `600 ${px}px ${st.font}`;
        if (st.shadow) { ctx.shadowColor = "rgba(0,0,0,.85)"; ctx.shadowBlur = px * 0.25; ctx.shadowOffsetX = ctx.shadowOffsetY = px * 0.08; }
        ctx.strokeStyle = st.outlineColor; ctx.lineWidth = Math.max(2, px * 0.14);
        ctx.strokeText(t, x, ry);
      }
      ctx.shadowColor = st.shadow && !st.outline ? "rgba(0,0,0,.85)" : "transparent";
      ctx.fillStyle = r.color;
      for (const [t, x, ry, px] of parts) { ctx.font = `600 ${px}px ${st.font}`; ctx.fillText(t, x, ry); }
      ctx.shadowColor = "transparent";
      y += r.h;
    }
    ctx.restore();
  }

  /** Two-language style as inline ASS tags (sizes are doubled for the 1080p script). */
  function assText(text) {
    const st = SSP.settings.get().style, ls = lines(text);
    if (!st.dual || !ls.some(l => l.kind === "zh") || !ls.some(l => l.kind === "tr")) return text;
    const c = st.color2.replace("#", ""), bgr = c.slice(4, 6) + c.slice(2, 4) + c.slice(0, 2);
    return ls.map(l => (l.kind === "tr" ? `{\\fs${st.size2 * 2}\\c&H${bgr.toUpperCase()}&}` : "{\\r}") + l.text).join("\n");
  }

  return { view, lines, part, segment, readings, loadPinyin, pinyinLine, visible, listText, renderInto, draw, assText };
})();
