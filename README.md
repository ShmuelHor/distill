# Distill

Turns LinkedIn screenshots into clean text, entirely on the device.

## Why

Sending screenshots to Claude costs a lot of tokens. Distill reads LinkedIn screenshots (posts, job listings and chats) with OCR, strips the repeated UI noise and returns one clean text that is much cheaper to paste into an AI chat. Everything runs in the browser: no backend, no analytics, and the images never leave the device.

## Highlights

- In-browser OCR in Hebrew and English with Tesseract.js (WebAssembly), 99%+ character accuracy on real screenshots (see [OCR model choice](#ocr-model-choice-phase-1))
- Rebuilds the reading order of mixed Hebrew and English text from word positions ([Bidi](#bidi))
- Noise filter and de-duplication, with separate output formats for posts, jobs and chats
- Live token counter that shows how much the clean text saves
- Installable PWA with a strict Content Security Policy and a local history that can be wiped from Settings
- React, TypeScript, Vite, MUI and Vitest, built with Claude Code from a written spec ([SPEC.en.md](SPEC.en.md))

## Run

```
npm install          # once
npm start            # opens the app and prints a Network URL for the iPhone
npm run start:https  # same, with a self-signed certificate
```

On the iPhone, copying and sharing need HTTPS, so test them with `npm run start:https` (iOS asks to accept the certificate once) or on Netlify. Add `?debug=1` to the URL (or use Settings) to see the OCR boxes and export the raw JSON.

## Test

```
npm test
npm run lint
npm run fixtures:ocr             # regenerates fixtures/ocr and prints the accuracy
npm run fixtures:ocr -- --extra  # the manual cases in fixtures/images/extra
```

The fixtures are private screenshots. `fixtures/images/`, `fixtures/ocr/` and `fixtures/expected/` are in `.gitignore`, and the tests that need them are skipped where they are missing.

## Deploy

```
npm run build
```

Then drag the `dist/` folder onto [app.netlify.com/drop](https://app.netlify.com/drop). `dist/_headers` carries the security headers. A deploy from git uses `netlify.toml`, which has the same ones.

## iOS Shortcut (optional)

iOS can read text from images by itself (Live Text), on the device. The Shortcut reads the screenshots and Distill cleans the text: the same noise filter, de-duplication, formats and history, without the OCR.

**Before you start**, check Hebrew: open a screenshot with Hebrew text in Photos and long-press the text. If you can't select it, or the copied text is wrong, Live Text doesn't read Hebrew well on your iPhone. Use the regular upload instead.

### Setup (English)

1. Open **Shortcuts**, tap **+** and name the shortcut `Distill`.
2. Add **Select Photos**. Open its options and turn on **Select Multiple**.
3. Add **Repeat with Each**, over **Photos** (the result of step 2).
4. Inside the loop, add **Extract Text from Image**, on **Repeat Item**.
5. After **End Repeat**, add **Combine Text**: **Repeat Results**, with **New Lines**.
6. Add **Copy to Clipboard**, of **Combined Text**.
7. Add **Open URLs**: `https://<my-site>.netlify.app/?from=shortcut` (put your site's name instead of `<my-site>`).
8. Run it, choose the screenshots **in reading order**, and in Distill tap **Paste text from Shortcut** and allow the paste.

**Share Sheet:** in the shortcut's details (ⓘ), turn on **Show in Share Sheet** and accept only **Images**. In this variant remove **Select Photos** and let **Repeat with Each** go over **Shortcut Input**. Keep it as a second shortcut if you want both. Then: Photos → select → Share → Distill.

### התקנה (עברית)

<div dir="rtl">

**לפני שמתחילים**, בדוק עברית: פתח בתמונות צילום מסך עם טקסט בעברית ולחץ לחיצה ארוכה על הטקסט. אם אי אפשר לסמן אותו, או שהטקסט שהועתק שגוי, Live Text לא קורא עברית היטב ב-iPhone שלך. במקרה כזה השתמש בהעלאה הרגילה. שמות הפעולות כאן באנגלית, ובמכשיר בעברית הם מתורגמים.

1. פתח את **קיצורים** (Shortcuts), הקש **+** וקרא לקיצור `Distill`.
2. הוסף **Select Photos** (בחירת תמונות), ובאפשרויות שלה הפעל **Select Multiple** (בחירה מרובה).
3. הוסף **Repeat with Each** (חזרה על כל פריט), על **Photos** (התוצאה של שלב 2).
4. בתוך הלולאה הוסף **Extract Text from Image** (חילוץ טקסט מתמונה), על **Repeat Item**.
5. אחרי **End Repeat** הוסף **Combine Text** (שילוב טקסט): **Repeat Results**, עם **New Lines** (שורות חדשות).
6. הוסף **Copy to Clipboard** (העתקה ללוח), של **Combined Text**.
7. הוסף **Open URLs** (פתיחת כתובות): `https://<my-site>.netlify.app/?from=shortcut` (במקום `<my-site>` כתוב את שם האתר שלך).
8. הפעל, בחר את צילומי המסך **לפי סדר הקריאה**, וב-Distill הקש **הדבק טקסט מקיצור הדרך** ואשר את ההדבקה.

**גיליון השיתוף:** בפרטי הקיצור (ⓘ) הפעל **Show in Share Sheet** (הצגה בגיליון השיתוף) וקבל רק **Images** (תמונות). בגרסה הזו הסר את **Select Photos**, ותן ל-**Repeat with Each** לעבור על **Shortcut Input** (קלט הקיצור). אפשר לשמור אותה כקיצור שני. ואז: תמונות ← בחירה ← שיתוף ← Distill.

</div>

### Limits

Plain text has no positions, so wrapped lines of posts and jobs are joined by punctuation, and an unpunctuated line runs into the next one, unless that one ends with a colon. In chats every line stays on its own, so a wrapped message takes several lines. The order is the order of selection, and a missing post or job screenshot isn't marked with `[…]`. The text goes through the clipboard, which may sync to your other Apple devices.

Text-only pipeline against the image pipeline, both on the Tesseract lines of the fixtures (`REPORT=1 npx vitest run text` prints it). Live Text itself is **not** measured. Expected lines matched exactly (95%): chats 13/13 and 10/10 from images, 10/13 and 5/10 from text, because wrapped messages stay split. *Found* is the share of expected characters in the output; *whole text* is the similarity of the complete output, with the labels and any extra text; *lines* compares the structure.

| Found / whole text / lines | Image | Text | Text, no bullets | Expected lines |
|---|---|---|---|---|
| post-he | 99.8% / 99.8% / 15 | 99.8% / 99.8% / 13 | 99.8% / 99.8% / 13 | 15 |
| chat-he | 100.0% / 100.0% / 13 | 100.0% / 99.2% / 17 | 100.0% / 99.2% / 17 | 13 |
| chat-he-2 | 100.0% / 99.7% / 10 | 100.0% / 96.0% / 14 | 100.0% / 96.0% / 14 | 10 |
| job | 100.0% / 100.0% / 39 | 100.0% / 100.0% / 41 | 99.6% / 99.3% / 26 | 39 |
| job-lean | 99.9% / 99.9% / 32 | 99.9% / 92.6% / 32 | 99.4% / 91.5% / 17 | 32 |

## OCR model choice (Phase 1)

Measured with `npm run fixtures:ocr -- --dry --model=<name>` on the fixtures:

| Model | Post | Chat | Job | Time | Size (heb + eng) |
|---|---|---|---|---|---|
| `4.0.0_best_int` (chosen) | 99.4% | 99.8% | 99.2% | 13 s | 3.5 MB |
| `4.0.0` (standard tessdata) | 99.4% | 99.8% | 99.2% | 13 s | 13 MB |
| `tessdata_best` (float) | does not run | | | | 16 MB |

- `4.0.0_best_int` is the integer build of `tessdata_best`, and also Tesseract.js's own default. The float models abort in the WASM core (`DotProductSSE` is missing from the build).
- Preprocessing variants (scale 0.75 and 1.3, no contrast boost, PSM 4) were compared on an earlier build and gave no overall gain; PSM 6, 11 and 12 were compared on the job only.
- A second pass at 0.6 scale runs only over empty bands of the image, because outlined chips (`Hybrid`, `משרה מלאה`) are invisible to Tesseract at full size.
- Accuracy is the share of expected characters found, in order, in the raw OCR text, before any noise filtering.

Known OCR issues: `#` before Hebrew hashtags is read as `א`, and small chips and avatars add stray characters.

## Bidi

`src/pipeline/bidi.ts` rebuilds the logical order from word positions. Latin runs stay left to right, and a Hebrew prefix drawn at the right edge of a Latin run (`React-ב`) moves to the run's start.

## Security and privacy

Screenshots and text never leave the device: no backend, no analytics, and no request to another origin. Tesseract, its WASM core and the language data are copied from `node_modules` into `public/tesseract/v{version}/` by `vite.config.ts`.

The CSP is in `public/_headers` and `netlify.toml`, and `npm run preview` serves it too:

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

`worker-src` has no `blob:`, because the worker loads from `/tesseract/`. `'unsafe-inline'` styles are needed by Emotion.

Stored on the device: the settings and language, the last 5 results (text only), the current batch (deleted on Start over, and after 24 hours when the app next runs), and Tesseract's language data. Settings → Delete all data removes all of it.

Good to know:
- Text copied on the iPhone may sync to your other Apple devices through Universal Clipboard.
- iOS encrypts the phone's storage, including this data, while the phone is locked.

TypeScript is pinned to 6.0.x, because `typescript-eslint` doesn't support 7.0 yet.
