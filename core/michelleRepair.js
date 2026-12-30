/**
 * Michelle Brain Repair.
 *
 * Alur:
 *  1. Otak A (API key pertama) membaca log error, meringkas, mencari solusi, dan memberi kategori.
 *  2. Otak A mengirim laporan+solusi ke Otak B (API key kedua).
 *  3. Otak B menerima laporan dan menulis Task.json (daftar tugas perbaikan).
 *  4. Setiap laporan error ke admin WhatsApp disertai pesan Michelle yang meminta persetujuan Task Perbaikan.
 *  5. Admin membalas setuju (kalimat apa pun yang jelas artinya setuju) -> Michelle memperbaiki.
 *  6. Yang tidak bisa diperbaiki sendiri (cookie, API key) -> Michelle chat admin satu per satu.
 *
 * Batasan keamanan: perbaikan otomatis hanya dari daftar aksi aman (playbook). Perubahan kode tidak
 * dijalankan otomatis; solusinya dikirim ke admin. Rahasia (API key, cookie) disamarkan sebelum dikirim ke AI,
 * ditulis ke Task.json, atau dikirim ke chat.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { ROOT } from "./paths.js";

const require = createRequire(import.meta.url);

export const TASK_PATH = path.join(ROOT, "Task.json");
export const LUXION_NUMBER = "6285243751428";

const MAX_TASKS_OPEN = 25;
const MAX_FILE_BYTES = 48 * 1024; // "memori" khusus perbaikan; lewat dari ini dipadatkan
const APPROVAL_TTL_MS = 24 * 3600_000;
const ASK_GAP_MS = 20_000;

export const CATEGORIES = {
  restart_facebook: { auto: true, label: "Restart Messenger" },
  save_fb_session: { auto: true, label: "Simpan sesi Facebook" },
  reload_config: { auto: true, label: "Muat ulang config" },
  clear_log: { auto: true, label: "Bersihkan log lama" },
  needs_cookie: { auto: false, label: "Cookie perlu diganti admin" },
  needs_apikey: { auto: false, label: "API key perlu diganti admin" },
  code_bug: { auto: false, label: "Bug kode, perlu patch dari admin" },
  network: { auto: false, label: "Jaringan/hosting" },
  unknown: { auto: false, label: "Belum diketahui" },
};

/* ---------- util ---------- */

