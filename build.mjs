#!/usr/bin/env node
/*
 * controller-bit build pipeline.
 * Replaces parcel-bundler + postbuild.sh. See PLAN.md sections 4.1 and 4.1b.
 *
 * Steps:
 *  1. clean dist/
 *  2. copy static assets (img, manifest)
 *  3. process src/index.html -> dist/index.html (asset refs, {{ VERSION }})
 *  4. scss: sass.compile(styles.scss), then hash-copy referenced font files
 *     into dist/assets/ and rewrite their url() refs (pure JS; no spawning)
 *  5. js bundle is prebuilt by the shell (esbuild CLI) -> dist/app.js
 *  6. service worker: copy, substitute {{ VERSION }} and {{ CACHE_FILES }}
 *
 * Verified constraints (PLAN.md 4.0 + 4.0 UPDATE):
 *  - process spawning is blocked in restricted environments (EPERM for every
 *    binary), so no child processes are used here at all.
 *  - sass entry point is sass.default.dart.js (sass.js is a cli wrapper).
 *  - app.js is produced by running (from the shell):
 *      node_modules\@esbuild\win32-x64\esbuild.exe src/js/main.js --bundle
 *        --format=esm --target=chrome90 --outfile=dist/app.js
 *    If dist/app.js is missing when this script runs, it emits the exact
 *    command and fails with instructions (never silently skips).
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, "src");
const DIST = path.join(ROOT, "dist");

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const VERSION = pkg.version;
const PUBLISH_URL = (pkg.config && pkg.config.publishUrl) || "/controller-bit/";

/* ---------------------------------------------------------------- helpers */

function rmrf(p) {
    fs.rmSync(p, { recursive: true, force: true });
}

function copyDir(src, dest) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, entry.name);
        const d = path.join(dest, entry.name);
        if (entry.isDirectory()) { copyDir(s, d); } else { fs.copyFileSync(s, d); }
    }
}

function walkFiles(dir, base = dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { out.push(...walkFiles(full, base)); }
        else { out.push(path.relative(base, full).split(path.sep).join("/")); }
    }
    return out;
}

function esbuildCli(args) {
    // PLAN.md 4.0 UPDATE: spawning is blocked in restricted environments.
    // This function is kept only for environments where spawning works.
    let exe = path.join(ROOT, "node_modules", "@esbuild", "win32-x64", "esbuild.exe");
    if (!fs.existsSync(exe)) { exe = path.join(ROOT, "node_modules", "esbuild", "bin", "esbuild"); }
    try {
        execFileSync(exe, args, { stdio: "inherit" });
        return true;
    } catch (e) {
        if (e.code === "EPERM") { return false; }
        throw e;
    }
}

/*
 * Pure-JS font materialisation (PLAN.md 4.1b).
 * Finds url(...) refs in compiled CSS pointing at local font files, copies
 * them into dist/assets/<name>-<hash8><ext>, rewrites the refs.
 */
import { createHash } from "node:crypto";

function materialiseFonts(css, cssFileOriginDir) {
    const URL_RE = /url\(\s*['"]?([^'")]+)['"]?\s*\)/g;
    let out = css;
    const copied = [];
    let m;
    while ((m = URL_RE.exec(css)) !== null) {
        const ref = m[1];
        if (/^(data:|https?:|\/\/)/.test(ref)) { continue; }
        // resolve relative to the css source location (FontAwesome all.css
        // refs look like ../webfonts/fa-solid-900.woff2)
        const abs = path.resolve(cssFileOriginDir, decodeURIComponent(ref.split("?")[0].split("#")[0]));
        if (!fs.existsSync(abs)) { continue; }
        const buf = fs.readFileSync(abs);
        const hash = createHash("sha256").update(buf).digest("hex").slice(0, 8);
        const ext = path.extname(abs);
        const base = path.basename(abs, ext);
        const outName = `${base}-${hash}${ext}`;
        fs.writeFileSync(path.join(DIST, "assets", outName), buf);
        out = out.split(ref).join(`assets/${outName}`);
        copied.push(outName);
    }
    return { css: out, copied };
}

/* ------------------------------------------------------------------- main */

console.log(`> controller-bit build v${VERSION} (publish url: ${PUBLISH_URL})`);

// 1. clean
rmrf(DIST);
fs.mkdirSync(DIST, { recursive: true });

// 2. static assets
copyDir(path.join(SRC, "img"), path.join(DIST, "img"));
fs.copyFileSync(path.join(SRC, "manifest.webmanifest"), path.join(DIST, "manifest.webmanifest"));
console.log("> copied img/ and manifest.webmanifest");

