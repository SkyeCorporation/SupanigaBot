/**
 * Facebook Messenger bridge — login via ./cookieFB.json (appstate FCA).
 * - Satu database users (userID AUTOINCREMENT lanjut)
 * - Prefix & cmds sama; file di cmds/ tidak diubah
 * - Identitas FB di kolom nomor: "fb" + facebookUserId
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { commands, commandList } from "./commands.js";
import { usersData, groupsData } from "./database.js";
import { log } from "./logger.js";
import { maskNumber, normalizeNumber } from "./number.js";
import { getRoleLevel, shouldRespond, hasPermission, isRegistCommand, ROLE_NAMES } from "./permissions.js";
import { BOT_ID } from "./identity.js";
import { state, bus } from "./state.js";
import { chargeFor, chargeText } from "./tax.js";
import { fbPayload } from "./fbFormat.js";
import { EXP_PER_COMMAND, EXP_PER_MESSAGE, MESSAGE_EXP_COOLDOWN_MS, randomMessageMoney } from "./level.js";
import { matchMichelleCall, michelleBody } from "./michelleNames.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COOKIE_PATH = process.env.PERSONA_ID
  ? path.join(ROOT, "personalities", process.env.PERSONA_ID, "cookieFB.json")
  : path.join(ROOT, "cookieFB.json");

/* ---------- Anti-ban / humanize Messenger (read · type · send) ----------
 * Tujuan: mengurangi pola bot (cepat, rutin, volume tinggi) yang memicu
 * peringatan Facebook "perilaku otomatis".
 * Env opsional:
 *   FB_SAFE_MODE=fast|normal|strict (default fast = secepat WhatsApp)
 *   FB_PROXY=http://user:pass@host:port atau host:port:user:pass (opsional)
 * User-agent, jeda start, dan simpan cookie diatur di config.json -> "facebook".
 *   FB_MIN_GAP_MS=4000
 * Tidak ada batas jumlah chat/jam — biar user ramai tetap dilayani.
 */
// FB_SAFE_MODE: fast (bawaan, secepat WhatsApp) | normal | strict (paling pelan, paling hati-hati)
const MODE = ["fast", "normal", "strict"].includes(String(process.env.FB_SAFE_MODE || "").toLowerCase()) ? String(process.env.FB_SAFE_MODE).toLowerCase() : "fast";
const SAFE_MODE = MODE === "strict";
const FAST = MODE === "fast";
const FB_MIN_GAP_MS = Number(process.env.FB_MIN_GAP_MS) || (FAST ? 250 : SAFE_MODE ? 6000 : 3500);
const FB_JITTER_MS = FAST ? 250 : SAFE_MODE ? 4500 : 2500;
const FB_THINK_MIN_MS = FAST ? 0 : SAFE_MODE ? 1500 : 800;
const FB_THINK_JITTER_MS = FAST ? 0 : SAFE_MODE ? 2500 : 1500;
const FB_MAX_QUEUE = SAFE_MODE ? 40 : 80; // antrean besar, bukan hard-limit chat
const FB_THREAD_COOLDOWN_MS = FAST ? 0 : SAFE_MODE ? 5000 : 2500;

