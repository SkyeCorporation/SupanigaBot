/**
 * Akun dashboard users: tautkan WhatsApp (kode verifikasi + password dikirim lewat bot acak yang tersambung),
 * login ID/Vanity + password, sesi cookie, dan status live. Password hanya disimpan sebagai hash scrypt.
 */
import crypto from "node:crypto";
import { usersData, webSessionData } from "./database.js";
import { numberToJid } from "./number.js";
import { getSocket } from "./bot.js";
import { state } from "./state.js";
import { connectedWaPersonas, sendWaViaPersona } from "./personality.js";
import { log } from "./logger.js";

export const USER_COOKIE = "sp_user";
const SESSION_MS = 7 * 24 * 3600 * 1000;
const LINK_TTL_MS = 5 * 60 * 1000;
const MAX_CODE_TRIES = 5;
const MAX_SESSIONS_PER_USER = 5;

const links = new Map(); // linkId -> { userID, nomor, codeHash, exp, tries, host }
const hits = new Map(); // "name|key" -> number[]

const tokenHash = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
setInterval(() => { try { webSessionData.prune(); } catch { /* database belum siap */ } }, 3600_000).unref();

export function platformOf(user) { return /^fb\d/i.test(user?.nomor || "") ? "facebook" : "whatsapp"; }
export function maskNumber(n) { const s = String(n); return s.length <= 6 ? s : `${s.slice(0, 4)}${"x".repeat(s.length - 7)}${s.slice(-3)}`; }

