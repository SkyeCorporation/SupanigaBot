/**
 * Penyimpanan lokal Girls Frontline: katalog karakter (JSON) + semua gambar di disk server.
 * Lokasi: database/girlsfrontline/ (ikut aman saat "timpa semua kecuali database").
 * Setelah .girlsfrontline sync, pull/bulk tidak lagi bergantung pada API maupun unduhan gambar.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const BASE = process.env.GFL_API_BASE || "https://supaniga-streamdata.lovable.app";
const DIR = path.join(__dirname, "..", "..", "database", "girlsfrontline");

const CATALOG = path.join(DIR, "catalog.json");

const ASSET_ROOT = process.env.GFL_ASSETS_DIR || path.join(__dirname, "..", "..", "gachaData", "girlsfrontline");
/** Semua gambar karakter disimpan langsung di folder bot: gachaData/girlsfrontline/characters/<nama file>. */
const IMG_DIR = path.join(ASSET_ROOT, "characters");

/** Nama file dari URL GitHub (mis. char_452_bstalk_snow%234.png -> char_452_bstalk_snow#4.png). */
function fileNameOf(url) {
  let base = String(url || "").split("?")[0].split("/").pop() || "";
  try { base = decodeURIComponent(base); } catch {}
  base = base.replace(/\.webp$/i, ".png");
  return base.replace(/[\\/:*"<>|\0]/g, "_");
}
const imgFile = (url) => path.join(IMG_DIR, fileNameOf(url));

/** Cari gambar yang sudah ada di folder bot (juga langsung di gachaData/girlsfrontline/). */
function localAsset(url) {
  const name = fileNameOf(url);
  if (!name) return null;
  for (const dir of [IMG_DIR, ASSET_ROOT]) {
    const f = path.join(dir, name);
    try {
      if (fs.statSync(f).size > 200) return f;
    } catch {}
  }
  return null;
}

async function apiGet(p) {
  const res = await fetch(`${BASE}${p}`, { headers: { accept: "application/json", "user-agent": "SupanigaMX" } });
  if (!res.ok) throw new Error(`API Girls Frontline error (${res.status})`);
  return res.json();
}

function norm(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = raw.id ?? raw.card_id;
  if (id == null) return null;
  const rv = raw.rarity_value ?? parseFloat(raw.rarity);
  return {
    id: String(id),
    charId: raw.char_id || null,
    name: String(raw.name || "Unknown"),
    star: (/extra/i.test(String(raw.star)) ? 6 : Number(raw.star) || 2),
    type: (raw.class ? (!raw.type || raw.type === "original" ? String(raw.class) : `${raw.class} ${raw.type}`) : (raw.type || "original")),
    price: Number(raw.price) || 0,
    rarity: Number.isFinite(rv) ? rv : null,
    image: raw.image || null,
  };
}

function list(json) {
  if (Array.isArray(json)) return json;
  for (const k of ["characters", "results", "data", "items", "cards"]) if (Array.isArray(json?.[k])) return json[k];
  return [];
}

let cache = null;
function loadCatalog() {
  if (cache) return cache;
  try {
    const data = JSON.parse(fs.readFileSync(CATALOG, "utf8"));
    if (Array.isArray(data?.cards) && data.cards.length) cache = data;
  } catch {}
  return cache;
}

function catalogInfo() {
  const c = loadCatalog();
  if (!c) return null;
  const byStar = {};
  for (const x of c.cards) byStar[x.star] = (byStar[x.star] || 0) + 1;
  return { total: c.cards.length, byStar, syncedAt: c.syncedAt, images: c.images || 0 };
}

/** Tarik acak berbobot rarity_value (peluang tiap kartu); null bila katalog belum ada. */
function pickLocal(count = 1) {
  const c = loadCatalog();
  if (!c) return null;
  const cards = c.cards;
  // Bobot: pakai rarity_value bila ada; kalau tidak, berdasarkan bintang (5 langka, 4 sedang, 3 umum) dan skin lebih langka.
  const STAR_W = { 6: 2, 5: 4, 4: 14, 3: 40, 2: 40 };
  const weights = cards.map((x) => (x.rarity > 0 ? x.rarity : (STAR_W[x.star] || 50) * (/original/i.test(x.type || "original") ? 1 : 0.5)));
  const sum = weights.reduce((a, b) => a + b, 0);
  const out = [];
  for (let n = 0; n < count; n++) {
    let r = Math.random() * sum;
    let i = 0;
    for (; i < cards.length - 1; i++) {
      r -= weights[i];
      if (r <= 0) break;
    }
    out.push(cards[i]);
  }
  return out;
}

let running = null;
const state = { phase: "idle", done: 0, total: 0, failed: 0, ok: 0, lastError: "" };
const progress = () => ({ ...state, running: !!running });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const isImg = (b) => b && b.length > 200 && ((b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) || (b[0] === 0xff && b[1] === 0xd8));

const { isWebp, webpToPng } = require("./webp");
const pending = new Map();
const https = require("node:https");

/** Unduh streaming ke file .part TANPA batas waktu (boleh sangat lama), ikuti redirect. */
function streamToFile(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { "user-agent": "Mozilla/5.0 SupanigaMX" } }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location && redirects < 6) {
        res.resume();
        return streamToFile(new URL(res.headers.location, url).toString(), dest, redirects + 1).then(resolve, reject);
      }
      if (code !== 200) {
        res.resume();
        return reject(Object.assign(new Error(`HTTP ${code}`), { retry: code === 429 || code >= 500, wait: Number(res.headers["retry-after"]) * 1000 || 0 }));
      }
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on("finish", () => out.close(() => resolve()));
      out.on("error", reject);
      res.on("error", (e) => reject(Object.assign(e, { retry: true })));
      res.on("aborted", () => reject(Object.assign(new Error("koneksi terputus"), { retry: true })));
    });
    req.on("error", (e) => reject(Object.assign(e, { retry: true })));
  });
}

