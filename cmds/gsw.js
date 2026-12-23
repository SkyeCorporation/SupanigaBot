const WORDS = require("./lib/gswWords"); // cadangan bila API kamus tidak bisa dihubungi
const grp = require("./lib/gameGroup");

const BASE = process.env.GSW_API_BASE || "https://supaniga-streams.lovable.app";
const API = { id: "guestwordID", en: "guestwordEN" };

async function apiJson(p) {
  const res = await fetch(`${BASE}${p}`, { headers: { accept: "application/json", "user-agent": "SupanigaMX" } });
  if (!res.ok) throw new Error(`API kamus error (${res.status})`);
  return res.json();
}
/** Ambil string kata dari berbagai bentuk respons: {data:{word}}, {word}, {data:"kata"}, dst. */
function pickWord(json) {
  const d = json?.data ?? json;
  if (typeof d === "string") return d;
  for (const k of ["word", "kata", "name", "text", "value"]) if (typeof d?.[k] === "string") return d[k];
  return null;
}
const okWord = (w) => typeof w === "string" && /^[\p{L}]{4,14}$/u.test(w.trim());

const TASK = "Guest Word";
const MAX_WRONG = 5;
const MAX_SKIP = 3;
const IDLE_MS = 15 * 60 * 1000;
const COOLDOWN_MS = 15 * 60 * 1000;
const RATE = 1.5; // dollar per total point
const FULL = 0.75; // point soal tanpa salah
const STEP = 0.25; // pengurang tiap salah di soal yang sama

const sessions = new Map(); // "chat:nomor" -> sesi
// Sesi diikat ke nomor user (bukan JID chat): JID DM bisa berbentuk @lid, berbeda dari nomor@s.whatsapp.net.
const key = (_chat, nomor) => String(nomor);
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fmt = (n) => parseFloat(Number(n).toFixed(2)).toString();
const money = (n) => `$${r2(n).toFixed(2)}`;
const LANG = { id: "ID", en: "EN" };

async function newWord(lang, previous) {
  let w = null;
  for (let i = 0; i < 4 && !w; i++) {
    try {
      const cand = String(pickWord(await apiJson(`/api/${API[lang]}/gachaPull`)) || "").trim().toLowerCase();
      if (okWord(cand) && cand !== previous) w = cand;
    } catch (e) { console.warn(`[gsw] API kata gagal: ${e.message}`); break; }
  }
  if (!w) {
    const list = WORDS[lang];
    do { w = list[Math.floor(Math.random() * list.length)]; } while (w === previous && list.length > 1);
  }
  const hide = Math.floor(Math.random() * w.length);
  const masked = [...w].map((c, i) => (i === hide ? "_" : c)).join("");
  return { word: w, masked: masked[0].toUpperCase() + masked.slice(1), hide };
}

/** Tebakan lain yang cocok dengan pola (huruf lain sama) dan terdaftar di kamus dianggap benar. */
async function fitsAndValid(s, guess) {
  if (guess.length !== s.word.length) return false;
  for (let i = 0; i < guess.length; i++) if (i !== s.hide && guess[i] !== s.word[i]) return false;
  try {
    const j = await apiJson(`/api/${API[s.lang]}/cekWord?word=${encodeURIComponent(guess)}`);
    const v = j?.valid ?? j?.data?.valid;
    return v === true || v === "true";
  } catch { return false; }
}
const qPoint = (s) => Math.max(0, r2(FULL - STEP * s.qWrong));
const prompt = (s) => [
  `*Guest Word ${LANG[s.lang]}*`,
  `Kata: ${s.masked}`,
  `Huruf: ${s.word.length}`,
  `Point: ${fmt(qPoint(s))} (total ${fmt(s.total)})`,
  `Salah: ${s.wrong}/${MAX_WRONG}`,
  `Skip: ${s.skips}/${MAX_SKIP}`,
].join("\n");

/** Skip: ganti kata tanpa poin dan tanpa hitungan salah; maksimal MAX_SKIP per permainan. */
async function doSkip(s, api, usersData) {
  if (s.skips >= MAX_SKIP) return api.reply(`Batas skip habis (${s.skips}/${MAX_SKIP}).\n\n${prompt(s)}`);
  const old = s.word;
  s.skips += 1;
  s.qWrong = 0;
  Object.assign(s, await newWord(s.lang, old));
  arm(s, usersData);
  return api.reply(`*Skip* kata sebelumnya: *${old}*\n\n${prompt(s)}`);
}

