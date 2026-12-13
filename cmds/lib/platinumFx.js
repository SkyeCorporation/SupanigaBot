/**
 * Efek "Platinum Premium" untuk achievement bintang 5: gradien logam putih-biru-lavender-emas,
 * aura bercahaya, bingkai ganda, kilau diagonal (shimmer), dan percikan bintang.
 * Semua statis (SVG) namun dibuat terasa hidup lewat pita kilau dan sparkle di titik acak tetap.
 */
const { sparklePath } = require("./fantasyStar");

const PLAT = "#e5ecf6";

function platinumDefs() {
  return `
    <linearGradient id="platGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.28" stop-color="#bfdbfe"/><stop offset="0.52" stop-color="#e9d5ff"/><stop offset="0.76" stop-color="#fde68a"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
    <linearGradient id="platFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e0e7ff" stop-opacity="0.2"/><stop offset="0.5" stop-color="#c4b5fd" stop-opacity="0.1"/><stop offset="1" stop-color="#67e8f9" stop-opacity="0.16"/></linearGradient>
    <linearGradient id="platShine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.34"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
    <filter id="platGlow" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="16"/></filter>`;
}

/** Lapisan di BELAWAH konten: aura dan isi panel logam. */
function platinumBack(x, y, w, h, r = 18) {
  return (
    `<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="${r + 4}" fill="url(#platGrad)" fill-opacity="0.42" filter="url(#platGlow)"/>` +
    `<rect x="${x + w * 0.1}" y="${y + h * 0.3}" width="${w * 0.8}" height="${h * 0.7}" rx="${r}" fill="#a5b4fc" fill-opacity="0.3" filter="url(#platGlow)"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#0c1426"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#platFill)"/>`
  );
}

/** Lapisan di ATAS konten: bingkai ganda, kilau diagonal, dan percikan bintang. */
function platinumFront(x, y, w, h, r = 18, uid = "p") {
  const clip = `platClip${uid}`;
  const shineX = x + w * 0.46;
  const sparks = [
    [0.07, 0.2, 7], [0.93, 0.78, 8], [0.52, 0.08, 5], [0.34, 0.9, 5], [0.88, 0.16, 6], [0.2, 0.62, 4], [0.7, 0.88, 4],
  ];
  let out = `<clipPath id="${clip}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>`;
  out += `<g clip-path="url(#${clip})">` +
    `<g transform="skewX(-22)"><rect x="${shineX - 40 + y * 0.4}" y="${y - 10}" width="${Math.max(60, w * 0.12)}" height="${h + 20}" fill="url(#platShine)"/>` +
    `<rect x="${shineX + w * 0.2 + y * 0.4}" y="${y - 10}" width="${Math.max(16, w * 0.025)}" height="${h + 20}" fill="url(#platShine)" fill-opacity="0.6"/></g>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${Math.max(10, h * 0.18)}" fill="#ffffff" fill-opacity="0.07"/></g>`;
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="url(#platGrad)" stroke-width="2.6"/>`;
  out += `<rect x="${x + 5}" y="${y + 5}" width="${w - 10}" height="${h - 10}" rx="${Math.max(2, r - 4)}" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1"/>`;
  out += `<path d="M${x + r} ${y + 1.2}H${x + w - r}" stroke="#ffffff" stroke-opacity="0.85" stroke-width="1.4"/>`;
  for (const [fx, fy, s] of sparks) {
    const cx = x + w * fx, cy = y + h * fy;
    out += `<path d="${sparklePath(cx, cy, s * 1.9, 0.12)}" fill="#ffffff" fill-opacity="0.2"/><path d="${sparklePath(cx, cy, s, 0.15)}" fill="#ffffff"/>`;
  }
  return out;
}

module.exports = { platinumDefs, platinumBack, platinumFront, PLAT };
