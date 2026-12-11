/**
 * Ikon SVG kecil (grid 24x24, gaya garis) untuk kartu/kolase yang dirender bot.
 * Semua path digambar sendiri dan murni vektor, jadi tajam di ukuran berapa pun
 * dan tidak membutuhkan font ikon.
 */

// ikon kartu profil (coin, trophy, level, chat, command, id, race, user, check) ikut tersedia lewat icon()
const { ICONS: CARD_ICONS } = require("./card-icons");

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
  alert: '<path d="M12 3.5 2.8 19.5h18.4L12 3.5z"/><path d="M12 10v4.5M12 17.6v.1"/>',
  bug: '<rect x="8" y="8" width="8" height="11.5" rx="4"/><path d="M12 8v11.5M8 12.5H4M16 12.5h4M8.3 16.8 5 19.5M15.7 16.8l3.3 2.7M9.5 8 7.5 5M14.5 8l2-3"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12.5h6M9 16.5h6"/>',
  wrench: '<path d="M14.7 6.3a4.2 4.2 0 0 0 5 5.6 4.2 4.2 0 0 1-5.6 3.9L7 21a2.1 2.1 0 0 1-3-3l7.2-7.1A4.2 4.2 0 0 1 14.7 6.3z"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.7 3.1 7.8 7.5 9.5 4.4-1.7 7.5-4.8 7.5-9.5V6L12 3z"/>',
  users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17.5" cy="9.5" r="2.7"/><path d="M17.5 14.5a5 5 0 0 1 4 5.5"/>',
  crown: '<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z"/><path d="M5.5 19h13"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  megaphone: '<path d="M4 10v4h3l6 4V6L7 10H4z"/><path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
  userplus: '<circle cx="10" cy="8.5" r="3.5"/><path d="M3.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z"/>',
  activity: '<path d="M3 12h4l2.5-6.5 5 13L17 12h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
  bolt: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8z"/>',
  medal: '<circle cx="12" cy="14.5" r="5.5"/><path d="m8.5 9.5-3-6.5M15.5 9.5l3-6.5"/>',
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
  const body = PATHS[name] || CARD_ICONS[name];
  if (!body) return "";
  const sw = opts.sw ?? 2;
  const opacity = opts.opacity ?? 1;
  const rotate = opts.rotate ? ` rotate(${opts.rotate} 12 12)` : "";
  return (
    `<g transform="translate(${x} ${y}) scale(${Math.round((size / 24) * 1000) / 1000})${rotate}" fill="none" stroke="${color}" ` +
    `stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}">${body}</g>`
  );
}

module.exports = { icon, ICON_NAMES: [...new Set([...Object.keys(PATHS), ...Object.keys(CARD_ICONS)])] };
