const grp = require("./lib/gameGroup");

const TASK = "RPS";
const MAX_LOSE = 3;
const ROUND_MS = 45 * 1000; // waktu tiap ronde
const COOLDOWN_MS = 5 * 60 * 1000;
const RATE = 0.5; // dollar per point
const MAX_GAIN = 5; // point per kemenangan = streak, maksimal 5

const sessions = new Map(); // nomor -> sesi
const cooldowns = new Map(); // nomor -> waktu bebas (ms)

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const money = (n) => `$${r2(n).toFixed(2)}`;

const NAMES = { r: "Rock", p: "Paper", s: "Scissors" };
const BEATS = { r: "s", p: "r", s: "p" }; // kunci mengalahkan nilai
const ALIASES = {
  r: "r", rock: "r", batu: "r",
  p: "p", paper: "p", kertas: "p",
  s: "s", scissors: "s", scissor: "s", gunting: "s",
};
const CHOICES = Object.keys(NAMES);

/** "r" / "p" / "s" (atau nama lengkap) -> kunci pilihan, atau null. */
function parseChoice(text) {
  return ALIASES[String(text || "").trim().toLowerCase()] || null;
}

/** Hasil satu ronde: "win" | "lose" | "draw". */
function judge(me, bot) {
  if (me === bot) return "draw";
  return BEATS[me] === bot ? "win" : "lose";
}

const header = (s) => `# RPS Game\n\n*Streak*: ${s.streak}\n*Point*: ${s.total}`;
const hint = (s) => `Balas dengan *r* (rock), *p* (paper), atau *s* (scissors). Waktu ${ROUND_MS / 1000} detik. Kalah ${s.lose}/${MAX_LOSE}.`;

function roundText(s, { bot, me, gain, result }) {
  const lines = [
    "# RPS Game",
    "",
    `Bot: ${bot ? NAMES[bot] : "-"},`,
    `Kamu: ${me ? NAMES[me] : "(tidak menjawab)"},`,
    `*Streak:* ${s.streak}`,
    `*Point:*  ${r2(s.total - gain)}+${gain}`,
    "",
  ];
  if (result === "win") lines.push(`Kamu menang +${gain} point`);
  else if (result === "draw") lines.push("Seri");
  else lines.push(me ? `Kamu kalah ${s.lose}/${MAX_LOSE}` : `Waktu habis, kamu kalah ${s.lose}/${MAX_LOSE}`);
  return lines.join("\n");
}

async function finish(s, usersData, reason) {
  clearTimeout(s.timer);
  sessions.delete(s.nomor);
  const reward = r2(RATE * s.total);
  if (reward > 0) await usersData.addMoney(s.nomor, reward);
  if (!s.exempt) cooldowns.set(s.nomor, Date.now() + COOLDOWN_MS);
  await usersData.clearTask(s.nomor).catch(() => {});
  const text = [
    "*RPS Game selesai*",
    reason,
    `*Menang:* ${s.wins} kali`,
    `*Total point:* ${s.total}`,
    `*Reward:* ${money(reward)} (${RATE} x ${s.total})`,
    `Main lagi setelah cooldown ${COOLDOWN_MS / 60000} menit.`,
  ].join("\n");
  await grp.announce(s.api, usersData, s.nomor, text);
  return text;
}

/** Terapkan hasil satu ronde ke sesi. Mengembalikan teks yang harus dikirim. */
async function play(s, usersData, me) {
  const bot = CHOICES[Math.floor(Math.random() * CHOICES.length)];
  const result = me ? judge(me, bot) : "lose";
  let gain = 0;
  if (result === "win") {
    s.streak += 1;
    s.wins += 1;
    usersData.maxStat(s.nomor, "rps_streak", s.streak);
    gain = Math.min(MAX_GAIN, s.streak);
    s.total = r2(s.total + gain);
  } else if (result === "lose") {
    s.streak = 0;
    s.lose += 1;
  }
  let text = roundText(s, { bot, me, gain, result });
  if (s.lose >= MAX_LOSE) {
    text += `\n\n${await finish(s, usersData, `Kalah ${MAX_LOSE}/${MAX_LOSE}.`)}`;
  } else {
    text += `\n\n${hint(s)}`;
    arm(s, usersData);
  }
  return text;
}

