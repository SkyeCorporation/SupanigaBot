/**
 * ╔══════════════════════════════════════════════╗
 *   Supaniga MX's — Penguin 1.0.0 Pro
 *   Bot WhatsApp NodeJS (Baileys) + Database SQL
 *   Fullstack Developer: Demian (Luxion)
 * ╚══════════════════════════════════════════════╝
 *
 * Aplikasi utama. Jangan jalankan langsung: pakai  node index.js  (launcher yang
 * mendeteksi error lalu memperbaikinya otomatis).
 */
import { envLoadResult } from "./core/env.js";
import { installConsole, log } from "./core/logger.js";
import { loadConfig, config } from "./core/config.js";
import { initDatabase } from "./core/database.js";
import { loadCommands } from "./core/commands.js";
import { startWeb } from "./core/web.js";
import { startBot } from "./core/bot.js";
import { startFacebook } from "./core/facebook.js";
import { pushError } from "./core/errorLog.js";
import { sqliteEngine, sqliteFallbackReason } from "./core/sqlite.js";
import { PERSONA_ID } from "./core/paths.js";
import { startPersonalities } from "./core/personality.js";
import { runPersonaChild } from "./core/personaChild.js";

installConsole();

const major = Number(process.versions.node.split(".")[0]);
if (major < 20) {
  log.error(`Butuh Node.js 20 atau lebih baru (sekarang ${process.version}).`);
  process.exit(1);
}

log.system("Supaniga MX's — Penguin 1.0.0 Pro");
log.system("Fullstack Developer: Demian (Luxion)");

loadConfig();
if (envLoadResult.loaded.length) log.info(`Environment: ${envLoadResult.applied} variabel dibaca dari ${envLoadResult.loaded.join(", ")}`);
{
  const geminiKeys = ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3", "GEMINI_API_KEY_4", "GEMINI_API_KEY_5"].filter((k) => process.env[k]);
  if (geminiKeys.length) log.info(`Gemini API key terbaca: ${geminiKeys.length} (${geminiKeys.join(", ")})`);
  else log.warn("GEMINI_API_KEY tidak ditemukan. Isi di panel Startup/Variables hosting atau file .env di folder bot, lalu restart.");
}
log.info(`Prefix: "${config.prefix}" • Admin: ${config.admin.length} • Moderator: ${config.moderator.length}`);
if (config.admin.length === 0) log.warn('Belum ada nomor admin di config.json → isi "admin": ["62xxxxxxxxxx"]');

try {
  const { applyPendingImport } = await import("./core/dbTransfer.js");
  const imported = applyPendingImport();
  if (imported) log.warn(imported);
} catch (error) {
  log.warn(`Import database dilewati: ${error.message}`);
}
initDatabase();
log.success(`Database SQL siap (database/supaniga.db) • engine: ${sqliteEngine}`);
if (sqliteFallbackReason) log.warn(`better-sqlite3 tidak bisa dimuat (${sqliteFallbackReason}) → memakai node:sqlite bawaan Node.`);

loadCommands();
if (PERSONA_ID) {
  // Proses Personality Bot: tanpa dashboard, melapor ke proses utama lewat IPC.
  runPersonaChild({ startBot, startFacebook });
} else {
  startWeb();
  startBot().catch((err) => log.error(`Gagal memulai bot: ${err.message}`));
  startFacebook().catch((err) => log.error(`[FB] Gagal memulai: ${err?.message || err}`));
  startPersonalities();
}

process.on("unhandledRejection", (err) => {
  pushError(err, { code: "UNHANDLED_REJECTION", source: "process.unhandledRejection" });
  log.error(`Unhandled: ${err?.message || err}`);
});
process.on("uncaughtException", (err) => {
  pushError(err, { code: "UNCAUGHT_EXCEPTION", source: "process.uncaughtException" });
  log.error(`Uncaught: ${err?.message || err}`);
});
