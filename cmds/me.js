module.exports = {
  config: {
    name: "me",
    aliases: ["profile", "saldo"],
    cooldown: 5,
    description: "Lihat profil & saldo kamu",
    price: 0,
    role: 0,
  },
  onStart: async function ({ api, user, role, utils, usersData }) {
    const achievements = await usersData.getAchievements(user.nomor);
    await api.reply(
      [
        "👤 *Profil Kamu*",
        `• User ID: #${user.userID}`,
        `• Nama: ${user.nama}`,
        `• Nomor: ${user.nomor}`,
        `• Saldo: ${user.money.toLocaleString("id-ID")}`,
        `• Exp: ${(user.exp || 0).toLocaleString("id-ID")}`,
        `• Achievement: ${achievements.length ? achievements.map((a) => `${a.name} (${a.achievementID}/${a.tier})`).join(", ") : "-"}`,
        `• Role: ${utils.ROLE_NAMES[role]}`,
      ].join("\n"),
    );
  },
};
