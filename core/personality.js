/**
 * Personality Bot (supervisor, di proses utama Michelle).
 * Tiap persona = satu proses anak (app.js dengan PERSONA_ID) dengan sesi WhatsApp,
 * cookie Facebook, dan karakter AI sendiri. Database dipakai bersama.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, PERSONALITIES_DIR } from "./paths.js";
import { personalityData, groupsData } from "./database.js";
import { state as mainState, publicStatus } from "./state.js";
import { log } from "./logger.js";

export const MAX_PERSONALITIES = Math.max(1, Number(process.env.PERSONA_MAX) || 8);
const runtimes = new Map(); // id -> { child, status, logs, stopping, restarts, startedAt }
const LOG_LINES = 80;
let shuttingDown = false;

/* ---------- validasi (murni, dites) ---------- */

export function validateName(value) {
  const name = String(value ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 2) return { ok: false, error: "Nama minimal 2 karakter." };
  if (name.length > 24) return { ok: false, error: "Nama maksimal 24 karakter." };
  if (!/^[A-Za-z0-9 _-]+$/.test(name)) return { ok: false, error: "Nama hanya boleh huruf A-Z, angka, spasi, _ dan -." };
  return { ok: true, value: name };
}

export function slugify(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "bot";
}

export function validatePersona(value) {
  const text = String(value ?? "").trim();
  if (text.length < 10) return { ok: false, error: "Personality minimal 10 karakter (jelaskan karakter dan gaya bicara bot)." };
  if (text.length > 4000) return { ok: false, error: "Personality maksimal 4000 karakter." };
  return { ok: true, value: text };
}

/** Terima cookie Facebook (JSON appstate). Kosong = tidak dipakai. */
export function parseCookie(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return { ok: true, value: null };
  let data;
  try { data = JSON.parse(raw); } catch { return { ok: false, error: "Cookie harus berupa JSON (appstate FCA)." }; }
  const list = Array.isArray(data) ? data : Array.isArray(data?.appState) ? data.appState : Array.isArray(data?.cookies) ? data.cookies : null;
  if (!list?.length) return { ok: false, error: "Cookie kosong atau bukan array appstate." };
  const names = new Set(list.map((c) => c?.key || c?.name));
  if (!names.has("c_user") || !names.has("xs")) return { ok: false, error: "Cookie tidak lengkap: butuh c_user dan xs." };
  return { ok: true, value: list };
}

