# LocalScan Agreement Builder · extras/

🇬🇧 English · 🇪🇸 [Español](#español)

**Not needed to use the app**: `index.html` in the repository root works on its own. This folder holds support material.

| Item | What it is |
|---|---|
| `motores/` | Local copies of the OCR engines (~46 MB, pinned versions, licenses in `motores/licencias/`), to read **offline**. |
| `server.js` | Dependency-free local server: serves `../index.html` and `motores/` at `http://127.0.0.1:8765/`. Run `node server.js`. |
| `iniciar.bat` | Windows: double-click to start `server.js` and open the browser. |
| `qa-tests.js` | 60 unit and static tests: `node --test qa-tests.js`. |
| `ocr-lab/` | OCR benchmark with synthetic documents (see its README). |

Details in section 10 of [DOCUMENTATION.md](../DOCUMENTATION.md).

---

## Español

**No hace falta para usar la app**: `index.html`, en la raíz del repositorio, funciona solo. Esta carpeta guarda material de soporte.

| Elemento | Qué es |
|---|---|
| `motores/` | Copias locales de los motores de OCR (~46 MB, versiones fijas, licencias en `motores/licencias/`), para leer **sin internet**. |
| `server.js` | Servidor local sin dependencias: sirve `../index.html` y `motores/` en `http://127.0.0.1:8765/`. Ejecuta `node server.js`. |
| `iniciar.bat` | Windows: doble clic para arrancar `server.js` y abrir el navegador. |
| `qa-tests.js` | 60 pruebas unitarias y estáticas: `node --test qa-tests.js`. |
| `ocr-lab/` | Banco de pruebas OCR con documentos sintéticos (ver su README). |

Detalles en la sección 10 de [DOCUMENTATION.md](../DOCUMENTATION.md).
