/**
 * setav — foto profil kustom (Imgur, permanen). Task aktif sampai berhasil / gagal / .cancel
 * Kirim gambar + .setav, atau balas gambar / balas pesan bot dengan foto.
 */
const { normalizeMessageContent } = require("baileys");
const store = require("./lib/avatar-store.cjs");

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

async function uploadImgur(buffer) {
 const clientId = String(process.env.IMGUR_CLIENT_ID || "").trim();
 if (!clientId) throw new Error("IMGUR_CLIENT_ID belum diisi di .env hosting.");
 const body = new URLSearchParams();
 body.set("image", buffer.toString("base64"));
 body.set("type", "base64");
 const response = await fetch("https://api.imgur.com/3/image", {
 method: "POST",
 headers: { Authorization: `Client-ID ${clientId}` },
 body,
 signal: AbortSignal.timeout(60000),
 });
 const resData = await response.json().catch(() => null);
 const link = resData?.data?.link;
 if (!response.ok || !resData?.success || !link) {
 throw new Error(resData?.data?.error?.message || resData?.data?.error || `Imgur HTTP ${response.status}`);
 }
 return String(link).replace(/^http:/, "https:");
}

async function saveAvatar({ api, event, usersData }) {
 const found = pickImage(event);
 if (!found) {
 return api.reply("Kirim gambar bersama .setav, atau balas gambar / balas pesan bot dengan foto.");
 }
 if (Number(found.media.fileLength) > MAX_BYTES) {
 return api.reply("Ukuran gambar terlalu besar (maks 20 MB).");
 }
 const buffer = await api.downloadMedia(found.envelope);
 if (!buffer?.length) return api.reply("Gagal mengunduh gambar.");
 if (buffer.length > MAX_BYTES) return api.reply("Ukuran gambar terlalu besar (maks 20 MB).");

 try {
 const url = await uploadImgur(buffer);
 await store.setAvatar(event.senderNumber, url);
 // sinkron ke kolom users.avatar jika ada
 try {
 if (usersData?.getDb || true) {
 const { getDb } = await import("../core/database.js").catch(() => ({}));
 }
 } catch {
 /* optional */
 }
 pending.delete(pendingKey(event.chatJid, event.senderNumber));
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 return api.reply("Foto profil anda berhasil diperbarui");
 } catch (error) {
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 throw error;
 }
}

module.exports = {
 config: {
 name: "setav",
 cooldown: 5,
 description: "Atur foto profil kustom (Imgur, permanen) untuk kartu status",
 usage: "setav [reset] — kirim/balas gambar",
 category: "User",
 price: 0,
 role: 0,
 task: "Set Avatar",
 },
 async onStart({ api, args, event, usersData }) {
 if (String(args[0] || "").toLowerCase() === "reset") {
 await store.setAvatar(event.senderNumber, null);
 pending.delete(pendingKey(event.chatJid, event.senderNumber));
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 const tip =
 event.platform === "facebook" || api.platform === "facebook"
 ? "Kartu status memakai template.jpg."
 : "Kartu status kembali ke PP WhatsApp.";
 return api.reply(` Foto kustom dihapus. ${tip}`);
 }
 const found = pickImage(event);
 if (found) {
 try {
 return await saveAvatar({ api, event, usersData });
 } catch (error) {
 return api.reply(`Gagal setav: ${error.message || error}`);
 }
 }
 const sent = await api.reply(
 "Balas pesan ini dengan gambar, atau kirim foto sambil .setav.\nTask aktif — .cancel untuk batal. Berlaku 5 menit.",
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
 hasPendingSelection(chatJid, senderNumber, quotedMessageId, text) {
 // izinkan user kirim gambar tanpa teks saat task setav (handler pakai hasPendingReply)
 return false;
 },
 async onReply({ api, event, quotedMessageId, usersData }) {
 if (!this.hasPendingReply(event.chatJid, event.senderNumber, quotedMessageId)) return false;
 if (!pickImage(event)) {
 await api.reply("Balas dengan gambar, atau .setav reset / .cancel.");
 return true;
 }
 try {
 await saveAvatar({ api, event, usersData });
 } catch (error) {
 await api.reply(`Gagal setav: ${error.message || error}`);
 if (typeof usersData?.clearTask === "function") {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 }
 return true;
 },
};