export function uniqueId(name, existing) {
  const taken = new Set(existing);
  const base = slugify(name);
  let id = base === "michelle" ? "michelle-2" : base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

/* ---------- proses anak ---------- */

function personaDir(id) { return path.join(PERSONALITIES_DIR, id); }

function pushLog(rt, chunk, prefix) {
  for (const line of String(chunk).split(/\r?\n/)) {
    if (!line.trim()) continue;
    rt.logs.push(line.slice(0, 400));
    if (rt.logs.length > LOG_LINES) rt.logs.shift();
    console.log(`${prefix} ${line}`);
  }
}

export function startPersonality(row) {
  if (!row || row.builtin || runtimes.get(row.id)?.child) return;
  fs.mkdirSync(personaDir(row.id), { recursive: true });
  const rt = runtimes.get(row.id) || { logs: [], restarts: 0 };
  rt.stopping = false;
  rt.status = { status: row.wa ? "connecting" : "starting", qr: null, botNumber: null, botName: null, connectedAt: null, facebook: null };
  rt.startedAt = Date.now();
  const child = spawn(process.execPath, [path.join(ROOT, "app.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      PERSONA_ID: row.id,
      PERSONA_NAME: row.name,
      PERSONA_DIR: personaDir(row.id),
      PERSONA_WA: row.wa ? "1" : "0",
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  rt.child = child;
  runtimes.set(row.id, rt);
  const prefix = `[${row.name}]`;
  child.stdout.on("data", (d) => pushLog(rt, d, prefix));
  child.stderr.on("data", (d) => pushLog(rt, d, prefix));
  child.on("message", (msg) => {
    if (msg?.type === "status" && msg.status) rt.status = { ...rt.status, ...msg.status };
    if (msg?.type === "wa-pair-result") { const done = pairPending.get(msg.id); if (done) { pairPending.delete(msg.id); done(msg); } }
    if (msg?.type === "wa-send-result") { const done = waPending.get(msg.id); if (done) { waPending.delete(msg.id); done(!!msg.ok); } }
  });
  child.on("exit", (code, signal) => {
    rt.child = null;
    rt.status = { ...rt.status, status: "disconnected", qr: null };
    if (rt.stopping || shuttingDown) return;
    rt.restarts += 1;
    const wait = Math.min(60_000, 3000 * rt.restarts);
    log.warn(`[Personality] ${row.name} berhenti (${signal || code}); mulai ulang ${Math.round(wait / 1000)} detik lagi`);
    rt.timer = setTimeout(() => {
      const fresh = personalityData.get(row.id);
      if (fresh && !shuttingDown) startPersonality(fresh);
    }, wait);
    rt.timer.unref?.();
  });
  child.on("error", (e) => log.error(`[Personality] ${row.name}: ${e.message}`));
}

export async function stopPersonality(id) {
  const rt = runtimes.get(id);
  if (!rt) return;
  rt.stopping = true;
  clearTimeout(rt.timer);
  const child = rt.child;
  if (child) {
    await new Promise((resolve) => {
      const kill = setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* sudah mati */ } }, 5000);
      child.once("exit", () => { clearTimeout(kill); resolve(); });
      try { child.kill("SIGTERM"); } catch { resolve(); }
    });
  }
  runtimes.delete(id);
}

export function startPersonalities() {
  for (const row of personalityData.list()) startPersonality(row);
  const stopAll = () => {
    shuttingDown = true;
    for (const rt of runtimes.values()) { try { rt.child?.kill("SIGTERM"); } catch { /* ignore */ } }
  };
  process.once("exit", stopAll);
  process.once("SIGTERM", () => { stopAll(); process.exit(0); });
  process.once("SIGINT", () => { stopAll(); process.exit(0); });
}

/* ---------- operasi dari dashboard ---------- */

export function listPersonalities() {
  return personalityData.list().map((row) => {
    if (row.builtin) {
      const s = publicStatus();
      return { id: row.id, name: row.name, builtin: true, wa: true, fb: true, persona: "", status: s.status, qr: s.qr, botNumber: s.botNumber, botName: s.botName, connectedAt: s.connectedAt, facebook: mainState.facebook || null, running: true };
    }
    const rt = runtimes.get(row.id);
    const s = rt?.status || {};
    return {
      id: row.id, name: row.name, builtin: false, wa: !!row.wa, fb: !!row.fb, persona: row.persona,
      status: s.status || "disconnected", qr: s.qr || null, botNumber: s.botNumber || null, botName: s.botName || null,
      connectedAt: s.connectedAt || null, facebook: s.facebook || null, pairing: s.pairing || null, running: !!rt?.child, restarts: rt?.restarts || 0,
    };
  });
}

export function personalityLogs(id) {
  return runtimes.get(id)?.logs.slice(-40) || [];
}

export async function createPersonality({ name, persona, cookie, wa }) {
  const n = validateName(name);
  if (!n.ok) return n;
  const p = validatePersona(persona);
  if (!p.ok) return p;
  const c = parseCookie(cookie);
  if (!c.ok) return c;
  const useWa = !!wa;
  if (!useWa && !c.value) return { ok: false, error: "Pilih WhatsApp (scan QR) atau isi cookie Facebook; minimal salah satu." };
  const all = personalityData.list();
  if (all.length - 1 >= MAX_PERSONALITIES) return { ok: false, error: `Maksimal ${MAX_PERSONALITIES} Personality Bot.` };
  if (all.some((r) => r.name.toLowerCase() === n.value.toLowerCase())) return { ok: false, error: `Nama "${n.value}" sudah dipakai.` };
  const id = uniqueId(n.value, all.map((r) => r.id));
  const dir = personaDir(id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "persona.txt"), p.value, "utf8");
  if (c.value) fs.writeFileSync(path.join(dir, "cookieFB.json"), JSON.stringify(c.value), { encoding: "utf8", mode: 0o600 });
  const row = personalityData.create({ id, name: n.value, persona: p.value, wa: useWa, fb: !!c.value });
  startPersonality(row);
  return { ok: true, id, name: row.name };
}

