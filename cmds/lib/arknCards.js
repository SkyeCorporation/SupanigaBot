/**
 * Kartu desain untuk .arkn (pull, bulk, inventory). Semua ikon SVG, tanpa emoji.
 * Font: Chakra Petch (judul/label) + IBM Plex Mono (ID/angka), keduanya bundel di assets/fonts.
 */
const fs = require("node:fs");
const path = require("node:path");
const { svgToPng, esc, fontSafe, FONTS } = require("./render");
const { icon } = require("./icons");
const { fantasyStar, sparklePath } = require("./fantasyStar");

const STAR = {
  1: { c: "#9ca3af", label: "COMMON" },
  2: { c: "#4ade80", label: "UNCOMMON" },
  3: { c: "#38bdf8", label: "RARE" },
  4: { c: "#a78bfa", label: "ELITE" },
  5: { c: "#fbbf24", label: "SUPERIOR" },
  6: { c: "#fb7185", label: "LEGENDARY" },
};
const starOf = (n) => STAR[Math.min(6, Math.max(1, Number(n) || 1))];

const money = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

const T = (x, y, text, o = {}) => {
  const { size = 16, weight = 500, fill = "#f1f5f9", font = FONTS.ui, anchor, ls, op } = o;
  return `<text x="${x}" y="${y}" font-family="${font}" font-weight="${weight}" font-size="${size}" fill="${fill}"${anchor ? ` text-anchor="${anchor}"` : ""}${ls ? ` letter-spacing="${ls}"` : ""}${op != null ? ` fill-opacity="${op}"` : ""}>${esc(text)}</text>`;
};
const clip = (text, maxW, size, em = 0.58) => {
  const max = Math.max(4, Math.floor(maxW / (size * em)));
  const s = fontSafe(text, 200, "Unknown");
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

const { getImage } = require("./arknStore");

/** Jalankan tugas dengan batas paralel (hindari rate limit GitHub saat memuat banyak gambar). */
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k], k);
    }
  }));
  return out;
}

/** Gambar karakter: dari folder bot, kalau belum ada diunduh dari GitHub (tanpa timeout) lalu disimpan. */
async function loadArt(card, maxSide = 0) {
  if (!card?.image) return null;
  try {
    const buf = await getImage(card.image, { maxSide });
    return `data:image/${buf[0] === 0xff ? "jpeg" : "png"};base64,${buf.toString("base64")}`;
  } catch (e) {
    console.warn(`[arkn] gambar gagal untuk ${card.id} (${card.image}): ${e.message}`);
    return null;
  }
}

const SCALE = 2;
/** SVG -> PNG HD (2x), tanpa sharp. */
const MAX_BYTES = 3.5 * 1024 * 1024;
async function toImage(svg, maxScale = SCALE) {
  let out = null;
  for (const sc of [2, 1.5, 1].filter((x) => x <= maxScale)) {
    out = svgToPng(svg, { scale: sc });
    if (out.length <= MAX_BYTES) return out;
  }
  return out;
}

const stars = (cx, cy, count, color, size = 9, gap = 22, total = 6) =>
  Array.from({ length: total }, (_, i) => fantasyStar(cx + i * gap, cy, size, { filled: i < count, tint: color })).join("");

function defs(accent) {
  return `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050912"/><stop offset="0.55" stop-color="#0b1424"/><stop offset="1" stop-color="#070d1a"/></linearGradient>
    <radialGradient id="halo"><stop offset="0" stop-color="${accent}" stop-opacity="0.28"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#cfe3f5" stroke-opacity="0.025"/></pattern>
    <filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="16"/></filter>
  </defs>`;
}

