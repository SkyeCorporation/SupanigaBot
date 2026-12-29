/** Hadiah dollar dari catur (dipakai bot dan web). Satu game hanya membayar sekali per user. */
import { usersData } from "../database.js";
import { recordReward, rewardTotalSince } from "./store.js";

export const AI_REWARD = Object.freeze({ easy: 3, normal: 6, hard: 10, champion: 14 });
export const PVP_WIN = 10;
export const PVP_DRAW = 5;
export const PVP_LOSE = 2.5;
const MIN_OWN_MOVES_AI = 6; // minimal langkah sendiri agar menang cepat/ resign-farm tidak dibayar
const MIN_PLIES_PVP = 20;
export const DAILY_CAP = 150; // total hadiah catur per user per 24 jam

const movesBy = (game, color) => game.moves.filter((m) => m.color === color).length;

/** Hitung hadiah untuk satu pemain manusia; mengembalikan { amount, reason } atau null. */
export function rewardFor(game, color) {
  const me = color === "w" ? game.white : game.black;
  const foe = color === "w" ? game.black : game.white;
  if (!me || me.bot || me.userID == null || !game.result) return null;
  const won = game.result.winner === color;
  const draw = game.result.winner === null;
  if (game.mode === "ai") {
    if (movesBy(game, color) < MIN_OWN_MOVES_AI) return null;
    const base = AI_REWARD[game.difficulty] || 0;
    if (won) return { amount: base, reason: `Menang melawan Michelle Chess (${game.difficulty})` };
    if (draw) return { amount: Math.round(base * 25) / 100, reason: `Remis melawan Michelle Chess (${game.difficulty})` };
    return null;
  }
  if (!foe || foe.userID == null || foe.userID === me.userID) return null;
  if (game.moves.length < MIN_PLIES_PVP) return null;
  if (won) return { amount: PVP_WIN, reason: "Menang melawan pemain" };
  if (draw) return { amount: PVP_DRAW, reason: "Remis melawan pemain" };
  return { amount: PVP_LOSE, reason: "Hadiah hiburan, kalah melawan pemain" };
  return null;
}

/** Bayar hadiah ke pemain manusia; hasil ditulis ke game.rewards dan game.settled. Aman dipanggil ulang. */
export async function settleGame(game) {
  if (game.settled) return game.rewards || [];
  game.settled = true;
  game.rewards = [];
  const since = Date.now() - 24 * 3600 * 1000;
  for (const color of ["w", "b"]) {
    const r = rewardFor(game, color);
    const p = color === "w" ? game.white : game.black;
    if (!r || !r.amount || !p) continue;
    const used = rewardTotalSince(p.userID, since);
    const amount = Math.max(0, Math.min(r.amount, DAILY_CAP - used));
    if (amount <= 0) { game.rewards.push({ userID: p.userID, amount: 0, note: "Batas hadiah catur harian tercapai." }); continue; }
    if (!recordReward(p.userID, game.code, amount, r.reason)) continue; // sudah pernah dibayar
    const user = await usersData.getByID(String(p.userID));
    if (!user) continue;
    await usersData.addMoney(user.nomor, amount);
    if (game.result.winner === color) usersData.bumpStat?.(user.nomor, "chesswin", 1);
    else if (game.result.winner === null) usersData.bumpStat?.(user.nomor, "chessdraw", 1);
    game.rewards.push({ userID: p.userID, amount, note: r.reason });
  }
  return game.rewards;
}