const fbSendQueue = [];
let fbSending = false;
let lastFbSendAt = 0;
const fbThreadBusyUntil = new Map(); // threadID -> timestamp
const fbRecentHandled = new Map(); // dedupe messageID

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function rand(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Jeda "membaca + berpikir" sebelum proses command (manusiawi). */
async function humanThinkDelay(text = "") {
  const len = String(text || "").length;
  if (FAST) return;
  const readMs = Math.min(4000, Math.floor(len * (SAFE_MODE ? 35 : 22)));
  const think = FB_THINK_MIN_MS + rand(0, FB_THINK_JITTER_MS) + readMs;
  await sleep(think);
}

function isDuplicateMessage(messageID) {
  if (!messageID) return false;
  const id = String(messageID);
  const now = Date.now();
  // bersihkan > 10 menit
  for (const [k, t] of fbRecentHandled) {
    if (now - t > 10 * 60 * 1000) fbRecentHandled.delete(k);
  }
  if (fbRecentHandled.has(id)) return true;
  fbRecentHandled.set(id, now);
  return false;
}

function threadReady(threadID) {
  const until = fbThreadBusyUntil.get(String(threadID)) || 0;
  return Date.now() >= until;
}

function markThreadBusy(threadID) {
  if (FB_THREAD_COOLDOWN_MS <= 0) return;
  const gap = FB_THREAD_COOLDOWN_MS + rand(0, 4000);
  fbThreadBusyUntil.set(String(threadID), Date.now() + gap);
}

async function enqueueFbSend(task) {
  // Tidak menolak chat: kalau antrean penuh, tetap antre (hanya log sesekali)
  if (fbSendQueue.length >= FB_MAX_QUEUE) {
    log.warn(`[FB] Antrian kirim tinggi (${fbSendQueue.length}) — tetap dilayani, jangan panik`);
  }
  return new Promise((resolve, reject) => {
    fbSendQueue.push({ task, resolve, reject });
    pumpFbSend();
  });
}

async function pumpFbSend() {
  if (fbSending) return;
  fbSending = true;
  while (fbSendQueue.length) {
    const gap = FB_MIN_GAP_MS + rand(0, FB_JITTER_MS);
    const wait = Math.max(0, lastFbSendAt + gap - Date.now());
    if (wait) await sleep(wait);

    // jeda ketik ringan (bukan hard limit volume)
    if (!FAST) await sleep(rand(400, SAFE_MODE ? 1800 : 1000));

    const job = fbSendQueue.shift();
    try {
      const result = await job.task();
      lastFbSendAt = Date.now();
      job.resolve(result);
    } catch (error) {
      lastFbSendAt = Date.now();
      job.reject(error);
    }
    if (!FAST) await sleep(rand(300, SAFE_MODE ? 1200 : 700));
  }
  fbSending = false;
}

/** Opsi sesi FCA yang aman (jangan online/mark-read agresif). */
/**
 * Proxy khusus koneksi Facebook (WhatsApp tidak memakainya). Sumber: env FB_PROXY, lalu config.json facebook.proxy.
 * Format: http://user:pass@host:port atau host:port[:user:pass]; null bila kosong.
 */
function fbProxyUrl() {
  const raw = String(process.env.FB_PROXY || config.facebook?.proxy || "").trim();
  if (!raw) return null;
  if (/^[a-z]+:\/\//i.test(raw)) return raw;
  const [host, port, user, pass] = raw.split(":");
  if (!host || !port) return null;
  return user ? `http://${encodeURIComponent(user)}:${encodeURIComponent(pass || "")}@${host}:${port}` : `http://${host}:${port}`;
}

function safeFbOptions() {
  const fb = config.facebook || {};
  const proxy = fbProxyUrl();
  return {
    ...(fb.userAgent ? { userAgent: String(fb.userAgent) } : {}),
    ...(proxy ? { proxy } : {}),
    listenEvents: true,
    selfListen: false,
    listenTyping: false,
    updatePresence: false,
    autoMarkDelivery: false,
    autoMarkRead: false,
    autoReconnect: true,
    online: false,
    forceLogin: false,
    logLevel: "silent",
    emitReady: false,
  };
}


const cooldowns = new Map();
const messageExpAt = new Map();

let apiFB = null;
let stopping = false;

/** Identitas stabil untuk kolom users.nomor */
export function fbIdentity(facebookUserId) {
  const id = String(facebookUserId || "").replace(/\D/g, "");
  if (!id || id.length < 5) return null;
  return normalizeNumber(`fb${id}`);
}

function errorText(error) {
  return String(error?.message || error || "Kesalahan tidak diketahui").replace(/[\r\n\t]+/g, " ").slice(0, 700);
}

async function grantExp(api, nomor, amount) {
  try {
    const { user, leveledUp } = await usersData.addExp(nomor, amount);
    if (leveledUp > 0) await api.reply(`Selamat, ${user.nama}. Level Anda naik menjadi Level ${user.level}.`);
  } catch (error) {
    log.warn(`[FB] Gagal menambah EXP: ${errorText(error)}`);
  }
}

async function grantMessageExp(api, nomor) {
  const last = messageExpAt.get(nomor) || 0;
  if (Date.now() - last < MESSAGE_EXP_COOLDOWN_MS) return;
  messageExpAt.set(nomor, Date.now());
  if (messageExpAt.size > 5000) messageExpAt.delete(messageExpAt.keys().next().value);
  await grantExp(api, nomor, EXP_PER_MESSAGE);
  try {
    await usersData.addMoney(nomor, randomMessageMoney());
  } catch (error) {
    log.warn(`[FB] Gagal menambah saldo pesan: ${errorText(error)}`);
  }
}

/** API mirip createApi WA agar cmds tetap kompatibel. */
/**
 * Satu panggilan api.sendMessage dengan argumen tertentu. Menangani dua gaya library (promise dan callback),
 * mencegah unhandled rejection, dan memberi batas waktu.
 */
function callFca(api, args) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err, info) => { if (done) return; done = true; clearTimeout(timer); err ? reject(err instanceof Error ? err : new Error(err?.error || err?.message || String(err))) : resolve(info); };
    const timer = setTimeout(() => finish(new Error("sendMessage timeout (30 detik)")), 30000);
    const full = args.map((a) => (a === "__cb__" ? (err, info) => finish(err, info) : a));
    try {
      const ret = api.sendMessage(...full);
      if (ret && typeof ret.then === "function") ret.then((info) => finish(null, info), (err) => finish(err));
      else if (!args.includes("__cb__")) finish(null, ret);
    } catch (err) { finish(err); }
  });
}

// Bentuk argumen yang berhasil diingat supaya pesan berikutnya langsung memakainya.
// Target (DM user) yang hanya berhasil bila dikirim sebagai chat satu orang.
const fbSingleTargets = new Set();
const fbWinningForm = { plain: null, single: null, dm: null };

/**
 * Sinyal klien biasa tanpa menambah jeda: tandai thread terbaca dan tampilkan "mengetik" bersamaan dengan
 * pengiriman. Keduanya berjalan di belakang (tidak ditunggu) dan kegagalannya diabaikan.
 */
const fbReadAt = new Map();
function fbMarkRead(api, threadID) {
  if (config.facebook?.humanSignals === false || typeof api?.markAsRead !== "function") return;
  const key = String(threadID), now = Date.now();
  if (now - (fbReadAt.get(key) || 0) < 20_000) return;
  fbReadAt.set(key, now);
  if (fbReadAt.size > 500) for (const [k, t] of fbReadAt) if (now - t > 120_000) fbReadAt.delete(k);
  try { Promise.resolve(api.markAsRead(key, true)).catch(() => {}); } catch { /* abaikan */ }
}
function fbTyping(api, threadID, on) {
  if (config.facebook?.humanSignals === false || typeof api?.sendTypingIndicator !== "function") return;
  try { Promise.resolve(api.sendTypingIndicator(on, String(threadID))).catch(() => {}); } catch { /* abaikan */ }
}

/**
 * Chat pribadi atau grup. Indikator yang sah: event.isGroup (dari FCA) atau jumlah peserta di atas dua.
 * threadID yang berbeda dari senderID BUKAN tanda grup (di DM pun ID thread bisa berbeda dari ID user).
 */
