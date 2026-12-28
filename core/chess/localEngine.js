

// Small built-in engine: used for the weaker bots and as a fallback when the
// strong engine cannot be reached.
const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

/** Static score in centipawns from White's side. */
export function evaluate(chess ) {
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    const row = board[r];
    if (!row) continue;
    for (let f = 0; f < 8; f++) {
      const p = row[f];
      if (!p) continue;
      const centre = 3.5 - Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5));
      let v = VALUE[p.type];
      if (p.type === "p") {
        const advance = p.color === "w" ? 6 - r : r - 1;
        v += advance * 6 + centre * 4;
      } else if (p.type === "n" || p.type === "b") v += centre * 10;
      else if (p.type === "q") v += centre * 3;
      else if (p.type === "k") v -= centre * 12;
      score += p.color === "w" ? v : -v;
    }
  }
  return score;
}

function ordered(chess ) {
  const moves = chess.moves({ verbose: true });
  return moves.sort(
    (a, b) => (b.captured ? VALUE[b.captured] : 0) - (a.captured ? VALUE[a.captured] : 0),
  );
}

function play(chess , m ) {
  chess.move(m.promotion ? { from: m.from, to: m.to, promotion: m.promotion } : { from: m.from, to: m.to });
}

function negamax(chess , depth , alpha , beta , ply ) {
  if (depth === 0) return chess.turn() === "w" ? evaluate(chess) : -evaluate(chess);
  const moves = ordered(chess);
  if (moves.length === 0) return chess.inCheck() ? -100000 + ply : 0;
  let best = -Infinity;
  for (const m of moves) {
    play(chess, m);
    const s = -negamax(chess, depth - 1, -beta, -alpha, ply + 1);
    chess.unplay();
    if (s > best) best = s;
    if (s > alpha) alpha = s;
    if (alpha >= beta) break;
  }
  return best;
}







/** Searches `depth` plies. `noise` (centipawns) randomly blurs scores to weaken play. */
export function searchBest(chess , depth , noise = 0) {
  const moves = ordered(chess);
  let bestMove = null;
  let bestScore = -Infinity;
  let trueScore = 0;
  for (const m of moves) {
    play(chess, m);
    const s = -negamax(chess, depth - 1, -Infinity, Infinity, 1);
    chess.unplay();
    const blurred = s + (noise ? (Math.random() - 0.5) * noise : 0);
    if (blurred > bestScore) {
      bestScore = blurred;
      trueScore = s;
      bestMove = m;
    }
  }
  if (!bestMove) return { move: null, cp: evaluate(chess) };
  return { move: bestMove, cp: chess.turn() === "w" ? trueScore : -trueScore };
}
