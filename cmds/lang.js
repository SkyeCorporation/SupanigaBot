const { _LANGS } = require("./translate");

module.exports = {
  config: {
    name: "lang",
    aliases: ["languages", "bahasa"],
    cooldown: 3,
    description: "Daftar bahasa yang didukung translate",
    usage: "lang",
    category: "Utilitas",
    price: 0,
    role: 0,
  },
  async onStart({ api, prefix }) {
    const list = Object.entries(_LANGS).map(([code, [name]]) => `${name} (${code})`).join(", ");
    return api.reply(`*Daftar bahasa*\n${list}\n\nPakai: ${prefix}translate <kode> <teks>, contoh ${prefix}tr ja Selamat pagi`);
  },
};