export function classifyFbThread(event) {
  const threadID = String(event?.threadID || event?.senderID || "");
  const senderID = String(event?.senderID || "");
  const list = Array.isArray(event?.participantIDs) ? event.participantIDs : Array.isArray(event?.participants) ? event.participants : null;
  const participantCount = list ? list.length : 0;
  const isGroup = typeof event?.isGroup === "boolean" ? event.isGroup : participantCount > 2;
  return { threadID, senderID, participantCount, isGroup, privateChat: !isGroup };
}

async function sendFbPayload(api, payload, threadID, messageID, single = false, dm = false) {
  payload = fbPayload(payload); // *tebal* dan _miring_ gaya WhatsApp -> huruf Unicode
  return enqueueFbSend(async () => {
    fbTyping(api, threadID, true);
    try { return await sendFbOnce(); } finally { fbTyping(api, threadID, false); }
    async function sendFbOnce() {
    // Balasan terkutip: bentuk yang sudah terbukti: sendMessage(msg, threadID, messageID)
    // Bila gagal (selain timeout, supaya tidak terkirim ganda), lanjut ke pengiriman biasa tanpa kutipan.
    if (messageID) {
      try { return await callFca(api, [payload, threadID, messageID]); }
      catch (err) {
        log.warn(`[FB] Balasan terkutip ke ${threadID} gagal (${errorText(err)}); mencoba tanpa kutipan`);
        if (/timeout/i.test(errorText(err))) throw err;
      }
    }
    // Tanpa kutipan. Tanda tangan ws3-fca 3.5.x: sendMessage(msg, threadID, replyToMessage, isSingleUser).
    // isSingleUser=true wajib untuk DM ke user yang belum punya thread dengan bot (ID user, bukan ID thread).
    const D = undefined;
    const forms = single
      ? [[payload, threadID, D, true], [payload, threadID, "__cb__", D, false], [payload, threadID], [payload, threadID, "__cb__"]]
      : dm
        ? [[payload, threadID], [payload, threadID, "__cb__"], [payload, threadID, D, true]] // DM: terakhir coba sebagai chat satu orang
        : [[payload, threadID], [payload, threadID, "__cb__"]];
    const key = single ? "single" : dm ? "dm" : "plain";
    const order = fbWinningForm[key] != null ? [fbWinningForm[key], ...forms.map((_, i) => i).filter((i) => i !== fbWinningForm[key])] : forms.map((_, i) => i);
    const errors = [];
    for (const idx of order) {
      try {
        const info = await callFca(api, forms[idx]);
        fbWinningForm[key] = idx;
        return info;
      } catch (err) {
        errors.push(`#${idx}: ${errorText(err)}`);
      }
    }
    // Jalur MQTT: membuka/memakai thread 1:1 langsung (HTTP sering ditolak Facebook untuk user tanpa thread)
    if (typeof api.sendMessageMqtt === "function") {
      const text = typeof payload === "string" ? payload : payload?.body;
      const hasAttachment = payload && typeof payload === "object" && payload.attachment;
      if (text && !hasAttachment) {
        try {
          const info = await Promise.race([
            Promise.resolve(api.sendMessageMqtt(String(text), String(threadID))),
            new Promise((_, rej) => setTimeout(() => rej(new Error("MQTT timeout (20 detik)")), 20000)),
          ]);
          return info;
        } catch (err) { errors.push(`mqtt: ${errorText(err)}`); }
      }
    }
    const all = errors.join(" | ");
    log.error(`[FB] Semua cara kirim ke ${threadID} gagal${dm ? " (chat pribadi)" : ""}: ${all.slice(0, 300)}`);
    const hint = /object Object|split|MessageID should/i.test(all)
      ? " (Facebook menolak pesan ke thread ini; biasanya user belum pernah chat bot atau pesan masuk di Message Requests.)"
      : "";
    throw new Error(all + hint);
    }
  });
}

/** Buffer → stream file sementara untuk attachment Messenger. */
async function bufferToAttachment(buffer, ext = "png", name = null) {
  const fs = await import("node:fs");
  const fsp = await import("node:fs/promises");
  const os = await import("node:os");
  const pathMod = await import("node:path");
  const dir = await fsp.mkdtemp(pathMod.join(os.tmpdir(), "fb-media-"));
  const safe = name ? String(name).replace(/[^\w.\- ]+/g, "_").slice(0, 80) : "";
  const file = pathMod.join(dir, safe || `file.${ext}`);
  await fsp.writeFile(file, buffer);
  const stream = fs.createReadStream(file);
  stream.on("end", () => {
    fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  });
  return stream;
}

