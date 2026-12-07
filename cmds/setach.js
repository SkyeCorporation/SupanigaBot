const { getAchievement } = require("./lib/achievements");

module.exports = {
  config: {
    name: "setach",
    aliases: ["equipach"],
    cooldown: 3,
    description: "Pasang achievement di kartu status",
    usage: "setach <ID|off>",
    category: "User",
    price: 0,
    role: 0,
  },
  async onStart({ api, args, event, usersData, prefix }) {
    const sub = String(args[0] || "").toLowerCase();
    if (!sub) {
      return api.reply(
        `Pasang achievement di status.\n` +
          `• ${prefix}setach <ID>  contoh: ${prefix}setach 0001\n` +
          `• ${prefix}setach off\n` +
          `Lihat koleksi: ${prefix}ach`,
      );
    }

    if (sub === "off" || sub === "clear" || sub === "none") {
      await usersData.setEquippedAch(event.senderNumber, null);
      return api.reply("Achievement dilepas dari status.");
    }

    const id = String(args[0]).replace(/\D/g, "").padStart(4, "0");
    const ach = getAchievement(id);
    if (!ach) {
      return api.reply(`ID achievement tidak dikenal. Lihat ${prefix}ach`);
    }
    try {
      await usersData.setEquippedAch(event.senderNumber, id);
      return api.reply(`Achievement *${id} · ${ach.name}* dipasang di status.`);
    } catch (error) {
      if (error.code === "ACH_NOT_OWNED") {
        return api.reply(`Kamu belum punya achievement *${id}*. Cek ${prefix}ach`);
      }
      return api.reply(`Gagal: ${error.message}`);
    }
  },
};
