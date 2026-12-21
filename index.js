/**
 * Supaniga MX's — Penguin 1.0.0 Pro  •  Launcher / Self-Healing Supervisor
 *
 * Jalankan di host Node.js mana pun:  node index.js   (atau  npm start)
 *
 * Launcher ini hanya memakai modul bawaan Node, lalu:
 *  1. memeriksa versi Node dan memasang dependensi bila node_modules kosong/rusak,
 *  2. menjalankan aplikasi (app.js) sebagai proses anak dan menyimak error-nya,
 *  3. mendeteksi penyebab crash yang umum lalu memperbaikinya otomatis:
 *       - modul/paket hilang           → npm install
 *       - binding native tidak ada      → prebuild / npm rebuild, dan bila tetap gagal
 *                                         bot memakai node:sqlite bawaan (lihat core/sqlite.js)
 *       - izin file ffmpeg/biner        → chmod +x
 *       - sharp / resvg tidak cocok     → npm rebuild paket itu
 *  4. memulai ulang proses dengan backoff (crash-loop dibatasi), dan meneruskan
 *     sinyal SIGINT/SIGTERM agar berhenti dengan rapi.
 *
 * Pembaruan otomatis dari GitHub: setiap launcher dijalankan (Start/Restart di panel) kode terbaru
 * ditarik lebih dulu (git fetch + reset ke origin/<branch>), jadi bot yang tidak bisa jalan pun
 * ikut terbarui tanpa shell. Perubahan lokal pada file yang dilacak git dicadangkan ke
 * tmp/local-changes-*.patch. File yang tidak dilacak (database/*.db, session/, .env) tidak disentuh.
 *   AUTO_PULL=0        matikan pembaruan otomatis
 *   UPDATE_BRANCH      branch yang ditarik (default FBABACK)
 *   REPO_URL           URL repo (default https://github.com/SkyeCorporation/SupanigaBot.git)
 *   GIT_TOKEN          token GitHub bila repo private (hanya dipakai lewat header, tidak disimpan)
 *
 * Variabel opsional: SUPANIGA_NO_HEAL=1 (matikan perbaikan otomatis),
 * SUPANIGA_MAX_RESTARTS (default 8 crash beruntun), SQLITE_ENGINE=node (paksa node:sqlite).
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
try { (await import("./core/env.js")); } catch { /* core belum ada (instalasi awal) */ }
const require = createRequire(import.meta.url);
const APP = path.join(ROOT, "app.js");
const HEAL_DISABLED = process.env.SUPANIGA_NO_HEAL === "1";
const MAX_CRASHES = Number(process.env.SUPANIGA_MAX_RESTARTS) || 8;
const IS_WIN = process.platform === "win32";
const NPM = IS_WIN ? "npm.cmd" : "npm";

const say = (msg) => console.log(`[LAUNCHER] ${msg}`);
const warn = (msg) => console.warn(`[LAUNCHER] ⚠ ${msg}`);

const major = Number(process.versions.node.split(".")[0]);
if (major < 20) {
  console.error(`[LAUNCHER] Butuh Node.js 20 atau lebih baru (sekarang ${process.version}).`);
  process.exit(1);
}

/* ---------- util perbaikan ---------- */
function sh(cmd, args, { cwd = ROOT, timeout = 10 * 60 * 1000, env = {} } = {}) {
  say(`$ ${cmd} ${args.join(" ")}`);
  const res = spawnSync(cmd, args, {
    cwd,
    timeout,
    stdio: "inherit",
    shell: IS_WIN,
    env: {
      ...process.env,
      npm_config_audit: "false",
      npm_config_fund: "false",
      npm_config_update_notifier: "false",
      ...env,
    },
  });
  return res.status === 0;
}

function hasNpm() {
  return spawnSync(NPM, ["--version"], { shell: IS_WIN, stdio: "ignore" }).status === 0;
}

