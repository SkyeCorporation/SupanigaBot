import { roundMoney } from "./level.js";

/**
 * Pajak command berbayar.
 * - Saldo <= TAX_FREE_UNTIL (150): pajak tetap 15%.
 * - Di atas itu pajak naik pelan lalu makin cepat: 15% + (kelebihan / 100) ^ 1.5 (poin persen), maksimal TAX_MAX_PCT.
 *   Contoh: saldo 160 = 15.03%, 250 = 16%, 650 = 26.2%, 1150 = 46.6%.
 */
const BASE_PCT = 15;
const FREE_UNTIL = Number(process.env.TAX_FREE_UNTIL) || 150;
const MAX_PCT = Number(process.env.TAX_MAX_PCT) || 200;

/** Persentase pajak (dibulatkan 2 desimal) untuk saldo tertentu. */
export function taxPercent(money) {
  const over = Math.max(0, (Number(money) || 0) - FREE_UNTIL);
  const pct = BASE_PCT + Math.pow(over / 100, 1.5);
  return Math.round(Math.min(MAX_PCT, pct) * 100) / 100;
}

/** { price, pct, tax, total } untuk harga dasar dan saldo user saat ini. */
export function chargeFor(price, money) {
  const pct = taxPercent(money);
  const tax = roundMoney((price * pct) / 100);
  return { price, pct, tax, total: roundMoney(price + tax) };
}

const fmt = (n) => Number(n).toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
/** Teks ringkas untuk pesan: "5 + pajak 15.02% (0.75) = 5.75" */
export function chargeText(c) {
  return `${fmt(c.price)} + pajak ${fmt(c.pct)}% (${fmt(c.tax)}) = ${fmt(c.total)}`;
}
