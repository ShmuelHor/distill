# Distill — Final Spec

> **Name:** Distill (full title: *Distill – Screenshots to Text*). It distills noisy screenshots into clean, compact text. Use this name everywhere: the UI, `<title>`, the manifest, `package.json` (`"name": "distill"`), the README and the repo.

> Instructions for Claude Code. A free web app, used mainly on an iPhone, that turns LinkedIn screenshots (posts, job listings, chats) into clean, compact text to paste into Claude instead of the images.
>
> This bundle contains:
> - `SPEC.en.md`: this document, the source of truth for Claude Code.
> - `locales/he.json`, `locales/en.json`: every UI string, ready to use with i18next.
> - `fixtures/images/`: real screenshots: a chat, a post, and a job listing in 7 parts.
> - `fixtures/expected/`: the exact text each fixture must produce.
> - `icons/`: the app icon (SVG source + PNGs for the iPhone Home Screen and the manifest).

---

## 0. Purpose

The user is job-hunting on LinkedIn from his iPhone. He takes screenshots of **posts, job listings and chats**, often several screenshots of one long item. Sending images to Claude costs a lot of tokens, so this app turns them into **one clean text** that he copies and pastes into Claude.

Priorities, in order:
1. **Correct text, exactly once, in reading order**, even from many overlapping screenshots uploaded in any order.
2. **No noise:** no status bar, LinkedIn buttons, menus, counters, or repeated UI. Every removed word saves tokens.
3. **Structure that Claude understands:** chats as transcripts (who said what), jobs with contacts and requirements, posts with author and body.
4. **A beautiful, smooth app:** top-level UI/UX on iPhone, professional with tasteful effects. Not childish.
5. **One tap to copy**, optionally with a ready prompt for Claude.

Constraints: **everything free**, deployed **once** to Netlify, and there is always an internet connection (no offline mode needed).

Privacy: screenshots and text **never leave the phone**. The app loads nothing from any server other than its own (10.3).

---

## 1. Build in Phases

The spec is big. **Build one phase at a time.** At the end of each phase, stop, make sure `npm run build` and `npm test` pass, and summarize what to check on the iPhone. Each phase must work end-to-end on its own.

### Phase 1 – Foundation and OCR quality
Goal: a beautiful single-image app, and proof that OCR quality on real screenshots is good enough **before** building the rest.
- Project setup (section 2), theme and design system (section 8), app shell, iPhone basics (section 9).
- One image: take a photo, choose from the library, or paste (3.1).
- Preprocessing (3.3) and OCR with line positions (3.4).
- Result view, Copy button with its animation, stats (6.4, 6.5).
- i18n wired from the start with `he.json` (English added in Phase 4).
- **Debug mode** (`?debug=1`, or the toggle in settings): draws each OCR line's bbox over the image, with its text and confidence, and can export the raw OCR JSON.
- **Self-hosted Tesseract** from day one (10.3): no CDN, even in Phase 1.
- `npm run fixtures:ocr`: a Node script that runs Tesseract.js on every fixture image and saves `fixtures/ocr/*.json`.
- **Model check:** compare the default Tesseract language data against the `tessdata_best` Hebrew and English models on the fixtures. Pick by accuracy first, speed second, and record the choice in the README.
- **Stop.** Report the accuracy on the fixtures, especially mixed Hebrew/English lines and bidi order. If it isn't good enough, fix it here (preprocessing, scaling, bidi reordering) before Phase 2.

### Phase 2 – Batch, order and de-duplication
- Batch input, thumbnail strip, reorder with drag, undo on remove (3.2).
- Section 4 entirely: per-screenshot cleanup, sticky UI removal, automatic order, merge, global dedupe, line joining.
- Status-bar auto-crop (3.3).
- Tests: the 7 job screenshots, fed in **reverse order**, come out in the right order with every line once. Noise may still be present at this phase.
- **Stop** for testing.

### Phase 3 – LinkedIn formats
- Noise filter (5.1), Auto detection and the type selector (5.2).
- Post, Job (contacts and lean mode) and Chat formats (5.3–5.5).
- Prompt prefix, token estimate (6.2, 6.3).
- Tests: every file in `fixtures/expected/` matches.
- **Stop** for testing.

### Phase 4 – Polish and ship
- English UI and the language toggle (section 7).
- History (6.6), settings sheet, Share, Download TXT, auto-copy.
- Wake lock, resume after backgrounding, batch persistence (9.4).
- Add to Home Screen (9.5).
- Security headers, Delete all data, the history toggle, 24-hour batch cleanup, `npm audit` (10.3).
- Final pass on motion and micro-interactions (8.4), accessibility (10.2), and the acceptance checklist (section 13).
- Deploy to Netlify (section 12).

### Phase 5 – Optional: iOS Shortcut companion
Only if Tesseract's accuracy disappoints, or as an extra: section 11.

---

## 2. Tech Stack and Project Structure

### 2.1 Versions rule
**Use the latest stable version of every package**, then **lock it**. Create the project with `npm create vite@latest` (React + TypeScript template) and install everything with `@latest`. Then pin every dependency to its **exact** installed version in `package.json` (no `^` or `~`, e.g. `npm config set save-exact true` before installing) and commit `package-lock.json`. Netlify builds with `npm ci`. Nothing is ever loaded "latest" at runtime.

Before writing code against a library, **check its current docs and the installed version's API**. The examples in this spec show intent, not exact signatures; Tesseract.js in particular has changed its API across majors. Don't pin to versions mentioned in older articles.

### 2.2 Stack (all free and open source)

| Area | Choice |
|---|---|
| Framework | **React** + **TypeScript** (strict) |
| Build | **Vite** |
| UI components | **MUI (Material UI)** with Emotion, with a custom dark theme (section 8) |
| RTL | Follow MUI's current right-to-left guide (Emotion cache with an RTL stylis plugin, `direction` in the theme), switched at runtime with the language |
| Animation | **Motion** (`motion` package, `motion/react`, formerly Framer Motion) |
| OCR | **Tesseract.js** from npm, **fully self-hosted**: the worker, the core WASM and the `heb`/`eng` language data are served from the app's own origin, with **no external CDN** (see 10.3) |
| i18n | **i18next** + **react-i18next**, using `locales/he.json` and `locales/en.json` from this bundle |
| State | **Zustand** |
| Drag and reorder | **dnd-kit** (with touch sensors for iPhone) |
| Persistence | IndexedDB through **idb-keyval** (history, current batch, settings) |
| String similarity | **fastest-levenshtein**, or a small local implementation |
| Font | **Rubik** through `@fontsource/rubik` (Hebrew + Latin) |
| Icons | `@mui/icons-material` |
| Tests | **Vitest** for the parsing logic |
| Lint/format | ESLint + Prettier |

