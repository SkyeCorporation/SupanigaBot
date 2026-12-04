const base = require("./ai.js");
const runtime = require("./lib/brain-runtime.cjs");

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

module.exports = {
  ...base,
  config: { ...base.config, name: "esdeath", aliases: ["ai"] },
  hasPendingReply: (...args) => base.hasPendingReply?.(...args) || false,
  async onReply(payload) {
    if (!ready(payload.api)) return true;
    return base.onReply(payload);
  },
  async onStart(payload) {
    if (!ready(payload.api)) return;
    return base.onStart(payload);
  },
};
