import test from "node:test";
import assert from "node:assert/strict";
import { Chess, START_FEN } from "../core/chess/rules.js";

const PERFT = [
  ["awal", START_FEN, [20, 400, 8902, 197281]],
  ["kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862]],
  ["posisi 3", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
  ["posisi 4", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
  ["posisi 5", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62379]],
];
for (const [name, fen, counts] of PERFT) {
  test(`perft ${name}`, () => {
    counts.forEach((want, i) => assert.equal(new Chess(fen).perft(i + 1), want, `${name} kedalaman ${i + 1}`));
  });
}

test("SAN, skakmat, pat, remis, promosi, undo", () => {
  const c = new Chess();
  for (const m of ["f3", "e5", "g4", "Qh4#"]) c.move(m);
  assert.ok(c.isCheckmate() && c.isGameOver());
  assert.equal(c.move === undefined, false);
  c.undo(); assert.ok(!c.isCheckmate()); assert.equal(c.turn(), "b");

  assert.ok(new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").isStalemate());
  assert.ok(new Chess("8/8/8/4k3/8/3K4/8/8 w - - 0 1").isInsufficientMaterial());
  const p = new Chess("8/P6k/8/8/8/8/8/K7 w - - 0 1");
  const mv = p.move({ from: "a7", to: "a8", promotion: "q" });
  assert.equal(mv.san, "a8=Q"); assert.equal(mv.promotion, "q");
  assert.throws(() => new Chess().move({ from: "e2", to: "e5" }), /tidak sah/);

  const d = new Chess("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  assert.equal(d.move("O-O").san, "O-O"); assert.equal(d.get("f1").type, "r");
  const verbose = new Chess().moves({ verbose: true });
  assert.equal(verbose.length, 20); assert.ok(verbose.every((m) => m.san && m.flags));
  // disambiguasi
  assert.ok(new Chess("4k3/8/8/8/8/8/4K3/R6R w - - 0 1").moves().includes("Rad1"));
  // pengulangan tiga kali
  const r = new Chess();
  for (const m of ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]) r.move(m);
  assert.ok(r.isThreefoldRepetition());
});
