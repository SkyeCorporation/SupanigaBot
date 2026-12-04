const { normalizeMessageContent } = require("baileys");
const axios = require("axios");
const FormData = require("form-data");
const store = require("./lib/avatar-store.cjs");

const MAX_BYTES = 32 * 1024 * 1024;
const PENDING_TTL = 5 * 60 * 1000;
const pending = new Map();
const IMGBB_API_KEY = "51f50b26a2d10f76116ec6a6a06ffeb3";

function pickImage(event) {
  for (const envelope of [event.mediaMessage, event.quotedMediaMessage]) {
    if (!envelope?.message) continue;
    const content = normalizeMessageContent(envelope.message);
    for (const type of ["imageMessage", "documentMessage"]) {
      const media = content?.[type];
      if (!media) continue;
      const mime = String(media.mimetype || "").toLowerCase();
      if (type === "documentMessage" && !mime.startsWith("image/")) continue;
      return { envelope, media };
    }
  }
  return null;
}

function pendingKey(chatJid, senderNumber) {
  return `${chatJid}:${senderNumber}`;
}

async function saveAvatar({ api, event }) {
  const found = pickImage(event);
  if (!found) return api.reply("Kirim gambar langsung dengan .setav atau balas gambar memakai .setav. Hanya gambar yang didukung.");
  if (Number(found.media.fileLength) > MAX_BYTES) return api.reply("Ukuran gambar terlalu besar. Batas maksimum 32 MB.");
  const buffer = await api.downloadMedia(found.envelope);
  if (!buffer?.length) return api.reply("Gagal mengunduh gambar. Silakan coba lagi.");
  if (buffer.length > MAX_BYTES) return api.reply("Ukuran gambar terlalu besar. Batas maksimum 32 MB.");

  await api.reply("Sedang mengupload foto profil ke ImgBB...");
  const form = new FormData();
  form.append("image", buffer.toString("base64"));
  const axiosInstance = typeof axios.default === "function" ? axios.default : axios;
  const response = await axiosInstance.post(`https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`, form, {
    headers: form.getHeaders(), maxContentLength: Infinity, maxBodyLength: Infinity, timeout: 30000,
  });
  const url = response.data?.data?.url;
  if (!response.data?.success || !url) throw new Error("ImgBB tidak mengembalikan URL gambar.");
  await store.setAvatar(event.senderNumber, url);
  pending.delete(pendingKey(event.chatJid, event.senderNumber));
  return api.reply("✅ Foto profil kustom berhasil disimpan. Foto ini akan digunakan pada .status dan .whois.");
}

module.exports = {
  config: {
    name: "setav",
    cooldown: 5,
    description: "Atur foto profil kustom untuk kartu status",
    usage: "setav [reset] (kirim atau balas gambar)",
    category: "User",
    price: 0,
    role: 0,
  },
  async onStart({ api, args, event }) {
    if (String(args[0] || "").toLowerCase() === "reset") {
      await store.setAvatar(event.senderNumber, null);
      pending.delete(pendingKey(event.chatJid, event.senderNumber));
      return api.reply("✅ Foto profil kustom dihapus. Kartu status akan kembali memakai foto profil WhatsApp.");
    }
    const found = pickImage(event);
    if (found) return saveAvatar({ api, event });
    const sent = await api.reply("Silakan balas pesan ini dengan gambar untuk menjadikannya foto profil kustom. Permintaan berlaku selama 5 menit.");
    const key = pendingKey(event.chatJid, event.senderNumber);
    pending.set(key, { messageId: sent?.key?.id, expiresAt: Date.now() + PENDING_TTL });
  },
  hasPendingReply(chatJid, senderNumber, quotedMessageId) {
    const key = pendingKey(chatJid, senderNumber);
    const request = pending.get(key);
    if (!request || request.expiresAt <= Date.now()) {
      pending.delete(key);
      return false;
    }
    return !!quotedMessageId && quotedMessageId === request.messageId;
  },
  async onReply({ api, event, quotedMessageId }) {
    if (!this.hasPendingReply(event.chatJid, event.senderNumber, quotedMessageId)) return false;
    if (!pickImage(event)) {
      await api.reply("Balas pesan permintaan .setav dengan gambar, atau gunakan .setav reset untuk membatalkan.");
      return true;
    }
    await saveAvatar({ api, event });
    return true;
  },
};
