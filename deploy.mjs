#!/usr/bin/env node
/*
 * Build + publish dist/ to the gh-pages branch. See PLAN.md 4.10.
 *
 *   node deploy.mjs            bump patch version (committed to main), build, publish
 *   node deploy.mjs --no-bump  build + publish only
 *   node deploy.mjs --dry-run  print the plan, do everything except push
 *
 * main's history is NEVER rewritten. Only gh-pages gets a force push
 * (--force-with-lease). First deploy creates gh-pages as an orphan branch.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const WORKTREE_DIR = path.join(ROOT, ".gh-pages-worktree");
const DRY_RUN = process.argv.includes("--dry-run");
const NO_BUMP = process.argv.includes("--no-bump");

function git(args, opts = {}) {
    try {
        return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", ...opts }).trim();
    } catch (e) {
        if (e.code === "EPERM") {
            // PLAN 4.1b: restricted environments block spawning from Node.
            // Print the exact manual commands instead of half-executing.
            console.error("DEPLOY ABORTED: this environment blocks process spawning (EPERM).");
            console.error("Run the deploy steps manually from your shell:");
            console.error("  1. node build.mjs");
            console.error("  2. git worktree add .gh-pages-worktree gh-pages   (skip if branch missing)");
            console.error("     # if the branch does not exist yet:");
            console.error("     #   git commit-tree 4b825dc642cb6eb9a060e54bf8d69288fbee4904  # note the hash");
            console.error("     #   git branch gh-pages <hash-from-above>");
            console.error("     #   git worktree add .gh-pages-worktree gh-pages");
            console.error("  3. remove everything inside .gh-pages-worktree except .git,");
            console.error(`     then copy dist/** into it (all files: ${distFilesSummary()})`);
            console.error("  4. git -C .gh-pages-worktree add -A");
            console.error(`  5. git -C .gh-pages-worktree commit -m \"Deploy v${currentVersion()}\"`);
            console.error("  6. git -C .gh-pages-worktree push --force-with-lease origin gh-pages");
            console.error("  7. git worktree remove --force .gh-pages-worktree");
            console.error("Then enable Pages: Settings -> Pages -> Deploy from a branch -> gh-pages / root");
            process.exit(2);
        }
        throw e;
    }
}

function currentVersion() {
    return JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
}

function distFilesSummary() {
    try { return fs.readdirSync(path.join(ROOT, "dist")).join(", "); }
    catch { return "(run node build.mjs first)"; }
}

function fail(msg) {
    console.error(`DEPLOY ABORTED: ${msg}`);
    process.exit(1);
}

/* ------------------------------------------------------------- preflight */

try { git(["rev-parse", "--is-inside-work-tree"]); }
catch { fail("not inside a git work tree"); }

const remote = (() => { try { return git(["remote", "get-url", "origin"]); } catch { return null; } })();
if (!remote) { fail("no 'origin' remote configured"); }

const gitEmail = (() => { try { return git(["config", "user.email"]); } catch { return ""; } })();
if (!gitEmail && !DRY_RUN) { fail("git user.email is not configured (git config --global user.email \"you@example.com\")"); }

// uncommitted changes only matter for the version bump commit
if (!NO_BUMP && !DRY_RUN) {
    const dirty = git(["status", "--porcelain"]).split("\n").filter(l => l && !l.includes("package.json") && !l.includes("package-lock.json"));
    if (dirty.length > 0) {
        fail(`uncommitted changes present (only package*.json may be dirty for a bumping deploy):\n${dirty.join("\n")}`);
    }
}

let pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const oldVersion = pkg.version;

/* ------------------------------------------------------------------ bump */

