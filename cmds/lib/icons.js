/**
 * Ikon SVG kecil (grid 24x24, gaya garis) untuk kartu/kolase yang dirender bot.
 * Semua path digambar sendiri dan murni vektor, jadi tajam di ukuran berapa pun
 * dan tidak membutuhkan font ikon.
 */

const PATHS = Object.freeze({
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  photo: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M3.5 17 9 12.5l4 3.5 3-2.5 4.5 4"/>',
  hash: '<path d="M9.5 3.5 7.5 20.5M16.5 3.5l-2 17M4 9h17M3 15h17"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.5l3.5 2"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5-9-5z"/><path d="m3 12.5 9 5 9-5"/><path d="m3 16.5 9 5 9-5"/>',
  sparkle: '<path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  portrait: '<rect x="7" y="3" width="10" height="18" rx="2"/>',
  landscape: '<rect x="3" y="7" width="18" height="10" rx="2"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
});

/**
 * Hasilkan elemen <g> berisi ikon.
 * @param {keyof typeof PATHS} name nama ikon
 * @param {number} x kiri atas
 * @param {number} y kiri atas
 * @param {number} size sisi kotak ikon dalam px
 * @param {string} color warna garis
 * @param {{ sw?: number, opacity?: number, rotate?: number }} [opts] sw = tebal garis (satuan grid 24)
 */
function icon(name, x, y, size, color, opts = {}) {
  const body = PATHS[name];
  if (!body) return "";
  const sw = opts.sw ?? 2;
  const opacity = opts.opacity ?? 1;
  const rotate = opts.rotate ? ` rotate(${opts.rotate} 12 12)` : "";
  return (
    `<g transform="translate(${x} ${y}) scale(${Math.round((size / 24) * 1000) / 1000})${rotate}" fill="none" stroke="${color}" ` +
    `stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}">${body}</g>`
  );
}

module.exports = { icon, ICON_NAMES: Object.keys(PATHS) };
