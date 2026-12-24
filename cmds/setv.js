const store = require("./lib/vanity-store.cjs");

module.exports = {
  config: {
    name: "setv",
    aliases: ["vanity", "setvanity"],
    cooldown: 30,
    description: "Atur vanity (username unik) yang tampil di kartu status. Biaya hanya terpotong bila berhasil",
    usage: "setv <vanity> | setv reset",
    category: "User",
    price: 12, // dipotong di muka (+ pajak); di-refund bila gagal atau hanya melihat info
    role: 0,
  },
  async onStart({ api, args, event, usersData, prefix }) {
    const refund = async () => {
      if (event.charged > 0) { await usersData.addMoney(event.senderNumber, event.charged).catch(() => {}); event.charged = 0; }
    };
    const input = String(args[0] || "").trim();
    if (!input) {
      await refund();
      const current = await store.getVanity(event.senderNumber).catch(() => null);
      return api.reply([
        `Vanity kamu: ${current ? `@${current}` : "belum diatur"}`,
        `Gunakan: ${prefix}setv <vanity>, contoh ${prefix}setv luxion1`,
        `Aturan: ${store.MIN_LEN}-${store.MAX_LEN} karakter, hanya huruf dan angka, angka harus disertai huruf, unik.`,
        "Biaya: $12 + pajak, hanya terpotong bila berhasil.",
        `Hapus dengan ${prefix}setv reset (gratis)`,
      ].join("\n"));
    }
    if (input.toLowerCase() === "reset") {
      await store.setVanity(event.senderNumber, null); // bila melempar error, handler yang me-refund
      await refund();
      return api.reply("Vanity dihapus.");
    }
    const check = store.validateVanity(input);
    if (!check.ok) { await refund(); return api.reply(check.error); }
    const paid = event.charged || 0;
    try {
      await store.setVanity(event.senderNumber, check.value);
    } catch (error) {
      await refund();
      return api.reply(error.message || String(error));
    }
    return api.reply(`Vanity diatur menjadi @${check.value}. Tampil di .status dan .whois.${paid ? ` Biaya: $${paid}.` : ""}`);
  },
};
