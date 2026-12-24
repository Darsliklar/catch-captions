/* Subtitle Studio Pro — components/favs.js
   Favourite lines: a star next to every subtitle, and playback of only the
   starred lines by their time codes. The video itself is never cut or changed;
   the same lines can still be sent to the cutter. Saved with the project. */
"use strict";
SSP.favs = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const stars = new Map();                     // cue id → start (finds the line again after a file is reopened)

  /* ---------------- Marking ---------------- */
  const has = id => stars.has(id);
  const subs = () => stars.size ? SSP.model.all().filter(s => stars.has(s.id)) : [];
  function changed() { render(); SSP.bus.emit("favs:change"); SSP.project.saveNow(false); }
  function toggle(id) {
    const s = SSP.model.get(id); if (!s) return;
    stars.delete(id) || stars.set(id, s.start);
    changed();
  }
  function follow() {                          // edited times, reopened files, undone deletions
    if (!stars.size) return;
    let moved = false;
    for (const [id, start] of [...stars]) {
      const s = SSP.model.get(id);
      if (s) { if (s.start !== start) stars.set(id, s.start); continue; }
      const same = SSP.model.all().find(x => Math.abs(x.start - start) < 0.02);
      if (same) { stars.delete(id); stars.set(same.id, same.start); moved = true; }
    }
    render(); if (moved) SSP.bus.emit("favs:change");
  }

  /* ---------------- Playing by time code ---------------- */
  let run = null;                              // { parts: [{ start, end, name }], i, goal, at }
  let pad = +(read("ssp-fav-pad") ?? 0.3), again = read("ssp-fav-loop") === "1";
  function read(k) { try { return localStorage.getItem(k); } catch { return null; } }
  function write(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }

  /** Neighbouring lines become one part, so speech is not chopped between them. */
  function parts(list) {
    const out = [], max = SSP.player.duration;
    for (const s of [...list].sort((a, b) => a.start - b.start)) {
      const a = Math.max(0, s.start - pad), b = Math.min(max, s.end + pad), l = out[out.length - 1];
      if (a >= max) continue;
      if (l && a - l.end < 0.25) l.end = Math.max(l.end, b); else out.push({ start: a, end: b });
    }
    return out;
  }
  function play(list, any = false) {
    if (!SSP.player.duration) { SSP.toast(t("asr_no_video"), "err"); return; }
    if (!list.length) { SSP.toast(t("fv_none"), "err"); return; }
    SSP.player.stopLoop();
    run = { parts: list, i: -1, any };
    go(0);
  }
  function go(i) {
    if (!run) return;
    if (i >= run.parts.length) { if (!again) { SSP.player.video.pause(); stop(); return; } i = 0; }
    run.i = Math.max(0, i);
    const p = run.parts[run.i];
    run.goal = p.start; run.since = performance.now();
    SSP.player.seek(p.start); SSP.player.video.play().catch(() => {});
    bar();
  }
  function stop() { run = null; bar(); }
  function step(x) {
    if (!run) return;
    const p = run.parts[run.i];
    if (run.goal != null) {                    // wait until the jump has landed
      if (Math.abs(x - run.goal) < 0.4) run.goal = null; else if (performance.now() - run.since < 4000) return;
    }
    if (x < p.start - 0.6 || x > p.end + 0.6) { stop(); return; }        // the user went elsewhere in the film
    if (x >= p.end - 0.02 && !SSP.player.video.paused) { go(run.i + 1); return; }
    const s = SSP.model.atTime(x);
    if (s && s.id !== run.cue && (run.any || has(s.id))) { run.cue = s.id; SSP.model.select(s.id, false); }
  }
  function bar() {
    $("#favBar").classList.toggle("hidden", !run);
    if (!run) return;
    const p = run.parts[run.i];
    $("#fvAt").textContent = `★ ${run.i + 1} / ${run.parts.length}`;
    $("#fvTime").textContent = `${SSP.time.fmt(p.start).slice(0, 8)} – ${SSP.time.fmt(p.end).slice(0, 8)}`;
    $("#fvLoop").checked = again;
  }

  /* ---------------- List ---------------- */
  function render() {
    const n = subs().length;
    $("#btnFavPlay").classList.toggle("hidden", !n); $("#btnFavs").classList.toggle("hidden", !n);
    $("#btnFavs").textContent = `★ ${n}`;
    if ($("#fvModal").classList.contains("hidden")) return;
    const list = subs(), secs = list.reduce((a, s) => a + s.end - s.start, 0);
    $("#fvSum").textContent = n ? t("fv_sum").replace("{n}", n).replace("{t}", SSP.time.fmt(secs).slice(3, 8)) : "";
    $("#fvList").replaceChildren(...list.map(s => el("div", { class: "item fv" }, [
      el("button", { class: "btn icon primary", "aria-label": t("fv_play1"), title: t("fv_play1"), text: "▶", onclick: () => watch([s]) }),
      el("div", { class: "grow", onclick: () => SSP.nav.jump(() => { close(); SSP.model.select(s.id, false); SSP.player.seek(s.start + 0.01); }) }, [
        el("div", { class: "mono muted", text: `#${SSP.model.index(s.id) + 1}  ${SSP.time.fmt(s.start)} → ${SSP.time.fmt(s.end)}` }), el("div", { text: SSP.cueText.listText(s.text) })]),
      el("button", { class: "btn icon star on", "aria-label": t("fv_off"), title: t("fv_off"), text: "★", onclick: () => { toggle(s.id); SSP.toastAction(t("hs_deleted"), t("undo"), () => { if (!has(s.id)) toggle(s.id); }); } })
    ])));
    if (!n) $("#fvList").append(el("p", { class: "hint", text: t("fv_empty") }));
    for (const id of ["#btnFvPlay", "#btnFvCut", "#btnFvCopy", "#btnFvPick"]) $(id).disabled = !n;
  }
  const watch = list => { if (SSP.player.duration) SSP.nav.jump(close); play(parts(list)); };
  const open = () => { $("#fvModal").classList.remove("hidden"); $("#fvPad").value = String(pad); $("#fvAgain").checked = again; render(); };
  const close = () => $("#fvModal").classList.add("hidden");
  function setAgain(x) { again = x; write("ssp-fav-loop", x ? "1" : "0"); $("#fvLoop").checked = $("#fvAgain").checked = x; }

  function init() {
    $("#btnFavs").addEventListener("click", open);
    $("#btnFavPlay").addEventListener("click", () => play(parts(subs())));
    $("#fvClose").addEventListener("click", close);
    $("#fvModal").addEventListener("click", e => { if (e.target.id === "fvModal") close(); });
    $("#btnFvPlay").addEventListener("click", () => watch(subs()));
    $("#fvPad").addEventListener("change", e => { pad = +e.target.value; write("ssp-fav-pad", pad); });
    $("#fvAgain").addEventListener("change", e => setAgain(e.target.checked)); $("#fvLoop").addEventListener("change", e => setAgain(e.target.checked));
    $("#btnFvPick").addEventListener("click", () => { SSP.picks.set(subs().map(s => s.id)); close(); });
    $("#btnFvCopy").addEventListener("click", async () => {
      const text = subs().map(s => `${SSP.time.fmt(s.start)} → ${SSP.time.fmt(s.end)}\t${s.text.replace(/\n/g, " — ")}`).join("\n");
      try { await navigator.clipboard.writeText(text); SSP.toast(t("copied"), "ok"); } catch (e) { SSP.toast(e.message, "err"); }
    });
    $("#btnFvCut").addEventListener("click", () => { const n = SSP.cutter.addClips(parts(subs())); close(); SSP.cutter.open(); SSP.toast(`${t("fv_tocut")}: ${n}`, "ok"); });
    $("#btnCutPlay").addEventListener("click", () => play(SSP.cutter.clips, true));
    $("#fvPrev").addEventListener("click", () => go(run.i - 1)); $("#fvNext").addEventListener("click", () => go(run.i + 1 < run.parts.length ? run.i + 1 : 0)); $("#fvStop").addEventListener("click", () => { SSP.player.video.pause(); stop(); });
    document.addEventListener("keydown", e => {
      if (e.key !== "b" || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
      if (SSP.model.selected) toggle(SSP.model.selectedId);
    });
    SSP.bus.on("player:time", step);
    SSP.player.video.addEventListener("timeupdate", () => { if (document.hidden) step(SSP.player.time); });   // frames stop in a background tab
    SSP.bus.on("video:loading", stop); SSP.bus.on("model:change", follow); SSP.bus.on("i18n:change", render);
    render();
  }
  return {
    init, open, toggle, has, subs, parts, play, stop,
    all: () => subs().map(s => s.id),
    load(ids) { stop(); stars.clear(); for (const id of ids || []) { const s = SSP.model.get(id); if (s) stars.set(id, s.start); } render(); SSP.bus.emit("favs:change"); },
    get size() { return subs().length; }, get state() { return run && { i: run.i, n: run.parts.length, ...run.parts[run.i] }; }
  };
})();
