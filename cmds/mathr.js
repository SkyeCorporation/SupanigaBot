const grp = require("./lib/gameGroup");
const { LEVELS, makeQuestion } = require("./lib/mathrGen");

const TASK = "Math Random";
const MAX_WRONG = 5;
const QUESTION_MS = 60 * 1000; // batas waktu tiap soal
const COOLDOWN_MS = 15 * 60 * 1000;
const RATE = 1.5; // dollar per total point (sama dengan gsw dan shiritori)

const sessions = new Map(); // nomor -> sesi
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fmt = (n) => parseFloat(Number(n).toFixed(2)).toString();
const money = (n) => `$${r2(n).toFixed(2)}`;

// Hitung mundur langsung: pesan soal diedit tiap TICK_MS (WhatsApp saja). Atur MATHR_TICK_MS=0 untuk mematikan.
const TICK_MS = process.env.MATHR_TICK_MS != null && process.env.MATHR_TICK_MS !== "" ? Number(process.env.MATHR_TICK_MS) : 5000;

const left = (s) => (Math.max(0, s.deadline - Date.now()) / 1000).toFixed(2);
const prompt = (s) => [
  "*Mathr Gameplay*",
  `Soal: *${s.q.text}*`,
  `Point: ${fmt(LEVELS[s.level].point)}`,
  `Benar: ${s.correct}`,
  `Salah: ${s.wrong}/${MAX_WRONG}`,
  "",
  `Waktu Tersisa ${left(s)}s`,
].join("\n");

/** Teks lengkap pesan soal (waktu dihitung saat dipanggil). */
const compose = (s) => [s.head, prompt(s), s.tail].filter(Boolean).join("\n\n");

function stopTick(s) {
  if (s.tick) clearInterval(s.tick);
  s.tick = null;
  s.key = null;
}

/** Kirim pesan soal lalu mulai mengedit waktunya tiap beberapa detik. via: "reply" (balas pesan user) atau "send" (ke chatJid). */
async function post(s, api, via, head = "", tail = "") {
  stopTick(s);
  s.head = head;
  s.tail = tail;
  const q = s.q;
  const text = compose(s);
  const res = via === "reply" ? await api.reply(text) : await api.sendMessage(text, s.chatJid);
  if (TICK_MS > 0 && res?.key && api.platform !== "facebook") {
    const key = res.key;
    const to = key.remoteJid || s.chatJid;
    s.key = key;
    s.tick = setInterval(async () => {
      try {
        if (sessions.get(s.nomor) !== s || s.q !== q || s.key !== key || s.deadline - Date.now() < TICK_MS / 2) return stopTick(s);
        await api.sendMessage({ text: compose(s), edit: key }, to);
      } catch (e) {
        console.warn(`[mathr] edit waktu gagal: ${e.message}`);
        stopTick(s);
      }
    }, TICK_MS);
    s.tick.unref?.();
  }
  return res;
}

function nextQuestion(s, usersData) {
  stopTick(s);
  s.q = makeQuestion(s.level, s.q?.text);
  s.deadline = Date.now() + QUESTION_MS;
  arm(s, usersData);
}

async function finish(s, usersData, reason) {
  clearTimeout(s.timer);
  stopTick(s);
  sessions.delete(s.nomor);
  const reward = r2(RATE * s.total);
  if (reward > 0) await usersData.addMoney(s.nomor, reward);
  if (!s.exempt) await usersData.setMrCooldown(s.nomor, Date.now() + COOLDOWN_MS);
  await usersData.clearTask(s.nomor);
  const text = [
    `*Mathr ${LEVELS[s.level].name} selesai*`,
    reason,
    `*Benar:* ${s.correct} soal`,
    `*Total point:* ${fmt(s.total)}`,
    `*Reward:* ${money(RATE * s.total)} (${fmt(RATE)} x ${fmt(s.total)})`,
    "Main lagi setelah cooldown 15 menit.",
  ].join("\n");
  await grp.announce(s.api, usersData, s.nomor, text);
  return text;
}

/** Salah (atau waktu habis): tidak mengurangi point, langsung ganti soal. Mengirim pesan hasil + soal baru (atau penutup bila sudah 5 salah). */
async function missed(s, usersData, head, api, via) {
  const old = s.q;
  s.wrong += 1;
  if (s.wrong >= MAX_WRONG) {
    const text = await finish(s, usersData, `${head} Jawaban: *${old.answer}*\nSalah ${MAX_WRONG}/${MAX_WRONG}.`);
    return via === "reply" ? api.reply(text) : api.sendMessage(text, s.chatJid);
  }
  nextQuestion(s, usersData);
  return post(s, api, via, `${head} Jawaban: *${old.answer}*`);
}

function arm(s, usersData) {
  clearTimeout(s.timer);
  const q = s.q;
  s.timer = setTimeout(async () => {
    try {
      if (sessions.get(s.nomor) !== s || s.q !== q) return;
      const u = await usersData.get(s.nomor);
      if (u?.task !== TASK) { sessions.delete(s.nomor); return; }
      await missed(s, usersData, "*Waktu habis.*", s.api, "send");
    } catch (e) { console.warn(`[mathr] timeout gagal: ${e.message}`); }
  }, QUESTION_MS + 50);
  s.timer.unref?.();
}

