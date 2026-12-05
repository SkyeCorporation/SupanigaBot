/**
 * logError.json — catat error runtime untuk notifikasi admin (Esdeath).
 * Setelah admin/Luxion diberitahu, file dikosongkan.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./paths.js";

export const ERROR_LOG_PATH = path.join(ROOT, "logError.json");
const MAX_ENTRIES = 40;

function safeRead() {
  try {
    if (!fs.existsSync(ERROR_LOG_PATH)) return [];
    const raw = fs.readFileSync(ERROR_LOG_PATH, "utf8").trim();
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function safeWrite(entries) {
  try {
    const tmp = `${ERROR_LOG_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(entries, null, 2));
    fs.renameSync(tmp, ERROR_LOG_PATH);
  } catch {
    try {
      fs.writeFileSync(ERROR_LOG_PATH, JSON.stringify(entries, null, 2));
    } catch {
      /* ignore */
    }
  }
}

/** Ambil frame stack yang menunjuk ke kode project (bukan node_modules). */
function pickScript(stack) {
  const lines = String(stack || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const hit = lines.find((l) => /supaniga|cmds\/|core\/|index\.js/i.test(l) && !/node_modules/.test(l))
    || lines.find((l) => !/node_modules|node:internal/.test(l))
    || lines[1]
    || lines[0]
    || "";
  return hit.replace(/^at\s+/, "").slice(0, 240);
}

/**
 * @param {unknown} error
 * @param {{ source?: string, code?: string|number }} [meta]
 */
export function pushError(error, meta = {}) {
  const err = error instanceof Error ? error : new Error(String(error ?? "Unknown error"));
  const entry = {
    time: new Date().toISOString(),
    timeMs: Date.now(),
    message: String(err.message || err).slice(0, 800),
    code: meta.code ?? err.code ?? err.name ?? "ERROR",
    script: meta.source || pickScript(err.stack),
    stack: String(err.stack || "").split("\n").slice(0, 8).join("\n").slice(0, 1500),
    detail: meta.detail ? String(meta.detail).slice(0, 800) : undefined,
  };

  const list = safeRead();
  list.push(entry);
  while (list.length > MAX_ENTRIES) list.shift();
  safeWrite(list);
  return entry;
}

export function readErrors() {
  return safeRead();
}

export function clearErrors() {
  safeWrite([]);
}

export function hasErrors() {
  return safeRead().length > 0;
}

/** Format teks notifikasi Esdeath untuk admin / Luxion. */
export function formatEsdeathErrorReport(entries, { isLuxion = false } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return null;
  const latest = list.slice(-5);
  const lines = latest.map((e, i) => {
    const t = e.time || new Date(e.timeMs || Date.now()).toISOString();
    return [
      `${i + 1}. [${t}]`,
      `   kode: ${e.code || "ERROR"}`,
      `   pesan: ${e.message || "-"}`,
      `   script: ${e.script || "-"}`,
    ].join("\n");
  });

  if (isLuxion) {
    return [
      "*menunduk sedikit, suara lembut* Luxion-sama… ada error yang perlu kamu perhatikan.",
      `Aku mencatat *${list.length}* error. Berikut ringkasannya:`,
      "",
      ...lines,
      "",
      "Tolong diperbaiki ya, Luxion… aku tunggu kabar baiknya~",
      "_(log error sudah aku bersihkan setelah pesan ini)_",
    ].join("\n");
  }

  return [
    "*menarik napas singkat* Admin, sistem mendeteksi error.",
    `Tercatat *${list.length}* entri. Ringkasan:`,
    "",
    ...lines,
    "",
    "Mohon ditinjau dan diperbaiki.",
    "_(log error dikosongkan setelah notifikasi ini)_",
  ].join("\n");
}
