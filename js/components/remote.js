/* Subtitle Studio Pro — components/remote.js
   Phone as a remote control: the phone scans a QR code and talks to this page
   directly over WebRTC. PeerJS' public server only introduces the two devices;
   it never sees the subtitles. */
"use strict";
SSP.remote = (() => {
  const $ = SSP.dom.$;
  const t = k => SSP.i18n.t(k);
  let peer = null, id = null;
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

  const COMMANDS = {
    play: () => SSP.player.playPause(), prev: () => SSP.lesson.step(-1), again: () => SSP.lesson.go(SSP.lesson.current()), next: () => SSP.lesson.step(1),
    zh: () => flip("zh"), py: () => flip("py"), tr: () => flip("tr"),
    show: () => SSP.lesson.solve(false), back: () => SSP.player.jump(-5), fwd: () => SSP.player.jump(5)
  };

  function snapshot() {
    const s = SSP.lesson.current();
    return {
      zh: s ? SSP.cueText.part(s.text, "zh") : "", tr: s ? SSP.cueText.part(s.text, "tr") : "",
      py: s ? SSP.cueText.pinyinLine(SSP.cueText.part(s.text, "zh")) : "",
      n: s ? SSP.model.index(s.id) + 1 : 0, total: SSP.model.count(), playing: SSP.player.hasVideo && !SSP.player.video.paused,
      view: shown(), mode: SSP.lesson.mode
    };
  }
  let last = "";
  const push = SSP.debounce(() => {
    if (!phones.size) return;
    const m = JSON.stringify(snapshot());
    if (m === last) return; last = m;
    for (const c of phones) if (c.open) c.send(m);
  }, 60);

  function status() {
    $("#rmState").textContent = phones.size ? t("rm_on").replace("{n}", phones.size) : peer?.open ? t("rm_wait") : t("rm_connecting");
    $("#rmState").classList.toggle("ok", !!phones.size);
    SSP.bus.emit("remote:change", phones.size);
  }

  async function connect() {
    if (peer && !peer.destroyed) return;
    const P = await SSP.loadLib("js/vendor/peerjs.min.js", "Peer");
    // unguessable, and stable while this tab lives so a phone can come back
    id = id || "ssp-" + [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, "0")).join("");
    peer = new P(id, OPTIONS);
    peer.on("open", () => { draw(); status(); });
    peer.on("disconnected", () => { status(); setTimeout(() => { if (peer && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 3000); });
    peer.on("error", e => { if (!phones.size) { $("#rmState").textContent = t("rm_fail"); console.warn("remote:", e.type); } });
    peer.on("connection", c => {
      c.on("open", () => { phones.add(c); if (!SSP.cueText.view.on) SSP.lesson.toggle(true); last = ""; push(); status(); });
      c.on("data", m => { if (Object.hasOwn(COMMANDS, m)) { COMMANDS[m](); push(); } });
      const gone = () => { phones.delete(c); status(); };
      c.on("close", gone); c.on("error", gone);
    });
  }

  function draw() {
    const url = new URL("remote.html", location.href); url.hash = id + "." + SSP.settings.get().lang;
    SSP.loadLib("js/vendor/qrcode.min.js", "qrcode").then(q => {
      const qr = q(0, "M"); qr.addData(url.href); qr.make();
      $("#rmQr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    });
    $("#rmLink").href = url.href; $("#rmLink").textContent = url.host + url.pathname;
  }

  async function open() {
    $("#rmModal").classList.remove("hidden"); status();
    if (!location.protocol.startsWith("http")) { $("#rmState").textContent = t("rm_http"); return; }
    try { await connect(); } catch (e) { $("#rmState").textContent = t("rm_fail"); }
  }
  const close = () => $("#rmModal").classList.add("hidden");
  function init() {
    $("#rmClose").addEventListener("click", close);
    $("#rmModal").addEventListener("click", e => { if (e.target.id === "rmModal") close(); });
    ["model:select", "model:change", "lesson:change", "cuetext:change", "player:playstate"].forEach(ev => SSP.bus.on(ev, push));
  }
  return { init, open, snapshot, get phones() { return phones.size; } };
})();
