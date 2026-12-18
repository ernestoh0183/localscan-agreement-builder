// Uso: BASE=http://127.0.0.1:8765/ node harness-servidor.js <index.html> <cases.json> <out.json>  (app servida por server.js o Apache)
// cases: [{file, mode:"id"|"card"|"client"}]
const { chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright');
const fs = require('fs'), path = require('path');
const MOT = process.env.MOTORES;
const [htmlPath, casesPath, outPath] = process.argv.slice(2);
const cases = JSON.parse(fs.readFileSync(casesPath, 'utf8'));
const mime = (p) => p.endsWith('.wasm') ? 'application/wasm' : (p.endsWith('.js') || p.endsWith('.mjs')) ? 'application/javascript' : 'application/octet-stream';
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const missing = new Set();
  const BASE = process.env.BASE;
  const served = new Set();
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE)) { served.add(url.slice(BASE.length)); return route.continue(); }
    if (!url.startsWith('blob:') && !url.startsWith('data:')) missing.add(url);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error('PAGEERR', e.message));
  await page.goto(process.env.BASE + '?lang=es'); // los mensajes de progreso se leen en español
  await page.evaluate(() => {
    window.__ocr = [];
    const P = window.AppLogic;
    ['parseCardText', 'parseIDText', 'parseClientText'].forEach((k) => {
      const orig = P[k];
      P[k] = function (t) { window.__ocr.push(String(t)); return orig.apply(this, arguments); };
    });
  });
  const results = [];
  for (const c of cases) {
    const t0 = Date.now();
    await page.evaluate(() => { window.__ocr = []; });
    const btn = { id: '#btnScanId', card: '#btnScanCard', client: '#btnScanClient' }[c.mode];
    await page.click(btn);
    if (c.files) {
      await page.setInputFiles('#scanFileInput', c.files);
      c.file = c.files[c.files.length - 1];
      await page.waitForFunction((n) => (window.__clientDone = (window.__clientDone || 0)) >= 0 && document.querySelectorAll('#scanProgress').length && (document.getElementById('revClientName').value.split(' ').length >= n), 4, { timeout: 240000 }).catch(() => {});
      await page.waitForTimeout(500);
    } else
    await page.setInputFiles('#scanFileInput', c.file);
    let msg = '';
    try {
      await page.waitForFunction(() => {
        const t = document.getElementById('scanProgress').textContent || '';
        return /✓ PDF|✓ Lectura|✓ Ficha|✓ Código|No se pudo|completada/.test(t) && !/Procesando página|Analizando página/.test(t);
      }, null, { timeout: 240000 });
      // for PDFs, wait until final summary
      if (/\.pdf$/i.test(c.file)) await page.waitForFunction(() => /✓ PDF|No se pudo leer/.test(document.getElementById('scanProgress').textContent), null, { timeout: 400000 });
    } catch (e) { msg = 'TIMEOUT'; }
    const r = await page.evaluate(() => {
      const v = (id) => (document.getElementById(id) || {}).value || '';
      return { progress: document.getElementById('scanProgress').textContent,
        idName: v('revIdName'), idZip: v('revIdZip'),
        bank: v('revCardBank'), num: v('revCardNum'), exp: v('revCardExp'), cvv: v('revCardCvv'), holder: v('revCardHolder'),
        cName: v('revClientName'), cPhone: v('revClientPhone'), cZip: v('revClientZip'), cEmail: v('revClientEmail'), cAddr: v('revClientAddress') };
    });
    if (process.env.OCRDUMP) r.ocr = await page.evaluate(() => window.__ocr);
    if (process.env.RRDUMP) { r.rr = await page.evaluate(() => window.__rr); r.crops = await page.evaluate(() => window.__crops); r.nums = await page.evaluate(() => window.__nums); r.pd = await page.evaluate(() => window.__pd); r.hold = await page.evaluate(() => window.__hold); r.geo = await page.evaluate(() => window.__geo); }
    r.file = path.basename(c.file); r.mode = c.mode; r.ms = Date.now() - t0; if (msg) r.err = msg;
    results.push(r);
    console.log(JSON.stringify(r));
    await page.click('#btnCancelModal');
  }
  fs.writeFileSync(outPath, JSON.stringify(results, null, 1));
  console.error('MISSING', [...missing].slice(0, 10)); console.error('SERVED', [...served]);
  await browser.close();
})();