/** Sumber media WhatsApp-style (Buffer, {url}, path, data) menjadi Buffer. */
async function mediaToBuffer(src) {
  if (!src) return null;
  if (Buffer.isBuffer(src)) return src;
  if (src instanceof Uint8Array) return Buffer.from(src);
  if (src?.data) return Buffer.from(src.data);
  const url = typeof src === "string" ? src : src?.url;
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`Unduh media gagal (HTTP ${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }
  const fsp = await import("node:fs/promises");
  return fsp.readFile(url);
}

const extOf = (mime = "", fallback = "bin", file = "") => {
  const m = String(mime).toLowerCase();
  if (/jpe?g/.test(m)) return "jpg";
  if (/png/.test(m)) return "png";
  if (/gif/.test(m)) return "gif";
  if (/webp/.test(m)) return "webp";
  if (/mp4/.test(m)) return "mp4";
  if (/mpeg|mp3/.test(m)) return "mp3";
  if (/ogg|opus/.test(m)) return "ogg";
  if (/m4a|aac|mp4a/.test(m)) return "m4a";
  if (/wav/.test(m)) return "wav";
  if (/pdf/.test(m)) return "pdf";
  const f = String(file).match(/\.([a-z0-9]{2,5})$/i);
  return f ? f[1].toLowerCase() : fallback;
};

/** WebP (stiker WhatsApp) tidak tampil di Messenger: ubah ke PNG bila sharp tersedia. */
async function webpToPng(buf) {
  if (!(buf?.length > 12 && buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP")) return { buf, ext: null };
  try {
    const sharp = (await import("sharp")).default;
    return { buf: await sharp(buf).png().toBuffer(), ext: "png" };
  } catch {
    return { buf, ext: "webp" };
  }
}

const FB_MEDIA_TYPES = { photo: "imageMessage", animated_image: "imageMessage", sticker: "imageMessage", image: "imageMessage", video: "videoMessage", audio: "audioMessage", file: "documentMessage" };

/** Lampiran FCA -> envelope bergaya Baileys supaya cmds (sticker, setav, imgup, michelle) bisa membacanya. */
function fbMediaEnvelope(attachments, messageID) {
  for (const att of attachments || []) {
    const type = FB_MEDIA_TYPES[att?.type];
    const url = att?.url || att?.largePreviewUrl || att?.previewUrl || att?.hiResUrl || att?.playableUrl;
    if (!type || !url) continue;
    const name = att.filename || att.name || "";
    const mimetype = type === "imageMessage" ? (/\.png(\?|$)/i.test(url) ? "image/png" : /\.gif(\?|$)/i.test(url) ? "image/gif" : "image/jpeg")
      : type === "videoMessage" ? "video/mp4"
      : type === "audioMessage" ? "audio/mpeg"
      : att.mimeType || "application/octet-stream";
    return { key: { id: messageID }, fbUrl: url, message: { [type]: { url, fbUrl: url, mimetype, fileName: name || undefined, seconds: att.duration ? Math.round(att.duration / 1000) : undefined } } };
  }
  return null;
}

function createFbApi(api, threadID, messageID, privateChat = false) {
  return {
    sock: null,
    chatJid: String(threadID),
    platform: "facebook",
    async sendMessage(content, to = threadID) {
      const target = to || threadID;
      if (String(target) !== String(threadID)) {
        // Pesan ke thread lain (mis. DM dari grup): bila gagal, coba lagi sebagai chat satu orang
        const key = String(target);
        if (fbSingleTargets.has(key)) {
          try { return await this._send(content, target, true); } catch { fbSingleTargets.delete(key); }
        }
        try { return await this._send(content, target, false); }
        catch (first) {
          log.warn(`[FB] Kirim ke ${target} gagal (${errorText(first)}), mencoba sebagai chat pribadi...`);
          try { const r = await this._send(content, target, true); fbSingleTargets.add(key); return r; }
          catch (second) { throw new Error(`${errorText(first)} / ${errorText(second)}`); }
        }
      }
      return this._send(content, target, false);
    },
    async _send(content, target, single) {
      // balasan-kutip hanya untuk thread asal; pesan ke thread lain (mis. DM dari grup) dikirim biasa
      const sameThread = String(target) === String(threadID);
      const quoteId = sameThread ? messageID : undefined;
      const dm = privateChat && sameThread;
      if (typeof content === "string") {
        return sendFbPayload(api, content, target, quoteId, single, dm);
      }
      if (content && typeof content === "object") {
        const caption = content.caption || content.text || "";
        let att = null;
        try {
          if (content.image || content.sticker) {
            let buf = await mediaToBuffer(content.image || content.sticker);
            let ext = extOf(content.mimetype, "png");
            const conv = await webpToPng(buf);
            if (conv.ext) { buf = conv.buf; ext = conv.ext; }
            if (buf?.length) att = await bufferToAttachment(buf, ext === "webp" ? "png" : ext);
          } else if (content.video) {
            const buf = await mediaToBuffer(content.video);
            if (buf?.length) att = await bufferToAttachment(buf, extOf(content.mimetype, "mp4"));
          } else if (content.audio) {
            const buf = await mediaToBuffer(content.audio);
            const srcName = typeof content.audio === "string" ? content.audio : content.audio?.url || "";
            if (buf?.length) att = await bufferToAttachment(buf, extOf(content.mimetype, "mp3", srcName));
          } else if (content.document) {
            const buf = await mediaToBuffer(content.document);
            if (buf?.length) att = await bufferToAttachment(buf, extOf(content.mimetype, "bin", content.fileName), content.fileName);
          }
        } catch (error) {
          log.warn(`[FB] Siapkan media gagal: ${errorText(error)}`);
          if (!caption) throw error;
        }
        if (att) return sendFbPayload(api, { body: caption || "", attachment: att }, target, undefined, single, dm);
        if (caption) return sendFbPayload(api, String(caption), target, quoteId, single, dm);
      }
      return sendFbPayload(api, String(content || ""), target, quoteId, single, dm);
    },
    async reply(content) {
      return this.sendMessage(content, threadID);
    },
    async downloadMedia(envelope) {
      const url = envelope?.fbUrl;
      if (!url) throw new Error("Lampiran Facebook tidak tersedia untuk diunduh.");
      return mediaToBuffer(url);
    },
    async react(emoji) {
      try { await new Promise((ok) => api.setMessageReaction?.(emoji, messageID, () => ok(), true) ?? ok()); } catch { /* opsional */ }
    },
    async typing() {},
    async profilePictureUrl() {
      return null;
    },
    async getGroupMeta() {
      return null;
    },
    resolveNumber: async () => null,
  };
}

export async function handleFacebookMessage(api, event) {
  try {
    if (!event || event.senderID == null) return;
    const selfId = api.getCurrentUserID?.();
    if (selfId && String(event.senderID) === String(selfId)) return;

    // Abaikan event non-pesan / duplikat (kurangi noise API)
    if (event.type && !["message", "message_reply"].includes(event.type)) return;
    if (isDuplicateMessage(event.messageID)) return;

    const earlyThread = String(event.threadID || event.senderID);

    // Ambil teks dari beberapa field FCA (chat pribadi sering beda shape)
    const text = String(
      event.body
      || event.message
      || event.snippet
      || event.logMessageData?.untypedData?.source
      || ""
    ).trim();
    if (!text && !event.attachments?.length) return;

    const prefix = config.prefix;
    const michelleRest = text.startsWith(prefix) ? null : matchMichelleCall(text);
    const michelleBare = michelleRest !== null;
    const isCommand = text.startsWith(prefix) || michelleBare;
    // Batas kecepatan hanya untuk command; jawaban game, gambar setav, dll tidak boleh terbuang
    if (isCommand && !threadReady(earlyThread)) return;
    let body = "";
    if (michelleBare) {
      body = michelleBody(michelleRest);
    } else if (text.startsWith(prefix)) {
      body = text.slice(prefix.length).trim();
    }
    if (isCommand && !body) return;

    // Baca + pikir dulu (hanya untuk command / michelle) — pola manusia
    if (isCommand) {
      await humanThinkDelay(text);
      markThreadBusy(earlyThread);
    }

    const [rawName, ...args] = body ? body.split(/\s+/) : [];
    const commandName = rawName?.toLowerCase();

    const nomor = fbIdentity(event.senderID);
    if (!nomor) return;

    const nama = event.senderName || event.participantName || "FB User";
    const user = await usersData.getOrCreate(nomor, nama);
    // Simpan thread DM asli user agar bot bisa mengirim game/notifikasi ke DM dari grup
    const fbThread = classifyFbThread(event);
    if (fbThread.privateChat && fbThread.threadID) usersData.setDmThread(nomor, fbThread.threadID).catch(() => {});
    if (nama && nama !== "FB User" && (!user.nama || user.nama === "Unknown")) {
      await usersData.set(nomor, { nama }).catch(() => {});
    }

    // Thread Messenger (pribadi atau grup)
    const { threadID, senderID, isGroup, privateChat } = fbThread;

    // Database SAMA (wa_groups): groupID diberi prefix "fb:" agar tidak bentrok WA, gid AUTOINCREMENT lanjut
    const dbGroupId = `fb:${threadID}`;
    const groupName = event.threadName || event.logMessageName || event.threadID || "FB Group";
    const group = !privateChat
      ? await groupsData.getOrCreate(dbGroupId, groupName)
      : null;

    const roleLevel = getRoleLevel({ number: nomor, isGroupAdmin: false, config });
    const allow = shouldRespond({
      roleLevel,
      user,
      group,
      isGroup: !privateChat,
      botId: BOT_ID,
    });
    const registAttempt = !allow.ok && allow.reason === "group_other_bot" && roleLevel >= 2 && isCommand && isRegistCommand(commandName, args);
    if (!allow.ok && !registAttempt) {
      if (isCommand) {
        log.warn(`[FB] Command diabaikan (${allow.reason || "deny"}) dari ${nomor} · ${privateChat ? "pribadi" : dbGroupId}`);
      }
      return;
    }
    if (isCommand) {
      log.info(`[FB] Command "${commandName}" dari ${nomor} · ${privateChat ? "pribadi" : `grup ${dbGroupId} (GID ${group?.gid})`} · role ${roleLevel}`);
    }

    fbMarkRead(api, threadID);
    // Kirim pesan pakai threadID asli FB; event.chatJid untuk DB/regist pakai kunci fb:
    const botApi = createFbApi(api, threadID, event.messageID, privateChat);
    const chatJid = privateChat ? threadID : dbGroupId;

    const msgEvent = {
      message: event,
      chatJid,
      threadID,
      isGroup: !privateChat,
      senderNumber: nomor,
      senderName: nama,
      body: text,
      mentionNumbers: [],
      quotedNumber: null,
      targetNumber: null,
      groupMeta: group ? { id: dbGroupId, subject: group.groupName } : null,
      quotedMessageId: event.messageReply?.messageID || null,
      replyToBot: false,
      mediaMessage: fbMediaEnvelope(event.attachments, event.messageID),
      quotedMediaMessage: fbMediaEnvelope(event.messageReply?.attachments, event.messageReply?.messageID),
      platform: "facebook",
    };
    {
      // Mention dan balasan -> target (sama seperti WhatsApp)
      const mentions = Object.keys(event.mentions || {}).map((id) => fbIdentity(id)).filter(Boolean);
      const quoted = event.messageReply?.senderID ? fbIdentity(event.messageReply.senderID) : null;
      msgEvent.mentionNumbers = mentions;
      msgEvent.quotedNumber = quoted;
      msgEvent.targetNumber = mentions[0] || quoted || null;
    }

    // Sama seperti WA: ketik "1" / "1, 3, 5" tanpa prefix untuk lanjut task Pin/Pixiv/YTA
    if (!isCommand && (text || msgEvent.mediaMessage)) {
      for (const replyCommand of commandList) {
        const hasPending = replyCommand.hasPendingSelection || replyCommand.hasPendingReply;
        if (typeof hasPending !== "function") continue;
        if (!replyCommand.hasPendingSelection) continue;
        let pending = false;
        try {
          pending = hasPending.call(replyCommand, chatJid, nomor, msgEvent.quotedMessageId, text, msgEvent);
        } catch (error) {
          log.error(`[FB] Cek pending ${replyCommand.config?.name}: ${errorText(error)}`);
        }
        if (!pending) continue;
        try {
          msgEvent.replyToBot = true;
          if (typeof replyCommand.onReply === "function") {
            const handled = await replyCommand.onReply({
              api: botApi, event: msgEvent, text, quotedMessageId: msgEvent.quotedMessageId,
              usersData, groupsData, prefix, commandName: replyCommand.config.name,
            });
            if (handled !== false) {
              // Sama seperti WhatsApp: task hanya dihapus untuk command bertask (game memegang task sendiri)
              if (replyCommand.config?.task) await usersData.clearTask(nomor).catch(() => {});
              return;
            }
          }
        } catch (error) {
          log.error(`[FB] Error pending ${replyCommand.config?.name}: ${errorText(error)}`);
          await botApi.reply(` Error ${replyCommand.config?.name}: ${errorText(error)}`).catch(() => {});
          return;
        }
      }
    }

    if (!isCommand) {
      if (text) await grantMessageExp(botApi, nomor);
      if (text) { try { await usersData.incTotalChat(nomor); } catch { /* ignore */ } }
      return;
    }

    const command = commands.get(commandName);
    if (!command) return;
    const cfg = command.config;
    if (!hasPermission(roleLevel, cfg.role)) {
      await botApi.reply(` Command ini khusus *${ROLE_NAMES[cfg.role] || "role " + cfg.role}* (role ${cfg.role}).`);
      return;
    }
    // Perintah khusus grup (gacha, memulai minigame); subcommand di dmSubs boleh di chat pribadi
    if (cfg.groupOnly && !msgEvent.isGroup && !(cfg.dmSubs || []).includes(String(args[0] || "").toLowerCase())) {
      await botApi.reply("Perintah ini tidak dapat dilakukan dalam private chat");
      return;
    }
    if (cfg.task) {
      const fresh = await usersData.get(nomor);
      if (fresh?.task && fresh.task !== cfg.task) {
        await botApi.reply(
          `⏳ Kamu masih dalam task: *${fresh.task}*.\nSelesaikan pilihan nomornya atau ketik *${prefix}cancel* untuk membatalkan.`,
        );
        return;
      }
    }

    const cdKey = `${cfg.name}:${nomor}`;
    if (roleLevel < 2 && cfg.cooldown > 0) {
      const last = cooldowns.get(cdKey) || 0;
      const left = last + cfg.cooldown * 1000 - Date.now();
      if (left > 0) {
        await botApi.reply(`⏳ Tunggu *${Math.ceil(left / 1000)} detik* lagi untuk memakai *${prefix}${cfg.name}*.`);
        return;
      }
    }

    let charged = 0;
    if (cfg.price > 0) {
      const before = await usersData.get(nomor);
      const bill = chargeFor(cfg.price, before?.money ?? user.money ?? 0);
      try {
        const updatedUser = await usersData.subtractMoney(nomor, bill.total);
        Object.assign(user, updatedUser);
        charged = bill.total;
      } catch (error) {
        if (error.code !== "INSUFFICIENT_FUNDS") throw error;
        const current = await usersData.get(nomor);
        await botApi.reply(
          ` Saldo kamu kurang. Harga *${prefix}${cfg.name}*: ${chargeText(bill)} • Saldo: ${(current?.money ?? 0).toLocaleString("id-ID")}`,
        );
        return;
      }
    }
    cooldowns.set(cdKey, Date.now());

    log.cmd(`[FB] User #${user.userID} (${user.nama}) → ${prefix}${cfg.name}`);
    state.stats.commands++;
    bus.emit("stats", state.stats);

    try {
      if (cfg.task) {
        await usersData.setTask(nomor, cfg.task);
        user.task = cfg.task;
      }
      await command.onStart({
        api: botApi,
        event: msgEvent,
        message: event,
        args,
        usersData,
        groupsData,
        threadsData: groupsData,
        user,
        group,
        role: roleLevel,
        config,
        prefix,
        commandName: cfg.name,
        commands: commandList,
        utils: {
          normalizeNumber,
          maskNumber,
          numberToJid: (n) => n,
          ROLE_NAMES,
          uptime: () => Date.now() - state.startedAt,
        },
      });
      await grantExp(botApi, nomor, EXP_PER_COMMAND);
      try { await usersData.incTotalCommand(nomor); } catch { /* ignore */ }
    } catch (error) {
      state.stats.errors++;
      if (charged) await usersData.addMoney(nomor, charged);
      const detail = errorText(error);
      log.error(`[FB] Error command ${cfg.name}: ${detail}`);
      await botApi.reply(` Error ${cfg.name}: ${detail}`).catch(() => {});
    }
  } catch (error) {
    log.error(`[FB] Handler: ${errorText(error)}`);
  }
}

