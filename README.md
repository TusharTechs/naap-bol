# Naap Bol · नाप बोल

**A hands-free voice measurement book for India's tailors.**
*Haath mein tape, zubaan pe naap.* With the tape in your hands, the measurements come from your voice.

A tailor measuring a customer has both hands on the tape. Today she stops after every number to
write in a notebook, or calls it out to a helper. The numbers are spoken in Hindi idiom
("sava chalees" is 40¼, "paune baais" is 21¾, "saadhe battis" is 32½), and numbers that sound
alike, such as *chhabbis* and *chhattis* (26 and 36), get mixed up. Lost slips and wrong numbers
lead to re-measuring and re-stitching.

With Naap Bol she just keeps measuring and speaks:

> **"Seena chhattis, kamar battis aur aadha, baju paune baais…"**

Every value is echoed back in Hindi. If a number could be confused, the app asks
**"chhabbis ya chhattis?"**. "Galat" undoes the last value. For a returning customer,
**"purana naap"** brings back the last visit, and any change of more than 3 inches is confirmed.
**"Bhej do"** sends the customer a measurement slip on WhatsApp.

Theme: **Livelihoods and small business**.

---

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000** in Chrome, on desktop or Android. Chrome is needed for in-browser speech recognition.

- **No keys are needed.** The main screen and the full flow work with the browser's speech recognition.
- **No microphone?** Press **▶ Sample input** on the home screen. It runs a labelled sequence of typed transcripts
  through the same pipeline, including a "chhabbis ya chhattis?" question.
- **Optional:** Sarvam speech-to-text. Copy `.env.example` to `.env`, set `SARVAM_API_KEY`, restart, and
  choose *Sarvam* in ⚙︎ Settings. Without a key the app shows "key not set" and keeps working.

Without Docker, run `npm start` (Node 20+, no npm dependencies), and use `npm test` for the parser tests.

## What you can say

| Say (Hindi / Hinglish / English) | What happens |
|---|---|
| `naya customer Meena blouse` · `नया कस्टमर सुनीता सूट` | Creates or opens the customer and the garment template |
| `seena chhattis` · `कमर साढ़े बत्तीस` · `chest thirty-six` | Fills the field; beep plus a Hindi echo ("कमर, साढ़े बत्तीस") |
| `baju paune baais` · `armhole sava satrah` · `kamar 32 aur aadha` | Fraction idiom: paune −¼, sava +¼, saadhe / aur aadha +½, dedh 1½, dhaai 2½ |
| `galat` · `phir se` | Undo the last value |
| `kamar galat` | Clear one field |
| `kamar nahi, saadhe taintees` | Replace one field |
| `purana naap` | Load the last visit; say only what changed |
| `delivery shukravar` · `डिलीवरी परसों` | Set the delivery day |
| `save` · `sunao` | Read back every value, then confirm |
| `bhej do` | Share the slip (WhatsApp / share sheet) |
| `haan` / `nahi` | Answer a question from the app |

Fields: blouse (chest, waist, shoulder, length, sleeve length, sleeve round, armhole, front neck, back neck) and
salwar-kameez (adds hip, salwar length, mohri, thigh). Units: inches; "cm" is converted to inches.

## How it works

```
speech (browser Web Speech hi-IN, or Sarvam)  ─┐
typed / Wispr Flow dictation (Dictate box)    ─┼─► parser ─► safety checks ─► tile + beep + Hindi echo
                                                │   (rules)    (range, look-alike numbers, change since last visit)
                                                └─► commands: undo · recall · review · send · delivery
```

- **The parser is deterministic. No AI guesses numbers.** `shared/numbers.js` knows Hindi number words 1–60 in
  Devanagari and Roman spellings, English numbers, digits (including Devanagari digits and ½ ¼ ¾) and
  the tailor fraction idiom. `shared/parser.js` maps field names and commands. Speech engines misspell
  words, so both scripts use a phonetic key (कंथा → कंधा, chhatis → chhattees). Field names tolerate one
  phonetic edit. **Numbers are never fuzzy-matched**, and retroflex and dental sounds are kept apart so
  60 (साठ) can never become 7 (सात).
- **Safety checks** live in `shared/validate.js`. One wrong number means wrongly cut cloth, so the app asks
  instead of guessing:
  - **Look-alike numbers** (26/36, 29/39, 32/42, 14/40…): the app asks when the recogniser's own alternatives
    disagree, or when its confidence is low.
  - **Impossible values** (shoulder "chalees" = 40): the app offers the look-alike that fits (14).
  - **History:** a change of more than 3 inches since the last visit is confirmed.
- **Read-back:** every value is spoken back in Hindi, and the review reads the whole card before saving.
- **Data stays on the phone** (localStorage). The app keeps no account and no server database. Audio is not stored.
  CSV export and "delete all" are in Settings.
- **Works without speech too:** a keypad with ¼ ½ ¾ keys and a Dictate box (for Wispr Flow or any keyboard)
  feed the same parser.

## Accuracy

The **accuracy bench** (`/bench.html`, also linked from Settings) plays 42 scripted phrases that cover every
fraction word and every look-alike pair. Each phrase is recorded through browser speech or Sarvam, or
pasted from keyboard voice typing or Wispr Flow. Every phrase is scored two ways:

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
"correct" are re-asked, not saved.

**Real tailors:** walk-in testing follows [`docs/walk-in-test.md`](docs/walk-in-test.md). Results will be
added here only as measured.

## Project layout

```
server.js               Node http server: static files, /api/config, optional /api/transcribe (Sarvam)
shared/numbers.js       spoken-number grammar, phonetic keys, Hindi read-back
shared/fields.js        garments, field names in three scripts, plausible ranges, look-alike pairs
shared/parser.js        utterance → actions (set, clear, undo, recall, review, send, delivery…)
shared/validate.js      range, look-alike and change-since-last-visit checks
shared/bench-script.js  the 42 benchmark phrases
public/                 the app (index.html, app.js, styles.css), the bench, the offline service worker
test/                   node:test suite (every number spelling, every field alias × fraction form, commands, checks)
tools/                  synthetic benchmark script
docs/                   walk-in test protocol and results template
```

## Dependencies and what happens if they fail

| Dependency | Used for | If it fails or gets costly |
|---|---|---|
| Browser speech recognition (Chrome Web Speech) | Default speech input, free | Switch to Sarvam, or use the keypad or Dictate box; data is safe on the phone |
| Sarvam speech-to-text (optional) | Higher-accuracy Indic speech (≈ ₹0.49 per minute) | Falls back to browser speech automatically |
| Browser speech synthesis | Hindi echo and read-back | Visual echo on screen; beep still confirms |
| WhatsApp / share sheet | Sending the slip | Download the slip image |

## Privacy

Measurements are personal, so they stay on the device. There is no login and no cloud database. Audio is not
saved. A consent screen explains what is listened to. Use anonymous names and volunteers for demos and tests.

## License

MIT
