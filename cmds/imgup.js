const { normalizeMessageContent } = require("baileys");
const axios = require("axios");
const FormData = require("form-data");

const MAX_BYTES = 32 * 1024 * 1024; // 32MB limit ImgBB
const MEDIA_TYPES = ["imageMessage", "documentMessage"];
const IMGBB_API_KEY = "51f50b26a2d10f76116ec6a6a06ffeb3";

function pickMedia(event) {
  for (const envelope of [event.mediaMessage, event.quotedMediaMessage]) {
    if (!envelope?.message) continue;
    const content = normalizeMessageContent(envelope.message);
    for (const type of MEDIA_TYPES) {
      const media = content?.[type];
      if (!media) continue;
      const mime = String(media.mimetype || "").toLowerCase();
      if (type === "documentMessage" && !/^image\//.test(mime)) continue;
      return { envelope, type, media, mime };
    }
  }
  return null;
}

module.exports = {
  config: {
    name: "imgup",
    aliases: ["upload", "upl", "imgbb", "pomf"],
    cooldown: 5,
    description: "Upload gambar ke ImgBB menggunakan API key",
    usage: "imgup (kirim atau balas gambar)",
    category: "Media",
    price: 0,
    role: 0,
  },
  onStart: async function ({ api, event, prefix }) {
    const found = pickMedia(event);
    if (!found) {
      return api.reply(`Kirim atau balas gambar dengan ${prefix}imgup untuk menguploadnya.`);
    }

    const { envelope, media, mime } = found;
    if (Number(media.fileLength) > MAX_BYTES) {
      return api.reply("Ukuran file terlalu besar. Batas maksimum 32 MB.");
    }

    const buffer = await api.downloadMedia(envelope);
    if (!buffer?.length) {
      return api.reply("Gagal mengunduh media. Silakan coba lagi.");
    }

    await api.reply("Sedang mengupload gambar ke server ImgBB...");

    try {
      const form = new FormData();
      form.append("image", buffer.toString("base64"));

      const axiosInstance = typeof axios.default === "function" ? axios.default : axios;
      const response = await axiosInstance.post(
        `https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`,
        form,
        {
          headers: {
            ...form.getHeaders(),
          },
          maxContentLength: Infinity,
          maxBodyLength: Infinity,
          timeout: 30000,
        },
      );

      const resData = response.data;
      if (!resData || !resData.success || !resData.data?.url) {
        throw new Error("Gagal mendapatkan URL dari server ImgBB.");
      }

      const url = resData.data.url;
      const deleteUrl = resData.data.delete_url || "";

      let replyText = `Berhasil di-upload ke ImgBB.\n\nURL: ${url}`;
      if (deleteUrl) {
        replyText += `\nDelete URL: ${deleteUrl}`;
      }

      await api.reply(replyText);
    } catch (err) {
      console.error("ImgUp ImgBB Error:", err);
      let errMsg = err.message;
      if (err.response?.data?.error?.message) {
        errMsg = err.response.data.error.message;
      }
      await api.reply(`Gagal mengupload gambar ke ImgBB: ${errMsg}`);
    }
  },
};
