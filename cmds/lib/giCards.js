/**
 * Kartu desain untuk .gi (Genshin Impact): tema "Teyvat" - navy malam, emas, jendela lengkung,
 * pita bergaya buku harian. Sengaja berbeda dari Arknights dan kartu status. Semua ikon SVG, tanpa emoji.
 */
const { svgToPng, esc, fontSafe, FONTS } = require("./render");
const { icon } = require("./icons");
const { fantasyStar, sparklePath } = require("./fantasyStar");
const { getImage } = require("./giStore");

const STAR = {
  1: { c: "#b8bec6", a: "#6b7280", b: "#9aa3ad", label: "1 STAR" },
  2: { c: "#8fd3a8", a: "#3f7a5c", b: "#6fb593", label: "2 STAR" },
  3: { c: "#7fb4ff", a: "#35568f", b: "#5a8fd1", label: "3 STAR" },
  4: { c: "#c99bff", a: "#6a3f9e", b: "#a472d6", label: "4 STAR" },
  5: { c: "#ffd27a", a: "#a8602f", b: "#e8a94a", label: "5 STAR" },
  6: { c: "#ff9a9a", a: "#9e3a3a", b: "#e06666", label: "6 STAR" },
};
const starOf = (n) => STAR[Math.min(6, Math.max(1, Number(n) || 1))];
const GOLD = "#d9bd7a", CREAM = "#f3e9d2", INK = "#2a2438", NAVY1 = "#121936", NAVY2 = "#222c57";

const money = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
const T = (x, y, text, o = {}) => {
  const { size = 16, weight = 500, fill = CREAM, font = FONTS.ui, anchor, ls, op } = o;
  return `<text x="${x}" y="${y}" font-family="${font}" font-weight="${weight}" font-size="${size}" fill="${fill}"${anchor ? ` text-anchor="${anchor}"` : ""}${ls ? ` letter-spacing="${ls}"` : ""}${op != null ? ` fill-opacity="${op}"` : ""}>${esc(text)}</text>`;
};
const clip = (text, maxW, size, em = 0.58) => {
  const max = Math.max(4, Math.floor(maxW / (size * em)));
  const s = fontSafe(text, 200, "Unknown");
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}
async function loadArt(card, maxSide = 0) {
  if (!card?.image) return null;
  try {
    const buf = await getImage(card.image, { maxSide });
    return `data:image/${buf[0] === 0xff ? "jpeg" : "png"};base64,${buf.toString("base64")}`;
  } catch (e) {
    console.warn(`[gi] gambar gagal untuk ${card.id} (${card.image}): ${e.message}`);
    return null;
  }
}

const MAX_BYTES = 3.5 * 1024 * 1024;
async function toImage(svg, maxScale = 2) {
  let out = null;
  for (const sc of [2, 1.5, 1].filter((x) => x <= maxScale)) {
    out = svgToPng(svg, { scale: sc });
    if (out.length <= MAX_BYTES) return out;
  }
  return out;
}

const spark = (x0, y0, s0, color, op = 1) => { const x = +x0, y = +y0, s = +s0; return `<path d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z" fill="${color}" fill-opacity="${op}"/>`; };
const goldStars = (x, y, n, size = 11, gap = 28) =>
  Array.from({ length: n }, (_, i) => fantasyStar(x + i * gap, y, size, { filled: true, tint: "#ffd27a" })).join("");
const sparkles = (W, H, seed = 7) => {
  let s = seed, out = "";
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 46; i++) out += spark((rnd() * W).toFixed(0), (rnd() * H).toFixed(0), 2 + rnd() * 5, "#ffe9b0", 0.15 + rnd() * 0.5);
  return out;
};
const diamond = (x, y, s, color) => `<path d="M${x} ${y - s}L${x + s} ${y}L${x} ${y + s}L${x - s} ${y}Z" fill="${color}"/>`;
const divider = (x1, x2, y) => `<path d="M${x1} ${y}H${(x1 + x2) / 2 - 14}M${(x1 + x2) / 2 + 14} ${y}H${x2}" stroke="${GOLD}" stroke-opacity="0.55" stroke-width="1.5"/>${diamond((x1 + x2) / 2, y, 6, GOLD)}`;
const archPath = (x, y, w, h) => `M${x} ${y + h}V${y + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y + w / 2}V${y + h}Z`;

