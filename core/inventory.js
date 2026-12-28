/** Inventory semua game untuk dashboard users (baca saja). Nomor telepon tidak pernah ikut dikirim. */
import { getDb } from "./database.js";

export const INV_GAMES = Object.freeze([
  { key: "arkn", table: "arkn_inv", label: "Arknights" },
  { key: "ba", table: "ba_inv", label: "Blue Archive" },
  { key: "gi", table: "gi_inv", label: "Genshin Impact" },
  { key: "gfl", table: "gfl_inv", label: "Girls Frontline" },
  { key: "gbf", table: "gbf_inv", label: "Granblue Fantasy" },
  { key: "csgo", table: "csgo_inv", label: "CS:GO" },
]);
const MAX_ITEMS = 400;
const httpImage = (v) => (/^https?:\/\//i.test(String(v || "")) ? String(v) : null);

/** Sidik jari murah: berubah bila inventory berubah, agar data penuh hanya dikirim saat perlu. */
export function inventoryFingerprint(nomor) {
  const db = getDb();
  const parts = INV_GAMES.map((g) => {
    const r = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(qty),0) AS q, COALESCE(SUM(locked),0) AS l, COALESCE(MAX(updatedAt),'') AS u FROM ${g.table} WHERE nomor = ? AND qty > 0`).get(nomor);
    return `${r.n}/${r.q}/${r.l}/${r.u}`;
  });
  const s = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(qty),0) AS q, COALESCE(MAX(updatedAt),'') AS u FROM stock_pos WHERE nomor = ? AND qty > 0").get(nomor);
  parts.push(`${s.n}/${s.q}/${s.u}`);
  return parts.join("|");
}

export function inventoryOf(nomor) {
  const db = getDb();
  const games = INV_GAMES.map((g) => {
    const rows = db.prepare(`SELECT cardId, name, star, type, price, image, qty, locked FROM ${g.table} WHERE nomor = ? AND qty > 0 ORDER BY star DESC, price DESC, rowid ASC LIMIT ${MAX_ITEMS + 1}`).all(nomor);
    const total = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(qty),0) AS q, COALESCE(SUM(price*qty),0) AS v FROM ${g.table} WHERE nomor = ? AND qty > 0`).get(nomor);
    return {
      key: g.key, label: g.label, kinds: total.n, cards: total.q, value: Math.round(total.v * 100) / 100, truncated: rows.length > MAX_ITEMS,
      items: rows.slice(0, MAX_ITEMS).map((r) => ({ id: r.cardId, name: r.name, star: r.star, type: r.type || null, price: r.price, qty: r.qty, locked: !!r.locked, image: httpImage(r.image) })),
    };
  });
  const stocks = db.prepare("SELECT symbol, name, qty, cost FROM stock_pos WHERE nomor = ? AND qty > 0 ORDER BY symbol").all(nomor)
    .map((r) => ({ symbol: r.symbol, name: r.name || r.symbol, qty: r.qty, cost: r.cost }));
  return { games, stocks };
}
