"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const htmlPath = path.join(__dirname, "..", "index.html");
const html = fs.readFileSync(htmlPath, "utf8");

// Load the first <script> block (AppLogic pure module) without any DOM
function loadAppLogic() {
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, "Pure logic <script> block not found in index.html");
  const mod = { exports: {} };
  const fn = new Function("module", "exports", match[1]);
  fn(mod, mod.exports);
  return mod.exports;
}

const L = loadAppLogic();

/* =========================================================================
   1. STATIC PRIVACY, SECURITY & DOM INTEGRITY QA AUDIT
   ========================================================================= */
test("Privacy audit: zero persistent storage or exfiltration APIs", () => {
  const forbidden = [
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "document.cookie",
    "XMLHttpRequest",
    "fetch("
  ];
  for (const token of forbidden) {
    assert.ok(
      !html.includes(token),
      `Forbidden persistence/network token found in index.html: ${token}`
    );
  }
});

test("Security audit: autocomplete=off on form and all sensitive fields", () => {
  assert.match(html, /<form[^>]*id="mainForm"[^>]*autocomplete="off"/);
  for (const id of [
    "buyerName",
    "cardBank",
    "cardNumber",
    "cardCvv",
    "cardZip",
    "cardExp",
    "usbBarcodeInput",
    "modalUsbInput"
  ]) {
    const re = new RegExp(`id="${id}"[^>]*autocomplete="off"|autocomplete="off"[^>]*id="${id}"`);
    assert.match(html, re, `Input #${id} must declare autocomplete="off"`);
  }
});

test("DOM integrity: every els.<key> maps to a valid id in HTML", () => {
  const elsMatch = html.match(/const els = \{([\s\S]*?)\n      \};/);
  assert.ok(elsMatch, "els object not found");
  const definedKeys = new Set();
  for (const m of elsMatch[1].matchAll(/(\w+)\s*:\s*document\.getElementById\("([^"]+)"\)/g)) {
    definedKeys.add(m[1]);
    assert.ok(
      html.includes(`id="${m[2]}"`),
      `HTML element id="${m[2]}" missing for els.${m[1]}`
    );
  }
  const usedKeys = new Set();
  for (const m of html.matchAll(/\bels\.(\w+)\b/g)) {
    usedKeys.add(m[1]);
  }
  const missing = [...usedKeys].filter((k) => !definedKeys.has(k));
  assert.deepEqual(missing, [], `Undefined els keys referenced: ${missing.join(", ")}`);
});

test("Ephemeral cleanup hooks, PDF viewer DOM elements, and pdf.js hardening present", () => {
  assert.ok(html.includes("wipeScannerMemory"));
  assert.ok(html.includes("wipeRefViewer"));
  assert.ok(html.includes('"pagehide"'));
  assert.ok(html.includes('"beforeunload"'));
  assert.match(html, /id="scanFileInput"[^>]*accept="image\/\*,\.pdf,application\/pdf"/);
  assert.match(html, /id="refFileInput"[^>]*accept="application\/pdf,\.pdf,image\/\*"/);
  for (const id of [
    "btnOpenRefViewer",
    "refViewerCard",
    "refCanvas",
    "refPdfIframe",
    "btnCloseRefViewer",
    "modalPreviewBox",
    "modalPreviewCanvas"
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing PDF viewer element #${id}`);
  }
  assert.ok(html.includes("isEvalSupported: false"), "pdf.js must run with isEvalSupported: false (CVE-2024-4367)");
  assert.ok(html.includes("zxing-wasm@") && html.includes("prepareZXingModule"), "Must use C++ zxing-wasm WebAssembly PDF417 engine");
});

test("Native PDF /DCTDecode JPEG stream extractor recovers embedded multi-page JPEGs", () => {
  // Build synthetic PDF with two >512-byte JPEG streams (0xFF 0xD8 0xFF ... 0xFF 0xD9)
  const makeFakeJpeg = (fillByte) => {
    const b = Buffer.alloc(600, fillByte);
    b[0] = 0xff;
    b[1] = 0xd8;
    b[2] = 0xff;
    b[b.length - 2] = 0xff;
    b[b.length - 1] = 0xd9;
    return b;
  };
  const j1 = makeFakeJpeg(0x41);
  const j2 = makeFakeJpeg(0x42);
  const pdfBuf = Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj\n<< /Filter /DCTDecode >>\nstream\r\n", "latin1"),
    j1,
    Buffer.from("\r\nendstream\nendobj\n2 0 obj\n<< /Filter /DCTDecode >>\nstream\n", "latin1"),
    j2,
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1")
  ]);

  const extracted = L.extractEmbeddedJpegsFromPdf(new Uint8Array(pdfBuf));
  assert.equal(extracted.length, 2);
  assert.equal(extracted[0].length, 600);
  assert.equal(extracted[1].length, 600);
  assert.equal(extracted[0][0], 0xff);
  assert.equal(extracted[0][599], 0xd9);
  assert.equal(extracted[1][10], 0x42);

  // Also test extractPdfPageRotations honoring /Kids order and per-page /Rotate 180
  const rotPdf = Buffer.from(
    "%PDF-1.4\n3 0 obj\n<< /Type /Pages /Count 2 /Kids [4 0 R 5 0 R] >>\nendobj\n" +
      "4 0 obj\n<< /Type /Page /Parent 3 0 R /Rotate 180 >>\nendobj\n" +
      "5 0 obj\n<< /Type /Page /Parent 3 0 R >>\nendobj\n%%EOF",
    "latin1"
  );
  assert.deepEqual(L.extractPdfPageRotations(new Uint8Array(rotPdf)), [180, 0]);
});

/* =========================================================================
   2. ID PARSING UNIT TESTS (MARYLAND ID, AAMVA PDF417, MRZ, DUAL-SIDE MERGE)
   ========================================================================= */
test("Maryland Identification Card front OCR format (multi-line labels + MD ZIP)", () => {
  const mdFrontOcr = [
    "MARYLAND USA",
    "Identification Card",
    "LIMITED TERM",
    "Customer identifier",
    "MD-0000000000",
    "Family name",
    "MARTINEZ LOPEZ",
    "Given names",
    "CARLOS DANIEL",
    "Address",
    "230 N SAMPLE AVE",
    "SPRINGFIELD MD 21224",
    "Date of birth",
    "01/08/2003",
    "Sex M Height 5'-08\" Weight 210",
    "Date of issue 08/31/2026 Date of exp 05/04/2030"
  ].join("\n");

  const parsed = L.parseIDText(mdFrontOcr);
  assert.equal(parsed.fullName, "Carlos Daniel Martinez Lopez");
  assert.equal(parsed.zip, "21224");
});

test("Maryland Identification Card with comma before ZIP and single-line labels", () => {
  const ocr = [
    "Family name: RIVERA GOMEZ",
    "Given names: ANA SOFIA",
    "SPRINGFIELD, MD 21224-1234"
  ].join("\n");
  const parsed = L.parseIDText(ocr);
  assert.equal(parsed.fullName, "Ana Sofia Rivera Gomez");
  assert.equal(parsed.zip, "21224");
});

test("Maryland DL structural anchor fallback when red Family/Given micro-labels are dropped by OCR", () => {
  const darkInkOcr = [
    "MARYLAND",
    "Driver's License",
    "NOT FOR FEDERAL IDENTIFICATION",
    "MD-10000000000",
    "SILVA DE SOUZA FILHO",
    "PEDRO LUCAS",
    "1032 SAMPLE CIR",
    "HAGERSTOWN MD 21742",
    "12/03/2001 M 5'-09\" 134 12/03/2032"
  ].join("\n");
  const parsed = L.parseIDText(darkInkOcr);
  assert.equal(parsed.fullName, "Pedro Lucas Silva De Souza Filho");
  assert.equal(parsed.zip, "21742");
});

