const { loadRaces } = require("./lib/race");

const pct = (n) => `${parseFloat(Number(n || 0).toFixed(2))}%`;

module.exports = {
  config: {
    name: "race",
    aliases: ["ras", "races", "listrace"],
    cooldown: 5,
    description: "Daftar semua ras reinkarnasi beserta persentasenya",
    usage: "race",
    category: "User",
    price: 0,
    role: 0,
  },
  async onStart({ api }) {
    const races = [...(loadRaces().races || [])].sort((a, b) => Number(b.chance) - Number(a.chance));
    if (!races.length) return api.reply("Daftar ras belum tersedia.");
    return api.reply(["# *Race*", "", ...races.map((r) => `- ${r.name} (*${pct(r.chance)}*)`)].join("\n"));
  },
};