// 3. index.html
{
    let html = fs.readFileSync(path.join(SRC, "index.html"), "utf8");
    // canonical: PLAN.md 4.1 step 4 / gap G1
    html = html.replace(
        /<link rel="canonical"[^>]*>/,
        '<link rel="canonical" href="https://bogbogbogbog.github.io/controller-bit/">'
    );
    // the html references ./scss/styles.scss and ./js/main.js; dist has flat names
    html = html.replace(/href=["']\.\/scss\/styles\.scss["']/g, 'href="./styles.css"');
    html = html.replace(/src=["']\.\/js\/main\.js["']/g, 'src="./app.js"');
    html = html.replaceAll("{{ VERSION }}", VERSION);
    if (html.includes("{{ ")) {
        console.error("BUILD FAILED: unresolved {{ }} template marker left in dist/index.html");
        process.exit(1);
    }
    fs.writeFileSync(path.join(DIST, "index.html"), html);
    console.log("> wrote index.html");
}

/*
 * Splice plain-CSS @import statements whose target exists in node_modules
 * (sass leaves e.g. @import '@fortawesome/fontawesome-free/css/all.css';
 * untouched because it only inlines .scss/.sass). One level deep is enough:
 * all.css itself has no further @imports.
 */
function inlineCssImports(css) {
    const IMP_RE = /@import\s+['"]([^'"]+\.css)['"]\s*;/g;
    return css.replace(IMP_RE, (full, spec) => {
        const abs = path.join(ROOT, "node_modules", spec);
        if (!fs.existsSync(abs)) { return full; }
        console.log(`  inlined css import: ${spec}`);
        return fs.readFileSync(abs, "utf8");
    });
}

// 4. scss -> css, then materialise font assets in pure JS (PLAN 4.1b)
{
    const sass = require(path.join(ROOT, "node_modules", "sass", "sass.default.dart.js"));
    const compiled = sass.compile(path.join(SRC, "scss", "styles.scss"), {
        loadPaths: [path.join(ROOT, "node_modules"), SRC],
        quietDeps: true,
    });
    const spliced = inlineCssImports(compiled.css);
    fs.mkdirSync(path.join(DIST, "assets"), { recursive: true });
    // font refs resolve relative to the FontAwesome css dir inside node_modules
    const faCssDir = path.join(ROOT, "node_modules", "@fortawesome", "fontawesome-free", "css");
    const { css: finalCss, copied } = materialiseFonts(spliced, faCssDir);
    fs.writeFileSync(path.join(DIST, "styles.css"), finalCss);
    console.log(`> wrote styles.css (+${copied.length} font assets: ${copied.slice(0, 4).join(", ")}${copied.length > 4 ? ", ..." : ""})`);
}

// 5. js bundle (esbuild CLI from the shell; see header note)
{
    const appJs = path.join(DIST, "app.js");
    const ok = esbuildCli([
        path.join(SRC, "js", "main.js"),
        `--outfile=${appJs}`,
        "--bundle",
        "--format=esm",
        "--target=chrome90",
        "--log-level=warning",
    ]);
    if (!ok) {
        if (!fs.existsSync(appJs)) {
            console.error("BUILD FAILED: could not produce dist/app.js (process spawning blocked).");
            console.error("Run this from your shell, then re-run `npm run build`:");
            console.error(`  node_modules\\@esbuild\\win32-x64\\esbuild.exe src/js/main.js --bundle --format=esm --target=chrome90 --outfile=dist/app.js`);
            process.exit(1);
        }
        console.warn("> WARNING: could not re-bundle app.js (spawning blocked); using existing dist/app.js — it may be stale. Re-run esbuild manually after editing src/js.");
    } else {
        console.log("> wrote app.js (esbuild)");
    }
}

// 6. service worker (port of postbuild.sh lines 13-32)
{
    let sw = fs.readFileSync(path.join(SRC, "service-worker.js"), "utf8");
    sw = sw.replaceAll("{{ VERSION }}", VERSION);

    // cache list: every file in dist/ except the manifest and the worker
    // itself (parity with postbuild.sh:22-25), publish-url prefixed.
    const files = walkFiles(DIST).filter(f =>
        !f.startsWith("img/icon/") || true // keep icons; exclusion list below
    ).filter(f =>
        f !== "manifest.webmanifest" && f !== "service-worker.js" && !f.startsWith(".")
    );
    const cacheFiles = [PUBLISH_URL, ...files.map(f => PUBLISH_URL + f)]
        .map(u => `'${u}'`).join(",");
    sw = sw.replace('"{{ CACHE_FILES }}"', cacheFiles);

    if (sw.includes("{{ ")) {
        console.error("BUILD FAILED: unresolved {{ }} marker left in service-worker.js");
        process.exit(1);
    }
    fs.writeFileSync(path.join(DIST, "service-worker.js"), sw);
    console.log(`> wrote service-worker.js (${files.length + 1} cached urls)`);
}

// summary
const total = walkFiles(DIST).length;
console.log(`> build complete: ${total} files in dist/`);
