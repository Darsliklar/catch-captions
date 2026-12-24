/* Subtitle Studio Pro — storage/project.js
   Multiple projects in IndexedDB, timed autosave, crash recovery. */
"use strict";
SSP.project = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  let cur = null;                // {id, name, createdAt, updatedAt, subtitles, videoName}
  let autosaveTimer = 0;

  function fresh(name) {
    return {
      id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name || "Untitled project",
      createdAt: Date.now(), updatedAt: Date.now(),
      subtitles: [], clips: [], examples: [], realia: [], favs: [], scenes: [], thesis: null, videoName: null
    };
  }

  function snapshot() {
    return {
      ...cur,
      updatedAt: Date.now(),
      subtitles: SSP.model.serializeState(),
      clips: SSP.cutter.clips,
      examples: SSP.examples.all(),
      realia: SSP.realia.all(),
      favs: SSP.favs.data(),
      scenes: SSP.scenes.all(),
      thesis: SSP.thesis.all(),
      videoName: SSP.player.sourceName || cur.videoName
    };
  }

  /* ---------------- One project, one window ---------------- */
  /* The browser gives each open project a lock. A second window has to ask for it;
     the first one then stops saving, so neither overwrites the other's work. */
  const TAB = "ssp-tab-project";
  let lock = null, frozen = false;                          // lock: { id, free }
  const lockName = id => `${SSP.who.base}:project:${id}`;
  const line = window.BroadcastChannel ? new BroadcastChannel(SSP.who.base) : null;
  function claim(id, steal = false) {
    if (lock?.id === id && !frozen) return Promise.resolve(true);
    if (!navigator.locks) { lock?.free?.(); lock = { id }; return Promise.resolve(true); }
    return new Promise(res => {
      const mine = { id };
      navigator.locks.request(lockName(id), steal ? { steal: true } : { ifAvailable: true }, l => {
        if (!l) { res(false); return undefined; }
        lock?.free?.(); lock = mine; frozen = false; res(true);
        return new Promise(r => { mine.free = r; });
      }).catch(() => { if (lock === mine) taken(); else res(false); });
    });
  }
  /** The other window saves first, then this one takes the project over. */
  async function takeOver(id) {
    if (line) await new Promise(res => { const h = e => { if (e.data?.saved === id) { line.removeEventListener("message", h); res(); } }; line.addEventListener("message", h); line.postMessage({ give: id }); setTimeout(() => { line.removeEventListener("message", h); res(); }, 1200); });
    return claim(id, true);
  }
  line?.addEventListener("message", async e => { if (e.data?.give && lock?.id === e.data.give && !frozen) { await autosave(true).catch(() => {}); line.postMessage({ saved: e.data.give }); } });
  function taken() { frozen = true; SSP.player.video.pause(); $("#takenModal").classList.remove("hidden"); }
  /** Opens a stored project; when another window has it, asks what to do. */
  async function enter(id, quiet = false) {
    let ok = await claim(id);
    if (!ok && quiet) { await new Promise(r => setTimeout(r, 500)); ok = await claim(id); }     // a reload: the old page is just leaving
    if (ok) { const p = await SSP.db.getProject(id); if (p) { openProject(p); return true; } return false; }
    const name = (await SSP.db.getProject(id))?.name || "";
    return new Promise(res => {
      $("#busyName").textContent = name; $("#busyModal").classList.remove("hidden");
      const done = r => { $("#busyModal").classList.add("hidden"); res(r); };
      $("#btnBusyHere").onclick = async () => { await takeOver(id); const p = await SSP.db.getProject(id); if (p) openProject(p); done(true); };
      $("#btnBusyCopy").onclick = async () => { const p = await SSP.db.getProject(id); await importSnapshot({ ...p, name: `${p.name} (2)` }); done(true); };
      $("#btnBusyNew").onclick = () => { newProject(); done(true); };
    });
  }

  let warned = false;
  async function saveNow(toastIt = true) {
    if (SSP.who.ask) return;
    if (!cur) return;
    if (!await store()) return;
    if (toastIt) SSP.toast(SSP.i18n.t("saved"), "ok", 1200);
  }

  /** Project and its undo history, stamped alike so they can never be mismatched. False when it could not be written. */
  async function store() {
    if (frozen) return false;
    cur = snapshot();
    const h = SSP.model.history();
    const history = { at: cur.updatedAt, done: h.done, undone: h.undone };
    SSP.model.markClean();
    const id = cur.id;
    try { await Promise.all([SSP.db.saveProject(cur), SSP.db.kvSet("hist:" + id, history), SSP.db.kvSet("lastProjectId", id), SSP.db.kvDel("dirty:" + id)]); warned = false; return true; }
    catch (e) {
      console.error("save:", e); SSP.model.markDirty();                    // the next autosave tries again
      if (!warned) { warned = true; SSP.toastAction(`${SSP.i18n.t("save_failed")} (${e.name})`, SSP.i18n.t("save_file"), () => document.querySelector("#btnBackup").click(), 60000); }
      return false;
    }
  }

  const autosave = async quiet => {
    if (!cur || !SSP.model.isDirty()) return;
    if (!await store() || quiet) return;
    SSP.bus.emit("status", SSP.i18n.t("autosaved") + " · " + new Date().toLocaleTimeString());
    setTimeout(() => SSP.bus.emit("status", ""), 2500);
  };

  function scheduleAutosave() {
    clearInterval(autosaveTimer);
    const sec = SSP.settings.get().autosaveSec || 30;
    autosaveTimer = setInterval(() => autosave(), sec * 1000);
  }

  function openProject(p) {
    cur = p; claim(p.id);
    try { sessionStorage.setItem(TAB, p.id); } catch (_) {}
    $("#projectName").value = p.name;
    SSP.model.load(p.subtitles || []);
    SSP.picks.clear();
    SSP.cutter.loadClips(p.clips);
    SSP.examples.load(p.examples);
    SSP.realia.load(p.realia);
    SSP.favs.load(p.favs);
    SSP.scenes.load(p.scenes);
    SSP.thesis.load(p.thesis);
    SSP.bus.emit("history:change");
    SSP.db.kvGet("hist:" + p.id).then(h => {
      if (h && h.at === p.updatedAt && cur?.id === p.id && !SSP.model.history().done.length) SSP.model.loadHistory(h);
    }).catch(() => {});
    SSP.bus.emit("project:open", p);
    SSP.db.kvSet("lastProjectId", p.id).catch(() => {});
  }

  function newProject(name) {
    openProject(fresh(name));
    saveNow(false);
  }

  async function importSnapshot(proj) {
    const p = fresh(proj.name || "Restored project");
    p.subtitles = proj.subtitles || [];
    p.clips = proj.clips || [];
    p.examples = proj.examples || [];
    p.realia = proj.realia || [];
    p.favs = proj.favs || [];
    p.scenes = proj.scenes || [];
    p.thesis = proj.thesis || null;
    p.videoName = proj.videoName || null;
    await SSP.db.saveProject(p);
    openProject(p);
  }

  /* ---------------- Projects modal ---------------- */
  async function renderModal() {
    const t = SSP.i18n.t;
    const list = $("#projList");
    list.innerHTML = "";
    const items = await SSP.db.listProjects();
    for (const p of items) {
      list.append(el("div", { class: "item" }, [
        el("span", { class: "grow", text: p.name }),
        el("span", { class: "meta", text: `${(p.subtitles || []).length} · ${new Date(p.updatedAt).toLocaleString()}` }),
        el("button", {
          class: "btn outline", text: t("open_project"),
          onclick: async () => { await saveNow(false); closeModal(); if (cur?.id !== p.id) await enter(p.id); }
        }),
        el("button", {
          class: "btn danger icon", "aria-label": t("delete_project"), html: "✕",
          onclick: async e => {
            e.stopPropagation();
            if (!confirm(t("confirm_delete_project"))) return;
            if (cur?.id !== p.id && !await claim(p.id).then(ok => { if (ok) claim(cur.id); return ok; })) { SSP.toast(t("pj_inuse"), "err", 4000); return; }
            await SSP.db.deleteProject(p.id);
            SSP.db.kvDel("hist:" + p.id); SSP.voice.forget(p.id);
            if (cur && cur.id === p.id) newProject();
            renderModal();
          }
        })
      ]));
    }
  }
  const openModal = () => { renderModal(); $("#projModal").classList.remove("hidden"); };
  const closeModal = () => $("#projModal").classList.add("hidden");

  /* ---------------- Boot / crash recovery ---------------- */
  async function boot() {
    let own = null; try { own = sessionStorage.getItem(TAB); } catch (_) {}
    const lastId = own || await SSP.db.kvGet("lastProjectId").catch(() => null);
    if (lastId && await SSP.db.getProject(lastId).catch(() => null)) {
      const wasDirty = await SSP.db.kvGet("dirty:" + lastId).catch(() => null);
      if (!cur) cur = fresh();                              // something to stand on while the question is open
      if (await enter(lastId, true).catch(() => false)) { if (wasDirty && cur.id === lastId) SSP.toast(SSP.i18n.t("recovered"), "ok", 4000); return; }
    }
    newProject();
  }

  function init() {
    $("#btnProjects").addEventListener("click", openModal);
    $("#projClose").addEventListener("click", closeModal);
    $("#projModal").addEventListener("click", e => { if (e.target.id === "projModal") closeModal(); });
    $("#btnNewProject").addEventListener("click", () => { saveNow(false).then(() => { newProject(); closeModal(); }); });
    $("#btnSave").addEventListener("click", () => saveNow());
    $("#btnTakenBack").addEventListener("click", async () => { const id = cur.id; await takeOver(id); const p = await SSP.db.getProject(id); $("#takenModal").classList.add("hidden"); if (p) openProject(p); });

    $("#projectName").addEventListener("change", () => {
      if (cur) { cur.name = $("#projectName").value.trim() || "Untitled project"; saveNow(false); }
    });
    $("#projectName").addEventListener("keydown", e => e.stopPropagation());

    // Crash-recovery flag: set while dirty, cleared on save + on clean unload
    SSP.bus.on("model:change", SSP.debounce(() => { if (SSP.model.isDirty()) SSP.db.kvSet("dirty:" + cur.id, 1).catch(() => {}); }, 500));
    // every change reaches the disk within seconds; closing the tab loses nothing
    SSP.bus.on("model:change", SSP.debounce(() => autosave(true), 2000));
    window.addEventListener("pagehide", () => autosave(true));
    document.addEventListener("visibilitychange", () => { if (document.hidden) autosave(true); });

    SSP.bus.on("settings:change", scheduleAutosave);
    scheduleAutosave();
  }

  return {
    init, boot, saveNow, newProject, openProject, importSnapshot, snapshot,
    name: () => cur ? cur.name : "", get current() { return cur; }
  };
})();
