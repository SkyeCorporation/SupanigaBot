const base = require("./ai.js");
const runtime = require("./lib/brain-runtime.cjs");
const { normalizeMessageContent } = require("baileys");

// The shared ai.js agent loop and tool declarations are used by every selected
// provider. Add the same execution policy at the Gemini request boundary so it
// also reaches NVIDIA/OpenAI-compatible brain modes through brain-runtime.cjs.
if (!globalThis.__supanigaLuxionAgentPolicyInstalled) {
  globalThis.__supanigaLuxionAgentPolicyInstalled = true;
  const providerFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url;
    if (!String(url || "").includes("generativelanguage.googleapis.com") || !init.body) {
      return providerFetch(input, init);
    }

    try {
      const body = JSON.parse(init.body);
      // The coding tools are only attached by ai.js for Luxion.
      if (body.tools?.some((group) => (group.functionDeclarations || []).length)) {
        const parts = body.systemInstruction?.parts || [];
        parts.push({ text: [
          "AGENTIC CODING MODE KHUSUS LUXION. Kamu memiliki tool list_path, baca_file, tulis_file, pindah_file, hapus_path, jalankan_shell, dan tool status/data yang tercantum. Gunakan tool sungguhan untuk mengerjakan permintaan, bukan hanya memberi contoh kode atau instruksi manual.",
          "Kerjakan end-to-end dengan loop: jelajahi direktori/path yang relevan, baca file sebelum mengubahnya, rencanakan singkat, lakukan perubahan melalui tools, kemudian baca/cek ulang dan jalankan pemeriksaan atau test yang relevan lewat shell. Setelah hasil tool diterima, lanjutkan ke langkah berikutnya dan ulangi sampai pekerjaan selesai atau ada hambatan nyata. Jangan berhenti setelah satu tool call jika pekerjaan belum selesai; jangan mengarang hasil atau mengklaim test lulus tanpa menjalankannya.",
          "Pilih shell kapan pun memang membantu memahami, mengubah, atau memverifikasi project. Jalankan command di root project, gunakan path project yang diminta, dan ikuti batas waktu/output shell serta perlindungan path yang sudah diterapkan aplikasi. Jangan meminta konfirmasi di antara langkah-langkah rutin dari permintaan Luxion.",
          "Setelah memakai shell, balasan akhir kepada Luxion harus berupa kesimpulan singkat berdasarkan hasil command saja: sebutkan hasil pemeriksaan/test dan kegagalan atau hambatan jika ada. Jangan tempel seluruh stdout/stderr, command, atau log panjang ke chat. Jika ada perubahan file, sebutkan file yang diubah secara ringkas.",
          "Untuk permintaan status atau WHOIS, panggil tool lihat_status dengan user_id yang sesuai agar kartu benar-benar dikirim; jangan hanya menjelaskan status dalam teks.",
        ].join(" ") });
        body.systemInstruction = { ...(body.systemInstruction || {}), parts };
        return providerFetch(input, { ...init, body: JSON.stringify(body) });
      }
    } catch (error) {
      console.warn(`[esdeath] Gagal menambahkan instruksi agent: ${error.message}`);
    }
    return providerFetch(input, init);
  };
}

function ready(api) {
  const id = runtime.getBrain();
  if (id !== 1 && !runtime.getApiKey()) {
    api.reply("NVIDIA API belum dikonfigurasi. Admin perlu mengatur NVIDIA_API_KEY di environment hosting.").catch(() => {});
    return false;
  }
  if (id === 1 && ![process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].some((key) => String(key || "").trim())) {
    api.reply("Esdeath belum dikonfigurasi. Admin perlu mengisi GEMINI_API_KEY di environment hosting.").catch(() => {});
    return false;
  }
  return true;
}

function exposeStickerAsImage(event, key) {
  const envelope = event[key];
  if (!envelope?.message) return;
  const content = normalizeMessageContent(envelope.message);
  const sticker = content?.stickerMessage;
  if (!sticker) return;
  event[key] = {
    ...envelope,
    message: { imageMessage: { ...sticker, mimetype: "image/webp" } },
  };
}

function prepareMedia(event) {
  exposeStickerAsImage(event, "mediaMessage");
  exposeStickerAsImage(event, "quotedMediaMessage");
}

module.exports = {
  ...base,
  config: { ...base.config, name: "esdeath", aliases: ["ai"] },
  hasPendingReply: (...args) => base.hasPendingReply?.(...args) || false,
  async onReply(payload) {
    if (!ready(payload.api)) return true;
    prepareMedia(payload.event);
    return base.onReply(payload);
  },
  async onStart(payload) {
    if (!ready(payload.api)) return;
    prepareMedia(payload.event);
    return base.onStart(payload);
  },
};
