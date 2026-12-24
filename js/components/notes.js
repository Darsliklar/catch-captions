/* Subtitle Studio Pro — components/notes.js
   Correction notes: one per subtitle, saved with the project, collected into a
   single list that can be copied or saved as text. */
"use strict";
SSP.notes = (() => {
  const $ = SSP.dom.$, el = SSP.dom.el;
  const t = k => SSP.i18n.t(k);
  let editing = null;
  const noted = () => SSP.model.all().filter(s => s.note);

  function report() {
    const list = noted();
    return `${t("notes_title")} — ${SSP.project.name()} (${list.length})\n\n` + list.map(s =>
      `#${SSP.model.index(s.id) + 1}  ${SSP.time.fmt(s.start)} --> ${SSP.time.fmt(s.end)}\n${s.text}\n${t("note")}: ${s.note}\n`).join("\n");
  }

  function sync() {
    const s = SSP.model.selected, n = $("#edNote");
    n.disabled = !s;
    if (n !== document.activeElement) n.value = s?.note || "";
    const count = noted().length;
    $("#btnNotes").classList.toggle("hidden", !count);
    $("#btnNotes").textContent = `✎ ${t("notes_title")} (${count})`;
    if (!$("#notesModal").classList.contains("hidden")) renderModal();
  }

  function renderModal() {
    const list = noted();
    $("#notesList").replaceChildren(...list.map(s => el("div", {
      class: "item", onclick: () => SSP.nav.jump(() => { close(); SSP.model.select(s.id, false); SSP.player.seek(s.start); })
    }, [
      el("span", { class: "meta", text: `#${SSP.model.index(s.id) + 1}\n${SSP.time.fmt(s.start).slice(0, 8)}` }),
      el("span", { class: "grow note-body" }, [el("div", { class: "muted", text: s.text }), el("div", { text: s.note })]),
      el("button", {
        class: "btn outline", text: "✓ " + t("note_done"),
        onclick: e => { e.stopPropagation(); SSP.model.update(s.id, { note: "" }); }
      })
    ])));
    $("#btnNotesCopy").disabled = $("#btnNotesSave").disabled = !list.length;
    if (!list.length) $("#notesList").append(el("p", { class: "hint", style: "padding:10px", text: t("notes_empty") }));
  }
  const open = () => { $("#notesModal").classList.remove("hidden"); renderModal(); };
  const close = () => $("#notesModal").classList.add("hidden");

  function init() {
    const n = $("#edNote");
    n.addEventListener("focus", () => { editing = SSP.model.selectedId; SSP.player.video.pause(); });
    n.addEventListener("change", () => { if (editing != null) SSP.model.update(editing, { note: n.value.trim() }); });
    n.addEventListener("blur", () => { editing = null; setTimeout(sync, 0); });
    n.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") n.blur(); });
    $("#btnNotes").addEventListener("click", open);
    $("#notesClose").addEventListener("click", close);
    $("#notesModal").addEventListener("click", e => { if (e.target.id === "notesModal") close(); });
    $("#btnNotesCopy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(report()); SSP.toast(t("copied"), "ok"); }
      catch (e) { SSP.toast(e.message, "err"); }
    });
    $("#btnNotesSave").addEventListener("click", () =>
      SSP.download(`${SSP.basename(SSP.player.sourceName?.split("/").pop() || SSP.project.name())}_${t("notes_file")}.txt`, "\ufeff" + report()));
    document.addEventListener("keydown", e => {
      if (e.key !== "n" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || n.disabled || !n.offsetParent) return;
      e.preventDefault(); n.focus();
    });
    ["model:select", "model:change", "i18n:change"].forEach(ev => SSP.bus.on(ev, sync));
    sync();
  }
  return { init, open, report, noted };
})();
