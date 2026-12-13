/**
 * Bintang putih bergaya fantasi: bintang empat sudut bersisi cekung (sparkle),
 * dilapisi bintang diagonal yang lebih kecil, inti berkilau, dan aura halus.
 * Murni path SVG tanpa filter/gradient sehingga aman di resvg dan rsvg.
 */
function sparklePath(cx, cy, r, pinch = 0.16) {
  const k = r * pinch;
  const f = (n) => n.toFixed(2);
  return (
    `M${f(cx)} ${f(cy - r)}Q${f(cx + k)} ${f(cy - k)} ${f(cx + r)} ${f(cy)}` +
    `Q${f(cx + k)} ${f(cy + k)} ${f(cx)} ${f(cy + r)}` +
    `Q${f(cx - k)} ${f(cy + k)} ${f(cx - r)} ${f(cy)}` +
    `Q${f(cx - k)} ${f(cy - k)} ${f(cx)} ${f(cy - r)}Z`
  );
}

/** @param {number} size radius ujung terpanjang */
function fantasyStar(cx, cy, size = 12, { filled = true, tint = "#bae6fd" } = {}) {
  if (!filled) {
    return (
      `<path d="${sparklePath(cx, cy, size, 0.2)}" fill="#0f172a" fill-opacity="0.55" stroke="#64748b" stroke-opacity="0.6" stroke-width="1"/>` +
      `<circle cx="${cx}" cy="${cy}" r="${(size * 0.1).toFixed(2)}" fill="#64748b" fill-opacity="0.7"/>`
    );
  }
  const d = size * 0.62;
  return (
    // aura
    `<circle cx="${cx}" cy="${cy}" r="${(size * 1.15).toFixed(2)}" fill="${tint}" fill-opacity="0.08"/>` +
    `<path d="${sparklePath(cx, cy, size * 1.32, 0.12)}" fill="${tint}" fill-opacity="0.16"/>` +
    // bintang diagonal (diputar 45°)
    `<g transform="rotate(45 ${cx} ${cy})"><path d="${sparklePath(cx, cy, d, 0.2)}" fill="#ffffff" fill-opacity="0.78"/></g>` +
    // bintang utama
    `<path d="${sparklePath(cx, cy, size, 0.17)}" fill="#ffffff" stroke="${tint}" stroke-opacity="0.9" stroke-width="0.8" stroke-linejoin="round"/>` +
    // inti dan kilau kecil
    `<circle cx="${cx}" cy="${cy}" r="${(size * 0.2).toFixed(2)}" fill="#f0f9ff" stroke="${tint}" stroke-opacity="0.8" stroke-width="0.6"/>` +
    `<circle cx="${(cx + size * 0.82).toFixed(2)}" cy="${(cy - size * 0.78).toFixed(2)}" r="${(size * 0.1).toFixed(2)}" fill="#ffffff" fill-opacity="0.95"/>` +
    `<circle cx="${(cx - size * 0.76).toFixed(2)}" cy="${(cy + size * 0.8).toFixed(2)}" r="${(size * 0.07).toFixed(2)}" fill="#ffffff" fill-opacity="0.8"/>`
  );
}

/** Deretan 5 bintang (terisi sebanyak `count`), rata kiri mulai x. */
function fantasyStarRow(count, x, y, { size = 12, gap = size * 2.5, total = 5, onlyFilled = false, tint } = {}) {
  const n = Math.min(total, Math.max(0, Number(count) || 0));
  let out = "";
  const slots = onlyFilled ? n : total;
  for (let i = 0; i < slots; i++) out += fantasyStar(x + i * gap, y, size, { filled: i < n, ...(tint ? { tint } : {}) });
  return out;
}

module.exports = { fantasyStar, fantasyStarRow, sparklePath };
