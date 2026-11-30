<p align="center">
  <img src="docs/logo.svg" alt="Naap Bol logo" width="120" height="120">
</p>

<h1 align="center">Naap Bol · नाप बोल</h1>

<p align="center">
  <a href="https://github.com/TusharTechs/naap-bol/actions/workflows/ci.yml"><img src="https://github.com/TusharTechs/naap-bol/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/docker%20compose%20up-no%20keys%20needed-2b3a67" alt="No keys needed">
  <img src="https://img.shields.io/badge/voice-Wispr%20Flow%20ready-2b3a67" alt="Wispr Flow ready">
  <img src="https://img.shields.io/badge/license-MIT-7a2e1d" alt="License MIT">
  <a href="https://tushartechs.github.io/naap-bol/"><img src="https://img.shields.io/badge/live%20demo-open%20the%20app-e8a317" alt="Live demo"></a>
</p>

<p align="center"><b>A hands-free voice order book for India's tailors.</b><br>
<i>हाथ में टेप, ज़ुबान पे नाप।</i> The tape stays in your hands and the measurements come from your voice.<br>
<sub>Built by Team Chai Overflow for India Runs on Voice (Scaler × Wispr Flow)</sub></p>

<p align="center">
  <a href="https://tushartechs.github.io/naap-bol/"><b>🎙️ Try it live: tushartechs.github.io/naap-bol</b></a><br>
  <sub>Open in Chrome, tap शुरू करें · Get started, allow the mic and say “naya customer Meena blouse, seena chhattis”.</sub>
</p>

<p align="center">
  <a href="https://youtu.be/TLYYHy8JvpU"><img src="docs/demo-thumbnail.jpg" alt="Watch the Naap Bol demo on YouTube (2:27)" width="760"></a><br>
  <a href="https://youtu.be/TLYYHy8JvpU"><b>▶ Watch the 2.5-minute demo on YouTube</b></a>: a real order dictated with Wispr Flow, one mistake caught and fixed by voice.
</p>

![Naap Bol measuring a blouse: the Naap Map draws each line as it is spoken](docs/screenshots/measure.jpg)

<sub>Screenshots use made-up sample customers entered through the app's own Dictate box.</sub>

---

## The problem

India has millions of neighbourhood tailors, most of them in one-room shops. While measuring a customer
the tailor has both hands on the tape, so she stops after every number to write it in a notebook or calls
it out to a helper. The numbers come in Hindi idiom: "sava chalees" is 40¼, "paune baais" is 21¾,
"saadhe battis" is 32½. Numbers that sound alike, like *chhabbis* and *chhattis* (26 and 36), get mixed up.
Slips get lost, and a wrong number means cloth cut wrong and stitched twice.

Generic voice typing does not fix this. It writes "साढ़े बत्तीस" as words, can't tell a waist from a
wrist, and never asks when it's unsure.

## What Naap Bol does

The tailor keeps measuring and speaks:

> **"Seena chhattis, kamar battis aur aadha, baju paune gyarah…"**

| | |
|---|---|
| **Speaks Hindi tailoring idiom** | sava, paune, saadhe, dedh, dhaai, "aur aadha", in Devanagari or Roman script, plus English and digits |
| **Talks back** | Every value is echoed in a natural Hindi voice ("कमर, साढ़े बत्तीस"), then it prompts the next field ("अब बाजू लंबाई") |
| **Asks instead of guessing** | Look-alike numbers ("छब्बीस या छत्तीस?"), impossible values (armhole "tees" → did you mean 13?), and changes of more than 3″ since the last visit |
| **Naap Map** | A line-art figure where each measurement line draws itself as it's spoken. Tap any line for a how-to-measure guide, which also works as a trainee aid |
| **Order book** | Order numbers, delivery days ("delivery shukravar"), a due list sorted by overdue, today and upcoming, and a customer list with search and waist trend |
| **Returning customers** | "Meena kholo" opens her card, "purana naap" loads the last visit, and she only says what changed. Names match across scripts (मीना = Meena) |
| **Slip on WhatsApp** | "Bhej do" makes a branded slip image and shares it |
| **Naap Card** | A QR on every slip carries the measurements. Another Naap Bol tailor scans it to copy them, so the customer owns her data and can take it anywhere |
| **Fully hands-free** | Start to slip without a single tap. The screen tracks hands-free versus tapped values and the time per order |

