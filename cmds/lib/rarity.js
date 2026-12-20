/** Label kelangkaan item: GBF memakai tier R / SR / SSR, game lain memakai bintang. */
const GBF = { 1: "R", 2: "SR", 3: "SSR" };
function gbfTier(kind, star) {
  const m = String(kind || "").match(/^(R|SR|SSR)\b/i);
  return m ? m[1].toUpperCase() : GBF[Math.min(3, Math.max(1, Number(star) || 1))];
}
/** "SSR" untuk GBF, "★★★★★" untuk lainnya. */
function stars(game, kind, star) {
  if (game === "gbf") return gbfTier(kind, star);
  const n = Number(star);
  return n > 0 && n <= 10 ? "★".repeat(n) : String(star);
}
/** "SSR" untuk GBF, "5 bintang" (CS:GO: "tier 5") untuk lainnya. */
function plain(game, kind, star) {
  if (game === "gbf") return gbfTier(kind, star);
  return game === "csgo" ? `tier ${star}` : `${star} bintang`;
}
/** Tier GBF (R/SR/SSR atau 1-3) ke angka bintang yang tersimpan; null bila tidak valid. */
function gbfTierToStar(t) {
  const s = String(t).trim().toUpperCase();
  return { R: 1, SR: 2, SSR: 3, 1: 1, 2: 2, 3: 3 }[s] ?? null;
}
module.exports = { gbfTier, stars, plain, gbfTierToStar };
