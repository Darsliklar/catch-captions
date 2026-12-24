# Subtitle Studio Pro

Professional **offline** subtitle editor that runs entirely in your browser.
No server, no install, no account. Your video and subtitles never leave your device.

## Run it

**Option A — just open it**
Download/unzip, then double-click `index.html`. Done.

**Option B — host it (enables PWA install + waveform worker)**
Serve the folder with any static host (GitHub Pages works as-is), open the URL,
then "Install app" from the browser menu for a desktop-app experience with
offline caching via the service worker.

## Video cutter

The scissors button under the video opens the cutter: mark the start and end
(current frame, keys `I` / `O`, or the selected subtitle line), then download the
range as MP4. Options: burn the subtitles into the picture, and save an SRT whose
times start at 00:00. Cutting is frame-accurate and runs on the device through
WebCodecs with [Mediabunny](https://mediabunny.dev) (MPL-2.0, `js/vendor/`);
files the browser cannot decode fall back to FFmpeg.wasm.
Several ranges can be collected in a named list (saved with the project) and cut
in one go. Burned-in text looks exactly like the live overlay.

## Two languages, notes, Word, lessons

- **Two-language style**: in cues that hold Chinese and a translation, the
  translation line has its own size and colour (Settings → Subtitle style). The
  same style is used for burned-in clips and ASS export.
- **Correction notes** (`N`): one note per cue, saved with the project; the list
  can be copied or saved as text.
- **Word table**: tick rows in the list (Shift-click for a range) and save them as
  .docx with number, time, Chinese, pinyin, translation, note and an empty column.
- **Lesson mode**: show or hide characters `H`, pinyin `P`, translation `T`;
  repeat `R`, previous `,`, next `.`; play each line N times; stop after each line.
  Pinyin is generated automatically, so check characters with several readings.

## Research and classroom tools (Tools menu)

- **Find a phrase**: all cues with a word next to their translations, plus a guess
  at how it was translated (words over-represented in those cues; check by clicking).
- **Example bank** (`E`): frame, time, both languages, variants, strategy, analysis;
  exports to Word with a table counting the strategies. Stored in the project.
- **Translation variants**: literal, adapted and the reason, per cue.
- **Before and after**: changes since the file was opened, or against an older file.
- **Dictionary**: click a Chinese word on the picture. Uzbek meanings and HSK levels
  from `js/dict/hsk-uz.json` (the author's own word list), other words in English from
  [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) (CC BY-SA 4.0,
  `js/dict/cedict-en.txt`, shortened).
- **Exercises** in lesson mode: fill the blank, play a role (name the speakers first),
  repeat and record. Recordings stay in memory.
- **Phone remote** (`remote.html`): WebRTC between the phone and the page; the public
  PeerJS server is used only to introduce them, so both need internet.

- **History**: undo / redo buttons and a list of actions (Tools → History); it is
  saved with the project, so undo works after the browser was closed. Changes are
  stored within seconds.
- **Back / Forward** of the browser close and reopen windows and return from a found
  line to the results; on the main screen the first Back only warns.
- **Continue**: the app reopens at the last line and offers the last video.

The interface grows with the window, has a size setting, and turns into a tabbed
layout on phones.

Bundled libraries (`js/vendor/`): Mediabunny (MPL-2.0), pinyin-pro (MIT), docx (MIT),
PeerJS (MIT), qrcode-generator (MIT).

## Register, defence slides, speakers, Uzbek voice

- **Register of realia**: enter a unit once (or open a CSV: unit; pinyin; meaning; group A-F; function). Every line
  with it is found in either script, counted per group and exported to Word.
- **Sen / siz**: lists stretches of dialogue where both forms occur. It only points; the translator decides.
- **PowerPoint** (example bank): one slide per example, optionally with the video clip, plus a chart of strategies.
- **Character speech**: lines, time, pace, sen/siz and typical words per speaker. Keys `1`-`9` name the speaker.
- **Favourites**: a star next to every line (`B`); the starred lines play one after another by time code, nothing is cut.
  They can also be sent to the cutting list. Folders with their own colour keep them apart; a line may be in several.
- **Scenes**: guessed from the long pauses, then named, joined or divided by hand. `PgUp` / `PgDn` move between them;
  a scene can be played alone, cut, ticked or listed in Word.
- **Dissertation mode**: an analysis card for every use of a culture-bound unit (source, function, strategy, three
  criteria; the grade follows from them), a second subtitle file matched by time, statistics, a map of scenes and all
  tables in Word. The researcher judges; the app counts.
- **Phone remote**: the previous and next line, the whole list with search, scenes, folders, word meanings on the big
  screen, speed, a light dot and the projector view, all from the teacher's phone. The code holds a key.
- **Class**: students join with a separate code that cannot control the film. Live four-option quiz made from the lines
  (results to Word) and an "I did not understand" mark. Names and answers stay in the open tab only.
- **HSK level**: estimates how hard each line is from the word list in `js/dict/hsk-uz.json`, picks the lines that fit
  a group (with none, one or two new words), adds them to a folder and exports the new words to Word.
- **Uzbek voice**: one recording per line from an audio file, the microphone, or ElevenLabs with your own API key
  (kept in your browser, sent to api.elevenlabs.io only). One long file is cut at its longest pauses. The cutter can
  mix the voice into a clip. Recordings are stored in this browser and are not part of the project backup.

## Features

- **Video**: MP4, WebM, MOV, MKV, AVI, OGV and anything your browser decodes.
  If a codec isn't supported, the app offers a *local* FFmpeg.wasm conversion
  (the converter itself downloads once; your video is never uploaded).
- **Video sources**: local files, drag & drop, direct video URLs, recent files
  (with one-click reopen in Chromium browsers via the File System Access API).
  YouTube pages can't be embedded by policy — the app explains this and lets you
  edit subtitles side-by-side with a YouTube tab.
- **Auto subtitles (AI)**: Whisper speech recognition running **inside the
  browser** (transformers.js, WebGPU with WASM fallback). Pick Tiny/Base/Small,
  choose a language or auto-detect, watch live progress, cancel any time and
  keep what's done. The model downloads once and is cached; **audio never
  leaves your device**. The result lands as regular cues — edit, QC, export.
  (Want WhisperX's word-level alignment/diarization? Run WhisperX on your
  machine and import its SRT/VTT here — the workflows compose.)
- **Simplified ↔ Traditional Chinese**: detects lines that mix 简体/繁體
  (common in ASR output) and converts the whole file to one consistently —
  fully offline using OpenCC's character data, one click, one undo step.
- **Subtitles**: open/save/import/export **SRT · VTT · ASS · SSA · SBV · TXT · JSON · CSV**.
- **Timeline**: zoomable canvas with waveform, draggable/resizable cue blocks,
  split, merge, duplicate, copy/paste, click-to-seek, playhead follow.
- **Fast capture workflow**: `[` marks start, `]` marks end and drops you into
  the text box, `Enter` saves and resumes playback.
- **Player**: frame stepping, ±5/10/30s jumps, 0.25×–2× speed, loop selected
  cue, fullscreen, volume/mute, PNG frame screenshots.
- **Live preview**: styled subtitle overlay (font, size, color, outline,
  shadow, background, opacity, position) rendered exactly over the video.
- **Search**: find/replace (regex optional), duplicate finder, empty finder,
  too-long finder.
- **Quality check**: CPS/reading speed, duration bounds, line length, overlap
  and gap detection — every finding is clickable.
- **Projects**: multiple projects, autosave, crash recovery, backup/restore as
  a single JSON file. Everything stored locally in IndexedDB.
- **Unlimited undo/redo**, virtualized rendering — smooth with 100,000 cues.
- **4 languages** (English, 中文, Русский, Oʻzbekcha), dark/light themes,
  high-contrast mode, keyboard-first design, screen-reader labels.

## Keyboard shortcuts

Open **Settings → Keyboard shortcuts** in the app, or see
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full map.

## Notes on the offline promise

- Everything in this repo works with zero network from `file://`.
- Two optional features touch the network *once*, by explicit user action:
  the FFmpeg.wasm converter download, and loading a remote video URL you paste.
- The service worker (offline cache / PWA) activates only when hosted over
  http(s) — browsers do not allow service workers on `file://`, where the app
  is already offline by nature.

## Project structure

```
index.html            app shell
styles/main.css       design tokens, dark/light themes, all styles
assets/icon.svg       app icon
sw.js                 service worker (PWA cache when hosted)
manifest.webmanifest  PWA manifest
js/
  utils/utils.js      event bus, time & DOM helpers, downloads
  i18n.js             EN / ZH / RU / UZ
  parser/parsers.js   SRT VTT ASS SSA SBV TXT JSON CSV (parse + serialize)
  storage/db.js       IndexedDB layer
  storage/project.js  projects, autosave, crash recovery
  subtitle/model.js   sorted store, unlimited undo/redo, quality checks
  subtitle/editor.js  editor form, capture workflow, virtualized list
  player/player.js    video, transport, overlay, screenshots, FFmpeg fallback
  timeline/waveform.js  Web Audio peak generation
  timeline/timeline.js  canvas timeline (zoom/drag/resize/seek)
  components/search.js  find/replace/filters + QC report
  export/export.js    subtitle export, backup/restore
  settings.js         theme, language, style, autosave interval
  shortcuts.js        global key map
  workers/peaks-worker.js  off-thread waveform peaks (http(s) only)
docs/ARCHITECTURE.md  full architecture, data model, wireframes, roadmap
```

## Several people, one project per window

- **People** (`js/storage/who.js`, Projects window): each person on a shared computer has a
  database and settings of their own. The first one keeps the original names, so older work
  stays. This separates work, it is not a password.
- A project is edited in **one window at a time** (Web Locks). The other window can take it
  over or open a copy; the window that lost it stops saving. A duplicated tab gets its own
  phone and student codes.
- **Backups**: `.ssp` (gzip) or JSON, both opened by "Restore backup". Films and recorded
  voices are not inside. Films are never copied into browser storage.
- **Sample**: `?namuna` opens a short drawn film made for this app (`namuna/`).
  `?til=uz|zh|ru|en` sets the first language.
- **Guide**: `qollanma.html` (Uzbek), `qollanma-zh.html` (Chinese), and the same as PDF.
