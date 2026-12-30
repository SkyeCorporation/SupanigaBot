/**
 * Amagi AI: alat perbaikan (Repair Tools) Michelle.
 *
 * Alur perintah: Luxion -> Michelle -> Amagi, hasil: Amagi -> Michelle -> Luxion.
 * - Brain utama Gemini; Luxion bisa memindahkan Amagi ke brain lain (daftar sama dengan brain Michelle).
 *   Brain Amagi terpisah dari brain Michelle, jadi mengganti salah satunya tidak mengubah yang lain.
 * - API key Gemini dibagi dengan Michelle dan semua AI. Amagi memilih key yang paling lama istirahat
 *   dan melewati key yang sedang kena batas kuota, agar satu key tidak kelebihan beban.
 * - Aksi perbaikan hanya dari daftar aman (lihat michelleRepair.js). Rahasia tidak pernah dikirim ke AI atau chat.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { ROOT } from "./paths.js";

const require = createRequire(import.meta.url);
export const AMAGI_FILE = path.join(ROOT, "database", "amagi.json");
const QUOTA = /quota|exceeded|RESOURCE_EXHAUSTED|rate.?limit|\b429\b/i;
const keyState = new Map(); // key -> { lastUsed, coolUntil }

function runtime() {
  return require("../cmds/lib/brain-runtime.cjs");
}

function realFetch() {
  return globalThis.__supanigaOriginalFetch || globalThis.fetch;
}

const mask = (s) => String(s ?? "")
  .replace(/AIza[0-9A-Za-z_\-]{20,}/g, "[API_KEY]")
  .replace(/(Bearer)\s+[A-Za-z0-9._\-]{16,}/g, "$1 [TOKEN]")
  .replace(/nvapi-[A-Za-z0-9_\-]{10,}/g, "[API_KEY]");

/* ---------- Brain ---------- */

export function getBrain() {
  try {
    const v = JSON.parse(fs.readFileSync(AMAGI_FILE, "utf8"));
    return runtime().BRAINS[v.brain] ? Number(v.brain) : 1;
  } catch {
    return 1;
  }
}

export function geminiKeys(env = process.env) {
  const keys = [env.GEMINI_API_KEY, env.GEMINI_API_KEY_2, env.GEMINI_API_KEY_3, env.GEMINI_API_KEY_4, env.GEMINI_API_KEY_5]
    .map((k) => String(k || "").trim())
    .filter((k) => k && !k.startsWith("__"));
  return keys.filter((k, i) => keys.indexOf(k) === i);
}

function nvidiaKey(env = process.env) {
  return String(env.NVIDIA_API_KEY || env["NVDIA-API"] || env.NVDIA_API || "").trim();
}

export function brainReady(id, env = process.env) {
  const b = runtime().BRAINS[id];
  if (!b) return { ready: false, reason: "tidak dikenal" };
  if (b.provider === "gemini") return geminiKeys(env).length ? { ready: true } : { ready: false, reason: "API key Gemini belum diisi" };
  return nvidiaKey(env) ? { ready: true } : { ready: false, reason: "NVIDIA_API_KEY belum diisi" };
}

