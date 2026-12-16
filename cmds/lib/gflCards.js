/**
 * Kartu Girls' Frontline: tema "dossier taktis" - charcoal, aksen oranye, kisi heksagon, scanline,
 * sudut terpotong, bracket HUD, barcode. Berbeda dari BA (terang) dan Arknights/Genshin. Semua ikon SVG.
 */
const { icon } = require("./icons");
const { getImage } = require("./gflStore");
const { T, clip, money, pool, artLoader, toImage, FONTS } = require("./cardKit");
const loadArt = artLoader(getImage, "gfl");

const OR = "#ff9f1c", BG1 = "#101316", BG2 = "#1b2025", TXT = "#e9ecef", DIM = "#8a949e", OLIVE = "#8fa04a";
const STAR = {
  2: { c: "#9fb3c8", label: "2 STAR" },
  3: { c: "#7fd1a8", label: "3 STAR" },
  4: { c: "#6fb7ff", label: "4 STAR" },
  5: { c: "#ffcf4a", label: "5 STAR" },
  6: { c: "#ff6f61", label: "EXTRA" },
};
const sOf = (n) => STAR[Math.min(6, Math.max(2, Number(n) || 2))];
const pips = (x, y, n, c, s = 14, gap = 20) => Array.from({ length: n }, (_, i) => `<rect x="${x + i * gap}" y="${y}" width="${s}" height="${s}" fill="${c}" transform="rotate(45 ${x + i * gap + s / 2} ${y + s / 2})"/>`).join("");
const cut = (x, y, w, h, k) => `M${x + k} ${y}H${x + w - k}L${x + w} ${y + k}V${y + h - k}L${x + w - k} ${y + h}H${x + k}L${x} ${y + h - k}V${y + k}Z`;
const bracket = (x, y, w, h, k, c, sw = 3) => `<path d="M${x} ${y + k}V${y}H${x + k}M${x + w - k} ${y}H${x + w}V${y + k}M${x + w} ${y + h - k}V${y + h}H${x + w - k}M${x + k} ${y + h}H${x}V${y + h - k}" fill="none" stroke="${c}" stroke-width="${sw}"/>`;
const barcode = (x, y, w, h, seed) => {
  let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) % 9973;
  let out = "", cx = x;
  while (cx < x + w) { s = (s * 9301 + 49297) % 233280; const bw = 2 + (s % 4); out += `<rect x="${cx}" y="${y}" width="${bw}" height="${h}" fill="${DIM}"/>`; cx += bw + 2 + (s % 3); }
  return out;
};
const defs = `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${BG2}"/><stop offset="1" stop-color="${BG1}"/></linearGradient>
<pattern id="hex" width="56" height="48.5" patternUnits="userSpaceOnUse"><path d="M14 0H42L56 24.25 42 48.5H14L0 24.25Z" fill="none" stroke="#fff" stroke-opacity="0.045" stroke-width="1.5"/></pattern>
<pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.5" fill="#000" fill-opacity="0.22"/></pattern>`;

