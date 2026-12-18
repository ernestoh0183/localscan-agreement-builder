"use strict";

// Servidor local de la app: sirve ../index.html y extras/motores/ (lectores OCR) para leer sin internet
// solo en esta computadora (127.0.0.1). No guarda nada: los datos de clientes nunca pasan por aquí.

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 8765;
const HOST = process.env.HOST || "127.0.0.1";
const ROOT = __dirname;
const INDEX_PATH = path.join(ROOT, "..", "index.html"); // la app está en la raíz del repo; este servidor vive en extras/
const MOTORES_DIR = path.join(ROOT, "motores");

const TIPOS = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".onnx": "application/octet-stream",
  ".gz": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8"
};

function enviarIndex(res) {
  fs.readFile(INDEX_PATH, (err, data) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Error loading index.html");
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      "Pragma": "no-cache"
    });
    res.end(data);
  });
}

function enviarMotor(urlPath, res) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath.slice("/motores/".length));
  } catch (_) {
    rel = "";
  }
  const file = path.resolve(MOTORES_DIR, rel);
  // Solo archivos dentro de motores/ (sin ../ ni rutas absolutas)
  if (!rel || !file.startsWith(MOTORES_DIR + path.sep)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": TIPOS[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Content-Length": st.size,
      // Los motores llevan versión fija: el navegador puede reutilizarlos un día
      "Cache-Control": "public, max-age=86400"
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method not allowed");
    return;
  }
  if (urlPath === "/" || urlPath === "/index.html") return enviarIndex(res);
  if (urlPath.startsWith("/motores/")) return enviarMotor(urlPath, res);
  if (urlPath === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    // Ya hay uno abierto (por ejemplo, doble clic dos veces): se usa ese.
    console.log(`La app ya está abierta en http://${HOST}:${PORT}/`);
    process.exit(0);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const faltan = !fs.existsSync(path.join(MOTORES_DIR, "tesseract", "tesseract.min.js"));
  console.log(`Local server running at http://${HOST}:${PORT}/`);
  if (faltan) console.log("Aviso: no encuentro la carpeta motores/. La lectura usará internet.");
});
