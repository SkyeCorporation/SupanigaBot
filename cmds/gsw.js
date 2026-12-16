const WORDS = require("./lib/gswWords");

const TASK = "Guest Word";
const MAX_WRONG = 5;
const IDLE_MS = 15 * 60 * 1000;
const COOLDOWN_MS = 15 * 60 * 1000;
const RATE = 1.5; // dollar per total point
const FULL = 0.75; // point soal tanpa salah
const STEP = 0.25; // pengurang tiap salah di soal yang sama

const sessions = new Map(); // "chat:nomor" -> sesi
const key = (chat, nomor) => `${chat}:${nomor}`;
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fmt = (n) => parseFloat(Number(n).toFixed(2)).toString();
const money = (n) => `$${r2(n).toFixed(2)}`;
const LANG = { id: "ID", en: "EN" };

function newWord(lang, previous) {
  const list = WORDS[lang];
  let w;
  do { w = list[Math.floor(Math.random() * list.length)]; } while (w === previous && list.length > 1);
  const hide = Math.floor(Math.random() * w.length);
  const masked = [...w].map((c, i) => (i === hide ? "_" : c)).join("");
  return { word: w, masked: masked[0].toUpperCase() + masked.slice(1) };
}
const qPoint = (s) => Math.max(0, r2(FULL - STEP * s.qWrong));
const prompt = (s) => [
  `*Guest Word ${LANG[s.lang]}*`,
  `Kata: ${s.masked}`,
  `Huruf: ${s.word.length}`,
  `Point: ${fmt(qPoint(s))} (total ${fmt(s.total)})`,
  `Salah: ${s.wrong}/${MAX_WRONG}`,
].join("\n");

async function finish(s, usersData, reason) {
  clearTimeout(s.timer);
  sessions.delete(s.k);
  const reward = r2(RATE * s.total);
  if (reward > 0) await usersData.addMoney(s.nomor, reward);
  await usersData.setGswCooldown(s.nomor, Date.now() + COOLDOWN_MS);
  await usersData.clearTask(s.nomor);
  return [
    `*Guest Word ${LANG[s.lang]} selesai*`,
    reason,
    `*Benar:* ${s.correct} kata`,
    `*Total point:* ${fmt(s.total)}`,
    `*Reward:* ${money(RATE * s.total)} (${fmt(RATE)} x ${fmt(s.total)})`,
    "Main lagi setelah cooldown 15 menit.",
  ].join("\n");
}

function arm(s, usersData) {
  clearTimeout(s.timer);
  s.timer = setTimeout(async () => {
    try {
      if (sessions.get(s.k) !== s) return;
      const u = await usersData.get(s.nomor);
      if (u?.task !== TASK) { clearTimeout(s.timer); sessions.delete(s.k); return; }
      const text = await finish(s, usersData, `Waktu habis: tidak ada jawaban selama 15 menit. Kata terakhir: *${s.word}*`);
      await s.api.sendMessage(text, s.chatJid).catch(() => {});
    } catch (e) { console.warn(`[gsw] timeout gagal: ${e.message}`); }
  }, IDLE_MS);
  s.timer.unref?.();
}

module.exports = {
  config: {
    name: "gsw",
    aliases: ["guestword"],
    cooldown: 0,
    description: "Tebak kata yang satu hurufnya disensor (chat pribadi). Bahasa: id / en",
    usage: "gsw <id|en> | gsw stop",
    category: "Game",
    price: 0,
    role: 0,
  },
  hasPendingSelection(chatJid, nomor, quotedId, text) {
    const s = sessions.get(key(chatJid, nomor));
    return !!s && /^[\p{L}'-]{1,40}$/u.test(String(text || "").trim());
  },
  async onReply({ api, event, text, usersData }) {
    const k = key(event.chatJid, event.senderNumber);
    const s = sessions.get(k);
    if (!s) return false;
    const u = await usersData.get(s.nomor);
    if (u?.task !== TASK) { clearTimeout(s.timer); sessions.delete(k); return false; }
    s.api = api;
    const guess = String(text).trim().toLowerCase();
    if (guess === s.word) {
      const gain = qPoint(s);
      s.total = r2(s.total + gain);
      s.correct += 1;
      s.qWrong = 0;
      const next = newWord(s.lang, s.word);
      Object.assign(s, next);
      arm(s, usersData);
      await api.reply(`*Benar* +${fmt(gain)} point\n\n${prompt(s)}`);
      return true;
    }
    s.wrong += 1;
    s.qWrong += 1;
    if (s.wrong >= MAX_WRONG) {
      const msg = await finish(s, usersData, `Salah ${MAX_WRONG}/${MAX_WRONG}. Jawaban: *${s.word}*`);
      await api.reply(msg);
      return true;
    }
    arm(s, usersData);
    await api.reply(`*Salah*\n\n${prompt(s)}`);
    return true;
  },
  async onStart({ api, args, event, usersData, prefix }) {
    const nomor = event.senderNumber;
    const k = key(event.chatJid, nomor);
    const sub = String(args[0] || "").toLowerCase();

    if (sub === "stop") {
      const s = sessions.get(k);
      if (!s) return api.reply("Tidak ada permainan Guest Word yang sedang berjalan.");
      return api.reply(await finish(s, usersData, "Permainan dihentikan."));
    }
    if (!WORDS[sub]) return api.reply(`Gunakan: ${prefix}gsw <id|en>\nContoh: ${prefix}gsw id\nHanya bisa dimainkan di chat pribadi. Maksimal salah ${MAX_WRONG}.`);
    if (event.isGroup) return api.reply("Guest Word hanya bisa dimainkan di chat pribadi dengan bot.");

    const user = await usersData.get(nomor);
    if (user?.task && user.task !== TASK) return api.reply(`Kamu masih dalam task: *${user.task}*.\nKetik ${prefix}cancel untuk membatalkan.`);
    if (sessions.has(k)) return api.reply(`Permainan masih berjalan.\n\n${prompt(sessions.get(k))}\n\nKetik ${prefix}gsw stop untuk berhenti dan mengambil reward.`);
    const left = (await usersData.gswCooldown(nomor)) - Date.now();
    if (left > 0) {
      if (user?.task === TASK) await usersData.clearTask(nomor);
      return api.reply(`Cooldown Guest Word: tunggu ${Math.ceil(left / 60000)} menit lagi.`);
    }

    const s = { k, nomor, chatJid: event.chatJid, api, lang: sub, wrong: 0, qWrong: 0, total: 0, correct: 0, ...newWord(sub) };
    sessions.set(k, s);
    await usersData.setTask(nomor, TASK);
    arm(s, usersData);
    return api.reply(`${prompt(s)}\n\nKetik jawabannya (huruf besar atau kecil bebas). Maksimal salah ${MAX_WRONG}, berhenti jika tidak menjawab 15 menit. Reward per kata tanpa salah ${money(RATE * FULL)}.`);
  },
};