/** Batas per kunci: true bila masih boleh. */
export function allow(name, key, max, windowMs) {
  const now = Date.now(), id = `${name}|${key}`;
  const list = (hits.get(id) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) { hits.set(id, list); return false; }
  list.push(now); hits.set(id, list);
  if (hits.size > 8000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}

const hash = (value, salt = crypto.randomBytes(16)) => `scrypt$${salt.toString("hex")}$${crypto.scryptSync(value, salt, 32).toString("hex")}`;
function verifyHash(value, stored) {
  const [kind, saltHex, hashHex] = String(stored || "").split("$");
  if (kind !== "scrypt" || !saltHex || !hashHex) return false;
  const got = crypto.scryptSync(value, Buffer.from(saltHex, "hex"), 32);
  const want = Buffer.from(hashHex, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const sha = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");

const PASS_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function makePassword() {
  const pick = (n) => Array.from(crypto.randomBytes(n), (b) => PASS_ALPHABET[b % PASS_ALPHABET.length]).join("");
  return `${pick(5)}-${pick(5)}`;
}

/** Kirim teks WhatsApp lewat salah satu bot yang tersambung (acak, lalu coba berikutnya bila gagal). */
let senderOverride = null;
/** Hanya untuk pengujian: ganti pengirim WhatsApp. */
export function __setSender(fn) { senderOverride = fn; }

export async function sendViaRandomBot(nomor, text) {
  if (senderOverride) return senderOverride(nomor, text);
  const jid = numberToJid(nomor);
  if (!jid) return false;
  const bots = [];
  if (state.status === "connected" && getSocket()) bots.push({ main: true });
  for (const id of connectedWaPersonas()) bots.push({ id });
  for (let i = bots.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [bots[i], bots[j]] = [bots[j], bots[i]]; }
  for (const bot of bots) {
    try {
      if (bot.main) { await getSocket().sendMessage(jid, { text }); return true; }
      if (await sendWaViaPersona(bot.id, jid, text)) return true;
    } catch { /* coba bot berikutnya */ }
  }
  return false;
}

export class AuthError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export async function lookup(ref) {
  const text = String(ref || "").trim().replace(/^[#@]/, "");
  if (!/^[A-Za-z0-9]{1,16}$/.test(text)) throw new AuthError("Masukkan ID (angka) atau vanity.");
  const user = await usersData.getByID(text);
  if (!user) throw new AuthError("User tidak ditemukan.", 404);
  return user;
}

/** Langkah 1: deteksi platform. */
export async function detect(ref) {
  const user = await lookup(ref);
  const platform = platformOf(user);
  return {
    id: user.userID, name: user.nama, vanity: user.vanity, platform,
    phone: platform === "whatsapp" ? maskNumber(user.nomor) : null,
    linked: !!usersData.webPassHash(user.userID),
    supported: platform === "whatsapp",
  };
}

/** Langkah 2: kirim kode verifikasi ke chat WhatsApp pemilik ID. */
export async function startLink(ref, host) {
  const user = await lookup(ref);
  if (platformOf(user) !== "whatsapp") throw new AuthError("Akun Facebook belum dapat ditautkan lewat WhatsApp.", 400);
  if (!allow("link-user", user.userID, 3, 10 * 60_000)) throw new AuthError("Kode untuk akun ini sudah diminta berkali-kali. Coba lagi dalam beberapa menit.", 429);
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const linkId = crypto.randomBytes(16).toString("hex");
  const text = `# Tautkan Dashboard\n\nKode verifikasi: *${code}*\nBerlaku 5 menit. Masukkan kode ini di halaman dashboard.\n\nAbaikan pesan ini bila kamu tidak memintanya, dan jangan bagikan kode ke siapa pun.`;
  if (!(await sendViaRandomBot(user.nomor, text))) throw new AuthError("Tidak ada bot WhatsApp yang tersambung atau pesan gagal terkirim. Coba lagi nanti.", 503);
  links.set(linkId, { userID: user.userID, nomor: user.nomor, codeHash: sha(`${linkId}:${code}`), exp: Date.now() + LINK_TTL_MS, tries: 0, host });
  if (links.size > 2000) for (const [k, v] of links) if (v.exp < Date.now()) links.delete(k);
  return { linkId, phone: maskNumber(user.nomor), expiresIn: LINK_TTL_MS / 1000 };
}

/** Langkah 3: cek kode, buat password acak, kirim ke chat. */
export async function verifyLink(linkId, codeInput) {
  const link = links.get(String(linkId || ""));
  if (!link || link.exp < Date.now()) { links.delete(String(linkId || "")); throw new AuthError("Kode kedaluwarsa. Minta kode baru.", 410); }
  const code = String(codeInput || "").replace(/\D/g, "");
  if (code.length !== 6) throw new AuthError("Kode terdiri dari 6 digit.");
  link.tries += 1;
  const ok = crypto.timingSafeEqual(Buffer.from(sha(`${linkId}:${code}`)), Buffer.from(link.codeHash));
  if (!ok) {
    if (link.tries >= MAX_CODE_TRIES) { links.delete(linkId); throw new AuthError("Terlalu banyak kode salah. Minta kode baru.", 429); }
    throw new AuthError(`Kode salah. Sisa percobaan ${MAX_CODE_TRIES - link.tries}.`);
  }
  const user = await usersData.getByID(String(link.userID));
  if (!user) { links.delete(linkId); throw new AuthError("User tidak ditemukan.", 404); }
  const password = makePassword();
  const label = user.vanity ? `@${user.vanity}` : `#${user.userID}`;
  const text = `# Akun Dashboard\n\nID: *${label}*\nPassword: *${password}*\n\nMasuk di halaman dashboard users memakai ID atau vanity dan password ini. Simpan dan jangan bagikan ke siapa pun.`;
  if (!(await sendViaRandomBot(user.nomor, text))) throw new AuthError("Kode benar, tetapi password gagal dikirim. Coba lagi sebentar.", 503);
  usersData.setWebPass(user.userID, hash(password));
  links.delete(linkId);
  webSessionData.deleteUser(user.userID); // sesi lama dicabut saat password diganti
  log.info(`Dashboard users: akun #${user.userID} ditautkan.`);
  return { id: user.userID, label };
}

export async function login(ref, password, meta = {}) {
  const user = await lookup(ref).catch(() => null);
  const stored = user ? usersData.webPassHash(user.userID) : null;
  // Selalu jalankan hash agar waktu respons tidak membocorkan keberadaan akun.
  const ok = verifyHash(String(password || "").trim(), stored || hash("dummy", Buffer.alloc(16)));
  if (!user || !stored || !ok) throw new AuthError("ID/Vanity atau password salah. Belum punya password? Tautkan WhatsApp dulu.", 401);
  const token = crypto.randomBytes(32).toString("hex");
  webSessionData.create({ tokenHash: tokenHash(token), userID: user.userID, ttlMs: SESSION_MS, ip: meta.ip, ua: meta.ua });
  webSessionData.trim(user.userID, MAX_SESSIONS_PER_USER);
  return { token, user };
}

export function logoutToken(token) { webSessionData.delete(tokenHash(token)); }
/** Keluar dari semua perangkat (opsional: kecuali sesi saat ini). */
export function logoutAll(userID, exceptToken = null) { return webSessionData.deleteUser(userID, exceptToken ? tokenHash(exceptToken) : null); }

export function sessionOf(req) {
  const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${USER_COOKIE}=([a-f0-9]{64})`));
  const token = m?.[1];
  if (!token) return null;
  const row = webSessionData.get(tokenHash(token));
  return row ? { token, userID: row.userID, hash: row.tokenHash } : null;
}

export function sessionList(userID, currentToken) {
  const cur = currentToken ? tokenHash(currentToken) : null;
  const short = (ua) => { const s = String(ua || ""); const b = /(Edg|Chrome|Firefox|Safari)\//.exec(s)?.[1] || "Browser"; const o = /(Windows|Android|iPhone|iPad|Mac OS X|Linux)/.exec(s)?.[1] || ""; return `${b === "Edg" ? "Edge" : b}${o ? ` di ${o === "Mac OS X" ? "macOS" : o}` : ""}`; };
  return webSessionData.listUser(userID).map((r) => ({ device: short(r.ua), createdAt: r.createdAt, lastSeen: r.lastSeen, current: r.tokenHash === cur }));
}

/** Data live yang aman dikirim ke pemiliknya (tanpa nomor telepon penuh). */
export function liveView(user) {
  return {
    id: user.userID, name: user.nama, vanity: user.vanity, platform: platformOf(user),
    level: user.level, exp: user.exp, expToNext: user.expToNext, money: user.money,
    totalChat: user.totalChat, totalCommand: user.totalCommand, race: user.race,
    achievements: user.achievements.length, warns: user.warns,
    banned: user.status.banned, bannedReason: user.status.bannedReason,
  };
}