test("Maryland/US Driver License back AAMVA PDF417 payload", () => {
  const aamva = [
    "@",
    "\x1e\rANSI 636003090002DL00410278ZM03190055DLDAQMD0000000000",
    "DCSMARTINEZ LOPEZ",
    "DACCARLOS",
    "DADDANIEL",
    "DAG230 N SAMPLE AVE",
    "DAISPRINGFIELD",
    "DAJMD",
    "DAK212240000  "
  ].join("\n");

  const parsed = L.parseAAMVA(aamva);
  assert.equal(parsed.fullName, "Carlos Daniel Martinez Lopez");
  assert.equal(parsed.zip, "21224");

  // Also test ZXingWASM escaped <LF> tokens and AAMVA 2016+ truncation tags (DDFN/DDGN/DDEN/DCAC)
  const zxingEscaped = "@<LF><RS><CR>ANSI 636003100102DL00410278<LF>DCSMARTINEZ LOPEZ<LF>DDEN<LF>DACCARLOS<LF>DDFN<LF>DADDANIEL<LF>DDGN<LF>DCAC<LF>DAK212240000<LF>";
  const parsedEsc = L.parseAAMVA(zxingEscaped);
  assert.equal(parsedEsc.fullName, "Carlos Daniel Martinez Lopez");
  assert.equal(parsedEsc.zip, "21224");
});

test("Passport TD3 MRZ and classic LN/FN license formats", () => {
  const mrz = "P<USAMARTINEZ<LOPEZ<<CARLOS<DANIEL<<<<<<<<<<<<\n1234567890USA0301081M3005048<<<<<<<<<<<<<<04";
  const resMrz = L.parseIDText(mrz);
  assert.equal(resMrz.fullName, "Carlos Daniel Martinez Lopez");

  const classic = "1 LAST NAME: PEREZ\n2 FIRST NAME: MARIA\nMIAMI FL 33172";
  const resClassic = L.parseIDText(classic);
  assert.equal(resClassic.fullName, "Maria Perez");
  assert.equal(resClassic.zip, "33172");
});

test("Barcode-free IDs: Multilingual Passport VIZ, noisy MRZ filler, TD1 EAD/Green Card, Matrícula Consular & single-line ID", () => {
  // 1. Passport visual zone (no MRZ, slash-separated multilingual labels)
  const passportViz = [
    "PASAPORTE / PASSPORT",
    "Surname / Nom / Apellidos",
    "MARTINEZ LOPEZ",
    "Given names / Prénoms / Nombres",
    "CARLOS DANIEL",
    "Nationality / Nacionalidad"
  ].join("\n");
  assert.equal(L.parseIDText(passportViz).fullName, "Carlos Daniel Martinez Lopez");

  // 2. Passport MRZ with noisy OCR trailing filler chevrons (<K<<C<<)
  const noisyMrz = "P<VENMARTINEZ<LOPEZ<<CARLOS<DANIEL<<<K<<C<<";
  assert.equal(L.parseIDText(noisyMrz).fullName, "Carlos Daniel Martinez Lopez");

  // 3. US EAD / Green Card TD1 3-line MRZ
  const td1 = [
    "C1USA0000000001SRC0000000000<<",
    "0301081M3005048VEN<<<<<<<<<<<4",
    "MARTINEZ<LOPEZ<<CARLOS<DANIEL<"
  ].join("\n");
  assert.equal(L.parseIDText(td1).fullName, "Carlos Daniel Martinez Lopez");

  // 4. Matrícula Consular / Cédula with Primer + Segundo Apellido and OCR-noisy US ZIP (752O1 -> 75201)
  const consular = [
    "MATRICULA CONSULAR",
    "PRIMER APELLIDO / FIRST SURNAME",
    "MARTINEZ",
    "SEGUNDO APELLIDO / SECOND SURNAME",
    "LOPEZ",
    "NOMBRES / GIVEN NAMES",
    "CARLOS DANIEL",
    "DOMICILIO: 500 MAIN ST DALLAS TX 752O1"
  ].join("\n");
  const resCons = L.parseIDText(consular);
  assert.equal(resCons.fullName, "Carlos Daniel Martinez Lopez");
  assert.equal(resCons.zip, "75201");

  // 5. Single-line full name US ID without barcode or numeric tags
  const singleLineId = "DL 998877665\nJUAN CARLOS PEREZ\n500 MAIN ST\nMIAMI FL 33172";
  const resSingle = L.parseIDText(singleLineId);
  assert.equal(resSingle.fullName, "Juan Carlos Perez");
  assert.equal(resSingle.zip, "33172");
});

test("Dual-side ID merge combines Front (with ZIP) + Back (with middle name)", () => {
  const front = { fullName: "Carlos Martinez", zip: "21224" };
  const back = { fullName: "Carlos Daniel Martinez Lopez", zip: "" };
  const merged = L.mergeIdResults(front, back);
  assert.equal(merged.fullName, "Carlos Daniel Martinez Lopez");
  assert.equal(merged.zip, "21224");
});

/* =========================================================================
   3. DARK CARD PARSING UNIT TESTS (CHASE DEBIT FRONT + BACK, LUHN, AMEX, MERGE)
   ========================================================================= */
test("Dark themed Chase Visa Debit Front-only OCR ignores STAR WARS slogan", () => {
  const frontOcr = [
    "STAR",
    "WARS",
    "CHASE",
    "DEBIT",
    "CARLOS MARTINEZ LOPEZ",
    "VISA"
  ].join("\n");

  const parsed = L.parseCardText(frontOcr, 26);
  assert.equal(parsed.bank, "Chase");
  assert.equal(parsed.cardholder, "Carlos Martinez Lopez");
  assert.equal(parsed.cardNumber, "");
});

test("Chase Visa Debit Back OCR (Luhn-valid test PAN, GOOD THRU 12/31, CVV, ignores 04/07/26 & phones)", () => {
  // Synthetic Luhn-valid Visa Debit test number sharing Chase 434769 BIN
  const backOcr = [
    "GD 50477683 04/07/26 9402",
    "Visit DisneyDebit.com",
    "RPDDVADR",
    "Questions? Visit chase.com/bankinghelp",
    "CARLOS MARTINEZ LOPEZ",
    "4347 6900 0000 0002",
    "GOOD",
    "THRU 12/31",
    "CVV 815",
    "chase.com | 1-800-555-0111 | Int'l: 1-800-555-0122",
    "Part of the Disney Visa Card Program",
    "THIS CARD IS THE PROPERTY OF JPMORGAN CHASE BANK, N.A."
  ].join("\n");

  const parsed = L.parseCardText(backOcr, 26);
  assert.equal(parsed.bank, "Chase");
  assert.equal(parsed.cardNumber, "4347 6900 0000 0002");
  assert.equal(parsed.luhnValid, true);
  assert.equal(parsed.network, "Visa");
  assert.equal(parsed.expiry, "12/31");
  assert.equal(parsed.cvv, "815");
  assert.equal(parsed.cardholder, "Carlos Martinez Lopez");
});

test("Card number detection ignores 10-11 digit phone numbers and malformed 3-part print dates", () => {
  const ocr = [
    "Questions? Call 1-800-555-0133 or Int'l 1-800-555-0122",
    "Printed 04/07/26",
    "EXP 09/30"
  ].join("\n");
  const parsed = L.parseCardText(ocr, 26);
  assert.equal(parsed.cardNumber, "");
  assert.equal(parsed.expiry, "09/30");

  // Also test CVV when OCR reads tiny 'CVV' as 'CW' or drops label after MM/YY
  const sameLineCvv = "4347 6900 0000 0002\nGOOD 12/31   8I5\nCHASE";
  const p2 = L.parseCardText(sameLineCvv, 26);
  assert.equal(p2.expiry, "12/31");
  assert.equal(p2.cvv, "815");
});