export function maskSecrets(input) {
  return String(input ?? "")
    .replace(/AIza[0-9A-Za-z_\-]{20,}/g, "[API_KEY]")
    .replace(/gh[pousr]_[A-Za-z0-9]{20,}/g, "[TOKEN]")
    .replace(/(key=)[^&\s"']+/gi, "$1[API_KEY]")
    .replace(/\b(c_user|xs|fr|datr|sb|sessdata|appstate)\b\s*[=:]\s*[^\s;,"']+/gi, "$1=[COOKIE]")
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._\-+/=]{16,}/g, "$1 [TOKEN]")
    .replace(/\b\d{6,}:[A-Za-z0-9_\-]{30,}\b/g, "[TOKEN]");
}

const digits = (v) => String(v || "").replace(/\D/g, "");
const normNum = (n) => {
  const d = digits(n);
  if (d.length < 8) return "";
  return d.startsWith("0") ? `62${d.slice(1)}` : d;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function signatureOf(entry) {
  const base = `${entry.code || ""}|${String(entry.message || "").replace(/\d+/g, "#").slice(0, 120)}|${String(entry.script || "").replace(/:\d+(:\d+)?/g, "").slice(0, 100)}`;
  return crypto.createHash("sha1").update(base).digest("hex").slice(0, 10);
}

/** Kategori dasar tanpa AI (dipakai saat otak AI gagal, dan sebagai pagar untuk hasil AI). */
export function heuristicCategory(entry) {
  const t = `${entry.code || ""} ${entry.message || ""} ${entry.script || ""} ${entry.detail || ""}`;
  if (/cookie|appstate|checkpoint|login.*(gagal|failed)|not logged in|session.*(expired|invalid)|c_user|\b(1357001|1357004)\b/i.test(t)) return "needs_cookie";
  if (/API key|API_KEY|PERMISSION_DENIED|invalid api|key.*(expired|invalid|not valid)|\b401\b.*gemini|UNAUTHENTICATED/i.test(t)) return "needs_apikey";
  if (/facebook|messenger|fca|mqtt|listenMqtt|\[FB\]/i.test(t)) return "restart_facebook";
  if (/ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|getaddrinfo|socket hang up|fetch failed|EPIPE/i.test(t)) return "network";
  if (/TypeError|ReferenceError|SyntaxError|RangeError|is not a function|Cannot read|undefined/i.test(t)) return "code_bug";
  if (/config\.json/i.test(t)) return "reload_config";
  return "unknown";
}

/* ---------- Task.json ---------- */

function emptyStore() {
  return { version: 1, updatedAt: null, brain: {}, tasks: [], ledger: { done: [], notDone: [] }, state: { approvals: {}, escalations: {} } };
}

export function readStore() {
  try {
    const raw = fs.readFileSync(TASK_PATH, "utf8");
    const d = JSON.parse(raw);
    const base = emptyStore();
    return { ...base, ...d, ledger: { ...base.ledger, ...(d.ledger || {}) }, state: { ...base.state, ...(d.state || {}) } };
  } catch {
    return emptyStore();
  }
}

export function writeStore(store) {
  store.updatedAt = new Date().toISOString();
  compactIfFull(store);
  const body = JSON.stringify(store, null, 2);
  try {
    const tmp = `${TASK_PATH}.tmp`;
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, TASK_PATH);
  } catch {
    try { fs.writeFileSync(TASK_PATH, body); } catch { /* abaikan */ }
  }
}

/** Memori perbaikan penuh -> tugas selesai diringkas jadi daftar singkat (sudah/belum dikerjakan). */
export function compactIfFull(store) {
  const size = Buffer.byteLength(JSON.stringify(store));
  const finished = store.tasks.filter((t) => t.status === "done");
  if (size <= MAX_FILE_BYTES && store.tasks.length <= MAX_TASKS_OPEN * 2 && finished.length <= 10) return false;
  for (const t of finished) {
    store.ledger.done.push({ sig: t.sig, title: t.title, at: t.doneAt || t.updatedAt });
  }
  store.ledger.done = store.ledger.done.slice(-80);
  store.tasks = store.tasks.filter((t) => t.status !== "done");
  // Tugas terbuka dipadatkan: buang detail panjang, simpan inti.
  for (const t of store.tasks) {
    t.evidence = (t.evidence || []).slice(-1);
    t.solution = String(t.solution || "").slice(0, 400);
  }
  store.ledger.notDone = store.tasks.map((t) => ({ sig: t.sig, title: t.title, status: t.status, category: t.category }));
  store.compactedAt = new Date().toISOString();
  return true;
}

export function ledgerText(store = readStore()) {
  const open = store.tasks.filter((t) => t.status !== "done");
  const done = [...store.ledger.done, ...store.tasks.filter((t) => t.status === "done")];
  const l = [];
  l.push(`*Sudah dikerjakan (${done.length})*`);
  for (const d of done.slice(-8)) l.push(`- ${d.title}`);
  if (!done.length) l.push("- belum ada");
  l.push(`*Belum dikerjakan (${open.length})*`);
  for (const t of open.slice(0, 10)) l.push(`- ${t.title} [${statusLabel(t.status)}]`);
  if (!open.length) l.push("- kosong");
  return l.join("\n");
}

function statusLabel(s) {
  return ({ pending: "menunggu persetujuan", approved: "disetujui", done: "selesai", needs_admin: "butuh admin", blocked: "diblokir", failed: "gagal", waiting_admin: "menunggu admin" })[s] || s;
}

/* ---------- Otak Gemini ---------- */

export function brainKeys(env = process.env) {
  const keys = [env.GEMINI_API_KEY, env.GEMINI_API_KEY_2, env.GEMINI_API_KEY_3, env.GEMINI_API_KEY_4, env.GEMINI_API_KEY_5]
    .map((k) => String(k || "").trim())
    .filter((k) => k && !k.startsWith("__"));
  const uniq = keys.filter((k, i) => keys.indexOf(k) === i);
  const a = String(env.MICHELLE_BRAIN_A_KEY || "").trim() || uniq[0] || "";
  let b = String(env.MICHELLE_BRAIN_B_KEY || "").trim() || uniq.find((k) => k !== a) || a;
  return { a, b, separate: !!a && !!b && a !== b };
}

function modelList(env = process.env) {
  const main = String(env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  const extra = String(env.GEMINI_FALLBACK_MODELS ?? "gemini-4-hydrogen").split(/[,\s]+/).filter(Boolean);
  return [main, ...extra].filter((m, i, all) => m && all.indexOf(m) === i);
}

async function gemini({ key, system, user, json = false, search = false, fetchImpl = fetch, maxTokens = 1200 }) {
  if (!key) throw new Error("API key otak belum diisi");
  let lastErr = "";
  for (const model of modelList()) {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens, ...(json && !search ? { responseMimeType: "application/json" } : {}) },
      ...(search ? { tools: [{ googleSearch: {} }] } : {}),
    };
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(50_000),
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { lastErr = maskSecrets(data.error?.message || `HTTP ${res.status}`); continue; }
      const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
      if (text) return text;
      lastErr = "jawaban kosong";
    } catch (e) {
      lastErr = maskSecrets(e.message || e);
    }
  }
  throw new Error(lastErr || "AI gagal");
}

