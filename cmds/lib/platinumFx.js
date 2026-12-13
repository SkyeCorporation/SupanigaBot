/**
 * Efek "Platinum Premium" untuk achievement bintang 5: gradien logam putih-biru-lavender-emas,
 * aura bercahaya, bingkai ganda, kilau diagonal (shimmer), dan percikan bintang.
 * Semua statis (SVG) namun dibuat terasa hidup lewat pita kilau dan sparkle di titik acak tetap.
 */
const { sparklePath } = require("./fantasyStar");

const PLAT = "#a5b4fc";

function platinumDefs() {
  return `
    <linearGradient id="platGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#22d3ee"/><stop offset="0.25" stop-color="#818cf8"/><stop offset="0.5" stop-color="#e879f9"/><stop offset="0.75" stop-color="#fbbf24"/><stop offset="1" stop-color="#34d399"/></linearGradient>
    <linearGradient id="platFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6366f1" stop-opacity="0.42"/><stop offset="0.5" stop-color="#c026d3" stop-opacity="0.26"/><stop offset="1" stop-color="#06b6d4" stop-opacity="0.38"/></linearGradient>
    <linearGradient id="platShine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.5" stop-color="#c7f9ff" stop-opacity="0.38"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
    <filter id="platGlow" x="-25%" y="-80%" width="150%" height="260%"><feGaussianBlur stdDeviation="14"/></filter>`;
}

/** Lapisan di BELAWAH konten: aura berwarna dan isi panel holografik. */
function platinumBack(x, y, w, h, r = 18) {
  return (
    `<rect x="${x - 8}" y="${y - 8}" width="${w + 16}" height="${h + 16}" rx="${r + 8}" fill="url(#platGrad)" fill-opacity="0.9" filter="url(#platGlow)"/>` +
    `<rect x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${h + 4}" rx="${r + 2}" fill="#22d3ee" fill-opacity="0.5" filter="url(#platGlow)"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#0a0f2a"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#platFill)"/>`
  );
}

/** Lapisan di ATAS konten: bingkai gradien, kilau diagonal, dan percikan bintang berwarna. */
function platinumFront(x, y, w, h, r = 18, uid = "p") {
  const clip = `platClip${uid}`;
  const shineX = x + w * 0.46;
  const colors = ["#67e8f9", "#f0abfc", "#fde047", "#a5b4fc", "#86efac", "#f9a8d4", "#67e8f9"];
  const sparks = h < 140
    ? [[0.035, 0.16, 5.5], [0.62, 0.14, 5], [0.58, 0.86, 4.5], [0.975, 0.84, 5], [0.8, 0.14, 4.5]]
    : [[0.07, 0.2, 7], [0.93, 0.78, 8], [0.52, 0.08, 5.5], [0.34, 0.9, 5.5], [0.88, 0.16, 6.5], [0.2, 0.62, 4.5], [0.7, 0.88, 5]];
  let out = `<clipPath id="${clip}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>`;
  out += `<g clip-path="url(#${clip})">` +
    `<g transform="skewX(-22)"><rect x="${shineX - 40 + y * 0.4}" y="${y - 10}" width="${Math.max(60, w * 0.12)}" height="${h + 20}" fill="url(#platShine)"/>` +
    `<rect x="${shineX + w * 0.2 + y * 0.4}" y="${y - 10}" width="${Math.max(16, w * 0.025)}" height="${h + 20}" fill="url(#platShine)" fill-opacity="0.7"/></g>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${Math.max(10, h * 0.16)}" fill="#a5f3fc" fill-opacity="0.09"/></g>`;
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="url(#platGrad)" stroke-width="3.2"/>`;
  out += `<rect x="${x + 5}" y="${y + 5}" width="${w - 10}" height="${h - 10}" rx="${Math.max(2, r - 4)}" fill="none" stroke="#a5f3fc" stroke-opacity="0.4" stroke-width="1"/>`;
  out += `<path d="M${x + r} ${y + 1.2}H${x + w - r}" stroke="url(#platGrad)" stroke-width="1.6"/>`;
  sparks.forEach(([fx, fy, sz], i) => {
    const cx = x + w * fx, cy = y + h * fy, c = colors[i % colors.length];
    out += `<path d="${sparklePath(cx, cy, sz * 2.3, 0.12)}" fill="${c}" fill-opacity="0.38"/><path d="${sparklePath(cx, cy, sz, 0.15)}" fill="#ffffff"/>`;
  });
  return out;
}

/** Efek bintang 1-4: satu warna saja (sesuai bintang), makin banyak bintang makin menyala. */
function tierBack(x, y, w, h, r, color, stars = 1) {
  const n = Math.min(4, Math.max(1, Number(stars) || 1));
  const aura = [0, 0.4, 0.55, 0.7, 0.85][n];
  const tint = [0, 0.14, 0.18, 0.22, 0.26][n];
  return (
    `<rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="${r + 6}" fill="${color}" fill-opacity="${aura}" filter="url(#platGlow)"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#0a111c"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}" fill-opacity="${tint}"/>`
  );
}

function tierFront(x, y, w, h, r, color, stars = 1, uid = "t") {
  const n = Math.min(4, Math.max(1, Number(stars) || 1));
  const clip = `tierClip${uid}`;
  const sw = [0, 2, 2.4, 2.8, 3.2][n];
  const spots = (h < 140 ? [[0.6, 0.14, 5], [0.04, 0.16, 5], [0.58, 0.86, 4.5], [0.8, 0.14, 4.5]] : [[0.93, 0.2, 6], [0.08, 0.82, 5.5], [0.52, 0.1, 5], [0.72, 0.9, 5]]).slice(0, n);
  let out = `<clipPath id="${clip}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>`;
  out += `<g clip-path="url(#${clip})"><g transform="skewX(-22)"><rect x="${x + w * 0.5 + y * 0.4}" y="${y - 10}" width="${Math.max(40, w * 0.08)}" height="${h + 20}" fill="${color}" fill-opacity="${0.1 + n * 0.03}"/></g>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${Math.max(8, h * 0.14)}" fill="${color}" fill-opacity="0.1"/></g>`;
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="${color}" stroke-width="${sw}"/>`;
  out += `<rect x="${x + 4}" y="${y + 4}" width="${w - 8}" height="${h - 8}" rx="${Math.max(2, r - 3)}" fill="none" stroke="${color}" stroke-opacity="0.35" stroke-width="1"/>`;
  spots.forEach(([fx, fy, sz]) => {
    const cx = x + w * fx, cy = y + h * fy;
    out += `<path d="${sparklePath(cx, cy, sz * 2.2, 0.12)}" fill="${color}" fill-opacity="0.35"/><path d="${sparklePath(cx, cy, sz, 0.15)}" fill="#ffffff"/>`;
  });
  return out;
}

module.exports = { platinumDefs, platinumBack, platinumFront, tierBack, tierFront, PLAT };
