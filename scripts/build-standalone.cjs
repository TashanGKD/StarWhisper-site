#!/usr/bin/env node
/**
 * Build one self-contained HTML file that can be sent directly to reviewers.
 *
 *   node scripts/build-standalone.cjs
 *   node scripts/build-standalone.cjs v3.2   # optional explicit output tag
 *
 * The build inlines the stylesheet, fonts, task imagery, snapshot data and
 * JavaScript. The result needs no folder, server or internet connection to
 * render and interact; the leaderboard uses the embedded public-data snapshot.
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "share");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const VERSION_TAG =
  process.argv[2] || `v${pkg.version.split(".").slice(0, 2).join(".")}`;
const OUT_FILE = path.join(OUT_DIR, `StarWhisper-${VERSION_TAG}-standalone.html`);

const MIME_BY_EXTENSION = {
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), "utf8");
}

function toDataUri(relativePath) {
  const filePath = path.join(ROOT, relativePath);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing asset referenced by styles.css: ${relativePath}`);
  }
  const mime = MIME_BY_EXTENSION[path.extname(filePath).toLowerCase()] || "application/octet-stream";
  return `data:${mime};base64,${fs.readFileSync(filePath).toString("base64")}`;
}

function build() {
  let html = read("index.html");
  let css = read("styles.css");
  const data = read("data.js");
  const app = read("app.js");

  // Inline every asset used by the stylesheet (ten fonts + two NASA task images).
  let inlinedAssets = 0;
  css = css.replace(/url\("(assets\/[^"]+)"\)/g, (match, relativePath) => {
    inlinedAssets += 1;
    return `url("${toDataUri(relativePath)}")`;
  });
  if (inlinedAssets === 0) throw new Error("No local assets were found in styles.css");
  css = css.replace(/<\/style/gi, "<\\/style");

  // Remove local preloads: there are no sibling files to preload in a single file.
  const preloadPattern = /^[ \t]*<link rel="preload"[^>]*>\r?\n/gm;
  const preloadCount = (html.match(preloadPattern) || []).length;
  html = html.replace(preloadPattern, "");
  if (preloadCount !== 2) throw new Error(`Expected 2 local preload links, removed ${preloadCount}`);

  // Inline the stylesheet and both scripts in their original logical order.
  const headPattern = /^[ \t]*<link rel="stylesheet" href="styles\.css" \/>\r?\n[ \t]*<script src="data\.js" defer><\/script>\r?\n[ \t]*<script src="app\.js" defer><\/script>$/m;
  if (!headPattern.test(html)) throw new Error("Could not find the stylesheet/script block in index.html");
  const inlineBlock = [
    "    <style>",
    css,
    "    </style>",
    "    <script>",
    data.replace(/<\/script/gi, "<\\/script"),
    "    </script>",
    "    <script>",
    app.replace(/<\/script/gi, "<\\/script"),
    "    </script>",
  ].join("\n");
  html = html.replace(headPattern, () => inlineBlock);

  // A small provenance marker for anyone opening the file later.
  html = html.replace(
    "  </head>",
    '    <meta name="starwhisper-build" content="standalone · self-contained · offline snapshot" />\n  </head>'
  );

  // Guard against shipping a half-inlined file.
  const forbiddenLocalRefs = [
    "styles.css",
    "data.js",
    "app.js",
    "assets/fonts/",
    "sun-aia193.jpg",
  ].filter((needle) => html.includes(needle));
  if (forbiddenLocalRefs.length) {
    throw new Error(`Unexpected local references remain in the standalone build: ${forbiddenLocalRefs.join(", ")}`);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, html, "utf8");
  const size = fs.statSync(OUT_FILE).size;
  console.log(`Standalone build written: ${OUT_FILE}`);
  console.log(`  ${VERSION_TAG} · ${(size / 1024).toFixed(1)} KB · ${inlinedAssets} embedded assets · 0 external files required`);
  console.log("  Leaderboard: embedded public-data snapshot; live API is used when hosted over HTTP(S).");
}

build();
