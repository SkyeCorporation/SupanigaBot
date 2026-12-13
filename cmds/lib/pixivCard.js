/**
 * Kartu hasil pencarian Pixiv (dipakai .pixiv).
 * Lembar 1200px: header bermerek Pixiv dengan chip filter, grid kartu 4 kolom
 * (thumbnail + nomor + judul + kreator + jumlah halaman + ID), dan footer petunjuk.
 * Semua ikon SVG, font Chakra Petch / IBM Plex Mono bawaan (assets/fonts).
 */
const { svgToPng, esc, fontSafe, FONTS } = require("./render");
const { icon } = require("./icons");

const W = 1200;
const MX = 60;
const COLS = 4;
const GAP = 24;
const TILE = (W - MX * 2 - GAP * (COLS - 1)) / COLS; // 252
const INFO_H = 96;
const HEADER_H = 214;
const FOOT_H = 132;

const PX = { blue: "#0096fa", cyan: "#22d3ee", violet: "#a78bfa", pink: "#f472b6", amber: "#fbbf24", red: "#fb7185", green: "#34d399", text: "#f1f5f9", soft: "#cbd5e1", dim: "#8ea0b8", line: "#22324f" };

const T = (x, y, text, o = {}) => {
  const { size = 16, weight = 500, fill = PX.text, font = FONTS.ui, anchor, ls, opacity } = o;
  return `<text x="${x}" y="${y}" font-family="${font}" font-weight="${weight}" font-size="${size}" fill="${fill}"${anchor ? ` text-anchor="${anchor}"` : ""}${ls ? ` letter-spacing="${ls}"` : ""}${opacity != null ? ` fill-opacity="${opacity}"` : ""}>${esc(text)}</text>`;
};

function clip(text, maxW, size, em = 0.56) {
  const chars = Math.max(4, Math.floor(maxW / (size * em)));
  const s = String(text);
  return s.length > chars ? `${s.slice(0, chars - 1).trimEnd()}…` : s;
}

function chip(x, y, label, color, iconName) {
  const text = String(label).toUpperCase();
  const w = Math.round(30 + (iconName ? 24 : 0) + text.length * 10.2);
  let s = `<rect x="${x}" y="${y}" width="${w}" height="34" rx="17" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.6"/>`;
  if (iconName) s += icon(iconName, x + 12, y + 8, 18, color, { sw: 2.2 });
  s += T(x + (iconName ? 38 : 16), y + 22.5, text, { size: 13.5, weight: 700, fill: color, ls: 1.2 });
  return { svg: s, w };
}

function defs() {
  return `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050a18"/><stop offset="0.55" stop-color="#091227"/><stop offset="1" stop-color="#0b0f26"/></linearGradient>
  <linearGradient id="brand" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${PX.blue}"/><stop offset="1" stop-color="${PX.violet}"/></linearGradient>
  <linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#141f3a"/><stop offset="1" stop-color="#0c1428"/></linearGradient>
  <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.65"/></linearGradient>
  <radialGradient id="glowA" cx="0.15" cy="0" r="0.8"><stop offset="0" stop-color="${PX.blue}" stop-opacity="0.38"/><stop offset="1" stop-color="${PX.blue}" stop-opacity="0"/></radialGradient>
  <radialGradient id="glowB" cx="0.95" cy="1" r="0.7"><stop offset="0" stop-color="${PX.violet}" stop-opacity="0.3"/><stop offset="1" stop-color="${PX.violet}" stop-opacity="0"/></radialGradient>
  <pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#7dd3fc" fill-opacity="0.12"/></pattern>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
</defs>`;
}

/**
 * @param {{ items: Array, thumbs: Buffer[], query: string, page?: number, total?: number, popular?: boolean, adult?: boolean, noAi?: boolean, ttl?: number }} d
 *   thumbs: JPEG persegi yang sudah dipotong (sejajar dengan items).
 */
