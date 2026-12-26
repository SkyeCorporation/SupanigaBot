/**
 * Kartu Blue Archive: tema "Schale" - terang, biru langit, cincin halo, garis diagonal, panel putih membulat.
 * Sengaja kontras dengan kartu Arknights/Genshin (gelap). Semua ikon SVG, tanpa emoji.
 */
const { icon } = require("./icons");
const { getImage } = require("./baStore");
const { T, clip, money, pool, artLoader, toImage, starPath, FONTS } = require("./cardKit");
const loadArt = artLoader(getImage, "ba");

const NAVY = "#12294d", SKY = "#2d9cff", PALE = "#eaf5ff", INK2 = "#5a7394";
const STAR = {
  1: { c: "#4aa3e8", d: "#cfe8ff", label: "1 STAR" },
  2: { c: "#f2a900", d: "#ffeab3", label: "2 STAR" },
  3: { c: "#ff6fa5", d: "#ffd3e4", label: "3 STAR" },
  // Hasil merge: makin mewah. 4 = ungu kerajaan (bingkai gradasi), 5 = prismatik emas-pelangi.
  4: { c: "#8b5cf6", d: "#e6dcff", label: "4 STAR", lux: ["#8b5cf6", "#d946ef", "#f2a900"] },
  5: { c: "#e0a100", d: "#fff2c4", label: "5 STAR", lux: ["#ff6fa5", "#f2a900", "#4ade80", "#38bdf8", "#8b5cf6"] },
};
const MAXS = 5;
const sOf = (n) => STAR[Math.min(MAXS, Math.max(1, Number(n) || 1))];
/** Gradasi bingkai untuk kartu mewah (4-5 bintang); kartu biasa memakai warna tunggal. */
const luxDefs = `<linearGradient id="lux4" x1="0" y1="0" x2="1" y2="1">${["#8b5cf6", "#d946ef", "#f2a900"].map((c, i, a) => `<stop offset="${i / (a.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient>
<linearGradient id="lux5" x1="0" y1="0" x2="1" y2="1">${["#ff6fa5", "#f2a900", "#4ade80", "#38bdf8", "#8b5cf6"].map((c, i, a) => `<stop offset="${i / (a.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient>`;
const edge = (st, n) => (st.lux ? `url(#lux${n})` : st.c);
/** Hasil merge: ID berakhiran B<bintang> dengan angka sama dengan bintang kartu. */
const mergeStar = (id, star) => { const m = /B(\d)$/i.exec(String(id || "")); return m && Number(m[1]) === Number(star) ? Number(m[1]) : 0; };
const stars = (cx, y, n, r, gap, fill = "#ffc830", stroke = "#b07d00") =>
  Array.from({ length: n }, (_, i) => `<path d="${starPath(cx + (i - (n - 1) / 2) * gap, y, r)}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/>`).join("");
const bgDefs = `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d6ecff"/><stop offset="0.55" stop-color="#f1f9ff"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
<pattern id="stripe" width="38" height="38" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="14" height="38" fill="#9fd0ff" fill-opacity="0.22"/></pattern>`;
const halo = (cx, cy, r, c = SKY) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-opacity="0.35" stroke-width="10"/><circle cx="${cx}" cy="${cy}" r="${r - 26}" fill="none" stroke="${c}" stroke-opacity="0.22" stroke-width="3" stroke-dasharray="4 14"/><circle cx="${cx}" cy="${cy}" r="${r + 22}" fill="none" stroke="${c}" stroke-opacity="0.18" stroke-width="2"/>`;

async function renderPull(card, { balance, cost, owner, mode, qty, locked, maxScale } = {}) {
  const show = mode === "show" || mode === "merge";
  const W = 800, H = 1440;
  const st = sOf(card.star);
  const n = Math.min(MAXS, Number(card.star) || 1);
  const lvl = mergeStar(card.id, card.star);
  const uri = await loadArt(card, maxScale && maxScale < 2 ? 1000 : 1400);
  const ax = 56, ay = 140, aw = 688, ah = 900;
  const nameSize = card.name.length > 22 ? 44 : card.name.length > 14 ? 54 : 66;
  const who = `${show ? "Dimiliki oleh" : "Didapatkan oleh"} ${clip(owner || "User", 340, 18, 0.6)}`;
  const cell = (x, w, ic, label, value, col) =>
    `${icon(ic, x + w / 2 - 12, 1172, 24, col, { sw: 2 })}${T(x + w / 2, 1226, value, { size: String(value).length > 9 ? 22 : 28, weight: 700, anchor: "middle", fill: NAVY })}${T(x + w / 2, 1252, label, { size: 12, font: FONTS.code, anchor: "middle", fill: INK2, ls: 2 })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${bgDefs}${luxDefs}
    <linearGradient id="artbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${st.d}"/><stop offset="1" stop-color="#f6fbff"/></linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${NAVY}"/><stop offset="1" stop-color="#244a85"/></linearGradient>
    <clipPath id="art"><rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="34"/></clipPath>
    <clipPath id="card"><rect width="${W}" height="${H}" rx="40"/></clipPath>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="url(#sky)"/><rect width="${W}" height="${H}" fill="url(#stripe)"/>
    ${halo(W / 2, 520, 430)}
    ${icon("sparkle", 56, 56, 34, SKY, { sw: 2.2 })}
    ${T(104, 82, mode === "merge" ? "MERGE COMPLETE" : show ? "STUDENT FILE" : "RECRUITMENT RESULT", { size: 30, weight: 700, fill: NAVY, ls: 3 })}
    ${T(104, 110, "SCHALE / SUPANIGA MX", { size: 13, font: FONTS.code, fill: INK2, ls: 3 })}
    <rect x="${W - 56 - (34 + n * 34)}" y="54" width="${34 + n * 34}" height="56" rx="28" fill="#fff" stroke="${st.c}" stroke-width="3"/>
    ${stars(W - 56 - (34 + n * 34) / 2, 82, n, 12, 32)}
    <rect x="${ax + 10}" y="${ay + 14}" width="${aw}" height="${ah}" rx="34" fill="${NAVY}" fill-opacity="0.12"/>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="34" fill="url(#artbg)"/>
    <g clip-path="url(#art)">
      <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" fill="url(#stripe)"/>
      ${halo(W / 2, ay + 400, 300, st.c)}${st.lux ? halo(W / 2, ay + 400, 360, n === 5 ? "#f2a900" : "#d946ef") : ""}
      ${uri ? `<image href="${uri}" x="${ax}" y="${ay}" width="${aw}" height="${ah}" preserveAspectRatio="xMidYMax meet"/>` : icon("user", W / 2 - 90, ay + 330, 180, st.c, { sw: 1, opacity: 0.45 })}
    </g>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="34" fill="none" stroke="${edge(st, n)}" stroke-width="${st.lux ? 10 : 6}"/>
    ${st.lux ? `<rect x="${ax + 14}" y="${ay + 14}" width="${aw - 28}" height="${ah - 28}" rx="24" fill="none" stroke="#fff" stroke-opacity="0.75" stroke-width="2.5"/>` : ""}
    ${lvl ? `<rect x="${ax + aw - 176}" y="${ay + 26}" width="150" height="44" rx="22" fill="${NAVY}" fill-opacity="0.92" stroke="#ffc830" stroke-width="2.5"/>${T(ax + aw - 101, ay + 56, `MERGE B${lvl}`, { size: 20, weight: 700, font: FONTS.code, anchor: "middle", fill: "#ffc830", ls: 1.5 })}` : ""}
    <path d="M0 ${ay + ah + 20}H${W - 130}L${W - 70} ${ay + ah + 84}H0Z" fill="url(#bar)"/>
    <rect x="0" y="${ay + ah + 20}" width="14" height="64" fill="${edge(st, n)}"/>
    ${T(50, ay + ah + 68, clip(card.name, 600, nameSize * 0.8, 0.56), { size: nameSize * 0.8, weight: 700, fill: "#fff" })}
    <path d="M${W - 120} ${ay + ah + 20}H${W}V${ay + ah + 84}H${W - 150}Z" fill="${st.c}" fill-opacity="0.9"/>
    ${T(W - 62, ay + ah + 60, st.label, { size: 16, weight: 700, font: FONTS.code, anchor: "middle", fill: "#fff", ls: 1 })}
    <rect x="56" y="1150" width="${W - 112}" height="118" rx="26" fill="#fff" stroke="#bcdcff" stroke-width="2"/>
    ${cell(56, 229, "id", "STUDENT ID", String(card.id), SKY)}
    ${cell(285, 230, "coin", "SELL VALUE", money(card.price), "#f2a900")}
    ${cell(515, 229, "layers", "TYPE", String(card.type || "-").toUpperCase(), "#8a6bff")}
    <path d="M285 1172V1250M515 1172V1250" stroke="#bcdcff"/>
    ${icon("user", 60, 1286, 24, NAVY, { sw: 2 })}${T(96, 1306, who, { size: 18, weight: 600, fill: NAVY })}
    ${card.rarity != null ? T(W - 56, 1306, `DROP ${card.rarity}%`, { size: 16, font: FONTS.code, anchor: "end", fill: SKY, ls: 1 }) : ""}
    ${show
      ? `${icon("lock", 60, 1336, 22, locked ? "#f2a900" : INK2, { sw: 2 })}${T(92, 1354, `Jumlah x${qty || 1} / ${locked ? "Terkunci" : "Tidak terkunci"}`, { size: 16, font: FONTS.code, fill: INK2 })}`
      : `${icon("bolt", 60, 1336, 22, SKY, { sw: 2 })}${T(92, 1354, `Biaya ${money(cost ?? 0)}`, { size: 16, font: FONTS.code, fill: INK2 })}`}
    <rect x="0" y="${H - 70}" width="${W}" height="70" fill="url(#bar)"/>
    ${T(W / 2, H - 28, "SUPANIGA MX / BLUE ARCHIVE", { size: 14, font: FONTS.code, anchor: "middle", fill: "#bcdcff", ls: 4 })}
  </g>
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="38" fill="none" stroke="${SKY}" stroke-width="5"/>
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
    const n = Math.min(MAXS, Number(c.star) || 1), artH = 206, lvl = mergeStar(c.id, c.star);
    return `<rect x="${x + 4}" y="${y + 8}" width="${TW}" height="${TH}" rx="22" fill="${NAVY}" fill-opacity="0.12"/>
    <clipPath id="c${i}"><rect x="${x}" y="${y}" width="${TW}" height="${TH}" rx="22"/></clipPath>
    <g clip-path="url(#c${i})">
      <rect x="${x}" y="${y}" width="${TW}" height="${TH}" fill="#fff"/>
      <rect x="${x}" y="${y}" width="${TW}" height="${artH}" fill="${st.d}"/>
      <rect x="${x}" y="${y}" width="${TW}" height="${artH}" fill="url(#stripe)"/>
      ${uris[i] ? `<image href="${uris[i]}" x="${x + 6}" y="${y + 6}" width="${TW - 12}" height="${artH - 8}" preserveAspectRatio="xMidYMax meet"/>` : icon("user", x + TW / 2 - 28, y + 70, 56, st.c, { sw: 1.3, opacity: 0.5 })}
      <rect x="${x}" y="${y + artH}" width="${TW}" height="6" fill="${edge(st, n)}"/>
      <rect x="${x + 8}" y="${y + 8}" width="${12 + n * 22}" height="28" rx="14" fill="#fff" fill-opacity="0.92"/>
      ${stars(x + 8 + (12 + n * 22) / 2, y + 22, n, 8, 21)}
      ${T(x + 12, y + artH + 34, clip(c.name, TW - 24, 18, 0.58), { size: 18, weight: 700, fill: NAVY })}
      ${T(x + 12, y + artH + 54, `ID ${c.id} / ${money(c.price)}`, { size: 12, font: FONTS.code, fill: INK2 })}
    </g>
    <rect x="${x}" y="${y}" width="${TW}" height="${TH}" rx="22" fill="none" stroke="${edge(st, n)}" stroke-width="${st.lux ? 5 : 3}"/>
    ${st.lux ? `<rect x="${x + 6}" y="${y + 6}" width="${TW - 12}" height="${TH - 12}" rx="17" fill="none" stroke="#fff" stroke-opacity="0.8" stroke-width="1.5"/>` : ""}
    ${lvl ? `<rect x="${x + 10}" y="${y + artH - 34}" width="66" height="24" rx="12" fill="${NAVY}" fill-opacity="0.92" stroke="#ffc830" stroke-width="1.5"/>${T(x + 43, y + artH - 17, `B${lvl}`, { size: 13, weight: 700, font: FONTS.code, anchor: "middle", fill: "#ffc830" })}` : ""}
    ${showQty && c.qty > 1 ? `<rect x="${x + TW - 58}" y="${y + 8}" width="50" height="28" rx="14" fill="${NAVY}"/>${T(x + TW - 33, y + 28, `x${c.qty}`, { size: 14, weight: 700, font: FONTS.code, anchor: "middle", fill: "#fff" })}` : ""}
    ${c.locked ? `<circle cx="${x + TW - 22}" cy="${y + artH - 22}" r="16" fill="${NAVY}"/>${icon("lock", x + TW - 30, y + artH - 30, 16, "#ffc830", { sw: 2.2 })}` : ""}`;
  }).join("");
  const empty = cards.length ? "" : `${icon("user", W / 2 - 40, 190, 80, SKY, { sw: 1.2, opacity: 0.6 })}${T(W / 2, 330, "Inventory masih kosong", { size: 24, weight: 700, anchor: "middle", fill: NAVY })}${T(W / 2, 362, "Gunakan .ba pull atau .ba bulk untuk memulai.", { size: 16, anchor: "middle", fill: INK2 })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${bgDefs}${luxDefs}<linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${NAVY}"/><stop offset="1" stop-color="#244a85"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/><rect width="${W}" height="${H}" fill="url(#stripe)"/>
  <rect x="0" y="34" width="${W - 90}" height="86" fill="url(#bar)"/><path d="M${W - 90} 34L${W - 30} 120H${W - 90}Z" fill="url(#bar)"/>
  <rect x="0" y="34" width="14" height="86" fill="${SKY}"/>
  ${icon("sparkle", MX, 58, 34, "#7cc4ff", { sw: 2.2 })}
  ${T(MX + 48, 82, title, { size: 28, weight: 700, ls: 3, fill: "#fff" })}
  ${T(MX + 48, 106, sub, { size: 12, font: FONTS.code, fill: "#9fcdfa", ls: 2 })}
  ${chip ? `<rect x="${W - MX - chip.w}" y="52" width="${chip.w}" height="38" rx="19" fill="#fff" stroke="${SKY}" stroke-width="2"/>${T(W - MX - chip.w / 2, 77, chip.text, { size: 13, font: FONTS.code, weight: 700, anchor: "middle", fill: NAVY, ls: 1.5 })}` : ""}
  ${tiles}${empty}
  <rect x="0" y="${H - 62}" width="${W}" height="62" fill="url(#bar)"/>
  ${T(MX, H - 24, footLeft || "", { size: 14, font: FONTS.code, fill: "#fff" })}
  ${T(W - MX, H - 24, footRight || "SUPANIGA MX / BLUE ARCHIVE", { size: 12, font: FONTS.code, anchor: "end", fill: "#9fcdfa", ls: 2 })}
  </svg>`;
  return toImage(svg, maxScale);
}

module.exports = { renderPull, renderGrid, money };
