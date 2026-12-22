/**
 * Hapus riwayat percakapan Michelle AI berdasarkan nomor pengirim.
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
 description: "Hapus ingatan Michelle AI: di chat pribadi untuk nomor pengirim, di grup untuk seluruh grup (khusus admin grup)",
 usage: "rhist",
 category: "User",
 price: 0,
 role: 0,
 },
 onStart: async function ({ api, event, role }) {
 const history = loadHistory();
 const isGroup = !!event.isGroup || String(event.chatJid || "").endsWith("@g.us");

 if (isGroup) {
 // Ingatan grup dipakai bersama semua orang, jadi hanya admin grup/bot yang boleh menghapusnya.
 if (!(Number(role) >= 1)) return api.reply("Ingatan Michelle di grup ini dipakai bersama semua anggota, jadi hanya admin grup yang bisa menghapusnya.");
 const groupKey = `group:${event.chatJid}`;
 let removed = 0;
 for (const key of Object.keys(history)) {
 // Termasuk ingatan lama per orang di grup ini (format chatJid:nomor).
 if (key === groupKey || key.startsWith(`${event.chatJid}:`)) { delete history[key]; removed++; }
 }
 saveHistory(history);
 if (!removed) return api.reply("Michelle belum punya ingatan percakapan di grup ini.");
 return api.reply("Ingatan Michelle tentang percakapan di grup ini sudah dihapus.");
 }

 const sender = String(event.senderNumber || "").replace(/\D/g, "");
 if (!sender) return api.reply("Nomor pengirim tidak dikenali.");
 let removed = 0;
 for (const key of Object.keys(history)) {
 if (!key.startsWith("group:") && key.endsWith(`:${sender}`)) { delete history[key]; removed++; }
 }
 saveHistory(history);
 if (removed === 0) return api.reply("Tidak ada riwayat Michelle AI yang ditemukan untuk nomor Anda.");
 return api.reply(`Riwayat Michelle AI untuk nomor Anda telah dihapus (${removed} percakapan).`);
 },
};
