/**
 * Kartu Granblue Fantasy: tema "langit Skydom" - gradasi fajar, awan putih, bingkai emas dan perkamen,
 * lambang tier (R/SR/SSR) berbentuk belah ketupat, lencana elemen berwarna. Beda dari BA (biru bergaris),
 * Genshin (arch malam), GFL (HUD gelap), dan Arknights.
 */
const { icon } = require("./icons");
const { getImage } = require("./gbfStore");
const { T, clip, money, pool, artLoader, toImage, FONTS } = require("./cardKit");
const loadArt = artLoader(getImage, "gbf");

const NAVY = "#14284b", GOLD = "#d4a846", GOLD2 = "#f6dc8c", PARCH = "#f7ecd3", INK = "#3b2f1d", SOFT = "#7a6a4c";
const TIER = { 1: { t: "R", c: "#9fb3c8" }, 2: { t: "SR", c: "#f0b429" }, 3: { t: "SSR", c: "#ff8a3d" } };
const ELEM = { fire: "#ef5b4d", water: "#4a9be8", earth: "#b8803c", wind: "#4fbf7a", light: "#f2cf3b", dark: "#9a6bd6" };
const tierOf = (n) => TIER[Math.min(3, Math.max(1, Number(n) || 1))];
const elemOf = (type) => {
  const m = String(type || "").toLowerCase().match(/fire|water|earth|wind|light|dark/);
  return m ? { name: m[0].toUpperCase(), c: ELEM[m[0]] } : null;
};
const tierText = (type, star) => {
  const m = String(type || "").match(/^(R|SR|SSR)\b/i);
  return m ? m[1].toUpperCase() : tierOf(star).t;
};

const sky = (id = "") => `<linearGradient id="sky${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a6fb8"/><stop offset="0.55" stop-color="#8ccdf0"/><stop offset="1" stop-color="#ffe3b6"/></linearGradient>`;
const cloud = (x, y, s, op = 0.9) => `<g fill="#fff" fill-opacity="${op}" transform="translate(${x} ${y}) scale(${s})"><ellipse cx="0" cy="0" rx="90" ry="26"/><ellipse cx="-44" cy="-16" rx="42" ry="30"/><ellipse cx="22" cy="-26" rx="52" ry="36"/><ellipse cx="66" cy="-6" rx="36" ry="24"/></g>`;
const diamond = (cx, cy, r) => `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;
const ornament = (x1, x2, y) => `<path d="M${x1} ${y}H${(x1 + x2) / 2 - 22}M${(x1 + x2) / 2 + 22} ${y}H${x2}" stroke="${GOLD}" stroke-width="2"/><path d="${diamond((x1 + x2) / 2, y, 8)}" fill="${GOLD}"/><circle cx="${(x1 + x2) / 2 - 18}" cy="${y}" r="3" fill="${GOLD}"/><circle cx="${(x1 + x2) / 2 + 18}" cy="${y}" r="3" fill="${GOLD}"/>`;
const emblem = (cx, cy, r, label, c) => `<path d="${diamond(cx, cy, r)}" fill="${NAVY}" stroke="url(#gold)" stroke-width="4"/><path d="${diamond(cx, cy, r - 12)}" fill="none" stroke="${c}" stroke-width="2.5"/>${T(cx, cy + 9, label, { size: label.length > 2 ? 26 : 32, weight: 700, anchor: "middle", fill: GOLD2, ls: 1 })}`;
const goldDef = `<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD2}"/><stop offset="1" stop-color="#b98a2c"/></linearGradient>`;

