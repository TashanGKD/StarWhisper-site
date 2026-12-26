#!/usr/bin/env node
/**
 * Zero-dependency preview server for the StarWhisper official-tasks concept.
 *
 *   node server.mjs            → http://127.0.0.1:4173
 *   PORT=5000 node server.mjs  → http://127.0.0.1:5000
 *
 * It serves the static prototype and exposes a same-origin, read-only proxy for
 * the public leaderboard so the page can show live data without CORS changes:
 *   /api/v1/leaderboard → https://astro.deltae.tech/api/v1/leaderboard
 */

import http from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || process.argv[2] || 4173);
const UPSTREAM = "https://astro.deltae.tech/api/v1/leaderboard";
const ALLOWED_PROXY_PATHS = new Set(["/api/v1/leaderboard", "/api/leaderboard"]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
};

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
}

function proxyLeaderboard(response) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  fetch(UPSTREAM, {
    headers: {
      Accept: "application/json",
      "User-Agent": "StarWhisper-Concept-Preview/1.0",
    },
    signal: controller.signal,
  })
    .then(async (upstream) => {
      if (!upstream.ok) throw new Error(`Upstream returned ${upstream.status}`);
      const body = await upstream.text();
      // Parse before forwarding, so a broken upstream never poisons the client.
      JSON.parse(body);
      response.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Data-Source": "astro.deltae.tech",
      });
      response.end(body);
    })
    .catch((error) => {
      if (!response.headersSent) {
        sendJson(response, 502, {
          error: "leaderboard_unavailable",
          message: "公开榜单暂时不可用，前端将保留设计快照。",
          detail: String(error.message || error),
        });
      }
    })
    .finally(() => clearTimeout(timeout));
}

function resolveFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch (error) {
    return null;
  }
  const candidate = path.resolve(ROOT, "." + decoded);
  if (candidate !== ROOT && !candidate.startsWith(ROOT + path.sep)) return null;
  if (!existsSync(candidate)) return null;
  let stat;
  try {
    stat = statSync(candidate);
  } catch (error) {
    return null;
  }
  if (stat.isDirectory()) {
    const index = path.join(candidate, "index.html");
    return existsSync(index) ? index : null;
  }
  return stat.isFile() ? candidate : null;
}

const server = http.createServer(async (request, response) => {
  try {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end("Method Not Allowed");
      return;
    }
    const url = new URL(request.url || "/", `http://${request.headers.host || "127.0.0.1"}`);
    if (ALLOWED_PROXY_PATHS.has(url.pathname)) {
      if (request.method === "HEAD") {
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        response.end();
        return;
      }
      proxyLeaderboard(response);
      return;
    }

    let pathname = url.pathname;
    if (pathname === "/") pathname = "/index.html";
    const filePath = resolveFile(pathname);
    if (!filePath) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("404 · Not found in this preview");
      return;
    }
    const extension = path.extname(filePath).toLowerCase();
    const cacheControl = extension === ".woff2" || extension === ".jpg"
      ? "public, max-age=86400"
      : "no-store";
    const size = statSync(filePath).size;
    response.writeHead(200, {
      "Content-Type": MIME[extension] || "application/octet-stream",
      "Content-Length": size,
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    createReadStream(filePath).pipe(response);
  } catch (error) {
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(`Preview server error: ${error.message}`);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`StarWhisper concept preview → http://${HOST}:${PORT}`);
  console.log("Public leaderboard proxy → /api/v1/leaderboard (read-only)");
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Try: PORT=4174 node server.mjs`);
  } else {
    console.error(error);
  }
  process.exit(1);
});