module.exports = {
  config: {
    name: "mathr",
    aliases: ["mathrandom", "mr"],
    cooldown: 0,
    description: "Soal matematika acak (chat pribadi) untuk menambah point. Level: easy, normal, hard, extreme, god",
    usage: "mathr <easy|normal|hard|extreme|god> | mathr stop",
    category: "Minigame",
    price: 0,
    role: 0,
    groupOnly: true,
    dmSubs: ["stop", "skip"],
  },
  hasPendingSelection(chatJid, nomor, quotedId, text, event) {
    if (!grp.acceptsAnswer(event, quotedId)) return false;
    return sessions.has(String(nomor)) && /^-?\d{1,18}(?:[.,]\d+)?$/.test(String(text || "").trim());
  },
  async onReply({ api, event, text, usersData }) {
    const s = sessions.get(String(event.senderNumber));
    if (!s) return false;
    const u = await usersData.get(s.nomor);
    if (u?.task !== TASK) { clearTimeout(s.timer); sessions.delete(s.nomor); return false; }
    s.api = api;
    s.chatJid = event.chatJid;
    const guess = Number(String(text).trim().replace(",", "."));
    if (!Number.isFinite(guess)) return false;
    if (Date.now() > s.deadline) { await missed(s, usersData, "*Waktu habis.*", api, "reply"); return true; }
    if (Math.abs(guess - s.q.answer) < 1e-9) {
      const gain = LEVELS[s.level].point;
      s.total = r2(s.total + gain);
      s.correct += 1;
      if (s.level === "hard") usersData.bumpStat(s.nomor, "mathr_hard", 1);
      nextQuestion(s, usersData);
      await post(s, api, "reply", `*Benar* +${fmt(gain)} point`);
      return true;
    }
    await missed(s, usersData, "*Salah.*", api, "reply");
    return true;
  },
  async onStart({ api, args, event, usersData, prefix, role }) {
    const nomor = event.senderNumber;
    const sub = String(args[0] || "").toLowerCase();
    await grp.remember(usersData, event);

    if (sub === "stop") {
      const s = sessions.get(nomor);
      if (!s) return api.reply("Tidak ada permainan Mathr yang sedang berjalan.");
      s.api = api;
      return api.reply(await finish(s, usersData, "Permainan dihentikan."));
    }
    if (!LEVELS[sub]) {
      return api.reply([
        `*Mathr - Math Random*`,
        `Gunakan: *${prefix}mathr <level>*`,
        Object.entries(LEVELS).map(([k, v]) => `*${k}* ${fmt(v.point)} point (${money(RATE * v.point)}) per soal`).join("\n"),
        `Soal dikirim ke chat pribadi. Waktu tiap soal 60 detik. Salah tidak mengurangi point, soal langsung diganti. Berhenti setelah salah ${MAX_WRONG} kali.`,
      ].join("\n"));
    }

    const user = await usersData.get(nomor);
    if (user?.task && user.task !== TASK) return api.reply(`Kamu masih dalam task: *${user.task}*.\nKetik ${prefix}cancel untuk membatalkan.`);
    if (sessions.has(nomor)) {
      if (event.isGroup && !grp.fbGroup(event)) return api.reply("Permainan masih berjalan, lanjutkan di DM bot.");
      return api.reply(`Permainan masih berjalan.\n\n${prompt(sessions.get(nomor))}\n\nKetik ${prefix}mathr stop untuk berhenti dan mengambil reward.`);
    }
    const wait = (role >= 2 ? 0 : await usersData.mrCooldown(nomor)) - Date.now();
    if (wait > 0) {
      if (user?.task === TASK) await usersData.clearTask(nomor);
      return api.reply(`Cooldown Mathr: tunggu ${Math.ceil(wait / 60000)} menit lagi.`);
    }

    const dmJid = await grp.dmTarget(usersData, nomor, event);
    const viaDm = event.isGroup && !grp.fbGroup(event);
    const s = { exempt: role >= 2, nomor, chatJid: viaDm ? dmJid : event.chatJid, api, level: sub, wrong: 0, correct: 0, total: 0, q: null, deadline: 0 };
    nextQuestion(s, usersData);
    sessions.set(nomor, s);
    await usersData.setTask(nomor, TASK);
    const rules = `Balas dengan angka jawabannya. Waktu tiap soal 60 detik. Salah atau waktu habis: soal diganti, point tidak berkurang. Maksimal salah ${MAX_WRONG}.`;
    if (!viaDm) { await post(s, api, "reply", "", rules + (event.isGroup ? grp.REPLY_HINT : "")); return; }
    try {
      await post(s, api, "send", "", rules);
    } catch (e) {
      console.warn(`[mathr] kirim ke DM (${dmJid}) gagal: ${e?.message || e}`);
      clearTimeout(s.timer);
      stopTick(s);
      sessions.delete(nomor);
      await usersData.clearTask(nomor);
      return api.reply(`Gagal mengirim soal ke DM. Kirim pesan ke bot secara pribadi lebih dulu, lalu coba lagi.\nAlasan: ${String(e?.message || e).slice(0, 300)}`);
    }
    return api.reply(`Gameplay Mathr ${LEVELS[sub].name} sudah dimulai, silahkan periksa DM bot anda.`);
  },
};
