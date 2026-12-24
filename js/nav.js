/* Subtitle Studio Pro — nav.js
   Makes the browser's Back and Forward work inside the app: they close and
   reopen windows, return from a found line to the results, and never throw the
   user out by surprise. Also continues where the last visit ended. */
"use strict";
SSP.nav = (() => {
  const $ = SSP.dom.$;
  const t = k => SSP.i18n.t(k);

  /* ---------------- What is open right now ---------------- */
  const modals = () => SSP.dom.$$(".modal-backdrop[id]");
  function layers() {
    const out = [], phone = document.body.classList.contains("phone"), tab = document.body.dataset.tab;
    if (phone && tab && tab !== "list") out.push("tab:" + tab);
    if (!phone && SSP.cueText.view.on) out.push("lesson");
    if (SSP.cutter.isOpen) out.push("cut");
    for (const m of modals()) if (!m.classList.contains("hidden") && m.id !== "ffmpegOffer") out.push(m.id);
    return out;
  }
  /* Windows whose content must be drawn again; the others are simply shown */
  const FRESH = { exModal: () => SSP.examples.open(), chModal: () => SSP.changes.open(), vcModal: () => SSP.vocab.open(), notesModal: () => SSP.notes.open(), hsModal: () => SSP.history.open(), clModal: () => SSP.classroom.open(), scModal: () => SSP.scenes.open(), hkModal: () => SSP.hsk.open(), fvModal: () => SSP.favs.open(), adModal: () => SSP.address.open(), reModal: () => SSP.realia.open(), spModal: () => SSP.speakers.open(), voModal: () => SSP.voice.open(), toolsModal: () => SSP.ui.openTools() };

  function show(want) {
    const phone = document.body.classList.contains("phone");
    for (const m of modals()) {
      if (m.id === "ffmpegOffer") continue;
      const on = want.includes(m.id), is = !m.classList.contains("hidden");
      if (is && !on) m.classList.add("hidden");
      if (!is && on) FRESH[m.id] ? FRESH[m.id]() : m.classList.remove("hidden");
    }
    if (SSP.cutter.isOpen !== want.includes("cut")) want.includes("cut") ? SSP.cutter.open() : SSP.cutter.close();
    if (phone) SSP.ui.tab((want.find(x => x.startsWith("tab:")) || "tab:list").slice(4));
    else if (SSP.cueText.view.on !== want.includes("lesson")) SSP.lesson.toggle(want.includes("lesson"));
  }

  /* ---------------- Place in the film ---------------- */
  function place() {
    const m = modals().find(x => !x.classList.contains("hidden"));
    const list = m?.querySelector(".list, #exList"), box = m?.querySelector(".modal");
    return { id: SSP.model.selectedId, t: SSP.player.time, list: list?.scrollTop || 0, box: box?.scrollTop || 0 };
  }
  function goTo(p) {
    if (p.id != null && SSP.model.get(p.id)) SSP.model.select(p.id, false);
    if (Math.abs(SSP.player.time - p.t) > 0.05) SSP.player.seek(p.t);
    const m = modals().find(x => !x.classList.contains("hidden"));
    if (m) { const l = m.querySelector(".list, #exList"); if (l) l.scrollTop = p.list; m.querySelector(".modal").scrollTop = p.box; }
  }

  /* ---------------- History entries ----------------
     trail mirrors the entries of this visit; each history.state carries its own
     snapshot, so entries from before a reload work too. */
  let trail = [], at = 0, skip = false, applying = false;
  const same = (a, b) => a.join() === b.join();
  const state = (i, l, p, extra) => ({ ssp: 1, i, layers: l, ...(p && { place: p }), ...extra });
  function push(l, p) { at++; trail.length = at; trail[at] = { layers: l }; history.pushState(state(at, l, p), ""); }
  function replace(l, p) { trail[at] = { layers: l }; history.replaceState(state(at, l, p, history.state?.guard && { guard: 1 }), ""); }

  function sync() {
    if (applying) return;
    const now = layers(), cur = trail[at].layers;
    if (same(now, cur)) return;
    if (now.length > cur.length) { arm(); push(now); }
    else if (now.length < cur.length && at > 0 && trail[at - 1] && same(trail[at - 1].layers, now)) { skip = true; history.back(); }
    else replace(now);
  }
  const later = () => { clearTimeout(later.t); later.t = setTimeout(sync, 0); };

  /** Leave a result list for a line of the film; Back returns to the list. */
  function jump(go) {
    clearTimeout(later.t); sync();
    history.replaceState({ ...history.state, place: place() }, "");
    applying = true;
    go();
    push(layers(), place());
    setTimeout(() => { applying = false; later(); }, 0);
  }

  /* First step back from the main screen only warns */
  let armed = false, leaving = 0;
  function arm() {
    if (armed || !(SSP.model.count() || SSP.player.hasVideo)) return;
    armed = true;
    const base = trail[at];
    history.replaceState(state(at, base.layers, null, { guard: 1 }), "");
    push(base.layers);
  }

  function onPop(e) {
    const s = e.state;
    if (!s?.ssp) return;
    at = s.i; trail[at] = { layers: s.layers };
    if (skip) { skip = false; later(); return; }
    applying = true;
    show(s.layers);
    if (s.place) goTo(s.place);
    document.activeElement?.blur?.();
    setTimeout(() => { applying = false; later(); }, 0);
    clearTimeout(leaving);
    if (s.guard) {
      SSP.toast(t("nav_exit"), "", 2600);
      SSP.project.saveNow(false);
      leaving = setTimeout(() => { if (history.state?.guard) history.forward(); }, 2600);
    }
  }

  /* ---------------- Continue where I stopped ---------------- */
  const KEY = "ssp-places";
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  let wanted = null;                      // { name, t } to seek once that video opens
  function remember() {
    const p = SSP.project.current; if (!p) return;
    const all = read(), s = SSP.model.selected, old = all[p.id];
    const video = SSP.player.sourceName;
    all[p.id] = { name: video || old?.name || null, t: video ? SSP.player.time : old?.t || 0, start: s ? s.start : null, at: Date.now() };
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 30);
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep))); } catch (_) {}
  }

  async function resume() {
    const p = SSP.project.current, r = p && read()[p.id], btn = $("#btnResume");
    btn.classList.add("hidden"); wanted = null;
    if (!r) return;
    const s = r.start != null && SSP.model.all().find(x => Math.abs(x.start - r.start) < 0.01);
    if (s && SSP.model.selectedId == null) SSP.model.select(s.id, false);
    if (!r.name || SSP.player.hasVideo) return;
    wanted = r;
    const it = (await SSP.db.listRecents().catch(() => [])).find(x => x.name === r.name || x.url === r.name);
    if (wanted !== r || SSP.player.hasVideo) return;
    const load = async ask => {
      if (it?.url) { SSP.player.loadURL(it.url); return true; }
      if (!it?.handle) return false;
      let ok = await it.handle.queryPermission({ mode: "read" }) === "granted";
      if (!ok && ask) ok = await it.handle.requestPermission({ mode: "read" }) === "granted";
      if (ok) SSP.player.loadFile(await it.handle.getFile());
      return ok;
    };
    if (!it?.url && await load(false).catch(() => false)) return;      // Chrome still allows it: open at once
    btn.textContent = t("nav_resume").replace("{f}", r.name.split("/").pop()).replace("{t}", SSP.time.fmt(r.t).slice(0, 8));
    btn.classList.remove("hidden");
    btn.onclick = async () => { if (!await load(true).catch(() => false)) $("#btnOpenVideo").click(); };
  }

  function init() {
    trail = [{ layers: layers() }];
    history.replaceState(state(0, trail[0].layers), "");
    window.addEventListener("popstate", onPop);
    const watch = new MutationObserver(later);
    for (const n of [...modals(), $("#cutBar"), $("#lessonBar")]) watch.observe(n, { attributes: true, attributeFilter: ["class"] });
    watch.observe(document.body, { attributes: true, attributeFilter: ["data-tab"] });
    window.addEventListener("pointerup", () => arm());

    setInterval(remember, 4000);
    window.addEventListener("pagehide", remember);
    document.addEventListener("visibilitychange", () => { if (document.hidden) remember(); });
    SSP.bus.on("video:ready", () => {
      const name = SSP.player.sourceName;
      if (wanted && wanted.name === name && wanted.t < SSP.player.duration) SSP.player.seek(wanted.t);
      wanted = null;
    });
    SSP.bus.on("project:open", () => { if (booted) setTimeout(resume, 0); });
  }
  let booted = false;
  return { init, jump, resume: () => { booted = true; return resume(); }, get depth() { return at; }, get layers() { return layers(); } };
})();
