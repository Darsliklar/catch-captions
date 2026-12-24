/* Subtitle Studio Pro — phone-link.js
   Connection of a phone page to the computer, with patient reconnecting. */
"use strict";
window.phoneLink = function ({ id, metadata, onState, onData }) {
  const OPTIONS = { config: { iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    // PeerJS' public relays; the TCP addresses help on networks that block UDP
    { urls: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478", "turn:eu-0.turn.peerjs.com:3478?transport=tcp", "turn:us-0.turn.peerjs.com:3478?transport=tcp"], username: "peerjs", credential: "peerjsp" }
  ] } };
  let peer, conn, timer, tries = 0, ended = false;
  function again(k) { clearTimeout(timer); if (ended) return; onState(k); if (++tries > 120) { onState("bad"); return; } timer = setTimeout(link, 2500); }
  function link() {
    if (ended) return;
    if (!peer || peer.destroyed) {
      peer = new Peer(OPTIONS);
      peer.on("open", dial);
      peer.on("error", e => again(tries > 12 && e.type === "peer-unavailable" ? "bad" : "off"));
      peer.on("disconnected", () => { if (!conn?.open) again("off"); });
    } else if (peer.disconnected) { peer.destroy(); link(); } else dial();
  }
  function dial() {
    const old = conn; conn = null; old?.close();
    const c = conn = peer.connect(id, { reliable: true, metadata: metadata() });
    // no direct path between the two networks: say so instead of waiting forever
    clearTimeout(timer); timer = setTimeout(() => { if (!c.open) { c.close(); again("net"); } }, 12000);
    c.on("open", () => { tries = 0; clearTimeout(timer); onState("on"); });
    c.on("data", raw => { let m; try { m = JSON.parse(raw); } catch (_) { return; } if (m?.t === "bad") { ended = true; onState("bad"); return; } onData(m); });
    c.on("close", () => { if (c === conn) again("off"); });
  }
  const awake = () => navigator.wakeLock?.request("screen").catch(() => {});
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { awake(); if (!conn?.open && !ended) { clearTimeout(timer); link(); } } });
  document.addEventListener("click", awake, { once: true });
  link();
  return { send(m) { if (conn?.open) { conn.send(typeof m === "string" ? m : JSON.stringify(m)); return true; } return false; } };
};
