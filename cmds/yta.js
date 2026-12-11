const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createWriteStream } = require("node:fs");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const yts = require("yt-search");
const { Ytdl, Quality, chooseFormat } = require("@distube/ytdl-core");
const { ProxyAgent, fetch: undiciFetch } = require("undici");
const selection = require("./lib/selection");

const MAX_DURATION_SEC = 10 * 60;
const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
const MAX_RESULTS = 10;
const SELECTION_TTL_MS = 10 * 60 * 1000;
const proxyUrls = (process.env.YTA_PROXY_URLS || "")
 .split(/[\s,]+/)
 .filter(Boolean);
let proxyIndex = 0;
let downloadInProgress = false;

function clean(text, max = 120) {
 return String(text || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
}

function errorText(err) {
 const message = String(err?.message || err || "Unknown error");
 const cause = err?.cause?.message;
 const detail = cause && !message.includes(cause) ? `${message} (${cause})` : message;
 return detail
 .replace(/https?:\/\/[^/\s@]+@/gi, (match) => `${match.match(/^https?:\/\//i)[0]}[redacted]@`)
 .replace(/[\r\n\t]+/g, " ")
 .slice(0, 400);
}

function stageError(stage, err) {
 return new Error(`${stage}: ${errorText(err)}`, { cause: err });
}

function youtubeId(input) {
 try {
 const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
 const host = url.hostname.replace(/^(www|m|music)\./, "");
 let id = null;
 if (host === "youtu.be") id = url.pathname.split("/")[1];
 else if (host === "youtube.com" || host === "youtube-nocookie.com") {
 id = url.searchParams.get("v") || url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)?.[1];
 }
 return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
 } catch {
 return null;
 }
}

function youtubeUrl(videoId) {
 if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId || ""))) {
 throw new Error("ID video YouTube tidak valid.");
 }
 return `https://www.youtube.com/watch?v=${videoId}`;
}

function isDurationAllowed(seconds) {
 return Number.isFinite(seconds) && seconds > 0 && seconds <= MAX_DURATION_SEC;
}

function nextProxyUrl() {
 if (!proxyUrls.length) return null;
 const proxyUrl = proxyUrls[proxyIndex % proxyUrls.length];
 proxyIndex += 1;
 return proxyUrl;
}

function normalizeProxyUrl(value) {
 const input = String(value || "").trim();
 let url;

 if (/^https?:\/\//i.test(input)) {
 try {
 url = new URL(input);
 } catch {
 throw new Error("URL proxy tidak valid; gunakan http:// atau https://.");
 }
 } else {
 const match = input.match(/^([^:/]+):(\d+)(?::([^:]+):(.+))?$/);
 if (!match) {
 throw new Error("Format proxy tidak valid; gunakan URL atau host:port:user:pass.");
 }
 const [, host, port, username, password] = match;
 const auth = username ? `${encodeURIComponent(username)}:${encodeURIComponent(password)}@` : "";
 try {
 url = new URL(`http://${auth}${host}:${port}`);
 } catch {
 throw new Error("Alamat proxy tidak valid.");
 }
 }

 if (!["http:", "https:"].includes(url.protocol) || !url.hostname) {
 throw new Error("Proxy harus memakai protokol http atau https.");
 }
 return url.href;
}

async function downloadAudio(videoUrl) {
 let stage = "menyiapkan proxy";
 let proxyAgent = null;
 let failed = false;
 let tempDir = null;
 try {
 const rawProxyUrl = nextProxyUrl();
 const proxyUrl = rawProxyUrl ? normalizeProxyUrl(rawProxyUrl) : null;
 if (proxyUrl) proxyAgent = new ProxyAgent(proxyUrl);

 stage = "menginisialisasi downloader YouTube";
 const yt = new Ytdl(proxyAgent
 ? { fetch: (input, init) => undiciFetch(input, { ...init, dispatcher: proxyAgent }) }
 : {});

 stage = "mengambil metadata video";
 const info = await yt.getInfo(videoUrl);
 stage = "memvalidasi durasi video";
 const duration = Number.parseInt(info.videoDetails.lengthSeconds, 10);
 if (!isDurationAllowed(duration)) {
 throw new Error("Durasi video maksimal 10 menit.");
 }

 stage = "memilih format audio";
 const options = {
 quality: Quality.LowestAudio,
 filter: { hasAudio: true, hasVideo: false },
 };
 const audioFormat = chooseFormat(info.formats, options);
 const audioStream = yt.download(info, { ...options, format: audioFormat });
 let size = 0;
 const ext = audioFormat.container === "webm" ? "webm" : "m4a";
 tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "supanigabot-yta-"));
 const filepath = path.join(tempDir, `audio.${ext}`);
 const sizeLimit = new Transform({
 transform(chunk, _encoding, callback) {
 size += chunk.length;
 if (size > MAX_AUDIO_BYTES) {
 callback(new Error("Ukuran audio maksimal 12 MB."));
 } else {
 callback(null, chunk);
 }
 },
 });

 stage = "mengunduh stream audio";
 await pipeline(audioStream, sizeLimit, createWriteStream(filepath, { flags: "wx" }));

 const cleanup = async () => {
 if (!tempDir) return;
 try {
 await fs.rm(tempDir, { recursive: true, force: true });
 tempDir = null;
 } catch (err) {
 console.warn(`[yta] Gagal menghapus file sementara: ${errorText(err)}`);
 }
 };

 if (proxyAgent) {
 stage = "menutup koneksi proxy";
 await proxyAgent.close();
 proxyAgent = null;
 }

 return {
 filepath,
 title: clean(info.videoDetails.title, 100),
 duration,
 mimetype: ext === "webm" ? "audio/webm" : "audio/mp4",
 extension: ext,
 cleanup,
 };
 } catch (err) {
 failed = true;
 if (tempDir) {
 try {
 await fs.rm(tempDir, { recursive: true, force: true });
 } catch (cleanupErr) {
 console.warn(`[yta] Gagal menghapus file sementara: ${errorText(cleanupErr)}`);
 }
 }
 throw stageError(stage, err);
 } finally {
 if (proxyAgent) {
 try {
 await proxyAgent.close();
 } catch (err) {
 if (!failed) throw stageError("menutup koneksi proxy", err);
 }
 }
 }
}