function installDeps(reason) {
  if (HEAL_DISABLED) return false;
  if (!hasNpm()) { warn("npm tidak ditemukan di host ini, tidak bisa memasang dependensi."); return false; }
  say(`Memasang dependensi (${reason})…`);
  const lock = fs.existsSync(path.join(ROOT, "package-lock.json"));
  // --ignore-scripts=false agar install-script paket native boleh jalan walau host membatasinya.
  const flags = ["--omit=dev", "--no-audit", "--no-fund", "--ignore-scripts=false"];
  if (sh(NPM, [lock ? "ci" : "install", ...flags])) return true;
  return sh(NPM, ["install", ...flags]);
}

function depInstalled(name) {
  return fs.existsSync(path.join(ROOT, "node_modules", name, "package.json"));
}

function chmodBinaries() {
  if (IS_WIN) return;
  const targets = [
    "node_modules/@ffmpeg-installer/linux-x64/ffmpeg",
    "node_modules/@ffmpeg-installer/linux-arm64/ffmpeg",
    "node_modules/@ffmpeg-installer/darwin-x64/ffmpeg",
    "node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg",
  ];
  for (const rel of targets) {
    const file = path.join(ROOT, rel);
    try { if (fs.existsSync(file)) fs.chmodSync(file, 0o755); } catch {}
  }
}

function nativeSqliteWorks() {
  const res = spawnSync(process.execPath, ["-e", "const D=require('better-sqlite3');new D(':memory:').close()"], {
    cwd: ROOT, stdio: "ignore", timeout: 30000,
  });
  return res.status === 0;
}

function nodeSqliteAvailable() {
  const res = spawnSync(process.execPath, ["--no-warnings", "-e", "require('node:sqlite')"], { stdio: "ignore", timeout: 15000 });
  return res.status === 0;
}

let sqliteHealTried = false;
function healSqlite() {
  if (sqliteHealTried || HEAL_DISABLED) return;
  sqliteHealTried = true;
  if (!depInstalled("better-sqlite3")) return;
  say("Binding better-sqlite3 tidak ditemukan — mencoba memperbaiki…");
  const pkgDir = path.join(ROOT, "node_modules", "better-sqlite3");
  // 1) ambil binary prebuilt (tanpa compiler)
  const prebuild = path.join(ROOT, "node_modules", "prebuild-install", "bin.js");
  if (fs.existsSync(prebuild)) {
    sh(process.execPath, [prebuild, "-r", "node"], { cwd: pkgDir, timeout: 3 * 60 * 1000 });
    if (nativeSqliteWorks()) return say("better-sqlite3 pulih (prebuilt).");
  }
  // 2) rebuild lewat npm (butuh python/make/g++ di host)
  sh(NPM, ["rebuild", "better-sqlite3", "--ignore-scripts=false"], { timeout: 8 * 60 * 1000 });
  if (nativeSqliteWorks()) return say("better-sqlite3 pulih (rebuild).");
  if (nodeSqliteAvailable()) {
    warn("better-sqlite3 tetap tidak bisa dimuat. Bot otomatis memakai node:sqlite bawaan Node — data tetap sama.");
  } else {
    warn("better-sqlite3 gagal dan node:sqlite tidak ada. Pakai Node.js 22.5+ atau pasang build tools (python3, make, g++).");
  }
}

function healNative(name) {
  if (HEAL_DISABLED || !depInstalled(name)) return false;
  say(`Memperbaiki paket native ${name}…`);
  return sh(NPM, ["rebuild", name, "--ignore-scripts=false"], { timeout: 8 * 60 * 1000 });
}

/* ---------- diagnosis dari output error ---------- */
const MISSING_MODULE = /(Cannot find (?:package|module) '([^']+)'|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND)/;

