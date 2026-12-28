



export const RATING_META = {
  brilliant: { label: "Brilliant", symbol: "!!", color: "#1fb8b0" },
  great: { label: "Great Move", symbol: "!", color: "#4f8fd6" },
  best: { label: "Best Move", symbol: "*", color: "#6fb53f" },
  excellent: { label: "Excellent", symbol: "+", color: "#7fb85a" },
  good: { label: "Good", symbol: "ok", color: "#8fae7c" },
  tricky: { label: "Tricky", symbol: "!?", color: "#a56de2" },
  inaccuracy: { label: "Inaccuracy", symbol: "?!", color: "#e6b422" },
  mistake: { label: "Mistake", symbol: "?", color: "#f08a3c" },
  miss: { label: "Miss", symbol: "x", color: "#f0685a" },
  blunder: { label: "Blunder", symbol: "??", color: "#e8382a" },
  forced: { label: "Forced", symbol: ">", color: "#8a97b8" },
};

/** White's winning chances in percent (0-100) for an engine score. */
export function winPct(a ) {
  if (a.mate !== null) return a.mate > 0 ? 100 : a.mate < 0 ? 0 : 50;
  const cp = Math.max(-2000, Math.min(2000, a.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function winPctFor(color , a ) {
  const w = winPct(a);
  return color === "w" ? w : 100 - w;
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** True when the piece that just moved was left where it can be won for less than it is worth. */
export function isSacrifice(after , mv ) {
  if (mv.piece === "p" || mv.piece === "k") return false;
  const piece = mv.promotion ?? mv.piece;
  const val = VALUE[piece];
  const gained = mv.captured ? VALUE[mv.captured] : 0;
  if (val <= gained) return false;
  const opp = mv.color === "w" ? "b" : "w";
  const attackers = after.attackers(mv.to, opp);
  if (attackers.length === 0) return false;
  const defenders = after.attackers(mv.to, mv.color);
  if (defenders.length === 0) return true;
  let cheapest = 99;
  for (const sq of attackers) {
    const p = after.get(sq);
    if (p && p.type !== "k") cheapest = Math.min(cheapest, VALUE[p.type]);
  }
  return cheapest + gained < val;
}














export function classifyMove(i ) {
  if (i.forced) return "forced";
  if (i.checkmate) return "best";
  const loss = Math.max(0, i.before - i.after);
  const opponentErred = i.previous === "mistake" || i.previous === "blunder";
  const sound = i.isBest || loss <= 2;
  if (i.sacrifice && sound && i.after >= 45 && i.before <= 97) return "brilliant";
  if (i.isBest) return opponentErred && i.after >= 55 ? "great" : "best";
  if (i.sacrifice && loss <= 8 && i.after >= 35) return "tricky";
  if (loss <= 2) return "excellent";
  if (loss <= 5) return "good";
  if (loss <= 10) return "inaccuracy";
  if (opponentErred) return "miss";
  if (loss <= 20) return "mistake";
  return "blunder";
}
