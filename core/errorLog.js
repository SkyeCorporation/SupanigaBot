/**
 * logError.json — catat error runtime.
 * Ringkasan oleh AI (brain aktif) dikirim ke chat pribadi Luxion + admin config.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { ROOT } from "./paths.js";

export const ERROR_LOG_PATH = path.join(ROOT, "logError.json");
const MAX_ENTRIES = 40;
const LUXION_NUMBER = "6285243751428";
const NOTIFY_DEBOUNCE_MS = 25_000;

const require = createRequire(import.meta.url);
let notifyTimer = null;
let notifying = false;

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

function pickScript(stack) {
  const lines = String(stack || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const hit =
    lines.find((l) => /cmds\/|core\/|index\.js/i.test(l) && !/node_modules/.test(l)) ||
    lines.find((l) => !/node_modules|node:internal/.test(l)) ||
    lines[1] ||
    lines[0] ||
    "";
  return hit.replace(/^at\s+/, "").slice(0, 240);
}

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
  scheduleAdminNotify();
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

export function formatMichelleErrorReport(entries, { isLuxion = false } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return null;
  const latest = list.slice(-5);
  const lines = latest.map((e, i) => {
    const t = e.time || new Date(e.timeMs || Date.now()).toISOString();
    return `${i + 1}. [${t}] ${e.code || "ERROR"} — ${e.message || "-"}\n   script: ${e.script || "-"}`;
  });
  if (isLuxion) {
    return [
      "*menunduk pelan* Luxion-sama, ada error yang perlu diperbaiki…",
      `Tercatat *${list.length}* error:`,
      "",
      ...lines,
      "",
      "Tolong diperbaiki ya~",
    ].join("\n");
  }
  return [
    "*menghela napas* Admin, sistem mendeteksi error.",
    `Tercatat *${list.length}* error:`,
    "",
    ...lines,
    "",
    "Mohon ditinjau dan diperbaiki.",
  ].join("\n");
}

function scheduleAdminNotify() {
  if (notifyTimer) clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    notifyAdminsWithAiSummary().catch(() => {});
  }, NOTIFY_DEBOUNCE_MS);
  notifyTimer.unref?.();
}

async function summarizeWithActiveBrain(entries) {
  const payload = entries.slice(-8).map((e, i) => ({
    n: i + 1,
    time: e.time,
    code: e.code,
    message: e.message,
    script: e.script,
  }));

  const system =
    "Kamu adalah Michelle AI. Ringkas daftar error teknis untuk admin bot dalam bahasa Indonesia. " +
    "Nada: cool, singkat, jelas. Awali dengan satu aksi roleplay *...*. " +
    "Sebutkan jumlah error, error paling kritis, script terkait, dan saran perbaikan singkat. " +
    "Jangan gunakan markdown berlebihan. Maksimal 900 karakter.";

  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [
      {
        role: "user",
        parts: [{ text: `Ringkas error bot berikut untuk dikirim ke admin:\n${JSON.stringify(payload, null, 2)}` }],
      },
    ],
    generationConfig: { temperature: 0.4, maxOutputTokens: 600 },
  };

  try {
    require("../cmds/lib/brain-runtime.cjs");
  } catch {
    /* optional */
  }

  const keys = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3, process.env.GEMINI_API_KEY_4, process.env.GEMINI_API_KEY_5]
    .map((k) => String(k || "").trim())
    .filter(Boolean);
  const key = keys[0] || "__supaniga_provider_bridge__";
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error?.message || `AI HTTP ${response.status}`);
  }
  const text = (result.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || "")
    .join("")
    .trim();
  if (!text) throw new Error("Ringkasan AI kosong");
  return text.slice(0, 1500);
}

function recipientNumbers() {
  let config = { admin: [] };
  try {
    config = require("./config.js").config || config;
  } catch {
    /* ignore */
  }
  const set = new Set();
  set.add(LUXION_NUMBER);
  for (const a of config.admin || []) {
    const n = String(a || "").replace(/\D/g, "");
    if (n.length >= 8) set.add(n.startsWith("0") ? `62${n.slice(1)}` : n);
  }
  return [...set];
}

