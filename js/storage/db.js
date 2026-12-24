/* Subtitle Studio Pro — storage/db.js
   IndexedDB: projects, recents (file handles when supported), crash-recovery autosave.
   LocalStorage: settings. */
"use strict";
SSP.db = (() => {
  const NAME = SSP.who.base, VER = 1;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const req = indexedDB.open(NAME, VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("projects"))
          db.createObjectStore("projects", { keyPath: "id" }).createIndex("updatedAt", "updatedAt");
        if (!db.objectStoreNames.contains("recents"))
          db.createObjectStore("recents", { keyPath: "key" });
        if (!db.objectStoreNames.contains("kv"))
          db.createObjectStore("kv", { keyPath: "k" });
      };
      req.onsuccess = () => {
        const db = req.result, lost = () => { if (dbp === mine) dbp = null; };
        db.onclose = lost;                                    // the browser dropped the connection
        db.onversionchange = () => { db.close(); lost(); };
        res(db);
      };
      req.onerror = () => rej(req.error);
    });
    const mine = dbp;
    mine.catch(() => { if (dbp === mine) dbp = null; });      // the next call tries again
    return dbp;
  }

  async function tx(store, mode, fn) {
    const used = open();
    try { return await run(await used, store, mode, fn); }
    catch (e) {
      if (e?.name !== "InvalidStateError") throw e;           // "The database connection is closing": connect again, once
      if (dbp === used) dbp = null;
      return run(await open(), store, mode, fn);
    }
  }
  function run(db, store, mode, fn) {
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      try { out = fn(s); } catch (e) { rej(e); return; }
      t.oncomplete = () => {
        if (out && "result" in out) res(out.result); else res(out);
      };
      t.onerror = t.onabort = () => rej(t.error || new DOMException("aborted", "AbortError"));     // a full disk aborts
    });
  }

  const reqAll = s => s.getAll();

  return {
    /* ---- Projects ---- */
    saveProject: p => tx("projects", "readwrite", s => s.put(p)),
    getProject: id => tx("projects", "readonly", s => s.get(id)),
    /** The project with everything kept beside it: history, unsaved mark, recorded voices. */
    deleteProject: id => tx("projects", "readwrite", s => s.delete(id)).then(() => tx("kv", "readwrite", s => {
      s.delete("hist:" + id); s.delete("dirty:" + id); s.delete(IDBKeyRange.bound(`voice:${id}:`, `voice:${id}:\uffff`));
    })),
    listProjects: () => tx("projects", "readonly", reqAll)
      .then(list => (list || []).sort((a, b) => b.updatedAt - a.updatedAt)),

    /* ---- Recents (videos & subtitle files) ---- */
    addRecent(entry) {                       // {key, kind:'video'|'subtitle'|'url', name, handle?, url?, at}
      entry.at = Date.now();
      // a later entry without the file handle must not wipe the one we can reopen
      return tx("recents", "readwrite", s => {
        const old = s.get(entry.key);
        old.onsuccess = () => s.put({ ...(old.result?.handle && { handle: old.result.handle }), ...entry });
      });
    },
    listRecents: () => tx("recents", "readonly", reqAll)
      .then(list => (list || []).sort((a, b) => b.at - a.at).slice(0, 20)),
    removeRecent: key => tx("recents", "readwrite", s => s.delete(key)),

    /* ---- Key/value (crash recovery marker etc.) ---- */
    kvSet: (k, v) => tx("kv", "readwrite", s => s.put({ k, v })),
    kvGet: k => tx("kv", "readonly", s => s.get(k)).then(r => r ? r.v : undefined),
    kvDel: k => tx("kv", "readwrite", s => s.delete(k)),

    /* ---- Settings (LocalStorage: sync, tiny) ---- */
    settingsLoad() {
      try { return JSON.parse(SSP.local.getItem("ssp-settings")) || {}; }
      catch (_) { return {}; }
    },
    settingsSave(obj) {
      try { SSP.local.setItem("ssp-settings", JSON.stringify(obj)); } catch (_) {}
    }
  };
})();