function parseJson(text) {
  const t = String(text || "").replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  try { return JSON.parse(t); } catch { /* coba potong */ }
  const m = t.match(/[\[{][\s\S]*[\]}]/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* gagal */ } }
  return null;
}

const CAT_LIST = Object.keys(CATEGORIES).join(" | ");

/** Otak A: baca error, ringkas, cari solusi (dengan Google Search bila tersedia). */
export async function brainA(entries, { key, fetchImpl } = {}) {
  const safe = entries.slice(-10).map((e, i) => ({
    n: i + 1, sig: signatureOf(e), code: e.code, message: maskSecrets(e.message), script: maskSecrets(e.script),
    detail: maskSecrets(e.detail || "").slice(0, 300), stack: maskSecrets(e.stack || "").split("\n").slice(0, 4).join("\n"),
  }));
  const system =
    "Kamu Otak A Michelle (bot WhatsApp/Messenger Node.js, library Baileys dan ws3-fca). Baca log error, kelompokkan yang sama, " +
    "cari penyebab dan solusi (boleh pakai pencarian web). Balas HANYA JSON: " +
    `{"summary":"ringkasan <=500 karakter","issues":[{"sig":"dari input","title":"<=70 karakter","cause":"penyebab","solution":"langkah solusi <=400 karakter","category":"${CAT_LIST}","severity":"low|medium|high"}]}. ` +
    "Bahasa Indonesia. Jangan pernah menulis API key, cookie, atau token.";
  const user = `Log error:\n${JSON.stringify(safe, null, 2)}`;
  let text;
  try {
    text = await gemini({ key, system, user, search: true, fetchImpl, maxTokens: 1500 });
  } catch {
    text = await gemini({ key, system, user, json: true, fetchImpl, maxTokens: 1500 });
  }
  const parsed = parseJson(text);
  if (!parsed || !Array.isArray(parsed.issues)) throw new Error("Otak A tidak mengembalikan JSON valid");
  return parsed;
}

/** Otak B: terima laporan dari A, validasi, dan ubah menjadi tugas. */
export async function brainB(report, { key, fetchImpl } = {}) {
  const system =
    "Kamu Otak B Michelle, penerima laporan dari Otak A. Validasi laporan lalu buat daftar tugas perbaikan. Balas HANYA JSON: " +
    `{"received":true,"tasks":[{"sig":"...","title":"...","category":"${CAT_LIST}","steps":["langkah singkat"],"solution":"...","needsAdmin":true|false}]}. ` +
    "Kategori restart_facebook/save_fb_session/reload_config/clear_log boleh otomatis; needs_cookie/needs_apikey butuh admin. Jangan menulis rahasia.";
  const text = await gemini({ key, system, user: JSON.stringify(report), json: true, fetchImpl, maxTokens: 1500 });
  const parsed = parseJson(text);
  if (!parsed || !Array.isArray(parsed.tasks)) throw new Error("Otak B tidak mengembalikan tugas valid");
  return parsed;
}

