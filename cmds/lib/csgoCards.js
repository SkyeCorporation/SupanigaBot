/**
 * Kartu CS:GO (LANDSCAPE): tema "case unlock" - baja gelap, potongan sudut (chamfer), garis diagonal,
 * sorotan warna rarity di belakang skin, aksen oranye. Tanpa clip-path (resvg memotong grup clip).
 * Warna tier mengikuti rarity CS: Consumer, Industrial, Mil-Spec, Restricted, Classified, Covert, Extraordinary, Contraband.
 */
const { icon } = require("./icons");
const { getImage } = require("./csgoStore");
const { T, clip, money, pool, artLoader, toImage, FONTS, starPath } = require("./cardKit");
const loadArt = artLoader(getImage, "csgo");

const ORANGE = "#f5a524", INK = "#e8edf4", MUTE = "#8b97a8", PANEL = "#121821", EDGE = "#2a3442";
const TIERS = {
  1: { n: "Consumer Grade", c: "#b0c3d9" }, 2: { n: "Industrial Grade", c: "#5e98d9" }, 3: { n: "Mil-Spec", c: "#4b69ff" },
  4: { n: "Restricted", c: "#8847ff" }, 5: { n: "Classified", c: "#d32ce6" }, 6: { n: "Covert", c: "#eb4b4b" },
  7: { n: "Extraordinary", c: "#e4ae39" }, 8: { n: "Contraband", c: "#ff8a1c" },
};
const tier = (star) => TIERS[Math.min(8, Math.max(1, Number(star) || 1))];
const parse = (card) => {
  const [t, cls] = String(card.type || "").split("|");
  const parts = String(card.name || "").split(" | ");
  const tr = tier(card.star);
  return { tierName: t || tr.n, cls: cls || "", weapon: parts.length > 1 ? parts[0] : (card.weapon || ""), skin: parts.length > 1 ? parts.slice(1).join(" | ") : card.name, c: tr.c };
};

