# Third-Party Notices / Avisos de terceros

🇬🇧 [English](#english) · 🇪🇸 [Español](#español)

---

## English

**LocalScan Agreement Builder** itself is released under the [MIT License](LICENSE).

The optional offline engines bundled in `extras/motores/` (and loaded at the exact same pinned versions from jsDelivr when `motores/` is absent) remain under their respective upstream open-source licenses:

| Component | Pinned Version | License | Upstream Project | Local License File |
|---|---|---|---|---|
| `tesseract.js` | `7.0.0` | Apache-2.0 | https://github.com/naptha/tesseract.js | [tesseract.js.txt](extras/motores/licencias/tesseract.js.txt) |
| `tesseract.js-core` | `7.0.0` | Apache-2.0 | https://github.com/naptha/tesseract.js-core | [tesseract.js-core.txt](extras/motores/licencias/tesseract.js-core.txt) |
| `@tesseract.js-data/eng` (`4.0.0_best_int`) | `1.0.0` | Apache-2.0 | https://github.com/naptha/tessdata | [tesseract.js.txt](extras/motores/licencias/tesseract.js.txt) |
| `onnxruntime-web` | `1.31.1` | MIT | https://github.com/microsoft/onnxruntime | [onnxruntime-web.txt](extras/motores/licencias/onnxruntime-web.txt) |
| `@gutenye/ocr-models` (PaddleOCR PP-OCRv4 `det` & `rec`) | `1.4.2` | MIT (package) / Apache-2.0 (PaddleOCR models) | https://github.com/gutenye/ocr | [gutenye-ocr-models.txt](extras/motores/licencias/gutenye-ocr-models.txt) |
| `pdfjs-dist` (legacy build) | `6.5.438` | Apache-2.0 | https://github.com/mozilla/pdf.js | [pdfjs-dist.txt](extras/motores/licencias/pdfjs-dist.txt) |
| `zxing-wasm` | `3.1.9` | MIT | https://github.com/Sec-ant/zxing-wasm | [zxing-wasm.txt](extras/motores/licencias/zxing-wasm.txt) |

> **Note:** PaddleOCR's Latin character map is embedded directly in `index.html` (avoiding runtime `fetch()` calls). The trained models themselves (`ch_PP-OCRv4_det_infer.onnx`, `ch_PP-OCRv4_rec_infer.onnx`) are under the Apache-2.0 license from the PaddleOCR project (https://github.com/PaddlePaddle/PaddleOCR).

---

## Español

**LocalScan Agreement Builder** se publica bajo la [Licencia MIT](LICENSE).

Los motores opcionales incluidos en `extras/motores/` (y cargados en las mismas versiones exactas desde jsDelivr cuando no está `motores/`) conservan sus respectivas licencias de código abierto:

| Componente | Versión fija | Licencia | Proyecto original | Archivo de licencia local |
|---|---|---|---|---|
| `tesseract.js` | `7.0.0` | Apache-2.0 | https://github.com/naptha/tesseract.js | [tesseract.js.txt](extras/motores/licencias/tesseract.js.txt) |
| `tesseract.js-core` | `7.0.0` | Apache-2.0 | https://github.com/naptha/tesseract.js-core | [tesseract.js-core.txt](extras/motores/licencias/tesseract.js-core.txt) |
| `@tesseract.js-data/eng` (`4.0.0_best_int`) | `1.0.0` | Apache-2.0 | https://github.com/naptha/tessdata | [tesseract.js.txt](extras/motores/licencias/tesseract.js.txt) |
| `onnxruntime-web` | `1.31.1` | MIT | https://github.com/microsoft/onnxruntime | [onnxruntime-web.txt](extras/motores/licencias/onnxruntime-web.txt) |
| `@gutenye/ocr-models` (PaddleOCR PP-OCRv4 `det` y `rec`) | `1.4.2` | MIT (paquete) / Apache-2.0 (modelos PaddleOCR) | https://github.com/gutenye/ocr | [gutenye-ocr-models.txt](extras/motores/licencias/gutenye-ocr-models.txt) |
| `pdfjs-dist` (build legacy) | `6.5.438` | Apache-2.0 | https://github.com/mozilla/pdf.js | [pdfjs-dist.txt](extras/motores/licencias/pdfjs-dist.txt) |
| `zxing-wasm` | `3.1.9` | MIT | https://github.com/Sec-ant/zxing-wasm | [zxing-wasm.txt](extras/motores/licencias/zxing-wasm.txt) |

> **Nota:** el mapa de caracteres latinos de PaddleOCR está embebido directamente en `index.html` (para no usar `fetch()` en tiempo de ejecución). Los modelos entrenados (`ch_PP-OCRv4_det_infer.onnx`, `ch_PP-OCRv4_rec_infer.onnx`) pertenecen al proyecto PaddleOCR bajo licencia Apache-2.0 (https://github.com/PaddlePaddle/PaddleOCR).
