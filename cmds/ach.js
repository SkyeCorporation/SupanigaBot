/**
 * .ach — koleksi achievement yang dimiliki (gambar, 6 per halaman).
 * .ach | .ach 1 | .ach 2
 */
const { loadAchievements, getAchievement, starPath } = require("./lib/achievements");
const { fantasyStarRow } = require("./lib/fantasyStar");
const { platinumDefs, platinumBack, platinumFront } = require("./lib/platinumFx");
const { svgToPng, esc, fontSafe, FONTS } = require("./lib/render");
const { svgIcon } = require("./lib/card-icons");

const PER_PAGE = 6;

function cardStars(count, x, y, color) {
  const earned = Math.min(5, Math.max(1, Number(count) || 1));
  return fantasyStarRow(earned, x, y, { size: 9.5, gap: 23, total: 5, tint: color });
}

function renderOwnedPage({ owned, page, totalPages, equipped, userID, userName, ownedCount, totalCount }) {
  const W = 1200;
  const H = 920;
  const cardW = 520;
  const cardH = 196;
  const startX = 64;
  const startY = 164;
  const gapX = 32;
  const gapY = 24;
  let body = "";

  owned.forEach((ach, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);
    const color = ach.color || "#94a3b8";
    const isEquipped = equipped === ach.id;
    const name = fontSafe(ach.name, 24, ach.id);

    const platinum = Number(ach.stars) >= 5;
    if (platinum) body += platinumBack(x, y, cardW, cardH, 22);
    else body += `<rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="22" fill="#ffffff" fill-opacity="${isEquipped ? 0.06 : 0.035}" stroke="${isEquipped ? "#5eead4" : color}" stroke-opacity="${isEquipped ? 0.65 : 0.24}" stroke-width="${isEquipped ? 2 : 1}"/>`;
    body += `<path d="M${x} ${y + 22}a22 22 0 0 1 22-22h86" fill="none" stroke="${isEquipped ? "#5eead4" : color}" stroke-width="2.5"/>`;
    body += `<rect x="${x + 20}" y="${y + 22}" width="52" height="52" rx="15" fill="${color}" fill-opacity="0.1"/>`;
    body += svgIcon("trophy", x + 32, y + 34, 28, color);
    body += `<text x="${x + 88}" y="${y + 38}" font-family="${FONTS.mono}" font-size="11" fill="${color}" letter-spacing="2">ACHIEVEMENT ${esc(ach.id)}</text>`;
    body += `<text x="${x + 88}" y="${y + 70}" font-family="${FONTS.display}" font-weight="700" font-size="${name.length > 18 ? 19 : 23}" fill="#f1f7fb">${esc(name)}</text>`;

    if (isEquipped) {
      body += `<rect x="${x + 366}" y="${y + 20}" width="132" height="28" rx="14" fill="#5eead4" fill-opacity="0.1" stroke="#5eead4" stroke-opacity="0.3"/>`;
      body += svgIcon("check", x + 378, y + 27, 14, "#5eead4", 2);
      body += `<text x="${x + 400}" y="${y + 39}" font-family="${FONTS.mono}" font-size="10" fill="#99f6e4" letter-spacing="1">EQUIPPED</text>`;
    }

    body += `<text x="${x + 22}" y="${y + 111}" font-family="${FONTS.body}" font-size="18" fill="#9db1c1">${esc(fontSafe(ach.desc || "", 46, ""))}</text>`;
    body += `<path d="M${x + 22} ${y + 132}H${x + cardW - 22}" stroke="#ffffff" stroke-opacity="0.07"/>`;
    body += cardStars(ach.stars || 1, x + 30, y + 162, color);
    body += `<text x="${x + 154}" y="${y + 167}" font-family="${FONTS.mono}" font-size="11" fill="#738da2" letter-spacing="1.5">RARITY ${ach.stars || 1}/5 · ${esc(String(ach.rarity || "").toUpperCase())}</text>`;
    if (platinum) body += platinumFront(x, y, cardW, cardH, 22, `l${index}`);
    body += `<text x="${x + cardW - 22}" y="${y + 167}" text-anchor="end" font-family="${FONTS.mono}" font-size="11" fill="${isEquipped ? "#5eead4" : "#607b90"}">${isEquipped ? "ON PROFILE" : "COLLECTED"}</text>`;
  });

  if (!owned.length) {
    body += `<rect x="64" y="210" width="1072" height="400" rx="28" fill="#ffffff" fill-opacity="0.025" stroke="#91a7ba" stroke-opacity="0.18" stroke-dasharray="5 8"/>`;
    body += `<circle cx="600" cy="340" r="64" fill="#94a3b8" fill-opacity="0.06"/>`;
    body += svgIcon("trophy", 560, 300, 80, "#738da2", 1.3);
    body += `<text x="600" y="452" text-anchor="middle" font-family="${FONTS.display}" font-size="25" font-weight="700" fill="#d6e3ec">Belum ada achievement</text>`;
    body += `<text x="600" y="488" text-anchor="middle" font-family="${FONTS.body}" font-size="20" fill="#829bad">Terus beraktivitas untuk membuka milestone pertamamu.</text>`;
  }

  const titleName = fontSafe(userName || "User", 20, "User");
  const completion = totalCount > 0 ? Math.round((ownedCount / totalCount) * 100) : 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050b16"/><stop offset="0.55" stop-color="#0b192b"/><stop offset="1" stop-color="#07111f"/></linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#22d3ee"/><stop offset="0.55" stop-color="#60a5fa"/><stop offset="1" stop-color="#fbbf24"/></linearGradient>
    <radialGradient id="halo"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.13"/><stop offset="1" stop-color="#38bdf8" stop-opacity="0"/></radialGradient>
    <pattern id="grid" width="52" height="52" patternUnits="userSpaceOnUse"><path d="M52 0H0V52" fill="none" stroke="#d7e8f7" stroke-opacity="0.022"/></pattern>
    ${platinumDefs()}
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#grid)"/>
  <circle cx="1060" cy="40" r="330" fill="url(#halo)"/>
  <path d="M48 84V48h36M1116 48h36v36M48 836v36h36M1116 872h36v-36" fill="none" stroke="#38bdf8" stroke-opacity="0.42" stroke-width="2"/>

  <rect x="58" y="52" width="46" height="46" rx="14" fill="#fbbf24" fill-opacity="0.09" stroke="#fbbf24" stroke-opacity="0.25"/>
  ${svgIcon("trophy", 69, 63, 24, "#fbbf24")}
  <text x="122" y="76" font-family="${FONTS.display}" font-size="23" font-weight="800" fill="#f2f7fb" letter-spacing="2">ACHIEVEMENT COLLECTION</text>
  <text x="122" y="101" font-family="${FONTS.mono}" font-size="11" fill="#7892a7" letter-spacing="2">YOUR MILESTONES AND EQUIPPED PROFILE BADGE</text>
  <text x="1138" y="73" text-anchor="end" font-family="${FONTS.body}" font-size="20" font-weight="700" fill="#dce8f0">${esc(titleName)}</text>
  <text x="1138" y="98" text-anchor="end" font-family="${FONTS.mono}" font-size="11" fill="#7892a7" letter-spacing="1.5">OWNER ID ${esc(String(userID ?? "-"))} • ${ownedCount}/${totalCount} UNLOCKED</text>
  <rect x="58" y="124" width="1080" height="8" rx="4" fill="#ffffff" fill-opacity="0.05"/>
  <rect x="58" y="124" width="${1080 * Math.min(1, completion / 100)}" height="8" rx="4" fill="url(#accent)"/>

  ${body}

  <path d="M58 844H1138" stroke="#ffffff" stroke-opacity="0.08"/>
  <text x="60" y="878" font-family="${FONTS.mono}" font-size="12" fill="#8ba2b5" letter-spacing="1.5">PAGE ${page} / ${totalPages} • ${completion}% COMPLETE</text>
  <text x="1138" y="878" text-anchor="end" font-family="${FONTS.body}" font-size="15" font-weight="600" fill="#7892a7">.ach &lt;page&gt;  •  .setach &lt;ID&gt;  •  SUPANIGA MX</text>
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
        ownedCount: owned.length,
        totalCount: Object.keys(all).length,
      });
      await api.reply({ image });
      if (totalPages > 1 && page < totalPages) {
        await api.reply(`Halaman ${page}/${totalPages}. Lanjut: *${prefix}ach ${page + 1}*`).catch(() => {});
      }
    } catch (error) {
      return api.reply(`Gagal render archive: ${error.message || error}`);
    }
  },
  renderOwnedPage,
};
