# LocalScan Agreement Builder

> **Private, in-browser OCR that turns IDs, cards and screenshots into a ready-to-sign payment agreement.**  
> *OCR privado en el navegador que convierte identificaciones, tarjetas y capturas en un acuerdo de pago listo para firmar.*

🇬🇧 English · 🇪🇸 [Español](#español)

A **single HTML file** that reads ID documents, payment cards and CRM screenshots (PDF, photo, webcam or Ctrl+V) and fills in a two-page payment form, **without sending anything to the cloud and without storing anything**. OCR runs entirely in the browser with Tesseract.js, PaddleOCR (ONNX Runtime Web), ZXing and PDF.js; the readings of both OCR engines are fused and validated (Luhn, MRZ check digits, formats) before a mandatory human check.

**Accuracy:** 96.8% per field on a synthetic benchmark of 111 documents (from 73.3%), and 577/577 on a private matrix of real documents at 179 sizes.

## Use it

1. Download `index.html`.
2. Open it in Chrome, Edge or Firefox.

That's it. The OCR engines load from a CDN, at pinned versions, the first time you scan (an internet connection is needed for reading; the form works offline). To read fully offline, run `node extras/server.js` (section 10 of the documentation).

The interface is bilingual: EN / ES button, or `index.html?lang=en`.

## Documentation

Everything else (problem, architecture with diagrams, capture pipeline, engines, image filters, fusion and validation, benchmark, privacy, deployment, lessons learned) is in **[DOCUMENTATION.md](DOCUMENTATION.md)**.

## Extras

`extras/` holds optional support material: offline engines, local server, QA tests and the OCR benchmark. Not needed to use the app.

## License

[MIT](LICENSE). The OCR engines loaded at runtime keep their own licenses (Apache-2.0 and MIT).

---

## Español

**LocalScan Agreement Builder:** OCR privado en el navegador que convierte identificaciones, tarjetas y capturas en un acuerdo de pago listo para firmar.

Un **solo archivo HTML** que lee documentos de identidad, tarjetas de pago y capturas de un CRM (PDF, foto, cámara o Ctrl+V) y rellena un formulario de pago de dos páginas, **sin enviar nada a la nube y sin guardar nada**. El OCR corre entero en el navegador con Tesseract.js, PaddleOCR (ONNX Runtime Web), ZXing y PDF.js; las lecturas de los dos motores se fusionan y se validan (Luhn, dígitos de control MRZ, formatos) antes de una revisión humana obligatoria.

**Precisión:** 96,8 % por campo en un banco sintético de 111 documentos (desde 73,3 %), y 577/577 en una matriz privada de documentos reales a 179 tamaños.

### Cómo usarlo

1. Descarga `index.html`.
2. Ábrelo en Chrome, Edge o Firefox.

Nada más. Los motores de OCR se cargan desde un CDN, en versiones fijas, la primera vez que escaneas (para leer hace falta internet; el formulario funciona sin conexión). Para leer totalmente sin internet, ejecuta `node extras/server.js` (sección 10 de la documentación).

La interfaz es bilingüe: botón EN / ES, o `index.html?lang=es`.

### Documentación

Todo lo demás (problema, arquitectura con diagramas, pipeline de captura, motores, filtros de imagen, fusión y validación, banco de pruebas, privacidad, despliegue, lecciones aprendidas) está en **[DOCUMENTATION.md](DOCUMENTATION.md)**.

### Extras

`extras/` guarda material de soporte opcional: motores sin internet, servidor local, pruebas QA y banco de pruebas OCR. No hace falta para usar la app.

### Licencia

[MIT](LICENSE). Los motores de OCR que se cargan al usar la app conservan sus propias licencias (Apache-2.0 y MIT).
