const yts = require("yt-search");
const { Ytdl, Quality, chooseFormat } = require("@distube/ytdl-core");
const { ProxyAgent } = require("undici");
const selection = require("./lib/selection");

const MAX_DURATION_SEC = 10 * 60;
const MAX_AUDIO_BYTES = 30 * 1024 * 1024;
const MAX_RESULTS = 10;
const SELECTION_TTL_MS = 10 * 60 * 1000;
const proxyUrls = (process.env.YTA_PROXY_URLS || "")
 .split(/[\s,]+/)
 .filter(Boolean);
let proxyIndex = 0;

function clean(text, max = 120) {
 return String(text || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
}

function errorText(err) {
 return String(err?.message || err || "Unknown error").replace(/[\r\n\t]+/g, " ").slice(0, 400);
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

async function downloadAudio(videoUrl) {
 const proxyUrl = nextProxyUrl();
 const proxyAgent = proxyUrl ? new ProxyAgent(proxyUrl) : null;
 const yt = new Ytdl(proxyAgent ? { requestOptions: { dispatcher: proxyAgent } } : {});

 try {
 const info = await yt.getInfo(videoUrl);
 const duration = Number.parseInt(info.videoDetails.lengthSeconds, 10);
 if (!isDurationAllowed(duration)) {
 throw new Error("Durasi video maksimal 10 menit.");
 }

 const options = {
 quality: Quality.HighestAudio,
 filter: { hasAudio: true, hasVideo: false },
 };
 const audioFormat = chooseFormat(info.formats, options);
 const audioStream = yt.download(info, { ...options, format: audioFormat });
 const chunks = [];
 let size = 0;

 for await (const chunk of audioStream) {
 size += chunk.length;
 if (size > MAX_AUDIO_BYTES) {
 audioStream.destroy();
 throw new Error("Ukuran audio maksimal 30 MB.");
 }
 chunks.push(chunk);
 }

 const ext = audioFormat.container === "webm" ? "webm" : "m4a";
 return {
 audio: Buffer.concat(chunks),
 title: clean(info.videoDetails.title, 100),
 duration,
 mimetype: ext === "webm" ? "audio/webm" : "audio/mp4",
 extension: ext,
 };
 } finally {
 if (proxyAgent) await proxyAgent.close();
 }
}

function formatDuration(seconds) {
 if (!seconds) return "-";
 const m = Math.floor(seconds / 60);
 const s = Math.floor(seconds % 60);
 return `${m}:${String(s).padStart(2, "0")}`;
}

async function sendAudio(api, videoUrl, fallbackTitle = "") {
 await api.reply("Mengunduh audio...");
 const result = await downloadAudio(videoUrl);
 const title = result.title || fallbackTitle || "YouTube Audio";

 await api.sendMessage({
 audio: result.audio,
 mimetype: result.mimetype,
 fileName: `${clean(title, 60)}.${result.extension}`,
 ptt: false,
 });

 await api.reply(
 `*${title}*\nDurasi: ${formatDuration(result.duration)}\n${videoUrl}`
 );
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
 console.error("[yta]", errorText(err));
 await api.reply("Gagal mengunduh audio. Coba lagi beberapa saat lagi.");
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
 const searchResult = await yts(query);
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
 console.error("[yta]", errorText(err));
 await api.reply("Gagal mengunduh audio. Coba lagi beberapa saat lagi.");
 }
 },

 isDurationAllowed,
 youtubeUrl,
};
