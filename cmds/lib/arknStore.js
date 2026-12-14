/**
 * Penyimpanan lokal Arknights: katalog karakter (JSON) + semua gambar di disk server.
 * Lokasi: database/arkn/ (ikut aman saat "timpa semua kecuali database").
 * Setelah .arkn sync, pull/bulk tidak lagi bergantung pada API maupun unduhan gambar.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const BASE = process.env.ARKN_API_BASE || "https://supaniga-streamdata.lovable.app";
const DIR = path.join(__dirname, "..", "..", "database", "arkn");

const CATALOG = path.join(DIR, "catalog.json");

const ASSET_ROOT = process.env.ARKN_ASSETS_DIR || path.join(__dirname, "..", "..", "gachaData", "arkn");
/** Semua gambar karakter disimpan langsung di folder bot: gachaData/arkn/characters/<nama file>. */
const IMG_DIR = path.join(ASSET_ROOT, "characters");

/** Nama file dari URL GitHub (mis. char_452_bstalk_snow%234.png -> char_452_bstalk_snow#4.png). */
function fileNameOf(url) {
  let base = String(url || "").split("?")[0].split("/").pop() || "";
  try { base = decodeURIComponent(base); } catch {}
  return base.replace(/[\\/:*"<>|\0]/g, "_");
}
const imgFile = (url) => path.join(IMG_DIR, fileNameOf(url));

/** Cari gambar yang sudah ada di folder bot (juga langsung di gachaData/arkn/). */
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
  if (!res.ok) throw new Error(`API Arknights error (${res.status})`);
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
    star: Number(raw.star) || 1,
    type: raw.type || "original",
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
  const weights = cards.map((x) => (x.rarity > 0 ? x.rarity : 1));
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

const pending = new Map();
/**
 * Ambil gambar dari GitHub TANPA batas waktu (menunggu sampai selesai). Gagal jaringan/429/5xx dicoba ulang
 * dengan jeda bertahap. Hasil disimpan permanen di folder bot (gachaData/arkn/characters).
 */
function downloadImage(url) {
  const file = imgFile(url);
  if (pending.has(file)) return pending.get(file);
  const job = (async () => {
    let lastErr;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 SupanigaMX" } });
        if (res.status === 429 || res.status >= 500) {
          lastErr = new Error(`HTTP ${res.status}`);
          await sleep(Math.min(Number(res.headers?.get?.("retry-after")) * 1000 || 1500 * 2 ** attempt, 20000));
          continue;
        }
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { final: true });
        const buf = Buffer.from(await res.arrayBuffer());
        if (!isImg(buf)) throw Object.assign(new Error("bukan file gambar PNG/JPEG"), { final: true });
        await fs.promises.mkdir(IMG_DIR, { recursive: true });
        const tmp = `${file}.part`;
        await fs.promises.writeFile(tmp, buf);
        await fs.promises.rename(tmp, file);
        return buf;
      } catch (e) {
        lastErr = e;
        if (e.final) break;
        await sleep(Math.min(1000 * 2 ** attempt, 15000));
      }
    }
    throw new Error(lastErr?.cause?.code || lastErr?.message || String(lastErr));
  })().finally(() => pending.delete(file));
  pending.set(file, job);
  return job;
}

/** Baca gambar dari folder bot; kalau belum ada, unduh dari GitHub lalu simpan. */
async function getImage(url) {
  const local = localAsset(url);
  if (local) {
    try {
      const buf = await fs.promises.readFile(local);
      if (isImg(buf)) return buf;
    } catch {}
  }
  return downloadImage(url);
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
      for (let star = 1; star <= 6; star++) {
        for (let page = 1; page <= 300; page++) {
          let rows;
          try {
            rows = list(await apiGet(`/api/characters?star=${star}&page=${page}`)).map(norm).filter(Boolean);
          } catch (e) {
            if (page === 1) throw e;
            break;
          }
          const fresh = rows.filter((r) => !seen.has(r.id));
          if (!fresh.length) break;
          for (const r of fresh) seen.set(r.id, { ...r, star: r.star || star });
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
      await Promise.all(Array.from({ length: 4 }, worker));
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
