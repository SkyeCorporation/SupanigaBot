const base = require("./ai.js");
const runtime = require("./lib/brain-runtime.cjs");
const { normalizeMessageContent } = require("baileys");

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