export function setBrain(id, env = process.env) {
  const n = Number(id);
  const b = runtime().BRAINS[n];
  if (!b) throw new Error("Pilihan brain tidak valid.");
  const r = brainReady(n, env);
  if (!r.ready) throw new Error(`Brain ${n} belum bisa dipakai: ${r.reason}.`);
  fs.mkdirSync(path.dirname(AMAGI_FILE), { recursive: true });
  const tmp = `${AMAGI_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ brain: n }, null, 2));
  fs.renameSync(tmp, AMAGI_FILE);
  return n;
}

export function listBrains(env = process.env) {
  const active = getBrain();
  const michelle = runtime().getBrain();
  return Object.entries(runtime().BRAINS).map(([id, b]) => {
    const r = brainReady(Number(id), env);
    return { id: Number(id), name: b.name, provider: b.provider, model: b.model || null, ready: r.ready, reason: r.reason || null, amagiActive: Number(id) === active, michelleActive: Number(id) === michelle };
  });
}

/** Cek brain; live=true mengirim ping kecil ke tiap brain yang siap untuk memastikan benar-benar menyala. */
export async function status({ live = false, fetchImpl, env = process.env } = {}) {
  const rows = listBrains(env);
  if (live) {
    for (const r of rows) {
      if (!r.ready) { r.online = false; continue; }
      const t0 = Date.now();
      try {
        const out = await askBrain(r.id, { system: "Balas satu kata: OK", user: "ping", maxTokens: 20, fetchImpl, env, timeoutMs: 20_000 });
        r.online = !!out;
      } catch (e) {
        r.online = false;
        r.error = mask(e.message).slice(0, 120);
      }
      r.ms = Date.now() - t0;
    }
  }
  const keys = geminiKeys(env);
  const now = Date.now();
  return { active: getBrain(), keys: keys.length, keysResting: keys.filter((k) => (keyState.get(k)?.coolUntil || 0) > now).length, brains: rows };
}

export function statusText(s) {
  const l = [`*Brain Amagi AI* (aktif: ${s.active})`, `API key Gemini: ${s.keys} (istirahat kuota: ${s.keysResting}), dibagi dengan Michelle`];
  for (const b of s.brains) {
    const flag = b.online === undefined ? (b.ready ? "siap" : `mati (${b.reason})`) : b.online ? `menyala (${b.ms} ms)` : `mati (${b.error || b.reason || "tidak merespons"})`;
    l.push(`${b.id}. ${b.name}: ${flag}${b.amagiActive ? " [Amagi]" : ""}${b.michelleActive ? " [Michelle]" : ""}`);
  }
  return l.join("\n");
}

/* ---------- Pool key bersama ---------- */

/** Ambil key yang paling lama tidak dipakai dan tidak sedang istirahat. */
export function pickKeys(count = 1, env = process.env) {
  const keys = geminiKeys(env);
  const now = Date.now();
  const ready = keys.filter((k) => (keyState.get(k)?.coolUntil || 0) <= now);
  const pool = (ready.length ? ready : keys).slice().sort((a, b) => (keyState.get(a)?.lastUsed || 0) - (keyState.get(b)?.lastUsed || 0));
  const out = pool.slice(0, count);
  for (const k of out) keyState.set(k, { ...(keyState.get(k) || {}), lastUsed: now });
  return out;
}

function coolKey(key, ms = 60_000) {
  keyState.set(key, { ...(keyState.get(key) || {}), coolUntil: Date.now() + ms });
}

export function __resetKeyState() { keyState.clear(); }

/* ---------- Panggil brain ---------- */

function modelList(env = process.env) {
  const main = String(env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  const extra = String(env.GEMINI_FALLBACK_MODELS ?? "gemini-4-hydrogen").split(/[,\s]+/).filter(Boolean);
  return [main, ...extra].filter((m, i, all) => m && all.indexOf(m) === i);
}

async function askGemini({ system, user, json, search, maxTokens, key, fetchImpl, env, timeoutMs }) {
  const f = fetchImpl || realFetch();
  const keys = key ? [key, ...geminiKeys(env).filter((k) => k !== key)] : pickKeys(Math.max(1, geminiKeys(env).length), env);
  if (!keys.length) throw new Error("API key Gemini belum diisi");
  let lastErr = "";
  for (const k of keys.slice(0, 3)) {
    let quota = false;
    for (const model of modelList(env)) {
      const body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens, ...(json && !search ? { responseMimeType: "application/json" } : {}) },
        ...(search ? { tools: [{ googleSearch: {} }] } : {}),
      };
      try {
        const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": k },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          lastErr = mask(data.error?.message || `HTTP ${res.status}`);
          if (QUOTA.test(lastErr) || res.status === 429) quota = true;
          continue;
        }
        const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
        if (text) return text;
        lastErr = "jawaban kosong";
      } catch (e) {
        lastErr = mask(e.message || e);
      }
    }
    if (quota) coolKey(k);
    if (key && !quota && keys.length === 1) break;
  }
  throw new Error(lastErr || "AI gagal");
}

async function askNvidia({ brain, system, user, json, maxTokens, fetchImpl, env, timeoutMs }) {
  const k = nvidiaKey(env);
  if (!k) throw new Error("NVIDIA_API_KEY belum diisi");
  const f = fetchImpl || realFetch();
  const res = await f("https://integrate.api.nvidia.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${k}`, "content-type": "application/json", accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: brain.model,
      messages: [{ role: "system", content: system + (json ? " Balas hanya JSON valid." : "") }, { role: "user", content: user }],
      max_tokens: maxTokens, temperature: 0.3, stream: false,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(mask(data.error?.message || data.message || `HTTP ${res.status}`));
  const text = String(data.choices?.[0]?.message?.content || "").trim();
  if (!text) throw new Error("jawaban kosong");
  return text;
}

export async function askBrain(id, opts) {
  const { env = process.env, timeoutMs = 50_000, maxTokens = 1200 } = opts;
  const brain = runtime().BRAINS[id];
  if (!brain) throw new Error("brain tidak dikenal");
  const args = { ...opts, env, timeoutMs, maxTokens };
  return brain.provider === "gemini" ? askGemini(args) : askNvidia({ ...args, brain });
}

/** Panggilan AI untuk Amagi dan pipeline repair: memakai brain Amagi yang aktif. */
export function ask(opts) {
  return askBrain(getBrain(), opts);
}

/* ---------- Perintah dari Luxion (lewat Michelle) ---------- */

const PLAN_ACTIONS = ["analisis_error", "daftar_tugas", "jalankan_perbaikan", "restart_facebook", "simpan_sesi_fb", "muat_ulang_config", "bersihkan_log", "eskalasi", "status_brain"];