function arm(s, usersData) {
  clearTimeout(s.timer);
  s.round = (s.round || 0) + 1;
  const round = s.round;
  s.timer = setTimeout(async () => {
    try {
      if (sessions.get(s.nomor) !== s || s.round !== round) return;
      const u = await usersData.get(s.nomor);
      if (u?.task !== TASK) { sessions.delete(s.nomor); return; }
      const text = await play(s, usersData, null);
      await s.api.sendMessage(text, s.chatJid).catch((e) => console.warn(`[rps] kirim timeout gagal: ${e.message}`));
    } catch (e) { console.warn(`[rps] timeout gagal: ${e.message}`); }
  }, ROUND_MS + 50);
  s.timer.unref?.();
}

module.exports = {
  config: {
    name: "rps",
    aliases: ["suit", "rockpaperscissors"],
    cooldown: 0,
    description: "Rock Paper Scissors melawan bot (WhatsApp di chat pribadi, Facebook di grup)",
    usage: "rps | rps stop",
    category: "Minigame",
    price: 0,
    role: 0,
  },
  _judge: judge,
  _parseChoice: parseChoice,
  hasPendingSelection(chatJid, nomor, quotedId, text, event) {
    if (!grp.acceptsAnswer(event, quotedId)) return false;
    return sessions.has(String(nomor)) && !!parseChoice(text);
  },
  async onReply({ api, event, text, usersData }) {
    const s = sessions.get(String(event.senderNumber));
    if (!s) return false;
    const u = await usersData.get(s.nomor);
    if (u?.task !== TASK) { clearTimeout(s.timer); sessions.delete(s.nomor); return false; }
    const me = parseChoice(text);
    if (!me) return false;
    s.api = api;
    s.chatJid = event.chatJid;
    clearTimeout(s.timer);
    await api.reply(await play(s, usersData, me));
    return true;
  },
  async onStart({ api, args, event, usersData, prefix, role }) {
    const nomor = event.senderNumber;
    const sub = String(args[0] || "").toLowerCase();
    await grp.remember(usersData, event);

    if (sub === "stop") {
      const s = sessions.get(nomor);
      if (!s) return api.reply("Tidak ada permainan RPS yang sedang berjalan.");
      s.api = api;
      return api.reply(await finish(s, usersData, "Permainan dihentikan."));
    }

    const user = await usersData.get(nomor);
    if (user?.task && user.task !== TASK) return api.reply(`Kamu masih dalam task: *${user.task}*.\nKetik ${prefix}cancel untuk membatalkan.`);
    const viaDm = event.isGroup && !grp.fbGroup(event);
    if (sessions.has(nomor)) {
      if (viaDm) return api.reply("Permainan masih berjalan, lanjutkan di DM bot.");
      return api.reply(`Permainan masih berjalan.\n\n${hint(sessions.get(nomor))}\nKetik ${prefix}rps stop untuk berhenti dan mengambil reward.`);
    }
    const left = (role >= 2 ? 0 : cooldowns.get(nomor) || 0) - Date.now();
    if (left > 0) {
      if (user?.task === TASK) await usersData.clearTask(nomor).catch(() => {});
      return api.reply(`Cooldown RPS: tunggu ${Math.ceil(left / 60000)} menit lagi.`);
    }

    const dmJid = await grp.dmTarget(usersData, nomor, event);
    const s = { exempt: role >= 2, nomor, chatJid: viaDm ? dmJid : event.chatJid, api, streak: 0, total: 0, wins: 0, lose: 0, round: 0 };
    sessions.set(nomor, s);
    await usersData.setTask(nomor, TASK);
    arm(s, usersData);
    const rules = `${header(s)}\n\n${hint(s)}\nPoint tiap menang = streak (maksimal ${MAX_GAIN}), reward ${money(RATE)} per point.`;
    if (!viaDm) return api.reply(rules + (event.isGroup ? grp.REPLY_HINT : ""));
    try {
      await api.sendMessage(rules, dmJid);
    } catch (e) {
      console.warn(`[rps] kirim ke DM (${dmJid}) gagal: ${e?.message || e}`);
      clearTimeout(s.timer);
      sessions.delete(nomor);
      await usersData.clearTask(nomor).catch(() => {});
      return api.reply(`Gagal mengirim permainan ke DM. Kirim pesan ke bot secara pribadi lebih dulu, lalu coba lagi.\nAlasan: ${String(e?.message || e).slice(0, 300)}`);
    }
    return api.reply("Gameplay RPS sudah dimulai, silahkan periksa DM bot anda.");
  },
};
