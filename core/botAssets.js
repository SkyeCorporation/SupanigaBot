/**
 * Aset per bot yang bisa diatur dari dashboard: cookie Facebook (cookieFB.json) dan stiker ekspresi.
 * Michelle = bot utama (cookieFB.json di akar, stiker di akar expressionAI/).
 * Personality Bot = personalities/<id>/cookieFB.json dan expressionAI/<NamaBot>/.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT, PERSONALITIES_DIR } from "./paths.js";
import { personalityData } from "./database.js";
import { parseCookie } from "./personality.js";

export const EXPRESSION_ROOT = path.join(ROOT, "expressionAI");
export const MAX_STICKER_BYTES = 4 * 1024 * 1024;
const MAX_STICKERS = 80;

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");

function botRow(id) {
  const key = String(id || "");
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(key)) return null;
  return personalityData.get(key) || (key === "michelle" ? { id: "michelle", name: "Michelle", builtin: 1 } : null);
}

export function cookiePathFor(row) {
  return row.builtin ? path.join(ROOT, "cookieFB.json") : path.join(PERSONALITIES_DIR, row.id, "cookieFB.json");
}

/** Folder stiker bot. create=true membuat folder bernama bot bila belum ada. Michelle: akar expressionAI. */
export function stickerDirFor(row, { create = false } = {}) {
  if (row.builtin) {
    if (create) fs.mkdirSync(EXPRESSION_ROOT, { recursive: true });
    return EXPRESSION_ROOT;
  }
  const want = new Set([norm(row.name), norm(row.id)].filter(Boolean));
  try {
    const hit = fs.readdirSync(EXPRESSION_ROOT, { withFileTypes: true }).find((e) => e.isDirectory() && want.has(norm(e.name)));
    if (hit) return path.join(EXPRESSION_ROOT, hit.name);
  } catch { /* belum ada */ }
  if (!create) return null;
  const dir = path.join(EXPRESSION_ROOT, String(row.name).replace(/[^A-Za-z0-9 _-]/g, "").trim() || row.id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function stickerName(value) {
  const base = String(value || "").normalize("NFKD").toLowerCase().replace(/\.[a-z0-9]+$/i, "").replace(/[^a-z0-9 _-]/g, "").replace(/\s+/g, " ").trim().slice(0, 32);
  return base.length >= 1 ? base : null;
}

export function imageKind(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  return null;
}

export function listBots() {
  const rows = personalityData.list();
  return rows.map((row) => {
    const info = cookieInfo(row);
    return { id: row.id, name: row.name, builtin: !!row.builtin, cookie: info, stickers: listStickers(row).length };
  });
}

export function cookieInfo(row) {
  const file = cookiePathFor(row);
  try {
    const st = fs.statSync(file);
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const list = Array.isArray(data) ? data : Array.isArray(data?.appState) ? data.appState : Array.isArray(data?.cookies) ? data.cookies : [];
    const names = new Set(list.map((c) => c?.key || c?.name));
    return { exists: true, count: list.length, valid: names.has("c_user") && names.has("xs"), updatedAt: st.mtime.toISOString() };
  } catch {
    return { exists: fs.existsSync(file), count: 0, valid: false, updatedAt: null };
  }
}

export function readCookie(id) {
  const row = botRow(id);
  if (!row) return { ok: false, status: 404, error: "Bot tidak ditemukan." };
  try {
    const raw = fs.readFileSync(cookiePathFor(row), "utf8");
    return { ok: true, cookie: raw, info: cookieInfo(row) };
  } catch {
    return { ok: true, cookie: "", info: cookieInfo(row) };
  }
}

export function writeCookie(id, value) {
  const row = botRow(id);
  if (!row) return { ok: false, status: 404, error: "Bot tidak ditemukan." };
  const raw = String(value ?? "");
  if (raw.length > 400_000) return { ok: false, status: 413, error: "Cookie terlalu besar." };
  const parsed = parseCookie(raw);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
  if (!parsed.value) return { ok: false, status: 400, error: "Cookie kosong. Tempel JSON appstate." };
  const file = cookiePathFor(row);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) { try { fs.copyFileSync(file, `${file}.bak`); } catch { /* abaikan */ } }
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(parsed.value, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, file);
  return { ok: true, row, info: cookieInfo(row) };
}

export function listStickers(row) {
  const dir = stickerDirFor(row);
  if (!dir) return [];
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && /\.(png|jpe?g)$/i.test(e.name))
      .map((e) => ({ name: path.parse(e.name).name, file: e.name, size: fs.statSync(path.join(dir, e.name)).size }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch { return []; }
}

export function stickersOf(id) {
  const row = botRow(id);
  if (!row) return { ok: false, status: 404, error: "Bot tidak ditemukan." };
  return { ok: true, items: listStickers(row) };
}

export function stickerFile(id, name) {
  const row = botRow(id);
  if (!row) return null;
  const hit = listStickers(row).find((s) => s.file === String(name));
  const dir = stickerDirFor(row);
  return hit && dir ? { file: path.join(dir, hit.file), kind: /\.png$/i.test(hit.file) ? "image/png" : "image/jpeg" } : null;
}

export function saveSticker(id, rawName, buffer) {
  const row = botRow(id);
  if (!row) return { ok: false, status: 404, error: "Bot tidak ditemukan." };
  const name = stickerName(rawName);
  if (!name) return { ok: false, status: 400, error: "Nama ekspresi tidak valid (huruf, angka, spasi, _ dan -)." };
  if (!Buffer.isBuffer(buffer) || !buffer.length) return { ok: false, status: 400, error: "Gambar kosong." };
  if (buffer.length > MAX_STICKER_BYTES) return { ok: false, status: 413, error: "Gambar maksimal 4 MB." };
  const kind = imageKind(buffer);
  if (!kind) return { ok: false, status: 400, error: "Format harus PNG atau JPG." };
  const dir = stickerDirFor(row, { create: true });
  const existing = listStickers(row);
  const same = existing.find((s) => s.name.toLowerCase() === name);
  if (!same && existing.length >= MAX_STICKERS) return { ok: false, status: 400, error: `Maksimal ${MAX_STICKERS} stiker per bot.` };
  if (same) { try { fs.unlinkSync(path.join(dir, same.file)); } catch { /* abaikan */ } }
  const file = `${name}.${kind === "png" ? "png" : "jpg"}`;
  fs.writeFileSync(path.join(dir, file), buffer);
  return { ok: true, name, file, replaced: !!same };
}

export function removeSticker(id, file) {
  const row = botRow(id);
  if (!row) return { ok: false, status: 404, error: "Bot tidak ditemukan." };
  const hit = listStickers(row).find((s) => s.file === String(file));
  if (!hit) return { ok: false, status: 404, error: "Stiker tidak ditemukan." };
  fs.unlinkSync(path.join(stickerDirFor(row), hit.file));
  return { ok: true };
}
