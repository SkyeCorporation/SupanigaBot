/**
 * Musik YouTube untuk halaman web publik: cari video, siapkan MP3 (cache sementara), lalu disajikan oleh web server.
 * Batas: durasi 10 menit, unduhan sumber 12 MB, maksimal 2 proses serentak, cache 30 menit.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const yts = require("yt-search");
const { Ytdl, Quality, chooseFormat } = require("@distube/ytdl-core");
const { ProxyAgent, fetch: undiciFetch } = require("undici");
const { findFfmpeg, runFfmpeg } = require("./ffmpeg");

const MAX_DURATION_SEC = 10 * 60;
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const MAX_CONCURRENT = 2;
const MAX_FILES = 24;
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_DIR = path.join(os.tmpdir(), "supaniga-music");
const proxyUrls = (process.env.YTA_PROXY_URLS || "").split(/[\s,]+/).filter(Boolean);
let proxyIndex = 0;
let running = 0;
const inflight = new Map(); // id -> Promise<meta>
const cache = new Map(); // id -> { file, title, duration, ext, at }

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const clean = (text, max = 120) => String(text || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
const isId = (id) => ID_RE.test(String(id || ""));

function youtubeId(input) {
  const text = String(input || "").trim();
  if (isId(text)) return text;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    let id = null;
    if (host === "youtu.be") id = url.pathname.split("/")[1];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = url.searchParams.get("v") || url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)?.[1];
    }
    return isId(id) ? id : null;
  } catch { return null; }
}

function normalizeProxy(value) {
  const input = String(value || "").trim();
  if (/^https?:\/\//i.test(input)) return new URL(input).href;
  const m = input.match(/^([^:/]+):(\d+)(?::([^:]+):(.+))?$/);
  if (!m) throw new Error("Format proxy tidak valid.");
  const auth = m[3] ? `${encodeURIComponent(m[3])}:${encodeURIComponent(m[4])}@` : "";
  return new URL(`http://${auth}${m[1]}:${m[2]}`).href;
}

async function search(query) {
  const id = youtubeId(query);
  let videos;
  if (id) {
    const v = await yts({ videoId: id });
    videos = v ? [{ videoId: id, title: v.title, author: v.author, seconds: v.seconds, timestamp: v.timestamp, thumbnail: v.thumbnail }] : [];
  } else {
    const r = await yts(String(query).slice(0, 100));
    videos = (r.videos || []).map((v) => ({ videoId: v.videoId, title: v.title, author: v.author?.name, seconds: v.seconds, timestamp: v.timestamp, thumbnail: v.thumbnail }));
  }
  return videos
    .filter((v) => isId(v.videoId) && v.seconds > 0 && v.seconds <= MAX_DURATION_SEC)
    .slice(0, 12)
    .map((v) => ({
      id: v.videoId,
      title: clean(v.title, 120),
      author: clean(v.author, 60),
      seconds: v.seconds,
      duration: v.timestamp || "",
      thumb: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
    }));
}

async function fetchSource(id, tempDir) {
  let agent = null;
  try {
    const raw = proxyUrls.length ? proxyUrls[proxyIndex++ % proxyUrls.length] : null;
    if (raw) agent = new ProxyAgent(normalizeProxy(raw));
    const yt = new Ytdl(agent ? { fetch: (input, init) => undiciFetch(input, { ...init, dispatcher: agent }) } : {});
    const info = await yt.getInfo(`https://www.youtube.com/watch?v=${id}`);
    const duration = Number.parseInt(info.videoDetails.lengthSeconds, 10);
    if (!(duration > 0 && duration <= MAX_DURATION_SEC)) throw new Error("Durasi video maksimal 10 menit.");
    const options = { quality: Quality.LowestAudio, filter: { hasAudio: true, hasVideo: false } };
    const format = chooseFormat(info.formats, options);
    const stream = yt.download(info, { ...options, format });
    const ext = format.container === "webm" ? "webm" : "m4a";
    const source = path.join(tempDir, `src.${ext}`);
    let size = 0;
    const limit = new Transform({
      transform(chunk, _e, cb) { size += chunk.length; size > MAX_SOURCE_BYTES ? cb(new Error("Ukuran audio maksimal 12 MB.")) : cb(null, chunk); },
    });
    await pipeline(stream, limit, fs.createWriteStream(source, { flags: "wx" }));
    return { source, ext, title: clean(info.videoDetails.title, 100), duration };
  } finally {
    if (agent) await agent.close().catch(() => {});
  }
}

async function build(id) {
  await fsp.mkdir(CACHE_DIR, { recursive: true });
  const tempDir = await fsp.mkdtemp(path.join(CACHE_DIR, "w-"));
  try {
    const src = await fetchSource(id, tempDir);
    let ext = src.ext;
    let out = src.source;
    const ffmpeg = await findFfmpeg().catch(() => null);
    if (ffmpeg) {
      const mp3 = path.join(tempDir, "out.mp3");
      try {
        await runFfmpeg(ffmpeg, ["-y", "-i", src.source, "-vn", "-map_metadata", "-1", "-codec:a", "libmp3lame", "-b:a", "128k", mp3], 120000);
        out = mp3; ext = "mp3";
      } catch { /* pakai audio asli bila konversi gagal */ }
    }
    const final = path.join(CACHE_DIR, `${id}.${ext}`);
    await fsp.rename(out, final);
    return { file: final, title: src.title, duration: src.duration, ext, at: Date.now() };
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

function drop(id) {
  const hit = cache.get(id);
  cache.delete(id);
  if (hit) fsp.rm(hit.file, { force: true }).catch(() => {});
}

function prune() {
  const now = Date.now();
  for (const [id, hit] of cache) if (now - hit.at > CACHE_TTL_MS) drop(id);
  if (cache.size > MAX_FILES) {
    const old = [...cache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, cache.size - MAX_FILES);
    for (const [id] of old) drop(id);
  }
}
setInterval(prune, 5 * 60 * 1000).unref();
// Sisa cache dari proses sebelumnya dibersihkan saat modul dimuat.
fsp.rm(CACHE_DIR, { recursive: true, force: true }).catch(() => {});

/** Siapkan audio untuk video id; hasil di-cache dan permintaan yang sama digabung. */
async function prepare(id) {
  if (!isId(id)) throw Object.assign(new Error("ID video tidak valid."), { status: 400 });
  const hit = cache.get(id);
  if (hit && fs.existsSync(hit.file)) { hit.at = Date.now(); return hit; }
  if (inflight.has(id)) return inflight.get(id);
  if (running >= MAX_CONCURRENT) throw Object.assign(new Error("Server sedang sibuk menyiapkan lagu lain. Coba lagi sebentar."), { status: 429 });
  running += 1;
  const job = build(id)
    .then((meta) => { cache.set(id, meta); prune(); return meta; })
    .finally(() => { running -= 1; inflight.delete(id); });
  inflight.set(id, job);
  return job;
}

function getCached(id) {
  const hit = cache.get(id);
  return hit && fs.existsSync(hit.file) ? hit : null;
}

module.exports = { search, prepare, getCached, youtubeId, isId, MAX_DURATION_SEC };
