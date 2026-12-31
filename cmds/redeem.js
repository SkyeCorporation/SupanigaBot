const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "..", "codeRedeem.json");
const TZ = "Asia/Jakarta";

/** Dibaca ulang tiap perintah, jadi codeRedeem.json bisa diedit tanpa restart bot. */
function loadCodes() {
  try {
    const list = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return Array.isArray(list) ? list : [];
  } catch (e) {
    console.warn(`[redeem] codeRedeem.json tidak terbaca: ${e.message}`);
    return null;
  }
}

/** "expired" tanpa zona waktu (mis. "2026-12-20 23:59") dianggap jam Jakarta (WIB, UTC+7). */
function expiryOf(value) {
  if (!value) return null;
  let s = String(value).trim().replace(" ", "T");
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(s)) s += "+07:00";
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}
const wib = (t) => `${new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t))} WIB`;

module.exports = {
  config: {
    name: "redeem",
    aliases: ["kode"],
    cooldown: 3,
    description: "Tukar kode redeem dengan hadiah",
    usage: "redeem <kode>",
    category: "Economy",
    price: 0,
    role: 0,
  },
  _expiryOf: expiryOf,
  async onStart({ api, args, event, usersData, prefix }) {
    const input = String(args[0] || "").trim().toLowerCase();
    if (!input) return api.reply(`Gunakan: ${prefix}redeem <kode>\nContoh: ${prefix}redeem supanigaxskyecorp`);
    const codes = loadCodes();
    if (!codes) return api.reply("Daftar kode redeem tidak bisa dibaca. Hubungi admin.");
    const entry = codes.find((c) => String(c.code || "").toLowerCase() === input);
    if (!entry) return api.reply("Kode tidak ditemukan.");
    const exp = expiryOf(entry.expired);
    if (exp && Date.now() > exp) return api.reply(`Kode sudah kedaluwarsa sejak ${wib(exp)}.`);
    const money = Number(entry.reward?.money) || 0;
    const xp = Number(entry.reward?.exp) || 0;
    const r = await usersData.redeemClaim(entry.code, event.senderNumber, { limit: Number(entry.batasUser) || 0, money, exp: xp });
    if (r.status === "used") return api.reply("Kamu sudah pernah memakai kode ini.");
    if (r.status === "full") return api.reply("Kuota kode ini sudah habis.");
    const lines = ["*Redeem berhasil*", `*Kode:* ${entry.code}`];
    if (money) lines.push(`*Dollar:* +$${Math.round(money * 100) / 100}`);
    if (xp) lines.push(`*Experience:* +${Math.trunc(xp)} Exp${r.leveledUp ? ` (naik ${r.leveledUp} level)` : ""}`);
    lines.push(`*Saldo:* $${r.user.money} / *Level:* ${r.user.level}`);
    if (exp) lines.push(`Berlaku sampai ${wib(exp)}.`);
    // Achievement khusus kode ini (mis. merry-christmas -> Snowy Days!)
    let unlocked = null;
    if (entry.achievement) {
      try {
        const { getAchievement, renderAchievementCard } = require("./lib/achievements");
        const def = getAchievement(entry.achievement);
        const added = def ? await usersData.addAchievement(event.senderNumber, def.id) : null;
        if (added?.added) {
          lines.push(`*Achievement:* ${def.name} (${def.id})`);
          unlocked = { def, card: () => renderAchievementCard(def, r.user?.userID ?? 0) };
        }
      } catch (e) { console.warn(`[redeem] achievement gagal: ${e.message}`); }
    }
    await api.reply(lines.join("\n"));
    if (unlocked) {
      try { await api.sendMessage({ image: await unlocked.card(), caption: `*${unlocked.def.id}* ${unlocked.def.name}` }); }
      catch (e) { console.warn(`[redeem] kartu achievement gagal: ${e.message}`); }
    }
    return;
  },
};
