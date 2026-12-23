/**
 * leaderboard — papan peringkat user (gambar HD). Kategori: money (default), level, chat, cmd.
 */
const { svgToPng, esc, fontSafe, FONTS } = require("./lib/render");
const { svgIcon } = require("./lib/card-icons");

const TOP = 10;
const W = 1600;
const ROW_H = 92;
const HEAD_H = 250;
const H = HEAD_H + TOP * ROW_H + 120;

const MODES = {
  money: { title: "RICHEST", label: "Uang", icon: "coin", color: "#fbbf24", value: (u) => u.money, fmt: (v) => `$${Number(v).toLocaleString("id-ID", { maximumFractionDigits: 2 })}` },
  level: { title: "HIGHEST LEVEL", label: "Level", icon: "level", color: "#67e8f9", value: (u) => u.level * 1e9 + (u.exp || 0), fmt: (_, u) => `Level ${u.level}`, sub: (u) => `${Number(u.exp || 0).toLocaleString("id-ID")} EXP` },
  chat: { title: "MOST ACTIVE", label: "Chat", icon: "chat", color: "#4ade80", value: (u) => u.totalChat, fmt: (v) => `${Number(v).toLocaleString("id-ID")} chat` },
  cmd: { title: "COMMAND MASTER", label: "Command", icon: "command", color: "#c4b5fd", value: (u) => u.totalCommand, fmt: (v) => `${Number(v).toLocaleString("id-ID")} cmd` },
};
const MODE_ALIAS = { money: "money", uang: "money", dollar: "money", duit: "money", level: "level", lvl: "level", exp: "level", chat: "chat", pesan: "chat", cmd: "cmd", command: "cmd", perintah: "cmd" };

const MEDAL = ["#fbbf24", "#cbd5e1", "#d28b4f"];

function rank(users, mode) {
  const m = MODES[mode];
  return users
    .filter((u) => !u?.status?.banned)
    .map((u) => ({ u, v: Number(m.value(u)) || 0 }))
    .sort((a, b) => b.v - a.v || a.u.userID - b.u.userID)
    .slice(0, TOP);
}

