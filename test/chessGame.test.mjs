import test from "node:test";
import assert from "node:assert/strict";
import { initDatabase, usersData } from "../core/database.js";

initDatabase(":memory:");
// Tanpa jaringan: paksa mesin kuat gagal supaya memakai mesin bawaan.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => (String(url).includes("stockfish.online") ? Promise.reject(new Error("offline")) : realFetch(url, ...rest));
const { call, boardPng } = await import("../core/chess/botApi.js");
const g = await import("../core/chess/game.js");
const { settleGame, rewardFor, AI_REWARD } = await import("../core/chess/rewards.js");

test("game melawan bot: buat, langkah, bot membalas, gambar papan", async () => {
  const u = await usersData.getOrCreate("6281000000001", "Pemain");
  const r = await call("vsai/createGame", { mode: "easy", times: "none", userID: u.userID, name: "Pemain" });
  assert.equal(r.ok, true);
  const room = r.data.room;
  let d = r.data;
  if (d.warnaKamuKode === "b") assert.equal(d.jumlahLangkah, 1); // bot membuka
  const mv = d.warnaKamuKode === "w" ? { petak: "E2", ke: "E4" } : { petak: "E7", ke: "E5" };
  const m = await call("vsai/move", { room, userID: u.userID, ...mv });
  assert.equal(m.ok, true, JSON.stringify(m.data));
  assert.ok(m.data.langkahBot, "bot membalas");
  assert.equal(m.data.jumlahLangkah, d.jumlahLangkah + 2);
  const bad = await call("vsai/move", { room, userID: u.userID, petak: "A1", ke: "A8" });
  assert.equal(bad.ok, false); assert.match(bad.data.error, /tidak sah/);
  const other = await usersData.getOrCreate("6281000000002", "Lain");
  const intruder = await call("vsai/move", { room, userID: other.userID, ...mv });
  assert.equal(intruder.ok, false); assert.equal(intruder.status, 403);
  const png = await boardPng(room);
  assert.ok(png && png[0] === 0x89 && png.length > 5000);
  const rs = await call("vsai/resign", { room, userID: u.userID });
  assert.equal(rs.data.selesai, true);
  const again = await call("vsai/move", { room, userID: u.userID, ...mv });
  assert.match(again.data.error, /berakhir/);
});

test("hadiah: sekali bayar, syarat minimum langkah, tanpa hadiah untuk kalah", async () => {
  const u = await usersData.getOrCreate("6281000000003", "Juara");
  const before = (await usersData.get(u.nomor)).money;
  const mk = (extra) => ({ code: "TST001", mode: "ai", difficulty: "hard", white: { name: "Juara", bot: false, userID: u.userID }, black: { name: "Esdeath AI", bot: true }, moves: Array.from({ length: 14 }, (_, i) => ({ ply: i + 1, color: i % 2 ? "b" : "w" })), result: { winner: "w", reason: "checkmate", message: "x" }, ...extra });
  const quick = mk({ code: "TST000", moves: [{ ply: 1, color: "w" }, { ply: 2, color: "b" }] });
  assert.equal(rewardFor(quick, "w"), null, "menang kilat tidak dibayar");
  const win = mk();
  await settleGame(win);
  assert.equal(win.rewards[0].amount, AI_REWARD.hard);
  assert.equal((await usersData.get(u.nomor)).money, before + AI_REWARD.hard);
  const dup = mk(); await settleGame(dup);
  assert.equal((await usersData.get(u.nomor)).money, before + AI_REWARD.hard, "game yang sama tidak membayar dua kali");
  const lose = mk({ code: "TST002", result: { winner: "b", reason: "checkmate", message: "x" } });
  await settleGame(lose);
  assert.equal(lose.rewards.length, 0);
});

test("lawan pemain: dua user berbeda, giliran dijaga, skakmat memberi hadiah", async () => {
  const a = await usersData.getOrCreate("6281000000004", "Aa"), b = await usersData.getOrCreate("6281000000005", "Bb");
  let game = await g.createPlayerGame("Aa", null, a.userID);
  game = await g.joinPlayerGame(game.code, "Bb", b.userID);
  assert.equal(game.status, "active");
  await assert.rejects(() => g.playMove({ code: game.code, userID: b.userID, from: "e7", to: "e5" }), /Belum giliranmu/);
  const seq = [[a, "f2", "f3"], [b, "e7", "e5"], [a, "g2", "g4"], [b, "d8", "h4"]];
  let out;
  for (const [who, from, to] of seq) out = await g.playMove({ code: game.code, userID: who.userID, from, to });
  assert.equal(out.game.status, "finished"); assert.equal(out.game.result.reason, "checkmate");
  assert.equal(out.game.rewards.length, 0, "terlalu singkat untuk hadiah PvP");
});

test("hadiah PvP: menang 10, seri 5, kalah 2.5; AI di bawah 15", async () => {
  const { PVP_WIN, PVP_DRAW, PVP_LOSE } = await import("../core/chess/rewards.js");
  assert.deepEqual([PVP_WIN, PVP_DRAW, PVP_LOSE], [10, 5, 2.5]);
  assert.ok(Math.max(...Object.values(AI_REWARD)) < 15);
  const moves = Array.from({ length: 20 }, (_, i) => ({ color: i % 2 ? "b" : "w" }));
  const mk = (winner) => ({ mode: "player", moves, white: { userID: 1 }, black: { userID: 2 }, result: { winner } });
  assert.equal(rewardFor(mk("w"), "w").amount, 10);
  assert.equal(rewardFor(mk("w"), "b").amount, 2.5);
  assert.equal(rewardFor(mk(null), "w").amount, 5);
  const same = mk("w"); same.black.userID = 1;
  assert.equal(rewardFor(same, "b"), null, "akun sama tidak dibayar");
});
