# LocalScan Agreement Builder · Technical documentation / Documentación técnica

> Private, in-browser OCR that turns IDs, cards and screenshots into a ready-to-sign payment agreement.  
> *OCR privado en el navegador que convierte identificaciones, tarjetas y capturas en un acuerdo de pago listo para firmar.*

🇬🇧 [English](#english) · 🇪🇸 [Español](#español)

The whole app is a single file, `index.html`. This document explains how it works and why.
Toda la app es un solo archivo, `index.html`. Este documento explica cómo funciona y por qué.

---

# English

- [1. Problem and solution](#1-problem-and-solution)
- [2. Architecture](#2-architecture)
- [3. Data capture pipeline](#3-data-capture-pipeline)
- [4. Reading engines](#4-reading-engines)
- [5. Image preprocessing](#5-image-preprocessing)
- [6. Fusion, validation and arbiters](#6-fusion-validation-and-arbiters)
- [7. OCR benchmark](#7-ocr-benchmark)
- [8. Privacy and security](#8-privacy-and-security)
- [9. Payment schedule module](#9-payment-schedule-module)
- [10. Deployment and operations](#10-deployment-and-operations)
- [11. Lessons learned](#11-lessons-learned)
- [12. Glossary of key terms](#12-glossary-of-key-terms)

## 1. Problem and solution


### Context

A small business that sells on installment plans has to fill in a two-page form for every deal: a payment agreement and a card charge authorization with its installment schedule. The data comes from three sources:

1. **The customer's ID document**: driver's licenses from several US states (with and without a PDF417 barcode), passports from several countries (TD3 MRZ), work permits (TD1 MRZ) and consular IDs.
2. **A debit or credit card**: front and back, from any bank or credit union, with printed, embossed or engraved digits on metal cards.
3. **The customer's profile in the business CRM**: screenshots (two different views: summary card and edit form) with name, phones, email, address and monthly amount.

### How documents arrive (the real problem)

- **Duplex scanner PDFs**: page 1 = front, page 2 = back. The scanner stores the front with `/Rotate 180` in the PDF, and sometimes the back is rotated **without** that flag.
- **Phone photos**: tilted, with glare, shadows and background.
- **Screenshots** at any zoom level (67% to 300%): text from ~7 px to ~40 px tall.
- Dark cards with light ink, metal cards with almost invisible engraved digits, CVVs printed in italics or unlabeled inside the signature panel.
- IDs with colored guilloche patterns behind the text, many without a barcode.

### Constraints

| Constraint | Technical consequence |
|---|---|
| Personal and card data | **Nothing** leaves the machine: local OCR, no cloud API. |
| Nothing may be stored | No browser storage (local, session, IndexedDB), no cookies, no `fetch`, no `XMLHttpRequest`. Images only in RAM and destroyed when done. |
| Non-technical user | Double-click to start; 3-step interface; explicit confirmation before applying data. |
| Modest machines, sometimes offline | Everything in the browser (WebAssembly, single thread), engines in a local folder. |
| Exact printing | Output on 2 US Letter sheets. |
| Costly mistakes | One misread card digit means a failed charge: mathematical validation + human checklist. |

### Functional requirements

- Read IDs, cards and CRM profiles from PDF, photo, webcam, clipboard (Ctrl+V) or a USB PDF417 reader.
- Auto-fill: buyer, phone, ZIP code, bank, card number, expiry, CVV, cardholder.
- Generate the installment schedule following the business rules and export a row ready to paste into Excel.
- Print the 2-page form.

### Chosen approach

1. **A single HTML page, no build.** It can be opened from a minimal local server or uploaded to any static host. No npm dependencies in production.
2. **Local multi-engine OCR.** No open-source engine is always right; two engines with different architectures (Tesseract's LSTM and PaddleOCR's DB detector + SVTR/CTC recognizer) fail in different places, so combining them is more robust than either alone.
3. **Domain knowledge as the arbiter.** Luhn, per-network lengths, MRZ check digits, US phone formats, ZIP codes, a lexicon of common names and character confusion maps decide between conflicting readings.
4. **Human in the loop.** The "Apply" button stays disabled until the user confirms every field. The app shows ⚠ when a value was inferred rather than read.
5. **Measure before changing.** A reproducible synthetic benchmark and a private matrix of real documents at many sizes. No change is accepted if the score drops.

### Results

| Metric | Start | Final |
|---|---|---|
| Synthetic benchmark (111 documents, 285 fields) | 73.3% | **96.8%** |
| Correct card number | 44/48 | **48/48** |
| Cardholder | 1/36 | **36/36** |
| CVV | 11/21 | **21/21** |
| Name on ID documents | 33/48 | **48/48** |
| Real matrix (25 docs × 179 size variants) | 84.9% | **100% (577/577)** |
| Wrong card numbers flagged as valid | — | **0** |

Typical times on an ordinary laptop: CRM profile ~5.6 s, ID document ~6.7 s, card front and back ~18 s.

## 2. Architecture


### Overview

```mermaid
flowchart LR
    subgraph Input
        A1[Scanned PDF]
        A2[Photo / webcam]
        A3[Screenshot<br/>Ctrl+V]
        A4[Copied text]
        A5[USB PDF417 reader]
    end
    subgraph Browser["Browser (all in RAM)"]
        B[Input normalization<br/>PDF → images + rotation]
        C[Canvas preprocessing<br/>filters, rotation, deskew]
        D{Engines}
        D1[Tesseract.js<br/>LSTM WASM]
        D2[PaddleOCR<br/>det + rec ONNX]
        D3[ZXing WASM<br/>PDF417]
        E[Pure parsers<br/>ID · card · CRM]
        F[Fusion and arbiters<br/>voting, Luhn, MRZ]
        G[Human review<br/>mandatory checklist]
        H[Form + schedule]
    end
    I[2-sheet print]
    J[TSV row for Excel]
    A1 & A2 & A3 & A4 & A5 --> B --> C --> D
    D --> D1 & D2 & D3 --> E --> F --> G --> H
    H --> I & J
    G -. memory wipe .-> X[(nothing persists)]
```

### One file

The whole app is **`index.html`** (~415 KB): styles, markup, pure logic, UI layer and language layer, with PaddleOCR's Latin character map embedded so it never needs `fetch`. Nothing else is required to run it: the OCR engines are loaded on demand, at pinned versions, from a CDN.

Everything else lives in `extras/` and is optional: local copies of the engines (`extras/motores/`, ~46 MB) for **offline** reading, a dependency-free local server, the unit tests and the OCR benchmark; see [section 10](#10-deployment-and-operations).

### Three scripts, three layers

#### 1. Pure logic core (no DOM)

A self-contained module that never touches `document` or `window`. It is loaded in the browser **and** in Node (via `new Function`) for unit tests. It exports, among others:

- Money and dates: integer-cent arithmetic, local ISO dates without `new Date('YYYY-MM-DD')` (avoids the UTC off-by-one-day bug).
- ID documents: `parseAAMVA` (PDF417), `parseMRZ`, `validateMRZ`, `parseIDText`, `mergeIdResults`, `segmentMrzNameField`, `reconcileMrzName`.
- Cards: `parseCardText`, `isValidLuhn`, `isPlausiblePan`, `detectCardNetwork`, `detectBank`, `reconcileCardNumbers`, `fuseCardNumberEngines`, `alignHolderWithReread`, `mergeCardResults`.
- CRM profiles: `parseClientText`, `voteClientResults`, `fuseStrings`, `mergeClientResults`, `pickFullerName`, `tidyAddressPunct`, `formatUsPhone`.
- PDF: `extractEmbeddedJpegsFromPdf`, `extractPdfPageRotations`.
- Business: `buildPaymentPlan`, `splitEvenInstallments`, `generateSchedule`, `buildExcelTsvRow`.

**Rule:** any new function that does not need the DOM goes here and is exported, so it can be tested.

#### 2. UI layer

An `els` object with references to every element (a "DOM integrity" test checks that each `els.x` exists in the HTML), app state (`state`), scanner state (`scannerState`), the reference viewer, schedule rendering, the capture modal and event wiring.

#### 3. Language layer (i18n)

A third `<script>` at the end makes the UI bilingual without touching the logic: strings are written in Spanish and, in English mode, a dictionary of exact strings plus a phrase list translates text nodes and the `placeholder`, `title` and `aria-label` attributes. A `MutationObserver` also translates messages the app produces while working (OCR progress, warnings, summaries). The language comes from `?lang=en|es` or the browser, and the EN / ES button switches it live. The preference is not saved (zero-persistence rule). Customer data is never run through risky short-word replacements.

### How to navigate the code

Because the entire application lives inside `index.html`, read it in this order:

1. `<style>` — layout (sidebar + two US Letter sheets), scanner modal and `@media print` rules.
2. Markup (`<body>`) — 3-step sidebar, `<form>` with the 2 printable sheets, `#scannerModal` and scratch canvases.
3. **Script 1 (pure logic)** — self-contained module with no DOM access; every exported function can be exercised directly from Node via `extras/qa-tests.js`.
4. **Script 2 (UI layer)** — DOM element map (`els`), app state, PDF/image preprocessing, dual-engine orchestration and event wiring.
5. **Script 3 (i18n layer)** — dictionary-based EN/ES translation layer.

After any change, run `node --test extras/qa-tests.js` to confirm all 60 tests pass (including static privacy and DOM-integrity checks).

### Capture flow

```mermaid
sequenceDiagram
    participant U as User
    participant M as Capture modal
    participant P as Preprocessing
    participant T as Tesseract
    participant O as PaddleOCR
    participant L as Pure logic
    U->>M: drops PDF / pastes screenshot
    M->>M: PDF → embedded JPEGs + /Rotate
    M->>O: full-page reading (det+rec)
    M->>P: filter for the document type
    P->>T: passes with different filters and PSM
    T-->>L: text + per-word boxes
    O-->>L: text + boxes + per-character confidence
    L->>L: parsers → candidates per field
    L->>O: targeted re-read of doubtful areas
    L->>L: fusion, Luhn / MRZ, arbiters
    L-->>M: result + ⚠ warnings
    M->>U: per-field checklist
    U->>M: confirms
    M->>M: applies to the form and wipes images
```

### Engine loading

A `MOTORES` table in the code pins the exact version of each engine and `MOTORES_SRC` defines two origins per engine: `local` (`motores/` folder) and `cdn` (same version on jsDelivr). `conMotor(name, attempt)` tries local first, then the CDN, and remembers which origin worked. From `file://` it goes straight to the CDN because browsers do not allow workers or WebAssembly from disk; with no internet the error message explains that offline reading needs the `motores/` folder served over HTTP. Details in [section 4](#4-reading-engines).

Heavy engines (PaddleOCR) are loaded **on demand** and warmed up when the capture modal opens. If an engine fails to load, the pipeline continues with the ones that did: PaddleOCR down → Tesseract only; no engines → manual entry, native JPEG extractor and USB reader still work.

### Interface

A sidebar in three steps (Customer → Installments → Review) with three large buttons to scan a profile, an ID and a card. Each tab turns green when its step is complete. Rarely used settings live in a collapsible panel. Everything that is not the form carries `.no-print`.

### Architecture decisions

| Decision | Rejected alternative | Reason |
|---|---|---|
| A single HTML file, no build | SPA with framework and bundler | Non-technical user, deployment = copying files, no toolchain to maintain. |
| In-browser OCR | Cloud OCR API | Card and ID data; compliance and trust. |
| Two OCR engines | A single, better-tuned one | They fail in different places; fusion beats each one. |
| ONNX Runtime CPU-only, 1 thread | WebGPU / multi-thread | Avoids the 22 MB bundle and needs no COOP/COEP headers. |
| Separate pure logic | Everything mixed with the DOM | Allows unit tests in Node without a browser. |
| Embedded PaddleOCR character map | Downloading it with `fetch` | Keeps the zero-network rule in the app logic. |
| DOM-level translation layer | Rewriting every message with `t()` keys | Bilingual UI without touching (or risking) the OCR logic. |

## 3. Data capture pipeline


This is the heart of the project. The goal: given any file (PDF, photo, screenshot) of an **ID document**, a **payment card** or a **CRM profile**, return structured fields with the highest possible accuracy and honestly flag what is not certain.

### Stages

```mermaid
flowchart TB
    IN[File / webcam / clipboard / USB] --> N1
    subgraph N["1 · Normalization"]
        N1[PDF?] -->|yes| N2[Extract embedded /DCTDecode JPEGs<br/>+ apply per-page /Rotate]
        N2 -->|fails| N3[PDF.js render to canvas]
        N1 -->|no| N4[Decode image]
    end
    N2 & N3 & N4 --> O1
    subgraph O["2 · Orientation and geometry"]
        O1[Score orientation<br/>0° / 180° / 90° / 270°] --> O2[Deskew ±12°<br/>projection profile]
    end
    O2 --> P
    subgraph P["3 · Multi-engine reading"]
        P0[ZXing PDF417]
        P1[PaddleOCR full page]
        P2[Tesseract × N passes<br/>filters + PSM]
    end
    P --> Q
    subgraph Q["4 · Interpretation"]
        Q1[Per-document parsers] --> Q2[Targeted re-read<br/>of doubtful areas]
    end
    Q --> R
    subgraph R["5 · Decision"]
        R1[Fusion across engines and passes] --> R2[Validation: Luhn, MRZ,<br/>formats, lexicon]
        R2 --> R3[⚠ warnings for review]
    end
    R --> S[Human checklist → form → wipe]
```

### 1 · Input normalization

#### Scanner PDFs without PDF.js

Most scanner PDFs contain one JPEG per page. Instead of rendering the PDF (slow and lossy), `extractEmbeddedJpegsFromPdf` walks the PDF bytes in pure JS, finds streams with the `/DCTDecode` filter and extracts the original JPEGs **at full resolution**. `extractPdfPageRotations` reads each page's `/Rotate` and applies it.

> **Lesson:** without applying `/Rotate`, OCR on the front of scanned IDs returned garbage. The scanner stores the front rotated 180° and only says so in the page dictionary.

If the PDF is vector-based or the extractor fails, **PDF.js** (`getDocument({ data, isEvalSupported: false, enableXfa: false })`) renders each page to a canvas. Last resort: show the PDF in an `<iframe>` with a Blob URL so the user can see it and type the data.

#### Other inputs

- **Clipboard**: Ctrl+V of an image or text anywhere on the page (text copied from the CRM goes straight to the parser, no OCR).
- **Webcam**: WebRTC, one frame captured to canvas.
- **USB PDF417 reader**: the reader "types" the AAMVA payload into a hidden field; `parseAAMVA` processes it.
- **Several files at once** (drag or select): processed in order and merged (front + back, or two CRM views).

### 2 · Orientation and geometry

- **Orientation score**: a quick pass is scored (`cardScore` for cards: is there a plausible 13–19 digit number? an expiry? network/bank words?). If the score is low, 180° is tried; if still weak or the image is portrait, 90° and 270°.
- **Deskew** (`estimateSkewDeg`): horizontal projection profile of the binarized image at angles from −12° to +12°; the angle with the highest profile variance (sharpest text lines) wins.

### 3 · Multi-engine reading

#### ZXing (barcodes)
For IDs the back PDF417 is tried first. If present, `parseAAMVA` gives name, address, date of birth and ZIP with near-total certainty. Many documents have none, so OCR is the main path.

#### PaddleOCR full page
DB detector (PP-OCRv4 det) + recognizer (PP-OCRv4 rec) on ONNX Runtime Web. It returns text, boxes and **per-character confidence**, which tells us *where* it is unsure. It is the first pass on CRM profiles and IDs, and a contrasting pass on cards.

#### Tesseract.js in several passes
Each pass combines an **image filter**, a **scale** and a **page segmentation mode (PSM)**. Passes depend on the document type (see below). Tesseract provides per-word boxes used to locate areas to re-read.

### 4 · Pipelines per document type

#### 4.1 Payment cards

| Step | Detail |
|---|---|
| Pass 1 | `white_ink` (RGB minimum channel) if the card is dark, `enhance` if light. |
| Pass 2 | The opposite filter, or `white_auto` (auto levels median→p95) for faint engraved digits. |
| Orientation | Auto 180°, then 90/270° if still weak; deskew. |
| Sparse pass | High resolution + PSM 11 when the number or expiry is missing (digits printed in 4 separate boxes). |
| Adaptive pass | Bradley local threshold for glare and shadows. |
| PaddleOCR page | On the chosen orientation (and on the original one if a rotated one won with little evidence). |
| Digit re-read | `rereadDigitGroups`: each word with digits is cropped, scaled to 48/64/80 px tall and re-read alone (digits only, PSM 7) with 6 binarizations; PaddleOCR re-reads it too. |
| CVV | Regex with label (before/after/below), crop next to the label with Otsu in both polarities and ±10° rotation, a 3–4 digit line near "Authorized Signature" when there is no label. |
| Cardholder | Line located by an anchor word, re-read with PaddleOCR; letter-by-letter correction (`alignHolderWithReread`). Lines with LLC/INC/CORP are not the cardholder. |
| Bank | Keywords + BIN prefixes + product names; generic fallback "<Name> Federal Credit Union". |
| Decision | `reconcileCardNumbers` + `fuseCardNumberEngines` + Luhn (see [section 6](#6-fusion-validation-and-arbiters)). |

#### 4.2 ID documents

| Step | Detail |
|---|---|
| PDF417 | ZXing; if there is a barcode, it wins. |
| PaddleOCR page | Max side 1600 px. If it yields a good-quality name of ≥2 words and a ZIP (or a verified MRZ), one Tesseract control pass is enough. |
| Data zone | Crop x 27–96%, y 14–86% (where data sits on most layouts) with the `dark_ink` filter that removes colored guilloches. |
| MRZ | Gray pass; `validateMRZ` checks ICAO 9303 check digits (TD3 passports, TD1 cards); `cleanMrzNoise` turns misread filler (K/L/S/C/E/X) into `<`. |
| Name from MRZ | `segmentMrzNameField` splits the name line using words from the visual zone; `reconcileMrzName` fixes letters. Such a name is "verified" and never replaced by guesses. |
| `graystretch` pass | Luminance with 2–98% stretch, scaled to ~2000 px, PSM 6 and 11, when the name or ZIP is missing or the name has < 3 words. |
| Labels | Upper-case runs under "Family name" / "Given names", names on 2 lines, ZIP after a state dash, labels (NATIONALITY, SEX…) excluded. |
| Phone | Labeled (TEL/CEL/PHONE) or US phone-shaped. |
| Decision | `combineIdEngines`: verified MRZ > same letters with more words > fuller name without junk words > PaddleOCR. |

#### 4.3 CRM profiles (screenshots)

The challenge here is **size**: the same profile arrives at 67% zoom (~7 px text) or 300%.

| Step | Detail |
|---|---|
| PaddleOCR page | First pass (weight 1.5). Small images are upscaled to ≥ 640 px. |
| Adaptive zoom | Tesseract's zoom is computed from the **average height of the detected boxes**: `zoom = 36 / height`, clamped to 1.5–6. |
| Tesseract passes | `gray@z`, `gray@1.3z`, `screen@z` (or `invert@z` for dark UIs); weight 0.5 if zoom > 4. |
| Per-field re-read | `paddleClientFieldReads`: name, phone and email boxes re-read with 3 different margins; Tesseract PSM 7 on the email. |
| Parser | `parseClientText`: labeled name or first name-like line; US phones; email; "street, City, ST ZIP" address on 1 or 2 lines; "$X /mo" payment. Tells the label column apart from the value column in the edit form. |
| Fusion | `voteClientResults` + `fuseStrings` + arbiters (name lexicon, email fixed with the name, splicing of truncated readings). |
| Several screenshots | `mergeClientResults` merges summary + edit form; `pickFullerName` keeps the fuller name only if it contains all words of the other. If the new name shares no word, it is **another customer** and starts from scratch. |
| Address | `tidyAddressPunct`: OCR reads commas as periods ("Drive. Springfield"); fixed after full street-type words, respecting abbreviations (St., Ave., Apt.). |

### 5 · Human review

The result is shown in a modal with a multi-page preview (rotate 90°, "re-scan page") and a **mandatory checklist**: ID → name + ZIP; card → number, expiry, CVV, bank/cardholder; CRM → name, phone, ZIP. The "Apply" button stays disabled until everything is ticked (or "Confirm all"). Inferred (not read) values show ⚠.

### 6 · Wipe

On apply or close: canvases set to 0×0, `URL.revokeObjectURL` on every Blob, file inputs emptied, the Tesseract worker terminated (`wipeScannerMemory`). See [section 8](#8-privacy-and-security).

### Known limits

- Text < ~7 px (screenshots below 67% zoom) is not guaranteed.
- A worn digit that **every** pass misreads the same way leaves no signal: "⚠ fails Luhn" remains for review.
- Very small photos (≈450 px wide) of provisional licenses: only part of the name is read; a larger photo is requested.

## 4. Reading engines


Four open-source engines, all running in the browser, with **pinned versions** and an optional local copy.

| Engine | Version | Files (CDN or `extras/motores/`) | Use |
|---|---|---|---|
| Tesseract.js (+ core) | 7.0.0 | `tesseract/tesseract.min.js`, `worker.min.js`, `core/` (3 LSTM variants), `lang/eng.traineddata.gz` | Main OCR, per-word boxes, targeted passes. |
| onnxruntime-web | 1.31.1 | `paddle/ort/ort.wasm.min.js`, `ort-wasm-simd-threaded.{mjs,wasm}` | Runs the PaddleOCR models. |
| PaddleOCR PP-OCRv4 models | `@gutenye/ocr-models` 1.4.2 | `paddle/modelos/ch_PP-OCRv4_det_infer.onnx` (4.7 MB), `ch_PP-OCRv4_rec_infer.onnx` (10.8 MB) | Text detection (DB) and recognition (CTC). |
| PDF.js | 6.5.438 (legacy, ESM) | `pdfjs/pdf.min.mjs`, `pdf.worker.min.mjs` | Renders PDFs with no embedded JPEG. |
| zxing-wasm | 3.1.9 | `zxing/index.js`, `zxing_reader.wasm` | PDF417 (AAMVA) on driver's licenses. |

Total ≈ 46 MB, downloaded on first use (or served from `extras/motores/`). Tesseract.js, tesseract.js-core and PDF.js are Apache-2.0; onnxruntime-web, `@gutenye/ocr-models` and zxing-wasm are MIT.

### Loading with fallback

```js
const MOTORES = {
  tesseract: "7.0.0",
  tesseractCore: "7.0.0",
  tesseractEng: "1.0.0",
  onnxruntime: "1.31.1",
  ocrModels: "1.4.2",
  pdfjs: "6.5.438",
  zxing: "3.1.9"
};
// MOTORES_SRC[name] = { local: "motores/…", cdn: "https://cdn.jsdelivr.net/npm/…@<exact version>/…" }
async function conMotor(name, attempt) {
  for (const origin of originOrder()) {              // local first; on file:// only the CDN
    try { const r = await attempt(MOTORES_SRC[name][origin]); remember(name, origin); return r; }
    catch (e) { /* try the next one */ }
  }
  throw new Error(readableMessage(name));            // "motores/ is missing and there is no internet"
}
```

An automated test checks that the version table exists and that there are **no stray CDN URLs** outside it.

### Tesseract.js

- `createWorker("eng", 1, { workerPath, corePath, langPath, cacheMethod: "none" })` with **absolute** URLs (the worker is created from a blob and cannot resolve relative paths).
- `cacheMethod: "none"`: the language model is not cached in IndexedDB (zero-persistence rule).
- The worker picks the core variant for the browser: `relaxedsimd`, `simd` or basic.
- A single worker is reused during a capture session and terminated on close.
- Per-pass parameters: PSM 6 (block), 7 (single line), 11 (sparse text); `tessedit_char_whitelist` of digits for numeric re-reads.

### PaddleOCR on ONNX Runtime Web

#### Why a second engine
Tesseract (LSTM over segmented lines) struggles with small text, textured backgrounds and look-alike digits (1/7, 0/8, 3/8). PaddleOCR uses a **DB detector** that finds text boxes on any background and a **CTC recognizer** that gives a probability per character. Their errors barely overlap.

#### Configuration
- `ort.wasm.min.js` bundle: CPU/WebAssembly only. Avoids the 22 MB JSEP/WebGPU wasm.
- `ort.env.wasm.numThreads = 1`: no `SharedArrayBuffer`, no COOP/COEP headers, so it works on any host.
- On-demand loading (`ensurePaddleRec`, `ensurePaddleDet`) and warm-up when the modal opens.
- On failure, `paddleState.failed = true` and the pipeline continues with Tesseract only.

#### Detector (`paddleReadPage`)
1. Resize: max side 1280 (1600 for IDs); small images upscaled to ≥ 640; dimensions multiple of 32.
2. ImageNet normalization (per-channel mean/std), NCHW tensor.
3. Probability map → threshold 0.3 → connected components with mean ≥ 0.55 and ≥ 6 px.
4. *Unclip* 1.5 (box expansion as in DBNet) → crop → per-box recognizer (confidence ≥ 0.5) → grouping into rows.
5. Returns `{ text, boxes }`.

#### Recognizer (`paddleRecognizeRegion`)
- Canvas crop → 48 px tall, normalized BGR; automatic inversion on dark backgrounds; `gray` and `sharpen` options.
- **Restricted** CTC decoding to a subset of the dictionary (`PADDLE_DIGITS`, `PADDLE_UPPER`…) depending on the field: inside a card digit group, a letter is impossible.
- Space recovery (`PADDLE_SPACE_RESCUE = 0.08`): if the space probability exceeds the threshold even when it is not the maximum, a space is inserted.
- Returns per-character confidence, used for voting (weight 3 if ≥ 0.95; 2 if ≥ 0.8) and to detect the **doubtful character** (< 0.6), whose alternatives are tested against Luhn.
- From the model's character dictionary (thousands of entries, mostly Chinese characters) only the **index → character map of the Latin symbols** the app needs (digits, letters, punctuation) is embedded in the HTML: nothing is downloaded with `fetch` and CTC ignores the rest.

### PDF.js

- *Legacy* build (compatibility), loaded with dynamic `import()` and a real worker.
- `isEvalSupported: false` and `enableXfa: false`: mitigate **CVE-2024-4367** (arbitrary JS execution through fonts), which affected the 3.x version used earlier.
- Only used when the native JPEG extractor is not enough.

### zxing-wasm

- IIFE reader build + `zxing_reader.wasm`.
- `prepareZXingModule({ overrides: { locateFile }, fireImmediately: true })`: forces immediate loading so a failure shows up before it is needed.
- `parseAAMVA` interprets the AAMVA fields (DCS last name, DAC first name, DAQ number, DAK ZIP…).

### Version policy

1. Exact versions in the code, never ranges.
2. Periodic review of the latest stable releases.
3. An update only ships if the benchmark gives an **equal or better** result. Migrating Tesseract 5 → 7, ORT 1.20 → 1.31, ZXing 2.1 → 3.1 and PDF.js 3.11 → 6.5 produced **field-by-field identical** output on all 111 documents and lowered the median from 5.6 s to 5.2 s.

## 5. Image preprocessing


All filters are applied on a scratch canvas (`drawEnhancedToScratchCanvas`) before the image goes to Tesseract. PaddleOCR receives the image almost untouched (its detector was trained on natural images), apart from automatic inversion and gray/sharpen options.

### Filters

| Filter | Formula / idea | What for |
|---|---|---|
| `dark_ink` | `score = lum + 0.75·sat`, thresholds 75/155 | IDs: removes guilloches and colored backgrounds; keeps only dark, low-saturation ink. |
| `white_ink` | `min(R,G,B)` with fixed thresholds 82/138 | Light ink on dark or red cards (the minimum channel is high only for white pixels). |
| `white_auto` | Auto levels of the minimum channel, from the median to the 95th percentile | Faint gray engraved digits on a blue metal card (minimum channel ~90): `white_ink` erased them. |
| `adaptive` | Bradley local threshold (window mean with an integral image) | Glare and shadows in phone photos. |
| `gray` | Luminance | Screenshots, MRZ. |
| `graystretch` | Luminance with 2–98% stretch, scaled to ~2000 px | Low-contrast IDs. |
| `screen` | Upscaling up to 4.5× + boost of colored text on white | Small CRM screenshots. |
| `invert` | Inversion | Dark UIs. |
| `enhance` | Contrast + sharpening | Light cards. |
| Otsu (on crops) | Optimal global threshold, both polarities | CVV and digit groups. |

Suffixes: `_hi` (high resolution), `@N` (forced scale, e.g. `gray@3`).

### Automatic orientation

- Cards: quick pass → `cardScore` (plausible number, expiry, network/bank words). If `< 6`, OCR of the image rotated 180° and the better one is kept. If still weak, or the image is taller than wide, 90° and 270°.
- IDs: same logic using name quality (`nameQuality`) and the presence of a ZIP or MRZ.

### Deskew

`estimateSkewDeg`: binarize, compute the horizontal projection profile for angles from −12° to +12° and pick the one with maximum variance (aligned text lines produce sharp peaks). The image is only rotated if the angle is significant.

### Targeted crops

- **ID data zone**: x 27–96%, y 14–86%; removes the photo and decorative borders.
- **Digit groups**: each word with digits detected by Tesseract is cropped with a margin, scaled to 48/64/80 px tall and binarized in 6 different ways before being re-read.
- **Cardholder**: the line height is estimated from width per character, because Tesseract's boxes on textured cards come out too tall.
- **CVV**: crop to the right of / below the label, ±10° rotation (CVVs are often italic), Otsu in both polarities.

### Why so many filters

There is no universal filter. In the benchmark, each filter wins on one family of documents and loses on others. The strategy is **several cheap passes with different filters + voting**, rather than hunting for the perfect filter.

## 6. Fusion, validation and arbiters


With several engines and several passes, each field has several candidate readings. This layer decides.

### Card numbers

#### `reconcileCardNumbers`
1. Collects every 13–19 digit candidate from every pass.
2. **Positional voting** among candidates of the dominant length; a position is **locked** if ≥ 80% agree.
3. For disputed positions, only **observed** combinations are tried (no digit is invented).
4. If **exactly one** weak position remains, it is inferred with Luhn (`luhnSolvedPos`) and flagged.
5. Plausibility filter: prefix 2–6, valid length for the network (`isPlausiblePan`: Visa, Mastercard, Amex, Discover, Diners, JCB, UnionPay, Maestro, Mir).

> **Key lesson:** never trust a single reading just because it passes Luhn. Two errors can cancel out and pass Luhn (~10% chance). It happened with a real card; since then Luhn is a **filter**, not proof.

#### Consensus re-read (`rereadDigitGroups`)
Each digit group is re-read in isolation with 6 binarizations (Tesseract, PSM 7, digits only) and with PaddleOCR. Consensus weighs 3 votes and decides before full-page passes. PaddleOCR votes with weight 3 (confidence ≥ 0.95) or 2 (≥ 0.8). If PaddleOCR doubts a single character (< 0.6), its 10 alternatives are tried and only the **single** one that passes Luhn + network + length is accepted.

#### `fuseCardNumberEngines(paddleText, tessDigits)`
- PaddleOCR's 4-digit groups replace Tesseract's.
- A 3-digit group (scratched or covered digit) is placed where it matches Tesseract, and Luhn solves the missing one.
- Only accepted if it is a correction of ≤ 3 digits or Tesseract had no valid number.

### Text strings (names, emails)

#### `fuseStrings`
1. **Positional voting** among readings of the same length (the most voted length wins).
2. If lengths differ: **weighted Levenshtein medoid** (the reading that minimizes the weighted distance to all others).

#### Arbiters
- **Common-name lexicon** (`NAME_LEXICON`): only applied if some reading already spelled that name, or if it is one substitution away under the **confusion map** (rn↔m, I↔l↔1, O↔0, S↔5, B↔8…).
- **Stray initial** before a word starting with the same letter: noise.
- **Email from the name**: each email reading is corrected with words of the customer's name when the difference is a thin-letter confusion (i/j/l, o↔0, 1/2/3).
- **Truncated email readings** are spliced onto the longest one.
- **Common providers**: `@CMAILCOM`, `@gmall`, `@hotmall` → the right domain. The I→l rule only applies if the email has lower-case letters.
- **Final s↔z** in common surnames.
- A single trailing letter on a 3+ word name: a menu icon (⋮) read as a letter.

### Cardholder

`alignHolderWithReread` compares only letters between Tesseract's reading and PaddleOCR's re-read, fixes letter by letter if mean confidence ≥ 0.85 and the difference is ≤ 3 letters, and keeps hyphens Tesseract read as spaces. PaddleOCR's cardholder replaces Tesseract's only if the latter is missing or mostly words of ≤ 2 letters.

### ID documents

- **MRZ** (`validateMRZ`): ICAO 9303 check digits (weights 7-3-1) for document number, date of birth, expiry and the composite. A verified result is shown with a tag and wins.
- **Name** (`combineIdEngines`): verified MRZ > same letters with more words > fuller name without 2-letter junk words > PaddleOCR.
- `pickFullerName`: only adds words if the new name contains **all** the words of the current one (never mixes two people).

### CRM phones

`auditClientWithPaddle`: PaddleOCR re-reads each phone (`(XXX)` + `XXX-XXXX` pair) and replaces it when the reading is confident (mean ≥ 0.9; digits ≥ 0.6) and in the majority. It fixed real confusions such as 1↔7 and 9↔3.

### Worked example: multi-engine fusion & Luhn recovery

Using a **synthetic** Luhn-valid Visa test PAN (`4347 6900 0000 0002`):

1. **Conflicting reads:** Tesseract reads `4347 6900 0000 0008` (one misread digit; fails Luhn). PaddleOCR reads `4347 6900 0000 000?` with low confidence (`0.42`) on digit #16.
2. **Positional voting:** Digits #1–#15 reach 100% agreement across passes and are **locked**; position #16 is isolated as the single weak/disputed position.
3. **Domain validation:** Because there is **exactly one** disputed position, the solver tests `0`–`9` at digit #16 against Luhn + Visa prefix (`4`) + valid length (`16`). Only `2` passes.
4. **Honest output:** The modal populates `4347 6900 0000 0002` **and** attaches a visible `⚠` warning (`luhnSolvedPos`) so the user must explicitly confirm it against the physical card.

### General principle

> An **inferred** value is never presented as **read**. Every inference (Luhn, lexicon, alignment) leaves a visible warning, and the human checklist has the final word.

## 7. OCR benchmark


Improving OCR without measuring is guessing. Every change was evaluated against the same set of documents by running **the real app** in a headless browser (Playwright + Chromium): a Python generator creates synthetic documents (all data invented, Luhn-valid test PANs) with Pillow, the harness feeds each image to the capture modal and saves the fields read, and a scorer compares them with the ground truth per field and per variant. The tooling is in `extras/ocr-lab/`.

### Synthetic set

111 images, 285 evaluated fields:

- **6 card designs** (navy, black, red, silver, white, teal), front and back, with varied banks, networks and cardholders.
- **3 generic driver's licenses**, **3 TD3 passports** with a valid MRZ, **1 TD1 work permit**, **1 consular ID**.
- **4 generic CRM profiles**.
- Variants per document: clean, low resolution, rotated 90°, rotated 180°, tilted "photo" with glare, blurred.


### Score history

| Version | Main change | Synthetic |
|---|---|---|
| Baseline | Tesseract, single pass | 73.3% |
| v3 | Multi-pass card pipeline, auto-rotation, deskew, MRZ check digits | 95.4% |
| v4 | Targeted digit-group re-read; Luhn as a filter, not proof | 96.1% |
| v5 | PaddleOCR recognizer as a 2nd voting engine | 96.1% (no regressions; fixes real cases) |
| v7 | `white_auto` for metal cards, CVV on the signature panel | 96.5% |
| v10 | Full-page PaddleOCR detector + recognizer, cross-engine fusion | **96.8%** |
| v14 | Local, updated engines | 96.8% (field-by-field identical output; median 5.6 s → 5.2 s) |

Final per-field detail:

| Field | Correct |
|---|---|
| Card number | 48/48 |
| Expiry | 48/48 |
| CVV | 21/21 |
| Cardholder | 36/36 |
| Bank | 34/36 |
| Name on ID | 48/48 |
| ZIP on ID | 24/24 |
| CRM profiles (name / phone / email / ZIP) | 4/6 · 5/6 · 4/6 · 4/6 |

The remaining synthetic CRM failures are in two extreme variants (113 px tall at low resolution, and a "photo" of a screen), outside real usage.

> The published version of the app (generic design, bilingual UI) gives exactly the same 276/285, field by field, as the original.

### Real-document matrix (private)

Synthetic documents do not capture everything. A matrix was built with **25 real documents** (CRM profiles, passports, licenses, phone photos) multiplied by size variants (67%–300%, Lanczos and bilinear, JPEG): **179 variants, 577 checks**.

| Version | Result |
|---|---|
| Before cross-engine fusion | 84.9% (profiles at 67%: 17/51) |
| With full-page PaddleOCR + fusion + arbiters | **577/577 (100%)**, two identical runs |

Working copies with real data were only used in an isolated environment and deleted afterwards. **They are not published or kept in the repository.**

### Benchmark rules

1. No change ships if the synthetic or matrix score drops.
2. Zero wrong card numbers flagged as valid (separate metric).
3. Failures are inspected one by one (`OCRDUMP=1` saves each pass's OCR text).
4. Nothing real in the repository.

### Unit tests

60 tests with `node:test` in `extras/qa-tests.js` (`node --test extras/qa-tests.js`): static privacy (no storage APIs, cookies, `XMLHttpRequest` or `fetch(`), DOM integrity, ID / card / CRM parsers fed with synthetic OCR texts that reproduce real errors, schedules, cents, dates, TSV format, and the engine version table.

## 8. Privacy and security


### Threat model

| Risk | Mitigation |
|---|---|
| Data leaking to third parties (OCR APIs, analytics) | All OCR is local. The app logic makes no network requests; only the engines are downloaded (from `motores/` or, if missing, a CDN at the exact version). |
| Data left on the machine | Zero persistence: no browser storage, no cookies. Tesseract with `cacheMethod: "none"`. Static test on every change. |
| Images left in memory | Canvases set to 0×0, `revokeObjectURL`, inputs emptied, worker terminated when the capture closes (`wipeScannerMemory`). |
| Card number visible over the shoulder | Optional on-screen digit masking. |
| A wrong value applied unnoticed | Mandatory checklist + ⚠ on inferred values + visible Luhn/MRZ validation. |
| Malicious PDF | PDF.js with `isEvalSupported: false` and `enableXfa: false` (CVE-2024-4367); the custom extractor only copies JPEG bytes, it does not interpret the PDF. |
| Optional local server | `extras/server.js` listens on `127.0.0.1` only, serves only `index.html` and `motores/`, blocks `../` paths. |
| Supply chain | Exact versions, reviewed local copy, licenses included, no `npm install` in production. |
| Stale cached version | Version visible in the UI; reload with Ctrl+F5 after an update. |
| Language layer | Translates only interface text; it stores nothing and does not use phrase rules that could alter customer data. |

### PII during development

- Tests use **only synthetic data** (Luhn-valid test PANs, invented names).
- Real documents were only processed in ephemeral environments for measurement and then deleted.
- The repository contains no screenshots, PDFs or customer texts.

### What this app is NOT

It is not a PCI-DSS certified system or a card data store. It is an assisted-transcription tool that stores nothing; the printed form is the record.

## 9. Payment schedule module


The business part of the app: turning a financed amount into a printable installment plan. It is pure logic in the first script and covered by tests.

### Typical rules (configurable, not fixed)

- Pay off within **≤ 2 months**, usually **7 payments**, weekly or every 2 weeks.
- **Exactly equal installments with cents**; the last one absorbs the remainder (or rounding to a configurable step).
- Sometimes a different **early first payment** (e.g. part in 3 days and the rest in regular installments).
- If the customer has **another payment commitment** on a known date (e.g. the first installment of another financing), the **installment falling in that week** (Monday–Sunday) is skipped and the following ones shift by one period.

### Functions

| Function | What it does |
|---|---|
| `buildPaymentPlan(opts)` | Builds `{ dateISO, amountCents, isAdvance, holdSkip, skippedPeriods }` rows from amount, frequency, number of payments, early payment and date to avoid. |
| `splitEvenInstallments` | Splits in integer cents; the last installment takes the remainder. |
| `summarizePlanRows` | Total, end date, days past the 2-month limit. |
| `suggestPlanCount` | 7 payments, or as many as fit in 2 months with a minimum installment. |
| `generateSchedule` | Advanced generator: weekly, 14-day biweekly, 1st/15th or 15th/30th, down payment + remainder. |
| `addMonthsISO`, `daysBetweenISO`, `weekBoundsISO` | Local dates without `new Date('YYYY-MM-DD')` (parsed as UTC, shifting a day). |
| `buildExcelTsvRow` | TSV row to paste into the tracking sheet: date, customer, bank, card, expiry, CVV, amount and "date amount" per installment. |

### Example (fictional data)

```text
Amount $1,400.00 · every 2 weeks · 7 payments · start 01/09/2027 · other commitment on 02/05/2027 (week Mon 02/01–Sun 02/07)
#1  01/09/2027   $200.00
#2  01/23/2027   $200.00
    (02/06/2027 skipped — falls in commitment week 02/01–02/07)
#3  02/20/2027   $200.00  ← shifted +1 period (holdSkip: true)
#4  03/06/2027   $200.00
...
```

### Interface

A default plan that regenerates live when the amount or any control changes; the summary is green if it ends within the limit and amber if it goes over. Advanced options (suggestions, manual generator, per-row buttons to skip or undo) stay collapsed to avoid confusion.

### Printing

`@page { size: letter portrait; margin: 0 }`, two 8.5 × 10.85 in sheets with `overflow: hidden`, page break only after the first one. The schedule table has at least 9 rows and a compact mode when there are more. The printed sheet uses the active language.

## 10. Deployment and operations

### Option A · Just open the file

Double-click `index.html` (or open it in Chrome / Edge / Firefox). Everything works; the first time you scan, the OCR engines are downloaded from jsDelivr at the exact pinned versions, so an internet connection is needed for reading. Form, schedule, printing and manual entry work offline.

### Option B · Any static host

Upload `index.html` to any web server (Apache, Nginx, GitHub Pages…). Same behavior as option A.

### Option C · Fully offline reading

The repository already includes the engines in `extras/motores/`. Run `node extras/server.js` (or double-click `extras/iniciar.bat` on Windows) and open `http://127.0.0.1:8765/`: the server (Node, no dependencies, bound to `127.0.0.1`) serves `index.html` and the engines with the right MIME types. Browsers do not allow workers or WebAssembly from `file://`, which is why HTTP is needed. The app tries `motores/` first and falls back to the CDN.

On your own web server, copy `extras/motores/` next to `index.html` as `motores/`. Its contents:

```
motores/
├── tesseract/   tesseract.min.js, worker.min.js, core/tesseract-core-*lstm.wasm.js, lang/eng.traineddata.gz
├── paddle/      ort/ort.wasm.min.js, ort/ort-wasm-simd-threaded.{mjs,wasm}, modelos/ch_PP-OCRv4_{det,rec}_infer.onnx
├── pdfjs/       pdf.min.mjs, pdf.worker.min.mjs          (pdfjs-dist legacy build)
└── zxing/       index.js, zxing_reader.wasm               (zxing-wasm IIFE reader)
```

To rebuild it, get the files from npm at the versions in the `MOTORES` table (`extras/ocr-lab/build_motores.sh` does it): `tesseract.js@7.0.0`, `tesseract.js-core@7.0.0`, `@tesseract.js-data/eng` (4.0.0_best_int), `onnxruntime-web@1.31.1`, `@gutenye/ocr-models@1.4.2`, `pdfjs-dist@6.5.438`, `zxing-wasm@3.1.9`, and keep their licenses.

On Apache, `motores/` needs this `.htaccess` (already included):

```apache
<IfModule mod_mime.c>
  AddType application/wasm .wasm
  AddType text/javascript .mjs
  AddType application/octet-stream .onnx
  # The Tesseract language file is already compressed: serve it as is
  RemoveEncoding .gz
  AddType application/octet-stream .gz
</IfModule>
<IfModule mod_headers.c>
  Header set Cache-Control "public, max-age=86400"
</IfModule>
```

`RemoveEncoding .gz` prevents Apache from sending the language model with `Content-Encoding: gzip`. Tested on Apache 2.4 with HTTPS: zero external requests.

| Situation | What works |
|---|---|
| Internet, no `motores/` | Everything. |
| `extras/server.js` or `motores/` served over HTTP | Everything, offline. |
| No internet, no `motores/` | Form, schedule, printing, native PDF image extraction, manual entry and USB PDF417 reader. |

### Updating engines

Pinned versions only. A new version is adopted only if the benchmark gives an equal or better result; then the `MOTORES` table is updated (and `motores/`, if used).

### Language

The UI opens in the browser's language. To force it: `index.html?lang=en` or `?lang=es`, or the EN / ES button in the sidebar. The printed sheet uses the active language.

### Visible version

The UI shows the app version. If something breaks right after an update, compare the version and reload with Ctrl+F5: a tab opened before the file was replaced keeps the old code.

## 11. Lessons learned


### What worked

1. **Two engines with different architectures > one heavily tuned engine.** PaddleOCR (DB detector + CTC) and Tesseract (LSTM) fail in different places. Fusion took the real matrix from 84.9% to 100%.
2. **The domain is the best arbiter.** Luhn, per-network lengths, MRZ check digits, phone formats and a name lexicon resolve conflicts that no engine resolves alone.
3. **Re-read small instead of reading better.** Cropping each digit group, enlarging it and re-reading it in isolation with several binarizations fixed errors that no global tweak fixed.
4. **Scale by the text, not by the image.** Computing Tesseract's zoom from the average height of detected boxes made screenshots from 67% to 300% work the same.
5. **Measure with the real app.** The harness runs the same `index.html` the user runs, not a copy of the pipeline.
6. **Human in the loop.** The mandatory checklist turns 99% into a reliable process.

### What was hard to learn

- **The PDF's `/Rotate`**: without applying it, OCR on the front of scanned IDs was garbage.
- **Luhn is not proof**: two errors can cancel out; it happened with a real card.
- **Tesseract's boxes lie** on textured backgrounds: they come out too tall. Better to estimate height from width per character.
- **A filter that helps one card erases another**: `white_ink` with fixed thresholds made the engraved digits of a metal card invisible; `white_auto` with automatic levels was needed.
- **OCR confuses punctuation**: commas read as periods broke addresses.
- **State between captures**: pasting another customer's profile without closing the window mixed data; it is detected by comparing name words.
- **Stale tabs**: "it doesn't work" after an update was often a tab running the previous version; hence the visible version and `no-store`.
- **Interface**: a functionally complete version with too many visible controls confused users; reorganizing it into 3 steps with collapsed options helped more than any technical improvement.

### What we would do differently

- Start the benchmark **on day one**, not after the first version.
- Split the pure logic into its own module from the start (here it is, but inside the same HTML).
- Explore a recognition model fine-tuned for card digits (PaddleOCR supports fine-tuning) instead of only heuristics.
- Evaluate WebGPU once support is universal, to cut the time for a two-sided card (~18 s).

## 12. Glossary of key terms

| Term | Meaning in this project |
|---|---|
| **AAMVA / PDF417** | North American driver's license standard encoded in the 2D barcode on the back of many US IDs (`DCS`, `DAC`, `DAK` fields). |
| **MRZ & ICAO 9303** | Machine-Readable Zone on passports (TD3) and permits/IDs (TD1), validated with weighted mod-10 check digits (weights `7-3-1`). |
| **Luhn check (mod-10)** | Checksum formula used by payment card numbers. Used here as a **filter** (not proof), since two offsetting OCR errors can still pass. |
| **DBNet (Differentiable Binarization)** | PaddleOCR's text-detection network that finds text bounding boxes on cluttered or colored backgrounds. |
| **CTC decoding** | Connectionist Temporal Classification decoding used by PaddleOCR's recognizer, providing a probability distribution per character. |
| **PSM (Page Segmentation Mode)** | Tesseract setting describing layout (e.g. `6` = block, `7` = single line, `11` = sparse text). |
| **Otsu & Bradley thresholding** | Binarization algorithms: Otsu picks one global threshold (good for clean crops); Bradley adapts locally per window (good for glare/shadows). |
| **Levenshtein medoid** | When candidate strings differ in length, the string with the smallest weighted edit distance to all other readings. |
| **`/DCTDecode` & `/Rotate`** | PDF dictionary markers indicating an embedded JPEG image stream and its page rotation angle (`0`/`90`/`180`/`270`). |

---

# Español

- [1. Problema y solución](#1-problema-y-solución)
- [2. Arquitectura](#2-arquitectura)
- [3. Pipeline de captura de datos](#3-pipeline-de-captura-de-datos)
- [4. Motores de lectura](#4-motores-de-lectura)
- [5. Preprocesado de imagen](#5-preprocesado-de-imagen)
- [6. Fusión, validación y árbitros](#6-fusión-validación-y-árbitros)
- [7. Banco de pruebas OCR](#7-banco-de-pruebas-ocr)
- [8. Privacidad y seguridad](#8-privacidad-y-seguridad)
- [9. Módulo de cronograma de pagos](#9-módulo-de-cronograma-de-pagos)
- [10. Despliegue y operación](#10-despliegue-y-operación)
- [11. Lecciones aprendidas](#11-lecciones-aprendidas)
- [12. Glosario de conceptos clave](#12-glosario-de-conceptos-clave)

## 1. Problema y solución


### Contexto

Un pequeño negocio que vende a plazos necesita, en cada operación, llenar un formulario de dos páginas: un acuerdo de pago y una autorización de cargo a tarjeta con su cronograma de cuotas. Los datos salen de tres fuentes:

1. **Documento de identidad** del cliente: licencias de conducir de distintos estados de EE. UU. (con y sin código de barras PDF417), pasaportes de varios países (zona MRZ TD3), permisos de trabajo (MRZ TD1) y matrículas consulares.
2. **Tarjeta de débito o crédito**: anverso y reverso, de cualquier banco o cooperativa de crédito, con números impresos, en relieve o grabados en tarjetas metálicas.
3. **Ficha del cliente en el CRM del negocio**: capturas de pantalla (dos vistas distintas: tarjeta resumen y formulario de edición) con nombre, teléfonos, email, dirección y monto mensual.

### Cómo llegan los documentos (el problema real)

- **PDFs de escáner dúplex**: página 1 = anverso, página 2 = reverso. El escáner guarda el anverso con `/Rotate 180` en el PDF y a veces el reverso viene girado **sin** esa marca.
- **Fotos de móvil**: inclinadas, con reflejos, sombras y fondo.
- **Capturas de pantalla** a cualquier nivel de zoom (de 67 % a 300 %): letra desde ~7 px hasta ~40 px de alto.
- Tarjetas oscuras con tinta clara, tarjetas metálicas con números grabados casi invisibles, CVV impreso en cursiva o sin etiqueta dentro del panel de firma.
- IDs con guilloches de colores detrás del texto y muchos sin código de barras.

### Restricciones

| Restricción | Consecuencia técnica |
|---|---|
| Datos personales y de tarjetas | **Nada** sale del equipo: OCR local, sin API en la nube. |
| Nada debe quedar guardado | Prohibido `localStorage`, `sessionStorage`, `indexedDB`, cookies, `fetch`, `XMLHttpRequest`. Imágenes solo en RAM y destruidas al terminar. |
| Usuario no técnico | Doble clic para arrancar; interfaz en 3 pasos; confirmación explícita antes de aplicar datos. |
| Equipos modestos, a veces sin internet | Todo en el navegador (WebAssembly, 1 hilo), motores en una carpeta local. |
| Impresión exacta | Salida exacta en 2 hojas tamaño Carta. |
| Errores caros | Un dígito mal leído en una tarjeta es un cargo fallido: validación matemática + checklist humano. |

### Requisitos funcionales

- Leer ID, tarjeta y ficha CRM desde PDF, foto, cámara web, portapapeles (Ctrl+V) o lector USB de PDF417.
- Rellenar automáticamente: comprador, teléfono, código postal, banco, número de tarjeta, vencimiento, CVV, titular.
- Generar el cronograma de cuotas según las reglas del negocio y exportar una fila lista para pegar en Excel.
- Imprimir el formulario de 2 páginas.

### Enfoque elegido

1. **Una sola página HTML sin build.** Se puede abrir desde un servidor local mínimo o subir a cualquier hosting estático. No hay dependencias npm en producción.
2. **OCR multi-motor local.** Ningún motor de código abierto acierta siempre; dos motores con arquitecturas distintas (LSTM de Tesseract y CRNN/SVTR de PaddleOCR con detector DB) fallan en sitios distintos, así que su combinación es más robusta que cualquiera por separado.
3. **Conocimiento del dominio como árbitro.** Luhn, longitudes por red, dígitos de control MRZ, formatos de teléfono de EE. UU., códigos postales, léxico de nombres frecuentes y mapas de confusión de caracteres deciden entre lecturas en conflicto.
4. **Humano en el bucle.** El botón «Aplicar» está deshabilitado hasta que el usuario confirma cada campo. La app avisa con ⚠ cuando un dato fue deducido y no leído.
5. **Medir antes de cambiar.** Un banco de pruebas sintético reproducible y una matriz privada de documentos reales a muchos tamaños. Ningún cambio se acepta si baja la puntuación.

### Resultado

| Métrica | Inicio | Final |
|---|---|---|
| Banco sintético (111 documentos, 285 campos) | 73,3 % | **96,8 %** |
| Número de tarjeta correcto | 44/48 | **48/48** |
| Titular de tarjeta | 1/36 | **36/36** |
| CVV | 11/21 | **21/21** |
| Nombre en documentos de identidad | 33/48 | **48/48** |
| Matriz real (25 docs × 179 variantes de tamaño) | 84,9 % | **100 % (577/577)** |
| Números de tarjeta erróneos marcados como válidos | — | **0** |

Tiempos típicos en un portátil corriente: ficha CRM ~5,6 s, documento de identidad ~6,7 s, tarjeta por ambas caras ~18 s.

## 2. Arquitectura


### Vista general

```mermaid
flowchart LR
    subgraph Entrada
        A1[PDF escaneado]
        A2[Foto / cámara web]
        A3[Captura de pantalla<br/>Ctrl+V]
        A4[Texto copiado]
        A5[Lector USB PDF417]
    end
    subgraph Navegador["Navegador (todo en RAM)"]
        B[Normalización de entrada<br/>PDF → imágenes + rotación]
        C[Preprocesado en canvas<br/>filtros, giro, enderezado]
        D{Motores}
        D1[Tesseract.js<br/>LSTM WASM]
        D2[PaddleOCR<br/>det + rec ONNX]
        D3[ZXing WASM<br/>PDF417]
        E[Parsers puros<br/>ID · tarjeta · CRM]
        F[Fusión y árbitros<br/>voto, Luhn, MRZ]
        G[Revisión humana<br/>checklist obligatorio]
        H[Formulario + cronograma]
    end
    I[Impresión 2 hojas]
    J[Fila TSV para Excel]
    A1 & A2 & A3 & A4 & A5 --> B --> C --> D
    D --> D1 & D2 & D3 --> E --> F --> G --> H
    H --> I & J
    G -. borrado de memoria .-> X[(nada persiste)]
```

### Un solo archivo

Toda la app es **`index.html`** (~415 KB): estilos, marcado, lógica pura, capa de UI y capa de idioma, con el mapa de caracteres latinos de PaddleOCR embebido para no necesitar `fetch`. No hace falta nada más para usarla: los motores de OCR se cargan bajo demanda, en versiones fijas, desde un CDN.

Todo lo demás está en `extras/` y es opcional: copias locales de los motores (`extras/motores/`, ~46 MB) para leer **sin internet**, un servidor local sin dependencias, las pruebas unitarias y el banco de pruebas OCR; ver la [sección 10](#10-despliegue-y-operación).

### Tres scripts, tres capas

`index.html` contiene tres bloques `<script>` con responsabilidades separadas:

#### 1. Núcleo de lógica pura (sin DOM)

Un módulo autocontenido que no toca `document` ni `window`. Se carga en el navegador **y** en Node (vía `new Function`) para las pruebas unitarias. Exporta, entre otros:

- Dinero y fechas: aritmética en centavos enteros, fechas locales ISO sin `new Date('YYYY-MM-DD')` (evita el desfase UTC).
- Documentos de identidad: `parseAAMVA` (PDF417), `parseMRZ`, `validateMRZ`, `parseIDText`, `mergeIdResults`, `segmentMrzNameField`, `reconcileMrzName`.
- Tarjetas: `parseCardText`, `isValidLuhn`, `isPlausiblePan`, `detectCardNetwork`, `detectBank`, `reconcileCardNumbers`, `fuseCardNumberEngines`, `alignHolderWithReread`, `mergeCardResults`.
- Fichas CRM: `parseClientText`, `voteClientResults`, `fuseStrings`, `mergeClientResults`, `pickFullerName`, `tidyAddressPunct`, `formatUsPhone`.
- PDF: `extractEmbeddedJpegsFromPdf`, `extractPdfPageRotations`.
- Negocio: `buildPaymentPlan`, `splitEvenInstallments`, `generateSchedule`, `buildExcelTsvRow`.

**Regla:** toda función nueva que no necesite el DOM va aquí y se exporta, para poder probarla.

#### 2. Capa de UI

Objeto `els` con referencias a todos los elementos (una prueba de «integridad DOM» verifica que cada `els.x` existe en el HTML), estado de la app (`state`), estado del escáner (`scannerState`), visor de referencia, render del cronograma, modal de captura y eventos.

#### 3. Capa de idioma (i18n)

Un tercer `<script>`, al final, hace la interfaz bilingüe sin tocar la lógica: los textos están escritos en español y, en inglés, un diccionario de textos exactos más una lista de frases traduce los nodos de texto y los atributos `placeholder`, `title` y `aria-label`. Un `MutationObserver` traduce también los mensajes que la app genera mientras trabaja (progreso del OCR, avisos, resúmenes). El idioma sale de `?lang=en|es` o del navegador, y el botón EN / ES lo cambia en caliente. No se guarda la preferencia (regla de cero persistencia). Los datos del cliente nunca pasan por el traductor de frases sueltas que podría alterarlos (no hay reemplazos de palabras cortas como «de»).

### Cómo recorrer el código

Como toda la aplicación vive dentro de `index.html`, conviene leerla en este orden:

1. `<style>` — diseño (panel lateral + dos hojas tamaño Carta), modal de captura y reglas `@media print`.
2. Marcado (`<body>`) — panel de 3 pasos, `<form>` con las 2 hojas imprimibles, `#scannerModal` y canvas temporales.
3. **Script 1 (lógica pura)** — módulo autocontenido sin acceso al DOM; cada función exportada se prueba directamente desde Node en `extras/qa-tests.js`.
4. **Script 2 (capa de UI)** — mapa de elementos (`els`), estado, preprocesado de PDF/imagen, orquestación de ambos motores y eventos.
5. **Script 3 (capa i18n)** — traducción ES/EN basada en diccionario.

Tras cualquier cambio, ejecuta `node --test extras/qa-tests.js` para confirmar que pasan las 60 pruebas (incluidas las de privacidad estática e integridad del DOM).

### Flujo de una captura

```mermaid
sequenceDiagram
    participant U as Usuario
    participant M as Modal de captura
    participant P as Preprocesado
    participant T as Tesseract
    participant O as PaddleOCR
    participant L as Lógica pura
    U->>M: arrastra PDF / pega captura
    M->>M: PDF → JPEG embebidos + /Rotate
    M->>O: lectura de página completa (det+rec)
    M->>P: filtro según tipo de documento
    P->>T: pases con distintos filtros y PSM
    T-->>L: texto + cajas por palabra
    O-->>L: texto + cajas + confianza por carácter
    L->>L: parsers → candidatos por campo
    L->>O: relectura dirigida de zonas dudosas
    L->>L: fusión, Luhn / MRZ, árbitros
    L-->>M: resultado + avisos ⚠
    M->>U: checklist por campo
    U->>M: confirma
    M->>M: aplica al formulario y borra imágenes
```

### Carga de motores

Una tabla `MOTORES` en el código fija la versión exacta de cada motor y `MOTORES_SRC` define dos orígenes por motor: `local` (carpeta `motores/`) y `cdn` (misma versión en jsDelivr). La función `conMotor(nombre, intento)` prueba el local, luego el CDN, y recuerda qué origen funcionó. Desde `file://` va directo al CDN porque los navegadores no permiten workers ni WebAssembly desde disco; sin internet, el mensaje de error explica que leer sin conexión requiere la carpeta `motores/` servida por HTTP. Detalles en la [sección 4](#4-motores-de-lectura).

Los motores pesados (PaddleOCR) se cargan **bajo demanda** y se precalientan al abrir el modal de captura. Si un motor no carga, el pipeline sigue con los que sí cargaron: PaddleOCR caído → solo Tesseract; sin motores → entrada manual, extractor JPEG nativo y lector USB siguen funcionando.

### Interfaz

Panel lateral en tres pasos (Cliente → Cuotas → Revisar) con tres botones grandes para escanear ficha, ID y tarjeta. Cada pestaña se pone verde cuando su paso está completo. Lo poco usado vive en un panel de ajustes plegable. Todo lo que no es el formulario lleva `.no-print`.

### Decisiones de arquitectura

| Decisión | Alternativa descartada | Motivo |
|---|---|---|
| Un único HTML sin build | SPA con framework y bundler | Usuario no técnico, despliegue = copiar archivos, sin cadena de herramientas que mantener. |
| OCR en el navegador | API de OCR en la nube | Datos de tarjetas e identidad; cumplimiento y confianza. |
| Dos motores de OCR | Uno solo, mejor afinado | Fallan en lugares distintos; la fusión supera a cada uno. |
| ONNX Runtime solo CPU, 1 hilo | WebGPU / multihilo | Evita el bundle de 22 MB y no exige cabeceras COOP/COEP. |
| Lógica pura separada | Todo mezclado con el DOM | Permite pruebas unitarias en Node sin navegador. |
| Mapa de caracteres de PaddleOCR embebido | Descargarlo con `fetch` | Mantiene la regla de cero red en la lógica de la app. |
| Capa de traducción sobre el DOM | Reescribir cada mensaje con claves `t()` | Interfaz bilingüe sin tocar (ni arriesgar) la lógica de OCR. |

## 3. Pipeline de captura de datos


Este es el corazón del proyecto. El objetivo: dado un archivo cualquiera (PDF, foto, captura) de un **documento de identidad**, una **tarjeta de pago** o una **ficha de CRM**, devolver campos estructurados con la máxima precisión posible y señalar honestamente lo que no es seguro.

### Visión por etapas

```mermaid
flowchart TB
    IN[Archivo / cámara / portapapeles / USB] --> N1
    subgraph N["1 · Normalización"]
        N1[¿PDF?] -->|sí| N2[Extraer JPEG embebidos /DCTDecode<br/>+ aplicar /Rotate por página]
        N2 -->|falla| N3[PDF.js render a canvas]
        N1 -->|no| N4[Decodificar imagen]
    end
    N2 & N3 & N4 --> O1
    subgraph O["2 · Orientación y geometría"]
        O1[Puntuar orientación<br/>0° / 180° / 90° / 270°] --> O2[Enderezado ±12°<br/>perfil de proyección]
    end
    O2 --> P
    subgraph P["3 · Lectura multi-motor"]
        P0[ZXing PDF417] 
        P1[PaddleOCR página completa]
        P2[Tesseract × N pases<br/>filtros + PSM]
    end
    P --> Q
    subgraph Q["4 · Interpretación"]
        Q1[Parsers por tipo de documento] --> Q2[Relectura dirigida<br/>de zonas dudosas]
    end
    Q --> R
    subgraph R["5 · Decisión"]
        R1[Fusión entre motores y pases] --> R2[Validación: Luhn, MRZ,<br/>formatos, léxico]
        R2 --> R3[Avisos ⚠ para revisión]
    end
    R --> S[Checklist humano → formulario → borrado]
```

### 1 · Normalización de la entrada

#### PDFs de escáner sin PDF.js

La mayoría de los PDFs de escáner contienen una imagen JPEG por página. En lugar de renderizar el PDF (lento y con pérdida), `extractEmbeddedJpegsFromPdf` recorre los bytes del PDF en JS puro, localiza los streams con filtro `/DCTDecode` y extrae los JPEG originales **a resolución completa**. `extractPdfPageRotations` lee el `/Rotate` de cada página y lo aplica.

> **Lección:** sin aplicar `/Rotate`, el OCR del anverso de los IDs escaneados devolvía basura. El escáner guarda el anverso girado 180° y solo lo indica en el diccionario de la página.

Si el PDF es vectorial o el extractor falla, se usa **PDF.js** (`getDocument({ data, isEvalSupported: false, enableXfa: false })`) para renderizar cada página a canvas. Último recurso: mostrar el PDF en un `<iframe>` con Blob URL para que el usuario lo vea y escriba los datos.

#### Otras entradas

- **Portapapeles**: Ctrl+V de imagen o de texto en cualquier parte de la página (el texto copiado del CRM se procesa directamente con el parser, sin OCR).
- **Cámara**: WebRTC, captura de un fotograma a canvas.
- **Lector USB PDF417**: el lector «teclea» el contenido AAMVA en un campo oculto; se procesa con `parseAAMVA`.
- **Varios archivos a la vez** (arrastrar o seleccionar): se procesan en orden y se combinan (anverso + reverso, o dos vistas del CRM).

### 2 · Orientación y geometría

- **Puntuación de orientación**: se hace un pase rápido y se puntúa el resultado (`cardScore` para tarjetas: ¿hay un número de 13–19 dígitos plausible?, ¿vencimiento?, ¿palabras de red/banco?). Si la puntuación es baja, se prueba 180°; si sigue débil o la imagen es vertical, 90° y 270°.
- **Enderezado** (`estimateSkewDeg`): perfil de proyección horizontal de la imagen binarizada a ángulos de −12° a +12°; el ángulo con la varianza de perfil más alta (líneas de texto más «nítidas») gana.

### 3 · Lectura multi-motor

#### ZXing (códigos de barras)
Para IDs se intenta primero el PDF417 trasero. Si existe, `parseAAMVA` da nombre, dirección, fecha de nacimiento y código postal con certeza casi total. Muchos documentos no lo tienen, por eso el OCR es el camino principal.

#### PaddleOCR de página completa
Detector DB (PP-OCRv4 det) + reconocedor (PP-OCRv4 rec) sobre ONNX Runtime Web. Devuelve texto, cajas y **confianza por carácter**, lo que permite saber *dónde* duda. Es el primer pase en fichas CRM e IDs, y un pase de contraste en tarjetas.

#### Tesseract.js en varios pases
Cada pase combina un **filtro de imagen**, una **escala** y un **modo de segmentación (PSM)**. Los pases dependen del tipo de documento (ver abajo). Tesseract aporta cajas por palabra que se usan para localizar zonas a releer.

### 4 · Pipelines por tipo de documento

#### 4.1 Tarjetas de pago

| Paso | Detalle |
|---|---|
| Pase 1 | `white_ink` (canal mínimo RGB) si la tarjeta es oscura, `enhance` si es clara. |
| Pase 2 | El filtro contrario o `white_auto` (niveles automáticos mediana→p95) para números grabados tenues. |
| Orientación | Auto 180°, luego 90/270° si sigue débil; enderezado. |
| Pase disperso | Alta resolución + PSM 11 cuando falta número o vencimiento (números impresos en 4 cajas separadas). |
| Pase adaptativo | Umbral local de Bradley para reflejos y sombras. |
| PaddleOCR página | Sobre la orientación elegida (y sobre la original si la girada ganó con poca evidencia). |
| Relectura de dígitos | `rereadDigitGroups`: cada palabra con dígitos se recorta, se amplía a 48/64/80 px de alto y se relee sola (solo dígitos, PSM 7) con 6 binarizaciones; PaddleOCR la relee también. |
| CVV | Regex con etiqueta (antes/después/debajo), recorte junto a la etiqueta con Otsu en ambas polaridades y giro ±10°, línea de 3–4 dígitos junto a «Authorized Signature» si no hay etiqueta. |
| Titular | Línea del titular localizada por palabra ancla, releída con PaddleOCR; corrección letra a letra (`alignHolderWithReread`). Líneas con LLC/INC/CORP no son titular. |
| Banco | Palabras clave + prefijos BIN + nombres de producto; fallback genérico «<Nombre> Federal Credit Union». |
| Decisión | `reconcileCardNumbers` + `fuseCardNumberEngines` + Luhn (ver [sección 6](#6-fusión-validación-y-árbitros)). |

#### 4.2 Documentos de identidad

| Paso | Detalle |
|---|---|
| PDF417 | ZXing; si hay código, gana. |
| PaddleOCR página | Lado máximo 1600 px. Si da nombre de ≥2 palabras de calidad y ZIP (o MRZ verificada), basta un pase de control de Tesseract. |
| Zona de datos | Recorte x 27–96 %, y 14–86 % (donde están los datos en la mayoría de formatos) con filtro `dark_ink` que elimina guilloches de color. |
| MRZ | Pase gris; `validateMRZ` comprueba dígitos de control ICAO 9303 (TD3 pasaportes, TD1 tarjetas); `cleanMrzNoise` convierte relleno mal leído (K/L/S/C/E/X) en `<`. |
| Nombre desde MRZ | `segmentMrzNameField` segmenta la línea de nombre con las palabras de la zona visual; `reconcileMrzName` corrige letras. Un nombre así queda «verificado» y no se reemplaza por conjeturas. |
| Pase `graystretch` | Luminancia con estiramiento 2–98 %, escalado a ~2000 px, PSM 6 y 11, si falta nombre o ZIP o el nombre tiene < 3 palabras. |
| Etiquetas | Rachas de mayúsculas bajo «Family name» / «Given names», nombres en 2 líneas, ZIP tras guion de estado, etiquetas (NACIONALIDAD, SEXO…) excluidas. |
| Teléfono | Etiquetado (TEL/CEL/PHONE) o con forma de teléfono de EE. UU. |
| Decisión | `combineIdEngines`: MRZ verificada > mismas letras con más palabras > nombre más completo sin palabras basura > PaddleOCR. |

#### 4.3 Fichas de CRM (capturas de pantalla)

El reto aquí es el **tamaño**: la misma ficha llega a zoom 67 % (letra ~7 px) o 300 %.

| Paso | Detalle |
|---|---|
| PaddleOCR página | Primer pase (peso 1,5). Imágenes pequeñas se amplían a ≥ 640 px. |
| Zoom adaptativo | El zoom de Tesseract se calcula a partir de la **altura media de las cajas** detectadas: `zoom = 36 / altura`, limitado a 1,5–6. |
| Pases Tesseract | `gray@z`, `gray@1.3z`, `screen@z` (o `invert@z` si la UI es oscura); peso 0,5 si zoom > 4. |
| Relectura por campo | `paddleClientFieldReads`: cajas de nombre, teléfono y email releídas con 3 márgenes distintos; Tesseract PSM 7 sobre el email. |
| Parser | `parseClientText`: nombre etiquetado o primera línea con forma de nombre; teléfonos de EE. UU.; email; dirección «calle, Ciudad, ST ZIP» en 1 o 2 líneas; cuota «$X /mo». Distingue columna de etiquetas y columna de valores en el formulario de edición. |
| Fusión | `voteClientResults` + `fuseStrings` + árbitros (léxico de nombres, corrección de email con el nombre, empalme de lecturas truncadas). |
| Varias capturas | `mergeClientResults` combina resumen + edición; `pickFullerName` se queda con el nombre más completo solo si contiene todas las palabras del otro. Si el nombre nuevo no comparte ninguna palabra, es **otro cliente** y se empieza de cero. |
| Dirección | `tidyAddressPunct`: el OCR lee comas como puntos («Drive. Springfield»); se corrige tras tipos de vía completos, respetando abreviaturas (St., Ave., Apt.). |

### 5 · Revisión humana

El resultado se muestra en un modal con vista previa multipágina (rotar 90°, «re-escanear página») y un **checklist obligatorio**: ID → nombre + ZIP; tarjeta → número, vencimiento, CVV, banco/titular; CRM → nombre, teléfono, ZIP. El botón «Aplicar» queda deshabilitado hasta marcar todo (o «Confirmar todo»). Los datos deducidos (no leídos) aparecen con ⚠.

### 6 · Borrado

Al aplicar o cerrar: canvas a 0×0, `URL.revokeObjectURL` de cada Blob, inputs de archivo vaciados, worker de Tesseract terminado (`wipeScannerMemory`). Ver [sección 8](#8-privacidad-y-seguridad).

### Límites conocidos

- Letra < ~7 px (capturas por debajo de 67 % de zoom) no está garantizada.
- Un dígito desgastado que **todos** los pases leen igual de mal no deja señal: queda «⚠ no pasa Luhn» para revisión.
- Fotos muy pequeñas (≈450 px de ancho) de licencias provisionales: solo se lee parte del nombre; se pide una foto mayor.

## 4. Motores de lectura


Cuatro motores de código abierto, todos ejecutados en el navegador, con **versiones fijas** y copia local opcional.

| Motor | Versión | Archivos (CDN o `extras/motores/`) | Uso |
|---|---|---|---|
| Tesseract.js (+ core) | 7.0.0 | `tesseract/tesseract.min.js`, `worker.min.js`, `core/` (3 variantes LSTM), `lang/eng.traineddata.gz` | OCR principal, cajas por palabra, pases dirigidos. |
| onnxruntime-web | 1.31.1 | `paddle/ort/ort.wasm.min.js`, `ort-wasm-simd-threaded.{mjs,wasm}` | Ejecutar los modelos PaddleOCR. |
| Modelos PaddleOCR PP-OCRv4 | `@gutenye/ocr-models` 1.4.2 | `paddle/modelos/ch_PP-OCRv4_det_infer.onnx` (4,7 MB), `ch_PP-OCRv4_rec_infer.onnx` (10,8 MB) | Detección de texto (DB) y reconocimiento (CTC). |
| PDF.js | 6.5.438 (legacy, ESM) | `pdfjs/pdf.min.mjs`, `pdf.worker.min.mjs` | Render de PDFs sin JPEG embebido. |
| zxing-wasm | 3.1.9 | `zxing/index.js`, `zxing_reader.wasm` | PDF417 (AAMVA) de licencias. |

Total ≈ 46 MB, que se descargan al primer uso (o se sirven desde `extras/motores/`). Tesseract.js, tesseract.js-core y PDF.js son Apache-2.0; onnxruntime-web, `@gutenye/ocr-models` y zxing-wasm son MIT.

### Carga con respaldo

```js
const MOTORES = {
  tesseract: "7.0.0",
  tesseractCore: "7.0.0",
  tesseractEng: "1.0.0",
  onnxruntime: "1.31.1",
  ocrModels: "1.4.2",
  pdfjs: "6.5.438",
  zxing: "3.1.9"
};
// MOTORES_SRC[nombre] = { local: "motores/…", cdn: "https://cdn.jsdelivr.net/npm/…@<versión exacta>/…" }
async function conMotor(nombre, intento) {
  for (const origen of ordenDeOrigenes()) {          // local primero; en file:// solo CDN
    try { const r = await intento(MOTORES_SRC[nombre][origen]); recordar(nombre, origen); return r; }
    catch (e) { /* probar el siguiente */ }
  }
  throw new Error(mensajeLegible(nombre));           // «falta motores/ y no hay internet»
}
```

Una prueba automática verifica que la tabla de versiones existe y que **no hay URLs de CDN sueltas** fuera de ella.

### Tesseract.js

- `createWorker("eng", 1, { workerPath, corePath, langPath, cacheMethod: "none" })` con URLs **absolutas** (el worker se crea desde un blob y no resuelve rutas relativas).
- `cacheMethod: "none"`: no guarda el modelo de idioma en IndexedDB (regla de cero persistencia).
- El worker elige la variante del core según el navegador: `relaxedsimd`, `simd` o básica.
- Se reutiliza un único worker durante la sesión de captura y se termina al cerrar.
- Parámetros por pase: PSM 6 (bloque), 7 (una línea), 11 (texto disperso); `tessedit_char_whitelist` de solo dígitos en relecturas numéricas.

### PaddleOCR sobre ONNX Runtime Web

#### Por qué un segundo motor
Tesseract (LSTM sobre líneas segmentadas) falla con texto pequeño, fondos con textura y dígitos parecidos (1/7, 0/8, 3/8). PaddleOCR usa un **detector DB** que encuentra cajas de texto en cualquier fondo y un **reconocedor CTC** que da probabilidad por carácter. Los errores de uno y otro casi no se solapan.

#### Configuración
- Bundle `ort.wasm.min.js`: solo CPU/WebAssembly. Evita el wasm JSEP/WebGPU de 22 MB.
- `ort.env.wasm.numThreads = 1`: no requiere `SharedArrayBuffer` ni cabeceras COOP/COEP, así funciona en cualquier hosting.
- Carga bajo demanda (`ensurePaddleRec`, `ensurePaddleDet`) y precalentamiento al abrir el modal.
- Si falla, `paddleState.failed = true` y el pipeline sigue solo con Tesseract.

#### Detector (`paddleReadPage`)
1. Redimensionar: lado máximo 1280 (1600 en IDs); imágenes pequeñas ampliadas a ≥ 640; dimensiones múltiplo de 32.
2. Normalización ImageNet (media/desviación por canal), tensor NCHW.
3. Mapa de probabilidad → umbral 0,3 → componentes conexas con media ≥ 0,55 y ≥ 6 px.
4. *Unclip* 1,5 (expandir la caja como en DBNet) → recorte → reconocedor por caja (confianza ≥ 0,5) → agrupación en filas.
5. Devuelve `{ text, boxes }`.

#### Reconocedor (`paddleRecognizeRegion`)
- Recorte en canvas → alto 48 px, BGR normalizado; inversión automática si el fondo es oscuro; opciones `gray` y `sharpen`.
- Decodificación CTC **restringida** a un subconjunto del diccionario (`PADDLE_DIGITS`, `PADDLE_UPPER`…) según el campo: en un grupo de dígitos de la tarjeta, una letra es imposible.
- Recuperación de espacios (`PADDLE_SPACE_RESCUE = 0,08`): si la probabilidad del espacio supera el umbral aunque no sea la máxima, se inserta.
- Devuelve confianza por carácter, usada en la votación (peso 3 si ≥ 0,95; 2 si ≥ 0,8) y para detectar el **carácter dudoso** (< 0,6), cuyas alternativas se prueban contra Luhn.
- Del diccionario de caracteres del modelo (miles de entradas, en su mayoría caracteres chinos) se embebe en el HTML **solo el mapa índice → carácter de los símbolos latinos** que la app necesita (dígitos, letras, signos): no se descarga nada con `fetch` y el CTC ignora el resto.

### PDF.js

- Build *legacy* (compatibilidad), importado con `import()` dinámico y worker real.
- `isEvalSupported: false` y `enableXfa: false`: mitigan **CVE-2024-4367** (ejecución de JS arbitrario vía fuentes), que afectaba a la 3.x usada en versiones anteriores.
- Solo se usa cuando el extractor JPEG nativo no basta.

### zxing-wasm

- Build IIFE del lector + `zxing_reader.wasm`.
- `prepareZXingModule({ overrides: { locateFile }, fireImmediately: true })`: fuerza la carga inmediata para detectar un fallo antes de necesitarla.
- `parseAAMVA` interpreta los campos del estándar AAMVA (DCS apellido, DAC nombre, DAQ número, DAK código postal…).

### Política de versiones

1. Versiones exactas en el código, nunca rangos.
2. Revisión periódica de las últimas estables.
3. Una actualización solo entra si el banco de pruebas da **igual o mejor** resultado. La migración Tesseract 5 → 7, ORT 1.20 → 1.31, ZXing 2.1 → 3.1 y PDF.js 3.11 → 6.5 dio una salida **idéntica campo por campo** en los 111 documentos y bajó la mediana de 5,6 s a 5,2 s.

## 5. Preprocesado de imagen


Todos los filtros se aplican en un canvas de trabajo (`drawEnhancedToScratchCanvas`) antes de pasar la imagen a Tesseract. PaddleOCR recibe la imagen casi sin tratar (su detector se entrenó con imágenes naturales), salvo la inversión automática y opciones de gris/nitidez.

### Filtros

| Filtro | Fórmula / idea | Para qué |
|---|---|---|
| `dark_ink` | `score = lum + 0,75·sat`, umbrales 75/155 | IDs: elimina guilloches y fondos de colores; deja solo tinta oscura y poco saturada. |
| `white_ink` | `min(R,G,B)` con umbrales fijos 82/138 | Tinta clara sobre tarjeta oscura o roja (el canal mínimo es alto solo si el píxel es blanco). |
| `white_auto` | Niveles automáticos del canal mínimo, de la mediana al percentil 95 | Números grabados gris tenue sobre tarjeta metálica azul (canal mínimo ~90): `white_ink` los borraba. |
| `adaptive` | Umbral local de Bradley (media de ventana con imagen integral) | Reflejos y sombras de fotos de móvil. |
| `gray` | Luminancia | Capturas de pantalla, MRZ. |
| `graystretch` | Luminancia con estiramiento 2–98 %, escala a ~2000 px | IDs de bajo contraste. |
| `screen` | Ampliación hasta 4,5× + realce de texto de color sobre blanco | Capturas de CRM pequeñas. |
| `invert` | Inversión | Interfaces oscuras. |
| `enhance` | Contraste + nitidez | Tarjetas claras. |
| Otsu (en recortes) | Umbral global óptimo, ambas polaridades | CVV y grupos de dígitos. |

Sufijos: `_hi` (alta resolución), `@N` (escala forzada, p. ej. `gray@3`).

### Orientación automática

- Tarjetas: pase rápido → `cardScore` (número plausible, vencimiento, palabras de red/banco). Si `< 6`, OCR de la imagen girada 180° y se queda la mejor. Si sigue débil o la imagen es más alta que ancha, 90° y 270°.
- IDs: misma lógica con la calidad del nombre (`nameQuality`) y la presencia de ZIP o MRZ.

### Enderezado

`estimateSkewDeg`: binariza, calcula el perfil de proyección horizontal para ángulos de −12° a +12° y elige el que maximiza la varianza (las líneas de texto alineadas producen picos marcados). Se rota solo si el ángulo es significativo.

### Recortes dirigidos

- **Zona de datos de IDs**: x 27–96 %, y 14–86 %; quita la foto y los bordes decorativos.
- **Grupos de dígitos**: cada palabra con dígitos detectada por Tesseract se recorta con margen, se escala a 48/64/80 px de alto y se binariza de 6 formas distintas antes de releer.
- **Titular de tarjeta**: la altura de la línea se estima por el ancho por carácter porque las cajas de Tesseract en tarjetas con textura salen demasiado altas.
- **CVV**: recorte a la derecha/debajo de la etiqueta, giro ±10° (el CVV suele estar en cursiva), Otsu en ambas polaridades.

### Por qué tantos filtros

No hay un filtro universal. En el banco de pruebas, cada filtro gana en una familia de documentos y pierde en otras. La estrategia es **varios pases baratos con filtros distintos + votación**, en lugar de buscar el filtro perfecto.

## 6. Fusión, validación y árbitros


Con varios motores y varios pases, cada campo tiene varias lecturas candidatas. Esta capa decide.

### Números de tarjeta

#### `reconcileCardNumbers`
1. Recoge todos los candidatos de 13–19 dígitos de todos los pases.
2. **Voto por posición** entre candidatos de la longitud dominante; una posición queda **bloqueada** si ≥ 80 % coincide.
3. Para las posiciones en disputa, prueba solo combinaciones **observadas** (no inventa dígitos).
4. Si queda **una única** posición débil, la deduce con Luhn (`luhnSolvedPos`) y la marca con aviso.
5. Filtra por plausibilidad: prefijo 2–6, longitud válida para la red (`isPlausiblePan`: Visa, Mastercard, Amex, Discover, Diners, JCB, UnionPay, Maestro, Mir).

> **Lección importante:** no confiar en una lectura suelta solo porque pasa Luhn. Dos errores pueden compensarse y pasar Luhn (~10 % de probabilidad). Ocurrió con una tarjeta real; desde entonces Luhn es un **filtro**, no una prueba de verdad.

#### Relectura con consenso (`rereadDigitGroups`)
Cada grupo de dígitos se relee aislado con 6 binarizaciones (Tesseract, PSM 7, solo dígitos) y con PaddleOCR. El consenso pesa 3 votos y decide antes que los pases de página. PaddleOCR vota con peso 3 (confianza ≥ 0,95) o 2 (≥ 0,8). Si PaddleOCR duda de un solo carácter (< 0,6), se prueban sus 10 alternativas y solo se acepta la **única** que pasa Luhn + red + longitud.

#### `fuseCardNumberEngines(paddleText, tessDigits)`
- Los grupos de 4 de PaddleOCR sustituyen a los de Tesseract.
- Un grupo de 3 (dígito rayado o tapado) se coloca donde coincide con Tesseract y Luhn resuelve el que falta.
- Solo se acepta si es una corrección de ≤ 3 dígitos o si Tesseract no tenía un número válido.

### Cadenas de texto (nombres, emails)

#### `fuseStrings`
1. **Voto posicional** entre lecturas de la misma longitud (la longitud más votada gana).
2. Si las longitudes difieren: **medoide de Levenshtein ponderado** (la lectura que minimiza la distancia ponderada a todas las demás).

#### Árbitros
- **Léxico de nombres frecuentes** (`NAME_LEXICON`): solo se aplica si alguna lectura ya deletreó ese nombre, o si está a una sola sustitución del **mapa de confusiones** (rn↔m, I↔l↔1, O↔0, S↔5, B↔8…).
- **Inicial suelta** antes de una palabra que empieza por la misma letra: ruido.
- **Email con el nombre**: cada lectura del email se corrige con palabras del nombre del cliente cuando la diferencia es una confusión de letra fina (i/j/l, o↔0, 1/2/3).
- **Lecturas truncadas** del email se empalman con la más larga.
- **Proveedores comunes**: `@CMAILCOM`, `@gmall`, `@hotmall` → dominio correcto. La regla I→l solo se aplica si el email tiene minúsculas.
- **s↔z final** en apellidos frecuentes.
- Letra suelta al final de un nombre de 3+ palabras: icono de menú (⋮) leído como letra.

### Titular de la tarjeta

`alignHolderWithReread` compara solo letras entre la lectura de Tesseract y la relectura de PaddleOCR, corrige letra a letra si la confianza media ≥ 0,85 y la diferencia ≤ 3 letras, y respeta guiones que Tesseract leyó como espacio. El titular de PaddleOCR reemplaza al de Tesseract solo si este falta o es mayormente palabras de ≤ 2 letras.

### Documentos de identidad

- **MRZ** (`validateMRZ`): dígitos de control ICAO 9303 (pesos 7-3-1) del número de documento, fecha de nacimiento, vencimiento y compuesto. Un resultado verificado se muestra con una etiqueta y gana.
- **Nombre** (`combineIdEngines`): MRZ verificada > mismas letras con más palabras > nombre más completo sin palabras basura de 2 letras > PaddleOCR.
- `pickFullerName`: solo añade palabras si el nombre nuevo contiene **todas** las del actual (nunca mezcla dos personas).

### Teléfonos de fichas CRM

`auditClientWithPaddle`: PaddleOCR relee cada teléfono (par `(XXX)` + `XXX-XXXX`) y reemplaza si la lectura es segura (confianza media ≥ 0,9; dígitos ≥ 0,6) y mayoritaria. Corrigió confusiones reales como 1↔7 y 9↔3.

### Ejemplo paso a paso: fusión multi-motor y recuperación con Luhn

Con un número de prueba **sintético** Visa válido según Luhn (`4347 6900 0000 0002`):

1. **Lecturas en conflicto:** Tesseract lee `4347 6900 0000 0008` (un dígito confundido; no pasa Luhn). PaddleOCR lee `4347 6900 0000 000?` con confianza baja (`0,42`) en el dígito #16.
2. **Voto posicional:** los dígitos #1–#15 tienen 100 % de coincidencia entre pases y quedan **bloqueados**; la posición #16 se aísla como única posición dudosa.
3. **Validación de dominio:** al haber **exactamente una** posición en disputa, se prueban `0`–`9` en el dígito #16 contra Luhn + prefijo Visa (`4`) + longitud válida (`16`). Solo el `2` cumple.
4. **Salida honesta:** el modal rellena `4347 6900 0000 0002` **y** añade un aviso visible `⚠` (`luhnSolvedPos`) para que la persona lo confirme frente a la tarjeta física.

### Principio general

> Un dato **deducido** nunca se presenta como **leído**. Toda deducción (Luhn, léxico, alineación) deja un aviso visible y el checklist humano tiene la última palabra.

## 7. Banco de pruebas OCR


Mejorar un OCR sin medir es adivinar. Cada cambio se evaluó contra el mismo conjunto de documentos ejecutando **la app real** en un navegador headless (Playwright + Chromium): un generador en Python crea documentos sintéticos (todos los datos inventados, PAN Luhn-válidos de prueba) con Pillow, el arnés sube cada imagen al modal de captura y guarda los campos leídos, y un puntuador los compara con la verdad por campo y por variante. Las herramientas están en `extras/ocr-lab/`.

### Conjunto sintético

111 imágenes, 285 campos evaluados:

- **6 diseños de tarjeta** (azul marino, negra, roja, plateada, blanca, verde azulado), anverso y reverso, con bancos, redes y titulares variados.
- **3 licencias de conducir** genéricas, **3 pasaportes** TD3 con MRZ válida, **1 permiso de trabajo** TD1, **1 matrícula consular**.
- **4 fichas de CRM** genéricas.
- Variantes por documento: limpia, baja resolución, girada 90°, girada 180°, «foto» inclinada con reflejo, desenfocada.

### Evolución de la puntuación

| Versión | Cambio principal | Sintético |
|---|---|---|
| Base | Tesseract, un pase | 73,3 % |
| v3 | Pipeline de tarjeta multi-pase, auto-rotación, enderezado, MRZ con dígitos de control | 95,4 % |
| v4 | Relectura dirigida de grupos de dígitos; Luhn como filtro, no como prueba | 96,1 % |
| v5 | PaddleOCR reconocedor como 2.º motor votante | 96,1 % (sin regresiones; arregla casos reales) |
| v7 | `white_auto` para tarjetas metálicas, CVV en panel de firma | 96,5 % |
| v10 | PaddleOCR detector + reconocedor de página completa, fusión entre motores | **96,8 %** |
| v14 | Motores locales y actualizados | 96,8 % (salida idéntica campo a campo; mediana 5,6 s → 5,2 s) |

Detalle final por campo:

| Campo | Aciertos |
|---|---|
| Número de tarjeta | 48/48 |
| Vencimiento | 48/48 |
| CVV | 21/21 |
| Titular | 36/36 |
| Banco | 34/36 |
| Nombre en ID | 48/48 |
| ZIP en ID | 24/24 |
| Fichas CRM (nombre / teléfono / email / ZIP) | 4/6 · 5/6 · 4/6 · 4/6 |

> La versión publicada de la app (diseño genérico, interfaz bilingüe) da exactamente el mismo 276/285, campo por campo, que la original.

Los fallos restantes del CRM sintético están en dos variantes extremas (113 px de alto en baja resolución y «foto» de una pantalla), fuera del uso real.

### Matriz de documentos reales (privada)

Los documentos sintéticos no capturan todo. Se construyó una matriz con **25 documentos reales** (fichas CRM, pasaportes, licencias, fotos de móvil) multiplicados por variantes de tamaño (67 %–300 %, Lanczos y bilineal, JPEG): **179 variantes, 577 comprobaciones**.

| Versión | Resultado |
|---|---|
| Antes de la fusión entre motores | 84,9 % (fichas a 67 %: 17/51) |
| Con PaddleOCR de página completa + fusión + árbitros | **577/577 (100 %)**, dos corridas idénticas |

Las copias de trabajo con datos reales se usaron solo en un entorno aislado y se borraron al terminar. **No se publican ni se guardan en el repositorio.**

### Reglas del banco

1. Ningún cambio entra si baja la puntuación sintética o la de la matriz.
2. Cero números de tarjeta erróneos marcados como válidos (métrica separada).
3. Los fallos se miran uno a uno (`OCRDUMP=1` guarda el texto OCR de cada pase).
4. Nada real en el repositorio.

### Pruebas unitarias

60 pruebas con `node:test` en `extras/qa-tests.js` (`node --test extras/qa-tests.js`): privacidad estática (sin APIs de almacenamiento, cookies, `XMLHttpRequest` ni `fetch(`), integridad del DOM, parsers de ID / tarjeta / CRM con textos OCR sintéticos que reproducen errores reales, cronogramas, centavos, fechas, formato TSV y la tabla de versiones de los motores.

## 8. Privacidad y seguridad


### Modelo de amenazas

| Riesgo | Mitigación |
|---|---|
| Fuga de datos a terceros (API de OCR, analítica) | Todo el OCR es local. La lógica de la app no hace peticiones de red; solo se descargan los motores (desde `motores/` o, si faltan, CDN con versión exacta). |
| Datos que quedan en el equipo | Cero persistencia: sin `localStorage`, `sessionStorage`, `indexedDB`, cookies. Tesseract con `cacheMethod: "none"`. Prueba estática en cada cambio. |
| Imágenes que quedan en memoria | Canvas a 0×0, `revokeObjectURL`, inputs vaciados, worker terminado al cerrar la captura (`wipeScannerMemory`). |
| Número de tarjeta visible por encima del hombro | Máscara opcional de dígitos en pantalla. |
| Dato erróneo aplicado sin darse cuenta | Checklist obligatorio + avisos ⚠ en datos deducidos + validación Luhn/MRZ visible. |
| PDF malicioso | PDF.js con `isEvalSupported: false` y `enableXfa: false` (CVE-2024-4367); el extractor propio solo copia bytes JPEG, no interpreta el PDF. |
| Servidor local opcional | `extras/server.js` escucha solo en `127.0.0.1`, sirve únicamente `index.html` y `motores/`, bloquea rutas con `../`. |
| Cadena de suministro | Versiones exactas, copia local revisada, licencias incluidas, sin `npm install` en producción. |
| Caché de versión vieja | Versión visible en la interfaz; recargar con Ctrl+F5 tras actualizar. |
| Capa de idioma | Solo traduce textos de la interfaz; no guarda nada y no usa reglas de frases que puedan alterar datos del cliente. |

### PII en desarrollo

- Las pruebas usan **solo datos sintéticos** (PAN de prueba Luhn-válidos, nombres inventados).
- Los documentos reales se procesaron solo en entornos efímeros para medir y se borraron.
- El repositorio no contiene capturas, PDFs ni textos de clientes.

### Lo que esta app NO es

No es un sistema certificado PCI-DSS ni un almacén de datos de tarjetas. Es una herramienta de transcripción asistida que no guarda nada; el formulario impreso es el registro.

## 9. Módulo de cronograma de pagos


La parte de negocio de la app: convertir un monto financiado en un plan de cuotas imprimible. Es lógica pura en el primer script y está cubierta por pruebas.

### Reglas típicas (configurables, no fijas)

- Liquidar en **≤ 2 meses**, normalmente **7 pagos** semanales o cada 2 semanas.
- **Cuotas iguales exactas con centavos**; la última absorbe el resto (o redondeo a un paso configurable).
- A veces un **primer pago adelantado** distinto (p. ej. una parte a los 3 días y el resto en cuotas normales).
- Si el cliente tiene **otro compromiso de pago** en una fecha conocida (p. ej. la primera cuota de otra financiación), se **salta la cuota que cae en esa semana** (lunes–domingo) y las siguientes se corren un periodo.

### Funciones

| Función | Qué hace |
|---|---|
| `buildPaymentPlan(opts)` | Genera filas `{ dateISO, amountCents, isAdvance, holdSkip, skippedPeriods }` a partir de monto, frecuencia, número de pagos, adelanto y fecha a evitar. |
| `splitEvenInstallments` | Reparte en centavos enteros; la última cuota lleva el resto. |
| `summarizePlanRows` | Total, fecha final, días por encima del límite de 2 meses. |
| `suggestPlanCount` | 7 pagos, o los que quepan en 2 meses con cuota mínima. |
| `generateSchedule` | Generador avanzado: semanal, quincenal 14 días, días 1/15 o 15/30, cuota inicial + resto. |
| `addMonthsISO`, `daysBetweenISO`, `weekBoundsISO` | Fechas locales sin `new Date('YYYY-MM-DD')` (que se interpreta como UTC y desplaza un día). |
| `buildExcelTsvRow` | Fila TSV para pegar en la hoja de control: fecha, cliente, banco, tarjeta, vencimiento, CVV, monto y «fecha monto» por cuota. |

### Ejemplo (datos ficticios)

```text
Monto $1,400.00 · cada 2 semanas · 7 pagos · inicio 01/09/2027 · otro compromiso el 02/05/2027 (semana lun 02/01–dom 02/07)
#1  01/09/2027   $200.00
#2  01/23/2027   $200.00
    (02/06/2027 saltada — cae en la semana del compromiso 02/01–02/07)
#3  02/20/2027   $200.00  ← desplazada +1 periodo (holdSkip: true)
#4  03/06/2027   $200.00
...
```

### Interfaz

Plan por defecto que se regenera en vivo al cambiar monto o cualquier control; resumen en verde si termina dentro del límite y en ámbar si se pasa. Opciones avanzadas (sugerencias, generador manual, botones por fila para saltar o deshacer) quedan plegadas para no confundir.

### Impresión

`@page { size: letter portrait; margin: 0 }`, dos hojas de 8,5 × 10,85 in con `overflow: hidden`, salto de página solo tras la primera. Tabla de cuotas con mínimo 9 filas y modo compacto si hay más. La hoja impresa sale en el idioma activo.

## 10. Despliegue y operación

### Opción A · Abrir el archivo

Doble clic en `index.html` (o abrirlo en Chrome / Edge / Firefox). Funciona todo; la primera vez que se escanea, los motores de OCR se descargan de jsDelivr en las versiones exactas fijadas, así que para leer hace falta internet. Formulario, cronograma, impresión y entrada manual funcionan sin conexión.

### Opción B · Cualquier hosting estático

Subir `index.html` a cualquier servidor web (Apache, Nginx, GitHub Pages…). Mismo comportamiento que la opción A.

### Opción C · Lectura totalmente sin internet

El repositorio ya incluye los motores en `extras/motores/`. Ejecuta `node extras/server.js` (o doble clic en `extras/iniciar.bat` en Windows) y abre `http://127.0.0.1:8765/`: el servidor (Node, sin dependencias, solo en `127.0.0.1`) sirve `index.html` y los motores con los tipos MIME correctos. Los navegadores no permiten workers ni WebAssembly desde `file://`, por eso hace falta HTTP. La app prueba primero `motores/` y, si falla, el CDN.

En tu propio servidor web, copia `extras/motores/` junto a `index.html` con el nombre `motores/`. Su contenido:

```
motores/
├── tesseract/   tesseract.min.js, worker.min.js, core/tesseract-core-*lstm.wasm.js, lang/eng.traineddata.gz
├── paddle/      ort/ort.wasm.min.js, ort/ort-wasm-simd-threaded.{mjs,wasm}, modelos/ch_PP-OCRv4_{det,rec}_infer.onnx
├── pdfjs/       pdf.min.mjs, pdf.worker.min.mjs          (build legacy de pdfjs-dist)
└── zxing/       index.js, zxing_reader.wasm               (lector IIFE de zxing-wasm)
```

Para regenerarla, los archivos salen de npm en las versiones de la tabla `MOTORES` (`extras/ocr-lab/build_motores.sh` lo hace): `tesseract.js@7.0.0`, `tesseract.js-core@7.0.0`, `@tesseract.js-data/eng` (4.0.0_best_int), `onnxruntime-web@1.31.1`, `@gutenye/ocr-models@1.4.2`, `pdfjs-dist@6.5.438`, `zxing-wasm@3.1.9`; conserva sus licencias.

En Apache, `motores/` necesita este `.htaccess` (ya incluido):

```apache
<IfModule mod_mime.c>
  AddType application/wasm .wasm
  AddType text/javascript .mjs
  AddType application/octet-stream .onnx
  # El idioma de Tesseract ya viene comprimido: entregarlo tal cual
  RemoveEncoding .gz
  AddType application/octet-stream .gz
</IfModule>
<IfModule mod_headers.c>
  Header set Cache-Control "public, max-age=86400"
</IfModule>
```

`RemoveEncoding .gz` evita que Apache envíe el modelo de idioma con `Content-Encoding: gzip`. Probado en Apache 2.4 con HTTPS: cero peticiones externas.

| Situación | Qué funciona |
|---|---|
| Con internet, sin `motores/` | Todo. |
| `extras/server.js` o `motores/` servida por HTTP | Todo, sin internet. |
| Sin internet ni `motores/` | Formulario, cronograma, impresión, extracción nativa de imágenes de PDF, entrada manual y lector USB PDF417. |

### Actualizar motores

Solo versiones fijas. Una versión nueva se adopta solo si el banco de pruebas da un resultado igual o mejor; entonces se actualiza la tabla `MOTORES` (y `motores/`, si se usa).

### Idioma

La interfaz se abre en el idioma del navegador. Para forzarlo: `index.html?lang=es` o `?lang=en`, o el botón EN / ES de la barra lateral. La hoja impresa sale en el idioma activo.

### Versión visible

La interfaz muestra la versión de la app. Si algo falla justo después de actualizar, compara la versión y recarga con Ctrl+F5: una pestaña abierta antes de reemplazar el archivo sigue con el código viejo.

## 11. Lecciones aprendidas


### Lo que funcionó

1. **Dos motores con arquitecturas distintas > un motor muy afinado.** PaddleOCR (detector DB + CTC) y Tesseract (LSTM) fallan en sitios distintos. La fusión llevó la matriz real de 84,9 % a 100 %.
2. **El dominio es el mejor árbitro.** Luhn, longitudes por red, dígitos de control MRZ, formatos de teléfono y un léxico de nombres resuelven conflictos que ningún motor resuelve solo.
3. **Releer pequeño, no leer mejor.** Recortar cada grupo de dígitos, ampliarlo y releerlo aislado con varias binarizaciones arregló errores que ningún ajuste global arreglaba.
4. **Escalar según el texto, no según la imagen.** Calcular el zoom de Tesseract a partir de la altura media de las cajas detectadas hizo que capturas de 67 % a 300 % funcionen igual.
5. **Medir con la app real.** El arnés ejecuta el mismo `index.html` que usa el usuario, no una copia del pipeline.
6. **Humano en el bucle.** El checklist obligatorio convierte un 99 % en un proceso fiable.

### Lo que costó aprender

- **`/Rotate` del PDF**: sin aplicarlo, el OCR del anverso de los IDs escaneados era basura.
- **Luhn no es prueba de verdad**: dos errores pueden compensarse; pasó con una tarjeta real.
- **Las cajas de Tesseract mienten** en fondos con textura: salen demasiado altas. Mejor estimar la altura por ancho/carácter.
- **Un filtro que ayuda a una tarjeta borra otra**: `white_ink` con umbrales fijos hacía invisibles los números grabados de una tarjeta metálica; hizo falta `white_auto` con niveles automáticos.
- **El OCR confunde puntuación**: comas leídas como puntos rompían direcciones.
- **Estado entre capturas**: pegar la ficha de otro cliente sin cerrar la ventana mezclaba datos; se detecta comparando palabras del nombre.
- **Pestañas viejas**: «no funciona» tras actualizar era a menudo una pestaña con la versión anterior; de ahí la versión visible y `no-store`.
- **Interfaz**: una versión funcionalmente completa pero con demasiados controles a la vista confundía; la reorganización en 3 pasos con opciones plegadas resolvió más que cualquier mejora técnica.

### Qué haríamos distinto

- Empezar el banco de pruebas **el primer día**, no tras la primera versión.
- Separar desde el inicio la lógica pura en un módulo propio (en este proyecto lo está, pero dentro del mismo HTML).
- Explorar un modelo de reconocimiento afinado para dígitos de tarjetas (PaddleOCR permite *fine-tuning*) en lugar de solo heurísticas.
- Evaluar WebGPU cuando su soporte sea universal, para bajar el tiempo de la tarjeta por ambas caras (~18 s).

## 12. Glosario de conceptos clave

| Término | Qué significa en este proyecto |
|---|---|
| **AAMVA / PDF417** | Estándar norteamericano de licencias de conducir codificado en el código de barras 2D del reverso (campos `DCS`, `DAC`, `DAK`). |
| **MRZ e ICAO 9303** | Zona legible por máquina en pasaportes (TD3) y permisos/IDs (TD1), validada con dígitos de control módulo 10 (pesos `7-3-1`). |
| **Luhn (módulo 10)** | Fórmula de verificación de números de tarjeta. Aquí se usa como **filtro** (no como prueba), pues dos errores de OCR pueden compensarse. |
| **DBNet (Differentiable Binarization)** | Red detectora de PaddleOCR que localiza cajas de texto sobre fondos complejos o de color. |
| **Decodificación CTC** | *Connectionist Temporal Classification*, usada por el reconocedor de PaddleOCR; entrega una probabilidad por carácter. |
| **PSM (Page Segmentation Mode)** | Parámetro de Tesseract que describe la disposición de la página (p. ej. `6` = bloque, `7` = una línea, `11` = texto disperso). |
| **Umbrales de Otsu y Bradley** | Algoritmos de binarización: Otsu elige un umbral global óptimo (útil en recortes limpios); Bradley se adapta localmente por ventana (útil con reflejos y sombras). |
| **Medoide de Levenshtein** | Cuando las lecturas candidatas tienen distinta longitud, la cadena cuya distancia de edición ponderada al resto es mínima. |
| **`/DCTDecode` y `/Rotate`** | Marcadores del diccionario PDF que indican un flujo JPEG embebido y el ángulo de rotación de la página (`0`/`90`/`180`/`270`). |