async function renderLeaderboard(users, mode, viewerID) {
  const m = MODES[mode];
  const rows = rank(users, mode);
  const body = rows.map(({ u, v }, i) => {
    const y = HEAD_H + i * ROW_H;
    const top3 = i < 3;
    const c = top3 ? MEDAL[i] : "#94a3b8";
    const me = viewerID != null && Number(u.userID) === Number(viewerID);
    const name = fontSafe(u.nama, 24, `User ${u.userID}`);
    const sub = m.sub ? m.sub(u) : `Level ${u.level}`;
    return `
  <rect x="80" y="${y}" width="${W - 160}" height="${ROW_H - 12}" rx="22" fill="${top3 ? c : "#ffffff"}" fill-opacity="${top3 ? 0.09 : 0.035}" stroke="${me ? m.color : top3 ? c : "#ffffff"}" stroke-opacity="${me ? 0.9 : top3 ? 0.45 : 0.1}" stroke-width="${me ? 2.5 : 1.5}"/>
  <circle cx="156" cy="${y + 40}" r="32" fill="${c}" fill-opacity="${top3 ? 0.2 : 0.1}" stroke="${c}" stroke-opacity="0.6" stroke-width="2"/>
  <text x="156" y="${y + 52}" text-anchor="middle" font-family="${FONTS.display}" font-size="32" font-weight="800" fill="${c}">${i + 1}</text>
  ${top3 ? svgIcon("trophy", 1328, y + 18, 44, c, 1.6) : ""}
  <text x="224" y="${y + 38}" font-family="${FONTS.body}" font-size="38" font-weight="700" fill="#f1f5f9">${esc(name)}</text>
  <text x="224" y="${y + 64}" font-family="${FONTS.mono}" font-size="18" fill="#7f95a8" letter-spacing="2">ID ${esc(u.userID)}  /  ${esc(String(sub).toUpperCase())}${me ? "  /  KAMU" : ""}</text>
  <text x="${top3 ? 1300 : 1500}" y="${y + 52}" text-anchor="end" font-family="${FONTS.display}" font-size="36" font-weight="800" fill="${top3 ? c : m.color}">${esc(m.fmt(v, u))}</text>`;
  }).join("");
  const empty = rows.length ? "" : `<text x="${W / 2}" y="${HEAD_H + 120}" text-anchor="middle" font-family="${FONTS.body}" font-size="40" fill="#94a3b8">Belum ada data.</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050b16"/><stop offset="0.55" stop-color="#0b1a2c"/><stop offset="1" stop-color="#07111f"/></linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#67e8f9"/><stop offset="0.5" stop-color="${m.color}"/><stop offset="1" stop-color="#fbbf24"/></linearGradient>
    <radialGradient id="halo"><stop offset="0" stop-color="${m.color}" stop-opacity="0.2"/><stop offset="1" stop-color="${m.color}" stop-opacity="0"/></radialGradient>
    <pattern id="grid" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M56 0H0V56" fill="none" stroke="#d7e8f7" stroke-opacity="0.03"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#grid)"/>
  <circle cx="260" cy="120" r="420" fill="url(#halo)"/>
  <path d="M60 110V60h50M${W - 60} 60h-50M${W - 60} 60v50" fill="none" stroke="url(#accent)" stroke-width="3"/>
  <rect x="80" y="62" width="88" height="88" rx="26" fill="${m.color}" fill-opacity="0.12" stroke="${m.color}" stroke-opacity="0.5" stroke-width="2"/>
  ${svgIcon(m.icon, 100, 82, 48, m.color, 1.6)}
  <text x="196" y="108" font-family="${FONTS.display}" font-size="56" font-weight="800" fill="#eff8fc" letter-spacing="3">LEADERBOARD</text>
  <text x="196" y="146" font-family="${FONTS.mono}" font-size="22" fill="${m.color}" letter-spacing="6">TOP ${TOP} / ${esc(m.title)}</text>
  <rect x="${W - 340}" y="72" width="260" height="52" rx="26" fill="#ffffff" fill-opacity="0.05" stroke="#ffffff" stroke-opacity="0.14"/>
  <text x="${W - 210}" y="106" text-anchor="middle" font-family="${FONTS.mono}" font-size="20" fill="#b5c9d8" letter-spacing="3">${esc(m.label.toUpperCase())}</text>
  <path d="M80 200H${W - 80}" stroke="url(#accent)" stroke-opacity="0.5" stroke-width="2"/>
  ${body}${empty}
  <path d="M80 ${H - 90}H${W - 80}" stroke="#ffffff" stroke-opacity="0.08"/>
  <text x="${W - 80}" y="${H - 44}" text-anchor="end" font-family="${FONTS.body}" font-size="24" font-weight="700" fill="#9db2c2" letter-spacing="3">SUPANIGA MX  /  LEADERBOARD</text>
</svg>`;
  return svgToPng(svg, { scale: 1.5 });
}

module.exports = {
  config: {
    name: "leaderboard",
    aliases: ["lb", "top", "topboard"],
    cooldown: 10,
    description: "Papan peringkat user (gambar HD): money, level, chat, cmd",
    usage: "leaderboard [money|level|chat|cmd]",
    category: "Umum",
    price: 0,
    role: 0,
  },
  _rank: rank,
  _render: renderLeaderboard,
  async onStart({ api, args, usersData, user, prefix }) {
    const raw = String(args[0] || "money").toLowerCase();
    const mode = MODE_ALIAS[raw];
    if (!mode) return api.reply(`Gunakan: ${prefix}lb [money|level|chat|cmd]\nContoh: ${prefix}lb level`);
    const users = await usersData.getAll();
    const image = await renderLeaderboard(users, mode, user?.userID);
    return api.reply({ image, caption: `Leaderboard ${MODES[mode].label}` });
  },
};