function buildPixivSvg(d) {
  const items = d.items || [];
  const thumbs = d.thumbs || [];
  const rows = Math.max(1, Math.ceil(items.length / COLS));
  const gridH = rows * (TILE + INFO_H) + (rows - 1) * GAP;
  const H = HEADER_H + gridH + FOOT_H;
  const accent = d.adult ? PX.red : PX.blue;
  let b = "";

  // header
  b += icon("search", MX, 52, 34, PX.cyan, { sw: 2 });
  b += T(MX + 50, 78, "PIXIV // VISUAL SEARCH", { size: 17, weight: 600, fill: PX.cyan, ls: 4, font: FONTS.ui });
  const q = fontSafe(d.query || "", 64, "Hasil pencarian");
  const qSize = Math.min(54, Math.max(26, Math.floor((W - MX * 2 - 280) / (Math.max(q.length, 1) * 0.58))));
  b += T(MX, 138, q, { size: qSize, weight: 700, fill: "#fff" });
  b += `<rect x="${MX}" y="152" width="170" height="4" rx="2" fill="url(#brand)"/>`;
  let cx = MX;
  const chips = [[`Halaman ${Number(d.page) || 1}`, PX.violet, "layers"], [`${Number(d.total || items.length).toLocaleString("id-ID")} karya`, PX.cyan, "grid"]];
  if (d.popular) chips.push(["Populer", PX.amber, "sparkle"]);
  if (d.adult) chips.push(["R-18", PX.red, "lock"]);
  if (d.noAi) chips.push(["Tanpa AI", PX.green, "shield"]);
  for (const [label, color, ic] of chips) { const c = chip(cx, 168, label, color, ic); b += c.svg; cx += c.w + 12; }
  // lencana jumlah di kanan
  b += `<rect x="${W - MX - 150}" y="44" width="150" height="86" rx="20" fill="#0d1730" stroke="${PX.line}"/>`;
  b += T(W - MX - 75, 96, String(items.length).padStart(2, "0"), { size: 46, weight: 700, fill: "#fff", anchor: "middle", font: FONTS.code });
  b += T(W - MX - 75, 120, "KARYA TAMPIL", { size: 12, weight: 600, fill: PX.dim, anchor: "middle", ls: 2.2 });

  // grid
  items.forEach((it, i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    const inRow = Math.min(COLS, items.length - row * COLS);
    const x = MX + col * (TILE + GAP) + ((COLS - inRow) * (TILE + GAP)) / 2;
    const y = HEADER_H + row * (TILE + INFO_H + GAP);
    b += `<rect x="${x}" y="${y + 8}" width="${TILE}" height="${TILE + INFO_H}" rx="20" fill="#000" fill-opacity="0.5" filter="url(#soft)"/>`;
    b += `<rect x="${x}" y="${y}" width="${TILE}" height="${TILE + INFO_H}" rx="20" fill="url(#card)" stroke="${PX.line}" stroke-width="1.3"/>`;
    const clipId = `c${i}`;
    b += `<clipPath id="${clipId}"><path d="M${x + 20} ${y} H${x + TILE - 20} Q${x + TILE} ${y} ${x + TILE} ${y + 20} V${y + TILE} H${x} V${y + 20} Q${x} ${y} ${x + 20} ${y} Z"/></clipPath>`;
    if (thumbs[i]) {
      b += `<image x="${x}" y="${y}" width="${TILE}" height="${TILE}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})" href="data:image/jpeg;base64,${thumbs[i].toString("base64")}"/>`;
    } else {
      b += `<rect x="${x}" y="${y}" width="${TILE}" height="${TILE}" clip-path="url(#${clipId})" fill="#101a33"/>` + icon("photo", x + TILE / 2 - 24, y + TILE / 2 - 24, 48, PX.dim, { sw: 1.6 });
    }
    b += `<rect x="${x}" y="${y + TILE - 90}" width="${TILE}" height="90" clip-path="url(#${clipId})" fill="url(#shade)"/>`;
    // nomor
    b += `<circle cx="${x + 34}" cy="${y + 34}" r="22" fill="#050a18" fill-opacity="0.78" stroke="${accent}" stroke-width="2"/>`;
    b += T(x + 34, y + 42, String(i + 1), { size: 22, weight: 700, fill: "#fff", anchor: "middle", font: FONTS.code });
    // lencana halaman / AI
    let bx = x + TILE - 12;
    const badge = (label, color, ic) => {
      const w = 26 + (ic ? 22 : 0) + label.length * 9.2;
      bx -= w;
      b += `<rect x="${bx}" y="${y + TILE - 40}" width="${w}" height="28" rx="14" fill="#050a18" fill-opacity="0.8" stroke="${color}" stroke-opacity="0.8"/>`;
      if (ic) b += icon(ic, bx + 8, y + TILE - 34, 16, color, { sw: 2.2 });
      b += T(bx + (ic ? 28 : 13), y + TILE - 21, label, { size: 13, weight: 700, fill: color, ls: 0.6 });
      bx -= 6;
    };
    if (it.ai) badge("AI", PX.amber, null);
    if (it.pages > 1) badge(`${it.pages}`, PX.cyan, "layers");
    // info
    const title = fontSafe(it.title, 60, "Karya Pixiv");
    b += T(x + 16, y + TILE + 28, clip(title, TILE - 32, 17, 0.5), { size: 17, weight: 700, fill: "#fff" });
    b += icon("user", x + 15, y + TILE + 40, 15, PX.dim, { sw: 2 });
    b += T(x + 36, y + TILE + 53, clip(fontSafe(it.user, 40, "Kreator"), TILE - 60, 14, 0.5), { size: 14, weight: 500, fill: PX.soft });
    b += `<rect x="${x + 16}" y="${y + TILE + 64}" width="${TILE - 32}" height="1" fill="${PX.line}"/>`;
    b += icon("hash", x + 15, y + TILE + 71, 14, accent, { sw: 2.2 });
    b += T(x + 34, y + TILE + 83, String(it.id), { size: 13.5, weight: 500, fill: PX.dim, font: FONTS.code });
  });

  // footer
  const fy = HEADER_H + gridH + 36;
  b += `<rect x="${MX}" y="${fy - 12}" width="${W - MX * 2}" height="1" fill="${PX.line}"/>`;
  const legend = [["hash", "Ketik nomor untuk gambar asli"], ["layers", "Pisahkan koma: 1, 2, 3"], ["clock", `Berlaku ${Number(d.ttl) || 15} menit`]];
  let lx = MX;
  for (const [ic, label] of legend) {
    b += icon(ic, lx, fy + 8, 20, accent, { sw: 2.1 });
    b += T(lx + 30, fy + 24, label, { size: 15, weight: 500, fill: PX.soft });
    lx += 30 + label.length * 8.8 + 34;
  }
  b += T(W - MX, fy + 56, "SUPANIGAMX · PIXIV", { size: 12.5, weight: 600, fill: PX.dim, anchor: "end", ls: 3 });

  const frame = `<rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="30" fill="none" stroke="url(#brand)" stroke-width="2" stroke-opacity="0.7"/>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs()}
<rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#dots)"/><rect width="${W}" height="${H}" fill="url(#glowA)"/><rect width="${W}" height="${H}" fill="url(#glowB)"/>
${frame}${b}</svg>`;
}

/** Potong tiap buffer menjadi thumbnail persegi (butuh sharp), lalu render ke JPEG. */
async function renderPixivSheet(data) {
  const sharp = require("sharp");
  const size = Math.round(TILE * 2);
  const thumbs = await Promise.all((data.buffers || []).map((buf) =>
    sharp(buf).rotate().resize(size, size, { fit: "cover", position: "attention" }).jpeg({ quality: 82 }).toBuffer().catch(() => null)));
  const svg = buildPixivSvg({ ...data, thumbs });
  const png = svgToPng(svg);
  return sharp(png).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

module.exports = { buildPixivSvg, renderPixivSheet };
