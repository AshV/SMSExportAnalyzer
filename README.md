# SMS Export Analyzer

A privacy-first, zero-dependency local web app for viewing, searching, annotating, and analyzing SMS CSV exports (such as those produced by the Android **SMS Exporter** app).

All parsing, search, analytics, and report generation run **100% locally in your browser**. No data is uploaded to any server, and there are no external CDN or package dependencies.

## Quick Start

- **Option 1 (simplest):** Double-click `index.html` to open it in any modern browser, then drop your `.csv` file onto the window (or click **Load Sanitized Demo** to explore with fictional sample data).
- **Option 2 (local server):**
  ```bash
  python3 -m http.server 8000
  ```
  Then visit `http://localhost:8000`.

## Key Features

- **SMS Exporter CSV Parsing (`src/parser.js`)**
  - Handles preamble metadata lines (export timestamp, app name, URL), UTF-8 BOM, CRLF/LF line endings, reordered columns, and RFC-4180 multiline quoted messages with embedded blank lines and escaped quotes (`""`).
  - Preserves Unicode contact names/emojis and verbatim source text, tracking exact CSV line numbers for auditability.
  - Normalizes equivalent phone number formats (e.g., `91…` and `+91…`, or unambiguous 10-digit vs `+91` numbers) into a single thread while keeping the raw phone value visible in the inspector and exports.
  - Detects and separates **carrier missed-call alert SMS** (Jio, Airtel, Vi, BSNL — including singular `"a missed call"` alerts) so they render as distinct alert cards and do not skew word counts or message statistics, without misclassifying embedded `SPAM` warning banners inside user messages.
  - Multi-file **Import & Merge** with automatic deduplication.
  - Computes a **SHA-256 checksum** of loaded file(s) locally (with a built-in pure-JS fallback when Web Crypto is unavailable).

- **Conversation Viewer & Forensic Table**
  - Chronological chat bubble stream grouped by date dividers and conversation sessions (highlighting bursts, one-sided runs, and late-night sessions), backed by **variable-height virtual scrolling** with an always-visible full-length scrollbar, live viewport range readout, and instant `Top ↑` / `End ↓` / `Jump to date` navigation.
  - Toggleable **Compact Table View** for scanning and printing.
  - Full-text search (plain text, `"exact phrase"`, or Regex `.*`), plus filters for Contact, Direction, Kind (`Text only`, `Carrier alerts`, `Contains links`, `Multiline`), Time-of-day, Year/Month/Date range, Signal categories, and Bookmarked items. On phones, filters collapse into a compact **Filters** drawer with horizontally swipeable signal pills and **Sync / Auto-hide on scroll** (enabled by default on mobile, toggleable anytime).
  - Right-side **Message Inspector** showing verbatim content, source file/line, gap from previous message, matched rule terms, extracted entities, **Bookmarks**, **Custom Tags**, and **Private Notes** (persisted locally in `localStorage` keyed by the file's SHA-256 hash).

- **Interactive Analytics (`src/analyzer.js` & `src/charts.js`)**
  - KPIs: total records, text vs carrier alerts, received/sent split, total missed calls, active days & streak, late-night share, rapid-fire bursts (including possible queued/batch delivery detection), longest silence gap, and median reply latency.
  - Clickable SVG charts: **Daily Activity Timeline**, **Hourly Distribution**, **7×24 Heatmap**, **Thematic Signal Breakdown**, and **Message Length Distribution**.
  - **Signals by Direction (`Received` vs `Sent`)**: compares unique messages and per-side rates (`%` of each side's own text messages) across Profanity, Slurs, Abuse, Threats, and other categories — plus directional `R / S` splits in **Thematic Signal Matches**, **Contact Breakdown**, and **Burst Explorer**, with one-click filtering to inspect verbatim context.
  - **9 editable thematic signal categories** (`Profanity / Explicit`, `Slurs & Dehumanizing`, `Personal Abuse / Insults`, `Threat / Harm / Curses`, `Legal / Police`, `Money / Assets`, `Trust / Accusation`, `Family / Personal`, `Calm / Constructive`) covering English, Hinglish, and common spelling variants symmetrically across both `Received` and `Sent` messages.
  - **English + Hinglish (Romanized Hindi) + Devanagari Hindi** tokenization, stopword filtering, top words, and repeated 2-word phrases.
  - Contact breakdown, burst list, silence gap list, and clickable conversation sessions table.

- **Dedicated Burst Explorer (`Bursts` tab)**
  - Lists every detected rapid-fire burst across the whole conversation alongside an interactive **Burst Timeline Map** (Date × Hour shaded by your configured time-of-day windows).
  - Filter bursts by contact, time window (`Late Night` / `Morning` / `Afternoon` / `Evening`), pattern (`Batch / queued?`, `One-sided`, `Two-sided`), or matched signal category, sort chronologically/newest/largest/fastest, and tune `Min msgs` / `Gap sec` sensitivity live.
  - Built-in **Burst Reader** with `← Prev` / `Next →` navigation, per-message `+Δs` pacing badges, toggleable surrounding context (`±3 msgs`), one-click copy/HTML export of just that burst, and jump-to-timeline buttons.

- **Extractors & Privacy/Export Tools**
  - Dedicated extractor tabs for **Links/URLs**, **Carrier Missed Calls**, **Burst Mode Windows**, **Amounts & Legal Refs**, **Phone #s in Text**, **Bookmarked & Notes**, and **Multiline / Long messages**.
  - **Display Redaction (Privacy menu):** optionally mask phone numbers, contact names, or profanity/slurs/insults (all `maskable` categories) on screen and in exported reports without altering original CSV text.
  - Exports filtered or bookmarked messages to **Standalone HTML Report**, **CSV (UTF-8 BOM with tags/notes)**, **Structured JSON**, or **Print / Save as PDF**.

## Keyboard Shortcuts

- `/` or `Cmd/Ctrl + K`: Focus search
- `1`–`5`: Switch tabs (Conversation / Bursts / Analytics / Extractors / Settings)
- `[` / `]`: Previous / Next burst inside **Burst Explorer**
- `J` / `K`: Next / Previous message in **Conversation**
- `B`: Bookmark selected message
- `Esc`: Close inspector / open menus

## Running Tests

```bash
node tests/test_parser_analyzer.js
```

## Privacy Note

Personal `.csv` exports are ignored by `.gitignore` (only the fictional `examples/demo_sms_export.csv` is tracked).