function art(x, y, w, h, r, color, uri, id) {
  let out = `<clipPath id="ac${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>`;
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#0a111e"/>`;
  out += `<circle cx="${x + w / 2}" cy="${y + h * 0.45}" r="${w * 0.62}" fill="url(#halo)" clip-path="url(#ac${id})"/>`;
  if (uri) out += `<image href="${uri}" x="${x - w * (ART_ZOOM - 1) / 2}" y="${y}" width="${w * ART_ZOOM}" height="${h * ART_ZOOM}" preserveAspectRatio="xMidYMin slice" clip-path="url(#ac${id})"/>`;
  else out += icon("user", x + w / 2 - 30, y + h / 2 - 30, 60, color, { sw: 1.4, opacity: 0.5 });
  out += `<rect x="${x}" y="${y + h * 0.62}" width="${w}" height="${h * 0.38}" fill="#050912" fill-opacity="0.0" clip-path="url(#ac${id})"/>`;
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="${color}" stroke-opacity="0.75" stroke-width="2"/>`;
  return out;
}

/** Logo Arknights (putih, transparan, 1400 px) sebagai data URI; null bila berkas tidak ada. */
let logoUri;
function arknLogo() {
  if (logoUri !== undefined) return logoUri;
  try {
    logoUri = `data:image/png;base64,${fs.readFileSync(path.resolve(__dirname, "..", "..", "assets", "arknights-logo.png")).toString("base64")}`;
  } catch { logoUri = null; }
  return logoUri;
}
const LOGO_RATIO = 3840 / 1087;
/** Karakter diperbesar 40% di dalam bingkai (bingkai/kartu tetap), fokus ke tengah-atas agar kepala tetap terlihat. */
const ART_ZOOM = 1.4;

/** Logo di footer kartu pull: rata kanan di x = right, tinggi h, sejajar vertikal dengan baris footer (y 1100-1150). */
function pullLogo(right, y, h) {
  const logo = arknLogo();
  if (!logo) return T(right, 1132, "SUPANIGA MX / ARKNIGHTS", { size: 12, font: FONTS.code, anchor: "end", fill: "#6b8197", ls: 2 });
  const w = Math.round(h * LOGO_RATIO * 10) / 10;
  return `<image href="${logo}" x="${right - w}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet" opacity="0.92"/>`;
}

function frame(W, H, accent, header, sub, chip) {
  // Top bar: logo Arknights setinggi blok judul (y 37-81), pemisah, lalu judul.
  const LH = 44, LW = Math.round(LH * LOGO_RATIO * 10) / 10, LX = 40, LY = 37;
  const logo = arknLogo();
  const titleX = logo ? LX + LW + 36 : 100;
  const mark = logo
    ? `<image href="${logo}" x="${LX}" y="${LY}" width="${LW}" height="${LH}" preserveAspectRatio="xMidYMid meet"/>` +
      `<path d="M${LX + LW + 18} 40V78" stroke="#fff" stroke-opacity="0.18" stroke-width="1.5"/>`
    : `<rect x="40" y="36" width="44" height="44" rx="13" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-opacity="0.5"/>` + icon("sparkle", 50, 46, 24, accent, { sw: 1.8 });
  return (
    `<rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#grid)"/>` +
    `<circle cx="${W - 120}" cy="30" r="320" fill="url(#halo)"/>` +
    mark +
    T(titleX, 60, header, { size: 22, weight: 700, ls: 3 }) + T(titleX, 80, sub, { size: 11, font: FONTS.code, fill: "#8fa4ba", ls: 2 }) +
    (chip ? `<rect x="${W - 40 - chip.w}" y="42" width="${chip.w}" height="34" rx="17" fill="#fff" fill-opacity="0.05" stroke="#fff" stroke-opacity="0.14"/>` + T(W - 40 - chip.w / 2, 64, chip.text, { size: 12, font: FONTS.code, anchor: "middle", ls: 1.5, fill: "#cfdbe8" }) : "") +
    `<path d="M40 100H${W - 40}" stroke="#fff" stroke-opacity="0.09"/><path d="M40 100H260" stroke="${accent}" stroke-width="2"/>`
  );
}

