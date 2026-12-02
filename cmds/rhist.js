/**
 * Hapus riwayat percakapan Esdeath AI berdasarkan nomor pengirim.
 * Menghapus semua kunci history yang mengandung nomor pengirim.
 */
const fs = require("node:fs");
const path = require("node:path");

const HISTORY_PATH = path.resolve(__dirname, "..", "historyAI.json");

function loadHistory() {
  try {
    const parsed = JSON.parse(fs.readFileSync(HISTORY_PATH, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveHistory(history) {
  const tempPath = `${HISTORY_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(history, null, 2), "utf8");
  fs.renameSync(tempPath, HISTORY_PATH);
}

module.exports = {
  config: {
    name: "rhist",
    aliases: ["resethist", "clearai"],
    cooldown: 5,
    description: "Hapus ingatan Esdeath AI untuk nomor pengirim (riwayat percakapan)",
    usage: "rhist",
    category: "User",
    price: 0,
    role: 0,
  },
  onStart: async function ({ api, event, utils }) {
    const sender = String(event.senderNumber || "").replace(/\D/g, "");
    if (!sender) return api.reply("Nomor pengirim tidak dikenali.");

    const history = loadHistory();
    let removed = 0;
    for (const key of Object.keys(history)) {
      // Key format: chatJid:senderNumber
      if (key.endsWith(`:${sender}`) || key.includes(`:${sender}`)) {
        delete history[key];
        removed++;
      }
    }
    saveHistory(history);

    if (removed === 0) {
      return api.reply("Tidak ada riwayat Esdeath AI yang ditemukan untuk nomor Anda.");
    }
    return api.reply(`Riwayat Esdeath AI untuk nomor Anda telah dihapus (${removed} percakapan).`);
  },
};
