/**
 * Pengaman anti-banned WhatsApp.
 * - Masa pemanasan setelah nomor baru ditautkan: tidak ada pesan proaktif otomatis (laporan error, notifikasi grup)
 *   ke nomor lain selama WA_WARMUP_HOURS (default 24 jam), karena nomor baru yang langsung mengirim ke banyak
 *   kontak yang belum pernah chat adalah pola yang paling sering memicu banned.
 * - Jeda "manusiawi" acak sebelum balasan (WA_REPLY_DELAY_MS, default 700-1900 ms; 0 = mati).
 * - Pesan proaktif dibatasi frekuensinya.
 */
import fs from "node:fs";
import path from "node:path";
import { SESSION_DIR } from "./paths.js";

const MARKER = path.join(SESSION_DIR, ".paired-at");
const hours = () => Math.max(0, Number(process.env.WA_WARMUP_HOURS ?? 24) || 0);
let pairedAtCache = null;
const lastProactive = new Map();

/** Dipanggil saat koneksi terbuka: mencatat waktu pertama kali sesi ini tersambung. */
export function markConnected() {
  try {
    fs.mkdirSync(SESSION_DIR, { recursive: true });
    if (!fs.existsSync(MARKER)) fs.writeFileSync(MARKER, String(Date.now()));
    pairedAtCache = null;
  } catch { /* abaikan */ }
}

export function pairedAt() {
  if (pairedAtCache !== null) return pairedAtCache;
  try { pairedAtCache = Number(fs.readFileSync(MARKER, "utf8")) || 0; } catch { pairedAtCache = 0; }
  return pairedAtCache;
}

/** True bila sesi baru ditautkan dan masih dalam masa pemanasan. */
export function isWarmingUp(now = Date.now()) {
  const at = pairedAt();
  return at > 0 && now - at < hours() * 3600_000;
}

/** Izin kirim pesan proaktif (bukan balasan): tidak saat pemanasan, dan maksimal 1 per `everyMs` untuk `kind`. */
export function canProactive(kind, everyMs = 6 * 3600_000, now = Date.now()) {
  if (process.env.WA_PROACTIVE === "0") return false;
  if (isWarmingUp(now)) return false;
  return now - (lastProactive.get(kind) || 0) >= everyMs;
}
export function markProactive(kind, now = Date.now()) { lastProactive.set(kind, now); }

/** Berapa ms lagi sebelum pesan proaktif boleh dikirim (untuk menjadwalkan ulang tanpa memutar timer cepat). */
export function proactiveWaitMs(kind, everyMs = 6 * 3600_000, now = Date.now()) {
  const warm = isWarmingUp(now) ? Math.max(0, pairedAt() + hours() * 3600_000 - now) : 0;
  const rate = Math.max(0, (lastProactive.get(kind) || 0) + everyMs - now);
  return Math.max(warm, rate, 60_000);
}

export function humanDelayMs() {
  const raw = process.env.WA_REPLY_DELAY_MS;
  if (raw === "0") return 0;
  const max = Number(raw) > 0 ? Number(raw) : 1900;
  const min = Math.min(700, max);
  return Math.round(min + Math.random() * (max - min));
}

export const humanDelay = () => new Promise((r) => setTimeout(r, humanDelayMs()));
