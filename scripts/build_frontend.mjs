#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "frontend-src");
const DOCS_DIR = path.join(ROOT, "docs");

const CSS_FILES = [
  "assets/tokens-layout.css",
  "assets/cards-reader.css",
  "assets/timeline.css",
];

const JS_FILES = [
  { rel: "js/firebase-client.js", format: "esm" },
  { rel: "js/state-data.js", format: "iife" },
  { rel: "js/media-cover.js", format: "iife" },
  { rel: "js/views-render.js", format: "iife" },
  { rel: "js/interactions.js", format: "iife" },
];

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
  console.log(`  TOTAL: ${totalBefore} B -> ${totalAfter} B (-${totalPct}%)\n`);
}

main();
