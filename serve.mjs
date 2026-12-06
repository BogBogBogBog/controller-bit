#!/usr/bin/env node
/*
 * Minimal static dev server for dist/. Replaces `parcel --https`.
 * See PLAN.md 4.2. Web Bluetooth requires a secure context: localhost
 * qualifies, so the UI can be iterated locally, but real BLE pairing is
 * best tested from the deployed https://bogbogbogbog.github.io/controller-bit/
 * URL (or any https host).
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.PORT || 8080);

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".eot": "application/vnd.ms-fontobject",
    ".map": "application/json; charset=utf-8",
};

const server = http.createServer((req, res) => {
    try {
        let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
        if (urlPath.endsWith("/")) { urlPath += "index.html"; }
        // serve /controller-bit/... from dist root so the PWA scope works locally too
        const publishPrefix = "/controller-bit/";
        if (urlPath.startsWith(publishPrefix)) { urlPath = urlPath.slice(publishPrefix.length - 1); }
        const file = path.normalize(path.join(DIST, urlPath));
        if (!file.startsWith(DIST)) {
            res.writeHead(403); res.end("forbidden"); return;
        }
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
            res.writeHead(404, { "Content-Type": "text/plain" }); res.end("not found: " + urlPath); return;
        }
        const ext = path.extname(file).toLowerCase();
        res.writeHead(200, {
            "Content-Type": MIME[ext] || "application/octet-stream",
            "Cache-Control": "no-cache",
        });
        fs.createReadStream(file).pipe(res);
    } catch (e) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("server error: " + e.message);
    }
});

server.listen(PORT, () => {
    console.log(`controller-bit dev server`);
    console.log(`  http://localhost:${PORT}/`);
    console.log(`  http://localhost:${PORT}/controller-bit/   (same content, PWA scope)`);
    console.log(`note: real Bluetooth pairing needs https or localhost; final testing`);
    console.log(`      should happen on the deployed GitHub Pages URL.`);
});
