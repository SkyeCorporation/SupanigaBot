/**
 * Ikon SVG 24x24 untuk kartu bot. Semua ikon berupa path sehingga tetap
 * konsisten di WhatsApp tanpa font ikon, emoji, atau resource eksternal.
 */
const ICONS = {
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5c-.8-.7-1.9-1-3.3-1-1.8 0-3 .8-3 2s1 1.8 3.2 2.3c2 .4 3.1 1 3.1 2.4s-1.3 2.2-3.3 2.2c-1.5 0-2.9-.5-3.8-1.4M12 5.5v13"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4M12 13v4M8 21h8M9 17h6v4H9z"/>',
  medal: '<circle cx="12" cy="14" r="6"/><path d="m8.5 9-3-6M15.5 9l3-6M9.5 14l1.7 1.7 3.4-3.4"/>',
  level: '<path d="m12 3 8 4.5-8 4.5-8-4.5L12 3Z"/><path d="m4 12 8 4.5 8-4.5M4 16.5 12 21l8-4.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.7 3.1 7.8 7.5 9.5 4.4-1.7 7.5-4.8 7.5-9.5V6L12 3Z"/><path d="m9 12 2 2 4-4"/>',
  chat: '<path d="M20 15a3 3 0 0 1-3 3H9l-5 3v-6a3 3 0 0 1-1-2.2V7a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3v8Z"/><path d="M8 9h8M8 13h5"/>',
  command: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  spark: '<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
  id: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M5.5 16a2.5 2.5 0 0 1 5 0M14 10h4M14 14h4"/>',
  gem: '<path d="M6.5 3.5h11l4 5.5L12 20.5 2.5 9l4-5.5Z"/><path d="M2.5 9h19"/><path d="m8.5 9 3.5-5.5L15.5 9 12 20.5 8.5 9Z"/><path d="M19.5 1.5v3M18 3h3"/>',
  warn: '<path d="M12 3.5 2.8 19.5h18.4L12 3.5Z"/><path d="M12 10v4.5"/><path d="M12 17.2h.01"/>',
  cycle: '<path d="M20 11a8 8 0 0 0-14.5-4.3L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.5 4.3L20 15"/><path d="M20 20v-5h-5"/>',
  bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z"/>',
  image: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-8.5 8.5"/>',
  race: '<path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1M16 3h5v5"/>',
};

function svgIcon(name, x, y, size, color, strokeWidth = 1.8) {
  const paths = ICONS[name] || ICONS.spark;
  return `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;
}

module.exports = { svgIcon, ICONS };
