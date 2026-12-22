/**
 * Admin bot yang dikenal Michelle. Founder Admin utama: Luxion (ditangani terpisah di ai.js).
 * Pengenalan hanya lewat nomor/ID dari sistem, bukan pengakuan di chat.
 */
const ADMINS = [
  { name: "Rian", numbers: ["6285814194251"] },
  { name: "Shiro", numbers: ["6281385231919"] },
  { name: "Seiryuu", numbers: ["6285212191187"] },
  { name: "Lexa", numbers: ["6282349563352"] },
];

const digitsOf = (v) => String(v || "").replace(/\D/g, "");

/** Nama admin (selain Luxion) untuk pengirim ini, atau null. */
function adminName(senderNumber) {
  const d = digitsOf(senderNumber);
  if (!d) return null;
  for (const a of ADMINS) if (a.numbers.some((n) => d === n || d.endsWith(n))) return a.name;
  return null;
}

module.exports = { ADMINS, adminName };
