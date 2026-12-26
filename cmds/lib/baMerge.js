/**
 * Merge Blue Archive: gabungkan 3 kartu sama persis (ID dan bintang sama) jadi 1 kartu dengan 1 bintang lebih tinggi
 * (maks 5 bintang). Peluang turun tiap bintang, harga jual naik pelan agar ekonomi bot stabil.
 * Gagal: ketiga kartu menyusut jadi 1 kartu (kartu tetap, biaya merge tidak kembali).
 * Kartu hasil merge ber-ID "<ID asal>B<bintang>" (contoh 372B2 = hasil merge ke bintang 2).
 */
const MAX_STAR = 5;
/** Peluang sukses menurut bintang tujuan. */
const CHANCE = { 2: 0.75, 3: 0.35, 4: 0.2, 5: 0.1 };
/** Jumlah kartu yang dipakai tiap merge. */
const NEED = 3;
/** Pengali harga jual menurut bintang kartu (relatif terhadap kartu 1 bintang); kenaikan tiap bintang kecil. */
const PRICE_MULT = { 1: 1, 2: 1.5, 3: 2.2, 4: 3.2, 5: 5 };
const FEE_RATE = 0.05; // biaya merge = 5% harga kartu hasil

const round2 = (n) => Math.round(n * 100) / 100;

/** ID hasil merge berakhiran B<bintang>; dianggap hasil merge bila angkanya sama dengan bintang kartu. */
function parseId(cardId, star) {
  const m = /^(.*)B(\d)$/i.exec(String(cardId || ""));
  return m && Number(m[2]) === Number(star) ? { base: m[1], merged: true } : { base: String(cardId || ""), merged: false };
}

/** Rencana merge untuk satu baris inventory. */
function plan(row) {
  const star = Number(row.star) || 1;
  if (star >= MAX_STAR) return { ok: false, reason: "max", star };
  const { base } = parseId(row.cardId, star);
  const next = star + 1;
  const target = round2(Number(row.price) * PRICE_MULT[next] / PRICE_MULT[star]);
  return {
    ok: true,
    base,
    star,
    nextStar: next,
    chance: CHANCE[next],
    need: NEED,
    newId: `${base}B${next}`,
    newPrice: target,
    fee: round2(target * FEE_RATE),
  };
}

/** Tabel ringkas untuk bantuan (.ba merge tanpa ID). */
function table() {
  return [2, 3, 4, 5].map((s) => ({ star: s, chance: CHANCE[s], mult: Math.round((PRICE_MULT[s] / PRICE_MULT[s - 1]) * 100) / 100 }));
}

module.exports = { MAX_STAR, NEED, CHANCE, PRICE_MULT, FEE_RATE, parseId, plan, table };
