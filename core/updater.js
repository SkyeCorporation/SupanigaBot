/**
 * Pembaruan dari GitHub untuk dashboard: cek commit baru, pilih branch, dan pull.
 * Mode pull = timpa total: semua file yang dilacak git diganti persis seperti remote
 * (git reset --hard), KECUALI folder database/ yang dipulihkan dari salinan sebelum pull.
 * File yang tidak dilacak git (session/, *.db, .env, node_modules) tidak disentuh.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, DATABASE_DIR } from "./paths.js";

const DEFAULT_REMOTE = process.env.REPO_URL || "https://github.com/SkyeCorporation/SupanigaBot.git";
const BRANCH_RE = /^(?!-)[A-Za-z0-9._\/-]{1,100}$/;
let busy = false;

export function validBranch(name) {
  const b = String(name || "").trim();
  return BRANCH_RE.test(b) && !b.includes("..") && !b.endsWith("/") && !b.endsWith(".lock") ? b : null;
}

function git(args, { timeout = 90_000 } = {}) {
  const auth = process.env.GIT_TOKEN
    ? ["-c", `http.extraHeader=Authorization: Basic ${Buffer.from(`x-access-token:${process.env.GIT_TOKEN}`).toString("base64")}`]
    : [];
  return new Promise((resolve) => {
    execFile("git", [...auth, ...args], {
      cwd: ROOT, timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
    }, (error, stdout, stderr) => {
      resolve({ ok: !error, out: String(stdout || "").trim(), err: String(stderr || error?.message || "").trim() });
    });
  });
}

function npmRun(args, timeout = 10 * 60 * 1000) {
  return new Promise((resolve) => {
    execFile(process.platform === "win32" ? "npm.cmd" : "npm", args, {
      cwd: ROOT, timeout, maxBuffer: 8 * 1024 * 1024, shell: process.platform === "win32",
      env: { ...process.env, npm_config_ignore_scripts: "false", npm_config_audit: "false", npm_config_fund: "false" },
    }, (error, stdout, stderr) => resolve({ ok: !error, out: `${stdout || ""}${stderr || ""}`.trim() }));
  });
}

async function ensureRepo() {
  if (fs.existsSync(path.join(ROOT, ".git"))) return;
  await git(["init", "-q"]);
  await git(["remote", "add", "origin", DEFAULT_REMOTE]);
}

async function remoteUrl() {
  const r = await git(["remote", "get-url", "origin"]);
  return r.ok ? r.out.replace(/\/\/[^@/]+@/, "//") : DEFAULT_REMOTE;
}

async function listBranches() {
  const r = await git(["ls-remote", "--heads", "origin"], { timeout: 30_000 });
  if (!r.ok) return { branches: [], error: r.err };
  const branches = r.out.split("\n").map((l) => l.split("refs/heads/")[1]).filter(Boolean).sort();
  return { branches };
}

const fmtCommit = (line) => {
  const [hash, date, author, ...subject] = line.split("\x1f");
  return { hash, short: hash?.slice(0, 7), date, author, subject: subject.join(" ") };
};
const LOG_FMT = "--pretty=format:%H%x1f%cI%x1f%an%x1f%s";

export async function updateStatus(branchInput) {
  if (!(await git(["--version"])).ok) return { ok: false, error: "git tidak terpasang di host ini." };
  await ensureRepo();
  const current = (await git(["rev-parse", "--abbrev-ref", "HEAD"])).out;
  const head = await git(["log", "-1", LOG_FMT]);
  const branch = validBranch(branchInput) || (current && current !== "HEAD" ? current : "FBA");
  const result = {
    ok: true, remote: await remoteUrl(), currentBranch: current || null, branch,
    local: head.ok && head.out ? fmtCommit(head.out) : null,
    remoteHead: null, behind: 0, ahead: 0, upToDate: false, commits: [], branches: [], dirty: 0,
  };
  const br = await listBranches();
  result.branches = br.branches;
  if (br.error && !br.branches.length) result.warning = `Gagal membaca daftar branch: ${br.error.split("\n")[0]}`;

  const fetched = await git(["fetch", "--no-tags", "--prune", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
  if (!fetched.ok) return { ...result, ok: false, error: `Branch "${branch}" tidak bisa diambil: ${fetched.err.split("\n").pop()}` };

  const rh = await git(["log", "-1", LOG_FMT, `origin/${branch}`]);
  if (rh.ok && rh.out) result.remoteHead = fmtCommit(rh.out);
  if (result.local) {
    const counts = await git(["rev-list", "--left-right", "--count", `HEAD...origin/${branch}`]);
    if (counts.ok) { const [a, b] = counts.out.split(/\s+/).map(Number); result.ahead = a || 0; result.behind = b || 0; }
    const sameBranch = current === branch;
    result.upToDate = result.local.hash === result.remoteHead?.hash;
    const log = await git(["log", "-30", LOG_FMT, `HEAD..origin/${branch}`]);
    if (log.ok && log.out) result.commits = log.out.split("\n").map(fmtCommit);
    result.sameBranch = sameBranch;
  } else {
    result.commits = [];
    result.behind = 1;
  }
  const dirty = await git(["status", "--porcelain", "--untracked-files=no"]);
  result.dirty = dirty.ok && dirty.out ? dirty.out.split("\n").length : 0;
  return result;
}

function snapshotDatabase() {
  if (!fs.existsSync(DATABASE_DIR)) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "supaniga-db-"));
  fs.cpSync(DATABASE_DIR, dir, { recursive: true });
  return dir;
}

function restoreDatabase(snapshot) {
  if (!snapshot) return;
  fs.mkdirSync(DATABASE_DIR, { recursive: true });
  fs.cpSync(snapshot, DATABASE_DIR, { recursive: true, force: true });
  fs.rmSync(snapshot, { recursive: true, force: true });
}

/** Timpa semua file terlacak dengan versi remote, kecuali database/. */
export async function pullUpdate(branchInput) {
  if (busy) return { ok: false, error: "Pembaruan lain sedang berjalan." };
  const branch = validBranch(branchInput);
  if (!branch) return { ok: false, error: "Nama branch tidak valid." };
  busy = true;
  const steps = [];
  let snapshot = null;
  try {
    if (!(await git(["--version"])).ok) return { ok: false, error: "git tidak terpasang di host ini." };
    await ensureRepo();
    const before = (await git(["rev-parse", "HEAD"])).out || null;
    const beforeFiles = before ? (await git(["ls-files", "package.json", "package-lock.json"])).out : "";
    const pkgBefore = fs.existsSync(path.join(ROOT, "package.json")) ? fs.readFileSync(path.join(ROOT, "package.json"), "utf8") : "";
    const lockBefore = fs.existsSync(path.join(ROOT, "package-lock.json")) ? fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8") : "";

    const fetched = await git(["fetch", "--no-tags", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
    if (!fetched.ok) return { ok: false, error: `Fetch gagal: ${fetched.err.split("\n").pop()}` };
    steps.push(`fetch origin/${branch}`);

    // cadangan config.json lokal (ikut tertimpa karena dilacak git)
    const cfg = path.join(ROOT, "config.json");
    if (fs.existsSync(cfg)) { try { fs.copyFileSync(cfg, path.join(ROOT, "config.json.bak")); steps.push("cadangan config.json → config.json.bak"); } catch {} }

    snapshot = snapshotDatabase();
    const reset = await git(["checkout", "-f", "-B", branch, `origin/${branch}`]);
    if (!reset.ok) return { ok: false, error: `Checkout gagal: ${reset.err.split("\n").pop()}`, steps };
    await git(["reset", "--hard", `origin/${branch}`]);
    await git(["branch", "--set-upstream-to", `origin/${branch}`, branch]);
    steps.push(`timpa semua file → origin/${branch}`);
    restoreDatabase(snapshot); snapshot = null;
    steps.push("database/ dipertahankan");

    const after = (await git(["rev-parse", "HEAD"])).out;
    const pkgAfter = fs.existsSync(path.join(ROOT, "package.json")) ? fs.readFileSync(path.join(ROOT, "package.json"), "utf8") : "";
    const lockAfter = fs.existsSync(path.join(ROOT, "package-lock.json")) ? fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8") : "";
    let installed = null;
    if (pkgBefore !== pkgAfter || lockBefore !== lockAfter || !fs.existsSync(path.join(ROOT, "node_modules"))) {
      const flags = ["--no-audit", "--no-fund", "--ignore-scripts=false"];
      let r = await npmRun([fs.existsSync(path.join(ROOT, "package-lock.json")) ? "ci" : "install", ...flags]);
      if (!r.ok) r = await npmRun(["install", ...flags]);
      installed = r.ok;
      steps.push(r.ok ? "npm install selesai" : `npm install gagal: ${r.out.split("\n").slice(-2).join(" ")}`);
    }
    const head = await git(["log", "-1", LOG_FMT]);
    return { ok: true, branch, changed: before !== after, before: before?.slice(0, 7) || null, after: after.slice(0, 7), installed, head: head.out ? fmtCommit(head.out) : null, steps };
  } catch (error) {
    return { ok: false, error: error.message || String(error), steps };
  } finally {
    if (snapshot) { try { restoreDatabase(snapshot); } catch {} }
    busy = false;
  }
}

/** Kode keluar yang dipahami launcher index.js sebagai "mulai ulang". */
export const RESTART_EXIT_CODE = 75;