/** Bangun tugas dari hasil otak; kategori dikunci oleh pagar heuristik untuk jenis yang pasti butuh admin. */
function buildTasks(entries, issues) {
  const bySig = new Map(entries.map((e) => [signatureOf(e), e]));
  const out = [];
  for (const it of issues) {
    const e = bySig.get(it.sig) || entries[0] || {};
    const hCat = heuristicCategory(e);
    let cat = CATEGORIES[it.category] ? it.category : hCat;
    if (hCat === "needs_cookie" || hCat === "needs_apikey") cat = hCat; // pagar: AI tidak boleh meloloskan secret jadi otomatis
    out.push({
      sig: String(it.sig || signatureOf(e)),
      title: maskSecrets(it.title || e.message || "Error").slice(0, 90),
      category: cat,
      steps: (it.steps || []).map((s) => maskSecrets(s).slice(0, 160)).slice(0, 6),
      solution: maskSecrets(it.solution || "").slice(0, 600),
      cause: maskSecrets(it.cause || "").slice(0, 300),
    });
  }
  return out;
}

function heuristicTasks(entries) {
  const seen = new Set();
  const out = [];
  for (const e of entries) {
    const sig = signatureOf(e);
    if (seen.has(sig)) continue;
    seen.add(sig);
    const category = heuristicCategory(e);
    out.push({ sig, title: maskSecrets(e.message).slice(0, 90), category, steps: [], solution: "", cause: "" });
  }
  return out;
}

/** Jalankan pipeline dua otak lalu tulis Task.json. */
export async function processErrors(entries, { fetchImpl, env = process.env } = {}) {
  const store = readStore();
  const keys = brainKeys(env);
  let summary = "";
  let tasks;
  let mode = "heuristic";
  try {
    if (!keys.a) throw new Error("tanpa API key");
    const reportA = await brainA(entries, { key: keys.a, fetchImpl });
    summary = String(reportA.summary || "").slice(0, 600);
    const built = buildTasks(entries, reportA.issues);
    try {
      const receivedB = await brainB({ summary, issues: built }, { key: keys.b, fetchImpl });
      const bySig = new Map(built.map((t) => [t.sig, t]));
      tasks = receivedB.tasks.map((t) => {
        const base = bySig.get(t.sig) || {};
        const merged = buildTasks(entries, [{ ...base, ...t, sig: t.sig || base.sig }])[0];
        return { ...merged, steps: merged.steps.length ? merged.steps : base.steps || [] };
      });
      if (!tasks.length) tasks = built;
      mode = keys.separate ? "dua-otak" : "satu-key";
    } catch {
      tasks = built;
      mode = "otak-a";
    }
  } catch {
    tasks = heuristicTasks(entries);
  }
  store.brain = { mode, separateKeys: keys.separate, at: new Date().toISOString() };
  store.lastSummary = summary;
  const now = new Date().toISOString();
  for (const t of tasks) {
    const ev = entries.filter((e) => signatureOf(e) === t.sig).slice(-1).map((e) => ({ time: e.time, message: maskSecrets(e.message).slice(0, 200), script: maskSecrets(e.script).slice(0, 120) }));
    const old = store.tasks.find((x) => x.sig === t.sig && x.status !== "done");
    if (old) {
      Object.assign(old, { solution: t.solution || old.solution, steps: t.steps.length ? t.steps : old.steps, updatedAt: now, count: (old.count || 1) + 1, evidence: [...(old.evidence || []), ...ev].slice(-2) });
      if (old.status === "failed") old.status = "pending";
      continue;
    }
    store.tasks.push({
      id: `T${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`,
      ...t, status: "pending", count: 1, attempts: 0, createdAt: now, updatedAt: now, evidence: ev,
    });
  }
  writeStore(store);
  return { summary, tasks: store.tasks.filter((t) => t.status !== "done"), mode };
}

