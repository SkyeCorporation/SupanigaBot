const fs = require("node:fs");
const path = require("node:path");
const { loadAchievements, STAR_STYLES } = require("./lib/achievements");

const ACH_FILE = path.join(__dirname, "..", "achievements.json");
const MAX_STARS = Math.max(...Object.keys(STAR_STYLES).map(Number));

module.exports = {
  config: {
    name: "custach",
    aliases: [],
    cooldown: 0,
    description: "Buat achievement kustom dan berikan ke user (admin)",
    usage: "c custach <bintang> <ID user> <ID ach> <nama ach>",
    category: "Admin",
    price: 0,
    role: 3,
  },
  async onStart({ api, args, usersData, prefix }) {
    const a = [...args];
    if (String(a[0] || "").toLowerCase() === "custach") a.shift(); // dukung ".c custach ..."
    if (a.length < 4) {
      return api.reply(`Gunakan: *${prefix}c custach <bintang 1-${MAX_STARS}> <ID user> <ID ach> <nama ach>*\nContoh: ${prefix}c custach 3 12 0007 Pahlawan Grup`);
    }
    const stars = Number(a[0]);
    if (!Number.isInteger(stars) || stars < 1) return api.reply("Jumlah bintang harus angka bulat minimal 1.");
    if (stars > MAX_STARS) return api.reply("Achievement tidak dapat memproses tier sebesar itu");

    const userID = Number(a[1]);
    if (!Number.isInteger(userID) || userID < 1) return api.reply("ID user tidak valid.");
    const target = await usersData.getByID(userID);
    if (!target) return api.reply(`User dengan ID ${userID} tidak ditemukan.`);

    if (!/^\d{1,6}$/.test(a[2])) return api.reply("ID achievement harus angka (contoh 0007).");
    const id = a[2].padStart(4, "0");
    if (loadAchievements()[id]) return api.reply("Achievement dengan ID ini sudah terdaftar dalam database");

    const name = a.slice(3).join(" ").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!name) return api.reply("Nama achievement tidak boleh kosong.");

    let raw = {};
    try { raw = JSON.parse(fs.readFileSync(ACH_FILE, "utf8")); } catch { /* file baru */ }
    raw[id] = { id, name, desc: "Achievement khusus", stars, onlyUserID: userID, grantUserID: userID };
    const tmp = `${ACH_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(raw, null, 2) + "\n");
    fs.renameSync(tmp, ACH_FILE);

    return api.reply([
      "*Achievement kustom dibuat*",
      `*ID:* ${id}`,
      `*Nama:* ${name}`,
      `*Tier:* ${stars} bintang`,
      `*Untuk:* ${target.nama} (ID ${userID})`,
      "Notifikasi muncul otomatis saat user itu aktif di grup.",
    ].join("\n"));
  },
};
