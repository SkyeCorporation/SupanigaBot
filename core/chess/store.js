/** Penyimpanan sesi catur di SQLite (tabel chess_games). Versi dipakai untuk mendeteksi bentrok simpan. */
import { getDb } from "../database.js";

export function ensureChessTables() {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS chess_games (
      code      TEXT PRIMARY KEY,
      data      TEXT NOT NULL,
      version   INTEGER NOT NULL DEFAULT 1,
      status    TEXT NOT NULL,
      whiteUser INTEGER,
      blackUser INTEGER,
      updatedAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chess_white ON chess_games(whiteUser, updatedAt);
    CREATE INDEX IF NOT EXISTS idx_chess_black ON chess_games(blackUser, updatedAt);
    CREATE TABLE IF NOT EXISTS chess_rewards (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      userID   INTEGER NOT NULL,
      code     TEXT NOT NULL,
      amount   REAL NOT NULL,
      reason   TEXT NOT NULL,
      at       INTEGER NOT NULL,
      UNIQUE (userID, code)
    );
    CREATE INDEX IF NOT EXISTS idx_chess_rewards_user ON chess_rewards(userID, at);
  `);
}

let ready = null;
const db = () => { const d = getDb(); if (ready !== d) { ensureChessTables(); ready = d; } return d; };

const cols = (game) => [game.status, game.white?.userID ?? null, game.black?.userID ?? null, Date.now()];

export async function insertGame(game) {
  db().prepare("INSERT INTO chess_games (code,data,version,status,whiteUser,blackUser,updatedAt) VALUES (?,?,1,?,?,?,?)").run(game.code, JSON.stringify(game), ...cols(game));
}

export async function loadGame(code) {
  const row = db().prepare("SELECT data, version FROM chess_games WHERE code = ?").get(code);
  return row ? { game: JSON.parse(row.data), version: row.version } : null;
}

export async function saveGame(game, version) {
  const res = db().prepare("UPDATE chess_games SET data=?, version=version+1, status=?, whiteUser=?, blackUser=?, updatedAt=? WHERE code=? AND version=?")
    .run(JSON.stringify(game), ...cols(game), game.code, version);
  return res.changes ? "ok" : "conflict";
}

/** Game milik user (sebagai Putih/Hitam), terbaru dulu. */
export function gamesOfUser(userID, limit = 20) {
  return db().prepare("SELECT data FROM chess_games WHERE whiteUser = ? OR blackUser = ? ORDER BY updatedAt DESC LIMIT ?").all(userID, userID, limit).map((r) => JSON.parse(r.data));
}

/** Game aktif/menunggu milik user. */
export function openGamesOfUser(userID) {
  return db().prepare("SELECT data FROM chess_games WHERE (whiteUser = ? OR blackUser = ?) AND status IN ('active','waiting') ORDER BY updatedAt DESC").all(userID, userID).map((r) => JSON.parse(r.data));
}

export function pruneOldGames(maxAgeMs = 14 * 24 * 3600 * 1000) {
  return db().prepare("DELETE FROM chess_games WHERE updatedAt < ?").run(Date.now() - maxAgeMs).changes;
}

export function rewardTotalSince(userID, sinceMs) {
  return db().prepare("SELECT COALESCE(SUM(amount),0) AS s FROM chess_rewards WHERE userID = ? AND at >= ?").get(userID, sinceMs).s;
}

/** Catat hadiah; false bila game ini sudah pernah diberi hadiah ke user tersebut. */
export function recordReward(userID, code, amount, reason) {
  return db().prepare("INSERT OR IGNORE INTO chess_rewards (userID,code,amount,reason,at) VALUES (?,?,?,?,?)").run(userID, code, amount, reason, Date.now()).changes > 0;
}