<table>
<tr>
<td width="58%"><img src="docs/screenshots/home.jpg" alt="Order book with deliveries and customers"></td>
<td width="42%"><img src="docs/screenshots/safety-check.jpg" alt="Safety check: armhole heard as 30, did you mean 13?"></td>
</tr>
<tr>
<td><b>Order book.</b> Today's deliveries, overdue orders, customers and weekly numbers.</td>
<td><b>Asks instead of guessing.</b> "Tees" (30) can't be an armhole, so it offers its look-alike, 13.</td>
</tr>
</table>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/slip.jpg" alt="Measurement slip with Naap Card QR"></td>
<td width="50%"><img src="docs/screenshots/phone.jpg" alt="Phone layout mid-measurement"></td>
</tr>
<tr>
<td><b>Slip and Naap Card.</b> Every value was read back and confirmed. The QR moves the measurements to any tailor.</td>
<td><b>Built for the phone on the counter.</b> One big mic, a guided next field, Hindi first.</td>
</tr>
</table>

Theme: **Livelihoods and small business**.

---

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000** in Chrome, on desktop or Android. In-browser speech recognition needs Chrome.

**Or try it without installing anything:** [tushartechs.github.io/naap-bol](https://tushartechs.github.io/naap-bol/). It's the same app as a static site (deployed by `.github/workflows/pages.yml`). It has no server, so the optional Sarvam voice is off there; everything else works, including Wispr Flow mode (open it with `?engine=wispr`).

- **No keys needed.** The main screen and the full voice flow work with the browser's speech recognition and voice.
- **No microphone?** Press **▶ Watch demo** on the home screen. It runs a captioned sequence of typed transcripts
  through the same pipeline, including a look-alike question, in a sandbox that leaves your data untouched.
- **First time?** **? How it works** is a four-step voice tutorial.
- **Optional:** Sarvam AI speech. Copy `.env.example` to `.env`, set `SARVAM_API_KEY`, and restart. Read-backs then
  use Sarvam's natural Hindi voice (bulbul), and Sarvam speech-to-text (saarika) becomes available in ⚙︎ Settings.
  Without a key the app says "key not set" and carries on with the browser.

Without Docker, run `npm start` (Node 20+, **zero npm dependencies**). Run the tests with `npm test`.

## What you can say

| Say (Hindi / Hinglish / English) | What happens |
|---|---|
| `naya customer Meena blouse` · `नया कस्टमर सुनीता सूट` | New order with the garment template and an order number |
| `seena chhattis` · `कमर साढ़े बत्तीस` · `chest thirty-six` | Fills the field, beeps, echoes in Hindi and prompts the next field |
| `baju paune baais` · `armhole sava satrah` · `kamar 32 aur aadha` | Fraction idiom: paune −¼, sava +¼, saadhe / aur aadha +½, dedh 1½, dhaai 2½ |
| `galat` · `phir se` | Undo the last value |
| `kamar galat` · `kamar nahi, saadhe taintees` | Clear or replace one field |
| `Meena kholo` · `मीना का नाप` · `open Seema` | Open a customer by name |
| `purana naap` | Load the last visit, then say only what changed |
| `delivery shukravar` · `डिलीवरी परसों` | Set the delivery day |
| `sunao` · `save` | Read back every value, then confirm with `haan` |
| `bhej do` | Share the slip with its Naap Card |
| `haan` / `nahi` | Answer the app's question |

Garments: **blouse** (chest, waist, shoulder, length, sleeve length, sleeve round, armhole, front neck, back neck)
and **salwar-kameez** (adds hip, salwar length, mohri, thigh). Units are inches, and "cm" is converted.

Keyboard: **Space** toggles the mic and **/** opens the Dictate box.

## How it works

```mermaid
flowchart LR
  A["🎙️ Browser speech hi-IN<br/>(5 alternatives + confidence)"] --> P
  B["Sarvam saarika STT<br/>(optional, via server)"] --> P
  C["⌨️ Dictate box / Wispr Flow<br/>keypad with ¼ ½ ¾"] --> P
  P["Parser<br/>shared/parser.js<br/>deterministic rules"] --> V["Safety checks<br/>shared/validate.js"]
  V -->|ok| T["Tile + Naap Map line<br/>beep + Hindi echo"]
  V -->|unsure| Q["Ask: 26 या 36?<br/>did you mean 13?"]
  Q -->|haan / tap / say number| T
  T --> S["Order book<br/>localStorage, on the phone"]
  S --> W["Slip + Naap Card QR<br/>WhatsApp share"]
  W -.->|scan| S
```

- **The parser is deterministic: no AI guesses numbers.** `shared/numbers.js` knows Hindi number words 1–60
  in Devanagari and Roman spellings, English numbers, digits (including Devanagari digits and ½ ¼ ¾) and the
  tailor fraction idiom. `shared/parser.js` maps field names, commands, days and customer names.
- **Built for what recognisers actually type.** Engines misspell words, so both scripts go through a phonetic
  key (कंथा → कंधा, chhatis → chhattees). A field name may be one phonetic edit off, and only when a number
  follows it, so "Meena" never becomes "seena". **Numbers are never fuzzy-matched.** Retroflex and dental
  sounds are kept apart, so 60 (साठ) can never become 7 (सात).
- **Safety checks** (`shared/validate.js`). One wrong number means wrongly cut cloth, so the app asks when:
  - the recogniser's own alternatives disagree on a look-alike pair (26/36, 29/39, 32/42, 14/40…), or its
    confidence is low;
  - a value is impossible for that field and garment, in which case it offers the look-alike that fits;
  - a value has changed more than 3″ since the customer's last visit.
- **Read-back:** every value is spoken back, and review reads the whole card before saving.
- **Naap Card** (`shared/card.js`): a compact, validated payload in a QR and a `#card=` link. Scanning uses the
  browser's BarcodeDetector. Nothing goes through a server.
- **Offline-first PWA:** installable, with a service worker for the app shell and vendored fonts. It works on
  a shop's patchy connection.

## Built for production

- **Zero runtime dependencies.** The Node server uses built-ins only. The client is plain ES modules with no
  build step. The QR encoder (MIT) and fonts (OFL) are vendored, so nothing loads from a CDN.
- **Tests:** a `node:test` suite covers every number spelling, every field alias × fraction form, phonetic
  collisions, real Web Speech output, corrections, commands, Naap Card encode/decode and cross-script names.
- **CI** (GitHub Actions) runs the tests, then boots `docker compose up` **with no keys** and checks the
  health endpoint, the main page and the "key not set" path.
- **Security:** strict Content-Security-Policy (`script-src 'self'`), `frame-ancestors 'none'`, mic and camera
  allowed for this origin only, no referrer. The container runs as a non-root user with a healthcheck. The API
  key stays on the server and is never sent to the browser.
- **Data stays on the phone.** No accounts, no server database, and no audio is stored. Backup, restore,
  CSV export and "delete all" are in Settings.
- **Accessible and calm:** Hindi-first labels with English beside them, large tap targets, dark mode, and
  reduced-motion support.

## Wispr Flow inside Naap Bol

Wispr Flow is one of Naap Bol's voice engines (⚙︎ Settings → Speech engine, or open `/?engine=wispr`).

- **Wispr Flow's own shortcut.** Hold the Wispr Flow key (or use its hands-free shortcut) and speak; the text lands
  in Naap Bol because the app keeps its capture field focused. We tried Wispr Flow's `wispr-flow://start-hands-free`
  deeplink for a one-tap mic, but opening it brings the Wispr Flow window to the front and the text lands there, so
  the app doesn't use it.
- **No Apply button.** A capture field stays focused. Each dictation is applied the moment Wispr Flow types it,
  then the field clears for the next one. Values are tagged "via Wispr Flow" and count as hands-free.
- **Whole orders in one breath.** Wispr Flow often formats a long dictation as a bulleted list. The parser
  reads it as-is, including the safety question in the middle ("armhole: 30" → "तेरह या तीस?" → "13").
- **Bench arm.** The accuracy bench has a Wispr Flow source, so its transcripts are scored like any other engine.

**What one real dictation showed.** We dictated the full demo order through Wispr Flow in one go (one take,
not a study). It typed a clean bulleted list, and Naap Bol filled all nine measurements. One number was
wrong: the audio says "बाजू पौने ग्यारह" (10¾), and Wispr Flow wrote "baaju 11.5" when it turned Hindi number
words into digits. That is why Naap Bol reads every value back in Hindi: the tailor hears "साढ़े ग्यारह" and
corrects it with one word. The same audio through Sarvam kept the Hindi words, and the parser got 10¾.
Both transcripts are in the test suite.

A later take on video found a second pattern: Wispr Flow wrote "battis aur aadha" as "kamar: 32, aadha". The
parser now reads a bare "aadha" or "paav" right after a number as part of it, so that is 32½, and the
transcript is a test too.

## Accuracy

The **accuracy bench** (`/bench.html`, also linked from Settings) plays 42 scripted phrases covering every
fraction word and every look-alike pair. Each phrase is recorded through browser speech or Sarvam, or pasted
from keyboard voice typing or Wispr Flow, and scored two ways:

1. **Digits only:** take the number the recogniser typed, as an app that trusts the transcript would.
2. **Naap Bol:** the parser plus the safety checks.

The headline safety metric is **silent errors**: wrong values that would be saved without asking.

**Synthetic pipeline check (not a user study).** `tools/synthetic-bench.mjs` speaks the 42 phrases with the
macOS Hindi voice and sends them through Sarvam:

| Audio | Digits only correct | Naap Bol correct | Silent errors |
|---|---|---|---|
| Clean synthetic voice | 11 / 42 | 31 / 42 | 0 / 42 |
| Synthetic voice + pink noise | 12 / 42 | 26 / 42 | 1 / 42 (recogniser heard "सात" for "साढ़े छह"; the echo exposes it) |

Digits-only scores low because Sarvam often keeps "साढ़े", "पौने" and "सवा" as words. Phrases that are not
"correct" are asked again, not saved.

**Real tailors:** walk-in testing follows [`docs/walk-in-test.md`](docs/walk-in-test.md). Results will be added
here only as they are measured.

## Project layout

```
server.js               Node http server: static files, security headers, /api/config,
                        optional /api/transcribe (Sarvam STT) and /api/speak (Sarvam TTS, cached)
shared/numbers.js       spoken-number grammar, phonetic keys, Hindi read-back
shared/fields.js        garments, field names in three scripts, plausible ranges, look-alike pairs, commands
shared/parser.js        utterance → actions (set, clear, undo, recall, open, review, send, delivery…)
shared/validate.js      range, look-alike and change-since-last-visit checks
shared/card.js          Naap Card encode/decode
shared/names.js         Devanagari ↔ Latin name matching
public/js/app.js        voice pipeline, sheets, demo, tutorial
public/js/figure.js     Naap Map figure and how-to-measure guides
public/js/dashboard.js  order book: stats, deliveries, customers
public/js/slip.js       slip image with Naap Card QR
public/js/speech-in.js  speech recognition, wake lock, level meter, Sarvam recording
public/js/voice-out.js  Hindi voice, beeps, haptics
public/js/store.js      on-device store with schema migration, backup, CSV
public/bench.html       accuracy bench
test/                   node:test suite
tools/                  synthetic benchmark script
docs/                   walk-in test protocol, results template, screenshots
```

## Dependencies and what happens if they fail

| Dependency | Used for | If it fails or gets costly |
|---|---|---|
| Chrome Web Speech | Default speech input, free | Switch to Sarvam, or use the keypad or Dictate box; data is safe on the phone |
| Sarvam speech-to-text (optional) | Higher-accuracy Indic speech | Falls back to browser speech |
| Sarvam text-to-speech (optional) | Natural Hindi read-back, cached per phrase | Falls back to the browser's Hindi voice, then on-screen echo and beep |
| WhatsApp / share sheet | Sending the slip | Download the slip image |
| BarcodeDetector | Scanning a Naap Card | Paste the card link instead |

## Privacy

Measurements are personal, so they stay on the device. There is no login and no cloud database, and audio is
not saved. A consent screen explains what is listened to. Use made-up names and volunteers for demos and tests.

## License

MIT. Fonts: Mukta and Baloo 2 (SIL OFL). QR encoder: qrcode-generator (MIT).