async function renderPull(card, { cost, owner, mode, qty, locked, maxScale } = {}) {
  const show = mode === "show";
  const W = 800, H = 1440;
  const tl = tierText(card.type, card.star), tcol = tierOf(card.star).c;
  const el = elemOf(card.type);
  const uri = await loadArt(card, maxScale && maxScale < 2 ? 1000 : 1400);
  const ax = 70, ay = 150, aw = 660, ah = 840;
  const nameSize = card.name.length > 24 ? 40 : card.name.length > 16 ? 50 : 62;
  const who = `${show ? "Dimiliki oleh" : "Didapatkan oleh"} ${clip(owner || "User", 340, 18, 0.6)}`;
  const cell = (x, w, ic, label, value, col) =>
    `${icon(ic, x + w / 2 - 12, 1120, 24, col, { sw: 2 })}${T(x + w / 2, 1172, value, { size: String(value).length > 9 ? 22 : 28, weight: 700, anchor: "middle", fill: INK })}${T(x + w / 2, 1198, label, { size: 12, font: FONTS.code, anchor: "middle", fill: SOFT, ls: 2 })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${sky()}${goldDef}
    <linearGradient id="parch" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PARCH}"/><stop offset="1" stop-color="#ead9b0"/></linearGradient>
    <clipPath id="art"><rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="22"/></clipPath>
    <clipPath id="card"><rect width="${W}" height="${H}" rx="36"/></clipPath>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="url(#parch)"/>
    <rect width="${W}" height="120" fill="${NAVY}"/><rect y="120" width="${W}" height="6" fill="url(#gold)"/>
    <path d="${diamond(60, 60, 26)}" fill="none" stroke="${GOLD}" stroke-width="3"/>${icon("sparkle", 46, 46, 28, GOLD2, { sw: 2 })}
    ${T(110, 70, show ? "CREW ARCHIVE" : "SKYFARER DRAW", { size: 30, weight: 700, fill: GOLD2, ls: 4 })}
    ${T(110, 98, "GRANCYPHER / SUPANIGA MX", { size: 13, font: FONTS.code, fill: "#9fb8dc", ls: 3 })}
    <rect x="${ax - 10}" y="${ay - 10}" width="${aw + 20}" height="${ah + 20}" rx="28" fill="none" stroke="url(#gold)" stroke-width="5"/>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="22" fill="url(#sky)"/>
    <g clip-path="url(#art)">
      ${cloud(150, 300, 1.4, 0.55)}${cloud(560, 480, 1.1, 0.5)}${cloud(260, 840, 1.8, 0.95)}${cloud(620, 900, 1.5, 0.9)}${cloud(100, 960, 1.3, 0.9)}
      ${uri ? `<image href="${uri}" x="${ax}" y="${ay}" width="${aw}" height="${ah}" preserveAspectRatio="xMidYMax meet"/>` : icon("user", W / 2 - 90, ay + 330, 180, "#fff", { sw: 1, opacity: 0.5 })}
    </g>
    ${emblem(ax + 72, ay + 72, 58, tl, tcol)}
    ${el ? `<rect x="${ax + aw - 170}" y="${ay + 24}" width="146" height="42" rx="21" fill="${NAVY}" fill-opacity="0.88" stroke="${el.c}" stroke-width="3"/><circle cx="${ax + aw - 142}" cy="${ay + 45}" r="9" fill="${el.c}"/>${T(ax + aw - 124, ay + 52, el.name, { size: 17, weight: 700, font: FONTS.code, fill: "#fff", ls: 2 })}` : ""}
    <path d="M40 ${ay + ah + 36}H${W - 40}L${W - 64} ${ay + ah + 100}H64Z" fill="${NAVY}" stroke="url(#gold)" stroke-width="3"/>
    ${T(W / 2, ay + ah + 82, clip(card.name, 640, nameSize * 0.78, 0.55), { size: nameSize * 0.78, weight: 700, anchor: "middle", fill: GOLD2 })}
    <rect x="60" y="1090" width="${W - 120}" height="128" rx="22" fill="#fffaf0" stroke="${GOLD}" stroke-width="2.5"/>
    ${cell(60, 226, "id", "CHARACTER ID", String(card.id), "#4a9be8")}
    ${cell(286, 228, "coin", "SELL VALUE", money(card.price), "#c9971f")}
    ${cell(514, 226, "layers", "TIER / ELEMENT", String(card.type || "-").toUpperCase(), el ? el.c : "#8a6bff")}
    <path d="M286 1114V1196M514 1114V1196" stroke="${GOLD}" stroke-opacity="0.5"/>
    ${icon("user", 64, 1254, 24, NAVY, { sw: 2 })}${T(100, 1274, who, { size: 18, weight: 600, fill: INK })}
    ${card.rarity != null ? T(W - 64, 1274, `DROP ${card.rarity}%`, { size: 16, font: FONTS.code, anchor: "end", fill: "#b6781c", ls: 1 }) : ""}
    ${show
      ? `${icon("lock", 64, 1304, 22, locked ? "#c9971f" : SOFT, { sw: 2 })}${T(96, 1322, `Jumlah x${qty || 1} / ${locked ? "Terkunci" : "Tidak terkunci"}`, { size: 16, font: FONTS.code, fill: SOFT })}`
      : `${icon("bolt", 64, 1304, 22, "#4a9be8", { sw: 2 })}${T(96, 1322, `Biaya ${money(cost ?? 0)}`, { size: 16, font: FONTS.code, fill: SOFT })}`}
    ${ornament(60, W - 60, 1376)}
    ${T(W / 2, 1416, "SUPANIGA MX / GRANBLUE FANTASY", { size: 13, font: FONTS.code, anchor: "middle", fill: SOFT, ls: 4 })}
  </g>
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="34" fill="none" stroke="url(#gold)" stroke-width="5"/>
  </svg>`;
  return toImage(svg, maxScale);
}

