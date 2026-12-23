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

const n0 = (v) => Number(v).toLocaleString("id-ID", { maximumFractionDigits: 0 });
const usd = (v) => `$${Number(v).toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;
const st = (x, key) => Number(x?.stats?.[key]) || 0;
const asset = (u, x) => (Number(u.money) || 0) + (x?.inventory || 0) + (x?.stock || 0);

// value(u, extras) menentukan urutan; minOne = sembunyikan pemain dengan nilai 0.
const MODES = {
  money: { title: "RICHEST", label: "Dollar", icon: "coin", color: "#fbbf24", value: (u) => u.money, fmt: (v) => usd(v) },
  asset: { title: "TOTAL ASSETS", label: "Aset", icon: "shield", color: "#f472b6", value: asset, fmt: (v) => usd(v), sub: (u, x) => `UANG ${usd(u.money)} / INV ${usd(x?.inventory || 0)} / SAHAM ${usd(x?.stock || 0)}`, minOne: true },
  level: { title: "HIGHEST LEVEL", label: "Level", icon: "level", color: "#67e8f9", value: (u) => u.level * 1e9 + (u.exp || 0), fmt: (_, u) => `Level ${u.level}`, sub: (u) => `${n0(u.exp || 0)} EXP` },
  gacha: { title: "GACHA ADDICT", label: "Gacha", icon: "spark", color: "#a78bfa", value: (u, x) => Math.max(st(x, "gacha"), x?.owned || 0), fmt: (v) => `${n0(v)} pull`, sub: (u, x) => `${n0(x?.owned || 0)} KARTU DIMILIKI`, minOne: true },
  rps: { title: "RPS STREAK", label: "RPS", icon: "medal", color: "#fb7185", value: (u, x) => st(x, "rps_streak"), fmt: (v) => `${n0(v)} streak`, minOne: true },
  gsw: { title: "GUEST WORD", label: "GSW", icon: "id", color: "#34d399", value: (u, x) => st(x, "gsw"), fmt: (v) => `${n0(v)} kata`, minOne: true },
  shiritori: { title: "SHIRITORI", label: "Shiritori", icon: "race", color: "#38bdf8", value: (u, x) => st(x, "shiritori"), fmt: (v) => `${n0(v)} kata`, minOne: true },
  mathr: { title: "MATHR HARD", label: "Mathr", icon: "command", color: "#fb923c", value: (u, x) => st(x, "mathr_hard"), fmt: (v) => `${n0(v)} benar`, minOne: true },
  chat: { title: "MOST ACTIVE", label: "Chat", icon: "chat", color: "#4ade80", value: (u) => u.totalChat, fmt: (v) => `${n0(v)} chat`, minOne: true },
  cmd: { title: "COMMAND MASTER", label: "Command", icon: "command", color: "#c4b5fd", value: (u) => u.totalCommand, fmt: (v) => `${n0(v)} cmd`, minOne: true },
};
const MODE_ALIAS = {
  money: "money", uang: "money", dollar: "money", duit: "money",
  asset: "asset", aset: "asset", kekayaan: "asset", networth: "asset", wealth: "asset",
  level: "level", lvl: "level", exp: "level",
  gacha: "gacha", pull: "gacha",
  rps: "rps", streak: "rps",
  gsw: "gsw", guestword: "gsw",
  shiritori: "shiritori", sk: "shiritori",
  mathr: "mathr", mr: "mathr", math: "mathr",
  chat: "chat", pesan: "chat",
  cmd: "cmd", command: "cmd", perintah: "cmd",
};

const MEDAL = ["#fbbf24", "#cbd5e1", "#d28b4f"];

function rank(users, mode, extras) {
  const m = MODES[mode];
  return users
    .filter((u) => !u?.status?.banned)
    .map((u) => ({ u, x: extras?.get?.(u.nomor), v: 0 }))
    .map((r) => ({ ...r, v: Number(m.value(r.u, r.x)) || 0 }))
    .filter((r) => !m.minOne || r.v > 0)
    .sort((a, b) => b.v - a.v || a.u.userID - b.u.userID)
    .slice(0, TOP);
}

async function renderLeaderboard(users, mode, viewerID, extras) {
  const m = MODES[mode];
  const rows = rank(users, mode, extras);
  const body = rows.map(({ u, x, v }, i) => {
    const y = HEAD_H + i * ROW_H;
    const top3 = i < 3;
    const c = top3 ? MEDAL[i] : "#94a3b8";
    const me = viewerID != null && Number(u.userID) === Number(viewerID);
    const name = fontSafe(u.nama, 24, `User ${u.userID}`);
    const sub = m.sub ? m.sub(u, x) : `Level ${u.level}`;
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

const LIST = "money, asset, level, gacha, rps, gsw, shiritori, mathr, chat, cmd";

module.exports = {
  config: {
    name: "leaderboard",
    aliases: ["lb", "top", "topboard"],
    cooldown: 10,
    description: "Papan peringkat (gambar HD): dollar, aset, level, gacha, rps, gsw, shiritori, mathr, chat, cmd",
    usage: "leaderboard [money|asset|level|gacha|rps|gsw|shiritori|mathr|chat|cmd]",
    category: "Umum",
    price: 0,
    role: 0,
  },
  _rank: rank,
  _render: renderLeaderboard,
  _modes: MODES,
  async onStart({ api, args, usersData, user, prefix }) {
    const raw = String(args[0] || "money").toLowerCase();
    const mode = MODE_ALIAS[raw];
    if (!mode) return api.reply(`Kategori tidak dikenal.\nGunakan: ${prefix}lb <kategori>\nKategori: ${LIST}\nContoh: ${prefix}lb rps`);
    const [users, extras] = await Promise.all([usersData.getAll(), usersData.leaderboardExtras()]);
    const image = await renderLeaderboard(users, mode, user?.userID, extras);
    const note = args[0] ? "" : `\nKategori lain: ${LIST} (contoh ${prefix}lb gacha)`;
    return api.reply({ image, caption: `Leaderboard ${MODES[mode].label}${note}` });
  },
};
