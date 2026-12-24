/* Subtitle Studio Pro — components/people.js
   Who is working at this computer: the question on a new tab, the row in the
   project window, and the ready-made sample for a first look. */
"use strict";
SSP.people = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el, W = SSP.who;
  const t = k => SSP.i18n.t(k);
  const nameOf = u => u.name || t("wh_first");
  const leave = async to => { await SSP.project.saveNow(false); W.use(to); };

  function chooser() {
    const n = el("input", { class: "inp", type: "text", maxlength: 40, placeholder: t("wh_name"), onkeydown: e => { e.stopPropagation(); if (e.key === "Enter") add(); } });
    const add = () => { if (n.value.trim()) W.use(W.add(n.value).id); };
    $("#whoList").replaceChildren(...W.list().map(u => el("button", { class: "btn outline who", text: nameOf(u), onclick: () => W.use(u.id) })));
    $("#whoNew").replaceChildren(n, el("button", { class: "btn primary", text: t("re_add"), onclick: add }));
    $("#whoModal").classList.remove("hidden");
  }
  /** How much the browser holds for this site, and whether it may clear it by itself. Films are never in it. */
  async function space() {
    const st = navigator.storage, box = $("#spaceNote"); box.textContent = ""; if (!st?.estimate) return;
    try {
      const { usage = 0, quota = 0 } = await st.estimate(), safe = await st.persist?.().catch(() => false);
      const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : Math.max(1, Math.round(n / 1e6)) + " MB", low = quota - usage < 3e8;
      box.textContent = [t("st_used").replace("{u}", mb(usage)).replace("{f}", mb(quota - usage)), t(low ? "st_low" : safe ? "st_safe" : "st_unsafe")].join(" ");
      box.classList.toggle("warn", low);
    } catch (_) {}
  }
  function row() {
    space();
    const list = W.list(), s = el("select", { "aria-label": t("wh_user"), onchange: e => { e.target.value === "+" ? ask() : leave(e.target.value); } }, [...list.map(u => el("option", { value: u.id, text: nameOf(u) })), el("option", { value: "+", text: "+ " + t("wh_new") })]);
    s.value = W.id;
    const n = el("input", { class: "inp", type: "text", maxlength: 40, placeholder: t("wh_name"), onkeydown: e => { e.stopPropagation(); if (e.key === "Enter") save(); if (e.key === "Escape") row(); } });
    let mode = "";
    const save = () => { const v = n.value.trim(); if (!v) return; if (mode === "new") leave(W.add(v).id); else { W.rename(W.id, v); row(); chip(); } };
    const edit = m => { mode = m; n.value = m === "new" ? "" : W.name; $("#whoRow").replaceChildren(n, el("button", { class: "btn primary", text: "✓", "aria-label": t("save"), onclick: save }), el("button", { class: "btn", text: t("cancel"), onclick: row })); n.focus(); };
    const ask = () => edit("new");
    $("#whoRow").replaceChildren(el("span", { class: "muted", text: t("wh_user") + ":" }), s, el("button", { class: "btn", text: t("wh_rename"), onclick: () => edit("name") }),
      ...(list.length > 1 ? [el("button", { class: "btn outline", text: t("wh_leave"), title: t("wh_leave_hint"), onclick: () => leave(null) })] : []),
      ...(W.id ? [el("button", { class: "btn danger", text: t("delete_sub"), onclick: drop })] : []));
    $("#whoNote").textContent = t(list.length > 1 ? "wh_note" : "wh_note1");
  }
  /** Removes the person working here, after a clear question; the database can only go once it is closed. */
  function drop() {
    if (!confirm(t("wh_drop").replace("{n}", nameOf({ name: W.name })))) return;
    try { sessionStorage.setItem("ssp-who-drop", W.id); } catch (_) {}
    W.use("");
  }

  async function sample() {
    try {
      await SSP.project.saveNow(false);
      const [data, film] = await Promise.all([fetch("namuna/namuna.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }), fetch("namuna/namuna.mp4").then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); })]);
      await SSP.project.importSnapshot({ ...data, name: t("wh_sample") });
      SSP.player.loadFile(new File([film], "namuna.mp4", { type: "video/mp4" }));
      const first = SSP.model.all()[0]; if (first) SSP.model.select(first.id, false);
    } catch (e) { SSP.toast(`${t("wh_sample")}: ${e.message}`, "err", 5000); }
  }

  /** On a shared computer the name stands next to the project, so that nobody works under another name unnoticed. */
  function chip() {
    let c = $("#whoChip"); if (W.list().length < 2 || W.ask) return c?.remove();
    if (!c) { c = el("button", { id: "whoChip", class: "btn", onclick: () => $("#btnProjects").click() }); $("#projectName").after(c); }
    c.textContent = nameOf({ name: W.name }); c.title = t("wh_user");
  }

  function init() {
    chip(); link();
    let old = null; try { old = sessionStorage.getItem("ssp-who-drop"); sessionStorage.removeItem("ssp-who-drop"); } catch (_) {}
    if (old) W.remove(old).then(() => SSP.toast(t("hs_deleted"), "ok"), () => SSP.toast(t("pj_inuse"), "err", 5000));
    $("#btnProjects").addEventListener("click", row); $("#btnSample").addEventListener("click", sample); $("#btnSample2").addEventListener("click", () => { $("#projModal").classList.add("hidden"); sample(); });
    SSP.bus.on("i18n:change", () => { if (!$("#projModal").classList.contains("hidden")) row(); if (W.ask) chooser(); chip(); link(); });
    if (W.ask) chooser();
  }
  /** The guide exists in Uzbek and Chinese. */
  const guide = () => SSP.i18n.lang === "zh" ? "qollanma-zh.html" : "qollanma.html";
  const link = () => { $("#dropHint .first a").href = guide(); };
  return { init, sample, row, guide };
})();