No paid services, no backend, no API keys.

### 2.3 Structure

```
/
├── index.html
├── netlify.toml
├── public/
│   ├── manifest.webmanifest
│   └── icons/ (icon-180.png, icon-192.png, icon-512.png)
├── locales/ (he.json, en.json)          # from this bundle
├── fixtures/
│   ├── images/ (chat-he.png, chat-he-2.png, post-he.png, job/IMG_3537…3543.png)
│   ├── ocr/      # generated by `npm run fixtures:ocr`
│   └── expected/ (chat-he.txt, chat-he-2.txt, post-he.txt, job.txt, job-lean.txt)
├── scripts/
│   └── fixtures-ocr.ts
└── src/
    ├── main.tsx, App.tsx
    ├── theme/        # MUI theme, tokens, RTL cache
    ├── i18n/         # i18next setup
    ├── store/        # Zustand stores (batch, settings, history)
    ├── ocr/          # Tesseract worker, preprocessing, crop
    ├── pipeline/     # PURE logic, no DOM, no React
    │   ├── types.ts        # OcrLine {text, bbox, confidence, lineHeight}, OcrPage, Block…
    │   ├── cleanPage.ts    # half-cut lines, sticky UI, noise, truncation markers
    │   ├── order.ts        # overlap matrix + chain
    │   ├── merge.ts        # merge + global dedupe
    │   ├── join.ts         # wrapped lines, hyphens, bullets, paragraphs
    │   ├── bidi.ts         # word reordering for mixed RTL/LTR lines
    │   ├── detect.ts       # Auto content type
    │   ├── formats/ (post.ts, job.ts, chat.ts, lean.ts)
    │   └── tokens.ts
    ├── components/   # UI
    └── hooks/        # wake lock, visibility, clipboard, share
```

**The `pipeline/` folder must be pure:** functions that take `OcrPage[]` (lines with bbox and confidence) and return text. They must not touch the DOM, React or Tesseract. Then the tests run on the cached `fixtures/ocr/*.json` in milliseconds.

---

## 3. Input and OCR

### 3.1 Input methods
- **iPhone** (the main target), as large buttons:
  - **Take photo**: `<input type="file" accept="image/*" capture="environment">`.
  - **Choose from library**: `<input type="file" accept="image/*" multiple>`. On iPhone this lets the user select many screenshots at once.
  - **Paste image**: `navigator.clipboard.read()`, shown only if the API exists. iOS shows its own "Paste" bubble, which is expected.
- **Desktop:** drag and drop (multiple), click to choose, and `Ctrl/Cmd+V` anywhere.
- Every input **adds** to the current batch.
- Accept PNG, JPEG, WEBP, GIF (first frame) and HEIC (`image/heic`). With `accept="image/*"`, iOS converts HEIC to JPEG.
- Limits: 15MB per image, 20 images per batch, with friendly errors.

### 3.2 Batch
- A horizontal **thumbnail strip** in the detected order. Each thumbnail shows its state: waiting, processing (progress ring), done (✓), duplicate (a dimmed "duplicate" badge), or error (⚠ + retry).
- **Reorder** with dnd-kit: long-press and drag on iPhone, drag on desktop, and ◀ ▶ buttons for accessibility. A manual order overrides the automatic one.
- **Remove** with ✕. It shows a snackbar with **Undo** for 5 seconds.
- **Add more** with a "+" tile at the end.
- Images are processed **one at a time** with a single worker, to protect iPhone memory.
- Cache each image's OCR result by a hash of the file. Reordering or removing re-runs only the pure pipeline, not OCR.

### 3.3 Preprocessing (Canvas / OffscreenCanvas)
1. Decode with `createImageBitmap(file, { imageOrientation: 'from-image' })`.
2. **Auto-crop the iPhone status bar and Home indicator.** Use presets by pixel size (e.g. 1179×2556, 1290×2796, 1206×2622, 1320×2868, 1170×2532, 1284×2778), and fall back to the top 6% and bottom 3%. Setting: `autoCrop`. In Chat mode, keep the LinkedIn top bar, because it holds the partner name (5.5).
3. Scale: if the longest side is over 2500px, **downscale** to 2500px (this is mandatory on iPhone for memory). If the width is under 1000px, upscale ×2.
4. Grayscale.
5. **Auto-invert dark screenshots:** if the mean luminance is under 50%, invert, so dark-mode LinkedIn works.
6. Mild contrast boost. Setting: `enhance`.
7. Free memory: call `bitmap.close()` and revoke object URLs.

### 3.4 OCR
- One Tesseract worker with `heb+eng`, created lazily and reused. The OCR languages don't depend on the UI language.
- Request **text plus layout** (blocks → paragraphs → lines → words, with bbox and confidence), using the current API's output options.
- Map the result to `OcrPage { width, height, lines: OcrLine[] }`, where `OcrLine = { text, bbox:{x0,y0,x1,y1}, confidence, words[] }`.
- **Bidi:** Tesseract sometimes returns mixed Hebrew/English lines in visual order. In `bidi.ts`, rebuild the logical order from the word bboxes: for an RTL line (mostly Hebrew characters), Hebrew runs read right-to-left, LTR runs (Latin and numbers) stay internally left-to-right, and the runs are ordered by `x` descending. Test lines: `ידע ב-Vue.js, Go, Rust ו-SQL`, `בפרויקט (Python, Django, Vue, Redis)`, `החנות פתוחה לקהל, 8:00-17:00.`
- Progress: map Tesseract's logger statuses to `status.*` keys and show the percentage.

---

## 4. Core Logic: Order, Overlap, De-duplication, Joining

What real screenshots look like (see the job fixture):
- Consecutive screenshots overlap by **half the screen or more**.
- **Sticky UI** repeats in every screenshot at the same position: a pinned job title bar at the top, and the `שמירה` / `הגשת מועמדות` buttons at the bottom.
- Lines are **cut in half** at the top and bottom edges.
- A **truncated preview** (`…עוד`, `…more`) appears in one screenshot, with the full text in the next one.
- Uploads come in **any order**. The fixture was uploaded newest-first.

**Rule: every piece of text appears exactly once, in reading order.**