/** Deretan bintang polos (jumlah = star, maks 8), warna netral agar tidak mencolok. */
const STAR_FILL = "#b4bfcd";
const starRow = (x, cy, n, r, gap, anchor = "start") => {
  const k = Math.min(8, Math.max(1, Number(n) || 1)), total = (k - 1) * gap + r * 2;
  const x0 = (anchor === "end" ? x - total : x) + r;
  return Array.from({ length: k }, (_, i) => `<path d="${starPath(x0 + i * gap, cy, r)}" fill="${STAR_FILL}" fill-opacity="0.85"/>`).join("");
};
const dimsOf = (uri) => {
  try {
    const b = Buffer.from(String(uri).split(",")[1], "base64");
    if (b[0] === 0x89) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b[0] === 0xff) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1], len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
        i += 2 + len;
      }
    }
  } catch {}
  return null;
};
/** Gambar utuh, rata tengah, ukuran eksplisit (tidak bergantung pada preserveAspectRatio/clip). */
const place = (uri, x, y, w, h, zoom = 1) => {
  const d = dimsOf(uri);
  if (!d || !d.w || !d.h) return `<image href="${uri}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
  const k = Math.min(w / d.w, h / d.h) * zoom, iw = d.w * k, ih = d.h * k;
  return `<image href="${uri}" x="${(x + (w - iw) / 2).toFixed(2)}" y="${(y + (h - ih) / 2).toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" preserveAspectRatio="none"/>`;
};
/** Persegi panjang dengan sudut kiri-atas dan kanan-bawah dipotong (chamfer). */
const chamfer = (x, y, w, h, c) => `M${x + c} ${y}H${x + w}V${y + h - c}L${x + w - c} ${y + h}H${x}V${y + c}Z`;
const defs = (c) => `
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b0f15"/><stop offset="0.6" stop-color="#121a24"/><stop offset="1" stop-color="#0a0d12"/></linearGradient>
  <radialGradient id="spot" cx="0.5" cy="0.55" r="0.55"><stop offset="0" stop-color="${c}" stop-opacity="0.55"/><stop offset="0.5" stop-color="${c}" stop-opacity="0.16"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
  <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0.15"/></linearGradient>
  <linearGradient id="orange" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffcf6b"/><stop offset="1" stop-color="${ORANGE}"/></linearGradient>
  <pattern id="stripes" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="28" height="28" fill="none"/><rect width="2" height="28" fill="#ffffff" fill-opacity="0.035"/></pattern>
  <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.1" fill="#9db2cc" fill-opacity="0.12"/></pattern>`;
const crosshair = (cx, cy, r, c, op) => `<g stroke="${c}" stroke-opacity="${op}" stroke-width="2" fill="none"><circle cx="${cx}" cy="${cy}" r="${r}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.62}" stroke-opacity="${op * 0.6}"/><path d="M${cx - r - 26} ${cy}H${cx - r * 0.35}M${cx + r * 0.35} ${cy}H${cx + r + 26}M${cx} ${cy - r - 26}V${cy - r * 0.35}M${cx} ${cy + r * 0.35}V${cy + r + 26}"/></g>`;
const brackets = (x, y, w, h, c, l = 26) => `<path d="M${x} ${y + l}V${y}H${x + l}M${x + w - l} ${y}H${x + w}V${y + l}M${x + w} ${y + h - l}V${y + h}H${x + w - l}M${x + l} ${y + h}H${x}V${y + h - l}" fill="none" stroke="${c}" stroke-width="3"/>`;

async function renderPull(card, { cost, owner, mode, qty, locked, maxScale } = {}) {
  const show = mode === "show";
  const W = 1200, H = 675;
  const { tierName, cls, weapon, skin, c } = parse(card);
  const uri = await loadArt(card, maxScale && maxScale < 2 ? 900 : 1100);
  const ax = 40, ay = 112, aw = 700, ah = 470;
  const rx = 774, rw = 386;
  const who = `${show ? "Dimiliki oleh" : "Didapatkan oleh"} ${clip(owner || "User", 250, 17, 0.6)}`;
  const skinSize = skin.length > 22 ? 36 : skin.length > 14 ? 46 : 58;
  const row = (y, ic, label, value, col) =>
    `${icon(ic, rx + 18, y - 18, 22, col, { sw: 2 })}${T(rx + 52, y - 2, label, { size: 12, font: FONTS.code, fill: MUTE, ls: 2 })}${T(rx + rw - 18, y + 1, value, { size: 22, weight: 700, anchor: "end", fill: INK })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${defs(c)}</defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#stripes)"/>
  <rect width="${W}" height="${H}" fill="url(#dots)"/>
  <!-- header -->
  <path d="M0 0H${W}V86H0Z" fill="#0a0e14"/><rect y="86" width="${W}" height="3" fill="url(#orange)"/>
  <path d="M40 30L58 44L40 58L48 44Z" fill="${ORANGE}"/><path d="M58 30L76 44L58 58L66 44Z" fill="${ORANGE}" fill-opacity="0.55"/>
  ${T(96, 53, show ? "SKIN LOCKER" : "CASE UNLOCKED", { size: 30, weight: 700, fill: INK, ls: 5 })}
  ${T(W - 40, 40, "COUNTER-STRIKE", { size: 15, font: FONTS.code, anchor: "end", fill: ORANGE, ls: 5 })}
  ${T(W - 40, 64, "GLOBAL OFFENSIVE / SUPANIGA MX", { size: 12, font: FONTS.code, anchor: "end", fill: MUTE, ls: 3 })}
  <!-- art -->
  <path d="${chamfer(ax, ay, aw, ah, 36)}" fill="#0b1118" stroke="${EDGE}" stroke-width="2"/>
  <path d="${chamfer(ax, ay, aw, ah, 36)}" fill="url(#spot)"/>
  ${crosshair(ax + aw / 2, ay + ah / 2 - 6, 150, c, 0.28)}
  <ellipse cx="${ax + aw / 2}" cy="${ay + ah - 58}" rx="270" ry="26" fill="${c}" fill-opacity="0.18"/>
  ${uri ? place(uri, ax + 30, ay + 20, aw - 60, ah - 60, 1.12) : icon("layers", ax + aw / 2 - 70, ay + ah / 2 - 70, 140, c, { sw: 1.2, opacity: 0.5 })}
  ${brackets(ax + 12, ay + 12, aw - 24, ah - 24, c)}
  <rect x="${ax}" y="${ay + ah - 6}" width="${aw}" height="6" fill="url(#bar)"/>
  <path d="M${ax + 24} ${ay + 24}h${34 + tierName.length * 11.5}v38h-${34 + tierName.length * 11.5}Z" fill="#05080c" fill-opacity="0.85" stroke="${c}" stroke-width="2"/>
  <rect x="${ax + 24}" y="${ay + 24}" width="7" height="38" fill="${c}"/>
  ${T(ax + 44, ay + 49, tierName.toUpperCase(), { size: 18, weight: 700, font: FONTS.code, fill: c, ls: 2 })}
  <!-- info -->
  <path d="${chamfer(rx, ay, rw, ah, 36)}" fill="${PANEL}" stroke="${EDGE}" stroke-width="2"/>
  <rect x="${rx}" y="${ay + 36}" width="6" height="${ah - 72}" fill="${c}"/>
  ${T(rx + 30, ay + 70, (weapon || cls || "SKIN").toUpperCase(), { size: 22, weight: 700, font: FONTS.code, fill: c, ls: 3 })}
  ${T(rx + 30, ay + 70 + skinSize + 6, clip(skin, rw - 60, skinSize, 0.56), { size: skinSize, weight: 700, fill: INK })}
  ${cls ? `<rect x="${rx + 30}" y="${ay + 70 + skinSize + 26}" width="${cls.length * 11 + 28}" height="30" rx="4" fill="#1b2431" stroke="${EDGE}"/>${T(rx + 44, ay + 70 + skinSize + 47, cls.toUpperCase(), { size: 14, font: FONTS.code, fill: MUTE, ls: 2 })}` : ""}
  ${starRow(rx + 30, ay + 207, card.star, 9, 23)}${T(rx + rw - 22, ay + 213, `TIER ${card.star}/8`, { size: 12, font: FONTS.code, anchor: "end", fill: MUTE, ls: 2 })}
  <path d="M${rx + 18} ${ay + 232}H${rx + rw - 18}" stroke="${EDGE}" stroke-width="2"/>
  ${row(ay + 270, "id", "SKIN ID", String(card.id), "#6cc0ff")}
  ${row(ay + 316, "coin", "NILAI JUAL", money(card.price), ORANGE)}
  ${card.rarity != null && card.rarity !== "" ? row(ay + 362, "spark", "DROP RATE", `${card.rarity}%`, c) : row(ay + 362, "layers", "TIER", tierName, c)}
  ${show ? row(ay + 408, "lock", locked ? "TERKUNCI" : "JUMLAH", `x${qty || 1}`, locked ? ORANGE : MUTE) : row(ay + 408, "bolt", "BIAYA PULL", money(cost ?? 0), "#6cc0ff")}
  <path d="M${rx + 18} ${ay + 428}H${rx + rw - 18}" stroke="${EDGE}" stroke-width="2"/>
  ${icon("user", rx + 18, ay + 434, 20, ORANGE, { sw: 2 })}${T(rx + 48, ay + 452, who, { size: 17, weight: 600, fill: INK })}
  <!-- footer -->
  <rect y="${H - 62}" width="${W}" height="4" fill="url(#bar)"/>
  ${T(40, H - 24, show ? "Gunakan .csgo sell <ID> untuk menjual skin ini" : "Gunakan .csgo inv untuk melihat koleksi", { size: 14, font: FONTS.code, fill: MUTE, ls: 1 })}
  ${T(W - 40, H - 24, "SUPANIGA MX / CS:GO", { size: 13, font: FONTS.code, anchor: "end", fill: MUTE, ls: 4 })}
  <rect x="2" y="2" width="${W - 4}" height="${H - 4}" fill="none" stroke="${EDGE}" stroke-width="3"/>
  </svg>`;
  return toImage(svg, maxScale);
}

async function renderGrid(cards, { title, sub, chip, cols = 5, footLeft, footRight, showQty = false, maxScale }) {
  const TW = 250, TH = 196, GAP = 18, MX = 40;
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const W = MX * 2 + cols * TW + (cols - 1) * GAP;
  const top = 138;
  const H = cards.length ? top + rows * TH + (rows - 1) * GAP + 92 : 460;
  const uris = await pool(cards, 4, (c) => loadArt(c, 520));
  const tiles = cards.map((card, i) => {
    const x = MX + (i % cols) * (TW + GAP), y = top + Math.floor(i / cols) * (TH + GAP);
    const { tierName, weapon, skin, c } = parse(card);
    const artH = 128;
    return `<radialGradient id="s${i}" cx="0.5" cy="0.55" r="0.6"><stop offset="0" stop-color="${c}" stop-opacity="0.5"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
    <path d="${chamfer(x, y, TW, TH, 22)}" fill="${PANEL}" stroke="${EDGE}" stroke-width="2"/>
    <path d="${chamfer(x, y, TW, artH, 22)}" fill="#0b1118"/>
    <path d="${chamfer(x, y, TW, artH, 22)}" fill="url(#s${i})"/>
    ${uris[i] ? place(uris[i], x + 14, y + 8, TW - 28, artH - 14, 1.08) : icon("layers", x + TW / 2 - 28, y + 34, 56, c, { sw: 1.2, opacity: 0.5 })}
    <rect x="${x}" y="${y + artH}" width="${TW}" height="4" fill="url(#bar${i})"/>
    <linearGradient id="bar${i}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0.15"/></linearGradient>
    ${starRow(x + TW - 14, y + artH + 24, card.star, 5, 13, "end")}
    ${T(x + 14, y + artH + 28, clip(weapon || tierName, 110, 12, 0.62).toUpperCase(), { size: 12, weight: 700, font: FONTS.code, fill: c, ls: 2 })}
    ${T(x + 14, y + artH + 50, clip(skin, TW - 28, 18, 0.56), { size: 18, weight: 700, fill: INK })}
    ${T(x + 14, y + artH + 66, `ID ${card.id} / ${money(card.price)}`, { size: 11, font: FONTS.code, fill: MUTE })}
    <rect x="${x + 10}" y="${y + 10}" width="6" height="22" fill="${c}"/>
    <path d="M${x + 16} ${y + 10}h${tierName.length * 8.2 + 16}v22h-${tierName.length * 8.2 + 16}Z" fill="#05080c" fill-opacity="0.85"/>
    ${T(x + 24, y + 26, tierName.toUpperCase(), { size: 11, weight: 700, font: FONTS.code, fill: c, ls: 1 })}
    ${showQty && card.qty > 1 ? `<rect x="${x + TW - 58}" y="${y + artH - 32}" width="46" height="24" rx="4" fill="#05080c" fill-opacity="0.9" stroke="${ORANGE}"/>${T(x + TW - 35, y + artH - 15, `x${card.qty}`, { size: 14, weight: 700, font: FONTS.code, anchor: "middle", fill: ORANGE })}` : ""}
    ${card.locked ? `<rect x="${x + TW - 38}" y="${y + 10}" width="28" height="28" rx="4" fill="#05080c" fill-opacity="0.9" stroke="${ORANGE}"/>${icon("lock", x + TW - 33, y + 15, 18, ORANGE, { sw: 2.2 })}` : ""}`;
  }).join("");
  const empty = cards.length ? "" : `${icon("layers", W / 2 - 40, 190, 80, ORANGE, { sw: 1.2, opacity: 0.7 })}${T(W / 2, 320, "Locker masih kosong", { size: 24, weight: 700, anchor: "middle", fill: INK })}${T(W / 2, 352, "Gunakan .csgo pull atau .csgo bulk untuk memulai.", { size: 16, anchor: "middle", fill: MUTE })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${defs(ORANGE)}</defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#stripes)"/><rect width="${W}" height="${H}" fill="url(#dots)"/>
  <rect width="${W}" height="96" fill="#0a0e14"/><rect y="96" width="${W}" height="3" fill="url(#orange)"/>
  <path d="M${MX} 32L${MX + 18} 46L${MX} 60L${MX + 8} 46Z" fill="${ORANGE}"/><path d="M${MX + 18} 32L${MX + 36} 46L${MX + 18} 60L${MX + 26} 46Z" fill="${ORANGE}" fill-opacity="0.55"/>
  ${T(MX + 58, 54, title, { size: 30, weight: 700, fill: INK, ls: 5 })}
  ${T(MX + 58, 80, sub, { size: 13, font: FONTS.code, fill: MUTE, ls: 3 })}
  ${chip ? `<path d="${chamfer(W - MX - chip.w, 30, chip.w, 38, 12)}" fill="#05080c" stroke="${ORANGE}" stroke-width="2"/>${T(W - MX - chip.w / 2, 55, chip.text, { size: 13, font: FONTS.code, weight: 700, anchor: "middle", fill: ORANGE, ls: 1.5 })}` : ""}
  ${tiles}${empty}
  <rect y="${H - 62}" width="${W}" height="3" fill="url(#orange)"/>
  ${T(MX, H - 24, footLeft || "", { size: 14, font: FONTS.code, fill: INK })}
  ${T(W - MX, H - 24, footRight || "SUPANIGA MX / CS:GO", { size: 12, font: FONTS.code, anchor: "end", fill: MUTE, ls: 3 })}
  <rect x="2" y="2" width="${W - 4}" height="${H - 4}" fill="none" stroke="${EDGE}" stroke-width="3"/>
  </svg>`;
  return toImage(svg, maxScale);
}

module.exports = { renderPull, renderGrid, money };
