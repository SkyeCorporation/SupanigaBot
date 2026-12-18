const TZ = process.env.DAILY_TZ || "Asia/Jayapura";
const REWARD = { money: 5, exp: 250 };
const TTL = 5 * 60 * 1000;
const TASK = "Daily";
const pending = new Map();
const key = (chat, sender) => `${chat}:${sender}`;

/** Kunci hari (YYYY-MM-DD) pada zona waktu bot; klaim reset tiap pergantian hari, bukan tiap bot restart. */
const dayKey = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const untilReset = () => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((p) => [p.type, Number(p.value)]));
  const left = 86400 - (parts.hour * 3600 + parts.minute * 60 + parts.second);
  return `${Math.floor(left / 3600)} jam ${Math.floor((left % 3600) / 60)} menit`;
};

module.exports = {
  config: {
    name: "daily",
    aliases: ["claim"],
    cooldown: 3,
    description: "Klaim hadiah harian: Dollar atau Exp",
    usage: "daily",
    category: "Economy",
    price: 0,
    role: 0,
    task: TASK,
  },
  hasPendingSelection(chatJid, sender, quotedId, text) {
    const k = key(chatJid, sender);
    const p = pending.get(k);
    if (!p) return false;
    if (p.expiresAt <= Date.now()) { pending.delete(k); return false; }
    return /^(dollar|exp)$/i.test(String(text || "").trim());
  },
  async onReply({ api, event, text, usersData }) {
    const k = key(event.chatJid, event.senderNumber);
    if (!pending.has(k)) return false;
    const fresh = await usersData.get(event.senderNumber);
    if (fresh?.task !== TASK) { pending.delete(k); return false; }
    pending.delete(k);
    const choice = /^dollar$/i.test(String(text).trim()) ? "money" : "exp";
    const r = await usersData.claimDaily(event.senderNumber, dayKey(), { money: choice === "money" ? REWARD.money : 0, exp: choice === "exp" ? REWARD.exp : 0 });
    if (!r) return api.reply(`Daily hari ini sudah diklaim. Reset dalam ${untilReset()}.`);
    const lines = ["*Daily berhasil diklaim*", choice === "money" ? `*Dollar:* +$${REWARD.money}` : `*Experience:* +${REWARD.exp} Exp`];
    lines.push(choice === "money" ? `*Saldo Anda:* $${r.user.money}` : `*Level:* ${r.user.level} (${r.user.exp}/${r.user.expToNext} Exp)${r.leveledUp ? ` naik ${r.leveledUp} level` : ""}`);
    lines.push(`Daily berikutnya tersedia dalam ${untilReset()}.`);
    return api.reply(lines.join("\n"));
  },
  async onStart({ api, event, usersData }) {
    const n = event.senderNumber;
    if ((await usersData.lastDaily(n)) === dayKey()) {
      await usersData.clearTask(n);
      return api.reply(`Daily hari ini sudah diklaim. Reset dalam ${untilReset()}.`);
    }
    pending.set(key(event.chatJid, n), { expiresAt: Date.now() + TTL });
    return api.reply(`*Claim Daily*\n- Dollar: $${REWARD.money}\n- Experience: ${REWARD.exp} Exp\nKetik *Dollar* atau *Exp* untuk memilih hadiah. Hanya satu pilihan per hari. Ketik .cancel untuk batal.`);
  },
};