function loadAppState() {
  if (!fs.existsSync(COOKIE_PATH)) {
    log.warn(`[FB] Tidak ada ${COOKIE_PATH} — isi appstate FCA untuk mengaktifkan Messenger`);
    return null;
  }
  try {
    const data = JSON.parse(fs.readFileSync(COOKIE_PATH, "utf8"));
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.appState)) return data.appState;
    if (data && Array.isArray(data.cookies)) return data.cookies;
    log.warn("[FB] cookieFB.json harus array appstate FCA");
    return null;
  } catch (error) {
    log.error(`[FB] Baca cookie gagal: ${errorText(error)}`);
    return null;
  }
}

let lastSavedSig = "";
/**
 * Simpan appstate terbaru dari sesi yang berjalan (Facebook memutar cookie di sesi aktif; file lama bisa
 * dianggap kedaluwarsa saat restart berikutnya = "keluar sendiri"). Hanya menulis bila isinya berubah.
 */
export function saveFacebookSession(reason = "berkala") {
  try {
    const api = apiFB;
    const st = typeof api?.getAppState === "function" ? api.getAppState() : null;
    if (!Array.isArray(st) || !st.some((c) => (c.key || c.name) === "c_user") || !st.some((c) => (c.key || c.name) === "xs")) return false;
    const sig = st.map((c) => `${c.key || c.name}=${c.value}`).sort().join(";");
    if (sig === lastSavedSig) return false;
    if (!fs.existsSync(COOKIE_PATH + ".bak") && fs.existsSync(COOKIE_PATH)) fs.copyFileSync(COOKIE_PATH, COOKIE_PATH + ".bak");
    saveAppState(st);
    lastSavedSig = sig;
    log.info(`[FB] Cookie sesi diperbarui di disk (${reason})`);
    return true;
  } catch { return false; }
}

