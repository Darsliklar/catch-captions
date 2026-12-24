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

  let warned = false;
  async function saveNow(toastIt = true) {
    if (!cur) return;
    if (!await store()) return;
    if (toastIt) SSP.toast(SSP.i18n.t("saved"), "ok", 1200);
  }

  /** Project and its undo history, stamped alike so they can never be mismatched. False when it could not be written. */
  async function store() {
    cur = snapshot();
    const h = SSP.model.history();
    const history = { at: cur.updatedAt, done: h.done, undone: h.undone };
    SSP.model.markClean();
    const id = cur.id;
    try { await Promise.all([SSP.db.saveProject(cur), SSP.db.kvSet("hist:" + id, history), SSP.db.kvSet("lastProjectId", id), SSP.db.kvDel("dirtyFlag")]); warned = false; return true; }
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
    cur = p;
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
          onclick: async () => { await saveNow(false); openProject(await SSP.db.getProject(p.id) || p); closeModal(); }
        }),
        el("button", {
          class: "btn danger icon", "aria-label": t("delete_project"), html: "✕",
          onclick: async e => {
            e.stopPropagation();
            if (!confirm(t("confirm_delete_project"))) return;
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
    const lastId = await SSP.db.kvGet("lastProjectId").catch(() => null);
    const wasDirty = await SSP.db.kvGet("dirtyFlag").catch(() => null);
    if (lastId) {
      const p = await SSP.db.getProject(lastId).catch(() => null);
      if (p) {
        openProject(p);
        if (wasDirty) SSP.toast(SSP.i18n.t("recovered"), "ok", 4000);
        return;
      }
    }
    newProject();
  }

  function init() {
    $("#btnProjects").addEventListener("click", openModal);
    $("#projClose").addEventListener("click", closeModal);
    $("#projModal").addEventListener("click", e => { if (e.target.id === "projModal") closeModal(); });
    $("#btnNewProject").addEventListener("click", () => { saveNow(false).then(() => { newProject(); closeModal(); }); });
    $("#btnSave").addEventListener("click", () => saveNow());

    $("#projectName").addEventListener("change", () => {
      if (cur) { cur.name = $("#projectName").value.trim() || "Untitled project"; saveNow(false); }
    });
    $("#projectName").addEventListener("keydown", e => e.stopPropagation());

    // Crash-recovery flag: set while dirty, cleared on save + on clean unload
    SSP.bus.on("model:change", SSP.debounce(() => { if (SSP.model.isDirty()) SSP.db.kvSet("dirtyFlag", 1).catch(() => {}); }, 500));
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
