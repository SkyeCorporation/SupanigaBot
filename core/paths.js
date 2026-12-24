import path from "node:path";
import { fileURLToPath } from "node:url";

/** Root project (folder tempat app.js berada). */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** Personality Bot: tiap persona berjalan sebagai proses terpisah dengan folder sesinya sendiri. */
export const PERSONALITIES_DIR = path.join(ROOT, "personalities");
export const PERSONA_ID = process.env.PERSONA_ID || "";
export const PERSONA_DIR = PERSONA_ID ? path.join(PERSONALITIES_DIR, PERSONA_ID) : "";
export const SESSION_DIR = PERSONA_ID ? path.join(PERSONA_DIR, "session") : path.join(ROOT, "session");
export const SESSION_BACKUP_DIR = PERSONA_ID ? path.join(PERSONA_DIR, "session-backup") : path.join(ROOT, "session-backup");
export const DATABASE_DIR = path.join(ROOT, "database");
export const CMDS_DIR = path.join(ROOT, "cmds");
export const DASHBOARD_DIR = path.join(ROOT, "public", "dashboard");
