#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "frontend-src");
const DOCS_DIR = path.join(ROOT, "docs");
const HTML_TARGETS = [
  path.join(DOCS_DIR, "index.html"),
  path.join(ROOT, "profiles", "zh-tw", "frontend", "index.html"),
];
const SW_PATH = path.join(DOCS_DIR, "sw.js");

const CSS_FILES = [
  "assets/tokens-layout.css",
  "assets/cards-reader.css",
  "assets/timeline.css",
];

const JS_FILES = [
  { rel: "js/state-data.js", format: "iife" },
  { rel: "js/media-cover.js", format: "iife" },
  { rel: "js/views-render.js", format: "iife" },
  { rel: "js/notifications.js", format: "iife" },
  { rel: "js/interactions.js", format: "iife" },
];

const ALL_SHELL_RELS = [...CSS_FILES, ...JS_FILES.map((item) => item.rel)];

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function computeBuildHash() {
  const hash = crypto.createHash("sha256");
  for (const rel of ALL_SHELL_RELS) {
    hash.update(rel);
    hash.update("\0");
    hash.update(fs.readFileSync(path.join(DOCS_DIR, rel)));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 8);
}

function stampAssetQueries(text, buildHash) {
  let out = text;
  for (const rel of ALL_SHELL_RELS) {
    const pattern = new RegExp(`(\\./${escapeRegExp(rel)})(?:\\?v=[a-zA-Z0-9._-]+)?`, "g");
    out = out.replace(pattern, `$1?v=${buildHash}`);
  }
  return out;
}

function updateVersionedFiles(buildHash) {
  for (const htmlPath of HTML_TARGETS) {
    if (!fs.existsSync(htmlPath)) continue;
    const raw = fs.readFileSync(htmlPath, "utf8");
    const next = stampAssetQueries(raw, buildHash);
    if (next !== raw) {
      fs.writeFileSync(htmlPath, next, "utf8");
    }
  }

  let cacheName = `toner-shell-v19-${buildHash}`;
  if (fs.existsSync(SW_PATH)) {
    let sw = fs.readFileSync(SW_PATH, "utf8");
    const verMatch = sw.match(/const\s+CACHE_NAME\s*=\s*"toner-shell-(v\d+)(?:-[a-zA-Z0-9._-]+)?"/);
    const major = verMatch ? verMatch[1] : "v19";
    cacheName = `toner-shell-${major}-${buildHash}`;

    sw = sw.replace(
      /const\s+BUILD_HASH\s*=\s*"[^"]*";/,
      `const BUILD_HASH = "${buildHash}";`
    );
    sw = sw.replace(
      /const\s+CACHE_NAME\s*=\s*"[^"]*";/,
      `const CACHE_NAME = "${cacheName}";`
    );
    sw = stampAssetQueries(sw, buildHash);
    fs.writeFileSync(SW_PATH, sw, "utf8");
  }
  return cacheName;
}

function minifyWithEsbuild(srcPath, outPath, args) {
  execFileSync("npx", ["--yes", "esbuild", srcPath, `--outfile=${outPath}`, "--minify", ...args], {
    cwd: ROOT,
    stdio: "inherit",
  });
}

function main() {
  const stats = [];

  for (const rel of CSS_FILES) {
    const srcPath = path.join(SRC_DIR, rel);
    const outPath = path.join(DOCS_DIR, rel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    minifyWithEsbuild(srcPath, outPath, []);
    const before = fs.statSync(srcPath).size;
    const after = fs.statSync(outPath).size;
    stats.push({ file: `docs/${rel}`, before, after });
  }

  for (const { rel, format } of JS_FILES) {
    const srcPath = path.join(SRC_DIR, rel);
    const outPath = path.join(DOCS_DIR, rel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const extra = format === "esm" ? ["--format=esm"] : [];
    minifyWithEsbuild(srcPath, outPath, ["--target=es2020", ...extra]);
    const before = fs.statSync(srcPath).size;
    const after = fs.statSync(outPath).size;
    stats.push({ file: `docs/${rel}`, before, after });
  }

  const buildHash = computeBuildHash();
  const cacheName = updateVersionedFiles(buildHash);

  let totalBefore = 0;
  let totalAfter = 0;
  console.log("\nFrontend asset minification summary:");
  for (const row of stats) {
    totalBefore += row.before;
    totalAfter += row.after;
    const pct = ((1 - row.after / row.before) * 100).toFixed(1);
    console.log(`  ${row.file}: ${row.before} B -> ${row.after} B (-${pct}%)`);
  }
  const totalPct = ((1 - totalAfter / totalBefore) * 100).toFixed(1);
  console.log(`  TOTAL: ${totalBefore} B -> ${totalAfter} B (-${totalPct}%)`);
  console.log(`  BUILD_HASH: ${buildHash} | CACHE_NAME: ${cacheName}\n`);
}

main();
