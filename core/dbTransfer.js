/**
 * Import/Export database dari dashboard.
 * Export: snapshot konsisten (SQLite backup API). Import: berkas divalidasi lalu disiapkan (staged);
 * diterapkan saat bot dimulai ulang, sebelum database dibuka, dan database lama dicadangkan dulu.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT, DATABASE_DIR } from "./paths.js";
import { openSqlite } from "./sqlite.js";

export const MAIN_DB = path.join(DATABASE_DIR, "supaniga.db");
export const PENDING = path.join(DATABASE_DIR, "supaniga.db.import");
export const MAX_IMPORT_BYTES = 200 * 1024 * 1024;
const REQUIRED_TABLES = ["users"];

export async function exportSnapshot(getDb, out = path.join(DATABASE_DIR, `export-${Date.now()}.tmp`)) {
  const db = getDb();
  if (typeof db.backup === "function") await db.backup(out);
  else { db.pragma?.("wal_checkpoint(TRUNCATE)"); fs.copyFileSync(MAIN_DB, out); }
  return out;
}

/** Periksa berkas .db: header SQLite, integrity_check, dan tabel wajib. */
export function validateDb(file) {
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0); fs.closeSync(fd);
  if (head.toString("latin1") !== "SQLite format 3\0") return { ok: false, error: "Bukan berkas database SQLite." };
  let db;
  try {
    db = openSqlite(file);
    const ic = db.prepare("PRAGMA integrity_check").all();
    const first = Object.values(ic[0] || {})[0];
    if (first !== "ok") return { ok: false, error: "Database rusak (integrity_check gagal)." };
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
    const missing = REQUIRED_TABLES.filter((t) => !tables.has(t));
    if (missing.length) return { ok: false, error: `Bukan database bot ini (tabel ${missing.join(", ")} tidak ada).` };
    const users = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
    return { ok: true, users, tables: tables.size };
  } catch (e) {
    return { ok: false, error: `Tidak bisa dibaca: ${String(e.message).slice(0, 100)}` };
  } finally {
    try { db?.close(); } catch { /* abaikan */ }
  }
}

export function stageImport(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) return { ok: false, status: 400, error: "Berkas kosong." };
  if (buffer.length > MAX_IMPORT_BYTES) return { ok: false, status: 413, error: "Berkas terlalu besar (maksimal 200 MB)." };
  fs.mkdirSync(DATABASE_DIR, { recursive: true });
  const tmp = path.join(DATABASE_DIR, `.import-${Date.now()}.db`);
  fs.writeFileSync(tmp, buffer);
  const v = validateDb(tmp);
  if (!v.ok) { fs.rmSync(tmp, { force: true }); return { ok: false, status: 400, error: v.error }; }
  fs.rmSync(PENDING, { force: true });
  fs.renameSync(tmp, PENDING);
  return { ok: true, users: v.users, bytes: buffer.length };
}

export function pendingInfo() {
  try { const st = fs.statSync(PENDING); return { pending: true, bytes: st.size, at: st.mtime.toISOString() }; } catch { return { pending: false }; }
}

export function cancelImport() { fs.rmSync(PENDING, { force: true }); }

/** Dipanggil di app.js sebelum initDatabase(). Mengembalikan teks log atau null. */
export function applyPendingImport({ main = MAIN_DB, pending = PENDING, backupDir = path.join(ROOT, "Backup", "pre-import") } = {}) {
  if (!fs.existsSync(pending)) return null;
  const v = validateDb(pending);
  if (!v.ok) { fs.rmSync(pending, { force: true }); return `Import dibatalkan: ${v.error}`; }
  fs.mkdirSync(backupDir, { recursive: true });
  let kept = "";
  if (fs.existsSync(main)) {
    kept = path.join(backupDir, `supaniga-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);
    fs.copyFileSync(main, kept);
  }
  for (const ext of ["-wal", "-shm"]) fs.rmSync(main + ext, { force: true });
  fs.renameSync(pending, main);
  return `Import database diterapkan (${v.users} user).${kept ? ` Database lama disimpan di ${path.relative(ROOT, kept)}` : ""}`;
}
