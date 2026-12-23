/**
 * upscale — perbesar resolusi gambar (Lanczos + penajaman ringan, diproses lokal dengan sharp).
 * .upscale langsung membuka task: user mengirim gambar format apa saja (tanpa perlu membalas pesan).
 * Boleh juga kirim/balas gambar bersama .upscale.
 */
const { normalizeMessageContent } = require("baileys");

const MAX_BYTES = 20 * 1024 * 1024;
const PENDING_TTL = 5 * 60 * 1000;
const MAX_SIDE = 4096; // sisi terpanjang hasil
const MAX_PIXELS = 16_000_000;
const TASK = "Upscale";
const pending = new Map();
const busy = new Set();

const TYPES = ["imageMessage", "stickerMessage", "documentMessage"];

function pickImage(event) {
  for (const envelope of [event.mediaMessage, event.quotedMediaMessage]) {
    if (!envelope?.message) continue;
    const content = normalizeMessageContent(envelope.message);
    for (const type of TYPES) {
      const media = content?.[type];
      if (!media) continue;
      const mime = String(media.mimetype || "").toLowerCase();
      if (type === "documentMessage" && !mime.startsWith("image/")) continue;
      return { envelope, media, mime };
    }
  }
  return null;
}

const pendingKey = (chatJid, sender) => `${chatJid}:${sender}`;

/** Faktor pembesaran: 4x untuk gambar kecil, turun otomatis agar hasil tidak melewati batas. */
function pickScale(width, height) {
  const side = Math.max(width, height);
  let scale = 4;
  while (scale > 1 && (side * scale > MAX_SIDE || width * height * scale * scale > MAX_PIXELS)) scale -= 1;
  return scale >= 2 ? scale : 1;
}

async function upscaleBuffer(buffer) {
  const sharp = require("sharp");
  const base = sharp(buffer, { failOn: "none", limitInputPixels: 100_000_000 }).rotate();
  const meta = await base.metadata();
  const w = meta.width, h = meta.height;
  if (!w || !h) throw new Error("Gambar tidak terbaca.");
  const scale = pickScale(w, h);
  if (scale === 1) throw new Error(`Gambar sudah besar (${w}x${h}). Upscale hanya untuk gambar dengan sisi terpanjang di bawah ${MAX_SIDE / 2}px.`);
  const outW = w * scale, outH = h * scale;
  let pipe = base.resize(outW, outH, { kernel: "lanczos3" }).sharpen({ sigma: 0.8, m1: 0.6, m2: 2.5 });
  const hasAlpha = !!meta.hasAlpha;
  pipe = hasAlpha ? pipe.png({ compressionLevel: 8 }) : pipe.jpeg({ quality: 95, chromaSubsampling: "4:4:4" });
  return { buffer: await pipe.toBuffer(), w, h, outW, outH, scale, ext: hasAlpha ? "png" : "jpg", mime: hasAlpha ? "image/png" : "image/jpeg" };
}

async function runUpscale({ api, event, usersData }) {
  const nomor = event.senderNumber;
  const key = pendingKey(event.chatJid, nomor);
  const found = pickImage(event);
  const clear = async () => {
    pending.delete(key);
    if (typeof usersData?.clearTask === "function") await usersData.clearTask(nomor).catch(() => {});
  };
  if (!found) return api.reply("Kirim gambar untuk diperbesar, atau balas gambar dengan .upscale.");
  if (busy.has(nomor)) return api.reply("Masih ada gambar yang diproses. Tunggu sebentar.");
  if (Number(found.media.fileLength) > MAX_BYTES) { await clear(); return api.reply("Ukuran gambar terlalu besar (maksimal 20 MB)."); }
  busy.add(nomor);
  try {
    await api.reply("Sedang diproses..");
    const buffer = await api.downloadMedia(found.envelope);
    if (!buffer?.length) throw new Error("Gagal mengunduh gambar.");
    if (buffer.length > MAX_BYTES) throw new Error("Ukuran gambar terlalu besar (maksimal 20 MB).");
    const out = await upscaleBuffer(buffer);
    await api.sendMessage({
      document: out.buffer,
      mimetype: out.mime,
      fileName: `upscale-${out.outW}x${out.outH}.${out.ext}`,
      caption: `Upscale ${out.scale}x selesai: ${out.w}x${out.h} menjadi ${out.outW}x${out.outH}`,
    });
  } finally {
    busy.delete(nomor);
    await clear();
  }
}

module.exports = {
  config: {
    name: "upscale",
    aliases: ["upscaler", "hd"],
    cooldown: 5,
    description: "Perbesar resolusi gambar (hingga 4x). Kirim gambar setelah perintah",
    usage: "upscale — lalu kirim gambar (format apa saja)",
    category: "Media",
    price: 4,
    role: 0,
    task: TASK,
  },
  _pickScale: pickScale,
  _upscaleBuffer: upscaleBuffer,
  async onStart({ api, event, usersData, prefix }) {
    const nomor = event.senderNumber;
    if (pickImage(event)) {
      try { return await runUpscale({ api, event, usersData }); }
      catch (error) { return api.reply(`Gagal upscale: ${error.message || error}`); }
    }
    const key = pendingKey(event.chatJid, nomor);
    clearTimeout(pending.get(key)?.timer);
    const timer = setTimeout(async () => {
      if (pending.get(key)?.timer !== timer) return;
      pending.delete(key);
      await usersData?.clearTask?.(nomor)?.catch?.(() => {});
    }, PENDING_TTL);
    timer.unref?.();
    pending.set(key, { expiresAt: Date.now() + PENDING_TTL, timer });
    return api.reply(`Kirim gambar sekarang (format apa saja), langsung saja tanpa membalas pesan ini.\nTask aktif, ketik ${prefix}cancel untuk batal. Berlaku 5 menit.`);
  },
  hasPendingSelection(chatJid, senderNumber, quotedMessageId, text, event) {
    const key = pendingKey(chatJid, senderNumber);
    const request = pending.get(key);
    if (!request) return false;
    if (request.expiresAt <= Date.now()) { clearTimeout(request.timer); pending.delete(key); return false; }
    return !!(event && pickImage({ mediaMessage: event.mediaMessage }));
  },
  async onReply({ api, event, usersData }) {
    if (!pickImage({ mediaMessage: event.mediaMessage })) return false;
    const u = await usersData.get(event.senderNumber);
    if (u?.task !== TASK) { // task dibatalkan lewat .cancel
      const key = pendingKey(event.chatJid, event.senderNumber);
      clearTimeout(pending.get(key)?.timer);
      pending.delete(key);
      return false;
    }
    try { await runUpscale({ api, event, usersData }); }
    catch (error) { await api.reply(`Gagal upscale: ${error.message || error}`); }
    return true;
  },
};