async function renderPull(card, { balance, cost, owner, mode, qty, locked, maxScale } = {}) {
  const show = mode === "show";
  const W = 800, H = 1440;
  const st = sOf(card.star);
  const n = Math.min(5, Math.max(2, Number(card.star) || 2));
  const uri = await loadArt(card, maxScale && maxScale < 2 ? 1000 : 1400);
  const ax = 50, ay = 150, aw = 700, ah = 760;
  const nameSize = card.name.length > 20 ? 46 : card.name.length > 12 ? 60 : 74;
  const who = `${show ? "Dimiliki oleh" : "Didapatkan oleh"} ${clip(owner || "User", 340, 18, 0.6)}`;
  const cell = (x, w, ic, label, value, col) =>
    `${icon(ic, x + 18, 1010, 24, col, { sw: 2 })}${T(x + 54, 1030, label, { size: 12, font: FONTS.code, fill: DIM, ls: 2 })}${T(x + 18, 1078, value, { size: String(value).length > 10 ? 24 : 32, weight: 700, fill: TXT })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${defs}
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.6" stop-color="${BG1}" stop-opacity="0"/><stop offset="1" stop-color="${BG1}" stop-opacity="0.95"/></linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.4" r="0.6"><stop offset="0" stop-color="${st.c}" stop-opacity="0.28"/><stop offset="1" stop-color="${st.c}" stop-opacity="0"/></radialGradient>
    <clipPath id="art"><path d="${cut(ax, ay, aw, ah, 38)}"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#hex)"/>
  <rect x="0" y="0" width="${W}" height="96" fill="#000" fill-opacity="0.35"/><rect x="0" y="92" width="${W}" height="4" fill="${OR}"/>
  <path d="M0 0H290L258 96H0Z" fill="${OR}"/>
  ${T(36, 60, show ? "T-DOLL FILE" : "PRODUCTION", { size: 28, weight: 700, fill: "#14110a", ls: 2 })}
  ${T(W - 40, 46, `FILE NO. ${String(card.id).toUpperCase()}`, { size: 18, font: FONTS.code, anchor: "end", fill: TXT, ls: 2 })}
  ${T(W - 40, 74, show ? "ARCHIVE ACCESS GRANTED" : "NEW UNIT DEPLOYED", { size: 12, font: FONTS.code, anchor: "end", fill: OR, ls: 3 })}
  <path d="${cut(ax, ay, aw, ah, 38)}" fill="#0b0d0f"/>
  <g clip-path="url(#art)">
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" fill="url(#glow)"/>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" fill="url(#hex)"/>
    ${uri ? `<image href="${uri}" x="${ax}" y="${ay}" width="${aw}" height="${ah}" preserveAspectRatio="xMidYMin slice"/>` : icon("user", W / 2 - 90, ay + 300, 180, st.c, { sw: 1, opacity: 0.4 })}
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" fill="url(#fade)"/>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" fill="url(#scan)"/>
  </g>
  <path d="${cut(ax, ay, aw, ah, 38)}" fill="none" stroke="${st.c}" stroke-opacity="0.7" stroke-width="2"/>
  ${bracket(ax - 12, ay - 12, aw + 24, ah + 24, 46, OR)}
  <rect x="${ax + 24}" y="${ay + 24}" width="${st.label.length * 14 + 40}" height="40" fill="#000" fill-opacity="0.65" stroke="${st.c}"/>
  ${T(ax + 44, ay + 52, st.label, { size: 18, weight: 700, font: FONTS.code, fill: st.c, ls: 2 })}
  ${T(ax + aw - 24, ay + ah - nameSize - 44, String(card.type || "").toUpperCase(), { size: 18, font: FONTS.code, anchor: "end", fill: OR, ls: 3 })}
  ${pips(ax + 32, ay + ah - nameSize - 58, card.star >= 6 ? 5 : n, st.c, 16, 26)}
  ${T(ax + 24, ay + ah - 10, clip(card.name, aw - 48, nameSize, 0.6).toUpperCase(), { size: nameSize, weight: 700, fill: "#fff" })}
  <path d="${cut(50, 940, 700, 168, 24)}" fill="#000" fill-opacity="0.4" stroke="${OLIVE}" stroke-opacity="0.6"/>
  ${cell(50, 233, "id", "UNIT ID", String(card.id), OR)}
  ${cell(283, 234, "coin", "SELL VALUE", money(card.price), OR)}
  ${cell(517, 233, "layers", "CLASS / TYPE", String(card.type || "-").toUpperCase(), OLIVE)}
  <path d="M283 960V1090M517 960V1090" stroke="${OLIVE}" stroke-opacity="0.35"/>
  ${icon("user", 50, 1136, 24, TXT, { sw: 2 })}${T(86, 1156, who, { size: 18, weight: 600, fill: TXT })}
  ${card.rarity != null ? T(W - 50, 1156, `DROP RATE ${card.rarity}%`, { size: 15, font: FONTS.code, anchor: "end", fill: OR, ls: 1 }) : ""}
  ${show
    ? `${icon("lock", 50, 1186, 22, locked ? OR : DIM, { sw: 2 })}${T(82, 1204, `Jumlah x${qty || 1} / ${locked ? "Terkunci" : "Tidak terkunci"}`, { size: 16, font: FONTS.code, fill: DIM })}`
    : `${icon("bolt", 50, 1186, 22, OR, { sw: 2 })}${T(82, 1204, `Biaya ${money(cost ?? 0)} / Saldo ${money(balance)}`, { size: 16, font: FONTS.code, fill: DIM })}`}
  ${barcode(50, 1280, 380, 56, card.id)}
  ${T(50, 1362, "SUPANIGA MX / GIRLS FRONTLINE", { size: 13, font: FONTS.code, fill: DIM, ls: 4 })}
  <rect x="${W - 50 - 190}" y="1296" width="190" height="44" fill="none" stroke="${OR}" stroke-width="2"/>${T(W - 50 - 95, 1325, "CONFIDENTIAL", { size: 16, weight: 700, font: FONTS.code, anchor: "middle", fill: OR, ls: 3 })}
  <rect width="${W}" height="${H}" fill="url(#scan)" fill-opacity="0.5"/>
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" fill="none" stroke="${OR}" stroke-opacity="0.5" stroke-width="3"/>
  </svg>`;
  return toImage(svg, maxScale);
}