/* ---------- Admin ---------- */

export function adminNumbers(configOverride) {
  let cfg = configOverride;
  if (!cfg) { try { cfg = require("./config.js").config; } catch { cfg = {}; } }
  const set = [LUXION_NUMBER];
  const add = (n) => { const x = normNum(n); if (x && !/^fb/i.test(String(n)) && !set.includes(x)) set.push(x); };
  for (const a of cfg?.admin || []) add(a);
  try { for (const a of require("../cmds/lib/botAdmins.js").ADMINS) for (const n of a.numbers) add(n); } catch { /* opsional */ }
  return set;
}

export function isRepairAdmin(number) {
  const n = normNum(number);
  return !!n && adminNumbers().includes(n);
}

/* ---------- Niat balasan admin ---------- */

const YES = /\b(ya+|y|yes|yup|yep|ok(e|ay|ee+)?|siap|setuju|setuju?i|acc|approve[d]?|gas+|gaskeun|lanjut(kan)?|boleh|silakan|silahkan|sikat|bereskan|kerjakan|perbaiki|fix(kan)?|jalankan|go|deal|sip|mantap|tentu|pasti|iya+|betul|benar|bisa|monggo|hajar|eksekusi|execute|proceed)\b/i;
const NO = /\b(tidak|nggak|ngga?k?|gak|ga|enggak|engga|no|nope|jangan|batal(kan)?|tolak|skip|nanti dulu|ga usah|gak usah|tidak usah|belum|stop|cancel|abaikan|negatif|ogah|enggan|tidak bisa|gak bisa|ga bisa|tdk)\b/i;
const DONE = /\b(sudah|udah|dah|selesai|beres|done|kelar|finish(ed)?|sudah (saya|aku|gw|gue)? ?(ganti|update|pasang|isi))\b/i;

/** Niat sederhana tanpa AI: "yes" | "no" | "done" | null (ambigu). Penolakan menang atas persetujuan. */
export function classifyIntent(text) {
  const t = String(text || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 240) return null;
  if (/\b(tidak|nggak|gak|ga|enggak|jangan|belum)\b.*\b(setuju|boleh|bisa)\b|\b(setuju|boleh)\b.*\b(tidak|nggak|gak)\b/.test(t) && /\b(tidak|nggak|gak|ga|jangan|belum)\b/.test(t)) return "no";
  if (NO.test(t)) return "no";
  if (DONE.test(t)) return "done";
  if (YES.test(t)) return "yes";
  return null;
}

export async function resolveIntent(text, { fetchImpl, env = process.env } = {}) {
  const quick = classifyIntent(text);
  if (quick) return quick;
  const t = String(text || "").trim();
  if (!t || t.length > 300) return null;
  const keys = brainKeys(env);
  if (!keys.b) return null;
  try {
    const out = await gemini({
      key: keys.b, fetchImpl, json: true, maxTokens: 60,
      system: 'Tentukan maksud balasan admin atas permintaan persetujuan perbaikan. Balas HANYA JSON {"intent":"yes|no|done|other"}. yes=setuju/silakan lanjut, no=menolak/menunda, done=bilang sudah mengerjakan permintaan, other=tidak jelas atau topik lain.',
      user: t,
    });
    const i = parseJson(out)?.intent;
    return i === "yes" || i === "no" || i === "done" ? i : null;
  } catch {
    return null;
  }
}

/* ---------- Kirim pesan ---------- */

function getSock() {
  try { return require("./bot.js").getSocket?.() || null; } catch { return null; }
}

async function sendTo(number, text, sock = getSock()) {
  if (!sock) return false;
  try {
    const { numberToJid } = await import("./number.js");
    const jid = numberToJid(number);
    if (!jid) return false;
    await sock.sendMessage(jid, { text });
    return true;
  } catch {
    return false;
  }
}