test("mergeCardResults combines Front + Back and prefers Luhn-valid number over invalid OCR pass", () => {
  const pass1BadLuhn = {
    cardNumber: "4347 6900 0000 0001",
    rawDigits: "4347690000000001",
    luhnValid: false,
    network: "Visa",
    expiry: "",
    cvv: "",
    bank: "Chase",
    cardholder: "Carlos Martinez Lopez"
  };
  const pass2GoodLuhn = {
    cardNumber: "4347 6900 0000 0002",
    rawDigits: "4347690000000002",
    luhnValid: true,
    network: "Visa",
    expiry: "12/31",
    cvv: "815",
    bank: "Chase",
    cardholder: ""
  };
  const merged = L.mergeCardResults(pass1BadLuhn, pass2GoodLuhn);
  assert.equal(merged.cardNumber, "4347 6900 0000 0002");
  assert.equal(merged.luhnValid, true);
  assert.equal(merged.expiry, "12/31");
  assert.equal(merged.cvv, "815");
  assert.equal(merged.bank, "Chase");
  assert.equal(merged.cardholder, "Carlos Martinez Lopez");
});

test("Noisy OCR digit recovery (O->0, I->1, S->5), Amex 4-6-5 formatting, and invalid Luhn check", () => {
  // 4147 2012 3456 7899 is Luhn-valid; 4147 2012 3456 7898 is invalid
  const noisy = "CHASE\n4I47 2O12 3456 7899\nVALID THRU 08/29";
  const res = L.parseCardText(noisy, 26);
  assert.equal(res.cardNumber, "4147 2012 3456 7899");
  assert.equal(res.luhnValid, true);

  assert.equal(L.isValidLuhn("4147201234567898"), false);
  assert.equal(L.formatCardNumber("378282246310005"), "3782 822463 10005");
  assert.equal(L.detectCardNetwork("378282246310005"), "American Express");
  assert.equal(L.detectBank("", "4347690000000002"), "Chase");
});

/* =========================================================================
   4. PAYMENT SCHEDULE ENGINE & DATE MATH TESTS
   ========================================================================= */
test("Loan $2,500: initial $1,000 + $500 biweekly", () => {
  const rows = L.generateSchedule({
    totalCents: 250000,
    mode: "init_biweekly",
    startDate: "2026-12-18",
    initialCents: 100000,
    calcType: "byAmount",
    installmentCents: 50000
  });
  assert.deepEqual(
    rows.map((r) => r.amountCents),
    [100000, 50000, 50000, 50000]
  );
  assert.deepEqual(
    rows.map((r) => r.dateISO),
    ["2026-12-18", "2027-01-01", "2027-01-15", "2027-01-29"]
  );
});

test("Weekly schedule skipping payment #4 week and resuming on week 5 + row shifting", () => {
  const rows = L.generateSchedule({
    totalCents: 250000,
    mode: "weekly",
    startDate: "2026-12-18",
    calcType: "byAmount",
    installmentCents: 50000,
    skipBeforePayment: 4,
    skipPeriodsCount: 1
  });
  assert.deepEqual(
    rows.map((r) => r.dateISO),
    ["2026-12-18", "2026-12-25", "2027-01-01", "2027-01-15", "2027-01-22"]
  );
  assert.equal(rows[3].skippedPeriods, 1);

  const pulledBack = L.shiftScheduleFromRow(rows, 3, "weekly", -1);
  assert.deepEqual(
    pulledBack.map((r) => r.dateISO),
    ["2026-12-18", "2026-12-25", "2027-01-01", "2027-01-08", "2027-01-15"]
  );
  assert.equal(pulledBack[3].skippedPeriods, 0);
});

test("Uneven fixed installment & exact-cent byCount rounding", () => {
  const uneven = L.generateSchedule({
    totalCents: 250000,
    mode: "init_weekly",
    startDate: "2026-12-18",
    initialCents: 100000,
    calcType: "byAmount",
    installmentCents: 40000
  });
  assert.deepEqual(
    uneven.map((r) => r.amountCents),
    [100000, 40000, 40000, 40000, 30000]
  );
  assert.equal(uneven.reduce((a, r) => a + r.amountCents, 0), 250000);

  const split3 = L.generateSchedule({
    totalCents: 100000,
    mode: "weekly",
    startDate: "2026-12-18",
    calcType: "byCount",
    installmentCount: 3
  });
  assert.deepEqual(
    split3.map((r) => r.amountCents),
    [33333, 33333, 33334]
  );
});

test("Semi-monthly 1_15 and 15_30 rules across year-end and Feb leap/non-leap", () => {
  assert.equal(L.stepSemiMonthlyISO("2026-02-15", 1, "15_30"), "2026-02-28");
  assert.equal(L.stepSemiMonthlyISO("2026-02-28", 1, "15_30"), "2026-03-15");
  assert.equal(L.stepSemiMonthlyISO("2028-02-15", 1, "15_30"), "2028-02-29");
  assert.equal(L.stepSemiMonthlyISO("2026-12-15", 1, "1_15"), "2027-01-01");
  assert.equal(L.stepSemiMonthlyISO("2027-01-01", -1, "1_15"), "2026-12-15");
});

test("All dynamic suggestions across loan sizes sum exactly to loan amount", () => {
  for (const loanCents of [50000, 120000, 150000, 200000, 250000, 350000]) {
    const suggestions = L.buildSuggestions(loanCents, "2026-12-18");
    assert.ok(suggestions.length >= 4, `Expected >=4 suggestions for ${loanCents}`);
    for (const s of suggestions) {
      const rows = L.generateSchedule(
        Object.assign({ totalCents: loanCents, startDate: "2026-12-18" }, s.config)
      );
      const sum = rows.reduce((acc, r) => acc + r.amountCents, 0);
      assert.equal(sum, loanCents, `Suggestion ${s.id} mismatch for ${loanCents}`);
    }
  }
});

test("Date display formatting and parsing (MDY & DMY) without UTC shift", () => {
  assert.equal(L.formatDisplayDate("2026-12-13", "MDY"), "12/13/2026");
  assert.equal(L.formatDisplayDate("2026-12-13", "DMY"), "13/12/2026");
  assert.equal(L.parseDisplayDateToISO("12/13/2026", "MDY"), "2026-12-13");
  assert.equal(L.parseDisplayDateToISO("13/12/2026", "DMY"), "2026-12-13");
  assert.equal(L.parseDisplayDateToISO("02/29/2026", "MDY"), null);
  assert.equal(L.parseDisplayDateToISO("02/29/2028", "MDY"), "2028-02-29");
});

