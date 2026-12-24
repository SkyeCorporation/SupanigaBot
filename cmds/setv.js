const store = require("./lib/vanity-store.cjs");

module.exports = {
  config: {
    name: "setv",
    aliases: ["vanity", "setvanity"],
    cooldown: 30,
    description: "Atur vanity (username unik) yang tampil di kartu status",
    usage: "setv <vanity> | setv reset",
    category: "User",
    price: 0,
    role: 0,
  },
  async onStart({ api, args, event, prefix }) {
    const input = String(args[0] || "").trim();
    if (!input) {
      const current = await store.getVanity(event.senderNumber).catch(() => null);
      return api.reply([
        `Vanity kamu: ${current ? `@${current}` : "belum diatur"}`,
        `Gunakan: ${prefix}setv <vanity>, contoh ${prefix}setv luxion1`,
        `Aturan: ${store.MIN_LEN}-${store.MAX_LEN} karakter, hanya huruf dan angka, angka harus disertai huruf, unik.`,
        `Hapus dengan ${prefix}setv reset`,
      ].join("\n"));
    }
    if (input.toLowerCase() === "reset") {
      await store.setVanity(event.senderNumber, null);
      return api.reply("Vanity dihapus.");
    }
    const check = store.validateVanity(input);
    if (!check.ok) return api.reply(check.error);
    try {
      await store.setVanity(event.senderNumber, check.value);
    } catch (error) {
      return api.reply(error.message || String(error));
    }
    return api.reply(`Vanity diatur menjadi @${check.value}. Tampil di .status dan .whois.`);
  },
};
