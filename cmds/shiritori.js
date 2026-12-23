const WORDS = require("./lib/gswWords");
const grp = require("./lib/gameGroup"); // cadangan kata awal bila API gagal

const BASE = process.env.GSW_API_BASE || "https://supaniga-streams.lovable.app";
const API = { id: "guestwordID", en: "guestwordEN" };
const TASK = "Shiritori";
const MAX_WRONG = 5;
const IDLE_MS = 60 * 1000; // batas waktu menjawab tiap giliran: 1 menit
const COOLDOWN_MS = 15 * 60 * 1000;
const RATE = 1.5; // dollar per total point (sama dengan gsw)
const POINT = 0.25; // point per kata benar (gsw: 0.75, jadi 3x lebih kecil)

const sessions = new Map(); // nomor -> sesi
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fmt = (n) => parseFloat(Number(n).toFixed(2)).toString();
const money = (n) => `$${r2(n).toFixed(2)}`;
const LANG = { id: "ID", en: "EN" };

async function apiJson(p) {
  const res = await fetch(`${BASE}${p}`, { headers: { accept: "application/json", "user-agent": "SupanigaMX" } });
  if (!res.ok) throw new Error(`API kamus error (${res.status})`);
  return res.json();
}
const pickWord = (json) => {
  const d = json?.data ?? json;
  if (typeof d === "string") return d;
  for (const k of ["word", "kata", "name", "text", "value"]) if (typeof d?.[k] === "string") return d[k];
  return null;
};
const okWord = (w) => typeof w === "string" && /^[\p{L}]{2,20}$/u.test(w.trim());
const last = (w) => w[w.length - 1];

async function startWord(lang) {
  try {
    const w = String(pickWord(await apiJson(`/api/${API[lang]}/gachaPull`)) || "").trim().toLowerCase();
    if (okWord(w) && w.length >= 3) return w;
  } catch (e) { console.warn(`[shiritori] kata awal dari API gagal: ${e.message}`); }
  const list = WORDS[lang];
  return list[Math.floor(Math.random() * list.length)];
}

/** Validasi kata user sekaligus ambil kata sambungan bot lewat getEnd. Hasil: {valid:false} | {valid:true, word} | lempar error API. */
async function getEnd(lang, word, used) {
  let valid = true;
  for (let i = 0; i < 4; i++) {
    const j = await apiJson(`/api/${API[lang]}/getEnd?${encodeURIComponent(word)}`);
    const d = j?.data ?? j;
    if (d?.valid === false || d?.valid === "false") return { valid: false };
    const w = String(d?.word || "").trim().toLowerCase();
    if (okWord(w) && w[0] === last(word) && !used.has(w)) return { valid, word: w };
  }
  return { valid, word: null }; // kata user sah, tapi bot kehabisan kata baru
}

const prompt = (s) => [
  `*Shiritori ${LANG[s.lang]}*`,
  `Kata bot: *${s.botWord}*`,
  `Sambung dengan huruf: *${last(s.botWord).toUpperCase()}*`,
  `Kata terpakai: ${s.used.size}`,
  `Point: ${fmt(POINT)} per kata (total ${fmt(s.total)})`,
  `Salah: ${s.wrong}/${MAX_WRONG}`,
].join("\n");

async function finish(s, usersData, reason) {
  clearTimeout(s.timer);
  sessions.delete(s.nomor);
  const reward = r2(RATE * s.total);
  if (reward > 0) await usersData.addMoney(s.nomor, reward);
  if (!s.exempt) await usersData.setSkCooldown(s.nomor, Date.now() + COOLDOWN_MS);
  await usersData.clearTask(s.nomor);
  const text = [
    `*Shiritori ${LANG[s.lang]} selesai*`,
    reason,
    `*Kata kamu yang benar:* ${s.correct}`,
    `*Total point:* ${fmt(s.total)}`,
    `*Reward:* ${money(RATE * s.total)} (${fmt(RATE)} x ${fmt(s.total)})`,
    "Main lagi setelah cooldown 15 menit.",
  ].join("\n");
  await grp.announce(s.api, usersData, s.nomor, text);
  return text;
}

function arm(s, usersData) {
  clearTimeout(s.timer);
  s.timer = setTimeout(async () => {
    try {
      if (sessions.get(s.nomor) !== s) return;
      const u = await usersData.get(s.nomor);
      if (u?.task !== TASK) { sessions.delete(s.nomor); return; }
      const text = await finish(s, usersData, "Waktu habis: tidak ada jawaban selama 1 menit.");
      await s.api.sendMessage(text, s.chatJid).catch(() => {});
    } catch (e) { console.warn(`[shiritori] timeout gagal: ${e.message}`); }
  }, IDLE_MS);
  s.timer.unref?.();
}