test("Placeholder logo embedded, 2-page print CSS, and checklist elements present", () => {
  assert.ok(!html.includes("LOGO_DATA_URI_PLACEHOLDER"), "Logo placeholder must be replaced");
  assert.match(html, /<img\s+src="data:image\/svg\+xml;base64,[A-Za-z0-9+/=]{200,}"[^>]*class="brand-logo-img"/);
  assert.match(html, /height:\s*10\.85in\s*!important/);
  assert.match(html, /#sheet1\s*\{[\s\S]*?break-after:\s*page\s*!important/);
  assert.match(html, /#sheet2\s*\{[\s\S]*?break-after:\s*avoid\s*!important/);
  for (const id of ["sidebarLoanInput", "notaLoanInput", "verifyChecklistBox", "chkCardCvv", "btnCopyExcel", "excelTsvPreview"]) {
    assert.ok(html.includes(`id="${id}"`), `Missing element #${id}`);
  }
});

test("Nota Importante loan + 15% moratoria calculation and exact Excel TSV row format", () => {
  assert.equal(L.formatLateFeeNote(0), "");
  assert.equal(L.formatLateFeeNote(250000), "$2,500.00 (15%: $375.00)");
  assert.equal(L.formatLateFeeNote(120000), "$1,200.00 (15%: $180.00)");

  // Exact structural match to user's Excel TSV example (using synthetic test card digits)
  const tsv = L.buildExcelTsvRow({
    docDateISO: "2026-09-09",
    buyerName: "Carlos Martinez",
    bank: "Wells Fargo",
    cardNumber: "4347 6900 0000 0002",
    expiry: "09/29",
    cvv: "385",
    loanCents: 120000,
    includeBlankCol: true,
    minPaymentCols: 7,
    scheduleRows: [
      { dateISO: "2026-09-25", amountCents: 40000 },
      { dateISO: "2026-10-09", amountCents: 40000 },
      { dateISO: "2026-10-23", amountCents: 40000 }
    ]
  });

  assert.equal(
    tsv,
    "9/9/26\tCarlos Martinez\tWells Fargo\t4347690000000002\t09/29\t385\t1200\t\t9/25/26 400\t10/9/26 400\t10/23/26 400\t\t\t\t"
  );
  assert.equal(tsv.split("\t").length, 15);
});

/* =========================================================================
   CLIENT CARD (CRM screenshot / copied text) + CREDIT-UNION CARD FORMATS
   All values below are synthetic test data (no real customer PII).
   ========================================================================= */
test("CRM client card OCR: name, phone, email, address, ZIP and monthly amount", () => {
  const ocr = [
    "Juan Carlos Ejemplo",
    "(312) 555-0142 | $2,950 /mo",
    "juan.ejemplo99@example.com",
    "",
    "125 Test Street, Centerville, MD 21204",
    "",
    "@® Pre-Qual = & fe",
    "Y Credit Report a —",
    "Income Report"
  ].join("\n");
  const r = L.parseClientText(ocr);
  assert.equal(r.fullName, "Juan Carlos Ejemplo");
  assert.equal(r.phone, "(312) 555-0142");
  assert.equal(r.email, "juan.ejemplo99@example.com");
  assert.equal(r.street, "125 Test Street");
  assert.equal(r.city, "Centerville");
  assert.equal(r.state, "MD");
  assert.equal(r.zip, "21204");
  assert.equal(r.monthly, "$2,950");
});

test("Copied/labeled client text: uppercase name, dotted phone, spaced email, 2-line address", () => {
  const r = L.parseClientText(
    "Name: MARIA DEL PRUEBA\nPhone: 617.555.0199\nEmail: maria @ example . com\nAddress: 10 Fake Rd\nSpringfield, MD 20901"
  );
  assert.equal(r.fullName, "Maria Del Prueba");
  assert.equal(r.phone, "(617) 555-0199");
  assert.equal(r.email, "maria@example.com");
  assert.equal(r.address, "10 Fake Rd, Springfield, MD 20901");
  assert.equal(L.formatUsPhone("+1 415 555 0123"), "(415) 555-0123");
  const merged = L.mergeClientResults({ fullName: "Ana Prueba", zip: "" }, { fullName: "Ana Maria Prueba", zip: "20901" });
  assert.equal(merged.fullName, "Ana Maria Prueba");
  assert.equal(merged.zip, "20901");
});

test("Credit-union card back: PAN in 4 separate boxes with OCR junk, SECURITY CODE, print code and phone ignored", () => {
  const back = [
    "nwfcu.org | Customer Service: 512-555-0100",
    "1062692 05/23 cpi-co @*",
    "_",
    "4347;",
    "no",
    "‘6900",
    "0000,",
    "x",
    "0002",
    "EXP.",
    "DATE 11/28",
    "SECURITY , 2l2 Use of this card is subject to the Nurthwest Federal Credit Union Cardholder",
    "CODE Agreement and is the property of the issuer and must be returned upon demand."
  ].join("\n");
  const r = L.parseCardText(back, 26);
  assert.equal(r.rawDigits, "4347690000000002");
  assert.equal(r.luhnValid, true);
  assert.equal(r.expiry, "11/28");
  assert.equal(r.cvv, "212");
  assert.equal(r.bank, "Northwest Federal Credit Union");
});

test("SECURITY CODE label variants and long text lines never become a card number", () => {
  assert.equal(L.parseCardText("EXP DATE 11/28\nSECURITY CODE\n345", 26).cvv, "345");
  assert.equal(L.parseCardText("EXP DATE 11/28\nSECURITY 345\nCODE", 26).cvv, "345");
  const noise = L.parseCardText("SECURITY , 212 Use of this card is subject to the Issuer Cardholder Agreement SOLD IIOO", 26);
  assert.equal(noise.rawDigits, "");
  // Print codes like "1062692 05/23" are not expiry dates
  assert.equal(L.parseCardText("1062692 05/23 cpi-co", 26).expiry, "");
});

test("Dark credit-union card front: initial + hyphenated surname with OCR noise, fuzzy bank names", () => {
  const front = "ae\nNORTHWEST\ns + FEDERAL CREDIT UNION\nDEBIT\n- A SAMPLE- PERSONA v€\nVISA";
  const r = L.parseCardText(front, 26);
  assert.equal(r.cardholder, "A Sample-Persona");
  assert.equal(r.bank, "Northwest Federal Credit Union");
  assert.equal(L.detectBank("Member of Example Federal Credit Union", ""), "Example Federal Credit Union");
  assert.equal(L.detectBank("FEDERAL CREDIT UNION", ""), "");
});

test("Client capture UI: button, text paste box, review fields and checklist present", () => {
  for (const id of [
    "btnScanClient",
    "btnRefExtractClient",
    "clientTextInput",
    "btnParseClientText",
    "revClientName",
    "revClientPhone",
    "revClientZip",
    "chkClientName",
    "chkClientPhone",
    "chkClientZip"
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /id="clientTextInput"[^>]*autocomplete="off"/);
});

/* =========================================================================
   NUMBER AUDIT + OCR ROBUSTNESS (v3). Synthetic data only.
   ========================================================================= */
function luhnComplete(prefix, len) {
  const d = prefix.split("").map(Number);
  while (d.length < len - 1) d.push(7);
  let sum = 0;
  for (let i = d.length - 1, dbl = true; i >= 0; i--, dbl = !dbl) {
    let n = d[i];
    if (dbl) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return d.join("") + String((10 - (sum % 10)) % 10);
}
function mrzCd(s) {
  const w = [7, 3, 1];
  let t = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const v = /\d/.test(c) ? Number(c) : /[A-Z]/.test(c) ? c.charCodeAt(0) - 55 : 0;
    t += v * w[i % 3];
  }
  return String(t % 10);
}

test("Card networks, valid lengths and plausibility (Luhn + network + length)", () => {
  assert.equal(L.detectCardNetwork("3530111333300000"), "JCB");
  assert.equal(L.detectCardNetwork("36227206271667"), "Diners Club");
  assert.equal(L.detectCardNetwork("6221260000000000"), "Discover");
  assert.equal(L.detectCardNetwork("6200000000000005"), "UnionPay");
  assert.equal(L.formatCardNumber("36227206271667"), "3622 720627 1667");
  assert.equal(L.isPlausiblePan("4111111111111111"), true);
  assert.equal(L.isPlausiblePan(luhnComplete("37", 15)), true);
  assert.equal(L.isPlausiblePan(luhnComplete("37", 16)), false, "Amex must be 15 digits");
  assert.equal(L.isPlausiblePan("0000150554021555051"), false, "OCR garbage starting with 0 is never a PAN");
});

test("Multi-pass voting repairs a single misread digit and never invents a number", () => {
  const pan = luhnComplete("455", 16);
  const bad1 = pan.slice(0, 5) + ((Number(pan[5]) + 1) % 10) + pan.slice(6);
  const bad2 = pan.slice(0, 10) + ((Number(pan[10]) + 3) % 10) + pan.slice(11);
  const r = L.reconcileCardNumbers([bad1, pan, bad2]);
  assert.equal(r.digits, pan);
  assert.equal(r.luhnValid, true);
  const r2 = L.reconcileCardNumbers([bad1, bad2]);
  assert.equal(r2.digits.length, 16);
  assert.equal(L.reconcileCardNumbers([]).digits, "");
});

test("Cardholder line with network logo, partial OCR words and names containing blacklist substrings", () => {
  assert.equal(L.parseCardText("BANK X\nMARIA FLORES RAMIREZ VISA", 26).cardholder, "Maria Flores Ramirez");
  assert.equal(L.parseCardText("LUIS FLORES CASTILLO masterc:", 26).cardholder, "Luis Flores Castillo");
  assert.equal(L.parseCardText("PEDRO RIVERA ORTIZ DISCOVE", 26).cardholder, "Pedro Rivera Ortiz");
  assert.equal(L.parseCardText("NAVY FEDERAL\nRICARDO GOLDSTEIN", 26).cardholder, "Ricardo Goldstein");
});

test("CVV on signature panel: label below value and 'last4 + CVV' strip", () => {
  assert.equal(L.parseCardText("\\ 904\n\ncw\nCustomer Service 1-800-555-0100", 26).cvv, "904");
  assert.equal(L.parseCardText("4321 169\n\nCustomer Service 1-800-555-0100", 26).cvv, "169");
});

test("MRZ check digits (ICAO 9303) for TD3 passports and TD1 cards", () => {
  const doc = "X1234567<", dob = "900312", exp = "320311", opt = "<<<<<<<<<<<<<<";
  const l2 = doc + mrzCd(doc) + "VEN" + dob + mrzCd(dob) + "M" + exp + mrzCd(exp) + opt + mrzCd(opt);
  const comp = doc + mrzCd(doc) + dob + mrzCd(dob) + exp + mrzCd(exp) + opt + mrzCd(opt);
  const td3 = "P<VENPRUEBA<EJEMPLO<<ANA<SOFIA<<<<<<<<<<<<<<<\n" + l2 + mrzCd(comp);
  const v = L.validateMRZ(td3);
  assert.equal(v.format, "TD3");
  assert.equal(v.valid, true);
  const broken = td3.replace("320311", "320317");
  assert.equal(L.validateMRZ(broken).valid, false);

  const d1 = "000000001";
  const line1 = "IAUSA" + d1 + mrzCd(d1) + "SRC0000000000<<";
  const line2core = "900312" + mrzCd("900312") + "F" + "320311" + mrzCd("320311") + "VEN" + "<<<<<<<<<<<";
  const compTd1 = line1.slice(5, 30) + line2core.slice(0, 7) + line2core.slice(8, 15) + line2core.slice(18, 29);
  const td1 = line1 + "\n" + line2core + mrzCd(compTd1) + "\nPRUEBA<<ANA<<<<<<<<<<<<<<<<<<<";
  const v1 = L.validateMRZ(td1);
  assert.equal(v1.format, "TD1");
  assert.equal(v1.valid, true);
});

test("Noisy MRZ / visual zone: filler misreads, VIZ reconciliation, dashes, passports and EAD without labels", () => {
  assert.equal(
    L.parseIDText("EMPLOYMENT AUTHORIZATION CARD\n\nGARCIA\n\nANA\n\nPARCIAS<ANA<<ccccccccccnennn..").fullName,
    "Ana Garcia"
  );
  assert.equal(L.parseIDText("4d DLN S-000000001\n- TORRES RIVERA\n- MARIA\n5044 MAPLE ST\nSPRINGFIELD, MD 21201").fullName, "Maria Torres Rivera");
  assert.equal(L.parseIDText("PASAPORTE | PASSPORT\n\nRUIZ FLORES\n\nJORGE MIGUEL\n\nVEN\n12 MAR 1990").fullName, "Jorge Miguel Ruiz Flores");
  assert.equal(L.parseIDText("TORRES\nTORRES\nMARIA\n\n500 MAIN ST DALLAS TX 75201").fullName, "Maria Torres Torres");
  assert.ok(L.nameQuality("Ccccccccnennn Parcias") < 0);
  assert.ok(L.nameQuality("Ana Garcia") > 0);
  const merged = L.mergeIdResults({ fullName: "Ana Garcia", zip: "" }, { fullName: "Ccccccccnennn Parcias Ana", zip: "" });
  assert.equal(merged.fullName, "Ana Garcia");
});

test("CRM OCR fixes: lost capital L as '|', email I/l confusion, per-field vote across passes", () => {
  const r = L.parseClientText("| aura Prueba\n(312) 555-0142\nIprueba93@example.com\n1 Test St, Centerville, MD 21204");
  assert.equal(r.fullName, "Laura Prueba");
  assert.equal(r.email, "lprueba93@example.com");
  const v = L.voteClientResults([
    { street: "220 Test Ave", zip: "21224" },
    { street: "230 Test Ave", zip: "21224" },
    { street: "230 Test Ave", zip: "21224" }
  ]);
  assert.equal(v.street, "230 Test Ave");
});

test("OCR pipeline UI hooks present: auto-orientation, deskew, adaptive threshold, CVV panel pass, MRZ tag", () => {
  for (const token of ["estimateSkewDeg", "makeDeskewedCanvas", "makeRotatedCanvas", 'mode === "adaptive"', "trySparseDigitsCvv", "reconcileCardNumbers", 'id="revMrzTag"']) {
    assert.ok(html.includes(token), `missing ${token}`);
  }
});

test("Phone number captured from IDs (labeled or phone-shaped) without confusing DL numbers or dates", () => {
  assert.equal(L.parseIDText("MATRICULA CONSULAR\nNOMBRES\nANA\nPRIMER APELLIDO\nPRUEBA\nTEL: 312.555.0142").phone, "(312) 555-0142");
  assert.equal(L.parseIDText("CEDULA\nTeléfono 617-555-0199\nAPELLIDOS: PRUEBA\nNOMBRES: ANA").phone, "(617) 555-0199");
  assert.equal(L.parseIDText("4d DLN S-849-231-323-111\n1 PRUEBA\n2 ANA\n3 DOB 04/12/1988\n8 1 TEST ST\nSPRINGFIELD, MD 21201").phone, "");
  assert.equal(L.extractPhoneFromText("Cel. +58 412 555 0123"), "+584125550123");
  assert.equal(L.mergeIdResults({ fullName: "Ana Prueba", zip: "", phone: "" }, { fullName: "", zip: "21201", phone: "(312) 555-0142" }).phone, "(312) 555-0142");
});

test("Number audit never trusts a lone OCR read that passes Luhn by chance; Luhn fixes one weak digit", () => {
  const pan = luhnComplete("455", 16);
  // a misread with two compensating errors (passes Luhn) must not beat the per-position majority
  let fake = "";
  for (let a = 0; a <= 9 && !fake; a++) for (let b = 0; b <= 9 && !fake; b++) {
    const c = pan.slice(0, 1) + a + pan.slice(2, 6) + b + pan.slice(7);
    if (c !== pan && c[1] !== pan[1] && c[6] !== pan[6] && L.isPlausiblePan(c)) fake = c;
  }
  assert.ok(fake);
  const r = L.reconcileCardNumbers([fake, pan, pan, pan]);
  assert.equal(r.digits, pan);
  // one weak position (reads disagree 2/3/3/2...) with no valid observed option -> solved by Luhn and flagged
  const wrong = (d) => pan.slice(0, 9) + d + pan.slice(10);
  const opts = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].filter((d) => d !== pan[9]);
  const r2 = L.reconcileCardNumbers([wrong(opts[0]), wrong(opts[1]), wrong(opts[0]), wrong(opts[1])]);
  assert.equal(r2.digits, pan);
  assert.equal(r2.luhnSolvedPos, 10);
});

test("PaddleOCR second engine: local in-browser ONNX, pinned versions, embedded char map, safe fallback", () => {
  for (const token of ["ensurePaddleRec", "paddleRecognizeRegion", "auditHolderWithPaddle", "paddleState.failed = true", "onnxruntime-web@", "ch_PP-OCRv4_rec_infer.onnx", "motores/paddle/modelos/"]) {
    assert.ok(html.includes(token), `missing ${token}`);
  }
  const m = html.match(/const PADDLE_CHARS = (\{[^\n]*\});/);
  assert.ok(m, "PADDLE_CHARS map embedded");
  const map = Function(`return ${m[1]};`)();
  const chars = new Set(Object.values(map));
  for (const ch of "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/-'") assert.ok(chars.has(ch), `char map missing ${ch}`);
  // known PP-OCRv4 dictionary positions (class index = dictionary line + 1)
  assert.equal(map[26], "0");
  assert.equal(map[25], "2");
  assert.equal(map[93], "1");
  // images are never sent anywhere: the model runs on a canvas in RAM
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(html));
});

test("CRM edit form (input boxes, several phones) + summary card merge, keeping the fuller name", () => {
  const form = L.parseClientText("Laura Isabel Prueba Ejemplo\n(312) 555-0101\n(312) 555-0101\n(312) 555-0101\nlprueba99@example.com\nInternet\nOUR WEBSITE");
  assert.equal(form.fullName, "Laura Isabel Prueba Ejemplo");
  assert.equal(form.phone, "(312) 555-0101");
  assert.equal(form.email, "lprueba99@example.com");
  const card = L.parseClientText("Laura Prueba Ejemplo\n(312) 555-0101 | $3,900 /mo\nlprueba99@example.com\n12 test court, Riverton, MD 20850\nPre-Qual\nCredit Report\nIncome Report");
  assert.equal(card.zip, "20850");
  const a = L.mergeClientResults(L.mergeClientResults(null, card), form);
  const b = L.mergeClientResults(L.mergeClientResults(null, form), card);
  for (const m of [a, b]) {
    assert.equal(m.fullName, "Laura Isabel Prueba Ejemplo");
    assert.equal(m.zip, "20850");
    assert.equal(m.email, "lprueba99@example.com");
  }
  // a different person is never merged into the name
  assert.equal(L.pickFullerName("Ana Prueba", "Rosa Maria Ejemplo"), "Ana Prueba");
  assert.ok(html.includes('id="scanFileInput" accept="image/*,.pdf,application/pdf" class="hidden" multiple'));
});

test("Second-engine holder correction: hyphen read as space, wrong edge letters, trailing network word", () => {
  assert.equal(L.alignHolderWithReread("A Prueba Ejemplc", "R PRUEBA-EJEMPLO VISA"), "R Prueba-Ejemplo");
  assert.equal(L.alignHolderWithReread("Ana Prueba", "ANAPRUEBA"), "Ana Prueba");
  assert.equal(L.alignHolderWithReread("Ana Prueba", "ROSA EJEMPLO"), "Ana Prueba");
});

test("Metal card back: unlabeled CVV on the signature panel, 'THRU | 1/28' expiry, Chase product without the word Chase", () => {
  const pan = luhnComplete("4246", 16);
  const back = `Use of this card is subject to the cardmember agreement. 30825CS0226 4147-34-870-00
U.S.: 1-800-555-0100 | Int'l: 1-480-555-0101
373
Not Valid without Authorized Signature
ANA P PRUEBA
${pan.slice(0, 4)} ${pan.slice(4, 8)} ${pan.slice(8, 12)} ${pan.slice(12)}
GOOD THRU | 1/28
Contains Metal DO NOT SHRED Signature Business`;
  const r = L.parseCardText(back, 26);
  assert.equal(r.rawDigits, pan);
  assert.equal(r.cvv, "373");
  assert.equal(r.expiry, "11/28");
  assert.equal(L.parseCardText("BUSINESS PREMIER\nANA P PRUEBA\nEJEMPLO AUTO, LLC", 26).bank, "Chase");
  assert.ok(html.includes('mode === "white_auto"'));
});

test("CRM edit form OCR'd as a label column then a value column; emails without the dot or all in caps", () => {
  const r = L.parseClientText("Buyer Name\nCell Phone\nHome Phone\nWork Phone\nEmail\nLead Type\nANA MARIA PRUEBA ~~ §\n(312) 555-0101\n(312) 555-0101\nAP123@CMAILCOM\nWalk-in");
  assert.equal(r.fullName, "Ana Maria Prueba");
  assert.equal(r.phone, "(312) 555-0101");
  assert.equal(r.email, "ap123@gmail.com");
  assert.equal(L.parseClientText("Buyer Name Ana Prueba\nCell Phone (312) 555-0101").fullName, "Ana Prueba");
  // all-caps address: an I is a real I, not a misread l
  assert.equal(L.parseClientText("ANA PRUEBA\nAPIN704@GMAIL.COM").email, "apin704@gmail.com");
  assert.equal(L.parseClientText("Ana Prueba\nana.prueba@gmall.com").email, "ana.prueba@gmail.com");
});

test("Passport MRZ name with filler '<' misread as K/L/S is segmented with the visual-zone words", () => {
  const viz = "PASAPORTE/PASSPORT REPUBLICA DE EJEMPLO\nAPELLIDOS/SURNAME\nPRUEBA EJEMPLO\nNOMBRES/GIVEN NAME\nANA LUCIA\n";
  const r1 = L.parseIDText(viz + "P<HNDPRUEBA<EJEMPLO<<ANAKLUCIA<<LKLKLKLKLKLL\nE0000000<0HND8001011F3001017000000000000<00");
  assert.equal(r1.fullName, "Ana Lucia Prueba Ejemplo");
  assert.equal(r1.nameVerified, true);
  const r2 = L.parseIDText(viz + "P<HNDPRUEBA<EJEMPLOSKKANA<SLUCIA<<<KLKLLKKKLKL");
  assert.equal(r2.fullName, "Ana Lucia Prueba Ejemplo");
  const seg = L.segmentMrzNameField("PRUEBAKEJEMPLO<<ANA", ["PRUEBA", "EJEMPLO", "ANA"]);
  assert.deepEqual(seg, { surname: "PRUEBA EJEMPLO", given: "ANA" });
  // a verified MRZ name is not replaced by a longer visual-zone guess
  const m = L.mergeIdResults(r1, { fullName: "Nacionalidad Ana Lucia Prueba Ejemplo", zip: "" });
  assert.equal(m.fullName, "Ana Lucia Prueba Ejemplo");
});

test("US IDs from phone photos: given names wrapped on 2 lines (DC), Maryland labels with junk, ZIP after a dash", () => {
  const dc = L.parseIDText("4d DLN 1234567 4b EXP 12/24/2031\n« PRUEBA\n+ ANA\nLUCIA\nWASHINGTON, DC 20001-1234");
  assert.equal(dc.fullName, "Ana Lucia Prueba");
  assert.equal(dc.zip, "20001");
  const md = L.parseIDText("IE MARYLAND: NOT FOR FEDERAL IDENTIFICATION\nDriver's License\nJ Family name oh ( Nb Ee\n1 PRUEBA EJEMPLO ren BS\noS Given names ae : =\n5 ANA LUCIA\nAddress\n12 TEST CT APT 2\n5 - RIVERTON MD 20850 -");
  assert.equal(md.fullName, "Ana Lucia Prueba Ejemplo");
  assert.equal(md.zip, "20850");
  assert.equal(L.parseIDText("ANA PRUEBA\n12 TEST CT\nSPRINGFIELD MD-20910").zip, "20910");
});

test("CRM name: trailing icon read as a lone letter is dropped; visible app version for cache checks", () => {
  assert.equal(L.parseClientText("Buyer Name\nCell Phone\nANA LUCIA PRUEBA EJEMPLO H\n(312) 555-0101").fullName, "Ana Lucia Prueba Ejemplo");
  assert.equal(L.parseClientText("Ana B\n(312) 555-0101").fullName, "Ana B");
  assert.ok(/id="appVersion"[^>]*>v\d+/.test(html));
});

/* =========================================================================
   v10: two complete OCR engines (PaddleOCR detector + recognizer, Tesseract) fused field by field
   ========================================================================= */
test("Cross-engine string fusion: letter-by-letter vote, weighted reads, empty input", () => {
  assert.equal(L.fuseStrings([]), "");
  assert.equal(
    L.fuseStrings([{ s: "prueba123@gmail.com", w: 1.5 }, { s: "prueba123@gmail.com", w: 1 }, { s: "pruoba123@gmail.com", w: 1 }, { s: "prueba12@gmall.com", w: 0.5 }]),
    "prueba123@gmail.com"
  );
  // two reads each wrong in a different letter: the vote takes the right letter at each position
  assert.equal(L.fuseStrings([{ s: "ANALUCIA", w: 1 }, { s: "ANALUC1A", w: 1 }, { s: "AN4LUCIA", w: 1 }]), "ANALUCIA");
});

test("Email rules for small screenshots: @ read as a letter, C0M, digits inside the user part", () => {
  assert.equal(L.parseClientText("Ana Prueba\nanaprueba77Sgmail.com").email, "anaprueba77@gmail.com");
  assert.equal(L.parseClientText("Ana Prueba\nanaprueba77@gmail.C0M").email, "anaprueba77@gmail.com");
  assert.equal(L.parseClientText("Ana Prueba\nanaprueba7b@gmail.com").email, "anaprueba7b@gmail.com");
  assert.equal(L.parseClientText("Ana Prueba\nana7b9@gmail.com").email, "ana789@gmail.com");
});

test("Client vote: name fused across engines, stray initial, name/email cross-check, truncated email reads", () => {
  const base = { street: "", city: "", state: "", zip: "", address: "", monthly: "", phone: "" };
  const r = function (o, w) { return Object.assign({}, base, { fullName: "", email: "" }, o, { _w: w || 1 }); };
  // stray initial before a word with the same letter
  assert.equal(L.voteClientResults([r({ fullName: "Ana L Lucia Prueba" }), r({ fullName: "Ana L Lucia Prueba" })]).fullName, "Ana Lucia Prueba");
  // thin/round-letter confusions inside the client's own name word in the email
  const v = L.voteClientResults([
    r({ fullName: "Yarelis Prueba", email: "x3arelis55@gmail.com" }, 1.5),
    r({ fullName: "Yarelis Prueba", email: "xyarelis55@gmail.com" }),
    r({ fullName: "Yarelis Prueba", email: "xyare1is55@gmail.com" })
  ]);
  assert.equal(v.email, "xyarelis55@gmail.com");
  // reads that lost the start of the user part vote for the full address
  const t = L.voteClientResults([
    r({ fullName: "Ana Prueba", email: "4521@gmail.com" }, 1.5),
    r({ fullName: "Ana Prueba", email: "anapruebita4521@gmail.com" }),
    r({ fullName: "Ana Prueba", email: "4521@gmail.com" })
  ]);
  assert.equal(t.email, "anapruebita4521@gmail.com");
  // common surname with z read as s at the end of a word
  assert.equal(L.voteClientResults([r({ fullName: "Ana Prueba", email: "anagomes12@gmail.com" })]).email, "anagomez12@gmail.com");
});

test("ID: PaddleOCR vs Tesseract decision, 9-digit ZIP without dash, 'Civen nmes' labels", () => {
  assert.equal(L.combineIdEngines({ fullName: "Ana Lucia Prueba", zip: "20001" }, { fullName: "Ana Ne Lucia Prueba Vi", zip: "" }).fullName, "Ana Lucia Prueba");
  assert.equal(L.combineIdEngines({ fullName: "Ana Prueba", zip: "" }, { fullName: "Ana Lucia Prueba", zip: "20850" }).fullName, "Ana Lucia Prueba");
  assert.equal(L.combineIdEngines({ fullName: "Ana Prueba", zip: "20001" }, { fullName: "Ana Prueba", zip: "20002" }).zip, "20001");
  assert.equal(L.combineIdEngines({ fullName: "X", nameVerified: false }, { fullName: "Ana Prueba", nameVerified: true }).fullName, "Ana Prueba");
  assert.equal(L.parseIDText("ANA PRUEBA\n12 TEST CT\nWASHINGTON, DC 200011234").zip, "20001");
});

test("Card: number checked between engines (scratched digit solved with Luhn), business card holder", () => {
  // synthetic Visa test PAN 4111 1111 1111 1111; Tesseract misread 2 digits in a Luhn-valid way
  const tess = "4111111111111111";
  assert.equal(L.fuseCardNumberEngines("VISA\n4111\n1111\n1111\n1111\n12/29", "4711111111111111"), "4111111111111111");
  // PaddleOCR lost one digit under a scratch: placed where it agrees with Tesseract, solved with Luhn
  assert.equal(L.fuseCardNumberEngines("4111\n111\n1111\n1111", "4111151111111111"), "4111111111111111");
  // not enough evidence: no change
  assert.equal(L.fuseCardNumberEngines("SIGNATURE\n12/29", tess), "");
  assert.deepEqual(L.paddleCardGroups("4111 1111 1111 1111"), ["4111", "1111", "1111", "1111"]);
  assert.equal(L.parseCardText("BUSINESS PREMIER\nANA L PRUEBA\nEJEMPLO TRUCKS, LLC", 26).cardholder, "Ana L Prueba");
  assert.equal(L.parseCardText("BUSINESS PREMIER\nANALPRUEBA\nEJEMPLO TRUCKS, LLC", 26).cardholder, "");
});

test("PaddleOCR full-page engine: detector model, page reader and field re-reads are wired in", () => {
  assert.ok(/ch_PP-OCRv4_det_infer\.onnx/.test(html), "detector model URL");
  assert.ok(/async function paddleReadPage\(/.test(html));
  assert.ok(/async function paddleClientFieldReads\(/.test(html));
  assert.ok(/L\.combineIdEngines\(paddleId, parsedId\)/.test(html));
  assert.ok(/L\.fuseCardNumberEngines\(/.test(html));
});

test("v11: CRM summary card, comma read as period in the address; another client pasted in the same window", () => {
  // Synthetic data (layout of the real 275x165 summary card)
  const ocr = "Pedro Ejemplo Prueba\n(415) 555-0187 $10.000 /mo\npedroprueba77@example.com\n1234 Fakechester Drive, Springfield. MD 20902\nPre-Qual\nCredit Report\nIncome Report";
  const r = L.parseClientText(ocr);
  assert.equal(r.fullName, "Pedro Ejemplo Prueba");
  assert.equal(r.phone, "(415) 555-0187");
  assert.equal(r.zip, "20902");
  assert.equal(r.address, "1234 Fakechester Drive, Springfield, MD 20902");
  assert.equal(L.parseClientText("Pedro Prueba\n(415) 555-0187\n1234 Fakechester Drive. Springfield., MD 20902").address, "1234 Fakechester Drive, Springfield, MD 20902");
  assert.equal(L.parseClientText("Pedro Prueba\n(415) 555-0187\n12 Main St., Centerville, MD 21204").address, "12 Main St., Centerville, MD 21204");
  assert.equal(L.tidyAddressPunct("9 Test Avenue. Riverton"), "9 Test Avenue, Riverton");
  // a different client pasted while the window is still open must not inherit the previous one's data
  const first = L.mergeClientResults(null, r);
  const second = L.mergeClientResults(first, { fullName: "Ana Lucia Muestra", phone: "(617) 555-0100", zip: "", email: "" });
  assert.equal(second.fullName, "Ana Lucia Muestra");
  assert.equal(second.phone, "(617) 555-0100");
  assert.equal(second.zip, "");
  assert.equal(second.email, "");
  // same client (summary card + edit form) still merges
  const same = L.mergeClientResults(first, { fullName: "Pedro Prueba", phone: "", email: "pedroprueba77@example.com" });
  assert.equal(same.fullName, "Pedro Ejemplo Prueba");
  assert.equal(same.zip, "20902");
});

test("v12: plan del negocio (~2 meses, 7 pagos, salto de la semana de otro compromiso, primer pago adelantado)", () => {
  // Cuotas iguales exactas con centavos; la última lleva lo que sobra
  assert.deepEqual(L.splitEvenInstallments(200000, 6, 1), [33333, 33333, 33333, 33333, 33333, 33335]);
  assert.deepEqual(L.splitEvenInstallments(120000, 3, 1), [40000, 40000, 40000]);
  assert.deepEqual(L.splitEvenInstallments(200000, 6, 500), [33500, 33500, 33500, 33500, 33500, 32500]);
  const sum = (rows) => rows.reduce((a, r) => a + r.amountCents, 0);

  // Ejemplo: compra 12/12/26, 1ª cuota de otro compromiso 01/12/27 → se salta la cuota de esa semana
  const p = L.buildPaymentPlan({ totalCents: 230000, freq: "weekly", count: 7, startDate: "2026-12-19", purchaseDate: "2026-12-12", holdPaymentDate: "2027-01-12" });
  assert.equal(p.rows.length, 7);
  assert.equal(sum(p.rows), 230000);
  assert.deepEqual(p.rows.map((r) => r.dateISO), ["2026-12-19", "2026-12-26", "2027-01-02", "2027-01-09", "2027-01-23", "2027-01-30", "2027-02-06"]);
  assert.equal(p.rows[4].holdSkip, true);
  assert.equal(p.holdWeek.startISO, "2027-01-11");
  assert.equal(p.holdWeek.endISO, "2027-01-17");
  assert.equal(p.limitISO, "2027-02-12");
  assert.equal(p.withinLimit, true);

  // Total 2300: primer pago de 300 a los 3 días y el resto cada 2 semanas
  const a = L.buildPaymentPlan({ totalCents: 230000, freq: "biweekly", count: 5, startDate: "2026-12-29", advanceCents: 30000, advanceDate: "2026-12-15", purchaseDate: "2026-12-12" });
  assert.equal(a.rows[0].isAdvance, true);
  assert.equal(a.rows[0].amountCents, 30000);
  assert.equal(a.rows[0].dateISO, "2026-12-15");
  assert.deepEqual(a.rows.slice(1).map((r) => r.amountCents), [50000, 50000, 50000, 50000]);
  assert.equal(sum(a.rows), 230000);
  // la semana del otro compromiso sin cuota no salta nada
  const noHit = L.buildPaymentPlan({ totalCents: 100000, freq: "biweekly", count: 2, startDate: "2027-01-04", holdPaymentDate: "2027-01-12" });
  assert.equal(noHit.skippedIndex, -1);

  // Propuesta: 7 pagos si caben en 2 meses; menos si no; nunca cuotas < $100
  assert.equal(L.suggestPlanCount({ totalCents: 230000, freq: "weekly", startDate: "2026-12-19", purchaseDate: "2026-12-12", holdPaymentDate: "2027-01-12" }), 7);
  assert.equal(L.suggestPlanCount({ totalCents: 230000, freq: "biweekly", startDate: "2026-12-19", purchaseDate: "2026-12-12" }), 4);
  assert.equal(L.suggestPlanCount({ totalCents: 40000, freq: "weekly", startDate: "2026-12-19", purchaseDate: "2026-12-12" }), 4);
  // se pasa de 2 meses: lo dice, pero se permite
  const long = L.buildPaymentPlan({ totalCents: 230000, freq: "biweekly", count: 7, startDate: "2026-12-19", purchaseDate: "2026-12-12" });
  assert.equal(long.withinLimit, false);
  assert.ok(long.daysOver > 0);
  assert.equal(L.addMonthsISO("2026-12-31", 2), "2027-02-28");
  assert.equal(L.weekdayShortES("2027-01-12"), "mar");
  assert.equal(L.freqToMode("biweekly", true), "init_biweekly");
});

test("v13: panel por pasos (Cliente, Cuotas, Revisar) sin perder controles", () => {
  for (const n of ["1", "2", "3"]) {
    assert.ok(html.includes('data-step-tab="' + n + '"'), "pestaña " + n);
    assert.ok(html.includes('data-step-panel="' + n + '"'), "panel " + n);
  }
  assert.ok(/function showStep\(/.test(html));
  assert.ok(/function renderFilledSummary\(/.test(html));
  for (const id of ["filledSummary1", "filledSummary3", "planRoundStep", "advancedSchedDetails", "usbBarcodeInput", "dateFormatSelect", "maskToggle"]) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.ok(/id="appVersion"[^>]*>v1[3-9] /.test(html), "versión visible v13 o posterior");
});

test("v14: motores de lectura locales en motores/, versiones exactas y respaldo por internet", () => {
  const m = /const MOTORES = \{([\s\S]*?)\};/.exec(html);
  assert.ok(m, "tabla MOTORES");
  const versiones = [...m[1].matchAll(/(\w+): "([^"]+)"/g)];
  assert.ok(versiones.length >= 7, "todas las versiones listadas");
  for (const [, k, v] of versiones) assert.ok(/^\d+\.\d+\.\d+$/.test(v), "versión exacta para " + k + ": " + v);
  // ninguna URL de CDN suelta: todas salen de la tabla
  const cdnSueltas = html.match(/https:\/\/cdn\.jsdelivr\.net\/npm\/[^"']+/g) || [];
  assert.deepEqual(cdnSueltas, [], "URLs de CDN fuera de la tabla: " + cdnSueltas.join(", "));
  for (const p of ["motores/tesseract/tesseract.min.js", "motores/tesseract/core/", "motores/tesseract/lang/", "motores/paddle/ort/",
    "motores/pdfjs/pdf.min.mjs", "motores/zxing/index.js", "motores/zxing/"]) assert.ok(html.includes('"' + p), "ruta local " + p);
  assert.ok(html.includes('location.protocol === "file:" ? ["cdn"] : ["local", "cdn"]'), "local primero, internet de respaldo");
  assert.ok(html.includes('cacheMethod: "none"'), "Tesseract no guarda el idioma en IndexedDB");
  assert.ok(!/createWorker\("eng"\)/.test(html), "Tesseract con rutas explícitas");
});

test("v14: server.js sirve motores/ con tipos correctos y sin salirse de la carpeta", () => {
  const srvPath = path.join(__dirname, "server.js");
  if (!fs.existsSync(srvPath)) return;
  const srv = fs.readFileSync(srvPath, "utf8");
  assert.ok(srv.includes('"/motores/"'), "ruta /motores/");
  assert.ok(srv.includes('".wasm": "application/wasm"'), "MIME wasm");
  assert.ok(srv.includes('".mjs": "text/javascript'), "MIME mjs");
  assert.ok(srv.includes("file.startsWith(MOTORES_DIR + path.sep)"), "bloquea ../");
  assert.ok(srv.includes('"127.0.0.1"'), "solo esta computadora");
});