function pkgOf(spec) {
  if (!spec || spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:")) return null;
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** Mengembalikan true bila ada perbaikan yang dicoba (restart layak dilakukan). */
function diagnoseAndHeal(output, fixed) {
  if (HEAL_DISABLED) return false;
  let acted = false;
  const once = (key, fn) => { if (fixed.has(key)) return false; fixed.add(key); fn(); return true; };

  if (/Could not locate the bindings file|better_sqlite3\.node|NODE_MODULE_VERSION[\s\S]{0,200}better-sqlite3/i.test(output)) {
    acted = once("sqlite", healSqlite) || acted;
    // core/sqlite.js sudah punya cadangan node:sqlite, jadi restart selalu layak.
    acted = true;
  }
  if (/sharp/i.test(output) && /(Could not load the "sharp" module|sharp-linux|sharp\.node|Something went wrong installing)/i.test(output)) {
    acted = once("sharp", () => healNative("sharp")) || acted;
  }
  if (/@resvg\/resvg-js|resvg-js\.\w+-\w+\.node/i.test(output) && /(Cannot find|Failed to load|invalid ELF|not found)/i.test(output)) {
    acted = once("resvg", () => healNative("@resvg/resvg-js")) || acted;
  }
  if (/EACCES|spawn .*ffmpeg.*(EACCES|ENOENT)/i.test(output)) {
    chmodBinaries();
    acted = true;
  }
  const m = output.match(MISSING_MODULE);
  if (m) {
    const pkg = pkgOf(m[2]);
    const missingLocal = pkg && !depInstalled(pkg);
    if (m[2] === undefined || missingLocal || /node_modules/.test(output)) {
      acted = once("deps", () => installDeps(pkg ? `paket hilang: ${pkg}` : "modul tidak ditemukan")) || acted;
    }
  }
  return acted;
}

/* ---------- pembaruan dari GitHub ---------- */
const AUTO_PULL = process.env.AUTO_PULL !== "0";
const UPDATE_BRANCH = (process.env.UPDATE_BRANCH || "FBABACK").trim();
const REPO_URL = process.env.REPO_URL || "https://github.com/SkyeCorporation/SupanigaBot.git";

function git(args, timeout = 120_000) {
  const auth = process.env.GIT_TOKEN
    ? ["-c", `http.extraHeader=Authorization: Basic ${Buffer.from(`x-access-token:${process.env.GIT_TOKEN}`).toString("base64")}`]
    : [];
  const res = spawnSync("git", [...auth, ...args], {
    cwd: ROOT, timeout, encoding: "utf8", windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
  });
  const mask = (t) => String(t || "").replace(/(Authorization: Basic )\S+/g, "$1***").trim();
  return { ok: res.status === 0, out: mask(res.stdout), err: mask(res.stderr || res.error?.message) };
}

/** Tarik kode terbaru. Mengembalikan true bila ada commit baru. */
function updateFromGit() {
  if (!AUTO_PULL) return false;
  if (!/^[A-Za-z0-9._\/-]{1,100}$/.test(UPDATE_BRANCH) || UPDATE_BRANCH.includes("..")) {
    warn(`UPDATE_BRANCH tidak valid: ${UPDATE_BRANCH}`);
    return false;
  }
  if (!git(["--version"], 15_000).ok) { warn("git tidak ditemukan di host ini, pembaruan dilewati."); return false; }
  try {
    if (!fs.existsSync(path.join(ROOT, ".git"))) {
      say("Folder ini belum repo git, menyiapkan…");
      git(["init", "-q"]);
      git(["remote", "add", "origin", REPO_URL]);
    }
    const before = git(["rev-parse", "HEAD"]);
    say(`Memeriksa pembaruan (${UPDATE_BRANCH})…`);
    const fetched = git(["fetch", "--depth=50", "origin", UPDATE_BRANCH], 180_000);
    if (!fetched.ok) { warn(`Gagal mengambil pembaruan: ${fetched.err.split("\n").pop()}. Memakai kode yang ada.`); return false; }
    const target = git(["rev-parse", "FETCH_HEAD"]);
    if (!target.ok) return false;
    if (before.ok && before.out === target.out) { say("Kode sudah yang terbaru."); return false; }

    // Cadangkan perubahan lokal pada file yang dilacak sebelum ditimpa.
    const diff = git(["diff", "HEAD"]);
    if (diff.ok && diff.out) {
      const dir = path.join(ROOT, "tmp");
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `local-changes-${Date.now()}.patch`);
      fs.writeFileSync(file, diff.out + "\n");
      warn(`Perubahan lokal dicadangkan ke ${path.relative(ROOT, file)}`);
    }
    const changed = before.ok ? git(["diff", "--name-only", before.out, target.out]).out.split("\n") : ["package.json"];
    git(["checkout", "-q", "-B", UPDATE_BRANCH, "FETCH_HEAD"]);
    const reset = git(["reset", "--hard", "FETCH_HEAD"]);
    if (!reset.ok) { warn(`Gagal menerapkan pembaruan: ${reset.err.split("\n").pop()}`); return false; }
    const log = git(["log", "--oneline", "-1"]).out;
    say(`Diperbarui ke: ${log}`);
    if (changed.some((f) => /^package(-lock)?\.json$/.test(f))) installDeps("dependensi berubah");
    return true;
  } catch (error) {
    warn(`Pembaruan dilewati: ${error.message}`);
    return false;
  }
}

/* ---------- preflight ---------- */
function preflight() {
  chmodBinaries();
  if (!fs.existsSync(path.join(ROOT, "node_modules")) || !depInstalled("express") || !depInstalled("baileys") || !depInstalled("pdfkit")) {
    installDeps("node_modules belum lengkap");
    chmodBinaries();
  }
  if (depInstalled("better-sqlite3") && process.env.SQLITE_ENGINE !== "node" && !nativeSqliteWorks()) {
    healSqlite();
  }
}

/* ---------- supervisor ---------- */
let child = null;
let stopping = false;
let crashes = 0;
const fixed = new Set();
let pulledOnCrash = false;

function start() {
  const started = Date.now();
  let tail = "";
  child = spawn(process.execPath, [APP, ...process.argv.slice(2)], {
    cwd: ROOT,
    stdio: ["inherit", "inherit", "pipe"],
    env: process.env,
  });
  child.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
    tail = (tail + chunk.toString()).slice(-12000);
  });
  child.on("error", (error) => warn(`Gagal menjalankan app.js: ${error.message}`));
  child.on("exit", (code, signal) => {
    child = null;
    if (stopping) process.exit(code ?? 0);
    const alive = Date.now() - started;
    if (code === 75) { say("Restart diminta (update dari dashboard)…"); crashes = 0; return setTimeout(start, 800); }
    if (code === 0) { say("Aplikasi berhenti normal."); process.exit(0); }
    if (alive > 60_000) { crashes = 0; fixed.clear(); pulledOnCrash = false; }
    crashes += 1;
    warn(`Aplikasi berhenti (kode ${code ?? signal}) setelah ${Math.round(alive / 1000)} detik. Crash beruntun: ${crashes}/${MAX_CRASHES}.`);
    let acted = diagnoseAndHeal(tail, fixed);
    // Bot gagal jalan berulang: mungkin perbaikannya sudah ada di GitHub.
    if (crashes === 2 && !pulledOnCrash) {
      pulledOnCrash = true;
      if (updateFromGit()) acted = true;
    }
    if (crashes >= MAX_CRASHES) {
      warn("Terlalu banyak crash beruntun, launcher berhenti. Periksa log di atas.");
      process.exit(code || 1);
    }
    const wait = acted ? 1500 : Math.min(30_000, 2000 * 2 ** (crashes - 1));
    say(`Memulai ulang dalam ${Math.round(wait / 1000)} detik…`);
    setTimeout(start, wait);
  });
}

for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => {
    stopping = true;
    if (child) { try { child.kill(sig); } catch {} setTimeout(() => process.exit(0), 8000).unref(); }
    else process.exit(0);
  });
}

updateFromGit();
preflight();
start();
