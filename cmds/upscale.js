module.exports = {
  config: {
    name: "upscale",
    cooldown: 10,
    description: "Upscale gambar 2x",
    usage: "upscale",
    price: 4,
    role: 0,
  },
  onStart: async function ({ api, event, utils }) {
    utils.startTask("upscale", event.senderNumber, event.chatJid, {
      durationMs: 45_000,
    });
    await api.reply("📷 Kirim gambar format apa saja.\n_(Waktu: 45 detik)_");
  },
};
