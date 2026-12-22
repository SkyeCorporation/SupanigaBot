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
