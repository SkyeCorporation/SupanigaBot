const { BORDERS, getBorder } = require("./lib/cardBorders");

module.exports = {
  config: {
    name: "setborder",
    aliases: ["border"],
    cooldown: 3,
    description: "Atur border kartu status",
    usage: "setborder <nama|auto>",
    category: "User",
    price: 0,
    role: 0,
  },
  async onStart({ api, args, event, usersData, prefix }) {
    const key = String(args[0] || "").toLowerCase();
    if (!key) {
      const list = Object.entries(BORDERS).map(([id, b]) => `• ${id} — ${b.name}`).join("\n");
      return api.reply(`Atur border kartu status.\n${list}\n\nContoh: ${prefix}setborder gold\nKembali ke bawaan: ${prefix}setborder auto`);
    }
    if (!BORDERS[key]) return api.reply(`Border tidak dikenal. Lihat daftar: ${prefix}setborder`);
    await usersData.setBorder(event.senderNumber, key === "auto" ? null : key);
    return api.reply(`Border kartu diatur ke *${BORDERS[key].name}*. Cek dengan ${prefix}status`);
  },
};