function formatDuration(seconds) {
 if (!seconds) return "-";
 const m = Math.floor(seconds / 60);
 const s = Math.floor(seconds % 60);
 return `${m}:${String(s).padStart(2, "0")}`;
}

async function sendAudio(api, videoUrl, fallbackTitle = "") {
 if (downloadInProgress) {
 throw new Error("Unduhan YTA lain sedang berjalan. Coba lagi beberapa saat.");
 }
 downloadInProgress = true;
 let result;

 try {
 await api.reply("Mengunduh audio kualitas ringan...");
 result = await downloadAudio(videoUrl);
 const title = result.title || fallbackTitle || "YouTube Audio";

 try {
 await api.sendMessage({
 audio: { url: result.filepath, seconds: result.duration },
 mimetype: result.mimetype,
 fileName: `${clean(title, 60)}.${result.extension}`,
 ptt: false,
 });
 } catch (err) {
 throw stageError("mengirim audio ke WhatsApp", err);
 }

 await api.reply(
 `*${title}*\nDurasi: ${formatDuration(result.duration)}\n${videoUrl}`
 );
 } finally {
 if (result) await result.cleanup();
 downloadInProgress = false;
 }
}

module.exports = {
 config: {
 name: "yta",
 aliases: ["play"],
 cooldown: 8,
 description: "Download audio YouTube",
 usage: "yta <judul | link>",
 category: "Media",
 price: 0,
 role: 0,
 task: "Pencarian YouTube Audio",
 },

 hasPendingSelection(chatJid, senderNumber, _quotedMessageId, text = "") {
 return (
 !!selection.parseNumbers(text, { multiple: false }) &&
 !!selection.get(chatJid, senderNumber, "yta")
 );
 },

 async onReply({ api, event, text, usersData }) {
 const pending = selection.get(event.chatJid, event.senderNumber, "yta");
 const numbers = selection.parseNumbers(text, { multiple: false });
 if (!pending || !numbers) return false;

 const video = pending.results[numbers[0] - 1];
 if (!video) {
 await api.reply(`Nomor tidak tersedia. Pilih 1-${pending.results.length}.`);
 return true;
 }

 selection.clear(event.chatJid, event.senderNumber, "yta");
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }

 try {
 await sendAudio(api, youtubeUrl(video.videoId), video.title);
 } catch (err) {
 console.error(`[yta] ${errorText(err)}`);
 await api.reply(`Gagal mengunduh audio: ${errorText(err)}`);
 }
 return true;
 },

 async onStart({ api, args, event, prefix }) {
 const query = args.join(" ").trim();
 selection.clear(event.chatJid, event.senderNumber, "yta");
 if (!query) {
 return api.reply(`Contoh:\n${prefix}yta cruel angel thesis\n${prefix}yta https://youtu.be/xxxxx`);
 }

 try {
 let videoUrl = query;
 let title = "YouTube Audio";
 const id = youtubeId(query);

 if (id) {
 videoUrl = `https://www.youtube.com/watch?v=${id}`;
 } else if (/^https?:\/\//i.test(query)) {
 return api.reply("Link bukan YouTube yang valid.");
 } else {
 await api.reply(`Mencari "${clean(query, 60)}"...`);
 let searchResult;
 try {
 searchResult = await yts(query);
 } catch (err) {
 throw stageError("mencari video YouTube", err);
 }
 const videos = (searchResult.videos || [])
 .filter((video) => /^[A-Za-z0-9_-]{11}$/.test(video.videoId) && isDurationAllowed(video.seconds))
 .slice(0, MAX_RESULTS)
 .map((video) => ({
 videoId: video.videoId,
 title: video.title,
 author: video.author?.name || "",
 seconds: video.seconds,
 timestamp: video.timestamp || "",
 }));
 if (!videos.length) return api.reply("Lagu tidak ditemukan dengan durasi maksimal 10 menit.");

 selection.set(
 event.chatJid,
 event.senderNumber,
 "yta",
 { results: videos },
 SELECTION_TTL_MS
 );

 const lines = videos.map(
 (video, index) =>
 `${index + 1}. ${clean(video.title, 70)}\n   ${clean(video.author, 40)} • ${video.timestamp || formatDuration(video.seconds)}`
 );
 return api.reply(
 `*Hasil pencarian YouTube:*\n\n${lines.join("\n\n")}\n\nKetik nomor 1-${videos.length} untuk mengunduh. Berlaku 10 menit.`
 );
 }

 await sendAudio(api, videoUrl, title);
 } catch (err) {
 console.error(`[yta] ${errorText(err)}`);
 await api.reply(`Gagal memproses YTA: ${errorText(err)}`);
 }
 },

 isDurationAllowed,
 normalizeProxyUrl,
 youtubeUrl,
};
