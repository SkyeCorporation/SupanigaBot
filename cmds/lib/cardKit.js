/** Helper kecil bersama untuk kartu gacha baru (BA, GFL). */
const { svgToPng, esc, fontSafe, FONTS } = require("./render");

const money = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
const T = (x, y, text, o = {}) => {
  const { size = 16, weight = 500, fill = "#fff", font = FONTS.ui, anchor, ls, op } = o;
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
const artLoader = (getImage, tag) => async (card, maxSide = 0) => {
  if (!card?.image) return null;
  try {
    const buf = await getImage(card.image, { maxSide });
    return `data:image/${buf[0] === 0xff ? "jpeg" : "png"};base64,${buf.toString("base64")}`;
  } catch (e) {
    console.warn(`[${tag}] gambar gagal untuk ${card.id} (${card.image}): ${e.message}`);
    return null;
  }
};
const MAX_BYTES = 3.5 * 1024 * 1024;
async function toImage(svg, maxScale = 2) {
  let out = null;
  for (const sc of [2, 1.5, 1].filter((x) => x <= maxScale)) {
    out = svgToPng(svg, { scale: sc });
    if (out.length <= MAX_BYTES) return out;
  }
  return out;
}
/** Bintang 5 sudut (path), pusat (cx,cy), jari-jari r. */
const starPath = (cx, cy, r) => {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
};
module.exports = { T, clip, money, pool, artLoader, toImage, starPath, esc, FONTS };
