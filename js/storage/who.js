/* Subtitle Studio Pro — storage/who.js
   Several people on one computer. Each has a database and settings of their
   own; the first keeps the original names, so earlier work stays where it was.
   This keeps work apart, it is not a password: anyone at the computer can pick
   any name. The choice belongs to the tab, so two people can also work side by side. */
"use strict";
SSP.who = (() => {
  const USERS = "ssp-users", TAB = "ssp-who", LAST = "ssp-who-last";
  const PER_TAB = ["ssp-el-key", "ssp-remote", "ssp-tab-project"];
  const get = (s, k) => { try { return s.getItem(k); } catch { return null; } };
  const set = (s, k, v) => { try { v === null ? s.removeItem(k) : s.setItem(k, v); } catch (_) {} };

  function list() {
    let l; try { l = JSON.parse(get(localStorage, USERS)); } catch (_) {}
    l = Array.isArray(l) ? l.filter(u => u && /^[a-z0-9]*$/.test(u.id)) : [];
    return l.some(u => u.id === "") ? l : [{ id: "", name: "" }, ...l];
  }
  const write = l => set(localStorage, USERS, JSON.stringify(l));

  const all = list(), mine = get(sessionStorage, TAB), last = get(localStorage, LAST) || "";
  const known = id => all.some(u => u.id === id);
  const id = mine !== null && known(mine) ? mine : known(last) ? last : "";
  const ask = all.length > 1 && !(mine !== null && known(mine));             // a new tab on a shared computer
  if (!ask) set(sessionStorage, TAB, id);

  /** This tab becomes someone else's: nothing of the former person stays in it. */
  function use(next) {
    for (const k of PER_TAB) set(sessionStorage, k, null);
    if (next === null) set(sessionStorage, TAB, null); else { set(sessionStorage, TAB, next); set(localStorage, LAST, next); }
    location.reload();
  }
  function add(name) { const u = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name.trim().slice(0, 40) }; write([...list(), u]); return u; }
  const rename = (i, name) => write(list().map(u => u.id === i ? { ...u, name: name.trim().slice(0, 40) } : u));
  const base = i => "subtitle-studio-pro" + (i ? "~" + i : "");
  async function remove(i) {
    if (!i) return;
    await new Promise((res, rej) => { const r = indexedDB.deleteDatabase(base(i)); r.onsuccess = res; r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("open")); });
    write(list().filter(u => u.id !== i));
    try { for (const k of Object.keys(localStorage)) if (k.startsWith("ssp-") && k.endsWith("~" + i)) localStorage.removeItem(k); } catch (_) {}
  }
  return { id, ask, base: base(id), list, use, add, rename, remove, get name() { return list().find(u => u.id === id)?.name || ""; } };
})();

/** localStorage of the person working in this tab. */
SSP.local = (() => {
  const k = x => SSP.who.id ? `${x}~${SSP.who.id}` : x;
  return { getItem: x => localStorage.getItem(k(x)), setItem: (x, v) => localStorage.setItem(k(x), v), removeItem: x => localStorage.removeItem(k(x)) };
})();
