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
  gacha: { title: "GACHA ADDICT", label: "Gacha", icon: "spark", color: "#a78bfa", value: (u, x) => st(x, "gacha"), fmt: (v) => `${n0(v)} pull`, sub: (u, x) => `${n0(x?.owned || 0)} KARTU DIMILIKI`, minOne: true },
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

// ---------- tampilan utama (semua kategori) ----------

const OVERVIEW = ["asset", "money", "level", "chat", "cmd", "gacha", "rps", "gsw", "shiritori", "mathr"];
const OV_TOP = 5;
const OW = 2000, PAD = 60, GAP = 40, COL_W = (OW - PAD * 2 - GAP) / 2;
const OV_ROW = 96, OV_HEAD = 84, OV_SEC_GAP = 36, OV_TOP_H = 220;

async function loadImage(url) {
  if (!url) return null;
  try {
    const text = String(url);
    if (text.startsWith("file://")) return require("node:fs").readFileSync(text.slice(7));
    const res = await fetch(text, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length ? buf : null;
  } catch { return null; }
}

/** Potong gambar jadi persegi/bulat bermasker (tanpa clip-path) lalu kembalikan data URI PNG. */
async function maskedImage(buf, w, h, radius) {
  if (!buf) return null;
  try {
    const sharp = require("sharp");
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${radius}" fill="#fff"/></svg>`);
    const out = await sharp(buf).resize(w, h, { fit: "cover" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    return `data:image/png;base64,${out.toString("base64")}`;
  } catch { return null; }
}

function templateAvatar() {
  try {
    const { TEMPLATE_JPG } = require("./lib/user-status");
    return require("node:fs").existsSync(TEMPLATE_JPG) ? `file://${TEMPLATE_JPG}` : null;
  } catch { return null; }
}

async function renderOverview(users, extras, viewerID) {
  const sections = OVERVIEW.map((mode) => ({ mode, m: MODES[mode], rows: rank(users, mode, extras).slice(0, OV_TOP) })).filter((s) => s.rows.length);
  // gambar: unik per user, diambil paralel
  const uniq = new Map();
  for (const s of sections) for (const r of s.rows) uniq.set(r.u.nomor, r);
  const tpl = templateAvatar();
  const tplBuf = tpl ? await loadImage(tpl) : null;
  const imgs = new Map();
  const list = [...uniq.values()];
  for (let i = 0; i < list.length; i += 6) {
    await Promise.all(list.slice(i, i + 6).map(async ({ u, x }) => {
      const [av, cv] = await Promise.all([loadImage(u.avatar), loadImage(x?.cover)]);
      imgs.set(u.nomor, {
        avatar: await maskedImage(av || tplBuf, 64, 64, 32),
        cover: await maskedImage(cv, Math.round(COL_W - 40), OV_ROW - 14, 20),
      });
    }));
  }
  const cols = [[], []];
  const heights = [OV_TOP_H, OV_TOP_H];
  const secH = (s) => OV_HEAD + s.rows.length * OV_ROW + OV_SEC_GAP;
  for (const s of sections) {
    const c = heights[0] <= heights[1] ? 0 : 1;
    cols[c].push({ s, y: heights[c] });
    heights[c] += secH(s);
  }
  const H2 = Math.max(...heights) + 90;
  const body = cols.map((col, ci) => col.map(({ s, y }) => {
    const x0 = PAD + ci * (COL_W + GAP);
    const m = s.m;
    const head = `
  <rect x="${x0}" y="${y}" width="${COL_W}" height="${OV_HEAD - 14}" rx="22" fill="${m.color}" fill-opacity="0.12" stroke="${m.color}" stroke-opacity="0.4" stroke-width="1.5"/>
  ${svgIcon(m.icon, x0 + 22, y + 14, 38, m.color, 1.7)}
  <text x="${x0 + 76}" y="${y + 46}" font-family="${FONTS.display}" font-size="30" font-weight="800" fill="#eff8fc" letter-spacing="2">${esc(m.title)}</text>
  <text x="${x0 + COL_W - 24}" y="${y + 45}" text-anchor="end" font-family="${FONTS.mono}" font-size="18" fill="${m.color}" letter-spacing="4">TOP ${s.rows.length}</text>`;
    const rows = s.rows.map(({ u, x, v }, i) => {
      const ry = y + OV_HEAD + i * OV_ROW;
      const img = imgs.get(u.nomor) || {};
      const me = viewerID != null && Number(u.userID) === Number(viewerID);
      const c = i < 3 ? MEDAL[i] : "#94a3b8";
      const name = fontSafe(u.nama, 18, `User ${u.userID}`);
      const tag = x?.vanity ? `@${x.vanity}` : `#${u.userID}`;
      return `
  <rect x="${x0}" y="${ry}" width="${COL_W}" height="${OV_ROW - 12}" rx="22" fill="#ffffff" fill-opacity="0.04" stroke="${me ? m.color : "#ffffff"}" stroke-opacity="${me ? 0.9 : 0.1}" stroke-width="${me ? 2.5 : 1.5}"/>
  ${img.cover ? `<image x="${x0 + 20}" y="${ry + 0}" width="${COL_W - 40}" height="${OV_ROW - 14}" href="${img.cover}" opacity="0.85"/>` : ""}
  <rect x="${x0}" y="${ry}" width="${COL_W}" height="${OV_ROW - 12}" rx="22" fill="#050b16" fill-opacity="${img.cover ? 0.55 : 0}"/>
  <text x="${x0 + 40}" y="${ry + 52}" text-anchor="middle" font-family="${FONTS.display}" font-size="36" font-weight="800" fill="${c}">${i + 1}</text>
  ${img.avatar ? `<image x="${x0 + 74}" y="${ry + 9}" width="64" height="64" href="${img.avatar}"/>` : `<circle cx="${x0 + 106}" cy="${ry + 41}" r="32" fill="${m.color}" fill-opacity="0.25"/>`}
  <circle cx="${x0 + 106}" cy="${ry + 41}" r="32" fill="none" stroke="${c}" stroke-opacity="0.8" stroke-width="2"/>
  <text x="${x0 + 156}" y="${ry + 40}" font-family="${FONTS.body}" font-size="30" font-weight="700" fill="#f8fafc">${esc(name)}</text>
  <text x="${x0 + 156}" y="${ry + 64}" font-family="${FONTS.mono}" font-size="17" fill="#b6c5d3" letter-spacing="1">${esc(fontSafe(tag, 14, `#${u.userID}`))}</text>
  <text x="${x0 + COL_W - 28}" y="${ry + 52}" text-anchor="end" font-family="${FONTS.display}" font-size="28" font-weight="800" fill="${i < 3 ? c : m.color}">${esc(m.fmt(v, u))}</text>`;
    }).join("");
    return head + rows;
  }).join("")).join("");
  const empty = sections.length ? "" : `<text x="${OW / 2}" y="${OV_TOP_H + 100}" text-anchor="middle" font-family="${FONTS.body}" font-size="40" fill="#94a3b8">Belum ada data.</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OW}" height="${H2}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050b16"/><stop offset="0.55" stop-color="#0b1a2c"/><stop offset="1" stop-color="#07111f"/></linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#67e8f9"/><stop offset="0.5" stop-color="#a78bfa"/><stop offset="1" stop-color="#fbbf24"/></linearGradient>
  </defs>
  <rect width="${OW}" height="${H2}" fill="url(#bg)"/>
  <path d="M${PAD} 120V70h50M${OW - PAD} 70h-50M${OW - PAD} 70v50" fill="none" stroke="url(#accent)" stroke-width="3"/>
  <rect x="${PAD + 20}" y="62" width="96" height="96" rx="28" fill="#fbbf24" fill-opacity="0.12" stroke="#fbbf24" stroke-opacity="0.5" stroke-width="2"/>
  ${svgIcon("trophy", PAD + 44, 86, 48, "#fbbf24", 1.6)}
  <text x="${PAD + 146}" y="118" font-family="${FONTS.display}" font-size="64" font-weight="800" fill="#eff8fc" letter-spacing="4">LEADERBOARD</text>
  <text x="${PAD + 146}" y="158" font-family="${FONTS.mono}" font-size="22" fill="#67e8f9" letter-spacing="7">SUPANIGA MX / TOP ${OV_TOP} SEMUA KATEGORI</text>
  <path d="M${PAD} 190H${OW - PAD}" stroke="url(#accent)" stroke-opacity="0.5" stroke-width="2"/>
  ${body}${empty}
  <text x="${OW - PAD}" y="${H2 - 36}" text-anchor="end" font-family="${FONTS.body}" font-size="24" font-weight="700" fill="#9db2c2" letter-spacing="3">SUPANIGA MX  /  LEADERBOARD</text>
</svg>`;
  return svgToPng(svg, { scale: 1.25 });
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
  _renderOverview: renderOverview,
  _modes: MODES,
  async onStart({ api, args, usersData, user, prefix }) {
    if (!args[0]) {
      const [all, ex] = await Promise.all([usersData.getAll(), usersData.leaderboardExtras()]);
      const img = await renderOverview(all, ex, user?.userID);
      return api.reply({ image: img, caption: `Leaderboard\nDetail top 10: ${prefix}lb <kategori>\nKategori: ${LIST}` });
    }
    const raw = String(args[0]).toLowerCase();
    const mode = MODE_ALIAS[raw];
    if (!mode) return api.reply(`Kategori tidak dikenal.\nGunakan: ${prefix}lb <kategori>\nKategori: ${LIST}\nContoh: ${prefix}lb rps`);
    const [users, extras] = await Promise.all([usersData.getAll(), usersData.leaderboardExtras()]);
    const image = await renderLeaderboard(users, mode, user?.userID, extras);
    const note = args[0] ? "" : `\nKategori lain: ${LIST} (contoh ${prefix}lb gacha)`;
    return api.reply({ image, caption: `Leaderboard ${MODES[mode].label}${note}` });
  },
};
