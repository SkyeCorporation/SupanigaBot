/**
 * .rein — reinkarnasi ras (task).
 * User masuk task, harus ketik YES / YA di GRUP agar roll jalan, lalu task selesai.
 */
const { rollRace } = require("./lib/race");
const { evaluateAchievements, renderAchievementCard } = require("./lib/achievements");

const PENDING_TTL = 2 * 60 * 1000;
const REQ_LEVEL = 5; // level minimal
const COST = 5; // biaya reinkarnasi ($)

/** Pesan bila syarat belum terpenuhi, atau null bila boleh reinkarnasi. */
function unmet(user) {
 const levelOk = (Number(user.level) || 0) >= REQ_LEVEL;
 const moneyOk = (Number(user.money) || 0) + 1e-9 >= COST;
 if (levelOk && moneyOk) return null;
 return `Anda belum memenuhi syarat melakukan reinkarnasi, anda harus berlevel *${REQ_LEVEL}* dan memiliki *${COST}$*`;
}
/** key: chatJid:senderNumber -> { expiresAt } */
const pending = new Map();

function key(chatJid, sender) {
 return `${chatJid}:${sender}`;
}

function isYes(text) {
 const t = String(text || "")
 .trim()
 .toLowerCase()
 .replace(/[!?.]+$/g, "");
 return /^(yes|ya|y|ok|oke|iy+a+|iya|setuju|confirm)$/i.test(t);
}

async function doReincarnate({ api, event, usersData }) {
 const user = await usersData.getOrCreate(event.senderNumber, event.senderName || "Unknown");
 const lack = unmet(user);
 if (lack) return api.reply(lack);
 try {
 await usersData.subtractMoney(event.senderNumber, COST);
 } catch (e) {
 if (e.code === "INSUFFICIENT_FUNDS") return api.reply(unmet({ level: user.level, money: 0 }));
 throw e;
 }
 const rolled = rollRace();
 const history = Array.isArray(user.raceHistory) && user.raceHistory.length
 ? [...user.raceHistory]
 : ["human"];
 history.push(rolled.id);
 await usersData.setRace(event.senderNumber, rolled.id, history);

 // riwayat tetap tersimpan (untuk achievement) tetapi tidak ditampilkan ke user
 await api.reply(`*${user.nama || event.senderName || "User"}* Berhasil melakukan Reinkarnasi menjadi *${rolled.name}* *${parseFloat(Number(rolled.chance).toFixed(2))}%*`);

 try {
 const fresh = await usersData.get(event.senderNumber);
 const unlocked = await evaluateAchievements(fresh, usersData);
 for (const ach of unlocked) {
 const img = await renderAchievementCard(ach, fresh.userID);
 await api.sendMessage({ image: img }).catch(() => {});
 }
 } catch (e) {
 console.warn("[rein] ach:", e?.message || e);
 }
}

module.exports = {
 config: {
 name: "rein",
 aliases: ["reincarnate", "reinkarnasi"],
 cooldown: 30,
 description: "Reinkarnasi ras — konfirmasi YES/YA di grup",
 usage: "rein (lalu ketik YES atau YA di grup)",
 category: "User",
 price: 0,
 role: 0,
 task: "Reinkarnasi",
 },

 async onStart({ api, event, usersData, prefix }) {
 if (!event.isGroup) {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 return api.reply("Reinkarnasi hanya bisa dimulai dan dikonfirmasi di dalam *grup*.");
 }

 const me = await usersData.getOrCreate(event.senderNumber, event.senderName || "Unknown");
 const lack = unmet(me);
 if (lack) {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 return api.reply(lack);
 }

 pending.set(key(event.chatJid, event.senderNumber), {
 expiresAt: Date.now() + PENDING_TTL,
 });

 return api.reply(
 `*Task Reinkarnasi aktif*\n` +
 `Biaya: *${COST}$*, syarat level *${REQ_LEVEL}*.\n` +
 `Ketik *YES* atau *YA* di grup ini untuk menjalankan reinkarnasi.\n` +
 `Batal: *${prefix}cancel*\n` +
 `Berlaku 2 menit.`,
 );
 },

 hasPendingSelection(chatJid, senderNumber, quotedMessageId, text) {
 const k = key(chatJid, senderNumber);
 const entry = pending.get(k);
 if (!entry || entry.expiresAt <= Date.now()) {
 pending.delete(k);
 return false;
 }
 return isYes(text);
 },

 async onReply({ api, event, text, usersData }) {
 if (!event.isGroup) {
 await api.reply("Konfirmasi reinkarnasi harus di *grup*.");
 return true;
 }
 const k = key(event.chatJid, event.senderNumber);
 const entry = pending.get(k);
 if (!entry || entry.expiresAt <= Date.now()) {
 pending.delete(k);
 await usersData.clearTask(event.senderNumber).catch(() => {});
 await api.reply("Task reinkarnasi sudah kedaluwarsa. Ketik .rein lagi.");
 return true;
 }
 if (!isYes(text)) return false;

 pending.delete(k);
 try {
 await doReincarnate({ api, event, usersData });
 } finally {
 await usersData.clearTask(event.senderNumber).catch(() => {});
 }
 return true;
 },
};