async function renderGrid(cards, { title, sub, chip, cols = 5, footLeft, footRight, showQty = false, maxScale }) {
  const TW = 200, TH = 270, GAP = 20, MX = 44;
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const W = MX * 2 + cols * TW + (cols - 1) * GAP;
  const top = 160;
  const H = cards.length ? top + rows * TH + (rows - 1) * GAP + 96 : 520;
  const uris = await pool(cards, 4, (c) => loadArt(c, 700));
  const tiles = cards.map((c, i) => {
    const x = MX + (i % cols) * (TW + GAP), y = top + Math.floor(i / cols) * (TH + GAP);
    const artH = 206, tl = tierText(c.type, c.star), tcol = tierOf(c.star).c, el = elemOf(c.type);
    return `<clipPath id="c${i}"><rect x="${x}" y="${y}" width="${TW}" height="${TH}" rx="16"/></clipPath>
    <g clip-path="url(#c${i})">
      <rect x="${x}" y="${y}" width="${TW}" height="${TH}" fill="${PARCH}"/>
      <rect x="${x}" y="${y}" width="${TW}" height="${artH}" fill="url(#sky)"/>
      ${cloud(x + 50, y + artH - 20, 0.8, 0.9)}${cloud(x + 160, y + artH - 8, 0.7, 0.85)}
      ${uris[i] ? `<image href="${uris[i]}" x="${x + 4}" y="${y + 4}" width="${TW - 8}" height="${artH - 6}" preserveAspectRatio="xMidYMax meet"/>` : icon("user", x + TW / 2 - 28, y + 70, 56, "#fff", { sw: 1.3, opacity: 0.6 })}
      <rect x="${x}" y="${y + artH}" width="${TW}" height="4" fill="url(#gold)"/>
      ${T(x + TW / 2, y + artH + 34, clip(c.name, TW - 20, 17, 0.58), { size: 17, weight: 700, anchor: "middle", fill: INK })}
      ${T(x + TW / 2, y + artH + 54, `ID ${c.id} / ${money(c.price)}`, { size: 12, font: FONTS.code, anchor: "middle", fill: SOFT })}
    </g>
    <rect x="${x}" y="${y}" width="${TW}" height="${TH}" rx="16" fill="none" stroke="url(#gold)" stroke-width="3"/>
    <rect x="${x + 8}" y="${y + 8}" width="${tl.length * 13 + 22}" height="28" rx="14" fill="${NAVY}" stroke="${tcol}" stroke-width="2"/>${T(x + 8 + (tl.length * 13 + 22) / 2, y + 28, tl, { size: 15, weight: 700, font: FONTS.code, anchor: "middle", fill: GOLD2 })}
    ${el ? `<circle cx="${x + TW - 22}" cy="${y + 22}" r="11" fill="${el.c}" stroke="#fff" stroke-width="2.5"/>` : ""}
    ${showQty && c.qty > 1 ? `<rect x="${x + TW - 58}" y="${y + artH - 34}" width="50" height="26" rx="13" fill="${NAVY}"/>${T(x + TW - 33, y + artH - 15, `x${c.qty}`, { size: 14, weight: 700, font: FONTS.code, anchor: "middle", fill: GOLD2 })}` : ""}
    ${c.locked ? `<circle cx="${x + 26}" cy="${y + artH - 22}" r="15" fill="${NAVY}"/>${icon("lock", x + 18, y + artH - 30, 16, GOLD2, { sw: 2.2 })}` : ""}`;
  }).join("");
  const empty = cards.length ? "" : `${icon("user", W / 2 - 40, 210, 80, GOLD, { sw: 1.2, opacity: 0.7 })}${T(W / 2, 350, "Inventory masih kosong", { size: 24, weight: 700, anchor: "middle", fill: INK })}${T(W / 2, 382, "Gunakan .gbf pull atau .gbf bulk untuk memulai.", { size: 16, anchor: "middle", fill: SOFT })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${sky()}${goldDef}<linearGradient id="parch" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PARCH}"/><stop offset="1" stop-color="#ead9b0"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#parch)"/>
  <rect width="${W}" height="128" fill="${NAVY}"/><rect y="128" width="${W}" height="6" fill="url(#gold)"/>
  <path d="${diamond(MX + 24, 64, 24)}" fill="none" stroke="${GOLD}" stroke-width="3"/>${icon("sparkle", MX + 10, 50, 28, GOLD2, { sw: 2 })}
  ${T(MX + 64, 68, title, { size: 28, weight: 700, ls: 3, fill: GOLD2 })}
  ${T(MX + 64, 96, sub, { size: 12, font: FONTS.code, fill: "#9fb8dc", ls: 2 })}
  ${chip ? `<rect x="${W - MX - chip.w}" y="46" width="${chip.w}" height="38" rx="19" fill="none" stroke="${GOLD}" stroke-width="2"/>${T(W - MX - chip.w / 2, 71, chip.text, { size: 13, font: FONTS.code, weight: 700, anchor: "middle", fill: GOLD2, ls: 1.5 })}` : ""}
  ${tiles}${empty}
  ${ornament(MX, W - MX, H - 64)}
  ${T(MX, H - 26, footLeft || "", { size: 14, font: FONTS.code, fill: INK })}
  ${T(W - MX, H - 26, footRight || "SUPANIGA MX / GRANBLUE FANTASY", { size: 12, font: FONTS.code, anchor: "end", fill: SOFT, ls: 2 })}
  </svg>`;
  return toImage(svg, maxScale);
}

module.exports = { renderPull, renderGrid, money };
