const { sendStatusCard } = require("./lib/user-status");

module.exports = {
 config: {
 name: "status",
 aliases: ["profil"],
 cooldown: 60,
 description: "Menampilkan kartu profil Anda: sampul (.setbg), foto, level, EXP, chat, command, achievement, reinkarnasi, dan warning",
 usage: "status",
 category: "User",
 price: 0,
 role: 0,
 },
 onStart: async function ({ api, event, user, role, config, utils }) {
 await sendStatusCard({ api, event, user, title: "USER STATUS", config, utils, roleLabel: role >= 2 ? utils.ROLE_NAMES[role] : undefined });
 },
};
