/**
 * Kartu desain untuk .arkn (pull, bulk, inventory). Semua ikon SVG, tanpa emoji.
 * Font: Chakra Petch (judul/label) + IBM Plex Mono (ID/angka), keduanya bundel di assets/fonts.
 */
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

/** Unduh gambar kartu, kecilkan, kembalikan data URI (atau null bila gagal). */
async function loadArt(url, w, h) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { "user-agent": "Mozilla/5.0 SupanigaMX" } });
    if (!res.ok) return null;
    let buf = Buffer.from(await res.arrayBuffer());
    try {
      const sharp = require("sharp");
      buf = await sharp(buf).resize(w, h, { fit: "cover", position: "top" }).png({ compressionLevel: 9, palette: false }).toBuffer();
    } catch {
      /* tanpa sharp: pakai gambar asli */
    }
    return `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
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
  if (uri) out += `<image href="${uri}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMin slice" clip-path="url(#ac${id})"/>`;
  else out += icon("user", x + w / 2 - 30, y + h / 2 - 30, 60, color, { sw: 1.4, opacity: 0.5 });
  out += `<rect x="${x}" y="${y + h * 0.62}" width="${w}" height="${h * 0.38}" fill="#050912" fill-opacity="0.0" clip-path="url(#ac${id})"/>`;
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="${color}" stroke-opacity="0.75" stroke-width="2"/>`;
  return out;
}

function frame(W, H, accent, header, sub, chip) {
  return (
    `<rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#grid)"/>` +
    `<circle cx="${W - 120}" cy="30" r="320" fill="url(#halo)"/>` +
    `<rect x="40" y="36" width="44" height="44" rx="13" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-opacity="0.5"/>` +
    icon("sparkle", 50, 46, 24, accent, { sw: 1.8 }) +
    T(100, 60, header, { size: 22, weight: 700, ls: 3 }) + T(100, 80, sub, { size: 11, font: FONTS.code, fill: "#8fa4ba", ls: 2 }) +
    (chip ? `<rect x="${W - 40 - chip.w}" y="42" width="${chip.w}" height="34" rx="17" fill="#fff" fill-opacity="0.05" stroke="#fff" stroke-opacity="0.14"/>` + T(W - 40 - chip.w / 2, 64, chip.text, { size: 12, font: FONTS.code, anchor: "middle", ls: 1.5, fill: "#cfdbe8" }) : "") +
    `<path d="M40 100H${W - 40}" stroke="#fff" stroke-opacity="0.09"/><path d="M40 100H260" stroke="${accent}" stroke-width="2"/>`
  );
}

/** Satu kartu (hasil pull). */
async function renderPull(card, { balance, cost } = {}) {
  const W = 1100, H = 660;
  const st = starOf(card.star);
  const uri = await loadArt(card.image, 440, 520);
  const sw = Math.min(40, 14 + String(card.name).length * 0.0);
  const nameSize = card.name.length > 16 ? 38 : 50;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${defs(st.c)}
  ${frame(W, H, st.c, "OPERATOR ACQUIRED", "ARKNIGHTS RECRUITMENT / SINGLE PULL", { w: 190, text: `PULL / ${card.id}` })}
  <rect x="40" y="124" width="1020" height="440" rx="28" fill="#fff" fill-opacity="0.03" stroke="${st.c}" stroke-opacity="0.35"/>
  <rect x="62" y="128" width="440" height="432" rx="22" fill="${st.c}" fill-opacity="0.05" filter="url(#blur)"/>
  ${art(62, 138, 400, 412, 22, st.c, uri, "p")}
  ${T(526, 178, `${st.label} / ${card.star} STAR`, { size: 13, font: FONTS.code, fill: st.c, ls: 3 })}
  ${T(526, 238, clip(card.name, 500, nameSize, 0.52), { size: nameSize, weight: 700, ls: 0.5 })}
  ${stars(540, 286, Number(card.star) || 1, st.c, 11, 30)}
  <rect x="526" y="318" width="${Math.min(240, 70 + String(card.id).length * 13)}" height="34" rx="17" fill="${st.c}" fill-opacity="0.12" stroke="${st.c}" stroke-opacity="0.45"/>
  ${icon("id", 538, 325, 20, st.c, { sw: 1.8 })}${T(566, 341, `ID ${card.id}`, { size: 15, font: FONTS.code, weight: 600, fill: st.c, ls: 1 })}
  <rect x="${526 + Math.min(240, 70 + String(card.id).length * 13) + 12}" y="318" width="150" height="34" rx="17" fill="#fff" fill-opacity="0.05" stroke="#fff" stroke-opacity="0.16"/>
  ${T(526 + Math.min(240, 70 + String(card.id).length * 13) + 87, 341, `TYPE ${card.type || "-"}`, { size: 14, font: FONTS.code, anchor: "middle", fill: "#cfdbe8", ls: 1 })}
  ${[
    { l: "SELL VALUE", v: money(card.price), i: "coin", c: "#fbbf24" },
    { l: "DROP RATE", v: card.rarity != null ? `${card.rarity}%` : "-", i: "spark", c: "#5eead4" },
    { l: "PULL COST", v: money(cost ?? 0), i: "bolt", c: "#a78bfa" },
  ].map((k, i) => {
    const x = 526 + i * 176;
    return `<rect x="${x}" y="392" width="164" height="92" rx="18" fill="${k.c}" fill-opacity="0.07" stroke="${k.c}" stroke-opacity="0.35"/>${icon(k.i, x + 14, 406, 22, k.c, { sw: 1.8 })}${T(x + 44, 422, k.l, { size: 10.5, font: FONTS.code, fill: "#9fb4c6", ls: 1.6 })}${T(x + 14, 464, k.v, { size: k.v.length > 9 ? 22 : 28, weight: 700, font: FONTS.ui })}`;
  }).join("")}
  ${T(526, 530, "Tersimpan di inventory. Gunakan  .arkn inv  untuk melihat koleksi.", { size: 14, fill: "#8fa4ba" })}
  <path d="M40 596H1060" stroke="#fff" stroke-opacity="0.09"/>
  ${icon("coin", 40, 608, 22, "#fbbf24", { sw: 1.8 })}${T(72, 625, `Saldo ${money(balance)}`, { size: 15, font: FONTS.code, fill: "#cfdbe8" })}
  ${T(1060, 625, "SUPANIGA MX / ARKNIGHTS", { size: 12, font: FONTS.code, anchor: "end", fill: "#6b8197", ls: 2 })}
  </svg>`;
  return svgToPng(svg);
}

/** Grid kartu kecil dipakai bulk & inventory. */
async function renderGrid(cards, { title, sub, chip, cols = 5, footLeft, footRight, showQty = false, accent = "#a78bfa" }) {
  const TW = 200, TH = 326, GAP = 18, MX = 40;
  const rows = Math.ceil(cards.length / cols);
  const W = MX * 2 + cols * TW + (cols - 1) * GAP;
  const top = 128;
  const H = top + rows * TH + (rows - 1) * GAP + 96;
  const uris = await Promise.all(cards.map((c) => loadArt(c.image, TW * 2, 200 * 2)));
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
  return svgToPng(svg);
}

module.exports = { renderPull, renderGrid, money, starOf };
