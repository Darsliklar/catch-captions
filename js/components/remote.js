/* Subtitle Studio Pro — components/remote.js
   Phones talk to this page directly over WebRTC; PeerJS' public server only
   introduces the devices and never sees the subtitles. The teacher's code holds
   a key and may control the film; the students' code has no key and may not. */
"use strict";
SSP.remote = (() => {
  const $ = SSP.dom.$;
  const t = k => SSP.i18n.t(k);
  const KEEP = "ssp-remote";                          // this tab only: a reload keeps the phones' codes valid
  let peer = null, id = null, key = null, starting = null, taken = 0;
  const phones = new Set();

  const OPTIONS = { config: { iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    // PeerJS' public relays; the TCP addresses help on networks that block UDP
    { urls: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478", "turn:eu-0.turn.peerjs.com:3478?transport=tcp", "turn:us-0.turn.peerjs.com:3478?transport=tcp"], username: "peerjs", credential: "peerjsp" }
  ] } };

  /* What the big screen shows. Outside lesson mode that is the usual subtitle: characters and translation. */
  const shown = () => { const v = SSP.cueText.view; return v.on ? { zh: v.zh, py: v.py, tr: v.tr } : { zh: true, py: false, tr: true }; };
  /** Show or hide one part; this needs lesson mode, so it is switched on when it is off. */
  function flip(k) {
    const now = shown(); now[k] = !now[k];
    Object.assign(SSP.cueText.view, now);
    if (SSP.cueText.view.on) SSP.lesson.set(k, now[k]); else SSP.lesson.toggle(true);
  }

  /* ---------------- Commands ---------------- */
  /** In a folder being played the arrows go through the folder. */
  const step = d => { if (SSP.favs.state?.tag === "folder") SSP.favs.skip(d); else { SSP.favs.stop(); SSP.lesson.step(d); } };
  const RATES = [0.5, 0.75, 1, 1.25];
  const cueOf = x => SSP.model.get(x);
  const COMMANDS = {
    play: () => SSP.player.playPause(), prev: () => step(-1), next: () => step(1), again: () => { SSP.favs.stop(); SSP.lesson.go(SSP.lesson.current()); },
    zh: () => flip("zh"), py: () => flip("py"), tr: () => flip("tr"),
    show: () => SSP.lesson.solve(false), back: () => SSP.player.jump(-5), fwd: () => SSP.player.jump(5),
    go: m => { const s = cueOf(m.id); if (s) { SSP.favs.stop(); SSP.lesson.go(s); } },
    x3: () => { const s = SSP.lesson.current(); if (s && SSP.player.duration) SSP.favs.play(Array(3).fill({ start: Math.max(0, s.start - 0.05), end: s.end + 0.1 }), true, "x3"); },
    rate: m => { if (RATES.includes(m.v)) { $("#speedSel").value = String(m.v); $("#speedSel").dispatchEvent(new Event("change")); } },
    scene: m => { const x = SSP.scenes.marks[m.n]; if (x) { SSP.favs.stop(); SSP.lesson.go(cueOf(x.id)); } },
    folder: m => SSP.favs.playFolder(String(m.id)), stopfav: () => { SSP.favs.stop(); SSP.player.video.pause(); },
    star: m => { const s = cueOf(m.id) || SSP.lesson.current(); if (s) SSP.favs.toggle(s.id); },
    word: m => { const w = String(m.w || "").slice(0, 12); if (/^[\u3400-\u9fff]+$/.test(w)) SSP.screen.show(w).then(push); }, unword: () => SSP.screen.hide(),
    ptr: m => SSP.screen.dot(m.x, m.y), theater: () => SSP.screen.theater(),
    join: () => { SSP.screen.theater(true); SSP.classroom.showJoin(); },
    quiz: m => { if (["fav", "scene", "all"].includes(m.src) && ["tr", "zh", "gap", "listen", "mix"].includes(m.kind) && [5, 10, 15, 20].includes(m.n)) SSP.classroom.start(m); },
    qnext: () => SSP.classroom.next(), qstop: () => SSP.classroom.stop(), qhear: () => SSP.classroom.hear()
  };
  function run(raw) {
    let m; try { m = raw[0] === "{" ? JSON.parse(raw) : { c: raw }; } catch (_) { return; }
    if (!Object.hasOwn(COMMANDS, m.c)) return;
    COMMANDS[m.c](m); if (m.c !== "ptr") push();
  }

  /* ---------------- What the teacher's phone sees ---------------- */
  const pair = s => s ? { id: s.id, zh: SSP.cueText.part(s.text, "zh"), tr: SSP.cueText.part(s.text, "tr") } : null;
  function snapshot() {
    const s = SSP.lesson.current(), all = SSP.model.all(), i = s ? SSP.model.index(s.id) : -1, p = pair(s);
    const sc = SSP.scenes.size && s ? SSP.scenes.of(s.start) : -1, f = SSP.favs.state;
    return {
      t: "now", ...(p || { id: null, zh: "", tr: "" }), py: p ? SSP.cueText.pinyinLine(p.zh) : "",
      words: p ? SSP.cueText.segment(p.zh).map(w => [w.t, w.han ? 1 : 0]) : [], prev: pair(all[i - 1]), next: i < 0 ? null : pair(all[i + 1]),
      n: i + 1, total: all.length, playing: SSP.player.hasVideo && !SSP.player.video.paused, rate: SSP.player.video.playbackRate,
      view: shown(), mode: SSP.cueText.view.on ? SSP.lesson.mode : "plain", theater: SSP.screen.on, word: SSP.screen.word, fav: !!s && SSP.favs.has(s.id),
      scene: sc >= 0 ? [sc, SSP.scenes.label(sc), SSP.scenes.size] : null, run: f?.tag ? [f.tag, f.i + 1, f.n] : null, hard: s ? SSP.classroom.marksOf(s.id) : 0, cl: SSP.classroom.brief
    };
  }
  let last = "", listMark = "";
  const send = (c, m) => { if (c.open) c.send(m); };
  const push = SSP.debounce(() => {
    if (!phones.size) return;
    const m = JSON.stringify(snapshot());
    if (m === last) return; last = m;
    for (const c of phones) send(c, m);
  }, 60);
  /** The whole list, in portions, with the scenes and the folders. */
  function sendList(c) {
    const all = SSP.model.all(), size = 300, of = Math.max(1, Math.ceil(all.length / size));
    for (let k = 0; k < of; k++) send(c, JSON.stringify({ t: "list", k, of, rows: all.slice(k * size, (k + 1) * size).map(s => [s.id, Math.floor(s.start), SSP.cueText.part(s.text, "zh"), SSP.cueText.part(s.text, "tr")]) }));
  }
  function sendParts(c) {
    const d = SSP.favs.data();
    send(c, JSON.stringify({ t: "parts", scenes: SSP.scenes.list().map(x => [x.name || SSP.scenes.label(x.n), x.lines.length, Math.floor(x.start)]), view: d.view, folders: SSP.favs.folders().map((f, i) => [f.id, f.name, d.folders[i].color, SSP.favs.subs(f.id).length]), stars: d.items.map(x => x[0]) }));
  }
  const pushList = SSP.debounce(() => { for (const c of phones) sendList(c); pushParts(); }, 1200);
  const pushParts = SSP.debounce(() => { for (const c of phones) sendParts(c); }, 150);

  function status() {
    $("#rmState").textContent = phones.size ? t("rm_on").replace("{n}", phones.size) : peer?.open ? t("rm_wait") : t("rm_connecting");
    $("#rmState").classList.toggle("ok", !!phones.size);
    SSP.bus.emit("remote:change", phones.size);
  }

  /* ---------------- Connecting ---------------- */
  const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
  function codes(fresh) {
    if (!fresh && !id) try { [id, key] = (sessionStorage.getItem(KEEP) || "").split("."); } catch (_) {}
    if (fresh || !/^ssp-[0-9a-f]{20}$/.test(id || "") || !/^[0-9a-f]{16}$/.test(key || "")) { id = "ssp-" + hex(10); key = hex(8); }
    try { sessionStorage.setItem(KEEP, id + "." + key); } catch (_) {}
  }
  /** A copied tab brings the code along; only one tab may answer to it. */
  function own() {
    if (!navigator.locks) return Promise.resolve();
    const hold = () => new Promise(res => navigator.locks.request("ssp-remote:" + id, { ifAvailable: true }, l => { res(!!l); return l ? new Promise(() => {}) : undefined; }).catch(() => res(false)));
    if (own.id === id) return Promise.resolve();
    return hold().then(async ok => { if (!ok) { await new Promise(r => setTimeout(r, 600)); ok = await hold(); } if (!ok) { codes(true); await hold(); } own.id = id; });
  }
  /** Resolves when this page can be called by phones. */
  function start() {
    if (!location.protocol.startsWith("http")) return Promise.reject(new Error("http"));
    if (peer?.open) return Promise.resolve();
    return starting ||= connect().finally(() => { starting = null; });
  }
  async function connect() {
    const P = await SSP.loadLib("js/vendor/peerjs.min.js", "Peer");
    codes(false); await own();
    for (;;) {
      if (!peer || peer.destroyed) peer = create(P);
      try { await opened(peer); taken = 0; status(); return; }
      catch (e) {
        if (e.type !== "unavailable-id") throw e;
        // after a reload the server may still hold the old connection; a copied tab keeps it for good
        peer.destroy(); if (++taken > 5) { taken = 0; codes(true); await own(); } else await new Promise(r => setTimeout(r, 2000));
      }
    }
  }
  const opened = p => new Promise((res, rej) => { if (p.open) { res(); return; } p.once("open", res); p.once("error", rej); });
  function create(P) {
    const p = new P(id, OPTIONS);
    p.on("open", () => { draw(); status(); });
    p.on("disconnected", () => { status(); setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 3000); });
    p.on("error", e => { if (!phones.size && e.type !== "unavailable-id") { $("#rmState").textContent = t("rm_fail"); console.warn("remote:", e.type); } });
    p.on("connection", c => {
      if (c.metadata?.role === "student") { c.on("open", () => SSP.classroom.join(c)); return; }
      if (c.metadata?.key !== key) { c.on("open", () => { c.send(JSON.stringify({ t: "bad" })); setTimeout(() => c.close(), 500); }); return; }
      c.on("open", async () => { phones.add(c); await SSP.cueText.loadPinyin().catch(() => {}); last = ""; push(); sendList(c); sendParts(c); status(); });
      c.on("data", m => { if (typeof m === "string" && m.length < 400) run(m); });
      const gone = () => { phones.delete(c); status(); };
      c.on("close", gone); c.on("error", gone);
    });
    return p;
  }

  /* ---------------- Codes ---------------- */
  const link = (page, hash) => { const u = new URL(page, location.href); u.search = ""; u.hash = hash; return u.href; };
  const url = () => link("remote.html", `${id}.${key}.${SSP.settings.get().lang}`);
  const studentUrl = () => link("student.html", `${id}.${SSP.settings.get().lang}`);
  async function qr(box, href) {
    const q = (await SSP.loadLib("js/vendor/qrcode.min.js", "qrcode"))(0, "M");
    q.addData(href); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }
  function draw() { qr($("#rmQr"), url()); $("#rmLink").href = url(); $("#rmLink").textContent = location.host + new URL(url()).pathname; }

  async function open() {
    $("#rmModal").classList.remove("hidden"); status();
    if (!location.protocol.startsWith("http")) { $("#rmState").textContent = t("rm_http"); return; }
    try { await start(); draw(); status(); } catch (e) { $("#rmState").textContent = t("rm_fail"); }
  }
  const close = () => $("#rmModal").classList.add("hidden");
  function init() {
    $("#rmClose").addEventListener("click", close);
    $("#rmModal").addEventListener("click", e => { if (e.target.id === "rmModal") close(); });
    ["model:select", "model:change", "lesson:change", "cuetext:change", "player:playstate", "screen:change", "classroom:change", "line:now", "favs:run", "favs:change", "scenes:change"].forEach(ev => SSP.bus.on(ev, push));
    $("#speedSel").addEventListener("change", push);
    ["model:change", "project:open"].forEach(ev => SSP.bus.on(ev, pushList)); ["favs:change", "scenes:change", "i18n:change"].forEach(ev => SSP.bus.on(ev, pushParts));
    let line = null;                                        // tells the phones when the film reaches the next line
    SSP.bus.on("player:time", () => { if (!phones.size && !SSP.classroom.brief.people) return; const now = SSP.lesson.current()?.id; if (now !== line) { line = now; SSP.bus.emit("line:now", now); } });
    let had = null; try { had = sessionStorage.getItem(KEEP); } catch (_) {}
    if (had && location.protocol.startsWith("http")) setTimeout(() => start().catch(() => {}), 800);     // phones come back after a reload
  }
  return { init, open, start, snapshot, shown, qr, url, studentUrl, get phones() { return phones.size; } };
})();