async function renderGrid(cards, { title, sub, chip, cols = 5, footLeft, footRight, showQty = false, maxScale }) {
  const TW = 200, TH = 270, GAP = 20, MX = 44;
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const W = MX * 2 + cols * TW + (cols - 1) * GAP;
  const top = 150;
  const H = cards.length ? top + rows * TH + (rows - 1) * GAP + 96 : 520;
  const uris = await pool(cards, 4, (c) => loadArt(c, 700));
  const tiles = cards.map((c, i) => {
    const st = sOf(c.star);
    const x = MX + (i % cols) * (TW + GAP), y = top + Math.floor(i / cols) * (TH + GAP);
    const n = Math.min(5, Math.max(2, Number(c.star) || 2)), artH = 206;
    return `<clipPath id="c${i}"><path d="${cut(x, y, TW, TH, 16)}"/></clipPath>
    <g clip-path="url(#c${i})">
      <rect x="${x}" y="${y}" width="${TW}" height="${TH}" fill="#0b0d0f"/>
      <rect x="${x}" y="${y}" width="${TW}" height="${artH}" fill="url(#hex)"/>
      ${uris[i] ? `<image href="${uris[i]}" x="${x}" y="${y}" width="${TW}" height="${artH}" preserveAspectRatio="xMidYMin slice"/>` : icon("user", x + TW / 2 - 28, y + 70, 56, st.c, { sw: 1.3, opacity: 0.45 })}
      <rect x="${x}" y="${y}" width="${TW}" height="${artH}" fill="url(#scan)"/>
      <rect x="${x}" y="${y + artH}" width="${TW}" height="${TH - artH}" fill="#14181c"/>
      <rect x="${x}" y="${y + artH}" width="${TW}" height="3" fill="${st.c}"/>
      <rect x="${x}" y="${y}" width="6" height="${artH}" fill="${st.c}" fill-opacity="0.9"/>
      ${pips(x + 16, y + 14, n, st.c, 9, 15)}
      ${T(x + 12, y + artH + 30, clip(c.name, TW - 24, 17, 0.6).toUpperCase(), { size: 17, weight: 700, fill: TXT })}
      ${T(x + 12, y + artH + 52, `ID ${c.id} / ${money(c.price)}`, { size: 12, font: FONTS.code, fill: DIM })}
      ${T(x + TW - 10, y + 24, String(c.type || "").toUpperCase().slice(0, 8), { size: 11, font: FONTS.code, anchor: "end", fill: OR, ls: 1 })}
    </g>
    <path d="${cut(x, y, TW, TH, 16)}" fill="none" stroke="${st.c}" stroke-opacity="0.75" stroke-width="2"/>
    ${showQty && c.qty > 1 ? `<rect x="${x + TW - 56}" y="${y + artH - 34}" width="48" height="26" fill="${OR}"/>${T(x + TW - 32, y + artH - 15, `x${c.qty}`, { size: 14, weight: 700, font: FONTS.code, anchor: "middle", fill: "#14110a" })}` : ""}
    ${c.locked ? `<rect x="${x + 12}" y="${y + artH - 34}" width="32" height="26" fill="#000" fill-opacity="0.75" stroke="${OR}"/>${icon("lock", x + 20, y + artH - 30, 16, OR, { sw: 2.2 })}` : ""}`;
  }).join("");
  const empty = cards.length ? "" : `${icon("user", W / 2 - 40, 190, 80, OR, { sw: 1.2, opacity: 0.6 })}${T(W / 2, 330, "Inventory masih kosong", { size: 24, weight: 700, anchor: "middle", fill: TXT })}${T(W / 2, 362, "Gunakan .gfl pull atau .gfl bulk untuk memulai.", { size: 16, anchor: "middle", fill: DIM })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${defs}</defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#hex)"/>
  <rect x="0" y="0" width="${W}" height="112" fill="#000" fill-opacity="0.35"/><rect x="0" y="108" width="${W}" height="4" fill="${OR}"/>
  <path d="M0 0H${MX + 40}L${MX + 10} 108H0Z" fill="${OR}"/>
  ${icon("shield", MX + 52, 30, 44, OR, { sw: 2 })}
  ${T(MX + 110, 62, title, { size: 28, weight: 700, ls: 3, fill: TXT })}
  ${T(MX + 110, 90, sub, { size: 12, font: FONTS.code, fill: OR, ls: 3 })}
  ${chip ? `<rect x="${W - MX - chip.w}" y="38" width="${chip.w}" height="38" fill="none" stroke="${OR}" stroke-width="2"/>${T(W - MX - chip.w / 2, 63, chip.text, { size: 13, font: FONTS.code, weight: 700, anchor: "middle", fill: OR, ls: 1.5 })}` : ""}
  ${tiles}${empty}
  <path d="M${MX} ${H - 58}H${W - MX}" stroke="${OLIVE}" stroke-opacity="0.4"/>
  ${T(MX, H - 26, footLeft || "", { size: 14, font: FONTS.code, fill: TXT })}
  ${T(W - MX, H - 26, footRight || "SUPANIGA MX / GIRLS FRONTLINE", { size: 12, font: FONTS.code, anchor: "end", fill: DIM, ls: 2 })}
  <rect width="${W}" height="${H}" fill="url(#scan)" fill-opacity="0.4"/>
  </svg>`;
  return toImage(svg, maxScale);
}

module.exports = { renderPull, renderGrid, money };