const FALLBACK_SUMMARY =
  "*menunduk pelan* Luxion-sama, ada error yang perlu diperbaiki. Tolong periksa script yang tertera pada kartu di atas.";

/** Gambar kartu laporan; bila rendering gagal, jatuh ke teks agar laporan tetap sampai. */
async function buildReportPayload(entries, summary, aiFailed, aiError) {
  try {
    const { svgToPng } = require("../cmds/lib/render");
    const { buildErrorReportSvg } = require("../cmds/lib/errorCard");
    const svg = buildErrorReportSvg({
      entries,
      summary: summary || FALLBACK_SUMMARY,
      total: entries.length,
      aiFailed,
    });
    return { image: await svgToPng(svg) };
  } catch (error) {
    let body = summary;
    if (!body) {
      body = `${formatMichelleErrorReport(entries, { isLuxion: true })}\n\n_(ringkasan AI gagal: ${aiError})_`;
    }
    const header = `*Michelle · laporan error*\n_${entries.length} entri · gambar gagal dibuat: ${String(error.message || error).slice(0, 80)}_\n\n`;
    return { text: `${header}${body}\n\nMohon diperbaiki, Luxion/admin.` };
  }
}

export async function notifyAdminsWithAiSummary() {
  if (notifying) return;
  const entries = safeRead();
  if (!entries.length) return;
  // Anti-banned: tidak mengirim laporan ke WA saat masa pemanasan nomor baru, dan maksimal 1 kali per 6 jam.
  // Error tetap tercatat di logError.json dan dashboard. Cek dilakukan sebelum memanggil AI agar tidak boros kuota.
  const safety = await import("./waSafety.js");
  if (!safety.canProactive("error-report")) {
    if (notifyTimer) clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => { notifyTimer = null; notifyAdminsWithAiSummary().catch(() => {}); }, safety.proactiveWaitMs("error-report"));
    notifyTimer.unref?.();
    return;
  }
  notifying = true;

  try {
    let summary = null;
    let aiFailed = false;
    let aiError = "";
    try {
      summary = await summarizeWithActiveBrain(entries);
    } catch (error) {
      aiFailed = true;
      aiError = String(error.message || error).slice(0, 120);
    }

    let sock;
    try {
      sock = require("./bot.js").getSocket?.();
    } catch {
      sock = null;
    }
    if (!sock) {
      scheduleAdminNotify();
      return;
    }

    // Laporan dikirim sebagai gambar. Teks hanya dipakai bila gambar gagal dibuat.
    const payload = await buildReportPayload(entries, summary, aiFailed, aiError);

    const { numberToJid } = await import("./number.js");
    const { markProactive } = await import("./waSafety.js");
    const targets = process.env.WA_ERROR_REPORT_ALL === "1" ? recipientNumbers() : [LUXION_NUMBER];
    for (const num of targets) {
      const jid = numberToJid(num);
      if (!jid) continue;
      try {
        await sock.sendMessage(jid, payload);
      } catch {
        /* continue */
      }
    }

    markProactive("error-report");
    // Michelle Brain Repair: dua otak menyusun Task.json, lalu Michelle meminta persetujuan Task Perbaikan.
    try {
      const repair = await import("./michelleRepair.js");
      await repair.afterErrorReport({ entries, sock, recipients: targets.map((t) => String(t).replace(/\D/g, "")) });
    } catch (error) {
      try { (await import("./logger.js")).log.warn(`Michelle Repair gagal disiapkan: ${String(error.message || error).slice(0, 120)}`); } catch { /* abaikan */ }
    }
    clearErrors();
    try {
      const { log } = await import("./logger.js");
      log.system(`Laporan error AI dikirim ke ${targets.length} nomor pribadi · logError.json dikosongkan`);
    } catch {
      /* ignore */
    }
  } finally {
    notifying = false;
  }
}