const bgDefs = (id = "") => `<linearGradient id="night${id}" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${NAVY2}"/><stop offset="1" stop-color="${NAVY1}"/></linearGradient>`;

/** Satu karakter (pull/show): poster potret, jendela lengkung besar di atas + pita nama dan panel info di bawah. */
async function renderPull(card, { balance, cost, owner, mode, qty, locked, maxScale } = {}) {
  const show = mode === "show";
  const W = 800, H = 1440;
  const st = starOf(card.star);
  const n = Number(card.star) || 1;
  const uri = await loadArt(card, maxScale && maxScale < 2 ? 1000 : 1400);
  const ax = 70, ay = 70, aw = 660, ah = 940;
  const nameSize = card.name.length > 20 ? 44 : card.name.length > 13 ? 56 : 68;
  const who = `${show ? "Dimiliki oleh" : "Didapatkan oleh"} ${clip(owner || "User", 360, 17, 0.6)}`;
  const cell = (x, w, ic, label, value, col) =>
    `${icon(ic, x + w / 2 - 12, 1152, 24, col, { sw: 1.8 })}${T(x + w / 2, 1202, value, { size: String(value).length > 9 ? 22 : 28, weight: 700, anchor: "middle" })}${T(x + w / 2, 1228, label, { size: 11, font: FONTS.code, anchor: "middle", fill: "#a9a3c2", ls: 2 })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${bgDefs()}
    <radialGradient id="aura" cx="0.5" cy="0.4" r="0.7"><stop offset="0" stop-color="${st.b}" stop-opacity="0.8"/><stop offset="0.6" stop-color="${st.a}" stop-opacity="0.35"/><stop offset="1" stop-color="${NAVY1}" stop-opacity="0"/></radialGradient>
    <linearGradient id="win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${st.a}"/><stop offset="1" stop-color="#171d3f"/></linearGradient>
    <linearGradient id="foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NAVY1}" stop-opacity="0"/><stop offset="1" stop-color="${NAVY1}" stop-opacity="0.92"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4dc9c"/><stop offset="1" stop-color="#b8923f"/></linearGradient>
    <linearGradient id="ribbon" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${NAVY1}" stop-opacity="0"/><stop offset="0.2" stop-color="${st.a}"/><stop offset="0.8" stop-color="${st.a}"/><stop offset="1" stop-color="${NAVY1}" stop-opacity="0"/></linearGradient>
    <clipPath id="arch"><path d="${archPath(ax, ay, aw, ah)}"/></clipPath>
    <clipPath id="card"><rect width="${W}" height="${H}" rx="40"/></clipPath>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="url(#night)"/>
    <circle cx="${W / 2}" cy="560" r="700" fill="url(#aura)"/>
    ${sparkles(W, H)}
    <path d="${archPath(ax - 18, ay - 18, aw + 36, ah + 36)}" fill="none" stroke="url(#gold)" stroke-width="3"/>
    <path d="${archPath(ax, ay, aw, ah)}" fill="url(#win)"/>
    <g clip-path="url(#arch)">
      <circle cx="${W / 2}" cy="${ay + 420}" r="420" fill="url(#aura)"/>
      ${uri ? `<image href="${uri}" x="${ax}" y="${ay}" width="${aw}" height="${ah}" preserveAspectRatio="xMidYMin slice"/>` : icon("user", W / 2 - 90, ay + 440, 180, st.c, { sw: 1, opacity: 0.4 })}
      <rect x="${ax}" y="${ay + ah - 200}" width="${aw}" height="200" fill="url(#foot)"/>
    </g>
    <path d="${archPath(ax, ay, aw, ah)}" fill="none" stroke="${st.c}" stroke-opacity="0.8" stroke-width="2.5"/>
    ${goldStars(W / 2 - (n - 1) * 17, ay + ah - 36, n, 13, 34)}
    <rect x="${W - 70 - 190}" y="${ay + 18}" width="170" height="36" rx="18" fill="${NAVY1}" fill-opacity="0.75" stroke="${st.c}" stroke-opacity="0.85"/>
    ${T(W - 70 - 105, ay + 42, st.label, { size: 15, weight: 700, font: FONTS.code, anchor: "middle", fill: st.c, ls: 2 })}
    ${T(W / 2, 1046, show ? "CHARACTER ARCHIVE" : "WISH RESULT", { size: 14, font: FONTS.code, anchor: "middle", fill: GOLD, ls: 6 })}
    <rect x="0" y="1056" width="${W}" height="84" fill="url(#ribbon)"/>
    ${T(W / 2, 1112, clip(card.name, 700, nameSize, 0.56), { size: nameSize, weight: 700, anchor: "middle", fill: "#fff7e0" })}
    ${divider(70, W - 70, 1140)}
    ${cell(70, 220, "id", "CARD ID", String(card.id), "#ffd27a")}
    ${cell(290, 220, "coin", "SELL VALUE", money(card.price), "#ffd27a")}
    ${cell(510, 220, "layers", "SKIN", String(card.type || "-").toUpperCase(), "#c99bff")}
    <path d="M290 1160V1230M510 1160V1230" stroke="${GOLD}" stroke-opacity="0.25"/>
    <path d="M70 1258H${W - 70}" stroke="${GOLD}" stroke-opacity="0.25"/>
    ${icon("user", 70, 1286, 22, CREAM, { sw: 1.8 })}${T(102, 1304, who, { size: 17, weight: 600 })}
    ${show
      ? `${icon("lock", 70, 1330, 20, locked ? "#ffd27a" : "#8d88aa", { sw: 1.9 })}${T(98, 1346, `Jumlah x${qty || 1} / ${locked ? "Terkunci" : "Tidak terkunci"}`, { size: 15, font: FONTS.code, fill: "#cfd0e6" })}`
      : `${icon("bolt", 70, 1330, 20, "#7fb4ff", { sw: 1.9 })}${T(98, 1346, `Biaya ${money(cost ?? 0)} / Saldo ${money(balance)}`, { size: 15, font: FONTS.code, fill: "#cfd0e6" })}`}
    ${card.rarity != null ? T(W - 70, 1304, `DROP ${card.rarity}%`, { size: 15, font: FONTS.code, anchor: "end", fill: "#7fe0c8", ls: 1 }) : ""}
    ${T(W - 70, 1346, "SUPANIGA MX / GENSHIN IMPACT", { size: 11, font: FONTS.code, anchor: "end", fill: "#8d88aa", ls: 2 })}
  </g>
  <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="39" fill="none" stroke="url(#gold)" stroke-width="3"/>
  </svg>`;
  return toImage(svg, maxScale);
}

