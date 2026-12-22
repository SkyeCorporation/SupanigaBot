/**
 * Pemulihan sesi enkripsi WhatsApp (Signal) tanpa logout.
 * Hanya file sesi Signal yang dihapus (session-*, sender-key-*). creds.json, pre-key,
 * dan app-state tetap ada, jadi nomor tetap tertaut dan tidak perlu scan QR lagi.
 */
import fs from "node:fs";
import path from "node:path";

/**
 * Pesan libsignal yang berarti pesan masuk GAGAL didekripsi.
 * "Decrypted message with closed session" sengaja tidak termasuk: itu hanya peringatan,
 * pesannya sendiri berhasil didekripsi.
 */
export const SIGNAL_ERROR = /Bad MAC|No matching sessions found|No session found to decrypt/i;

export function isSignalError(args = []) {
  const text = args
    .map((item) => (typeof item === "string" ? item : item?.message || ""))
    .join(" ");
  return SIGNAL_ERROR.test(text);
}

const HEALABLE = /^(session-|sender-key-).+\.json$/i;

export function isHealableFile(name) {
  return HEALABLE.test(String(name || ""));
}

/** Hapus file sesi Signal di `dir`. Mengembalikan jumlah file yang dihapus. */
export function healSessionFiles(dir) {
  let removed = 0;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return 0;
  }
  for (const name of names) {
    if (!isHealableFile(name)) continue;
    try {
      fs.rmSync(path.join(dir, name), { force: true });
      removed += 1;
    } catch {
      /* lewati file yang terkunci */
    }
  }
  return removed;
}

/**
 * Pantau error dekripsi: jika `threshold` kali dalam `windowMs`, panggil onHeal.
 * Setelah itu tidak memicu lagi selama `cooldownMs` (mencegah lingkaran pemulihan).
 */
export function createHealMonitor({ threshold = 6, windowMs = 180000, cooldownMs = 600000, now = Date.now, onHeal } = {}) {
  let hits = [];
  let lastHeal = 0;
  return {
    hit() {
      const t = now();
      hits = hits.filter((x) => t - x < windowMs);
      hits.push(t);
      if (hits.length < threshold) return false;
      if (lastHeal && t - lastHeal < cooldownMs) return false;
      lastHeal = t;
      hits = [];
      try {
        onHeal?.();
      } catch {
        /* jangan ganggu logger */
      }
      return true;
    },
  };
}

/* ---------- cadangan sesi ---------- */

/** Sesi dianggap sehat bila creds.json terbaca dan nomornya sudah tertaut (ada `me`). */
export function isSessionLinked(dir) {
  try {
    const creds = JSON.parse(fs.readFileSync(path.join(dir, "creds.json"), "utf8"));
    return !!creds?.me?.id;
  } catch {
    return false;
  }
}

/** Salin `dir` ke `backupDir` (atomik: tulis ke folder sementara lalu ganti). false bila sesi tidak sehat. */
export function backupSession(dir, backupDir) {
  if (!isSessionLinked(dir)) return false;
  const tmp = `${backupDir}.tmp`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.cpSync(dir, tmp, { recursive: true });
  fs.rmSync(backupDir, { recursive: true, force: true });
  fs.renameSync(tmp, backupDir);
  fs.writeFileSync(path.join(backupDir, ".backup-at"), String(Date.now()));
  return true;
}

export function backupInfo(backupDir) {
  if (!isSessionLinked(backupDir)) return null;
  let at = 0;
  try { at = Number(fs.readFileSync(path.join(backupDir, ".backup-at"), "utf8")) || 0; } catch { /* tanpa cap waktu */ }
  return { at };
}

/** Ganti isi `dir` dengan cadangan. false bila cadangan tidak ada atau rusak. */
export function restoreSession(dir, backupDir) {
  if (!backupInfo(backupDir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(backupDir, dir, { recursive: true });
  fs.rmSync(path.join(dir, ".backup-at"), { force: true });
  return true;
}