### 4.1 Clean each page (`cleanPage.ts`)
1. Drop lines whose bbox touches the top or bottom crop edge, or whose height is under 60% of the page's median line height (half-cut lines).
2. **Sticky UI:** a line in the top 20% or bottom 20% that appears (similarity ≥ 85%) in **2 or more pages at the same y** (± 3% of height) is sticky UI. Remove it from all pages. Scrolling content never stays at the same y in two pages, so this is safe.
3. Noise filter (5.1).
4. Strip truncation markers at the end of a line: `…עוד`, `… עוד`, `…ראו עוד`, `…more`, `…see more`.
5. Keep the original text for output, and also a **normalized** form for matching: trim, collapse whitespace, lowercase, and strip bullets and edge punctuation.

### 4.2 Find the order (`order.ts`)
- For every ordered pair (A, B): **overlap(A→B)** is the length of the longest run where a suffix of A's lines matches a prefix of B's lines. Lines match at Levenshtein similarity ≥ 85%. **No length limit**: the overlap can be most of the page.
- Build the chain:
  1. The **start** is the page that no other page leads into (no A with overlap(A→start) ≥ 2). If there are several candidates, prefer the one with the page beginning: a job title + company, a post author line, or a chat top bar.
  2. Repeatedly append the unused page with the highest overlap(current→next) ≥ 2.
  3. If nothing overlaps (a skipped section), continue with the next unused page by **filename number** (`IMG_3537` < `IMG_3538`), then by `lastModified`. Insert a `[…]` line and mark the thumbnails with `batch.gap`.
  4. A page whose lines are all already covered adds nothing: mark it as a **duplicate**.
- A manual reorder by the user overrides the chain.

### 4.3 Merge (`merge.ts`)
- Append each page minus the lines that overlap the previous page. When the same line exists twice, keep the longer, higher-confidence version.

### 4.4 Global de-duplication
- A paragraph or bullet of 6+ words that appears again anywhere (similarity ≥ 90%) is kept **once**, at its first position.
- A **truncated preview** whose text is a prefix of a later, longer paragraph is replaced by the longer one, at the preview's position. Example: `A LONG COMPANY TAGLINE… …עוד` in IMG_3537 and the full text in IMG_3538 appear once.
- Setting: `dedupe` (on).

