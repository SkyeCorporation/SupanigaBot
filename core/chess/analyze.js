import { Chess } from "./rules.js";

import { searchBest } from "./localEngine.js";









/** Scores a position with Stockfish; falls back to the built-in engine when it is unreachable. */
export async function analyze(fen , depth ) {
  try {
    const url = `https://stockfish.online/api/s/v2.php?fen=${encodeURIComponent(fen)}&depth=${depth}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
    if (res.ok) {
      const j = (await res.json()) ;
      const best = /bestmove\s+(\S+)/.exec(j.bestmove ?? "")?.[1] ?? null;
      if (j.success && best && best !== "(none)") {
        const rawMate = j.mate === null || j.mate === undefined ? NaN : Number(j.mate);
        const mate = Number.isFinite(rawMate) ? rawMate : null;
        const cp = typeof j.evaluation === "number" ? Math.round(j.evaluation * 100) : null;
        return { cp: mate === null ? (cp ?? 0) : null, mate, best };
      }
    }
  } catch (err) {
    console.error("engine unreachable", err);
  }
  const local = searchBest(new Chess(fen), 2);
  const m = local.move;
  const mate = Math.abs(local.cp) > 90000 ? (local.cp > 0 ? 1 : -1) : null;
  return {
    cp: mate === null ? local.cp : null,
    mate,
    best: m ? m.from + m.to + (m.promotion ?? "") : null,
  };
}