function planByKeywords(text) {
  const t = String(text || "").toLowerCase();
  const a = [];
  if (/status|brain|otak/.test(t)) a.push("status_brain");
  if (/analis|baca log|cek error|periksa error|scan/.test(t)) a.push("analisis_error");
  if (/perbaiki|repair|fix|kerjakan|jalankan/.test(t)) a.push("jalankan_perbaikan");
  if (/restart.*(fb|facebook|messenger)/.test(t)) a.push("restart_facebook");
  if (/simpan.*(sesi|cookie)/.test(t)) a.push("simpan_sesi_fb");
  if (/config/.test(t)) a.push("muat_ulang_config");
  if (/bersih|hapus log/.test(t)) a.push("bersihkan_log");
  if (/eskalasi|minta bantuan admin/.test(t)) a.push("eskalasi");
  if (/daftar|list|tugas|task/.test(t) || !a.length) a.push("daftar_tugas");
  return [...new Set(a)];
}

async function planFor(instruction, opts) {
  try {
    const out = await ask({
      ...opts, json: true, maxTokens: 200,
      system: `Kamu Amagi AI, alat perbaikan bot. Ubah perintah Luxion menjadi urutan aksi dari daftar ini saja: ${PLAN_ACTIONS.join(", ")}. Balas HANYA JSON {"aksi":["..."]}. Jangan menambah aksi lain.`,
      user: String(instruction).slice(0, 500),
    });
    const m = out.match(/\{[\s\S]*\}/);
    const arr = JSON.parse(m ? m[0] : out).aksi;
    const ok = (Array.isArray(arr) ? arr : []).filter((x) => PLAN_ACTIONS.includes(x)).slice(0, 6);
    if (ok.length) return ok;
  } catch { /* jatuh ke kata kunci */ }
  return planByKeywords(instruction);
}

/**
 * Jalankan perintah Luxion. `isLuxion` wajib true; pemeriksaan ini sengaja diulang di sini.
 * Perintah dari Luxion dianggap persetujuan untuk aksi dalam daftar aman.
 */
export async function runCommand(instruction, { isLuxion, fetchImpl, env = process.env, actions } = {}) {
  if (!isLuxion) return { ok: false, error: "Amagi AI hanya menerima perintah dari Luxion." };
  const text = String(instruction || "").trim();
  if (!text) return { ok: false, error: "Perintah kosong." };
  const repair = await import("./michelleRepair.js");
  const plan = await planFor(text, { fetchImpl, env });
  const log = [];
  for (const a of plan) {
    try {
      if (a === "status_brain") log.push(statusText(await status({ fetchImpl, env })));
      else if (a === "daftar_tugas") log.push(repair.ledgerText());
      else if (a === "analisis_error") {
        const entries = (await import("./errorLog.js")).readErrors();
        if (!entries.length) log.push("Tidak ada error baru di log.");
        else {
          const r = await repair.processErrors(entries, { fetchImpl, env });
          log.push(`Analisis ${entries.length} error selesai (mode ${r.mode}). ${r.summary || ""}\n${r.tasks.map((t, i) => `${i + 1}. ${t.title} [${t.category}]`).join("\n")}`.trim());
        }
      } else if (a === "jalankan_perbaikan") {
        const results = await repair.executeApproved({ approver: repair.LUXION_NUMBER, actions });
        log.push(results.length ? repair.resultText(results) : "Tidak ada tugas yang menunggu.");
        if (results.some((r) => r.needsAdmin)) repair.escalate({}).catch(() => {});
      } else if (a === "eskalasi") log.push(`Eskalasi dikirim ke ${await repair.escalate({})} admin.`);
      else {
        const cat = { restart_facebook: "restart_facebook", simpan_sesi_fb: "save_fb_session", muat_ulang_config: "reload_config", bersihkan_log: "clear_log" }[a];
        const r = await repair.runAutoRepair({ category: cat }, actions ? { actions } : undefined);
        log.push(`${a}: ${r.ok ? "berhasil" : "gagal"}, ${r.note}`);
      }
    } catch (e) {
      log.push(`${a}: gagal, ${mask(e.message).slice(0, 140)}`);
    }
  }
  const raw = log.join("\n\n");
  let ringkasan = raw;
  try {
    ringkasan = await ask({
      fetchImpl, env, maxTokens: 400,
      system: "Kamu Amagi AI. Ringkas hasil kerja untuk dilaporkan Michelle ke Luxion. Bahasa Indonesia, padat, maksimal 600 karakter, tanpa emoji, jangan mengarang di luar data.",
      user: `Perintah: ${text}\nHasil:\n${mask(raw).slice(0, 3000)}`,
    });
  } catch { /* pakai hasil mentah */ }
  const store = repair.readStore();
  store.reports = [...(store.reports || []), { at: new Date().toISOString(), perintah: text.slice(0, 200), aksi: plan, ringkasan: mask(ringkasan).slice(0, 800) }].slice(-10);
  repair.writeStore(store);
  return { ok: true, aksi: plan, ringkasan: mask(ringkasan), hasil: mask(raw).slice(0, 3500), brain: getBrain() };
}