function taskLine(t, i) {
  return `${i + 1}. ${t.title}\n   _${CATEGORIES[t.category]?.label || t.category}${CATEGORIES[t.category]?.auto ? ", bisa kuperbaiki sendiri" : ", butuh bantuan admin"}_`;
}

export function approvalMessage(tasks, { to = LUXION_NUMBER } = {}) {
  const open = tasks.filter((t) => t.status !== "done");
  const luxion = to === LUXION_NUMBER;
  return [
    luxion ? "*menunduk pelan* Luxion-sama, Michelle sudah menyusun Task Perbaikan dari laporan error di atas." : "*merapikan catatan* Admin, Michelle sudah menyusun Task Perbaikan dari laporan error di atas.",
    "",
    ...open.slice(0, 6).map(taskLine),
    open.length > 6 ? `…dan ${open.length - 6} tugas lain.` : "",
    "",
    "Boleh Michelle kerjakan sekarang? Balas *setuju* (atau kalimat apa pun yang artinya setuju) untuk mulai, atau *tidak* untuk menunda.",
  ].filter((x) => x !== "").join("\n");
}

/** Kirim permintaan persetujuan ke admin (pesan Michelle yang menyertai laporan error). */
export async function requestApproval({ recipients = [LUXION_NUMBER], sock } = {}) {
  const store = readStore();
  const open = store.tasks.filter((t) => t.status === "pending" || t.status === "failed");
  if (!open.length) return 0;
  const now = Date.now();
  let sent = 0;
  for (const num of recipients) {
    const ok = await sendTo(num, approvalMessage(open, { to: num }), sock);
    if (ok) {
      store.state.approvals[num] = { askedAt: now, taskIds: open.map((t) => t.id) };
      sent += 1;
      writeStore(store);
    }
    if (ok && recipients.indexOf(num) < recipients.length - 1) await sleep(ASK_GAP_MS);
  }
  writeStore(store);
  return sent;
}

/* ---------- Perbaikan ---------- */

const ACTIONS = {
  async restart_facebook() {
    const fb = await import("./facebook.js");
    if (!fb.getFacebookApi?.()) return { ok: false, note: "Messenger sedang tidak aktif, restart penuh bot diperlukan setelah cookie valid" };
    fb.stopFacebook();
    await sleep(2500);
    fb.startFacebook().catch(() => {});
    return { ok: true, note: "Messenger dimulai ulang" };
  },
  async save_fb_session() {
    const fb = await import("./facebook.js");
    fb.saveFacebookSession?.("perbaikan");
    return { ok: true, note: "sesi Facebook disimpan" };
  },
  async reload_config() {
    const cfg = await import("./config.js");
    cfg.loadConfig();
    return { ok: true, note: "config dimuat ulang" };
  },
  async clear_log() {
    (await import("./errorLog.js")).clearErrors();
    return { ok: true, note: "log error lama dibersihkan" };
  },
};

export async function runAutoRepair(task, { actions = ACTIONS } = {}) {
  const fn = actions[task.category];
  if (!fn) return { ok: false, note: "bukan perbaikan otomatis" };
  try {
    return await fn(task);
  } catch (e) {
    return { ok: false, note: maskSecrets(e.message || e).slice(0, 160) };
  }
}

function adminGuide(t) {
  const base = {
    needs_cookie: "Cookie Facebook sudah tidak berlaku. Ambil cookie baru dari browser yang login (format JSON), ganti isi cookieFB.json lewat panel, lalu restart bot.",
    needs_apikey: "API key Gemini bermasalah. Buat key baru di Google AI Studio, ganti di environment hosting (GEMINI_API_KEY atau GEMINI_API_KEY_2 dst), lalu restart bot.",
    code_bug: "Ini bug kode, tidak diubah otomatis. Solusi dari analisis ada di bawah; mohon patch lalu push.",
    network: "Gangguan jaringan atau hosting. Cek koneksi/panel hosting; biasanya pulih sendiri.",
  }[t.category] || "Perlu ditinjau manual.";
  return [base, t.solution ? `Analisis: ${t.solution}` : ""].filter(Boolean).join("\n");
}

