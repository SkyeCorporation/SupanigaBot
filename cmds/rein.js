const { rollRace, raceLabel, loadRaces } = require("./lib/race");
const { evaluateAchievements, renderAchievementCard } = require("./lib/achievements");

module.exports = {
  config: {
    name: "rein",
    aliases: ["reincarnate", "reinkarnasi"],
    cooldown: 30,
    description: "Reinkarnasi ras (acak berdasar race.json)",
    usage: "rein",
    category: "User",
    price: 0,
    role: 0,
  },
  async onStart({ api, event, usersData }) {
    const user = await usersData.getOrCreate(event.senderNumber, event.senderName || "Unknown");
    const rolled = rollRace();
    const history = Array.isArray(user.raceHistory) ? [...user.raceHistory] : ["human"];
    history.push(rolled.id);
    // dedupe keep order for unique history list of ever-had races
    const unique = [];
    for (const id of history) {
      if (!unique.includes(id)) unique.push(id);
    }
    // simpan full history + unique ever
    const updated = await usersData.setRace(event.senderNumber, rolled.id, history);

    await api.reply(
      `✨ *Reinkarnasi*\n` +
        `Ras baru: *${rolled.name}* (${rolled.chance}%)\n` +
        `Riwayat: ${history.map(raceLabel).join(" → ")}`,
    );

    // achievement check
    try {
      const fresh = await usersData.get(event.senderNumber);
      const unlocked = await evaluateAchievements(fresh, usersData);
      for (const ach of unlocked) {
        const img = await renderAchievementCard(ach, fresh.nama);
        await api.sendMessage({ image: img, caption: `🏆 Achievement *${ach.id}* · ${ach.name}` }).catch(() => {});
      }
    } catch (e) {
      console.warn("[rein] ach:", e?.message || e);
    }
  },
};
