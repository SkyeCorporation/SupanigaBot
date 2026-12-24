const { sendStatusCard } = require("./lib/user-status");

module.exports = {
 config: {
 name: "whois",
 aliases: [],
 cooldown: 35,
 description: "Menampilkan kartu status user lain berdasarkan ID bot",
 usage: "whois <ID user | vanity | @tag | balas pesan>",
 category: "User",
 price: 5,
 role: 0,
 },
 onStart: async function ({ api, args, event, usersData, config, utils, prefix }) {
 const idArg = args.find((value) => /^#?\d{1,9}$/.test(value)) || args.find((value) => /^@?[A-Za-z0-9]{2,8}$/.test(value) && /[A-Za-z]/.test(value) && !(value.startsWith("@") && event.targetNumber));
 let target = null;
 if (idArg) target = await usersData.getByID(idArg);
 else if (event.targetNumber) target = await usersData.get(event.targetNumber);
 else return api.reply(`Gunakan: ${prefix}whois <ID user atau vanity>\nContoh: ${prefix}whois 12 atau ${prefix}whois luxion1`);
 if (!target) return api.reply(idArg ? `User ${idArg.replace(/^[#@]/, "")} tidak ditemukan.` : "User tersebut belum terdaftar di database bot.");
 await sendStatusCard({ api, event, user: target, title: "WHOIS", config, utils });
 },
};