/** Kerjakan semua tugas yang disetujui; yang butuh admin masuk antrean eskalasi. */
export async function executeApproved({ approver, sock, actions } = {}) {
  const store = readStore();
  const results = [];
  for (const t of store.tasks.filter((x) => x.status === "pending" || x.status === "approved" || x.status === "failed")) {
    t.approvedBy = approver || t.approvedBy;
    t.attempts = (t.attempts || 0) + 1;
    if (CATEGORIES[t.category]?.auto) {
      const r = await runAutoRepair(t, { actions: actions || ACTIONS });
      t.updatedAt = new Date().toISOString();
      t.lastNote = r.note;
      if (r.ok) { t.status = "done"; t.doneAt = t.updatedAt; }
      else t.status = t.attempts >= 3 ? "needs_admin" : "failed";
      results.push({ task: t, ok: r.ok, note: r.note });
    } else {
      t.status = "needs_admin";
      t.updatedAt = new Date().toISOString();
      results.push({ task: t, ok: false, note: "butuh admin", needsAdmin: true });
    }
  }
  store.state.approvals = {};
  writeStore(store);
  return results;
}

export function resultText(results) {
  const ok = results.filter((r) => r.ok);
  const bad = results.filter((r) => !r.ok);
  const l = ["*mengetik cepat* Task Perbaikan selesai dijalankan."];
  if (ok.length) { l.push("", `*Berhasil (${ok.length})*`); for (const r of ok) l.push(`- ${r.task.title}: ${r.note}`); }
  if (bad.length) { l.push("", `*Belum selesai (${bad.length})*`); for (const r of bad) l.push(`- ${r.task.title}: ${r.needsAdmin ? "butuh bantuan admin" : r.note}`); }
  if (bad.length) l.push("", "Michelle lanjutkan: yang butuh admin akan Michelle sampaikan satu per satu.");
  return l.join("\n");
}

/* ---------- Eskalasi satu per satu ---------- */

function nextAdminFor(task, order) {
  const esc = task.escalation || { asked: [], refused: [], accepted: [] };
  return order.find((n) => !esc.asked.includes(n) && !esc.refused.includes(n) && !esc.accepted.includes(n)) || null;
}

/** Tanyakan tugas yang butuh admin ke admin berikutnya. Satu admin per tugas pada satu waktu. */
export async function escalate({ sock, order = adminNumbers() } = {}) {
  const store = readStore();
  let asked = 0;
  for (const t of store.tasks.filter((x) => x.status === "needs_admin")) {
    t.escalation = t.escalation || { asked: [], refused: [], accepted: [], current: null };
    if (t.escalation.accepted.length) { t.status = "waiting_admin"; continue; }
    if (t.escalation.current) continue;
    const num = nextAdminFor(t, order);
    if (!num) { t.status = "blocked"; t.updatedAt = new Date().toISOString(); continue; }
    const msg = [
      num === LUXION_NUMBER ? "*menunduk* Luxion-sama, ada satu hal yang tidak bisa Michelle perbaiki sendiri." : "*menunduk* Admin, ada satu hal yang tidak bisa Michelle perbaiki sendiri.",
      "",
      `*${t.title}*`,
      adminGuide(t),
      "",
      "Apakah Anda bersedia membantu? Balas *bisa* untuk menerima, atau *tidak* bila sedang tidak bisa (Michelle akan tanya admin lain). Setelah selesai balas *sudah*.",
    ].join("\n");
    if (await sendTo(num, msg, sock)) {
      t.escalation.asked.push(num);
      t.escalation.current = num;
      t.escalation.askedAt = Date.now();
      store.state.escalations[num] = { taskId: t.id, askedAt: Date.now() };
      asked += 1;
      writeStore(store);
      await sleep(ASK_GAP_MS);
    } else {
      t.escalation.asked.push(num); // tidak terkirim, lewati ke admin berikutnya pada putaran berikut
    }
  }
  writeStore(store);
  return asked;
}

