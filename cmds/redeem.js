module.exports = {
  config: {
    name: "redeem",
    cooldown: 5,
    description: "Tukar kode redeem",
    usage: "redeem <kode>",
    price: 0,
    role: 0,
  },
  onStart: async function ({ api, args, event, usersData, prefix }) {
    const code = args.join("-").trim().toLowerCase();
    if (!code) return api.reply(`Format: *${prefix}redeem merry-christmas*`);
    if (code !== "merry-christmas") return api.reply("❌ Kode redeem tidak valid.");

    const result = await usersData.grantAchievement(event.senderNumber, "0007");
    if (!result?.granted) return api.reply("❄️ Achievement *Snowy Days! (ID Ach 0007)* sudah pernah didapatkan.");

    await api.reply([
      "🎁 Redeem berhasil!",
      "Achievement: *Snowy Days!*",
      "ID Ach: *0007*",
      "Tier: *B3*",
      "Dollar: *67*",
      "Exp: *6767.67*",
    ].join("\n"));
  },
};