function saveAppState(appState) {
  try {
    fs.writeFileSync(COOKIE_PATH, JSON.stringify(appState, null, 2));
  } catch (error) {
    log.warn(`[FB] Simpan cookie gagal: ${errorText(error)}`);
  }
}

let exitHookSet = false;
export async function startFacebook() {
  if (stopping) return null;
  if (!exitHookSet) { exitHookSet = true; process.on("exit", () => saveFacebookSession("proses berhenti")); } // cookie terbaru ikut tersimpan saat Restart
  const appState = loadAppState();
  if (!appState) return null;
  if (!Array.isArray(appState) || appState.length === 0) {
    log.warn("[FB] cookieFB.json kosong — isi appstate (array cookie) lalu restart");
    return null;
  }

  // Normalisasi cookie: name/key + value
  const normalized = appState.map((c) => {
    if (!c || typeof c !== "object") return null;
    const name = c.name || c.key;
    const value = c.value;
    if (!name || value == null) return null;
    return {
      key: String(name),
      name: String(name),
      value: String(value),
      domain: c.domain || ".facebook.com",
      path: c.path || "/",
      ...(c.expires != null ? { expires: c.expires } : {}),
    };
  }).filter(Boolean);

  if (!normalized.length) {
    log.error("[FB] Tidak ada cookie valid di cookieFB.json (butuh name/key + value)");
    return null;
  }
  log.info(`[FB] Memuat ${normalized.length} cookie dari cookieFB.json… UA=${config.facebook?.userAgent ? "config.json" : "bawaan paket"} proxy=${fbProxyUrl() ? "aktif" : "tidak"}`);

  let loginFn;
  try {
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    const candidates = ["ws3-fca", "fca-unofficial", "facebook-chat-api"];
    let mod = null;
    let used = null;
    for (const name of candidates) {
      try {
        mod = require(name);
        used = name;
        break;
      } catch {
        /* coba paket berikutnya */
      }
    }
    if (!mod) {
      for (const name of candidates) {
        try {
          mod = await import(name);
          used = name;
          break;
        } catch {
          /* next */
        }
      }
    }
    if (!mod) {
      log.error("[FB] Tidak ada paket FCA. Jalankan: npm install ws3-fca@3.5.2");
      return null;
    }

    const pool = [
      mod,
      mod.default,
      mod.login,
      mod.default?.login,
      mod.default?.default,
      mod.default?.default?.login,
    ];
    loginFn = pool.find((x) => typeof x === "function") || null;
    if (!loginFn) {
      const keys = typeof mod === "object" && mod ? Object.keys(mod).join(", ") : String(typeof mod);
      log.error(`[FB] Paket ${used} tidak punya fungsi login (keys: ${keys}). Reinstall: npm install ws3-fca@3.5.2`);
      return null;
    }
    log.info(`[FB] Memakai paket ${used} (login OK)`);
  } catch (error) {
    log.error(`[FB] Modul login gagal dimuat: ${errorText(error)}`);
    return null;
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const timer = setTimeout(() => {
      log.error("[FB] Login timeout 60s — cookie mungkin kedaluwarsa atau FB memblokir");
      done(null);
    }, 60_000);
    timer.unref?.();

    const onLogin = (err, api) => {
      clearTimeout(timer);
      if (err || !api) {
        const msg = errorText(err || "api null");
        log.error(`[FB] Login gagal: ${msg}`);
        if (/checkpoint|login.?approval|verify|suspended|blocked/i.test(msg)) {
          log.warn("[FB] Akun perlu verifikasi di browser Facebook, lalu export cookie lagi.");
        }
        done(null);
        return;
      }

      apiFB = api;
      // Cookie TIDAK ditimpa saat login (terlihat mencurigakan). Simpan hasil refresh setelah sesi stabil,
      // lalu berkala (30 menit, hanya bila berubah) dan saat bot berhenti dengan rapi.
      const afterMs = Math.max(1, Number(config.facebook?.saveCookieAfterMin) || 10) * 60_000;
      setTimeout(() => {
        saveFacebookSession("setelah sesi stabil");
        setInterval(() => saveFacebookSession("berkala"), 30 * 60_000).unref?.();
      }, afterMs).unref?.();

      try {
        if (typeof api.setOptions === "function") {
          api.setOptions(safeFbOptions());
        }
      } catch {
        /* ignore */
      }

      const uid = typeof api.getCurrentUserID === "function" ? api.getCurrentUserID() : (api.ctx?.userID || "?");
      log.success(`[FB] Messenger online (uid ${uid}) · safe=${SAFE_MODE ? "strict" : "normal"} · tanpa batas jumlah chat`);
      state.facebook = { online: true, userID: uid };
      bus.emit("status", { facebook: true });

      // Listener MQTT dengan pemulihan sendiri. ws3-fca tidak mencoba lagi bila pengambilan sequence ID gagal
      // (mqtt.end() lalu menyerah), sehingga bot tampak "keluar sendiri" sampai restart. Di sini dipulihkan
      // dengan jeda bertahap (1, 3, 10, 30, 60 menit) agar Facebook tidak ditekan; jumlah chat tidak dibatasi.
      let emitter = null;
      let resumeTimer = null;
      let resumeStep = 0;
      let errCount = 0;
      const RESUME_MIN = [1, 3, 10, 30, 60];
      const authLike = (m) => /invalid appstate|not logged in|checkpoint|login.?approval|suspended|blocked/i.test(m);

      const startListener = () => {
        try { emitter?.stop?.(); } catch { /* abaikan */ }
        emitter = null;
        let started;
        try { started = typeof api.listenMqtt === "function" ? api.listenMqtt(onEvent) : typeof api.listen === "function" ? api.listen(onEvent) : null; }
        catch (error) { log.error(`[FB] Gagal start listener: ${errorText(error)}`); scheduleResume("gagal start"); return; }
        if (!started) { log.warn("[FB] Tidak ada listenMqtt/listen — pesan masuk tidak akan diterima"); return; }
        Promise.resolve(started).then((em) => { emitter = em; log.info("[FB] Listener aktif"); }).catch((error) => {
          log.error(`[FB] Listener gagal: ${errorText(error)}`); scheduleResume("listener gagal");
        });
      };

      const scheduleResume = (why) => {
        if (stopping || resumeTimer) return;
        const min = RESUME_MIN[Math.min(resumeStep, RESUME_MIN.length - 1)];
        resumeStep++;
        log.warn(`[FB] Koneksi Messenger terputus (${why}); mencoba tersambung lagi dalam ${min} menit`);
        resumeTimer = setTimeout(() => { resumeTimer = null; errCount = 0; startListener(); }, min * 60_000);
        resumeTimer.unref?.();
      };

      const onEvent = (error, event) => {
        if (error) {
          errCount++;
          const msg = errorText(error);
          const detail = error?.originalError ? `${msg} | ${errorText(error.originalError)}` : msg;
          // Log tidak berulang-ulang: kesalahan pertama dan tiap kelipatan 10.
          if (errCount === 1 || errCount % 10 === 0) log.error(`[FB] listen: ${detail}${errCount > 1 ? ` (kejadian ke-${errCount})` : ""}`);
          if (authLike(detail)) log.warn("[FB] Sesi ditolak Facebook (cookie kedaluwarsa atau perlu verifikasi di browser). Ekspor cookie baru ke cookieFB.json bila terus berulang.");
          state.facebook = { online: false, userID: uid };
          bus.emit("status", { facebook: false });
          scheduleResume(authLike(detail) ? "sesi ditolak" : "kesalahan koneksi");
          return;
        }
        if (!event) return;
        if (resumeStep || errCount) {
          resumeStep = 0; errCount = 0;
          state.facebook = { online: true, userID: uid };
          bus.emit("status", { facebook: true });
          log.success("[FB] Koneksi Messenger pulih");
        }
        if (event.type === "message" || event.type === "message_reply") {
          handleFacebookMessage(api, event).catch((e) => log.error(`[FB] ${errorText(e)}`));
        }
      };

      const range = Array.isArray(config.facebook?.startDelaySec) ? config.facebook.startDelaySec : [20, 60];
      const delayMs = rand(Math.max(0, Number(range[0]) || 0), Math.max(0, Number(range[1]) || 0)) * 1000;
      log.info(`[FB] Listener dimulai dalam ${Math.round(delayMs / 1000)} detik (jeda anti-deteksi)`);
      setTimeout(startListener, delayMs).unref?.();

      done(api);
    };

    try {
      // ws3-fca: login(credentials, options?, callback)
      // fca-unofficial: sama
      const creds = { appState: normalized };
      const opts = safeFbOptions();
      try {
        const px = opts.proxy ? new URL(opts.proxy) : null;
        log.info(`[FB] User-Agent: ${opts.userAgent || "(bawaan paket)"} | Proxy: ${px ? `${px.hostname}:${px.port}` : "tanpa proxy"} (hanya untuk Facebook)`);
      } catch { /* proxy tidak valid dicatat oleh paket FCA */ }
      if (loginFn.length >= 3) {
        loginFn(creds, opts, onLogin);
      } else {
        // beberapa versi: login(creds, callback) — options diabaikan
        try {
          const ret = loginFn(creds, opts, onLogin);
          // jika async tanpa callback
          if (ret && typeof ret.then === "function") {
            ret.then((api) => onLogin(null, api)).catch((err) => onLogin(err));
          }
        } catch (error) {
          // fallback 2-arg
          try {
            loginFn(creds, onLogin);
          } catch (error2) {
            clearTimeout(timer);
            log.error(`[FB] Exception login: ${errorText(error2)}`);
            done(null);
          }
        }
      }
    } catch (error) {
      clearTimeout(timer);
      log.error(`[FB] Exception: ${errorText(error)}`);
      done(null);
    }
  });
}

export function getFacebookApi() {
  return apiFB;
}

export function stopFacebook() {
  stopping = true;
  // Jangan logout: logout menghapus sesi di server Facebook, sehingga cookie tersimpan tidak berlaku lagi.
  saveFacebookSession("berhenti");
  apiFB = null;
}

// Dipakai pengujian
export { sendFbPayload as __sendFbPayload };