module.exports = {
  config: {
    name: "shiritori",
    aliases: ["sambungkata", "sk"],
    cooldown: 0,
    description: "Sambung kata dengan bot (huruf akhir = huruf awal). Bahasa: id / en",
    usage: "shiritori <id|en> | shiritori stop",
    category: "Minigame",
    price: 0,
    role: 0,
    groupOnly: true,
    dmSubs: ["stop", "skip"],
  },
  hasPendingSelection(chatJid, nomor, quotedId, text, event) {
    if (!grp.acceptsAnswer(event, quotedId)) return false;
    return sessions.has(String(nomor)) && /^[\p{L}]{1,30}$/u.test(String(text || "").trim());
  },
  async onReply({ api, event, text, usersData }) {
    const s = sessions.get(String(event.senderNumber));
    if (!s) return false;
    const u = await usersData.get(s.nomor);
    if (u?.task !== TASK) { clearTimeout(s.timer); sessions.delete(s.nomor); return false; }
    s.api = api;
    s.chatJid = event.chatJid;
    const word = String(text).trim().toLowerCase();

    const wrong = async (why) => {
      s.wrong += 1;
      if (s.wrong >= MAX_WRONG) return api.reply(await finish(s, usersData, `${why}\nSalah ${MAX_WRONG}/${MAX_WRONG}.`));
      arm(s, usersData);
      return api.reply(`*Salah* ${why}\n\n${prompt(s)}`);
    };

    if (word[0] !== last(s.botWord)) return wrong(`Kata harus diawali huruf *${last(s.botWord).toUpperCase()}*.`);
    if (word.length < 2) return wrong("Kata terlalu pendek.");
    if (s.used.has(word)) return wrong(`Kata *${word}* sudah dipakai.`);

    let res;
    try {
      res = await getEnd(s.lang, word, s.used);
    } catch (e) {
      console.warn(`[shiritori] API gagal: ${e.message}`);
      arm(s, usersData);
      return api.reply("API kamus sedang bermasalah, jawabanmu belum dihitung. Coba kirim lagi sebentar lagi.");
    }
    if (!res.valid) return wrong(`Kata *${word}* tidak ada di kamus.`);

    s.used.add(word);
    s.correct += 1;
    usersData.bumpStat(s.nomor, "shiritori", 1);
    s.total = r2(s.total + POINT);
    if (!res.word) {
      s.total = r2(s.total + POINT * 4); // bonus: bot kehabisan kata
      return api.reply(await finish(s, usersData, "Bot kehabisan kata. Kamu menang, bonus +1 point."));
    }
    s.used.add(res.word);
    s.botWord = res.word;
    arm(s, usersData);
    return api.reply(`*Benar* +${fmt(POINT)} point\n\n${prompt(s)}`);
  },
  async onStart({ api, args, event, usersData, prefix, role }) {
    const nomor = event.senderNumber;
    const sub = String(args[0] || "").toLowerCase();
    await grp.remember(usersData, event);

    if (sub === "stop") {
      const s = sessions.get(nomor);
      if (!s) return api.reply("Tidak ada permainan Shiritori yang sedang berjalan.");
      return api.reply(await finish(s, usersData, "Permainan dihentikan."));
    }
    if (!API[sub]) return api.reply(`Gunakan: ${prefix}shiritori <id|en>\nContoh: ${prefix}shiritori id\nBot memberi kata, kamu membalas dengan kata berawalan huruf terakhir kata bot. Soal dikirim ke chat pribadi, tidak ada skip. Maksimal salah ${MAX_WRONG}.`);

    const user = await usersData.get(nomor);
    if (user?.task && user.task !== TASK) return api.reply(`Kamu masih dalam task: *${user.task}*.\nKetik ${prefix}cancel untuk membatalkan.`);
    if (sessions.has(nomor)) {
      if (event.isGroup && !grp.fbGroup(event)) return api.reply("Permainan masih berjalan, lanjutkan di DM bot.");
      return api.reply(`Permainan masih berjalan.\n\n${prompt(sessions.get(nomor))}\n\nKetik ${prefix}shiritori stop untuk berhenti dan mengambil reward.`);
    }
    const left = (role >= 2 ? 0 : await usersData.skCooldown(nomor)) - Date.now();
    if (left > 0) {
      if (user?.task === TASK) await usersData.clearTask(nomor);
      return api.reply(`Cooldown Shiritori: tunggu ${Math.ceil(left / 60000)} menit lagi.`);
    }

    const dmJid = await grp.dmTarget(usersData, nomor, event);
    const botWord = await startWord(sub);
    const viaDm = event.isGroup && !grp.fbGroup(event);
    const s = { exempt: role >= 2, nomor, chatJid: viaDm ? dmJid : event.chatJid, api, lang: sub, wrong: 0, correct: 0, total: 0, botWord, used: new Set([botWord]) };
    sessions.set(nomor, s);
    await usersData.setTask(nomor, TASK);
    arm(s, usersData);
    const rules = `${prompt(s)}\n\nBalas dengan satu kata berawalan huruf *${last(botWord).toUpperCase()}*. Kata harus ada di kamus dan belum dipakai. Tidak ada skip. Maksimal salah ${MAX_WRONG}, berhenti jika tidak menjawab dalam 1 menit. Reward ${money(RATE * POINT)} per kata benar.`;
    if (!viaDm) return api.reply(rules + (event.isGroup ? grp.REPLY_HINT : ""));
    try {
      await api.sendMessage(rules, dmJid);
    } catch (e) {
      console.warn(`[shiritori] kirim ke DM (${dmJid}) gagal: ${e?.message || e}`);
      clearTimeout(s.timer);
      sessions.delete(nomor);
      await usersData.clearTask(nomor);
      return api.reply(`Gagal mengirim soal ke DM. Kirim pesan ke bot secara pribadi lebih dulu, lalu coba lagi.\nAlasan: ${String(e?.message || e).slice(0, 300)}`);
    }
    return api.reply(`Gameplay Shiritori ${LANG[sub]} sudah dimulai, silahkan periksa DM bot anda.`);
  },
};
