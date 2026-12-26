#!/usr/bin/env node
/**
 * Rebuild the local, copy-aware font subsets.
 *
 *   node scripts/build-fonts.cjs
 *
 * Run this after changing Chinese copy in index.html / app.js / data.js.
 * It asks Google Fonts for only the characters present in those files and
 * writes compact WOFF2 files into assets/fonts. Requires network access.
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const FONT_DIR = path.join(ROOT, "assets", "fonts");
const SOURCE_FILES = ["index.html", "app.js", "data.js"];
const EXTRA_CHARS =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.,:;!?()[]{}<>+-=/%&#@_|~*`'\"\\ ";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const FONTS = [
  { file: "noto-serif-sc-500.woff2", family: "Noto Serif SC", spec: "wght@500", subset: true },
  { file: "noto-serif-sc-600.woff2", family: "Noto Serif SC", spec: "wght@600", subset: true },
  { file: "noto-serif-sc-700.woff2", family: "Noto Serif SC", spec: "wght@700", subset: true },
  { file: "noto-sans-sc-400.woff2", family: "Noto Sans SC", spec: "wght@400", subset: true },
  { file: "noto-sans-sc-500.woff2", family: "Noto Sans SC", spec: "wght@500", subset: true },
  { file: "noto-sans-sc-600.woff2", family: "Noto Sans SC", spec: "wght@600", subset: true },
  { file: "instrument-serif-regular.woff2", family: "Instrument Serif", spec: "wght@400", subset: true },
  { file: "instrument-serif-italic.woff2", family: "Instrument Serif", spec: "ital,wght@1,400", subset: true },
  { file: "ibm-plex-mono-400.woff2", family: "IBM Plex Mono", spec: "wght@400", subset: true },
  { file: "ibm-plex-mono-500.woff2", family: "IBM Plex Mono", spec: "wght@500", subset: true },
];

async function main() {
  fs.mkdirSync(FONT_DIR, { recursive: true });
  const source = SOURCE_FILES.map((file) =>
    fs.readFileSync(path.join(ROOT, file), "utf8")
  ).join("\n");
  const charset = Array.from(
    new Set(Array.from(source + EXTRA_CHARS).filter((character) => character >= " " && character !== "\u00a0"))
  )
    .sort()
    .join("");

  console.log(`Copy-aware charset: ${Array.from(charset).length} characters`);
  let downloaded = 0;

  for (const font of FONTS) {
    const textQuery = font.subset ? `&text=${encodeURIComponent(charset)}` : "";
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font.family)}:${font.spec}&display=swap${textQuery}`;
    const cssResponse = await fetch(cssUrl, { headers: { "user-agent": USER_AGENT } });
    if (!cssResponse.ok) {
      throw new Error(`${font.family} CSS request failed: HTTP ${cssResponse.status}`);
    }
    const css = await cssResponse.text();
    const urls = [...css.matchAll(/url\((https:[^)]+)\)\s*format\(['"]?woff2/g)].map((match) => match[1]);
    if (!urls.length) {
      throw new Error(`${font.family}: no WOFF2 URL found in Google Fonts response`);
    }
    // With the text= parameter Google returns one face. Without it, the final
    // split is the basic Latin range, which is what this interface needs.
    const sourceUrl = font.subset ? urls[0] : urls[urls.length - 1];
    const fontResponse = await fetch(sourceUrl, { headers: { "user-agent": USER_AGENT } });
    if (!fontResponse.ok) {
      throw new Error(`${font.file} download failed: HTTP ${fontResponse.status}`);
    }
    const buffer = Buffer.from(await fontResponse.arrayBuffer());
    fs.writeFileSync(path.join(FONT_DIR, font.file), buffer);
    console.log(`  ${font.file.padEnd(30)} ${String(buffer.length).padStart(7)} bytes`);
    downloaded += 1;
  }

  console.log(`Done: ${downloaded} font files updated in assets/fonts/.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