export async function deletePersonality(id) {
  const row = personalityData.get(id);
  if (!row) return { ok: false, error: "Personality tidak ditemukan." };
  if (row.builtin) return { ok: false, error: `${row.name} adalah bot utama dan tidak bisa dihapus.` };
  await stopPersonality(id);
  const groups = await groupsData.unregistAllOf(id);
  personalityData.remove(id);
  try { fs.rmSync(personaDir(id), { recursive: true, force: true }); } catch (e) { log.warn(`[Personality] hapus folder ${id}: ${e.message}`); }
  return { ok: true, groups };
}

export async function restartPersonality(id) {
  const row = personalityData.get(id);
  if (!row || row.builtin) return { ok: false, error: "Personality tidak ditemukan." };
  await stopPersonality(id);
  startPersonality(row);
  return { ok: true };
}

export function relinkPersonalityWa(id) {
  const rt = runtimes.get(id);
  if (!rt?.child) return { ok: false, error: "Bot sedang tidak berjalan." };
  rt.child.send({ type: "wa-logout" });
  return { ok: true };
}

// ---- Kirim WhatsApp lewat persona (untuk verifikasi dashboard users) ----
const waPending = new Map();
let waSendSeq = 0;

/** ID persona (non-builtin) yang WhatsApp-nya sedang tersambung. */
export function connectedWaPersonas() {
  const out = [];
  for (const [id, rt] of runtimes) if (rt.child && rt.status?.status === "connected" && personalityData.get(id)?.wa) out.push(id);
  return out;
}

export function sendWaViaPersona(id, jid, text, timeoutMs = 15000) {
  const rt = runtimes.get(id);
  if (!rt?.child) return Promise.resolve(false);
  return new Promise((resolve) => {
    const reqId = `${Date.now()}-${++waSendSeq}`;
    const timer = setTimeout(() => { waPending.delete(reqId); resolve(false); }, timeoutMs);
    waPending.set(reqId, (ok) => { clearTimeout(timer); resolve(ok); });
    try { rt.child.send({ type: "wa-send", id: reqId, jid, text }); } catch { clearTimeout(timer); waPending.delete(reqId); resolve(false); }
  });
}

// ---- Login WhatsApp persona lewat Pairing Code ----
const pairPending = new Map();
let pairSeq = 0;

export function pairPersonality(id, phone, timeoutMs = 30000) {
  const row = personalityData.get(id);
  const rt = runtimes.get(id);
  if (!row || row.builtin || !row.wa) return Promise.resolve({ ok: false, status: 404, error: "Personality WhatsApp tidak ditemukan." });
  if (!rt?.child) return Promise.resolve({ ok: false, status: 503, error: "Bot sedang tidak berjalan. Restart dulu." });
  return new Promise((resolve) => {
    const reqId = `${Date.now()}-${++pairSeq}`;
    const timer = setTimeout(() => { pairPending.delete(reqId); resolve({ ok: false, status: 504, error: "Bot tidak merespons permintaan kode. Coba lagi." }); }, timeoutMs);
    pairPending.set(reqId, (msg) => { clearTimeout(timer); resolve(msg.ok ? { ok: true, pairing: msg.pairing } : { ok: false, status: msg.status || 500, error: msg.error }); });
    try { rt.child.send({ type: "wa-pair", id: reqId, phone }); } catch { clearTimeout(timer); pairPending.delete(reqId); resolve({ ok: false, status: 503, error: "Bot tidak dapat dihubungi." }); }
  });
}

export function cancelPersonalityPairing(id) {
  const rt = runtimes.get(id);
  if (!rt?.child) return { ok: false, error: "Bot sedang tidak berjalan." };
  try { rt.child.send({ type: "wa-pair-cancel" }); } catch { return { ok: false, error: "Bot tidak dapat dihubungi." }; }
  return { ok: true };
}
