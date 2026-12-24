/* Subtitle Studio Pro — ui.js
   Fits the interface to the screen: size setting, top bar that folds when it is
   too narrow, phone layout with bottom tabs, the tools menu, update notice. */
"use strict";
SSP.ui = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  const phoneMq = window.matchMedia("(max-width: 820px), (max-height: 520px) and (pointer: coarse)");

  /* ---------------- Size ---------------- */
  function applyScale() {
    document.documentElement.style.setProperty("--ui", SSP.settings.get().uiScale || 1);
    fit();
    SSP.bus.emit("ui:change");
  }
  /** Current size of the interface relative to the design (1rem = 16px). */
  const scale = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;

  /* ---------------- Top bar ---------------- */
  function fit() {
    const bar = $("#topbar"), c = document.body.classList;
    c.remove("tb-1", "tb-2", "tb-3");
    if (c.contains("phone")) return;
    for (const k of ["tb-1", "tb-2", "tb-3"]) { if (bar.scrollWidth <= bar.clientWidth) break; c.add(k); }
  }

  /* ---------------- Phone ---------------- */
  function applyPhone() {
    const on = phoneMq.matches;
    document.body.classList.toggle("phone", on);
    if (on && !document.body.dataset.tab) tab("list");
    if (on) { $("#videoPane").style.flex = ""; $("#sidePane").style.flex = ""; $("#timelinePane").style.height = ""; }
    fit(); dropHints();
    SSP.bus.emit("ui:change");
  }
  function tab(name) {
    if (name === "tools") { openTools(); return; }
    document.body.dataset.tab = name;
    SSP.dom.$$("#tabbar button").forEach(b => { const on = b.dataset.tab === name; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    const v = SSP.cueText.view.on;
    if (name === "lesson" && !v) SSP.lesson.toggle(true);
    if (name !== "lesson" && v && document.body.classList.contains("phone")) SSP.lesson.toggle(false);
  }

  /** Key hints such as "[H]" mean nothing on a phone. */
  function dropHints() {
    if (!document.body.classList.contains("phone")) return;
    SSP.dom.$$("[data-i18n]").forEach(n => { if (/\s*\[\w\]$/.test(n.textContent)) n.textContent = n.textContent.replace(/\s*\[\w\]$/, ""); });
  }

  /* ---------------- Tools menu ---------------- */
  const ICON = {
    find: '<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5L20 20M7.5 10h5"/>', star: '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.2 1.3 6.3L12 16.8 6.4 20l1.3-6.3L3 9.5l6.3-.7z"/>',
    diff: '<path d="M4 6h7M4 12h7M4 18h7M15 6h5M15 12h5M15 18h5"/>', table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    note: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>', lesson: '<path d="M3 6l9-3 9 3-9 3z"/><path d="M7 8v6c0 2 10 2 10 0V8"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>', phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    clock: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v4h4M12 8v4l3 2"/>',
    you: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20c0-4 2.5-6 5.500-6s5.500 2 5.500 6M15 14.500c3 0 6 1.500 6 5.500"/>', list: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4L6 9M14 4l-2 5M20 4l-2 5"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.300-1 .800-1 1.700M12 17h.01"/>',
    grad: '<path d="M12 4L2 9l10 5 10-5z"/><path d="M6 11.5V17c0 1.500 3 3 6 3s6-1.500 6-3v-5.500"/>',
    screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
    level: '<path d="M4 20h4v-5H4zM10 20h4V10h-4zM16 20h4V4h-4z"/>',
    bars: '<path d="M5 20V10M12 20V4M19 20v-7"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
  };
  const press = id => () => $(id).click();
  const MENU = [
    ["tm_paper", [
      ["th_mode", ICON.grad, () => SSP.thesis.toggle(true), () => SSP.thesis.size], ["cc_title", ICON.find, () => SSP.concord.open()], ["ex_title", ICON.star, () => SSP.examples.open(), () => SSP.examples.size], ["re_title", ICON.list, () => SSP.realia.open(), () => SSP.realia.size],
      ["ad_title", ICON.you, () => SSP.address.open()], ["sp_title", ICON.bars, () => SSP.speakers.open()],
      ["ch_title", ICON.diff, () => SSP.changes.open(), () => SSP.model.changed().length], ["pick_word", ICON.table, () => SSP.wordTable.open()],
      ["notes_title", ICON.note, () => SSP.notes.open(), () => SSP.notes.noted().length]]],
    ["tm_class", [["lesson_hint", ICON.lesson, () => document.body.classList.contains("phone") ? tab("lesson") : SSP.lesson.toggle(true)], ["th_title", ICON.screen, () => SSP.screen.start()], ["cl_title", ICON.you, () => SSP.classroom.open()], ["hk_title", ICON.level, () => SSP.hsk.open()], ["vc_title", ICON.book, () => SSP.vocab.open(), () => SSP.vocab.size], ["rm_title", ICON.phone, () => SSP.remote.open()]]],
    ["tm_subs", [["sc_title", ICON.film, () => SSP.scenes.open(), () => SSP.scenes.size], ["fv_title", ICON.star, () => SSP.favs.open(), () => SSP.favs.size], ["search", "#btnSearch"], ["qc", "#btnQC"], ["hanzi", "#btnHanzi"], ["sync", "#btnSync"], ["asr", "#btnAsr"], ["cut", "#btnCut"], ["vo_title", ICON.mic, () => SSP.voice.open(), () => SSP.voice.size]]],
    ["tm_project", [["gd_title", ICON.help, () => window.open(SSP.people.guide(), "_blank", "noopener")], ["wh_sample", ICON.film, () => SSP.people.sample()], ["hs_title", ICON.clock, () => SSP.history.open(), () => SSP.model.history().done.length], ["projects", "#btnProjects"], ["open_video", "#btnOpenVideo"], ["open_subs", "#btnOpenSubs"], ["new_subs", "#btnNewSubs"], ["save", "#btnSave"], ["export", "#btnExport"], ["theme", "#btnTheme"], ["settings", "#btnSettings"]]]
  ];
  function openTools() {
    $("#toolsBody").replaceChildren(...MENU.map(([title, items]) => el("section", {}, [
      el("h3", { text: t(title) }),
      el("div", { class: "tools-grid" }, items.map(([key, icon, run, count]) => {
        const own = icon.startsWith("#");
        const b = el("button", { class: "tool", onclick: () => { closeTools(); (own ? press(icon) : run)(); } });
        const svg = own ? $(icon).querySelector("svg")?.outerHTML : `<svg viewBox="0 0 24 24">${icon}</svg>`;
        b.innerHTML = svg || '<span class="glyph">简</span>';
        b.append(el("span", { text: t(key) }));
        const n = count?.(); if (n) b.append(el("b", { class: "badge", text: n }));
        return b;
      }))
    ])));
    $("#toolsModal").classList.remove("hidden");
  }
  const closeTools = () => $("#toolsModal").classList.add("hidden");

  /* ---------------- Updates ---------------- */
  function watchUpdates() {
    if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return;   // first visit
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if ($("#updateBar")) return;
      document.body.append(el("div", { id: "updateBar", role: "status" }, [
        el("span", { text: t("up_ready") }),
        el("button", { class: "btn primary", text: t("up_reload"), onclick: async () => { await SSP.project.saveNow(false).catch(() => {}); location.reload(); } }),
        el("button", { class: "btn icon", "aria-label": t("close"), text: "✕", onclick: e => e.target.parentNode.remove() })
      ]));
    });
  }

  function init() {
    applyScale(); applyPhone(); watchUpdates();
    phoneMq.addEventListener("change", applyPhone);
    window.addEventListener("resize", SSP.debounce(() => { fit(); SSP.bus.emit("ui:change"); }, 120));
    SSP.bus.on("settings:change", applyScale);
    SSP.bus.on("i18n:change", () => { dropHints(); setTimeout(fit, 0); });
    SSP.bus.on("status", fit);
    SSP.dom.$$("#tabbar button").forEach(b => b.addEventListener("click", () => tab(b.dataset.tab)));
    $("#btnTools").addEventListener("click", openTools);
    $("#toolsClose").addEventListener("click", closeTools);
    $("#toolsModal").addEventListener("click", e => { if (e.target.id === "toolsModal") closeTools(); });
    // opening a cue for typing brings its editor forward
    SSP.bus.on("model:select", (id, focus) => { if (focus && id != null && document.body.classList.contains("phone")) tab("edit"); });
    SSP.bus.on("lesson:change", () => {
      if (!document.body.classList.contains("phone")) return;
      const on = SSP.cueText.view.on;
      if (on !== (document.body.dataset.tab === "lesson")) tab(on ? "lesson" : "list");
    });
  }
  return { init, scale, tab, openTools, get phone() { return document.body.classList.contains("phone"); } };
})();
