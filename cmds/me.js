const { sendStatusCard } = require("./lib/user-status");

module.exports = {
 config: {
 name: "me",
 aliases: ["profile", "saldo"],
 cooldown: 5,
 description: "Menampilkan kartu profil dan saldo Anda",
 category: "User",
 price: 0,
 role: 0,
 },
 onStart: async function ({ api, event, user, role, config, utils }) {
 await sendStatusCard({ api, event, user, title: "MY PROFILE", config, utils, roleLabel: role >= 2 ? utils.ROLE_NAMES[role] : undefined });
 },
};
