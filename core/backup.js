/** Backup lokal: salin cmds, database, dan expressionAI ke folder Backup/. */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./paths.js";

export const BACKUP_DIR = path.join(ROOT, "Backup");
const SKIP_DIRS = new Set(["node_modules", ".git", "cache", "arkn", "genshin", "bluearchive", "girlsfrontline", "granbluefantasy", "csgo"]);
const SKIP_FILE = /(-wal|-shm|\.tmp|\.lock)$/i;

function copyTree(src, dst, stats, { skipDirs = SKIP_DIRS } = {}) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.isSymbolicLink()) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) { if (!skipDirs.has(e.name)) copyTree(s, d, stats, { skipDirs }); }
    else if (e.isFile() && !SKIP_FILE.test(e.name)) {
      if (/\.db$/i.test(e.name) && !stats.snapshot) { stats.skipped.push(e.name); continue; }
      fs.copyFileSync(s, d); stats.files += 1; stats.bytes += fs.statSync(d).size;
    }
  }
}

/** snapshot(destFile) -> Promise: salinan konsisten database SQLite yang sedang terbuka. */
export async function runBackup({ root = ROOT, dest = BACKUP_DIR, snapshot } = {}) {
  const stats = { files: 0, bytes: 0, skipped: [], snapshot };
  fs.mkdirSync(dest, { recursive: true });
  const parts = {};
  for (const name of ["cmds", "database", "expressionAI"]) {
    const src = path.join(root, name);
    const out = path.join(dest, name);
    fs.rmSync(out, { recursive: true, force: true });
    if (!fs.existsSync(src)) { parts[name] = 0; continue; }
    const before = stats.files;
    copyTree(src, out, stats);
    parts[name] = stats.files - before;
  }
  if (snapshot) {
    const main = path.join(dest, "database", "supaniga.db");
    fs.mkdirSync(path.dirname(main), { recursive: true });
    await snapshot(main);
    stats.files += 1; stats.bytes += fs.statSync(main).size;
    parts.database += 1;
  }
  const at = new Date().toISOString();
  fs.writeFileSync(path.join(dest, "backup.json"), JSON.stringify({ at, parts, files: stats.files, bytes: stats.bytes }, null, 2));
  return { at, parts, files: stats.files, bytes: stats.bytes, dir: dest };
}

export const mb = (n) => `${(n / 1048576).toFixed(n > 10485760 ? 0 : 1)} MB`;