/* ---------- Balasan admin masuk ---------- */

/** Ada permintaan yang menunggu jawaban nomor ini? (murah, dipakai handler pada tiap DM admin) */
export function hasPendingFor(number) {
  const n = normNum(number);
  if (!n || !fs.existsSync(TASK_PATH)) return false;
  const s = readStore();
  const now = Date.now();
  const a = s.state.approvals[n];
  if (a && now - a.askedAt < APPROVAL_TTL_MS) return true;
  const e = s.state.escalations[n];
  return !!e && now - e.askedAt < APPROVAL_TTL_MS * 3;
}

/**
 * Tangani balasan admin. Mengembalikan teks balasan untuk dikirim, atau null bila bukan urusan perbaikan.
 * `effects` (opsional) dipakai tes agar tidak mengirim WA sungguhan.
 */
export async function handleAdminReply({ number, text, sock, fetchImpl, actions, order } = {}) {
  const n = normNum(number);
  if (!n || !adminNumbers().includes(n) || !hasPendingFor(n)) return null;
  const intent = await resolveIntent(text, { fetchImpl });
  if (!intent) return null;
  const store = readStore();

  // 1) Menjawab permintaan persetujuan
  const ap = store.state.approvals[n];
  if (ap && Date.now() - ap.askedAt < APPROVAL_TTL_MS) {
    if (intent === "no") {
      delete store.state.approvals[n];
      writeStore(store);
      return "Baik, Michelle tunda dulu. Tugas tetap tercatat; Michelle tanyakan lagi di laporan error berikutnya.";
    }
    if (intent === "yes") {
      const results = await executeApproved({ approver: n, sock, actions });
      let msg = resultText(results);
      if (results.some((r) => r.needsAdmin)) {
        escalate({ sock, order }).catch(() => {});
      }
      msg += `\n\n${ledgerText()}`;
      return msg;
    }
  }

  // 2) Menjawab permintaan bantuan (eskalasi)
  const es = store.state.escalations[n];
  if (es) {
    const t = store.tasks.find((x) => x.id === es.taskId);
    if (!t) { delete store.state.escalations[n]; writeStore(store); return null; }
    t.escalation = t.escalation || { asked: [], refused: [], accepted: [] };
    if (intent === "no") {
      t.escalation.refused.push(n);
      if (t.escalation.current === n) t.escalation.current = null;
      delete store.state.escalations[n];
      writeStore(store);
      escalate({ sock, order }).catch(() => {});
      return "Tidak apa-apa, terima kasih sudah menjawab. Michelle tanyakan ke admin lain.";
    }
    if (intent === "yes") {
      t.escalation.accepted.push(n);
      t.escalation.current = null;
      t.status = "waiting_admin";
      writeStore(store);
      return `Terima kasih. Michelle catat *${t.title}* ada di tangan Anda. Kabari *sudah* bila selesai, nanti Michelle cek dan lanjutkan.`;
    }
    if (intent === "done") {
      delete store.state.escalations[n];
      t.escalation.current = null;
      t.status = "approved";
      writeStore(store);
      const results = await executeApproved({ approver: n, sock, actions });
      // tugas ini butuh restart agar cookie/key baru terpakai; bila bukan auto, tandai selesai oleh admin
      const again = readStore();
      const same = again.tasks.find((x) => x.id === t.id);
      if (same && same.status === "needs_admin") {
        same.status = "done";
        same.doneAt = new Date().toISOString();
        same.lastNote = `diselesaikan admin ${n.slice(-4)}`;
        writeStore(again);
      }
      return `Terima kasih, *${t.title}* ditandai selesai. Michelle akan memantau; kalau error muncul lagi, Michelle laporkan.\n\n${ledgerText()}`;
    }
  }
  return null;
}

/** Dipanggil setelah laporan error terkirim: jalankan pipeline dan minta persetujuan. */
export async function afterErrorReport({ entries, sock, recipients } = {}) {
  const out = await processErrors(entries);
  const sent = await requestApproval({ recipients: recipients || [LUXION_NUMBER], sock });
  return { ...out, sent };
}