if (!NO_BUMP && !DRY_RUN) {
    const [maj, min, pat] = oldVersion.split(".").map(Number);
    pkg.version = `${maj}.${min}.${pat + 1}`;
    fs.writeFileSync(path.join(ROOT, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
    // keep package-lock.json in sync (FIX.md #8): update both version fields
    const lockPath = path.join(ROOT, "package-lock.json");
    if (fs.existsSync(lockPath)) {
        const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
        lock.version = pkg.version;
        if (lock.packages && lock.packages[""]) { lock.packages[""].version = pkg.version; }
        fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
    }
    git(["add", "package.json", "package-lock.json"]);
    git(["commit", "-m", `chore: version bump v${pkg.version} for deploy`]);
    console.log(`> bumped version ${oldVersion} -> ${pkg.version} (committed to main)`);
}

/* ----------------------------------------------------------------- build */

if (!DRY_RUN) {
    console.log("> building...");
    execFileSync(process.execPath, [path.join(ROOT, "build.mjs")], { stdio: "inherit", cwd: ROOT });
}

const distDir = path.join(ROOT, "dist");
if (!fs.existsSync(path.join(distDir, "index.html"))) {
    fail("dist/index.html missing after build");
}

/* --------------------------------------------------------------- publish */

const branch = "gh-pages";
let branchExists = false;
try { git(["rev-parse", "--verify", branch]); branchExists = true; } catch { /* no branch yet */ }

console.log(`> publishing dist/ to ${branchExists ? "existing" : "NEW orphan"} '${branch}' branch${DRY_RUN ? " (dry run: skipping)" : ""}`);

if (!DRY_RUN) {
    // worktree: clean slate each deploy
    fs.rmSync(WORKTREE_DIR, { recursive: true, force: true });
    try {
        if (branchExists) {
            git(["worktree", "add", WORKTREE_DIR, branch]);
            // wipe contents (keep .git pointer file)
            for (const entry of fs.readdirSync(WORKTREE_DIR, { withFileTypes: true })) {
                if (entry.name === ".git") { continue; }
                fs.rmSync(path.join(WORKTREE_DIR, entry.name), { recursive: true, force: true });
            }
        } else {
            // orphan branch with no history
            fs.mkdirSync(WORKTREE_DIR, { recursive: true });
            const commitTree = git(["commit-tree", "4b825dc642cb6eb9a060e54bf8d69288fbee4904"]); // empty tree
            git(["branch", branch, commitTree]);
            git(["worktree", "add", WORKTREE_DIR, branch]);
        }

        // copy dist/** into the worktree
        fs.cpSync(distDir, WORKTREE_DIR, { recursive: true });

        // Docs GitHub renders at the branch root. The worktree is wiped above,
        // so anything not copied every deploy disappears - these must be part
        // of the deploy or the repository page goes blank.
        const DOCS = [
            ["docs/gh-pages-README.md", "README.md"],
            ["CHANGELOG.md", "CHANGELOG.md"],
        ];
        for (const [from, to] of DOCS) {
            const src = path.join(ROOT, from);
            if (!fs.existsSync(src)) { continue; }
            fs.copyFileSync(src, path.join(WORKTREE_DIR, to));
        }

        git(["-C", WORKTREE_DIR, "add", "-A"]);
        const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
        const hasStaged = git(["-C", WORKTREE_DIR, "status", "--porcelain"]).length > 0;
        if (hasStaged) {
            git(["-C", WORKTREE_DIR, "commit", "-m", `Deploy v${version}`]);
            git(["-C", WORKTREE_DIR, "push", "--force-with-lease", "origin", `${branch}:${branch}`]);
            console.log(`> pushed ${branch} (Deploy v${version})`);
        } else {
            console.log("> nothing changed since last deploy; skipping push");
        }
    } finally {
        try { git(["worktree", "remove", "--force", WORKTREE_DIR]); } catch { /* already gone */ }
        fs.rmSync(WORKTREE_DIR, { recursive: true, force: true });
    }
} else {
    const files = fs.readdirSync(distDir);
    console.log(`  would commit ${files.length} entries from dist/: ${files.join(", ")}`);
    console.log(`  would also publish: README.md (from docs/gh-pages-README.md), CHANGELOG.md`);
    console.log(`  would push --force-with-lease origin ${branch}`);
}

console.log(`> done. site: https://bogbogbogbog.github.io/controller-bit/`);
console.log(`> enable GitHub Pages: repo Settings -> Pages -> Source: Deploy from a branch -> ${branch} / root`);
