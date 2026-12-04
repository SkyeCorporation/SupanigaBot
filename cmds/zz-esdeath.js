const base = require("./ai.js");
const runtime = require("./lib/brain-runtime.cjs");
const { normalizeMessageContent } = require("baileys");

// Coding and shell tools are only included by ai.js for Luxion. Add explicit
// agent-loop guidance at the provider boundary so Gemini and every bridged
// model receive the same instructions without changing the shared AI command.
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
      // Coding/status function declarations are only attached for Luxion.
      if (body.tools?.some((group) => (group.functionDeclarations || []).length)) {
        const parts = body.systemInstruction?.parts || [];
        parts.push({ text: [
          "AGENT MODE KHUSUS LUXION: Untuk permintaan coding atau perubahan project, kerjakan sungguhan dengan tools, jangan hanya memberi contoh atau instruksi.",
          "Lakukan agent loop berulang: pahami struktur dengan list_path, baca file terkait dengan baca_file, rencanakan perubahan, tulis atau pindahkan file dengan tools yang tersedia, lalu periksa hasilnya dengan baca_file dan jalankan pemeriksaan/test yang relevan melalui jalankan_shell. Ulangi perbaikan dan pemeriksaan sampai selesai atau sampai jelas ada hambatan; jangan berhenti setelah hanya membaca atau menulis.",
          "Gunakan path relatif terhadap root project dan tools file manager yang tersedia; hormati seluruh path yang dilindungi. Jangan mengklaim perubahan atau test berhasil jika belum dilakukan.",
          "Shell hanya untuk pekerjaan project yang diminta Luxion dan pemeriksaan yang diperlukan. Jika memakai shell, balasan akhir kepada Luxion harus singkat dan hanya berisi hasil/kesimpulan shell yang relevan (misalnya test/syntax lulus atau gagal dan alasan ringkas), tanpa roleplay, pembukaan, atau penjelasan yang tidak terkait.",
          "Untuk permintaan status/WHOIS, panggil lihat_status dengan user_id yang sesuai; jangan menggantinya dengan jawaban teks saja.",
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
