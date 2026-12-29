import { Chess } from "./rules.js";

import { DEFAULT_MINUTES, newClock, remainingMs, turnAfter } from "./clock.js";
import { searchBest } from "./localEngine.js";
import { classifyMove, isSacrifice, winPctFor } from "./rating.js";
import {
  BOT_NAME,
  botColor,





} from "./types.js";
import { analyze } from "./analyze.js";
import { insertGame, loadGame, saveGame } from "./store.js";
import { settleGame } from "./rewards.js";
import { emitFinish } from "./notify.js";
import { randomBytes } from "node:crypto";

export class GameError extends Error {
  status ;
  constructor(message , status = 400) {
    super(message);
    this.status = status;
  }
}

const SQUARE = /^[a-h][1-8]$/;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length] ?? "A";
  return out;
}

export function cleanCode(code ) {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

export function cleanName(name ) {
  // eslint-disable-next-line no-control-regex
  const n = (name ?? "").replace(/[\u0000-\u001f]/g, "").trim().replace(/\s+/g, " ").slice(0, 20);
  if (!n) throw new GameError("Nama wajib diisi.");
  return n;
}

function sameName(a , b ) {
  return a.toLowerCase() === b.toLowerCase();
}

export function colorName(c ) {
  return c === "w" ? "Putih" : "Hitam";
}

export function replay(game ) {
  const chess = new Chess();
  for (const m of game.moves) {
    chess.move(
      m.promotion
        ? { from: m.from, to: m.to, promotion: m.promotion }
        : { from: m.from, to: m.to },
    );
  }
  return chess;
}

function depthFor(game ) {
  return game.mode === "ai" && game.difficulty === "champion" ? 15 : 12;
}

async function load(rawCode ) {
  const code = cleanCode(rawCode);
  if (!code) throw new GameError("Kode room wajib diisi.");
  let stored;
  try {
    stored = await loadGame(code);
  } catch (err) {
    console.error(err);
    throw new GameError("Gagal membaca sesi.", 500);
  }
  if (!stored) throw new GameError(`Room ${code} tidak ditemukan.`, 404);
  // Sessions saved before clocks existed have no time limit.
  if (stored.game.clock === undefined) stored.game.clock = null;
  return stored;
}

async function insert(game ) {
  try {
    await insertGame(game);
  } catch (err) {
    console.error(err);
    throw new GameError("Gagal membuat sesi.", 500);
  }
}

async function save(game , version ) {
  game.updatedAt = new Date().toISOString();
  const justFinished = game.status === "finished" && !game.settled;
  if (justFinished) await settleGame(game);
  let outcome;
  try {
    outcome = await saveGame(game, version);
  } catch (err) {
    console.error(err);
    throw new GameError("Gagal menyimpan sesi.", 500);
  }
  if (outcome === "conflict") throw new GameError("Posisi baru saja berubah, coba lagi.", 409);
  if (justFinished) emitFinish(game);
}

function blank(code , mode , minutes ) {
  const now = new Date().toISOString();
  return {
    code,
    mode,
    difficulty: null,
    white: { name: "Putih", bot: false },
    black: null,
    fen: new Chess().fen(),
    moves: [],
    analysis: null,
    clock: newClock(minutes),
    status: "waiting",
    result: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Starts a bot game. The visitor's colour is random unless `side` picks one.
 * `minutes` is the time per side; null plays without a clock.
 */
export async function createAiGame(difficulty, name, side, minutes = DEFAULT_MINUTES, userID = null) {
  const game = blank(newCode(), "ai", minutes);
  game.difficulty = difficulty;
  const human = { name: name?.trim() ? cleanName(name) : "Kamu", bot: false, ...(userID != null ? { userID } : {}) };
  const bot = { name: BOT_NAME, bot: true };
  const humanColor = side ?? (Math.random() < 0.5 ? "w" : "b");
  game.white = humanColor === "w" ? human : bot;
  game.black = humanColor === "w" ? bot : human;
  game.status = "active";
  await insert(game);
  return game;
}

export async function createPlayerGame(name, minutes = DEFAULT_MINUTES, userID = null) {
  const game = blank(newCode(), "player", minutes);
  game.white = { name: cleanName(name), bot: false, ...(userID != null ? { userID } : {}) };
  await insert(game);
  return game;
}

export async function joinPlayerGame(code, rawName, userID = null) {
  const name = cleanName(rawName);
  const { game, version } = await load(code);
  if (game.mode !== "player") throw new GameError("Room ini adalah pertandingan melawan bot.");
  const same = (p) => (userID != null && p.userID != null ? p.userID === userID : sameName(p.name, name));
  if (same(game.white)) return game;
  if (game.black) {
    if (same(game.black)) return game;
    throw new GameError("Room sudah penuh.", 409);
  }
  if (game.status === "finished") throw new GameError("Pertandingan sudah berakhir.");
  game.black = { name, bot: false, ...(userID != null ? { userID } : {}) };
  game.status = "active";
  await save(game, version);
  return game;
}

function playerOf(game , color ) {
  return color === "w" ? game.white : game.black;
}

/**
 * Ends the game when the side to move has no time left at `nowMs`.
 * Returns true when it did, so the caller saves the result.
 */
function flagIfOutOfTime(game , nowMs ) {
  const clock = game.clock;
  if (!clock || game.status !== "active" || !clock.runningSince) return false;
  const loser = turnAfter(game.moves.length);
  if (remainingMs(clock, loser, loser, nowMs) > 0) return false;
  if (loser === "w") clock.whiteMs = 0;
  else clock.blackMs = 0;
  clock.runningSince = null;
  const winner = loser === "w" ? "b" : "w";
  const winnerName = playerOf(game, winner)?.name ?? colorName(winner);
  game.status = "finished";
  game.result = {
    winner,
    winnerName,
    reason: "timeout",
    message: `Waktu ${playerOf(game, loser)?.name ?? colorName(loser)} habis. ${winnerName} (${colorName(winner)}) menang.`,
  };
  return true;
}

/** Takes the time the mover used off their clock, just before their move is played. */
function stopClock(game , mover , nowMs ) {
  const clock = game.clock;
  if (!clock || !clock.runningSince) return;
  const left = remainingMs(clock, mover, mover, nowMs);
  if (mover === "w") clock.whiteMs = left;
  else clock.blackMs = left;
}

/** Starts the next side's time once a move is on the board; the clock stops when the game ends. */
function startClock(game ) {
  if (game.clock) game.clock.runningSince = game.status === "active" ? new Date().toISOString() : null;
}

/** Loads a game and settles a clock that ran out since the last call. */
async function loadSettled(code ) {
  const stored = await load(code);
  if (!flagIfOutOfTime(stored.game, Date.now())) return stored;
  try {
    await save(stored.game, stored.version);
    return { game: stored.game, version: stored.version + 1 };
  } catch (err) {
    // Someone else saved first: their version already has the latest state.
    if (err instanceof GameError && err.status === 409) return load(code);
    throw err;
  }
}

/** Kunci rahasia link (hanya dikirim ke DM pemilik) agar game bot bisa dilanjutkan di web tanpa login. */
export async function ensureLinkKey(code) {
  const { game, version } = await load(code);
  if (game.mode !== "ai") throw new GameError("Link tamu hanya untuk game melawan bot.");
  if (!game.linkKey) { game.linkKey = randomBytes(12).toString("hex"); await save(game, version); }
  return game.linkKey;
}

/** userID pemain manusia di game melawan bot. */
export function aiOwner(game) {
  const human = game.white?.bot ? game.black : game.white;
  return human?.userID ?? null;
}

export async function getGame(code ) {
  return (await loadSettled(code)).game;
}

function finish(game , chess , mover ) {
  game.status = "finished";
  if (chess.isCheckmate()) {
    const winnerName = playerOf(game, mover)?.name ?? colorName(mover);
    game.result = {
      winner: mover,
      winnerName,
      reason: "checkmate",
      message: `Skakmat! ${winnerName} (${colorName(mover)}) menang.`,
    };
    return;
  }
  const why = chess.isStalemate()
    ? "pat"
    : chess.isInsufficientMaterial()
      ? "bidak tidak cukup untuk skakmat"
      : chess.isThreefoldRepetition()
        ? "posisi berulang tiga kali"
        : "aturan 50 langkah";
  game.result = {
    winner: null,
    winnerName: null,
    reason: chess.isStalemate() ? "stalemate" : "draw",
    message: `Remis karena ${why}.`,
  };
}

async function performMove(
  game ,
  chess ,
  from ,
  to ,
  promotion ,
) {
  const mover = chess.turn();
  const before = game.analysis ?? (await analyze(chess.fen(), depthFor(game)));
  const forced = chess.moves().length === 1;
  const piece = chess.get(from );
  let promo = promotion;
  if (piece?.type === "p" && (to[1] === "8" || to[1] === "1")) promo = promo ?? "q";
  else promo = null;

  let mv ;
  try {
    mv = chess.move(promo ? { from, to, promotion: promo } : { from, to });
  } catch {
    throw new GameError(`Langkah tidak sah: ${from.toUpperCase()} ke ${to.toUpperCase()}.`);
  }

  const over = chess.isGameOver();
  let after ;
  let afterPct ;
  if (over) {
    const mate = chess.isCheckmate();
    after = { cp: mate ? null : 0, mate: mate ? (mover === "w" ? 1 : -1) : null, best: null };
    afterPct = mate ? 100 : 50;
  } else {
    after = await analyze(chess.fen(), depthFor(game));
    afterPct = winPctFor(mover, after);
  }

  const uci = mv.from + mv.to + (mv.promotion ?? "");
  const rating = classifyMove({
    before: winPctFor(mover, before),
    after: afterPct,
    isBest: before.best === uci,
    sacrifice: !over && isSacrifice(chess, mv),
    forced,
    checkmate: chess.isCheckmate(),
    previous: game.moves.at(-1)?.rating ?? null,
  });

  const record = {
    ply: game.moves.length + 1,
    color: mover,
    san: mv.san,
    from: mv.from,
    to: mv.to,
    promotion: mv.promotion ?? null,
    rating,
    by: playerOf(game, mover)?.name ?? colorName(mover),
  };
  game.moves.push(record);
  game.fen = chess.fen();
  game.analysis = after;
  if (over) finish(game, chess, mover);
  return record;
}

function pickBotMove(game , chess ) {
  const legal = chess.moves({ verbose: true });
  const fromUci = (uci ) => {
    if (!uci) return null;
    const m = legal.find((l) => l.from + l.to + (l.promotion ?? "") === uci);
    return m ?? null;
  };
  const local = (depth , noise ) => searchBest(chess, depth, noise).move;
  const random = () => legal[Math.floor(Math.random() * legal.length)] ?? null;

  let m = null;
  const roll = Math.random();
  switch (game.difficulty) {
    case "easy":
      m = roll < 0.3 ? random() : local(1, 180);
      break;
    case "normal":
      m = roll < 0.15 ? local(1, 120) : local(2, 40);
      break;
    case "hard":
      m = roll < 0.15 ? local(2, 0) : fromUci(game.analysis?.best);
      break;
    default:
      m = fromUci(game.analysis?.best);
  }
  m = m ?? local(2, 0) ?? random();
  if (!m) throw new GameError("Bot tidak punya langkah.");
  return { from: m.from, to: m.to, promotion: m.promotion ?? null };
}

/** Waktu "berpikir" bot (ms) yang acak per langkah; makin tinggi level makin lama. Sebagian besar langkah singkat. */
const THINK_MS = { easy: [2000, 12000], normal: [3000, 16000], hard: [4000, 22000], champion: [5000, 28000] };
function thinkTime(game, remainingMs) {
  const [lo, hi] = THINK_MS[game.difficulty] || THINK_MS.normal;
  const t = lo + (hi - lo) * Math.random() ** 1.8;
  return Math.round(Math.max(300, Math.min(t, remainingMs * 0.08)));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function botTurn(game , chess ) {
  if (!game.analysis) game.analysis = await analyze(chess.fen(), depthFor(game));
  const pick = pickBotMove(game, chess);
  const mover = chess.turn();
  stopClock(game, mover, Date.now());
  if (game.clock) {
    // Jam bot ikut berjalan: waktu berpikir acak dipotong dari sisa waktunya (tidak sampai kalah sendiri).
    const key = mover === "w" ? "whiteMs" : "blackMs";
    const think = thinkTime(game, game.clock[key]);
    game.clock[key] = Math.max(500, game.clock[key] - think);
  }
  // Jeda nyata singkat agar terasa seperti lawan yang berpikir (dilewati saat tes).
  if (!process.env.NODE_TEST_CONTEXT && !process.env.CHESS_NO_DELAY) await sleep(500 + Math.random() * 1300);
  const record = await performMove(game, chess, pick.from, pick.to, pick.promotion);
  startClock(game);
  return record;
}

function colorOfCaller(game, name, userID = null) {
  if (game.mode === "ai") {
    const mine = botColor(game) === "w" ? "b" : "w";
    const human = mine === "w" ? game.white : game.black;
    // Game milik user tertentu hanya boleh dimainkan pemiliknya.
    if (human?.userID != null && userID !== human.userID) throw new GameError("Kamu bukan pemain di room ini.", 403);
    return mine;
  }
  if (userID != null) {
    if (game.white.userID === userID) return "w";
    if (game.black?.userID === userID) return "b";
    throw new GameError("Kamu bukan pemain di room ini.", 403);
  }
  const n = cleanName(name);
  if (sameName(game.white.name, n)) return "w";
  if (game.black && sameName(game.black.name, n)) return "b";
  throw new GameError(`${n} bukan pemain di room ini.`, 403);
}

function assertActive(game ) {
  if (game.status === "waiting") throw new GameError("Menunggu lawan bergabung.");
  if (game.status === "finished") {
    throw new GameError(`Pertandingan sudah berakhir. ${game.result?.message ?? ""}`.trim());
  }
}

















export async function playMove(input ) {
  const from = input.from.trim().toLowerCase();
  const to = input.to.trim().toLowerCase();
  if (!SQUARE.test(from) || !SQUARE.test(to)) {
    throw new GameError("Petak tidak dikenali. Contoh: petak=E2&ke=E4.");
  }
  const promo = input.promotion?.trim().toLowerCase().charAt(0) || null;
  if (promo && !"qrbn".includes(promo)) throw new GameError("Promosi harus q, r, b atau n.");

  const arrived = Date.now();
  const { game, version } = await loadSettled(input.code);
  assertActive(game);
  const color = colorOfCaller(game, input.name, input.userID ?? null);
  const chess = replay(game);
  if (chess.turn() !== color) throw new GameError("Belum giliranmu.", 409);

  stopClock(game, color, arrived);
  const move = await performMove(game, chess, from, to, promo);
  startClock(game);
  let botMove = null;
  if (input.autoBot && game.mode === "ai" && game.status === "active") {
    botMove = await botTurn(game, chess);
  }
  await save(game, version);
  return { game, move, botMove };
}

/** Plays the bot's move when it is the bot's turn; otherwise returns the game unchanged. */
export async function playBot(code ) {
  const { game, version } = await loadSettled(code);
  if (game.mode !== "ai" || game.status !== "active") return game;
  const chess = replay(game);
  if (chess.turn() !== botColor(game)) return game;
  await botTurn(game, chess);
  await save(game, version);
  return game;
}

export async function resignGame(code, name, userID = null) {
  const { game, version } = await loadSettled(code);
  assertActive(game);
  const color = colorOfCaller(game, name, userID);
  if (game.clock) {
    stopClock(game, turnAfter(game.moves.length), Date.now());
    game.clock.runningSince = null;
  }
  const winner = color === "w" ? "b" : "w";
  const winnerName = playerOf(game, winner)?.name ?? colorName(winner);
  game.status = "finished";
  game.result = {
    winner,
    winnerName,
    reason: "resign",
    message: `${playerOf(game, color)?.name ?? colorName(color)} menyerah. ${winnerName} (${colorName(winner)}) menang.`,
  };
  await save(game, version);
  return game;
}
