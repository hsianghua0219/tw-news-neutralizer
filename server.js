import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const DOCS_DIR = path.resolve(__dirname, "docs");
const ZH_TW_FRONTEND_DIR = path.resolve(__dirname, "profiles/zh-tw/frontend");

const MIME_MAP = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function resolveFile(pathname) {
  let clean = decodeURIComponent(pathname.split("?")[0].split("#")[0]);
  if (clean === "/" || clean === "") clean = "/index.html";

  // Prevent path traversal
  const safePath = path.normalize(clean).replace(/^(\.\.[\/\\])+/, "");

  // Priority 1: Check docs/
  const docPath = path.join(DOCS_DIR, safePath);
  if (docPath.startsWith(DOCS_DIR) && fs.existsSync(docPath) && fs.statSync(docPath).isFile()) {
    return docPath;
  }

  // Priority 2: Check profiles/zh-tw/frontend/ (icons, overrides)
  const twPath = path.join(ZH_TW_FRONTEND_DIR, safePath);
  if (twPath.startsWith(ZH_TW_FRONTEND_DIR) && fs.existsSync(twPath) && fs.statSync(twPath).isFile()) {
    return twPath;
  }

  // Fallback to docs/index.html for SPA routes
  const indexPath = path.join(DOCS_DIR, "index.html");
  if (fs.existsSync(indexPath)) {
    return indexPath;
  }

  return null;
}

const server = http.createServer((req, res) => {
  const filePath = resolveFile(req.url || "/");
  if (!filePath) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("404 Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_MAP[ext] || "application/octet-stream";

  res.statusCode = 200;
  res.setHeader("Content-Type", contentType);

  // Development cache control: disable caching for sw.js and index.html so updates are immediately visible
  if (path.basename(filePath) === "sw.js" || ext === ".html") {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  } else {
    res.setHeader("Cache-Control", "public, max-age=3600");
  }

  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`[toner-server] Server listening at http://${HOST}:${PORT} (docs: ${DOCS_DIR})`);
});