/** Satu kartu (hasil pull): poster potret, gambar karakter memenuhi kartu seperti kartu gacha. */
async function renderPull(card, { balance, cost, owner, mode, qty, locked, maxScale } = {}) {
  const show = mode === "show";
  const W = 800, H = 1200, R = 46;
  const st = starOf(card.star);
  const c = st.c;
  const uri = await loadArt(card, maxScale && maxScale < 2 ? 1000 : 1400);
  const nameSize = card.name.length > 18 ? 46 : card.name.length > 12 ? 58 : 72;
  const rays = Array.from({ length: 16 }, (_, i) => {
    const a1 = (i * 22.5 - 4) * Math.PI / 180, a2 = (i * 22.5 + 4) * Math.PI / 180;
    const cx = 400, cy = 470, L = 900;
    return `<path d="M${cx} ${cy}L${(cx + Math.cos(a1) * L).toFixed(1)} ${(cy + Math.sin(a1) * L).toFixed(1)}L${(cx + Math.cos(a2) * L).toFixed(1)} ${(cy + Math.sin(a2) * L).toFixed(1)}Z" fill="${c}" fill-opacity="0.07"/>`;
  }).join("");
  const corner = (x, y, sx, sy) => `<path d="M${x} ${y + sy * 54}V${y + sy * 14}Q${x} ${y} ${x + sx * 14} ${y}H${x + sx * 54}" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
  const stat = (x, w, label, value, ic, col) =>
    `${icon(ic, x + w / 2 - 12, 984, 24, col, { sw: 1.8 })}${T(x + w / 2, 1038, value, { size: value.length > 9 ? 26 : 34, weight: 700, anchor: "middle" })}${T(x + w / 2, 1064, label, { size: 11, font: FONTS.code, anchor: "middle", fill: "#9fb4c6", ls: 2 })}`;
  const pillText = `${card.star} STAR  ${st.label}`;
  const pillW = 78 + pillText.length * 14.5;
  const idW = 60 + String(card.id).length * 14;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1020"/><stop offset="1" stop-color="#04070e"/></linearGradient>
    <radialGradient id="halo" cx="0.5" cy="0.4" r="0.6"><stop offset="0" stop-color="${c}" stop-opacity="0.55"/><stop offset="0.6" stop-color="${c}" stop-opacity="0.12"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04070e" stop-opacity="0"/><stop offset="0.55" stop-color="#04070e" stop-opacity="0.92"/><stop offset="1" stop-color="#04070e" stop-opacity="1"/></linearGradient>
    <linearGradient id="topfade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04070e" stop-opacity="0.75"/><stop offset="1" stop-color="#04070e" stop-opacity="0"/></linearGradient>
    <clipPath id="card"><rect x="0" y="0" width="${W}" height="${H}" rx="${R}"/></clipPath>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <ellipse cx="400" cy="470" rx="560" ry="560" fill="url(#halo)"/>
    ${rays}
    ${uri ? `<image href="${uri}" x="${-W * (ART_ZOOM - 1) / 2}" y="0" width="${W * ART_ZOOM}" height="${1000 * ART_ZOOM}" preserveAspectRatio="xMidYMin slice"/>` : icon("user", 320, 360, 160, c, { sw: 1, opacity: 0.35 })}
    <rect x="0" y="0" width="${W}" height="220" fill="url(#topfade)"/>
    <rect x="0" y="560" width="${W}" height="440" fill="url(#fade)"/>
    <rect x="0" y="1000" width="${W}" height="200" fill="#04070e"/>
    <path d="M-20 880 L820 820" stroke="${c}" stroke-opacity="0.0"/>
  </g>
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="${R - 2}" fill="none" stroke="${c}" stroke-width="5"/>
  <rect x="16" y="16" width="${W - 32}" height="${H - 32}" rx="${R - 14}" fill="none" stroke="${c}" stroke-opacity="0.3" stroke-width="1.5"/>
  ${corner(34, 34, 1, 1)}${corner(W - 34, 34, -1, 1)}${corner(34, H - 34, 1, -1)}${corner(W - 34, H - 34, -1, -1)}

  <rect x="52" y="56" width="${pillW}" height="46" rx="23" fill="#04070e" fill-opacity="0.72" stroke="${c}" stroke-opacity="0.8" stroke-width="1.6"/>
  ${fantasyStar(80, 79, 11, { tint: c })}
  ${T(102, 86, `${card.star} STAR  ${st.label}`, { size: 17, weight: 700, fill: c, ls: 2.5 })}
  <rect x="${W - 52 - idW}" y="56" width="${idW}" height="46" rx="23" fill="#04070e" fill-opacity="0.72" stroke="#fff" stroke-opacity="0.25"/>
  ${T(W - 52 - idW / 2, 86, `ID ${card.id}`, { size: 18, font: FONTS.code, weight: 600, anchor: "middle", fill: "#e6eef6", ls: 1 })}

  ${T(60, 800, show ? "OPERATOR SHOWCASE" : "NEW OPERATOR RECRUITED", { size: 14, font: FONTS.code, fill: c, ls: 5 })}
  ${T(56, 880, clip(card.name, 690, nameSize, 0.56), { size: nameSize, weight: 700, ls: 0.5 })}
  ${stars(72, 930, Number(card.star) || 1, c, 13, 38)}
  ${owner ? `${icon("user", W - 60 - (`${show ? "Dimiliki oleh" : "Didapatkan oleh"} ${clip(owner, 330, 16, 0.6)}`.length * 8.1) - 30, 915, 22, "#cfdbe8", { sw: 1.8 })}${T(W - 60, 933, `${show ? "Dimiliki oleh" : "Didapatkan oleh"} ${clip(owner, 330, 16, 0.6)}`, { size: 16, weight: 600, anchor: "end", fill: "#cfdbe8" })}` : ""}
  <path d="M60 962H${W - 60}" stroke="${c}" stroke-opacity="0.5" stroke-width="1.5"/>

  ${stat(52, 232, "SELL VALUE", money(card.price), "coin", "#fbbf24")}
  ${stat(284, 232, "DROP RATE", card.rarity != null ? `${card.rarity}%` : "-", "spark", "#5eead4")}
  ${stat(516, 232, "SKIN TYPE", String(card.type || "-").toUpperCase(), "layers", "#a78bfa")}
  <path d="M284 990V1070M516 990V1070" stroke="#fff" stroke-opacity="0.12"/>

  <path d="M60 1096H${W - 60}" stroke="#fff" stroke-opacity="0.1"/>
  ${show
    ? `${icon("layers", 60, 1116, 20, "#a78bfa", { sw: 1.9 })}${T(88, 1132, `Jumlah x${qty || 1}`, { size: 15, font: FONTS.code, fill: "#cfdbe8" })}
  ${icon("lock", 270, 1116, 20, locked ? "#fbbf24" : "#64748b", { sw: 1.9 })}${T(298, 1132, locked ? "Terkunci" : "Tidak terkunci", { size: 15, font: FONTS.code, fill: locked ? "#fbbf24" : "#9fb4c6" })}`
    : `${icon("bolt", 60, 1116, 20, "#a78bfa", { sw: 1.9 })}${T(88, 1132, `Biaya ${money(cost ?? 0)}`, { size: 15, font: FONTS.code, fill: "#cfdbe8" })}`}
  ${pullLogo(W - 60, 1106, 36)}
  </svg>`;
  return toImage(svg, maxScale);
}