/** Grid karakter (bulk & inventory): ubin ala tas Genshin - latar gradasi bintang, pita nama krem. */
async function renderGrid(cards, { title, sub, chip, cols = 5, footLeft, footRight, showQty = false, maxScale }) {
  const TW = 200, TH = 270, GAP = 20, MX = 44;
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const W = MX * 2 + cols * TW + (cols - 1) * GAP;
  const top = 140;
  const H = cards.length ? top + rows * TH + (rows - 1) * GAP + 90 : 520;
  const uris = await pool(cards, 4, (c) => loadArt(c, 700));
  const grads = [], tiles = cards.map((c, i) => {
    const st = starOf(c.star);
    const x = MX + (i % cols) * (TW + GAP), y = top + Math.floor(i / cols) * (TH + GAP);
    const artH = 214, n = Number(c.star) || 1;
    grads.push(`<linearGradient id="t${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${st.a}"/><stop offset="1" stop-color="${st.b}"/></linearGradient><clipPath id="c${i}"><path d="M${x + 12} ${y}H${x + TW - 12}Q${x + TW} ${y} ${x + TW} ${y + 12}V${y + TH - 12}Q${x + TW} ${y + TH} ${x + TW - 12} ${y + TH}H${x + 12}Q${x} ${y + TH} ${x} ${y + TH - 12}V${y + 12}Q${x} ${y} ${x + 12} ${y}Z"/></clipPath>`);
    return `<g clip-path="url(#c${i})">
      <rect x="${x}" y="${y}" width="${TW}" height="${TH}" fill="url(#t${i})"/>
      ${uris[i] ? `<image href="${uris[i]}" x="${x}" y="${y}" width="${TW}" height="${artH}" preserveAspectRatio="xMidYMin slice"/>` : icon("user", x + TW / 2 - 30, y + 70, 60, "#fff", { sw: 1.3, opacity: 0.45 })}
      <rect x="${x}" y="${y + artH - 40}" width="${TW}" height="40" fill="${st.a}" fill-opacity="0.45"/>
      ${goldStars(x + TW / 2 - (n - 1) * 8.5, y + artH - 16, n, 6, 17)}
      <rect x="${x}" y="${y + artH}" width="${TW}" height="${TH - artH}" fill="${CREAM}"/>
      ${T(x + TW / 2, y + artH + 24, clip(c.name, TW - 20, 17, 0.58), { size: 17, weight: 700, anchor: "middle", fill: INK })}
      ${T(x + TW / 2, y + artH + 44, `ID ${c.id} / ${money(c.price)}`, { size: 12, font: FONTS.code, anchor: "middle", fill: "#6b6482" })}
    </g>
    <path d="M${x + 12} ${y}H${x + TW - 12}Q${x + TW} ${y} ${x + TW} ${y + 12}V${y + TH - 12}Q${x + TW} ${y + TH} ${x + TW - 12} ${y + TH}H${x + 12}Q${x} ${y + TH} ${x} ${y + TH - 12}V${y + 12}Q${x} ${y} ${x + 12} ${y}Z" fill="none" stroke="${GOLD}" stroke-opacity="0.8" stroke-width="2"/>
    ${showQty && c.qty > 1 ? `<rect x="${x + TW - 54}" y="${y + artH - 2 - 8}" width="0" height="0"/><circle cx="${x + TW - 26}" cy="${y + 26}" r="17" fill="${CREAM}" stroke="${GOLD}" stroke-width="1.5"/>${T(x + TW - 26, y + 31, `x${c.qty}`, { size: 13, weight: 700, font: FONTS.code, anchor: "middle", fill: INK })}` : ""}
    ${c.locked ? `<circle cx="${x + 26}" cy="${y + 26}" r="16" fill="${NAVY1}" fill-opacity="0.85" stroke="#ffd27a"/>${icon("lock", x + 18, y + 18, 16, "#ffd27a", { sw: 2.2 })}` : ""}`;
  }).join("");
  const empty = cards.length ? "" : `${icon("user", W / 2 - 40, 190, 80, GOLD, { sw: 1.2, opacity: 0.6 })}${T(W / 2, 330, "Inventory masih kosong", { size: 24, weight: 700, anchor: "middle" })}${T(W / 2, 362, "Gunakan .gi pull atau .gi bulk untuk memulai.", { size: 16, anchor: "middle", fill: "#a9a3c2" })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${bgDefs()}<linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b8923f"/><stop offset="0.5" stop-color="#f4dc9c"/><stop offset="1" stop-color="#b8923f"/></linearGradient>${grads.join("")}</defs>
  <rect width="${W}" height="${H}" fill="url(#night)"/>${sparkles(W, H, 11)}
  ${spark(MX + 14, 62, 12, "#ffd27a")}
  ${T(MX + 38, 66, title, { size: 28, weight: 700, ls: 4, fill: "#fff7e0" })}
  ${T(MX + 38, 92, sub, { size: 12, font: FONTS.code, fill: "#a9a3c2", ls: 2 })}
  ${chip ? `<rect x="${W - MX - chip.w}" y="44" width="${chip.w}" height="38" rx="19" fill="none" stroke="${GOLD}" stroke-opacity="0.7" stroke-width="1.5"/>${T(W - MX - chip.w / 2, 69, chip.text, { size: 13, font: FONTS.code, anchor: "middle", fill: GOLD, ls: 1.5 })}` : ""}
  ${divider(MX, W - MX, 114)}
  ${tiles}${empty}
  <path d="M${MX} ${H - 58}H${W - MX}" stroke="${GOLD}" stroke-opacity="0.25"/>
  ${T(MX, H - 26, footLeft || "", { size: 14, font: FONTS.code, fill: CREAM })}
  ${T(W - MX, H - 26, footRight || "SUPANIGA MX / GENSHIN IMPACT", { size: 12, font: FONTS.code, anchor: "end", fill: "#8d88aa", ls: 2 })}
  </svg>`;
  return toImage(svg, maxScale);
}

module.exports = { renderPull, renderGrid, money, starOf };
