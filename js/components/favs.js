/* Subtitle Studio Pro — components/favs.js
   Favourite lines: a star next to every subtitle, and playback of only the
   starred lines by their time codes. The video itself is never cut or changed;
   the same lines can still be sent to the cutter. Lines are kept in folders
   (one line may be in several). Saved with the project. */
"use strict";
SSP.favs = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const COLORS = ["#f2b632", "#2dd4bf", "#f87171", "#60a5fa", "#c084fc", "#4ade80", "#fb923c", "#f472b6"];
  const stars = new Map();                     // cue id → { start, in: Set of folder ids }; start finds the line again after a file is reopened
  let folders = [], view = "";                 // [{ id, name, color }]; "" shows all folders

  /* ---------------- Folders ---------------- */
  const first = () => ({ id: "f1", name: "", color: COLORS[0] });       // no name: "Favourites" in the chosen language
  const folder = id => folders.find(f => f.id === id);
  const nameOf = f => f ? f.name || t("fv_title") : t("fv_all");
  const target = () => folder(view) || folders[0];                      // where a new star goes
  const inside = (id, f = view) => { const s = stars.get(id); return !!s && (!f || s.in.has(f)); };
  function make(name) {
    let n = 1; while (folder("f" + n)) n++;
    const f = { id: "f" + n, name: name || `${t("fv_folder")} ${folders.length + 1}`, color: COLORS.find(c => !folders.some(x => x.color === c)) || COLORS[folders.length % COLORS.length] };
    folders.push(f); return f;
  }
  function put(id, f, on) {
    const s = SSP.model.get(id); if (!s) return;
    const x = stars.get(id) || { start: s.start, in: new Set() };
    on ? x.in.add(f) : x.in.delete(f);
    x.in.size ? stars.set(id, x) : stars.delete(id);
  }
  const data = () => ({ folders: folders.map(f => ({ ...f })), view, items: [...stars].filter(([id]) => SSP.model.get(id)).map(([id, x]) => [id, [...x.in]]) });
  function restore(d) {
    stars.clear();
    if (Array.isArray(d)) d = { items: d.map(id => [id, ["f1"]]) };     // projects saved before there were folders
    folders = d?.folders?.length ? d.folders.map(f => ({ ...f })) : [first()];
    view = folder(d?.view) ? d.view : folders.length > 1 && d?.view === "" ? "" : folders[0].id;
    for (const [id, l] of d?.items || []) for (const f of l) if (folder(f)) put(id, f, true);
  }
  /** Runs a change and offers to take it back, until the next change of the stars. */
  let offer = null;
  function undoable(text, change) { const old = data(); change(); changed(); offer = SSP.toastAction(typeof text === "function" ? text() : text, t("undo"), () => { restore(old); changed(); }); }
  /** Adds lines to a folder, by id or by name (made when it does not exist). Returns the folder. */
  function addTo(where, ids) {
    let f, n;
    undoable(() => `★ ${nameOf(f)}: +${n}`, () => {
      f = folder(where.id) || folders.find(x => nameOf(x) === where.name) || make(where.name); n = ids.filter(id => !inside(id, f.id)).length;
      for (const id of ids) put(id, f.id, true);
      view = f.id;
    });
    return f;
  }

  /* ---------------- Marking ---------------- */
  const subs = (f = view) => stars.size ? SSP.model.all().filter(s => inside(s.id, f)) : [];
  function changed() { offer?.remove(); offer = null; render(); SSP.bus.emit("favs:change"); SSP.project.saveNow(false); }
  function toggle(id) {
    if (!SSP.model.get(id)) return;
    if (!view && stars.get(id)?.in.size > 1) { undoable(t("hs_deleted"), () => stars.delete(id)); return; }   // in the view of all folders
    const f = view || [...stars.get(id)?.in || []][0] || folders[0].id;
    put(id, f, !inside(id, f)); changed();
  }
  /** How the star of a row looks. */
  function look(id) {
    const s = stars.get(id); if (!s) return { on: false, color: "", title: `${t("fv_on")}${folders.length > 1 ? " → " + nameOf(target()) : ""}` };
    const own = folder(view) && s.in.has(view), f = own ? folder(view) : folders.find(x => s.in.has(x.id));
    return { on: true, faint: !!view && !own, color: f.color, title: folders.filter(x => s.in.has(x.id)).map(nameOf).join(", ") };
  }
  function follow() {                          // edited times, reopened files, undone deletions
    if (!stars.size) return;
    let moved = false;
    for (const [id, x] of [...stars]) {
      const s = SSP.model.get(id);
      if (s) { x.start = s.start; continue; }
      const same = SSP.model.all().find(c => Math.abs(c.start - x.start) < 0.02);
      if (same) { stars.delete(id); stars.set(same.id, x); moved = true; }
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
  function play(list, any = false, tag = "") {
    if (!SSP.player.duration) { SSP.toast(t("asr_no_video"), "err"); return; }
    if (!list.length) { SSP.toast(t("fv_none"), "err"); return; }
    SSP.player.stopLoop();
    run = { parts: list, i: -1, any, tag };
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
  function stop() { if (!run) return; run = null; bar(); }
  /** Next or previous part of what is being played. */
  const skip = d => { if (run) go(SSP.time.clamp(run.i + d, 0, run.parts.length - 1)); };
  function playFolder(id) { if (id && !folder(id)) return; view = id; changed(); play(parts(subs()), false, "folder"); }
  function step(x) {
    if (!run) return;
    const p = run.parts[run.i];
    if (run.goal != null) {                    // wait until the jump has landed
      if (Math.abs(x - run.goal) < 0.4) run.goal = null; else if (performance.now() - run.since < 4000) return;
    }
    if (x < p.start - 0.6 || x > p.end + 0.6) { stop(); return; }        // the user went elsewhere in the film
    if (x >= p.end - 0.02 && !SSP.player.video.paused) { go(run.i + 1); return; }
    const s = SSP.model.atTime(x);
    if (s && s.id !== run.cue && (run.any || inside(s.id))) { run.cue = s.id; SSP.model.select(s.id, false); }
  }
  function bar() {
    $("#favBar").classList.toggle("hidden", !run);
    SSP.bus.emit("favs:run");
    if (!run) return;
    const p = run.parts[run.i];
    $("#fvAt").textContent = `★ ${run.i + 1} / ${run.parts.length}`;
    $("#fvTime").textContent = `${SSP.time.fmt(p.start).slice(0, 8)} – ${SSP.time.fmt(p.end).slice(0, 8)}`;
    $("#fvLoop").checked = again;
  }

  /* ---------------- List ---------------- */
  function render() {
    const n = subs().length, now = folder(view), any = stars.size || folders.length > 1;
    $("#btnFavPlay").classList.toggle("hidden", !n); $("#btnFavs").classList.toggle("hidden", !any);
    $("#btnFavPlay").textContent = "▶ " + nameOf(now);
    $("#btnFavs").textContent = `★ ${n}`; document.body.style.setProperty("--fav", now?.color || COLORS[0]);
    if ($("#fvModal").classList.contains("hidden")) return;
    renderFolders(now);
    const list = subs(), secs = list.reduce((a, s) => a + s.end - s.start, 0);
    $("#fvSum").textContent = n ? t("fv_sum").replace("{n}", n).replace("{t}", SSP.time.fmt(secs).slice(3, 8)) : "";
    $("#fvList").replaceChildren(...list.map(s => el("div", { class: "item fv" }, [
      el("button", { class: "btn icon primary", "aria-label": t("fv_play1"), title: t("fv_play1"), text: "▶", onclick: () => watch([s]) }),
      el("div", { class: "grow", onclick: () => SSP.nav.jump(() => { close(); SSP.model.select(s.id, false); SSP.player.seek(s.start + 0.01); }) }, [
        el("div", { class: "mono muted", text: `#${SSP.model.index(s.id) + 1}  ${SSP.time.fmt(s.start)} → ${SSP.time.fmt(s.end)}` }), el("div", { text: SSP.cueText.listText(s.text) })]),
      ...(folders.length > 1 ? [el("span", { class: "fv-in" }, folders.map(f => el("button", { class: "dot" + (inside(s.id, f.id) ? " on" : ""), style: `--c:${f.color}`, title: nameOf(f), "aria-label": nameOf(f), "aria-pressed": inside(s.id, f.id), onclick: () => { put(s.id, f.id, !inside(s.id, f.id)); changed(); } })))] : []),
      el("button", { class: "btn icon star on", "aria-label": t("fv_off"), title: t("fv_off"), text: "★", onclick: () => undoable(t("hs_deleted"), () => view ? put(s.id, view, false) : stars.delete(s.id)) })
    ])));
    if (!n) $("#fvList").append(el("p", { class: "hint", text: t("fv_empty") }));
    for (const id of ["#btnFvPlay", "#btnFvCut", "#btnFvCopy", "#btnFvPick"]) $(id).disabled = !n;
  }
  function renderFolders(now) {
    const chip = (id, name, color) => el("button", { class: "tag" + (view === id ? " on" : ""), "aria-pressed": view === id, onclick: () => { view = id; changed(); } }, [
      ...(color ? [el("i", { class: "dot on", style: `--c:${color}` })] : []), document.createTextNode(` ${name} `), el("b", { text: subs(id).length })]);
    $("#fvFolders").replaceChildren(...(folders.length > 1 ? [chip("", t("fv_all"))] : []), ...folders.map(f => chip(f.id, nameOf(f), f.color)),
      el("button", { class: "tag", text: "+ " + t("fv_folder"), onclick: () => { view = make().id; changed(); const n = $("#fvName"); n.focus(); n.select(); } }));
    $("#fvEdit").classList.toggle("hidden", !now); if (!now) return;
    const n = $("#fvName"); if (n !== document.activeElement) n.value = nameOf(now);
    $("#fvColors").replaceChildren(...COLORS.map((c, i) => el("button", { class: "dot big" + (c === now.color ? " on" : ""), style: `--c:${c}`, "aria-label": `${t("fv_color")} ${i + 1}`, "aria-pressed": c === now.color, onclick: () => { now.color = c; changed(); } })));
    $("#fvDrop").classList.toggle("hidden", folders.length < 2);
  }
  function rename() { const f = folder(view), v = $("#fvName").value.trim(); if (f && v && v !== nameOf(f)) { f.name = v; changed(); } }
  function dropFolder() {
    const f = folder(view); if (!f || folders.length < 2) return;
    undoable(`${nameOf(f)}: ${t("hs_deleted")}`, () => { for (const id of [...stars.keys()]) put(id, f.id, false); folders = folders.filter(x => x !== f); view = folders[0].id; });
  }
  const watch = (list, any) => { if (SSP.player.duration) SSP.nav.jump(() => { close(); $("#hkModal").classList.add("hidden"); }); play(parts(list), any); };
  const open = () => { $("#fvModal").classList.remove("hidden"); $("#fvPad").value = String(pad); $("#fvAgain").checked = again; render(); };
  const close = () => $("#fvModal").classList.add("hidden");
  function setAgain(x) { again = x; write("ssp-fav-loop", x ? "1" : "0"); $("#fvLoop").checked = $("#fvAgain").checked = x; }

  function init() {
    $("#btnFavs").addEventListener("click", open);
    $("#btnFavPlay").addEventListener("click", () => play(parts(subs())));
    $("#fvClose").addEventListener("click", close);
    $("#fvModal").addEventListener("click", e => { if (e.target.id === "fvModal") close(); });
    $("#fvName").addEventListener("change", rename); $("#fvName").addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") e.target.blur(); });
    $("#fvDrop").addEventListener("click", dropFolder);
    $("#btnPickFav").addEventListener("click", () => { addTo(target(), SSP.picks.subs().map(s => s.id)); SSP.picks.clear(); });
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
    init, open, toggle, look, subs, parts, play, stop, skip, playFolder, addTo, data, folders: () => folders.map(f => ({ id: f.id, name: nameOf(f) })),
    has: id => stars.has(id), inside, watch,
    load(d) { stop(); restore(d); render(); SSP.bus.emit("favs:change"); },
    get size() { return subs("").length; }, get state() { return run && { tag: run.tag, i: run.i, n: run.parts.length, ...run.parts[run.i] }; }
  };
})();