async function finish(s, usersData, reason) {
  clearTimeout(s.timer);
  sessions.delete(s.k);
  const reward = r2(RATE * s.total);
  if (reward > 0) await usersData.addMoney(s.nomor, reward);
  if (!s.exempt) await usersData.setGswCooldown(s.nomor, Date.now() + COOLDOWN_MS);
  await usersData.clearTask(s.nomor);
  const text = [
    `*Guest Word ${LANG[s.lang]} selesai*`,
    reason,
    `*Benar:* ${s.correct} kata`,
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
    usage: "gsw <id|en> | gsw skip | gsw stop",
    category: "Minigame",
    price: 0,
    role: 0,
    groupOnly: true,
    dmSubs: ["stop", "skip"],
  },
  hasPendingSelection(chatJid, nomor, quotedId, text, event) {
    if (!grp.acceptsAnswer(event, quotedId)) return false; // jawaban di chat pribadi, atau reply di grup Facebook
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
    s.chatJid = event.chatJid; // JID DM yang sebenarnya, dipakai untuk pesan timeout
    const guess = String(text).trim().toLowerCase();
    if (guess === "skip" && s.word !== "skip") { await doSkip(s, api, usersData); return true; }
    if (guess === s.word || (await fitsAndValid(s, guess))) {
      const gain = qPoint(s);
      s.total = r2(s.total + gain);
      s.correct += 1;
      usersData.bumpStat(s.nomor, "gsw", 1);
      s.qWrong = 0;
      const next = await newWord(s.lang, s.word);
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
  async onStart({ api, args, event, usersData, prefix, role }) {
    const nomor = event.senderNumber;
    const dmJid = await grp.dmTarget(usersData, nomor, event);
    const viaDm = event.isGroup && !grp.fbGroup(event);
    const chatJid = viaDm ? dmJid : event.chatJid;
    const k = key(chatJid, nomor);
    const sub = String(args[0] || "").toLowerCase();
    await grp.remember(usersData, event);

    if (sub === "stop") {
      const s = sessions.get(k);
      if (!s) return api.reply("Tidak ada permainan Guest Word yang sedang berjalan.");
      return api.reply(await finish(s, usersData, "Permainan dihentikan."));
    }
    if (sub === "skip") {
      const cur = sessions.get(k);
      if (!cur) return api.reply(`Tidak ada permainan Guest Word yang sedang berjalan. Mulai dengan ${prefix}gsw <id|en>`);
      if (viaDm) return api.reply("Skip dilakukan di DM bot.");
      cur.api = api; cur.chatJid = event.chatJid;
      return doSkip(cur, api, usersData);
    }
    if (!WORDS[sub]) return api.reply(`Gunakan: ${prefix}gsw <id|en>\nContoh: ${prefix}gsw id\nHanya bisa dimainkan di chat pribadi. Maksimal salah ${MAX_WRONG}.`);

    const user = await usersData.get(nomor);
    if (user?.task && user.task !== TASK) return api.reply(`Kamu masih dalam task: *${user.task}*.\nKetik ${prefix}cancel untuk membatalkan.`);
    if (sessions.has(k)) return api.reply(`Permainan masih berjalan.\n\n${prompt(sessions.get(k))}\n\nKetik ${prefix}gsw stop untuk berhenti dan mengambil reward.`);
    const left = (role >= 2 ? 0 : await usersData.gswCooldown(nomor)) - Date.now();
    if (left > 0) {
      if (user?.task === TASK) await usersData.clearTask(nomor);
      return api.reply(`Cooldown Guest Word: tunggu ${Math.ceil(left / 60000)} menit lagi.`);
    }

    const s = { exempt: role >= 2, k, nomor, chatJid, api, lang: sub, wrong: 0, qWrong: 0, skips: 0, total: 0, correct: 0, ...(await newWord(sub)) };
    sessions.set(k, s);
    await usersData.setTask(nomor, TASK);
    arm(s, usersData);
    const rules = `${prompt(s)}\n\nKetik jawabannya (huruf besar atau kecil bebas). Maksimal salah ${MAX_WRONG}. Ketik skip untuk ganti kata (maksimal ${MAX_SKIP}). Berhenti jika tidak menjawab 15 menit. Reward per kata tanpa salah ${money(RATE * FULL)}.`;
    if (!viaDm) return api.reply(rules + (event.isGroup ? grp.REPLY_HINT : ""));
    try {
      await api.sendMessage(rules, dmJid);
    } catch (e) {
      console.warn(`[gsw] kirim ke DM (${dmJid}) gagal: ${e?.message || e}`);
      clearTimeout(s.timer);
      sessions.delete(k);
      await usersData.clearTask(nomor);
      return api.reply(`Gagal mengirim soal ke DM. Kirim pesan ke bot secara pribadi lebih dulu, lalu coba lagi.\nAlasan: ${String(e?.message || e).slice(0, 300)}`);
    }
    return api.reply(`Gameplay Guest Word ${LANG[sub]} sudah dimulai, silahkan periksa DM bot anda.`);
  },
};
