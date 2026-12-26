/**
 * Merge Blue Archive: gabungkan 2 kartu sama persis jadi 1 kartu dengan 1 bintang lebih tinggi (maks 5 bintang).
 * Peluang turun tiap bintang, harga jual naik tajam. Kartu hasil merge punya ID "<ID asal>-M<n>".
 * Gagal: 1 kartu bahan hilang dan biaya merge tidak kembali.
 */
const MAX_STAR = 5;
/** Peluang sukses menurut bintang tujuan. */
const CHANCE = { 2: 0.75, 3: 0.55, 4: 0.35, 5: 0.18 };
/** Pengali harga jual menurut jumlah merge (0 = kartu asli). */
const PRICE_MULT = [1, 2.5, 7, 20, 60];
const FEE_RATE = 0.1; // biaya merge = 10% harga kartu hasil

const round2 = (n) => Math.round(n * 100) / 100;

function parseId(cardId) {
  const m = /^(.*)-M(\d+)$/i.exec(String(cardId || ""));
  return m ? { base: m[1], level: Number(m[2]) } : { base: String(cardId || ""), level: 0 };
}

/** Rencana merge untuk satu baris inventory. */
function plan(row) {
  const { base, level } = parseId(row.cardId);
  const star = Number(row.star) || 1;
  if (star >= MAX_STAR) return { ok: false, reason: "max", star };
  const next = star + 1;
  const unit = Number(row.price) / (PRICE_MULT[level] || 1);
  const target = round2(unit * (PRICE_MULT[level + 1] || PRICE_MULT[PRICE_MULT.length - 1]));
  return {
    ok: true,
    base,
    level,
    nextLevel: level + 1,
    star,
    nextStar: next,
    chance: CHANCE[next],
    newId: `${base}-M${level + 1}`,
    newPrice: target,
    fee: round2(target * FEE_RATE),
  };
}

/** Tabel ringkas untuk bantuan (.ba merge tanpa ID). */
function table() {
  return [2, 3, 4, 5].map((s) => ({ star: s, chance: CHANCE[s], mult: PRICE_MULT[s - 1] }));
}

module.exports = { MAX_STAR, CHANCE, PRICE_MULT, FEE_RATE, parseId, plan, table };