### 4.5 Join lines (`join.ts`)
- Measure the text column from the page's lines.
- A line filling ≥ 85% of the column **wrapped**: join it with the next line using a space.
- If the wrapped line ends with a letter + `-` (`business-`, `e-`, `large-`, `production-`) or with `/` (`JavaScript/`), join **without a space** and keep the `-` or `/`.
- A shorter line followed by another line in the same block is an **intentional line break**: keep it.
- **Bullets:** a line starting with `•`, `·`, `-`, `*`, `▪`, `◦` (OCR may read `•` as `e`, `«`, `.`), or a bullet sitting in its own column with a hanging indent (English job descriptions: `•` at x≈90px, text at x≈160px), starts a new item `- …`. Indented lines that follow belong to that item.
- A vertical gap over 1.5× the median line spacing means a new paragraph: one blank line. Never more than one blank line in a row.
- Strip a leading token of 1–3 non-letter characters (emoji that OCR can't read).

---

## 5. Content Types

### 5.1 Noise filter
Remove these lines (whole-line, case-insensitive, Hebrew and English). Keep the lists in one `noise.ts` file, easy to extend:
- **Actions:** Like, Comment, Repost, Send, Share, Save, Apply, Easy Apply, Follow, Connect, Message, More, …see more, See translation, Reply, Load more comments · לייק, תגובה, פרסום מחדש, שליחה, שמירה, הגשת מועמדות, מעקב, לעקוב, + לעקוב, התחברות, הודעה, עוד, …ראו עוד, הצגת תרגום, הצג תרגום, השב, חיפוש
- **Tab bar:** Home, My Network, Post, Notifications, Jobs · דף הבית, רשת, פרסום, התראות, משרות, עוד
- **Social context above a post** (lines containing): liked this, commented on this, reposted this, celebrates this, loves this, finds this insightful · עשה/עשתה לזה לייק, הגיב/ה על זה, פרסם/ה מחדש
- **Connection degree** alone or after `·`: 1st, 2nd, 3rd+ · ראשון, שני, שלישי, שלישי+ (except in job contacts, 5.4)
- **Counters:** `^\d[\d,.]*\s*(reactions?|comments?|reposts?|תגובות|פרסומים מחדש)?$`
- **Standalone timestamps:** `^\d+[smhdw]$`, `^\d+\s*(min|hr|d|w|mo|yr)s?(\s*ago)?$`, `^\d+\s*(דקות|שעות|ימים|שבועות|חודשים)$`, `• Edited`, `נערך`
- **Chat UI:** פעיל כעת, Active now, Active …ago, לא מחובר, Seen, נקרא, typing…, מקליד/ה…, לכתוב הודעה, Write a message…
- **Job extras:** הגדרת התראה לעבודות דומות, Set alert for similar jobs, כבוי/מופעל (toggle labels), תיאור המשרה הרצויה (search bar)
- **Garbage:** lines under 2 characters, or more than 60% non-alphanumeric.
- Setting: `cleanNoise` (on). The result has a **Show original** toggle that shows the raw merged OCR text, so nothing is ever lost.

- **Links, emails and phone numbers** (all types, `links.ts`) are kept exactly: no bidi reordering, lowercasing or noise rules. Only OCR damage is fixed: `https: //`, `www .`, `Inkd.in` / `1nkd.in` / `lnkd.ln` → `lnkd.in`. A URL broken across lines (`https:// -` + `lnkd.in/…`) is joined without a space.
- **English UI:** every rule works with the English labels too.

### 5.2 Type selector and Auto detection
- A segmented control: **Auto / Post / Job / Chat**. The last choice is remembered.
- Auto (`detect.ts`):
  - **Job:** `אודות העבודה`, `About the job`, `אנשים שאפשר לפנות אליהם`, `Meet the hiring team`, `הגשת מועמדות`, `Easy Apply`, `Apply`.
  - **Chat:** `Name · HH:MM` headers appear 2+ times, or a top bar with `פעיל כעת` / `Active`.
  - Otherwise **Post**.
- Show the detected type as a chip (`type.detected`). One tap changes it.

- **Different items in one batch:** screens with no overlap and a different detected type get a gentle warning on their thumbnails (`batch.unrelated`). In Auto, their text is formatted on its own, after a `[…]` line.

### 5.3 Post (`formats/post.ts`)
Fixture: `fixtures/images/post-he.png` → `fixtures/expected/post-he.txt`.

What a post screenshot contains: the status bar; the LinkedIn top bar (avatar, `חיפוש`, icons); a social-context line (`Person B עשה/עשתה לזה לייק`); the author line (`Author A [in] · שני`, `+ לעקוב`); the headline (`Founder of Company X | Entrepreneur`); the age (`3 שעות · 🌐`); the body (emoji, paragraphs, bullets, a link, hashtags); `הצג תרגום`; an attached image with its own big text; and the bottom tab bar.

Rules:
1. **Author:** name + headline on one line: `Author A — Founder of Company X | Entrepreneur`. Drop the badge, degree, age, globe and Follow.
2. The body is joined using 4.5.
3. **Links:** keep them, and fix OCR mistakes: `Inkd.in`, `1nkd.in`, `lnkd.ln` → `lnkd.in`.
4. **Hashtag-only lines:** removed (setting `stripHashtags`, on). Inline hashtags stay.
5. **Attached media:** stop at `הצג תרגום` / `See translation`, at the reactions bar, or at the first line whose height is over 1.6× the median body line height (graphic text), whichever comes first. Setting `includeMediaText` (off) turns this off.
6. If the body ends with `…עוד` / `…more`, show the hint `result.expandPost`.

7. **Feed screenshots** with several posts: split them, and keep only the post whose body is visible (the most text).
8. **Repost with commentary:** `Reposted by X: <comment>`, then the original author and body. The embedded post is recognized by its inset.
9. **Polls:** the question, then `- option (NN%)`.
10. **Media:** link preview → `[link: title — domain]`, document/carousel → `[document: title]`, video → `[video]`. No inner text unless `includeMediaText`.
11. Emoji or number bullets (`✅ ⭐ 🔹 1.`) are list items.
12. Remove `Promoted` / `מקודם`, `See original` / `הצג מקור`, the counts bar, `נערך`, and follower counts.
13. **Comments:** `Comments:`, then `- Name: text`, without Like/Reply/time/counts.
14. Manual cases without expected files: `fixtures/images/extra/posts/`.

### 5.4 Job listing (`formats/job.ts`, `formats/lean.ts`)
Fixture: `fixtures/images/job/IMG_3537…3543.png` (correct order 3537 → 3543; **test with reverse input**) → `fixtures/expected/job.txt`, and in lean mode → `fixtures/expected/job-lean.txt`.

Reading order of a LinkedIn job page:
1. **Header** (first screenshot): company, title, meta lines (location · reposted/posted time · `Over 100 people clicked apply` · `קודם על ידי המגייס` · `תגובות מנוהלות מחוץ ל-LinkedIn`), and chips (`Hybrid`, `משרה מלאה`).
2. **People you can reach out to** (`אנשים שאפשר לפנות אליהם` / `People you can reach out to`), with the sub-heading `להכיר את הצוות המגייס` / `Meet the hiring team`, and person cards: avatar, name, badge, `· שני`, headline, and a send icon.
3. **About the job** (`אודות העבודה` / `About the job`): the description, with bold headings, paragraphs and hanging-indent bullets.
4. **After the description:** a job alert (`הגדרת התראה לעבודות דומות` + toggle), Premium insights (`Premium`, `הצגת השוואה בינך ובין אחרים…`). **Stop here.** Also stop at `משרות דומות` / `Similar jobs` / `More jobs`.
5. **Sticky UI** on every screenshot: the bottom buttons `שמירה` / `הגשת מועמדות`, the top title bar once scrolled, and a dimmed search bar behind the sheet.

Rules:
- **Contacts are important. Always keep them.** One line per person: `- Name (degree) — headline`. Keep the degree here, and strip the badge, emoji and send icon.
- **Header:** company, title, the meta lines (joined with ` · ` and wrapped using 4.5), and the chips joined with ` · `.
- Keep LinkedIn's section headings and the description's own headings as they are.
- **Lean mode** (`result.lean` toggle on the result, default from the `lean` setting, off): removes
  - company-intro sections: a heading matching `Who We Are`, `About Us`, `About the company`, `What We Do`, `Our Story`, `Why Join Us`, `מי אנחנו`, `על החברה`, `קצת עלינו`, through to the next heading;
  - legal and boilerplate paragraphs containing `equal opportunity`, `not exhaustive`, `does not constitute a contract`, `reasonable accommodation`, `applicable law`, `שוויון הזדמנויות`, `המשרה מיועדת לנשים וגברים כאחד`.
  - Everything else stays: header, contacts, role description, responsibilities, requirements, benefits. The token counter shows the saving live. **Show original** still shows everything.

- **Keep:** salary, chips (workplace type, employment type, seniority), `No longer accepting applications` / `המשרה כבר לא מקבלת מועמדויות`, apply links and emails, the `Job poster` card and every contact.
- **Group contacts card** (`Person C ואנשים אחרים ברשת שלך`) → `- Person C and others in your network`.
- **Remove:** `Promoted`, `Actively reviewing applicants`, Premium blocks (`How you match`, `416 סך הכל`, comparisons), `Show more`.
- **About the company:** kept in full mode, removed in lean mode. A `Description` heading counts like `About the job`.
- A truncated preview is replaced by the full text from another screenshot. If it was never expanded, show the hint `result.expandJob`.
- Manual case: `fixtures/images/extra/jobs/` (any order; `ORDER.txt` is only for checking).

### 5.5 Chat (`formats/chat.ts`)
Fixtures: `fixtures/images/chat-he.png` → `fixtures/expected/chat-he.txt`, and `chat-he-2.png` → `chat-he-2.txt`.

What a LinkedIn chat screenshot (iPhone, Hebrew UI) looks like:
- A top bar: `☆ •••   Recruiter Alpha  →` with `● פעיל כעת` under the name. This is the **partner's name**.
- **No left/right bubbles.** Every message, from both people, is aligned to the same side, so **alignment cannot tell speakers apart.**
- A **sender header** `Name · HH:MM` with an avatar starts each group. A badge before the name (premium `in`, verified shield) may OCR as junk like `in`, `©`, `@`, `0`.
- Messages are under the header. People break lines on purpose (short lines), and long lines also wrap.
- A **read receipt** (small circle-check) at the start of a group's last line may OCR as `©`, `@`, `(V)`, `Q`, `0`.
- The first group is often **cut off** at the top, with no header.
- At the bottom: the composer `לכתוב הודעה*`, a mic and a paperclip.

Parsing:
1. In Chat mode, crop only the status bar. Find the **partner name**: the line directly above `פעיל כעת` / `Active now` / `Active …ago` / `לא מחובר`, in the top ~12%. Remove the top bar and the composer, including trailing junk (`לכתוב הודעה* 0`). Strip digits and junk around the partner name and the status: `7 ... Recruiter Beta -` / `9 פעיל כעת` → `Recruiter Beta`.
2. **Header regex** (flag `u`), in both orders. Parts:
   - `NAME` = `(?<name>\p{L}[\p{L}'’.\- ]{1,40}?)`
   - `TIME` = `(?<time>\d{1,2}[:1]\d{2}(?:\s?[AP]M)?)` (OCR reads `18:19` as `18119`)
   - `SEP` = `\s*[·•.\->]\s*`
   - `BADGE` = `[^\p{L}\p{N}]*(?:in\s)?` (`©`, `®`, `[`, `@`)
   - `TAIL` = `(?:\s+(?:[^\p{L}\s]\S{0,4}|\p{L}\d\S{0,3})){0,2}\s*` (avatar junk: `(aA`, `12%`, `1:9`, `5`, `£34`, `g3¢`)

   Time first: `^BADGE TIME SEP BADGE NAME TAIL$`. Name first: `^BADGE NAME SEP TIME TAIL$`.
   - **Merged header:** OCR can glue a header to the end of the previous message: `תודה! ® 17:48 . [Recruiter Beta 12%`. Look for a header ending the line and split there: the text before it belongs to the previous message, the rest is a new header. Split mid-line only when the name is already known (the partner, `myName`, or a name from a full-line header), so a message like `ניפגש ב 18:00 - פלוני` stays whole.
   - Remove read receipts (`©`, `®`) before a header, and edit markers `(נערך)` / `(Edited)`.
3. **Who is "Me":** in a 1:1 chat, the header name that **isn't** the partner name is the user, so label it `Me`. `myName` has no default: it starts empty and is saved on the device after the first detection (editable). Never guess: both sides must have a header. When "Me" can't be inferred, a `מי מהם אתה?` prompt above the chat offers the detected names, and one tap sets `myName`. In group chats (3+ names), use `myName` only. In the **Compact** format the labels `Me` and `?` are always in English. In **Readable** (6.4) they follow the UI language.
4. Strip read-receipt junk: 1–3 non-letter characters, or a lone `Q`/`V`, at the inline-start edge of a group's last line.
5. **Chat start:** the output starts at the first sender header. A group at the top of the **first** screenshot with no header above it is dropped entirely (no `?:`, no `…`). At the top of a later screenshot it merges into the previous screenshot's last group. After a `[…]` gap the sender is `?`. Only when no header was found in the whole batch is the text kept, under `?:`.
6. Inside a group: wrapped lines join (4.5), and intentional breaks stay.
7. **Date separators** (`Today`, `Yesterday`, weekdays, `Nov 28`, `היום`, `אתמול`, `יום ה׳`…) become `--- {date} ---`.
8. Times are dropped. Setting `chatTimes` keeps them as `[18:04] Recruiter Alpha: …`.
9. **Output format** (Compact; for Readable see 6.4)**:**
   ```
   Sender: first line
     intentional next line (2-space indent, no repeated name)
   Me: …
   ```
   Never invent a speaker. If unsure, use `?:`.
10. In a batch, run overlap and dedupe (section 4) on **structured groups** (sender + lines), not on the formatted text.
11. **Attachments**, one line each: file card → `[file: name]` (its size line is dropped); photo → `[image]` (an empty part of the conversation over 12% of the screen high); voice → `[voice message]`; link preview → `[link: title — domain]`; deleted → `[deleted]`. Emoji-only messages are dropped.
12. **Leading junk:** on a Hebrew line, drop a **low-confidence** first token of 1–3 Latin capitals or symbols (`NNR`, `-`). A confident `AI` or `PHP` stays.
13. Don't fix real OCR word errors (`בסדרגמור`). The 95% line similarity covers them.
14. **Profile header** at the start of a chat (photo, `1st · Name`, headline) → the first line is `[Chat with Name (1st) — headline]`.
15. **Top-bar status:** `פעיל כעת`, `ניידים · לפני 1 שעות`, `לא מחובר`, `Active now`, `Active …ago`, `Mobile · …`.
16. **Header variants:** `Name · HH:MM`, `HH:MM · Name`, and no space before the time (`Sample User10:36 ·`). A header whose name is garbled counts when it has a word of a known name beside the time. A time read without its colon (`1646`) is accepted only there.
17. Remove the `חדש` / `New` divider, the add-reaction button and reaction chips (`👍 1`).
18. Consecutive groups from the same sender are one group. Date separators are small centered text, so they are exempt from the half-cut height rule.

---

## 6. Output, Copy and History

### 6.1 Result view
- An editable text area (`dir="auto"`, monospace optional, 16px). Above it: the type chip, the prompt chip, Lean (for jobs), and Show original / clean.
- A stats line: characters · words · confidence · `≈ N tokens` · `≈ X% fewer than the images`.

- **Chat view** (default in Chat mode, toggle `view.chat` / `view.text`): messenger bubbles, `Me` on the inline-end side, consecutive messages stacked, a profile card, date pills, file/image/voice/link chips, tappable links, emails and phones, and a dashed divider for a gap. Long-press (touch) or hover (mouse) copies one message. A bubble is what was sent under one header, because LinkedIn shows no other boundary. A batch that mixes different items has only the text view.

### 6.2 Prompt for Claude
- A **prompt chip** above the result: `none` / `job` / `chat` / `post` (`prompt.*`). It defaults to the detected type's prompt when the `promptDefault` setting is on (it is on by default).
- When a prompt is selected, the primary button reads **Copy for Claude**, and the copied text is `{prompt}\n\n{result}`.
- The prompts can be edited in settings (`prompt.edit`) and are stored locally. Defaults are in `locales/*.json`. The job prompt ("Check whether this job is a good fit for me") is meant to trigger the user's job-fit workflow in Claude.

### 6.3 Token estimate (`tokens.ts`)
- Text: Latin and digit characters ÷ 4, plus Hebrew characters ÷ 2, rounded. Label it as approximate (`≈`).
- Images: for each image, scale the longest side to 1568px, then `min(1600, round(w*h/750))`. Show the saving percentage. Both are estimates, and the UI says so.

### 6.4 Copy
- The primary button, always reachable (a sticky bottom bar on mobile).
- `navigator.clipboard.writeText()` is called **directly in the tap handler**, with no `await` before it (iOS requirement). Fallback: a hidden textarea + `execCommand('copy')`.
- Feedback: the icon morphs to ✓, the label changes to `actions.copied`, with a soft glow. It resets after 2s.
- Setting `autoCopy` (off): try to copy when a batch finishes. iOS may block this without a tap; in that case, fall back silently to pulsing the Copy button once.

- **Copy format** (setting `copyFormat`): **Readable** (default) or **Compact** (the shortest; the one in `fixtures/expected`). Both are plain text without Markdown. The token estimate uses the selected one.
- **Readable chat** (`chatView.ts`): the title `צ׳אט עם {Name} · {headline}`, then `— {date} —`, then one block per turn: the sender on its own line (`אני:` / `Me:` by the UI language, the other person's first name, `?:` when unknown), the message lines under it, and one blank line between turns. Attachments are `📎 name`. When two people share a first name, full names are used.
- **Readable post and job:** the author or company/title line first, a blank line between sections, bullets as `- `.

### 6.5 Other actions
- **Share** (`navigator.share({ text })`, only if available), **Download TXT** (UTF-8, `distill-{type}-{date}.txt`), **Start over** (with Undo).

### 6.6 History
- Automatically keep the **last 5 results** in IndexedDB (the oldest is dropped when a 6th is added): type, a title (first line, or `Company – Title` for jobs, or the partner name for chats), final text, date, and token count. **No images**.
- A History sheet (`actions.history`): a list with type icons and relative dates. Tap to open, swipe to delete (with Undo), Copy straight from the list, and Delete all.
- Setting `historyEnabled` (on). When it's turned off, existing history is deleted and nothing new is saved.

---

## 7. Internationalization

- i18next + react-i18next with the bundle's `locales/he.json` and `locales/en.json`. **No hard-coded UI strings.** Every new string must be added to both files.
- Hebrew is the default. If there's no saved choice and `navigator.language` doesn't start with `he`, use English. The choice is stored locally.
- A **language toggle** in the header (`lang.toggle` shows the other language). Switching is instant, with no reload: it updates `<html lang dir>`, the MUI theme `direction`, the Emotion RTL cache and `document.title`.
- The layout mirrors fully: use logical CSS (MUI handles it with the RTL setup), and flip directional icons.
- The result text area always keeps `dir="auto"`. The extracted text is never translated or flipped.
- Numbers use `Intl.NumberFormat` for the current language.
- The prompt text follows the UI language unless the user edited it.

---

## 8. Design and Motion

### 8.1 Direction
**Professional, modern, calm, premium**, in the spirit of Linear, Raycast and Vercel. Dark, precise, with subtle light effects. Motion is **purposeful and quick**: it explains what's happening and never slows the user down. **Not childish:** no bouncy cartoons, no confetti, no emoji in the UI chrome.

### 8.2 Tokens (implement in the MUI theme with `palette.mode: 'dark'`)

| Token | Value |
|---|---|
| background.default | `#0B0D12` |
| background.paper (glass) | `rgba(255,255,255,0.04)` + `backdrop-filter: blur(16px)` |
| surface hover | `rgba(255,255,255,0.07)` |
| divider / border | `rgba(255,255,255,0.08)` |
| text.primary | `#E8EAF0` |
| text.secondary | `#8A90A2` |
| primary (violet) | `#7C5CFF` |
| secondary (teal) | `#00D4C8` |
| gradient | `linear-gradient(135deg, #7C5CFF, #00D4C8)` |
| success / error | `#22C55E` / `#F43F5E` |
| radius | 16px (cards), 12px (buttons), 999px (chips) |
| font | Rubik 400/500/700, body 16px, line-height 1.6 |
| glow | `0 0 0 1px rgba(124,92,255,.35), 0 8px 32px rgba(124,92,255,.25)` |

Text contrast must meet WCAG AA at least.

### 8.3 Layout
- **Mobile (primary)**, one column, inside safe areas:
  - **Header:** the logo: a small **droplet mark** (a simple SVG drop in the violet→teal gradient) + the word `Distill` in gradient text, then on the inline-end side the History, Settings and language toggle icons.
  - **Empty state:** a short headline and line (`upload.emptyTitle`, `upload.emptyBody`), then three large buttons: Take photo / Choose from library / Paste image.
  - **Working state:** the thumbnail strip, the current image with the scan effect, and the overall progress.
  - **Result state:** the thumbnail strip (collapsible), chips, the result text, the stats, and a **sticky bottom action bar**: [Copy / Copy for Claude] (wide, gradient), [Share], [⋯ more: Download, Start over].
- **Desktop (≥ 900px):** two columns. Images and thumbnails on the inline-start side, the result on the inline-end side. Max width 1100px, centered.
- **Settings** and **History** open as **bottom sheets** on mobile (swipe down to close, with a drag handle) and as side drawers on desktop.

### 8.4 Effects and micro-interactions (Motion)
Animate only `transform` and `opacity`, at 60fps on iPhone. Durations are 150–300ms, with ease `[0.22, 1, 0.36, 1]` and springs `{ stiffness: 400, damping: 32 }` for layout.
1. **Living background:** two large, blurred violet and teal blobs that drift very slowly (30–40s loops), plus a 3% noise grain. It should be barely noticeable.
2. **Dropzone / empty-state card:** while dragging or on hover, a thin **rotating conic-gradient border**. The icon lifts 2px.
3. **Scan effect (signature):** while an image is processed, a soft horizontal light band sweeps down it in a loop, with a faint gradient trail. Thumbnails show a progress ring.
4. **State transitions:** empty → working → result morph with shared layout animations (`layout`, `AnimatePresence`), never jumping.
5. **Result reveal:** the lines fade and rise in with a short stagger (20ms per line, capped at 400ms total). No typewriter effect.
6. **Copy button:** the icon morphs to ✓ with a scale pop (0.9 → 1), a soft glow pulse, and the label cross-fades. A subtle **shine sweep** crosses the gradient button on first appearance.
7. **Numbers** (tokens, characters) count up smoothly when they change.
8. **Thumbnails:** spring reordering, and a gentle scale on press. Removing one collapses its slot smoothly.
9. **Chips and segmented control:** a sliding active indicator (shared `layoutId`).
10. **Bottom sheets:** spring in, drag to dismiss with velocity, and a dimmed, blurred backdrop.
11. **Toasts/snackbars:** slide up from above the action bar, with an Undo action when relevant.
12. **Skeletons** with a subtle shimmer while the language model loads.
13. **Press feedback** on every tappable element: scale 0.97 plus a brightness change. No default grey tap highlight.
14. **Reduced motion:** if `prefers-reduced-motion` is set, turn off the background drift, the scan sweep, the shine and the staggers, and use simple fades.

### 8.5 UX rules
- Primary actions sit in the bottom thumb zone, and the app works one-handed.
- **No blocking modals.** Use sheets, inline states and toasts.
- Every destructive action has **Undo**.
- Empty states explain what to do.
- Always show what's happening: per-image state, overall progress, the detected type.
- Never lose work: the batch is persisted (9.4), and **Show original** is always available.
- Fast first paint: lazy-load Tesseract when the first image arrives, and preload it on idle after the first paint.

---

## 9. iPhone (iOS Safari and Home Screen)

### 9.1 Basics
- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`.
- Padding with `env(safe-area-inset-*)`, height `100dvh`.
- 16px minimum font in inputs and text areas, so iOS doesn't auto-zoom.
- Tap targets of at least 44×44px. `touch-action: manipulation`, and no tap highlight.
- When results arrive, scroll the result into view smoothly. Don't auto-focus the text area (that would open the keyboard).

### 9.2 Memory
- Downscale to 2500px (3.3), one worker, sequential processing, release bitmaps and URLs. A batch of 20 iPhone screenshots must not crash Safari.

### 9.3 Clipboard and share
- Copy must be called directly in the tap handler (6.4). Paste image uses `clipboard.read()` behind a button. Share uses the Web Share API when it's available.
- All of these need **HTTPS**, which Netlify provides.

### 9.4 Keep working: wake lock, backgrounding, persistence
- **Screen Wake Lock** (`navigator.wakeLock.request('screen')`) while a batch is processing, released when done. It works in iOS Safari 16.4+ and, since iOS 18.4, in Home Screen apps too. Re-acquire it on `visibilitychange` when the app becomes visible again. If it isn't available, show `status.keepOpen` while processing.
- **Backgrounding:** iOS suspends a page in the background. On `visibilitychange` → visible, check the worker. If it died, recreate it and **resume from the first unfinished image** (`status.resumed`).
- **Persistence:** store the current batch (image blobs, per-image OCR results, order, type, settings) in IndexedDB as it progresses, and clear it on Start over. If iOS reloads the page, the batch and results are restored. A stored batch is **deleted automatically after 24 hours**, so private screenshots don't stay on the phone.

### 9.5 Add to Home Screen
- `public/manifest.webmanifest`: `name: "Distill – Screenshots to Text"`, `short_name: "Distill"`, `display: "standalone"`, `background_color` and `theme_color` of `#0B0D12`, and 192 and 512 icons.
- `<link rel="apple-touch-icon" href="/icons/icon-180.png">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`, `<meta name="theme-color" content="#0B0D12">`.
- **Icons are ready in this bundle's `icons/` folder:** `distill.svg` (source; also used as the favicon), `icon-180.png` (iPhone Home Screen, opaque, no transparency), `icon-192.png`, `icon-512.png`, `icon-1024.png`. Copy them to `public/icons/` as they are. The design is a violet→teal droplet with three "text lines" inside, on `#0B0D12`. iOS rounds the corners itself, so the PNGs are full-bleed squares. Use the same droplet (without the background) as the in-app logo mark.
- Splash and loading screen: the droplet mark gently "fills" from bottom to top while the language model loads, as a quiet branded loading state.
- No service worker and no offline mode (there's always internet).

---

## 10. Errors, Accessibility and Security

### 10.1 Errors (keys in `error.*`)
- Not an image, too large, too many images, engine failed to load (with Retry), OCR failed on one image (a ⚠ on its thumbnail, Retry, and the rest continue), copy failed, nothing to paste.
- A new batch started during processing cancels the old job cleanly. There are never parallel jobs.

### 10.2 Accessibility
- `<html lang dir>` stays in sync with the UI language. Every control has a translated label.
- Full keyboard support on desktop, including reordering with ◀ ▶ buttons, and a visible focus ring (accent).
- Progress uses `role="progressbar"`. Toasts are announced with `aria-live="polite"`.
- Contrast meets WCAG AA. Reduced motion is respected (8.4).

---

### 10.3 Security and Privacy
**Principle: screenshots and text never leave the phone.** OCR runs on the device. There's no backend, no account, no analytics, and no third-party requests.

**No external code at runtime (self-hosting)**
- Tesseract's worker script, core WASM files and the `heb` and `eng` language data are copied into the build at build time, from `node_modules` (`tesseract.js`, `tesseract.js-core`, and the language data packages, or the `tessdata_best` files if Phase 1 chose them). Use a small build step (e.g. `vite-plugin-static-copy` or a `prebuild` script) into `public/tesseract/` → served from `/tesseract/`.
- Point Tesseract to them with its path options (worker, core and language paths, per the installed version's API). If the library creates its worker from a `blob:` URL by default, prefer loading the worker script from `/tesseract/` when the API allows it.
- The fonts are bundled through `@fontsource/rubik`. No Google Fonts or other CDNs.
- Result: **the app talks only to its own origin.**

**Security headers (Netlify)**
Add them in `netlify.toml`:
```toml
[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    Referrer-Policy = "no-referrer"
    X-Content-Type-Options = "nosniff"
    Permissions-Policy = "microphone=(), geolocation=(), payment=(), usb=()"

[[headers]]
  for = "/tesseract/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"
```
- `connect-src 'self'` means that even if something malicious ran in the page, it **couldn't send data anywhere.**
- `style-src 'unsafe-inline'` is needed by Emotion (MUI's styling engine). `worker-src blob:` is only for the case where Tesseract needs a blob worker; remove it if the worker loads from `/tesseract/`.
- Test the CSP with `npm run build && npx vite preview` with the same headers, or on Netlify itself. Fix any violation by **narrowing**, never by adding `*` or `unsafe-eval`. Document the final CSP in the README.
- Put the version folder in the path (e.g. `/tesseract/v{version}/`), so the immutable cache never serves stale files after an upgrade.

**Data stored on the phone**
- IndexedDB holds only: the last 5 history entries (text only), the current batch (deleted on Start over or after 24 hours), the settings, and Tesseract's cached language data.
- Settings → **Delete all data**: a two-step button (tap, then confirm inline, "Tap again to delete everything"). It clears IndexedDB, localStorage, Cache Storage and the in-memory state, terminates the worker, and shows `toast.allDeleted`. This is the one action without Undo, so it's the one that asks for confirmation.
- Settings → `historyEnabled` toggle (see 6.6).

**Supply chain**
- Exact versions and a committed lockfile (2.1). Netlify builds with `npm ci`.
- Run `npm audit` at the end of every phase. Fix high and critical issues, or explain them in the README.
- Use only well-known, maintained packages. Don't add a dependency for something a few lines of code can do.

**Good to know (put this in the README, not in the app)**
- Text copied on the iPhone may sync to the user's other Apple devices through Universal Clipboard. That's normal iOS behaviour.
- iOS encrypts the phone's storage, including IndexedDB, when the phone is locked.

## 11. Optional: iOS Shortcut Companion (Phase 5)

iOS Shortcuts has an **Extract Text from Image** action that uses Apple's on-device Live Text. It may be more accurate than Tesseract. **Check how well it handles Hebrew on the user's iPhone before relying on it.**
- In the README, document a Shortcut: **Select Photos** (multiple) → **Repeat with Each** → **Extract Text from Image** → **Combine Text** (new lines) → **Copy to Clipboard** → **Open URLs** `https://<site>/?from=shortcut`.
- The app, opened with `?from=shortcut`, shows a large **Paste text from Shortcut** button (`upload.pasteText`). Reading the clipboard needs a tap on iOS.
- **Text-only pipeline:** the same noise filter, de-duplication (line text only, no positions), type detection and formats. Without bboxes, join wrapped lines with a heuristic: join unless the line ends with `.`, `:`, `?`, `!`, or the next line ends with `:` or starts with a bullet, a header or a date pattern. Only in posts and jobs: every chat line stays on its own. Chat headers are still detected by the regex.

---

## 12. Deploying to Netlify (once, free)

- `netlify.toml`:
  ```toml
  [build]
    command = "npm ci && npm run build"
    publish = "dist"
  ```
  plus the `[[headers]]` blocks from 10.3. **Headers only work when Netlify reads `netlify.toml`**. With a drag-and-drop deploy of `dist`, put the same rules in a `dist/_headers` file instead (generate it from `public/_headers`), so the security headers are applied either way.
- The simplest one-time deploy: `npm run build`, then drag the `dist` folder onto **app.netlify.com/drop**. Connecting a GitHub repo also works.
- The free plan has a monthly credit allowance. A single production deploy and personal use fit comfortably. The OCR files (Tesseract core and language data, a few MB) are served by Netlify too, but they're cached in the browser with long-lived headers (10.3), so they're downloaded about once per device.
- Netlify gives HTTPS automatically, which the iPhone needs for clipboard and share.
- **Run locally with `npm start`.** `package.json` scripts:
  ```json
  "start": "vite --host --open",
  "dev": "vite",
  "build": "tsc -b && vite build",
  "preview": "vite preview --host",
  "test": "vitest run --reporter=dot",
  "fixtures:ocr": "tsx scripts/fixtures-ocr.ts"
  ```
  - After a one-time `npm install`, `npm start` opens the app in the browser, and also prints a **Network URL** for opening it on the iPhone over the same Wi-Fi.
  - The self-hosted Tesseract files must also be served in dev (the copy step works for `npm start`, not only for `build`).
  - On the iPhone over plain `http://` on the local network, the clipboard and share APIs are blocked (they need HTTPS). Add an optional `npm run start:https` that uses `@vitejs/plugin-basic-ssl` (a self-signed certificate; iOS asks to accept it once) for testing those on a real phone. Desktop `localhost` works without it.
- Put a short README in the repo: how to run (`npm install` once, then `npm start`; also `npm test`, `npm run fixtures:ocr`, `npm run start:https`), how to deploy, and how to set up the Shortcut (section 11).

---

## 13. Testing and Acceptance

### 13.1 Automated (Vitest)
- `npm run fixtures:ocr` generates `fixtures/ocr/*.json` once (Tesseract.js runs in Node).
- `npm test` runs the pure pipeline on that JSON and compares the result with `fixtures/expected/*.txt`:
  - Normalize before comparing: trim lines, ignore blank-line differences.
  - **Structure must match exactly:** order, line count, speakers, bullets, and the absence of noise.
  - **Characters may differ slightly** (OCR typos): line similarity ≥ 95%.
  - The job fixture is fed in **reverse order** (`IMG_3543 … IMG_3537`).
- Unit tests for: bidi reordering, the header regex, hyphen joins, overlap detection, sticky detection, the truncated-preview dedupe, lean mode and the token estimate.

### 13.2 Acceptance checklist
- [x] Chat fixtures = `chat-he.txt` and `chat-he-2.txt` (speakers, `Me`, intentional breaks, no times, receipts, top bar or composer).
- [x] Post fixture = `post-he.txt` (author line, bullets, link fixed, no social context, degree, age, Follow, `הצג תרגום`, hashtags, image text or tab bar).
- [x] Job fixture, reversed input = `job.txt`; in lean mode = `job-lean.txt`. Every line exactly once, contacts kept, alert and Premium dropped, sticky buttons and bars gone.
- [x] Mixed Hebrew/English lines are in the correct logical order.
- [x] Dark-mode screenshots are recognized about as well as light ones.
- [ ] Copy / Copy for Claude works on an iPhone over HTTPS, with the animation. *(Verified in desktop Chrome; needs the iPhone.)*
- [x] Batch: reorder, remove + Undo, and add more all update the result without re-running OCR.
- [ ] 20 iPhone screenshots process without a crash. The screen stays awake. Leaving the app and coming back resumes. A reload restores the batch. *(Verified in desktop Chrome with a simulated worker kill; needs the iPhone.)*
- [x] History keeps the last 5 results. Open, copy, and delete + Undo all work. Turning history off deletes it.
- [ ] **Security:** the deployed site loads nothing from any other origin (check the Network tab), the CSP from 10.3 is active with no violations in the console, `npm audit` shows no high or critical issues, and "Delete all data" leaves IndexedDB, localStorage and caches empty. *(Verified on the built `dist/` with its `_headers`; repeat on the deployed site.)*
- [x] The language toggle switches all UI text and mirrors the layout instantly. The result text is unaffected.
- [ ] Animations are smooth on iPhone. Reduced motion is respected. *(Verified in desktop Chrome; needs the iPhone.)*
- [ ] Add to Home Screen shows the icon and opens full-screen.
- [x] Lighthouse (mobile): Performance ≥ 90, Accessibility ≥ 95.
- [ ] Deployed to Netlify. No console errors.

---

## 14. Out of Scope
- Handwriting, PDFs, non-LinkedIn layouts (they'll still work through the generic pipeline, just without special formatting).
- Offline mode, service worker, accounts, cloud sync, sending to Claude automatically.
- UI languages beyond Hebrew and English (the i18n setup makes adding one easy).

> **Accuracy note:** Tesseract does best on clean screenshots, and that's exactly our input. If Phase 1 shows it isn't good enough for Hebrew, the Shortcut companion (section 11) is the free fallback that uses Apple's own OCR.
