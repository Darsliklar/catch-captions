/* Subtitle Studio Pro — service worker (PWA offline cache).
   Registered only over http(s); file:// already works offline by nature. */
const CACHE = "ssp-v17";
const ASSETS = [
  "./", "./index.html", "./manifest.webmanifest", "./assets/icon.svg",
  "./styles/main.css",
  "./js/utils/utils.js", "./js/utils/ffmpeg.js", "./js/i18n.js", "./js/parser/parsers.js",
  "./js/storage/db.js", "./js/storage/project.js",
  "./js/subtitle/model.js", "./js/subtitle/editor.js",
  "./js/settings.js", "./js/player/player.js",
  "./js/timeline/waveform.js", "./js/timeline/timeline.js",
  "./js/components/search.js", "./js/export/export.js",
  "./js/utils/hanzi.js", "./js/components/hanzi-tool.js", "./js/components/sync-tool.js",
  "./js/utils/cuetext.js", "./js/components/cutter.js", "./js/components/picks.js", "./js/components/notes.js",
  "./js/components/lesson.js", "./js/components/word-table.js",
  "./js/utils/worddoc.js", "./js/components/details.js", "./js/components/examples.js", "./js/components/concord.js",
  "./js/components/changes.js", "./js/components/vocab.js", "./js/components/shadow.js", "./js/components/remote.js", "./js/components/address.js", "./js/components/realia.js", "./js/components/speakers.js", "./js/components/slides.js", "./js/components/voice.js", "./js/components/favs.js", "./js/components/hsk.js", "./js/components/scenes.js", "./js/components/screen.js", "./js/utils/quizmake.js", "./js/components/classroom.js", "./js/utils/cards.js", "./js/components/thesis.js", "./js/components/people.js", "./js/storage/who.js", "./js/utils/hsklevel.js", "./js/ui.js", "./js/history.js", "./js/nav.js",
  "./remote.html", "./student.html", "./qollanma.html", "./qollanma-zh.html", "./styles/guide.css", "./styles/phone.css", "./js/phone-link.js", "./js/vendor/peerjs.min.js", "./js/vendor/qrcode.min.js", "./js/dict/hsk-uz.json",
  "./js/vendor/mediabunny.min.js", "./js/vendor/pinyin-pro.min.js", "./js/vendor/docx.min.js", "./js/vendor/pptxgen.min.js",
  "./js/components/auto-sync.js", "./js/components/url-fix.js",
  "./js/asr/asr.js",
  "./js/shortcuts.js", "./js/app.js"
];

self.addEventListener("install", e => {
  // "reload" skips the HTTP cache, so one release never mixes with files of another
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    // caches are shared by every site on this origin: only remove our own old versions
    Promise.all(keys.filter(k => k.startsWith("ssp-") && k !== CACHE).map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;   // never intercept video URLs / CDNs
  e.respondWith(
    caches.open(CACHE).then(c => c.match(e.request)).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.open(CACHE).then(c => c.match("./index.html"))))
  );
});
