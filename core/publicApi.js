/**
 * API publik untuk /dashboard/users (tanpa login): Whois, cari & putar/unduh musik YouTube.
 * Semua rute dibatasi per IP, tidak membuka data sensitif (nomor telepon tidak pernah dikirim).
 */
import { createRequire } from "node:module";
import { config } from "./config.js";
import { usersData } from "./database.js";
import { normalizeNumber } from "./number.js";

const require = createRequire(import.meta.url);
const { renderStatusImage } = require("../cmds/lib/user-status.js");
const yt = require("../cmds/lib/ytWeb.cjs");

export const WA_GROUP_URL = "https://chat.whatsapp.com/L70PXRjjv7rJOhUWlkqo8O";

const buckets = new Map(); // "name|ip" -> number[]
function limit(name, max, windowMs) {
  return (req, res, next) => {
    const key = `${name}|${req.ip}`;
    const now = Date.now();
    const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
      return res.status(429).json({ error: "Terlalu banyak permintaan. Coba lagi sebentar." });
    }
    list.push(now);
    buckets.set(key, list);
    if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.some((t) => now - t < windowMs)) buckets.delete(k);
    next();
  };
}

const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    const status = Number(error?.status) || 500;
    const msg = status === 500 ? "Terjadi kesalahan pada server. Coba lagi nanti." : error.message;
    if (status === 500) console.error(`[public] ${req.path}: ${error?.message || error}`);
    if (!res.headersSent) res.status(status).json({ error: msg });
  }
};

export function mountPublicApi(app) {
  app.get("/api/public/info", (_req, res) => res.json({ ok: true, whatsappGroup: WA_GROUP_URL }));

  app.get("/api/public/whois", limit("whois", 20, 60_000), wrap(async (req, res) => {
    const q = String(req.query.q || "").trim().replace(/^[#@]/, "");
    if (!/^[A-Za-z0-9]{1,9}$/.test(q)) return res.status(400).json({ error: "Masukkan ID (angka) atau vanity (2-8 huruf/angka)." });
    const user = await usersData.getByID(q);
    if (!user) return res.status(404).json({ error: `User ${q} tidak ditemukan.` });
    const image = await renderStatusImage({ api: null, user, title: "WHOIS", config, utils: { normalizeNumber }, platform: "web" });
    res.setHeader("Cache-Control", "no-store");
    res.type("png").send(image);
  }));

  app.get("/api/public/music/search", limit("msearch", 30, 60_000), wrap(async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.status(400).json({ error: "Ketik judul lagu atau tempel link YouTube." });
    let results;
    try { results = await yt.search(q); } catch { return res.status(502).json({ error: "Pencarian YouTube gagal. Coba lagi nanti." }); }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, results });
  }));

  // Menyiapkan audio (bisa memakan waktu); setelah siap, file diambil lewat /file/:id.
  app.post("/api/public/music/prepare/:id", limit("mprep", 8, 10 * 60_000), wrap(async (req, res) => {
    let meta;
    try { meta = await yt.prepare(req.params.id); } catch (error) {
      if (error.status) throw error;
      console.error(`[public] music prepare: ${String(error?.message || error).replace(/https?:\/\/\S+/g, "[url]").slice(0, 300)}`);
      throw Object.assign(new Error("Gagal menyiapkan lagu. Video mungkin dibatasi atau terlalu panjang."), { status: 502 });
    }
    res.json({ ok: true, title: meta.title, duration: meta.duration, ext: meta.ext });
  }));

  app.get("/api/public/music/file/:id", limit("mfile", 60, 10 * 60_000), (req, res) => {
    const meta = yt.isId(req.params.id) ? yt.getCached(req.params.id) : null;
    if (!meta) return res.status(404).json({ error: "Lagu belum disiapkan atau sudah kedaluwarsa. Putar ulang." });
    const safe = meta.title.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 80) || "musik";
    res.type(meta.ext === "mp3" ? "audio/mpeg" : meta.ext === "webm" ? "audio/webm" : "audio/mp4");
    res.setHeader("Cache-Control", "no-store");
    if (req.query.dl) res.setHeader("Content-Disposition", `attachment; filename="music.${meta.ext}"; filename*=UTF-8''${encodeURIComponent(`${safe}.${meta.ext}`)}`);
    res.sendFile(meta.file, { acceptRanges: true }, (err) => { if (err && !res.headersSent) res.status(404).json({ error: "File tidak tersedia." }); });
  });
}
