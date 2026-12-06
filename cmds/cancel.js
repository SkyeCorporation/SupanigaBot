/**
 * Batalkan task aktif user (Pinterest / Pixiv / YTA, dll).
 */
module.exports = {
  config: {
    name: "cancel",
    aliases: ["batal", "canceltask"],
    cooldown: 2,
    description: "Membatalkan task aktif (pilihan nomor Pin/Pixiv/YTA)",
    usage: "cancel",
    category: "Umum",
    price: 0,
    role: 0,
  },
  async onStart({ api, event, usersData }) {
    const nomor = event.senderNumber;
    const user = await usersData.get(nomor);
    const task = user?.task;
    if (!task) {
      return api.reply("Tidak ada task aktif yang perlu dibatalkan.");
    }
    await usersData.clearTask(nomor);
    // Bersihkan selection memori bila ada
    try {
      const selection = require("./lib/selection");
      selection.clear(event.chatJid, nomor, null);
    } catch {
      /* ignore */
    }
    try {
      // pixiv store terpisah
      const pixiv = require("./pixiv.js");
      if (typeof pixiv._clearSearch === "function") pixiv._clearSearch(event.chatJid, nomor);
    } catch {
      /* ignore */
    }
    return api.reply(`✅ Task dibatalkan: *${task}*\nKamu bisa memakai command task lain lagi.`);
  },
};