/** Grid kartu kecil dipakai bulk & inventory. */
async function renderGrid(cards, { title, sub, chip, cols = 5, footLeft, footRight, showQty = false, accent = "#a78bfa", maxScale }) {
  const TW = 200, TH = 326, GAP = 18, MX = 40;
  const rows = Math.ceil(cards.length / cols);
  const W = MX * 2 + cols * TW + (cols - 1) * GAP;
  const top = 128;
  const H = top + rows * TH + (rows - 1) * GAP + 96;
  const uris = await pool(cards, 4, (c) => loadArt(c, 760));
  const tiles = cards.map((c, i) => {
    const st = starOf(c.star);
    const x = MX + (i % cols) * (TW + GAP);
    const y = top + Math.floor(i / cols) * (TH + GAP);
    const price = money(c.price);
    return `<rect x="${x}" y="${y}" width="${TW}" height="${TH}" rx="20" fill="${st.c}" fill-opacity="0.06" stroke="${st.c}" stroke-opacity="0.38" stroke-width="1.4"/>
      <path d="M${x + 22} ${y + 1}H${x + TW - 22}" stroke="${st.c}" stroke-width="2.5"/>
      ${art(x + 10, y + 12, TW - 20, 200, 14, st.c, uris[i], `g${i}`)}
      <rect x="${x + 16}" y="${y + 18}" width="46" height="22" rx="11" fill="#050912" fill-opacity="0.78" stroke="${st.c}" stroke-opacity="0.6"/>
      ${T(x + 39, y + 34, `${c.star}`, { size: 13, weight: 700, font: FONTS.code, anchor: "middle", fill: st.c })}
      ${showQty && c.qty > 1 ? `<rect x="${x + TW - 62}" y="${y + 18}" width="46" height="22" rx="11" fill="${st.c}" fill-opacity="0.95"/>${T(x + TW - 39, y + 34, `x${c.qty}`, { size: 13, weight: 700, font: FONTS.code, anchor: "middle", fill: "#050912" })}` : ""}
      ${c.locked ? (() => { const lx = showQty && c.qty > 1 ? x + TW - 100 : x + TW - 38; return `<circle cx="${lx}" cy="${y + 29}" r="13" fill="#050912" fill-opacity="0.85" stroke="#fbbf24" stroke-opacity="0.8"/>${icon("lock", lx - 8, y + 21, 16, "#fbbf24", { sw: 2.2 })}`; })() : ""}
      ${T(x + 14, y + 238, clip(c.name, TW - 28, 18, 0.58), { size: 18, weight: 700 })}
      ${T(x + 14, y + 259, `ID ${c.id}  /  ${c.type || "-"}`, { size: 12, font: FONTS.code, fill: "#9fb4c6", ls: 0.5 })}
      ${stars(x + 20, y + 284, Number(c.star) || 1, st.c, 6, 15)}
      ${icon("coin", x + TW - 74, y + 296, 14, "#fbbf24", { sw: 2 })}${T(x + TW - 14, y + 309, price, { size: 13, font: FONTS.code, anchor: "end", fill: "#fbbf24", weight: 600 })}`;
  }).join("");
  const empty = cards.length ? "" : `${icon("user", W / 2 - 40, 190, 80, "#64748b", { sw: 1.2 })}${T(W / 2, 330, "Inventory masih kosong", { size: 24, weight: 700, anchor: "middle" })}${T(W / 2, 362, "Gunakan .arkn pull atau .arkn bulk untuk memulai.", { size: 16, anchor: "middle", fill: "#8fa4ba" })}`;
  const Hh = cards.length ? H : 520;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}">${defs(accent)}
  ${frame(W, Hh, accent, title, sub, chip)}${tiles}${empty}
  <path d="M40 ${Hh - 64}H${W - 40}" stroke="#fff" stroke-opacity="0.09"/>
  ${T(40, Hh - 30, footLeft || "", { size: 14, font: FONTS.code, fill: "#cfdbe8" })}
  ${T(W - 40, Hh - 30, footRight || "SUPANIGA MX / ARKNIGHTS", { size: 12, font: FONTS.code, anchor: "end", fill: "#6b8197", ls: 2 })}
  </svg>`;
  return toImage(svg, maxScale);
}

module.exports = { renderPull, renderGrid, money, starOf };
