# extras/ocr-lab/ · OCR benchmark (100% synthetic data)

🇬🇧 English · 🇪🇸 [Español abajo](#español)

Measures the real app's accuracy field by field. See section 7 of [DOCUMENTATION.md](../../DOCUMENTATION.md).

## Requirements

- Python 3 with Pillow and the DejaVu and FreeFont fonts (`fonts-dejavu`, `fonts-freefont-ttf` on Debian/Ubuntu).
- Node.js 18+ with Playwright installed globally (`npm i -g playwright && npx playwright install chromium`).
- The `extras/motores/` folder (or build it with `build_motores.sh`).

## Usage

```bash
mkdir -p /tmp/ocrlab/gen
python3 -I gen.py                                   # 111 images + /tmp/ocrlab/cases.json
MOTORES=$PWD/../motores/ node harness.js ../../index.html /tmp/ocrlab/cases.json /tmp/ocrlab/out.json
python3 -I score.py /tmp/ocrlab/out.json            # accuracy per field and variant; failures in /tmp/ocrlab/fails.txt
```

`OCRDUMP=1` saves each pass's OCR text for debugging. Reference output: `resultado-referencia.txt` (v7 baseline: 275/285 = 96.5%). With full-page PaddleOCR fusion (v10–v14), accuracy reached 276/285 = 96.8% (`id.name` 48/48); see section 7 of [DOCUMENTATION.md](../../DOCUMENTATION.md).

| File | What it does |
|---|---|
| `gen.py` | Generates cards (6 designs, front and back), licenses, TD3 passports, a TD1 permit, a consular ID and CRM profiles, with 6 degradations (clean, low resolution, 90°, 180°, photo with glare, blur). Fixed seed: always the same images. |
| `harness.js` | Opens the app in headless Chromium, serves `motores/` from disk, uploads each image to the capture modal and saves the fields read. |
| `harness-servidor.js` | Same, but against the app actually served (`BASE=http://127.0.0.1:8765/` or an HTTPS host). |
| `score.py` | Compares against each case's ground truth. |
| `scales.py` | 24 size variants (67%–300%) of any screenshot, to test scale robustness. **Never commit real screenshots.** |
| `build_motores.sh` | Copies from `node_modules` only the engine files the app uses, with their licenses. |

---

## Español

Mide la precisión de la app real campo por campo. Ver la sección 7 de [DOCUMENTATION.md](../../DOCUMENTATION.md).

**Requisitos:** Python 3 con Pillow y las fuentes DejaVu y FreeFont; Node.js 18+ con Playwright global; la carpeta `extras/motores/`.

**Uso:** los mismos comandos de arriba. `OCRDUMP=1` guarda el texto OCR de cada pase. Salida de referencia: `resultado-referencia.txt` (línea base v7: 275/285 = 96,5 %). Con la fusión de PaddleOCR de página completa (v10–v14), la precisión subió a 276/285 = 96,8 % (`id.name` 48/48); ver sección 7 de [DOCUMENTATION.md](../../DOCUMENTATION.md).

| Archivo | Qué hace |
|---|---|
| `gen.py` | Genera tarjetas (6 diseños, anverso y reverso), licencias, pasaportes TD3, permiso TD1, matrícula consular y fichas CRM, con 6 degradaciones. Semilla fija. |
| `harness.js` | Abre la app en Chromium headless, sirve `motores/` desde disco, sube cada imagen al modal de captura y guarda los campos leídos. |
| `harness-servidor.js` | Igual, contra la app servida de verdad (`BASE=http://127.0.0.1:8765/` o un hosting HTTPS). |
| `score.py` | Compara con la verdad de cada caso. |
| `scales.py` | 24 variantes de tamaño (67 %–300 %) de cualquier captura. **No subas capturas reales al repositorio.** |
| `build_motores.sh` | Copia desde `node_modules` solo los archivos de los motores que usa la app, con sus licencias. |
