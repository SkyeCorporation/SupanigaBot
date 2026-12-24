/**
 * setbg — sampul kartu status/whois (ImgBB, permanen). Warna kartu mengikuti warna dominan sampul.
 * Task aktif sampai berhasil / gagal / .cancel. Kirim gambar + .setbg, atau kirim gambar setelah .setbg.
 */
const { normalizeMessageContent } = require("baileys");
const store = require("./lib/cover-store.cjs");

const MAX_BYTES = 20 * 1024 * 1024;
const PENDING_TTL = 5 * 60 * 1000;
const pending = new Map();

function pickImage(event) {
 for (const envelope of [event.mediaMessage, event.quotedMediaMessage]) {
 if (!envelope?.message) continue;
 const content = normalizeMessageContent(envelope.message);
 for (const type of ["imageMessage", "documentMessage"]) {
 const media = content?.[type];
 if (!media) continue;
 const mime = String(media.mimetype || "").toLowerCase();
 if (type === "documentMessage" && !mime.startsWith("image/")) continue;
 return { envelope, media, mime };
 }
 }
 return null;
}

function pendingKey(chatJid, senderNumber) {
 return `${chatJid}:${senderNumber}`;
}

/** Upload ke ImgBB (API key sama dengan dashboard web: IMGBB_API_KEY). Tanpa parameter expiration, jadi permanen. */
async function uploadImgbb(buffer) {
 const { uploadToImgbb } = await import("../core/imgbb.js");
 let last;
 for (let attempt = 0; attempt < 2; attempt++) {
 last = await uploadToImgbb(buffer);
 if (last.ok && last.url) return String(last.url).replace(/^http:/, "https:");
 }
 throw new Error(last?.error || "Upload ke ImgBB gagal.");
}

async function saveAvatar({ api, event, usersData }) {
 const found = pickImage(event);
 if (!found) {
 return api.reply("Kirim gambar bersama .setbg, atau balas gambar / balas pesan bot dengan foto.");
 }
 if (Number(found.media.fileLength) > MAX_BYTES) {
 return api.reply("Ukuran gambar terlalu besar (maks 20 MB).");
 }
 const buffer = await api.downloadMedia(found.envelope);
 if (!buffer?.length) return api.reply("Gagal mengunduh gambar.");
 if (buffer.length > MAX_BYTES) return api.reply("Ukuran gambar terlalu besar (maks 20 MB).");

 try {
 const url = await uploadImgbb(buffer);
 await store.setCover(event.senderNumber, url);
 pending.delete(pendingKey(event.chatJid, event.senderNumber));
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 return api.reply("Sampul kartu berhasil diperbarui. Warna kartu kini mengikuti warna dominan sampul. Cek dengan .status");
 } catch (error) {
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 throw error;
 }
}

module.exports = {
 config: {
 name: "setbg",
 aliases: ["setcover", "setsampul"],
 cooldown: 5,
 description: "Atur sampul kartu status (ImgBB, permanen); warna kartu mengikuti warna dominan sampul",
 usage: "setbg [reset] — kirim/balas gambar",
 category: "User",
 price: 4,
 role: 0,
 task: "Set Background",
 },
 async onStart({ api, args, event, usersData }) {
 if (String(args[0] || "").toLowerCase() === "reset") {
 await store.setCover(event.senderNumber, null);
 pending.delete(pendingKey(event.chatJid, event.senderNumber));
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 return api.reply("Sampul dihapus. Kartu kembali memakai warna bawaan.");
 }
 const found = pickImage(event);
 if (found) {
 try {
 return await saveAvatar({ api, event, usersData });
 } catch (error) {
 return api.reply(`Gagal setbg: ${error.message || error}`);
 }
 }
 const sent = await api.reply(
 "Kirim gambar sekarang, langsung saja tanpa perlu membalas pesan ini.\nTask aktif, ketik .cancel untuk batal. Berlaku 5 menit.",
 );
 pending.set(pendingKey(event.chatJid, event.senderNumber), {
 messageId: sent?.key?.id,
 expiresAt: Date.now() + PENDING_TTL,
 });
 },
 hasPendingReply(chatJid, senderNumber, quotedMessageId) {
 const key = pendingKey(chatJid, senderNumber);
 const request = pending.get(key);
 if (!request || request.expiresAt <= Date.now()) {
 pending.delete(key);
 return false;
 }
 // balas pesan bot (quoted) ATAU ada gambar di pesan ini saat task setav
 if (quotedMessageId && quotedMessageId === request.messageId) return true;
 return false;
 },
 // Saat task setav aktif, gambar yang dikirim langsung (tanpa balas pesan, tanpa teks) langsung diproses.
 hasPendingSelection(chatJid, senderNumber, quotedMessageId, text, event) {
 const key = pendingKey(chatJid, senderNumber);
 const request = pending.get(key);
 if (!request) return false;
 if (request.expiresAt <= Date.now()) {
 pending.delete(key);
 return false;
 }
 return !!(event && pickImage({ mediaMessage: event.mediaMessage }));
 },
 async onReply({ api, event, quotedMessageId, usersData }) {
 if (!this.hasPendingReply(event.chatJid, event.senderNumber, quotedMessageId) && !this.hasPendingSelection(event.chatJid, event.senderNumber, quotedMessageId, "", event)) return false;
 if (!pickImage(event)) {
 await api.reply("Balas dengan gambar, atau .setbg reset / .cancel.");
 return true;
 }
 try {
 await saveAvatar({ api, event, usersData });
 } catch (error) {
 await api.reply(`Gagal setbg: ${error.message || error}`);
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 }
 return true;
 },
};
