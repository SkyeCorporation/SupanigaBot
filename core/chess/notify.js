/** Penghubung kecil: pemberitahuan saat game selesai (dipakai bot untuk mengumumkan hasil web ke grup). */
const hooks = [];
export function onFinish(fn) { hooks.push(fn); }
export function emitFinish(game) {
  for (const fn of hooks) Promise.resolve().then(() => fn(game)).catch((e) => console.warn(`[chess] hook selesai gagal: ${e?.message || e}`));
}
export function siteUrl() {
  return String(process.env.PUBLIC_URL || "https://penguinproject.skyecorporation.my.id").replace(/\/+$/, "");
}
export const gameLink = (room, key = "") => `${siteUrl()}/dashboard/users/chess/?room=${encodeURIComponent(room)}${key ? `&k=${encodeURIComponent(key)}` : ""}`;