/**
 * Ambil gambar dari GitHub tanpa timeout. Gagal jaringan/429/5xx diulang (sampai 8x, jeda bertahap).
 * Hasil disimpan permanen di gachaData/girlsfrontline/characters.
 */
function downloadImage(url) {
  const file = imgFile(url);
  if (pending.has(file)) return pending.get(file);
  const job = (async () => {
    await fs.promises.mkdir(IMG_DIR, { recursive: true });
    const tmp = `${file}.part`;
    let lastErr;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        await streamToFile(url, tmp);
        let buf = await fs.promises.readFile(tmp);
        if (isWebp(buf)) {
          buf = await webpToPng(buf); // resvg tidak bisa menggambar WebP: simpan sebagai PNG
          await fs.promises.writeFile(tmp, buf);
        }
        if (!isImg(buf)) throw Object.assign(new Error("bukan file gambar PNG/JPEG"), { retry: false });
        await fs.promises.rename(tmp, file);
        return buf;
      } catch (e) {
        lastErr = e;
        fs.promises.unlink(tmp).catch(() => {});
        if (e.retry === false || (e.retry !== true && !e.code)) break;
        await sleep(Math.min(e.wait || 1000 * 2 ** attempt, 20000));
      }
    }
    throw new Error(lastErr?.code || lastErr?.message || String(lastErr));
  })().finally(() => pending.delete(file));
  pending.set(file, job);
  return job;
}

const THUMB_DIR = path.join(ASSET_ROOT, "thumbs");
const pngSize = (b) => (b[0] === 0x89 && b.length > 24 ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null);
const thumbJobs = new Map();

/** Perkecil PNG besar sekali saja (pakai resvg, tanpa sharp) dan simpan di gachaData/girlsfrontline/thumbs. */
async function thumbOf(url, buf, maxSide) {
  const size = pngSize(buf);
  if (!size || Math.max(size.w, size.h) <= maxSide) return buf;
  const file = path.join(THUMB_DIR, `${maxSide}_${fileNameOf(url)}`);
  try {
    const t = await fs.promises.readFile(file);
    if (isImg(t)) return t;
  } catch {}
  if (thumbJobs.has(file)) return thumbJobs.get(file);
  const job = (async () => {
    try {
      const k = maxSide / Math.max(size.w, size.h);
      const tw = Math.max(1, Math.round(size.w * k)), th = Math.max(1, Math.round(size.h * k));
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}"><image href="data:image/png;base64,${buf.toString("base64")}" width="${tw}" height="${th}"/></svg>`;
      const out = require("./render").svgToPng(svg);
      if (!isImg(out) || out.length < 1500) throw new Error("hasil thumbnail kosong");
      await fs.promises.mkdir(THUMB_DIR, { recursive: true });
      await fs.promises.writeFile(file, out);
      return out;
    } catch (e) {
      console.warn(`[girlsfrontline] thumbnail gagal (${fileNameOf(url)}): ${e.message}; pakai gambar asli`);
      return buf;
    } finally {
      thumbJobs.delete(file);
    }
  })();
  thumbJobs.set(file, job);
  return job;
}

