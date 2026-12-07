const { loadAchievements, getAchievement } = require("./lib/achievements");

module.exports = {
  config: {
    name: "setach",
    aliases: ["equipach", "ach"],
    cooldown: 3,
    description: "Pasang achievement di kartu status (.setach 0001)",
    usage: "setach <ID|list|off>",
    category: "User",
    price: 0,
    role: 0,
  },
  async onStart({ api, args, event, usersData, prefix }) {
    const user = await usersData.getOrCreate(event.senderNumber, event.senderName || "Unknown");
    const sub = String(args[0] || "").toLowerCase();

    if (!sub || sub === "list") {
      const all = loadAchievements();
      const owned = new Set(user.achievements || []);
      const lines = Object.values(all).map((a) => {
        const mark = owned.has(a.id) ? "✅" : "🔒";
        const eq = user.equippedAch === a.id ? " · equipped" : "";
        return `${mark} *${a.id}* ${a.name} (${"★".repeat(a.stars || 1)})${eq}`;
      });
      return api.reply(
        `*Achievement*\nEquipped: ${user.equippedAch || "—"}\n\n${lines.join("\n")}\n\n${prefix}setach 0001 · ${prefix}setach off`,
      );
    }

    if (sub === "off" || sub === "clear" || sub === "none") {
      await usersData.setEquippedAch(event.senderNumber, null);
      return api.reply("✅ Achievement dilepas dari status.");
    }

    const id = String(args[0]).replace(/\D/g, "").padStart(4, "0");
    const ach = getAchievement(id);
    if (!ach) return api.reply(`ID achievement tidak dikenal. Coba ${prefix}setach list`);
    try {
      await usersData.setEquippedAch(event.senderNumber, id);
      return api.reply(`✅ Achievement *${id} · ${ach.name}* dipasang di status.`);
    } catch (error) {
      if (error.code === "ACH_NOT_OWNED") {
        return api.reply(`Kamu belum punya achievement *${id}*.`);
      }
      return api.reply(`Gagal: ${error.message}`);
    }
  },
};
