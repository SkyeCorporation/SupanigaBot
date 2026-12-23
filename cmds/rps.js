module.exports = {
  config: {
    name: "rps",
    aliases: ["rockpaperscissors"],
    cooldown: 5,
    description: "Main Rock Paper Scissors via chat pribadi",
    usage: "rps",
    price: 0,
    role: 0,
  },
  onStart: async function ({ api, event, usersData, utils }) {
    if (event.isGroup) {
      return api.reply("🎮 RPS hanya bisa dimainkan lewat chat pribadi WhatsApp.");
    }

    utils.startTask("rps", event.senderNumber, event.chatJid, {
      durationMs: 45_000,
      streak: 0,
      point: 0,
      losses: 0,
      onExpire: async (expired) => {
        if (expired.point > 0) await usersData.addMoney(event.senderNumber, expired.point);
      },
    });
    await api.reply([
      "RPS Game",
      "Streak: 0",
      "Point: 0",
      "",
      "Balas dengan *r*, *p*, atau *s*.",
      "Waktu: 45 detik • Maksimal kalah: 3 kali",
    ].join("\n"));
  },
};