/** Baca gambar dari folder bot (atau unduh dari GitHub), lalu perkecil bila lebih besar dari maxSide. */
async function getImage(url, { maxSide = 0 } = {}) {
  let buf = null;
  const local = localAsset(url);
  if (local) {
    try {
      const b = await fs.promises.readFile(local);
      if (isImg(b)) buf = b;
    } catch {}
  }
  if (!buf) buf = await downloadImage(url);
  return maxSide ? thumbOf(url, buf, maxSide) : buf;
}

/** Unduh seluruh katalog (semua bintang, semua halaman) lalu semua gambar. */
function sync({ onPhase } = {}) {
  if (running) return running;
  running = (async () => {
    try {
      fs.mkdirSync(DIR, { recursive: true });
      fs.mkdirSync(IMG_DIR, { recursive: true });
      state.phase = "data"; state.done = 0; state.total = 0; state.failed = 0; state.ok = 0; state.lastError = "";
      const seen = new Map();
      for (const star of [1, 2, 3, 4, 5, "EXTRA"]) {
        for (let page = 1; page <= 300; page++) {
          let rows;
          try {
            rows = list(await apiGet(`/api/girlsfrontline/characters?star=${star}&page=${page}`)).map(norm).filter(Boolean);
          } catch (e) {
            if (page === 1 && star === 2) throw e;
            break;
          }
          const fresh = rows.filter((r) => !seen.has(r.id));
          if (!fresh.length) break;
          for (const r of fresh) seen.set(r.id, { ...r, star: r.star || (star === "EXTRA" ? 6 : star) });
          state.done = seen.size;
        }
      }
      const cards = [...seen.values()];
      if (!cards.length) throw new Error("API tidak mengembalikan karakter");
      // Simpan katalog segera: pull/bulk sudah bisa memakai data lokal selagi gambar masih diunduh.
      {
        const early = { syncedAt: new Date().toISOString(), images: 0, cards };
        fs.writeFileSync(CATALOG + ".tmp", JSON.stringify(early));
        fs.renameSync(CATALOG + ".tmp", CATALOG);
        cache = early;
      }
      onPhase?.("images", cards.length);
      state.phase = "images"; state.total = cards.length; state.done = 0; state.ok = 0;
      let idx = 0;
      let saved = 0;
      const worker = async () => {
        while (idx < cards.length) {
          const card = cards[idx++];
          try {
            if (card.image) {
              if (!localAsset(card.image)) await downloadImage(card.image);
              saved++;
              state.ok++;
            }
          } catch (e) {
            state.failed++;
            state.lastError = `${card.image || card.id}: ${e?.cause?.code || e?.message || e}`;
          }
          state.done++;
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, Number(process.env.GFL_SYNC_CONCURRENCY) || 1) }, worker));
      const data = { syncedAt: new Date().toISOString(), images: saved, cards };
      fs.writeFileSync(CATALOG + ".tmp", JSON.stringify(data));
      fs.renameSync(CATALOG + ".tmp", CATALOG);
      cache = data;
      state.phase = "done";
      return { total: cards.length, images: saved, failed: state.failed };
    } catch (e) {
      state.phase = "error";
      throw e;
    } finally {
      running = null;
    }
  })();
  return running;
}

module.exports = { ASSET_ROOT, localAsset, getImage, downloadImage, BASE, DIR, IMG_DIR, imgFile, apiGet, norm, list, loadCatalog, catalogInfo, pickLocal, sync, progress };
