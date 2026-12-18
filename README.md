# LocalScan Agreement Builder

![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)
![Privacy: 100% In-Browser](https://img.shields.io/badge/Privacy-100%25%20In--Browser-blue.svg)
![QA Tests: 60/60](https://img.shields.io/badge/QA%20Tests-60%2F60-brightgreen.svg)
![Synthetic OCR: 96.8%](https://img.shields.io/badge/Synthetic%20OCR-96.8%25-blue.svg)
![Real Matrix: 577/577](https://img.shields.io/badge/Real%20Matrix-577%2F577-success.svg)

> **Private, in-browser OCR that turns IDs, cards and screenshots into a ready-to-sign payment agreement.**  
> *OCR privado en el navegador que convierte identificaciones, tarjetas y capturas en un acuerdo de pago listo para firmar.*

🇬🇧 English · 🇪🇸 [Español](#español)

A **single HTML file** (`index.html`, no build step, no backend) that reads ID documents, payment cards and CRM screenshots (PDF, photo, webcam or `Ctrl+V`) and fills in a two-page payment agreement — **without sending customer data to the cloud and without storing anything**.

OCR runs completely in the browser with **Tesseract.js**, **PaddleOCR** (ONNX Runtime Web), **ZXing** and **PDF.js**. Both OCR engines cross-check every reading through domain arbiters (Luhn, MRZ check digits, formats, name lexicon) before a **mandatory human checklist**.

## How it works (3 steps)

1. **Capture:** Upload, drag, paste (`Ctrl+V`) or scan a customer CRM profile, ID document (driver's license, passport, work permit, consular ID) or payment card (front and back). Every reading is cross-checked locally in RAM.
2. **Configure installments:** Enter the financed amount and generate the payment schedule (weekly, every 2 weeks, 1st/15th, optional early payment, or skipping the week of another commitment).
3. **Review & export:** Confirm the checklist, print exact **2 US Letter pages**, or copy a **tab-separated (TSV) row** ready to paste into Excel.

## Quick start

- **Option A — Instant (pinned CDN engines):** Download `index.html` and open it in Chrome, Edge or Firefox. An internet connection is only needed the first time you scan (form, scheduling, printing and manual entry work offline).
- **Option B — 100% offline reading:** Clone the repo and run `node extras/server.js` (or double-click `extras/iniciar.bat` on Windows), then open `http://127.0.0.1:8765/`.
- **Language:** Opens in your browser's language; switch live with the `EN / ES` button or append `?lang=en` / `?lang=es`.
- **Run unit & privacy tests** (no `npm install` needed):
  ```bash
  node --test extras/qa-tests.js
  ```

## Repository map

| Path | Purpose |
|---|---|
| [`index.html`](index.html) | The entire app: styles, 2-page form, pure logic core, UI layer and bilingual layer (`EN`/`ES`). |
| [`DOCUMENTATION.md`](DOCUMENTATION.md) | Deep-dive bilingual engineering guide: architecture, OCR pipeline, fusion, benchmarks, security, schedule math and glossary. |
| [`LICENSE`](LICENSE) | Standard MIT License for this project. |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Exact versions, licenses and upstream links for the bundled OCR engines and models. |
| [`extras/motores/`](extras/motores/) | Optional local engine bundle (~46 MB) for fully offline reading + Apache `.htaccess`. |
| [`extras/server.js`](extras/server.js) | Minimal zero-dependency local HTTP server (`127.0.0.1:8765`) for offline mode. |
| [`extras/iniciar.bat`](extras/iniciar.bat) | Windows launcher for `extras/server.js`. |
| [`extras/qa-tests.js`](extras/qa-tests.js) | 60 automated unit, DOM-integrity and static privacy tests (`node:test`). |
| [`extras/ocr-lab/`](extras/ocr-lab/) | Reproducible synthetic OCR benchmark (Python generator + Playwright harness + scorer). |

## How to study this codebase

If you are reading this repository to learn how **private, local-first multi-engine OCR** is built without a framework:

1. **Pure logic & tests first:** Inspect the first `<script>` block inside `index.html` (no DOM access) and run `node --test extras/qa-tests.js` to see parsers, voting, Luhn recovery, MRZ validation and date/cent math tested in isolation.
2. **Follow the 5-stage OCR pipeline:** Read [`DOCUMENTATION.md` §§3–6](DOCUMENTATION.md#3-data-capture-pipeline) for PDF `/DCTDecode` + `/Rotate` extraction, filters, deskew, dual-engine voting and the worked Luhn recovery example.
3. **Check the zero-persistence guarantees:** Read [§8 Privacy and security](DOCUMENTATION.md#8-privacy-and-security) and verify how the static privacy test enforces zero `localStorage`, `sessionStorage`, `indexedDB`, cookies, `fetch(` or `XMLHttpRequest`.
4. **Measure before tuning:** Explore [`extras/ocr-lab/README.md`](extras/ocr-lab/README.md) to see how synthetic degradations (blur, glare, rotation, low resolution) are benchmarked against the real `index.html`.

## License

Released under the [MIT License](LICENSE). Third-party engines and models bundled in `extras/motores/` (or loaded from CDN) keep their own licenses (Apache-2.0 and MIT); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## Español

**LocalScan Agreement Builder:** OCR privado en el navegador que convierte identificaciones, tarjetas y capturas en un acuerdo de pago listo para firmar.

Un **solo archivo HTML** (`index.html`, sin compilación ni backend) que lee documentos de identidad, tarjetas de pago y capturas de un CRM (PDF, foto, cámara web o `Ctrl+V`) y rellena un formulario de pago de dos páginas — **sin enviar datos de clientes a la nube y sin guardar nada**.

El OCR corre íntegramente en el navegador con **Tesseract.js**, **PaddleOCR** (ONNX Runtime Web), **ZXing** y **PDF.js**. Ambos motores cruzan cada lectura mediante árbitros de dominio (Luhn, dígitos de control MRZ, formatos, léxico de nombres) antes de un **checklist humano obligatorio**.

### Cómo funciona (3 pasos)

1. **Capturar:** Sube, arrastra, pega (`Ctrl+V`) o escanea una ficha de CRM, un documento de identidad (licencia, pasaporte, permiso de trabajo, matrícula consular) o una tarjeta (anverso y reverso). Todo se verifica localmente en RAM.
2. **Configurar cuotas:** Introduce el monto financiado y genera el cronograma (semanal, cada 2 semanas, días 1 y 15, primer pago adelantado opcional o salto de la semana de otro compromiso).
3. **Revisar y exportar:** Confirma el checklist, imprime exactamente **2 hojas tamaño Carta** o copia una **fila separada por tabuladores (TSV)** lista para pegar en Excel.

### Inicio rápido

- **Opción A — Instantáneo (motores desde CDN con versión fija):** Descarga `index.html` y ábrelo en Chrome, Edge o Firefox. Solo hace falta internet la primera vez que escaneas (formulario, cronograma, impresión y entrada manual funcionan sin conexión).
- **Opción B — Lectura 100 % sin internet:** Clona el repositorio y ejecuta `node extras/server.js` (o doble clic en `extras/iniciar.bat` en Windows), luego abre `http://127.0.0.1:8765/`.
- **Idioma:** Se abre en el idioma del navegador; cámbialo en vivo con el botón `EN / ES` o añade `?lang=es` / `?lang=en`.
- **Ejecutar pruebas unitarias y de privacidad** (sin `npm install`):
  ```bash
  node --test extras/qa-tests.js
  ```

### Mapa del repositorio

| Ruta | Propósito |
|---|---|
| [`index.html`](index.html) | Toda la app: estilos, formulario de 2 páginas, núcleo de lógica pura, capa de UI y capa bilingüe (`EN`/`ES`). |
| [`DOCUMENTATION.md`](DOCUMENTATION.md) | Guía técnica bilingüe completa: arquitectura, pipeline OCR, fusión, banco de pruebas, seguridad, cronogramas y glosario. |
| [`LICENSE`](LICENSE) | Licencia MIT estándar de este proyecto. |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Versiones exactas, licencias y enlaces originales de los motores y modelos incluidos. |
| [`extras/motores/`](extras/motores/) | Paquete opcional de motores locales (~46 MB) para leer sin internet + `.htaccess` de Apache. |
| [`extras/server.js`](extras/server.js) | Servidor HTTP local mínimo sin dependencias (`127.0.0.1:8765`) para el modo offline. |
| [`extras/iniciar.bat`](extras/iniciar.bat) | Lanzador para Windows de `extras/server.js`. |
| [`extras/qa-tests.js`](extras/qa-tests.js) | 60 pruebas automatizadas unitarias, de integridad del DOM y de privacidad estática (`node:test`). |
| [`extras/ocr-lab/`](extras/ocr-lab/) | Banco reproducible de pruebas OCR sintéticas (generador Python + arnés Playwright + puntuador). |

### Cómo estudiar este código

Si revisas este repositorio para aprender cómo se construye un **OCR multi-motor local y privado** sin frameworks:

1. **Empieza por la lógica pura y las pruebas:** Revisa el primer `<script>` de `index.html` (sin acceso al DOM) y ejecuta `node --test extras/qa-tests.js` para ver parsers, votación, recuperación con Luhn, validación MRZ y cálculo de fechas/centavos probados de forma aislada.
2. **Sigue el pipeline OCR de 5 etapas:** Lee [`DOCUMENTATION.md` §§3–6](DOCUMENTATION.md#3-pipeline-de-captura-de-datos) para ver la extracción de `/DCTDecode` + `/Rotate` en PDF, filtros, enderezado, voto entre motores y el ejemplo paso a paso de recuperación con Luhn.
3. **Verifica las garantías de cero persistencia:** Lee la [sección 8 (Privacidad y seguridad)](DOCUMENTATION.md#8-privacidad-y-seguridad) y comprueba cómo la prueba estática impide usar `localStorage`, `sessionStorage`, `indexedDB`, cookies, `fetch(` o `XMLHttpRequest`.
4. **Mide antes de ajustar:** Explora [`extras/ocr-lab/README.md`](extras/ocr-lab/README.md) para ver cómo se evalúan degradaciones sintéticas (desenfoque, reflejos, giros, baja resolución) sobre el `index.html` real.

### Licencia

Publicado bajo la [Licencia MIT](LICENSE). Los motores y modelos de terceros en `extras/motores/` (o cargados desde CDN) conservan sus propias licencias (Apache-2.0 y MIT); consulta [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
