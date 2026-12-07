/**
 * .ach — daftar achievement yang dimiliki (gambar, 6 per halaman).
 * .ach | .ach 1 | .ach 2
 */
const { loadAchievements, getAchievement, starPath } = require("./lib/achievements");
const { svgToPng, esc, fontSafe, FONTS } = require("./lib/render");

const PER_PAGE = 6;

function panel(x, y, w, h, stroke) {
  return (
    `<path d="M${x + 10} ${y} H${x + w} V${y + h - 10} L${x + w - 10} ${y + h} H${x} V${y + 10} Z" ` +
    `fill="rgba(8,15,30,0.88)" stroke="${stroke}" stroke-width="1.8"/>`
  );
}

function starsRow(count, x, y, color) {
  const n = Math.min(5, Math.max(1, Number(count) || 1));
  let out = "";
  for (let i = 0; i < n; i++) {
    const cx = x + i * 22;
    out += `<path d="${starPath(cx, y, 9, 3.8)}" fill="${color}" stroke="#fff" stroke-opacity="0.3"/>`;
  }
  return out;
}

function renderOwnedPage({ owned, page, totalPages, equipped, userID, userName }) {
  const W = 1100;
  const H = 900;
  const cols = 2;
  const cardW = 480;
  const cardH = 200;
  const startX = 60;
  const startY = 120;
  const gapX = 30;
  const gapY = 24;

  let body = "";
  owned.forEach((ach, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);
    const color = ach.color || "#9ca3af";
    const isEq = equipped === ach.id;
    body += panel(x, y, cardW, cardH, isEq ? "#22d3ee" : color);
    body += `<text x="${x + 24}" y="${y + 36}" font-family="${FONTS.mono}" font-size="13" fill="#67e8f9" letter-spacing="2">ID ${esc(ach.id)}${isEq ? "  ·  EQUIPPED" : ""}</text>`;
    body += `<text x="${x + 24}" y="${y + 78}" font-family="${FONTS.display}" font-weight="800" font-size="26" fill="#f8fafc">${esc(fontSafe(ach.name, 22, ach.id))}</text>`;
    body += `<text x="${x + 24}" y="${y + 112}" font-family="${FONTS.mono}" font-size="15" fill="#94a3b8">${esc(fontSafe(ach.desc || "", 40, ""))}</text>`;
    body += starsRow(ach.stars || 1, x + 32, y + 155, color);
    body += `<text x="${x + 32 + (ach.stars || 1) * 22 + 12}" y="${y + 160}" font-family="${FONTS.mono}" font-size="14" fill="${color}">x${ach.stars || 1}</text>`;
  });

  if (!owned.length) {
    body += panel(60, 200, W - 120, 120, "#64748b");
    body += `<text x="${W / 2}" y="270" text-anchor="middle" font-family="${FONTS.display}" font-size="22" fill="#94a3b8">Belum ada achievement</text>`;
  }

  const titleName = fontSafe(userName || "User", 20, "User");
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#020617"/>
      <stop offset="50%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <linearGradient id="neon" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#22d3ee"/><stop offset="100%" stop-color="#a78bfa"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="980" cy="80" r="160" fill="#22d3ee" opacity="0.07"/>
  <circle cx="80" cy="820" r="140" fill="#a78bfa" opacity="0.08"/>
  <path d="M40 40 H${W - 40} V100 H40 Z" fill="rgba(8,15,30,0.9)" stroke="url(#neon)" stroke-width="2"/>
  <text x="60" y="78" font-family="${FONTS.display}" font-size="22" fill="#67e8f9" letter-spacing="3">ACHIEVEMENT ARCHIVE</text>
  <text x="${W - 60}" y="78" text-anchor="end" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8">Owner ID${esc(String(userID ?? "—"))} · ${esc(titleName)}</text>
  ${body}
  <path d="M40 ${H - 70} H${W - 40} V${H - 30} H40 Z" fill="rgba(8,15,30,0.85)" stroke="#1e293b"/>
  <text x="60" y="${H - 42}" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8">PAGE ${page} / ${totalPages}</text>
  <text x="${W - 60}" y="${H - 42}" text-anchor="end" font-family="${FONTS.mono}" font-size="13" fill="#64748b">.ach &lt;page&gt;  ·  SUPANIGA</text>
</svg>`;
  return svgToPng(svg);
}

module.exports = {
  config: {
    name: "ach",
    aliases: ["achievements", "achlist"],
    cooldown: 5,
    description: "Lihat daftar achievement yang dimiliki (gambar, 6 per halaman)",
    usage: "ach [halaman]\nContoh: ach | ach 2",
    category: "User",
    price: 0,
    role: 0,
  },
  async onStart({ api, args, event, usersData, prefix }) {
    const user = await usersData.getOrCreate(event.senderNumber, event.senderName || "Unknown");
    const all = loadAchievements();
    const ownedIds = Array.isArray(user.achievements) ? user.achievements : [];
    const owned = ownedIds
      .map((id) => getAchievement(id) || all[id])
      .filter(Boolean)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));

    const totalPages = Math.max(1, Math.ceil(owned.length / PER_PAGE) || 1);
    let page = parseInt(String(args[0] || "1"), 10);
    if (!Number.isFinite(page) || page < 1) page = 1;
    if (page > totalPages) page = totalPages;

    const slice = owned.slice((page - 1) * PER_PAGE, page * PER_PAGE);

    try {
      const image = renderOwnedPage({
        owned: slice,
        page,
        totalPages,
        equipped: user.equippedAch || null,
        userID: user.userID,
        userName: user.nama,
      });
      await api.reply({ image });
      if (totalPages > 1 && page < totalPages) {
        await api.reply(`Halaman ${page}/${totalPages}. Lanjut: *${prefix}ach ${page + 1}*`).catch(() => {});
      }
    } catch (error) {
      return api.reply(`Gagal render archive: ${error.message || error}`);
    }
  },
};
