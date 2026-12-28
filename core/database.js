/**
 * Database SQL (SQLite via better-sqlite3).
 * File: ./database/supaniga.db — dibuat otomatis.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { openSqlite } from "./sqlite.js";
import { DATABASE_DIR } from "./paths.js";
import { normalizeNumber } from "./number.js";
const requireCjs = createRequire(import.meta.url);
import { applyExp, expToNext, roundMoney, MAX_LEVEL } from "./level.js";

let db = null;

export function initDatabase(file = process.env.DATABASE_FILE || path.join(DATABASE_DIR, "supaniga.db")) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  db = openSqlite(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 8000"); // beberapa proses (Personality Bot) memakai database yang sama
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      userID       INTEGER PRIMARY KEY AUTOINCREMENT,
      nomor        TEXT    NOT NULL UNIQUE,
      nama         TEXT    NOT NULL DEFAULT 'Unknown',
      money        INTEGER NOT NULL DEFAULT 0,
      banned       INTEGER NOT NULL DEFAULT 0,
      bannedReason TEXT,
      createdAt    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS wa_groups (
      gid          INTEGER PRIMARY KEY AUTOINCREMENT,
      groupID      TEXT    NOT NULL UNIQUE,
      groupName    TEXT    NOT NULL DEFAULT 'Unknown',
      regist       INTEGER NOT NULL DEFAULT 0,
      banned       INTEGER NOT NULL DEFAULT 0,
      bannedReason TEXT,
      createdAt    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  // Migrasi: kolom level & EXP untuk database lama.
  const columns = new Set(db.prepare("PRAGMA table_info(users)").all().map((c) => c.name));
  if (!columns.has("level")) db.exec("ALTER TABLE users ADD COLUMN level INTEGER NOT NULL DEFAULT 1");
  if (!columns.has("exp")) db.exec("ALTER TABLE users ADD COLUMN exp INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("dailyClaim")) db.exec("ALTER TABLE users ADD COLUMN dailyClaim TEXT");
  if (!columns.has("task")) db.exec("ALTER TABLE users ADD COLUMN task TEXT");
  if (!columns.has("totalChat")) db.exec("ALTER TABLE users ADD COLUMN totalChat INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("totalCommand")) db.exec("ALTER TABLE users ADD COLUMN totalCommand INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("race")) db.exec("ALTER TABLE users ADD COLUMN race TEXT NOT NULL DEFAULT 'human'");
  if (!columns.has("raceHistory")) db.exec("ALTER TABLE users ADD COLUMN raceHistory TEXT NOT NULL DEFAULT '[\"human\"]'");
  if (!columns.has("achievements")) db.exec("ALTER TABLE users ADD COLUMN achievements TEXT NOT NULL DEFAULT '[]'");
  if (!columns.has("cover")) db.exec("ALTER TABLE users ADD COLUMN cover TEXT");
  if (!columns.has("vanity")) db.exec("ALTER TABLE users ADD COLUMN vanity TEXT");
  if (!columns.has("webPass")) db.exec("ALTER TABLE users ADD COLUMN webPass TEXT");
  if (!columns.has("webLinkedAt")) db.exec("ALTER TABLE users ADD COLUMN webLinkedAt TEXT");
  db.exec("DROP INDEX IF EXISTS idx_users_vanity");
  db.exec("UPDATE users SET vanity = NULL WHERE vanity IS NOT NULL AND rowid NOT IN (SELECT MIN(rowid) FROM users WHERE vanity IS NOT NULL GROUP BY lower(vanity))");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_vanity_ci ON users(lower(vanity)) WHERE vanity IS NOT NULL");
  {
    const gcols = new Set(db.prepare("PRAGMA table_info(wa_groups)").all().map((c) => c.name));
    if (!gcols.has("regBot")) db.exec("ALTER TABLE wa_groups ADD COLUMN regBot TEXT");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS web_sessions (
      tokenHash TEXT PRIMARY KEY,
      userID    INTEGER NOT NULL,
      createdAt INTEGER NOT NULL,
      lastSeen  INTEGER NOT NULL,
      expiresAt INTEGER NOT NULL,
      ip        TEXT,
      ua        TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_web_sessions_user ON web_sessions(userID);
    CREATE TABLE IF NOT EXISTS achievement_defs (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      desc       TEXT NOT NULL DEFAULT '',
      stars      INTEGER NOT NULL DEFAULT 1,
      onlyUserID INTEGER,
      extra      TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS user_achievements (
      userID   INTEGER NOT NULL,
      achId    TEXT    NOT NULL,
      earnedAt TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (userID, achId)
    );
  `);
  migrateAchievements();
  db.exec(`
    CREATE TABLE IF NOT EXISTS personalities (
      id        TEXT PRIMARY KEY,
      name      TEXT NOT NULL,
      persona   TEXT NOT NULL DEFAULT '',
      wa        INTEGER NOT NULL DEFAULT 0,
      fb        INTEGER NOT NULL DEFAULT 0,
      builtin   INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT OR IGNORE INTO personalities (id, name, builtin, wa, fb) VALUES ('michelle', 'Michelle', 1, 1, 1);
  `);
  if (!columns.has("equippedAch")) db.exec("ALTER TABLE users ADD COLUMN equippedAch TEXT");
  if (!columns.has("skCd")) db.exec("ALTER TABLE users ADD COLUMN skCd INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("gswCd")) db.exec("ALTER TABLE users ADD COLUMN gswCd INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("mrCd")) db.exec("ALTER TABLE users ADD COLUMN mrCd INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("gameGrp")) db.exec("ALTER TABLE users ADD COLUMN gameGrp TEXT");
  if (!columns.has("dmThread")) db.exec("ALTER TABLE users ADD COLUMN dmThread TEXT");
  if (!columns.has("warns")) db.exec("ALTER TABLE users ADD COLUMN warns INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("warnLog")) db.exec("ALTER TABLE users ADD COLUMN warnLog TEXT NOT NULL DEFAULT '[]'");
  if (!columns.has("boost")) db.exec("ALTER TABLE users ADD COLUMN boost INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("cardBorder")) db.exec("ALTER TABLE users ADD COLUMN cardBorder TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS arkn_inv (
      nomor   TEXT NOT NULL,
      cardId  TEXT NOT NULL,
      charId  TEXT,
      name    TEXT NOT NULL,
      star    INTEGER NOT NULL DEFAULT 1,
      type    TEXT,
      price   REAL NOT NULL DEFAULT 0,
      image   TEXT,
      qty     INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (nomor, cardId)
    );
    CREATE TABLE IF NOT EXISTS shop_listings (
      id        TEXT PRIMARY KEY,
      seller    TEXT NOT NULL,
      itemType  TEXT NOT NULL,
      cardId    TEXT NOT NULL,
      charId    TEXT,
      name      TEXT NOT NULL,
      star      INTEGER NOT NULL DEFAULT 1,
      kind      TEXT,
      worth     REAL NOT NULL DEFAULT 0,
      image     TEXT,
      askPrice  REAL NOT NULL DEFAULT 0,
      status    TEXT NOT NULL DEFAULT 'open',
      buyer     TEXT,
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      soldAt    TEXT
    );
    CREATE TABLE IF NOT EXISTS shop_bids (
      id        TEXT PRIMARY KEY,
      listingId TEXT NOT NULL,
      buyer     TEXT NOT NULL,
      price     REAL NOT NULL DEFAULT 0,
      pct       REAL NOT NULL DEFAULT 0,
      tax       REAL NOT NULL DEFAULT 0,
      fee       REAL NOT NULL DEFAULT 0,
      total     REAL NOT NULL DEFAULT 0,
      sellerOk  INTEGER NOT NULL DEFAULT 0,
      buyerOk   INTEGER NOT NULL DEFAULT 0,
      status    TEXT NOT NULL DEFAULT 'pending',
      createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS redeem_claims (
      code      TEXT NOT NULL,
      nomor     TEXT NOT NULL,
      claimedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (code, nomor)
    );
    CREATE TABLE IF NOT EXISTS gi_inv (
      nomor   TEXT NOT NULL,
      cardId  TEXT NOT NULL,
      charId  TEXT,
      name    TEXT NOT NULL,
      star    INTEGER NOT NULL DEFAULT 1,
      type    TEXT,
      price   REAL NOT NULL DEFAULT 0,
      image   TEXT,
      qty     INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (nomor, cardId)
    );
    CREATE TABLE IF NOT EXISTS ba_inv (
      nomor   TEXT NOT NULL,
      cardId  TEXT NOT NULL,
      charId  TEXT,
      name    TEXT NOT NULL,
      star    INTEGER NOT NULL DEFAULT 1,
      type    TEXT,
      price   REAL NOT NULL DEFAULT 0,
      image   TEXT,
      qty     INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (nomor, cardId)
    );
    CREATE TABLE IF NOT EXISTS gfl_inv (
      nomor   TEXT NOT NULL,
      cardId  TEXT NOT NULL,
      charId  TEXT,
      name    TEXT NOT NULL,
      star    INTEGER NOT NULL DEFAULT 1,
      type    TEXT,
      price   REAL NOT NULL DEFAULT 0,
      image   TEXT,
      qty     INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (nomor, cardId)
    );
    CREATE TABLE IF NOT EXISTS gbf_inv (
      nomor   TEXT NOT NULL,
      cardId  TEXT NOT NULL,
      charId  TEXT,
      name    TEXT NOT NULL,
      star    INTEGER NOT NULL DEFAULT 1,
      type    TEXT,
      price   REAL NOT NULL DEFAULT 0,
      image   TEXT,
      qty     INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (nomor, cardId)
    );
    CREATE TABLE IF NOT EXISTS csgo_inv (
      nomor   TEXT NOT NULL,
      cardId  TEXT NOT NULL,
      charId  TEXT,
      name    TEXT NOT NULL,
      star    INTEGER NOT NULL DEFAULT 1,
      type    TEXT,
      price   REAL NOT NULL DEFAULT 0,
      image   TEXT,
      qty     INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (nomor, cardId)
    );
    CREATE TABLE IF NOT EXISTS stock_pos (
      nomor   TEXT NOT NULL,
      symbol  TEXT NOT NULL,
      name    TEXT,
      qty     REAL NOT NULL DEFAULT 0,
      cost    REAL NOT NULL DEFAULT 0,
      updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (nomor, symbol)
    );
    CREATE TABLE IF NOT EXISTS game_stats (
      nomor TEXT NOT NULL,
      stat  TEXT NOT NULL,
      value REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (nomor, stat)
    );
    CREATE TABLE IF NOT EXISTS stock_stat (
      nomor    TEXT PRIMARY KEY,
      realized REAL NOT NULL DEFAULT 0,
      trades   INTEGER NOT NULL DEFAULT 0,
      wins     INTEGER NOT NULL DEFAULT 0,
      losses   INTEGER NOT NULL DEFAULT 0
    );
  `);
  {
    const cols = new Set(db.prepare("PRAGMA table_info(arkn_inv)").all().map((c) => c.name));
    if (!cols.has("locked")) db.exec("ALTER TABLE arkn_inv ADD COLUMN locked INTEGER NOT NULL DEFAULT 0");
    const scols = new Set(db.prepare("PRAGMA table_info(stock_stat)").all().map((c) => c.name));
    if (!scols.has("style")) db.exec("ALTER TABLE stock_stat ADD COLUMN style TEXT NOT NULL DEFAULT 'candle'");
    const gcols = new Set(db.prepare("PRAGMA table_info(gi_inv)").all().map((c) => c.name));
    if (!gcols.has("locked")) db.exec("ALTER TABLE gi_inv ADD COLUMN locked INTEGER NOT NULL DEFAULT 0");
    for (const t of ["ba_inv", "gfl_inv", "gbf_inv", "csgo_inv"]) {
      const tc = new Set(db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name));
      if (!tc.has("locked")) db.exec(`ALTER TABLE ${t} ADD COLUMN locked INTEGER NOT NULL DEFAULT 0`);
    }
  }
  return db;
}

/** Pindahkan achievement dari JSON (berkas katalog + kolom users.achievements) ke tabel SQLite. Aman diulang. */
function migrateAchievements() {
  const ach = requireCjs("../cmds/lib/achStore.cjs");
  const hasCol = db.prepare("PRAGMA table_info(users)").all().some((c) => c.name === "achievements");
  const ins = db.prepare("INSERT OR IGNORE INTO achievement_defs (id,name,desc,stars,onlyUserID,extra) VALUES (?,?,?,?,?,?)");
  const seed = db.prepare("SELECT COUNT(*) AS n FROM achievement_defs").get().n === 0 ? ach.seedData() : {};
  db.transaction(() => {
    for (const [id, d] of Object.entries(seed)) {
      const { id: _i, name, desc, stars, onlyUserID, ...rest } = d || {};
      ins.run(String(id), String(name || id), String(desc || ""), Number(stars) || 1, onlyUserID ?? null, JSON.stringify(rest));
    }
    if (hasCol) {
      const give = db.prepare("INSERT OR IGNORE INTO user_achievements (userID, achId) VALUES (?, ?)");
      for (const r of db.prepare("SELECT userID, achievements FROM users WHERE achievements IS NOT NULL AND achievements NOT IN ('', '[]')").all()) {
        let list = []; try { list = JSON.parse(r.achievements); } catch { /* abaikan */ }
        for (const id of Array.isArray(list) ? list : []) give.run(r.userID, String(id));
        db.prepare("UPDATE users SET achievements='[]' WHERE userID=?").run(r.userID);
      }
    }
  })();
  const rowToDef = (r) => ({ ...JSON.parse(r.extra || "{}"), id: r.id, name: r.name, desc: r.desc, stars: r.stars, ...(r.onlyUserID != null ? { onlyUserID: r.onlyUserID } : {}) });
  ach.setProvider({
    all: () => Object.fromEntries(db.prepare("SELECT * FROM achievement_defs ORDER BY id").all().map((r) => [r.id, rowToDef(r)])),
    upsert: (d) => {
      const { id, name, desc, stars, onlyUserID, ...rest } = d;
      db.prepare("INSERT INTO achievement_defs (id,name,desc,stars,onlyUserID,extra) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, desc=excluded.desc, stars=excluded.stars, onlyUserID=excluded.onlyUserID, extra=excluded.extra")
        .run(String(id), String(name), String(desc || ""), Number(stars) || 1, onlyUserID ?? null, JSON.stringify(rest));
    },
  });
}

export function getDb() {
  if (!db) throw new Error("Database belum diinisialisasi");
  return db;
}

/* ---------- bentuk data ---------- */

function toUser(row) {
  if (!row) return null;
  return {
    nomor: row.nomor,
    nama: row.nama,
    userID: row.userID,
    money: roundMoney(row.money),
    level: row.level ?? 1,
    exp: row.exp ?? 0,
    expToNext: expToNext(row.level ?? 1),
    status: { banned: !!row.banned, bannedReason: row.bannedReason || null },
    warns: Number(row.warns) || 0,
    warnLog: safeJsonArray(row.warnLog, []),
    task: row.task || null,
    totalChat: Number(row.totalChat) || 0,
    totalCommand: Number(row.totalCommand) || 0,
    race: row.race || "human",
    raceHistory: safeJsonArray(row.raceHistory, ["human"]),
    achievements: getDb().prepare("SELECT achId FROM user_achievements WHERE userID = ? ORDER BY rowid").all(row.userID).map((r) => r.achId),
    equippedAch: row.equippedAch || null,
    cardBorder: row.cardBorder || null,
    boost: row.boost === 1,
    avatar: row.avatar || null,
    vanity: row.vanity || null,
    createdAt: row.createdAt,
  };
}

function safeJsonArray(value, fallback = []) {
  try {
    if (!value) return fallback.slice();
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : fallback.slice();
  } catch {
    return fallback.slice();
  }
}

function toGroup(row) {
  if (!row) return null;
  return {
    groupID: row.groupID,
    groupName: row.groupName,
    gid: row.gid,
    // regBot: bot (Personality) yang meregistrasi grup ini; data lama tanpa regBot milik Michelle.
    status: { regist: !!row.regist, regBot: row.regist ? (row.regBot || "michelle") : null, banned: !!row.banned, bannedReason: row.bannedReason || null },
    createdAt: row.createdAt,
  };
}

/* ---------- usersData ---------- */

const INV_TABLES = ["arkn_inv", "gi_inv", "ba_inv", "gfl_inv", "gbf_inv", "csgo_inv", "stock_pos", "stock_stat", "shop_listings", "shop_bids"];
const tableExists = (name) => !!getDb().prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);

export const usersData = {
  /** Hapus SEMUA data user (akun, saldo, level, exp, achievement, avatar, inventory gacha) dan reset hitungan ID. Data grup tidak disentuh. */
  async resetAll() {
    const database = getDb();
    let removed = 0;
    database.transaction(() => {
      removed = database.prepare("SELECT COUNT(*) AS n FROM users").get().n;
      for (const t of INV_TABLES) if (tableExists(t)) database.prepare(`DELETE FROM ${t}`).run();
      if (tableExists("redeem_claims")) database.prepare("DELETE FROM redeem_claims").run();
      database.prepare("DELETE FROM users").run();
      database.prepare("DELETE FROM sqlite_sequence WHERE name='users'").run();
    })();
    return { users: removed };
  },
  async get(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return null;
    return toUser(getDb().prepare("SELECT * FROM users WHERE nomor = ?").get(n));
  },
  /** Cari user lewat ID bot (angka) atau vanity (huruf, tanpa membedakan besar kecil; awalan @ atau # diabaikan). */
  async getByID(ref) {
    const text = String(ref ?? "").trim().replace(/^[@#]/, "");
    if (/^\d+$/.test(text)) return toUser(getDb().prepare("SELECT * FROM users WHERE userID = ?").get(Number(text)));
    if (/^[A-Za-z0-9]{2,16}$/.test(text)) return toUser(getDb().prepare("SELECT * FROM users WHERE lower(vanity) = lower(?)").get(text));
    return null;
  },
  /** Hash password login dashboard (scrypt) atau null bila belum ditautkan. Tidak pernah dikirim ke klien. */
  webPassHash(userID) {
    return getDb().prepare("SELECT webPass FROM users WHERE userID = ?").get(Number(userID))?.webPass || null;
  },
  setWebPass(userID, hash) {
    getDb().prepare("UPDATE users SET webPass = ?, webLinkedAt = CURRENT_TIMESTAMP WHERE userID = ?").run(hash, Number(userID));
  },
  async create(nomor, nama = "Unknown") {
    const n = normalizeNumber(nomor);
    if (!n) throw new Error("Nomor tidak valid");
    getDb().prepare("INSERT OR IGNORE INTO users (nomor, nama) VALUES (?, ?)").run(n, nama || "Unknown");
    return this.get(n);
  },
  async getOrCreate(nomor, nama) {
    return (await this.get(nomor)) || this.create(nomor, nama);
  },
  /** Update sebagian data: { nama, money, status: { banned, bannedReason } } */
  async set(nomor, data = {}) {
    const n = normalizeNumber(nomor);
    const current = await this.getOrCreate(n);
    const next = {
      nama: data.nama ?? current.nama,
      money: roundMoney(data.money ?? current.money),
      banned: data.status?.banned ?? current.status.banned,
      bannedReason: data.status?.bannedReason !== undefined ? data.status.bannedReason : current.status.bannedReason,
    };
    getDb()
      .prepare(
        "UPDATE users SET nama=?, money=?, banned=?, bannedReason=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?",
      )
      .run(next.nama, next.money, next.banned ? 1 : 0, next.bannedReason || null, n);
    return this.get(n);
  },
  async setTask(nomor, taskName) {
    const n = normalizeNumber(nomor);
    if (!n) throw new Error("Nomor tidak valid");
    await this.getOrCreate(n);
    const task = taskName ? String(taskName).slice(0, 120) : null;
    getDb().prepare("UPDATE users SET task=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(task, n);
    return this.get(n);
  },
  async clearTask(nomor) {
    return this.setTask(nomor, null);
  },
  async incTotalChat(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return null;
    await this.getOrCreate(n);
    getDb().prepare("UPDATE users SET totalChat = totalChat + 1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(n);
    return this.get(n);
  },
  async incTotalCommand(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return null;
    await this.getOrCreate(n);
    getDb().prepare("UPDATE users SET totalCommand = totalCommand + 1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(n);
    return this.get(n);
  },
  async setRace(nomor, raceId, history) {
    const n = normalizeNumber(nomor);
    if (!n) throw new Error("Nomor tidak valid");
    await this.getOrCreate(n);
    const hist = Array.isArray(history) ? history : [raceId || "human"];
    getDb()
      .prepare("UPDATE users SET race=?, raceHistory=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?")
      .run(String(raceId || "human"), JSON.stringify(hist), n);
    return this.get(n);
  },
  async addAchievement(nomor, achId) {
    const n = normalizeNumber(nomor);
    if (!n) return null;
    const u = await this.getOrCreate(n);
    const res = getDb().prepare("INSERT OR IGNORE INTO user_achievements (userID, achId) VALUES (?, ?)").run(u.userID, String(achId));
    if (!res.changes) return { user: u, added: false };
    getDb().prepare("UPDATE users SET updatedAt=CURRENT_TIMESTAMP WHERE userID=?").run(u.userID);
    return { user: await this.get(n), added: true };
  },
  /** Potong saldo lalu simpan kartu Arknights ke inventory dalam satu transaksi. */
  async arknBuy(nomor, cards, cost) {
    const u = await this.getOrCreate(nomor);
    const database = getDb();
    const value = roundMoney(cost);
    const run = database.transaction(() => {
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(value, u.nomor, value);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      const up = database.prepare(`INSERT INTO arkn_inv (nomor, cardId, charId, name, star, type, price, image, qty) VALUES (?,?,?,?,?,?,?,?,1)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`);
      for (const c of cards) up.run(u.nomor, String(c.id), c.charId || null, c.name, Number(c.star) || 1, c.type || null, Number(c.price) || 0, c.image || null);
    });
    run();
    this.bumpStat(u.nomor, "gacha", cards.length);
    return this.get(u.nomor);
  },
  async arknInventory(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return [];
    return getDb().prepare("SELECT * FROM arkn_inv WHERE nomor=? AND qty>0 ORDER BY star DESC, rowid ASC").all(n);
  },
  /** Jual 1 kartu: kurangi qty (hapus baris saat habis), tambah saldo sesuai harga. */
  async arknSell(nomor, cardId) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    let sold = null;
    const run = database.transaction(() => {
      const row = database.prepare("SELECT * FROM arkn_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?)").get(n, String(cardId));
      if (!row || row.qty < 1) throw Object.assign(new Error("Kartu tidak ada di inventory."), { code: "NOT_OWNED" });
      if (row.locked) throw Object.assign(new Error("Kartu terkunci."), { code: "LOCKED", card: row });
      if (row.qty > 1) database.prepare("UPDATE arkn_inv SET qty=qty-1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(n, row.cardId);
      else database.prepare("DELETE FROM arkn_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
      database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(roundMoney(row.price), n);
      sold = row;
    });
    run();
    return { card: sold, user: await this.get(n), left: Math.max(0, sold.qty - 1) };
  },

  /** Kunci/buka kunci kartu (kartu terkunci tidak bisa dijual). Mengembalikan baris kartu atau null. */
  async arknSetLock(nomor, cardId, locked) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const row = database.prepare("SELECT * FROM arkn_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId));
    if (!row) return null;
    database.prepare("UPDATE arkn_inv SET locked=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(locked ? 1 : 0, n, row.cardId);
    return { ...row, locked: locked ? 1 : 0 };
  },
  async arknCard(nomor, cardId) {
    const n = normalizeNumber(nomor);
    return getDb().prepare("SELECT * FROM arkn_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId)) || null;
  },
  /** Jual banyak sekaligus. entries: [{id, count}] jual 'count' lembar per ID. Kartu terkunci/tidak dimiliki dilewati. */
  async arknSellMany(nomor, entries) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const result = { sold: [], locked: [], missing: [], total: 0 };
    const run = database.transaction(() => {
      for (const { id, count } of entries) {
        const row = database.prepare("SELECT * FROM arkn_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(id));
        if (!row) { result.missing.push(String(id)); continue; }
        if (row.locked) { result.locked.push(row); continue; }
        const take = Math.min(row.qty, Math.max(1, count || 1));
        if (take >= row.qty) database.prepare("DELETE FROM arkn_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
        else database.prepare("UPDATE arkn_inv SET qty=qty-?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(take, n, row.cardId);
        const gain = roundMoney(row.price * take);
        database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(gain, n);
        result.total = roundMoney(result.total + gain);
        result.sold.push({ ...row, took: take, gain });
      }
    });
    run();
    return { ...result, user: await this.get(n) };
  },
  /** Jual semua kartu (semua lembar) dengan jumlah bintang tertentu, kecuali yang terkunci. */
  async arknSellByStars(nomor, stars) {
    const n = normalizeNumber(nomor);
    const rows = getDb().prepare(`SELECT * FROM arkn_inv WHERE nomor=? AND qty>0 AND locked=0 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const lockedRows = getDb().prepare(`SELECT * FROM arkn_inv WHERE nomor=? AND qty>0 AND locked=1 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const res = await this.arknSellMany(n, rows.map((r) => ({ id: r.cardId, count: r.qty })));
    return { ...res, locked: lockedRows };
  },

  /** Potong saldo lalu simpan kartu Genshin ke inventory dalam satu transaksi. */
  async giBuy(nomor, cards, cost) {
    const u = await this.getOrCreate(nomor);
    const database = getDb();
    const value = roundMoney(cost);
    const run = database.transaction(() => {
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(value, u.nomor, value);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      const up = database.prepare(`INSERT INTO gi_inv (nomor, cardId, charId, name, star, type, price, image, qty) VALUES (?,?,?,?,?,?,?,?,1)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`);
      for (const c of cards) up.run(u.nomor, String(c.id), c.charId || null, c.name, Number(c.star) || 1, c.type || null, Number(c.price) || 0, c.image || null);
    });
    run();
    this.bumpStat(u.nomor, "gacha", cards.length);
    return this.get(u.nomor);
  },
  async giInventory(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return [];
    return getDb().prepare("SELECT * FROM gi_inv WHERE nomor=? AND qty>0 ORDER BY star DESC, rowid ASC").all(n);
  },
  /** Jual 1 kartu: kurangi qty (hapus baris saat habis), tambah saldo sesuai harga. */
  async giSell(nomor, cardId) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    let sold = null;
    const run = database.transaction(() => {
      const row = database.prepare("SELECT * FROM gi_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?)").get(n, String(cardId));
      if (!row || row.qty < 1) throw Object.assign(new Error("Kartu tidak ada di inventory."), { code: "NOT_OWNED" });
      if (row.locked) throw Object.assign(new Error("Kartu terkunci."), { code: "LOCKED", card: row });
      if (row.qty > 1) database.prepare("UPDATE gi_inv SET qty=qty-1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(n, row.cardId);
      else database.prepare("DELETE FROM gi_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
      database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(roundMoney(row.price), n);
      sold = row;
    });
    run();
    return { card: sold, user: await this.get(n), left: Math.max(0, sold.qty - 1) };
  },

  /** Kunci/buka kunci kartu (kartu terkunci tidak bisa dijual). Mengembalikan baris kartu atau null. */
  async giSetLock(nomor, cardId, locked) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const row = database.prepare("SELECT * FROM gi_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId));
    if (!row) return null;
    database.prepare("UPDATE gi_inv SET locked=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(locked ? 1 : 0, n, row.cardId);
    return { ...row, locked: locked ? 1 : 0 };
  },
  async giCard(nomor, cardId) {
    const n = normalizeNumber(nomor);
    return getDb().prepare("SELECT * FROM gi_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId)) || null;
  },
  /** Jual banyak sekaligus. entries: [{id, count}] jual 'count' lembar per ID. Kartu terkunci/tidak dimiliki dilewati. */
  async giSellMany(nomor, entries) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const result = { sold: [], locked: [], missing: [], total: 0 };
    const run = database.transaction(() => {
      for (const { id, count } of entries) {
        const row = database.prepare("SELECT * FROM gi_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(id));
        if (!row) { result.missing.push(String(id)); continue; }
        if (row.locked) { result.locked.push(row); continue; }
        const take = Math.min(row.qty, Math.max(1, count || 1));
        if (take >= row.qty) database.prepare("DELETE FROM gi_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
        else database.prepare("UPDATE gi_inv SET qty=qty-?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(take, n, row.cardId);
        const gain = roundMoney(row.price * take);
        database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(gain, n);
        result.total = roundMoney(result.total + gain);
        result.sold.push({ ...row, took: take, gain });
      }
    });
    run();
    return { ...result, user: await this.get(n) };
  },
  /** Jual semua kartu (semua lembar) dengan jumlah bintang tertentu, kecuali yang terkunci. */
  async giSellByStars(nomor, stars) {
    const n = normalizeNumber(nomor);
    const rows = getDb().prepare(`SELECT * FROM gi_inv WHERE nomor=? AND qty>0 AND locked=0 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const lockedRows = getDb().prepare(`SELECT * FROM gi_inv WHERE nomor=? AND qty>0 AND locked=1 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const res = await this.giSellMany(n, rows.map((r) => ({ id: r.cardId, count: r.qty })));
    return { ...res, locked: lockedRows };
  },
  /** Potong saldo lalu simpan kartu Blue Archive ke inventory dalam satu transaksi. */
  async baBuy(nomor, cards, cost) {
    const u = await this.getOrCreate(nomor);
    const database = getDb();
    const value = roundMoney(cost);
    const run = database.transaction(() => {
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(value, u.nomor, value);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      const up = database.prepare(`INSERT INTO ba_inv (nomor, cardId, charId, name, star, type, price, image, qty) VALUES (?,?,?,?,?,?,?,?,1)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`);
      for (const c of cards) up.run(u.nomor, String(c.id), c.charId || null, c.name, Number(c.star) || 1, c.type || null, Number(c.price) || 0, c.image || null);
    });
    run();
    this.bumpStat(u.nomor, "gacha", cards.length);
    return this.get(u.nomor);
  },
  /**
   * Merge Blue Archive (atomik): biaya dipotong, lalu sukses = 3 kartu bahan jadi 1 kartu hasil, gagal = 3 kartu menyusut jadi 1 kartu.
   * `result` = baris kartu hasil {cardId, star, price}; dikunci otomatis bila baru dibuat agar tidak ikut sellall.
   */
  async baMerge(nomor, cardId, { fee, success, result }) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    let row = null;
    const run = database.transaction(() => {
      row = database.prepare("SELECT * FROM ba_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId));
      if (!row) throw Object.assign(new Error("Kartu tidak ada di inventory."), { code: "NOT_OWNED" });
      if (row.qty < 3) throw Object.assign(new Error("Butuh 3 kartu yang sama persis."), { code: "NEED_THREE", card: row });
      const value = roundMoney(fee);
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(value, n, value);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      const take = success ? 3 : 2; // gagal: 3 kartu menjadi 1 kartu
      if (row.qty > take) database.prepare("UPDATE ba_inv SET qty=qty-?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(take, n, row.cardId);
      else database.prepare("DELETE FROM ba_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
      if (success) {
        database.prepare(`INSERT INTO ba_inv (nomor, cardId, charId, name, star, type, price, image, qty, locked) VALUES (?,?,?,?,?,?,?,?,1,1)
          ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`)
          .run(n, result.cardId, row.charId || null, row.name, result.star, row.type || null, result.price, row.image || null);
      }
    });
    run();
    return { card: row, user: await this.get(n) };
  },
  async baInventory(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return [];
    return getDb().prepare("SELECT * FROM ba_inv WHERE nomor=? AND qty>0 ORDER BY star DESC, rowid ASC").all(n);
  },
  /** Jual 1 kartu: kurangi qty (hapus baris saat habis), tambah saldo sesuai harga. */
  async baSell(nomor, cardId) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    let sold = null;
    const run = database.transaction(() => {
      const row = database.prepare("SELECT * FROM ba_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?)").get(n, String(cardId));
      if (!row || row.qty < 1) throw Object.assign(new Error("Kartu tidak ada di inventory."), { code: "NOT_OWNED" });
      if (row.locked) throw Object.assign(new Error("Kartu terkunci."), { code: "LOCKED", card: row });
      if (row.qty > 1) database.prepare("UPDATE ba_inv SET qty=qty-1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(n, row.cardId);
      else database.prepare("DELETE FROM ba_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
      database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(roundMoney(row.price), n);
      sold = row;
    });
    run();
    return { card: sold, user: await this.get(n), left: Math.max(0, sold.qty - 1) };
  },

  /** Kunci/buka kunci kartu (kartu terkunci tidak bisa dijual). Mengembalikan baris kartu atau null. */
  async baSetLock(nomor, cardId, locked) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const row = database.prepare("SELECT * FROM ba_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId));
    if (!row) return null;
    database.prepare("UPDATE ba_inv SET locked=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(locked ? 1 : 0, n, row.cardId);
    return { ...row, locked: locked ? 1 : 0 };
  },
  async baCard(nomor, cardId) {
    const n = normalizeNumber(nomor);
    return getDb().prepare("SELECT * FROM ba_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId)) || null;
  },
  /** Jual banyak sekaligus. entries: [{id, count}] jual 'count' lembar per ID. Kartu terkunci/tidak dimiliki dilewati. */
  async baSellMany(nomor, entries) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const result = { sold: [], locked: [], missing: [], total: 0 };
    const run = database.transaction(() => {
      for (const { id, count } of entries) {
        const row = database.prepare("SELECT * FROM ba_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(id));
        if (!row) { result.missing.push(String(id)); continue; }
        if (row.locked) { result.locked.push(row); continue; }
        const take = Math.min(row.qty, Math.max(1, count || 1));
        if (take >= row.qty) database.prepare("DELETE FROM ba_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
        else database.prepare("UPDATE ba_inv SET qty=qty-?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(take, n, row.cardId);
        const gain = roundMoney(row.price * take);
        database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(gain, n);
        result.total = roundMoney(result.total + gain);
        result.sold.push({ ...row, took: take, gain });
      }
    });
    run();
    return { ...result, user: await this.get(n) };
  },
  /** Jual semua kartu (semua lembar) dengan jumlah bintang tertentu, kecuali yang terkunci. */
  async baSellByStars(nomor, stars) {
    const n = normalizeNumber(nomor);
    const rows = getDb().prepare(`SELECT * FROM ba_inv WHERE nomor=? AND qty>0 AND locked=0 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const lockedRows = getDb().prepare(`SELECT * FROM ba_inv WHERE nomor=? AND qty>0 AND locked=1 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const res = await this.baSellMany(n, rows.map((r) => ({ id: r.cardId, count: r.qty })));
    return { ...res, locked: lockedRows };
  },
  /** Potong saldo lalu simpan kartu Girls Frontline ke inventory dalam satu transaksi. */
  async gflBuy(nomor, cards, cost) {
    const u = await this.getOrCreate(nomor);
    const database = getDb();
    const value = roundMoney(cost);
    const run = database.transaction(() => {
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(value, u.nomor, value);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      const up = database.prepare(`INSERT INTO gfl_inv (nomor, cardId, charId, name, star, type, price, image, qty) VALUES (?,?,?,?,?,?,?,?,1)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`);
      for (const c of cards) up.run(u.nomor, String(c.id), c.charId || null, c.name, Number(c.star) || 1, c.type || null, Number(c.price) || 0, c.image || null);
    });
    run();
    this.bumpStat(u.nomor, "gacha", cards.length);
    return this.get(u.nomor);
  },
  async gflInventory(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return [];
    return getDb().prepare("SELECT * FROM gfl_inv WHERE nomor=? AND qty>0 ORDER BY star DESC, rowid ASC").all(n);
  },
  /** Jual 1 kartu: kurangi qty (hapus baris saat habis), tambah saldo sesuai harga. */
  async gflSell(nomor, cardId) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    let sold = null;
    const run = database.transaction(() => {
      const row = database.prepare("SELECT * FROM gfl_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?)").get(n, String(cardId));
      if (!row || row.qty < 1) throw Object.assign(new Error("Kartu tidak ada di inventory."), { code: "NOT_OWNED" });
      if (row.locked) throw Object.assign(new Error("Kartu terkunci."), { code: "LOCKED", card: row });
      if (row.qty > 1) database.prepare("UPDATE gfl_inv SET qty=qty-1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(n, row.cardId);
      else database.prepare("DELETE FROM gfl_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
      database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(roundMoney(row.price), n);
      sold = row;
    });
    run();
    return { card: sold, user: await this.get(n), left: Math.max(0, sold.qty - 1) };
  },

  /** Kunci/buka kunci kartu (kartu terkunci tidak bisa dijual). Mengembalikan baris kartu atau null. */
  async gflSetLock(nomor, cardId, locked) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const row = database.prepare("SELECT * FROM gfl_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId));
    if (!row) return null;
    database.prepare("UPDATE gfl_inv SET locked=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(locked ? 1 : 0, n, row.cardId);
    return { ...row, locked: locked ? 1 : 0 };
  },
  async gflCard(nomor, cardId) {
    const n = normalizeNumber(nomor);
    return getDb().prepare("SELECT * FROM gfl_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId)) || null;
  },
  /** Jual banyak sekaligus. entries: [{id, count}] jual 'count' lembar per ID. Kartu terkunci/tidak dimiliki dilewati. */
  async gflSellMany(nomor, entries) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const result = { sold: [], locked: [], missing: [], total: 0 };
    const run = database.transaction(() => {
      for (const { id, count } of entries) {
        const row = database.prepare("SELECT * FROM gfl_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(id));
        if (!row) { result.missing.push(String(id)); continue; }
        if (row.locked) { result.locked.push(row); continue; }
        const take = Math.min(row.qty, Math.max(1, count || 1));
        if (take >= row.qty) database.prepare("DELETE FROM gfl_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
        else database.prepare("UPDATE gfl_inv SET qty=qty-?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(take, n, row.cardId);
        const gain = roundMoney(row.price * take);
        database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(gain, n);
        result.total = roundMoney(result.total + gain);
        result.sold.push({ ...row, took: take, gain });
      }
    });
    run();
    return { ...result, user: await this.get(n) };
  },
  /** Jual semua kartu (semua lembar) dengan jumlah bintang tertentu, kecuali yang terkunci. */
  async gflSellByStars(nomor, stars) {
    const n = normalizeNumber(nomor);
    const rows = getDb().prepare(`SELECT * FROM gfl_inv WHERE nomor=? AND qty>0 AND locked=0 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const lockedRows = getDb().prepare(`SELECT * FROM gfl_inv WHERE nomor=? AND qty>0 AND locked=1 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const res = await this.gflSellMany(n, rows.map((r) => ({ id: r.cardId, count: r.qty })));
    return { ...res, locked: lockedRows };
  },
  /** Potong saldo lalu simpan kartu Granblue Fantasy ke inventory dalam satu transaksi. */
  async gbfBuy(nomor, cards, cost) {
    const u = await this.getOrCreate(nomor);
    const database = getDb();
    const value = roundMoney(cost);
    const run = database.transaction(() => {
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(value, u.nomor, value);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      const up = database.prepare(`INSERT INTO gbf_inv (nomor, cardId, charId, name, star, type, price, image, qty) VALUES (?,?,?,?,?,?,?,?,1)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`);
      for (const c of cards) up.run(u.nomor, String(c.id), c.charId || null, c.name, Number(c.star) || 1, c.type || null, Number(c.price) || 0, c.image || null);
    });
    run();
    this.bumpStat(u.nomor, "gacha", cards.length);
    return this.get(u.nomor);
  },
  async gbfInventory(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return [];
    return getDb().prepare("SELECT * FROM gbf_inv WHERE nomor=? AND qty>0 ORDER BY star DESC, rowid ASC").all(n);
  },
  /** Jual 1 kartu: kurangi qty (hapus baris saat habis), tambah saldo sesuai harga. */
  async gbfSell(nomor, cardId) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    let sold = null;
    const run = database.transaction(() => {
      const row = database.prepare("SELECT * FROM gbf_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?)").get(n, String(cardId));
      if (!row || row.qty < 1) throw Object.assign(new Error("Kartu tidak ada di inventory."), { code: "NOT_OWNED" });
      if (row.locked) throw Object.assign(new Error("Kartu terkunci."), { code: "LOCKED", card: row });
      if (row.qty > 1) database.prepare("UPDATE gbf_inv SET qty=qty-1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(n, row.cardId);
      else database.prepare("DELETE FROM gbf_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
      database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(roundMoney(row.price), n);
      sold = row;
    });
    run();
    return { card: sold, user: await this.get(n), left: Math.max(0, sold.qty - 1) };
  },

  /** Kunci/buka kunci kartu (kartu terkunci tidak bisa dijual). Mengembalikan baris kartu atau null. */
  async gbfSetLock(nomor, cardId, locked) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const row = database.prepare("SELECT * FROM gbf_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId));
    if (!row) return null;
    database.prepare("UPDATE gbf_inv SET locked=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(locked ? 1 : 0, n, row.cardId);
    return { ...row, locked: locked ? 1 : 0 };
  },
  async gbfCard(nomor, cardId) {
    const n = normalizeNumber(nomor);
    return getDb().prepare("SELECT * FROM gbf_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId)) || null;
  },
  /** Jual banyak sekaligus. entries: [{id, count}] jual 'count' lembar per ID. Kartu terkunci/tidak dimiliki dilewati. */
  async gbfSellMany(nomor, entries) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const result = { sold: [], locked: [], missing: [], total: 0 };
    const run = database.transaction(() => {
      for (const { id, count } of entries) {
        const row = database.prepare("SELECT * FROM gbf_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(id));
        if (!row) { result.missing.push(String(id)); continue; }
        if (row.locked) { result.locked.push(row); continue; }
        const take = Math.min(row.qty, Math.max(1, count || 1));
        if (take >= row.qty) database.prepare("DELETE FROM gbf_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
        else database.prepare("UPDATE gbf_inv SET qty=qty-?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(take, n, row.cardId);
        const gain = roundMoney(row.price * take);
        database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(gain, n);
        result.total = roundMoney(result.total + gain);
        result.sold.push({ ...row, took: take, gain });
      }
    });
    run();
    return { ...result, user: await this.get(n) };
  },
  /** Jual semua kartu (semua lembar) dengan jumlah bintang tertentu, kecuali yang terkunci. */
  async gbfSellByStars(nomor, stars) {
    const n = normalizeNumber(nomor);
    const rows = getDb().prepare(`SELECT * FROM gbf_inv WHERE nomor=? AND qty>0 AND locked=0 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const lockedRows = getDb().prepare(`SELECT * FROM gbf_inv WHERE nomor=? AND qty>0 AND locked=1 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const res = await this.gbfSellMany(n, rows.map((r) => ({ id: r.cardId, count: r.qty })));
    return { ...res, locked: lockedRows };
  },
  /** Beli aset: potong saldo `cost`, tambah posisi (qty, total modal). Atomik. */
  async stockBuy(nomor, symbol, name, qty, cost) {
    const u = await this.getOrCreate(nomor);
    const database = getDb();
    const value = roundMoney(cost);
    const sym = String(symbol).toUpperCase();
    database.transaction(() => {
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(value, u.nomor, value);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      database.prepare(`INSERT INTO stock_pos (nomor, symbol, name, qty, cost) VALUES (?,?,?,?,?)
        ON CONFLICT(nomor, symbol) DO UPDATE SET qty = qty + excluded.qty, cost = cost + excluded.cost, name = COALESCE(excluded.name, name), updatedAt=CURRENT_TIMESTAMP`).run(u.nomor, sym, name || null, qty, value);
    })();
    return this.get(u.nomor);
  },
  /** Jual aset sebanyak qty dengan nilai `proceeds`. Modal dikurangi proporsional, hasil masuk saldo, laba/rugi tercatat. */
  async stockSell(nomor, symbol, qty, proceeds) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const sym = String(symbol).toUpperCase();
    const gain = roundMoney(proceeds);
    let result;
    database.transaction(() => {
      const row = database.prepare("SELECT * FROM stock_pos WHERE nomor=? AND symbol=?").get(n, sym);
      if (!row || row.qty <= 0) throw Object.assign(new Error("Posisi tidak ada."), { code: "NO_POSITION" });
      if (qty > row.qty + 1e-9) throw Object.assign(new Error("Jumlah melebihi kepemilikan."), { code: "NOT_ENOUGH", have: row.qty });
      const all = qty >= row.qty - 1e-9;
      const take = all ? row.qty : qty;
      const costPart = all ? row.cost : row.cost * (take / row.qty);
      const pl = roundMoney(gain - costPart);
      if (all) database.prepare("DELETE FROM stock_pos WHERE nomor=? AND symbol=?").run(n, sym);
      else database.prepare("UPDATE stock_pos SET qty=qty-?, cost=cost-?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND symbol=?").run(take, costPart, n, sym);
      database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(gain, n);
      database.prepare(`INSERT INTO stock_stat (nomor, realized, trades, wins, losses) VALUES (?,?,1,?,?)
        ON CONFLICT(nomor) DO UPDATE SET realized=ROUND(realized + excluded.realized, 2), trades=trades+1, wins=wins+excluded.wins, losses=losses+excluded.losses`).run(n, pl, pl > 0 ? 1 : 0, pl < 0 ? 1 : 0);
      result = { symbol: sym, qty: take, proceeds: gain, cost: roundMoney(costPart), pl, closed: all };
    })();
    result.user = await this.get(n);
    return result;
  },
  async stockPositions(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return [];
    return getDb().prepare("SELECT * FROM stock_pos WHERE nomor=? AND qty>0 ORDER BY cost DESC").all(n);
  },
  async stockStat(nomor) {
    const n = normalizeNumber(nomor);
    return (n && getDb().prepare("SELECT * FROM stock_stat WHERE nomor=?").get(n)) || { nomor: n, realized: 0, trades: 0, wins: 0, losses: 0, style: "candle" };
  },
  /** Tampilan grafik pilihan user: "candle" (candlestick) atau "graph" (garis). */
  async stockSetStyle(nomor, style) {
    const n = normalizeNumber(nomor);
    const st = style === "graph" ? "graph" : "candle";
    getDb().prepare("INSERT INTO stock_stat (nomor, style) VALUES (?, ?) ON CONFLICT(nomor) DO UPDATE SET style=excluded.style").run(n, st);
    return st;
  },
  async csgoBuy(nomor, cards, cost) {
    const u = await this.getOrCreate(nomor);
    const database = getDb();
    const value = roundMoney(cost);
    const run = database.transaction(() => {
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(value, u.nomor, value);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      const up = database.prepare(`INSERT INTO csgo_inv (nomor, cardId, charId, name, star, type, price, image, qty) VALUES (?,?,?,?,?,?,?,?,1)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`);
      for (const c of cards) up.run(u.nomor, String(c.id), c.charId || null, c.name, Number(c.star) || 1, c.type || null, Number(c.price) || 0, c.image || null);
    });
    run();
    this.bumpStat(u.nomor, "gacha", cards.length);
    return this.get(u.nomor);
  },
  async csgoInventory(nomor) {
    const n = normalizeNumber(nomor);
    if (!n) return [];
    return getDb().prepare("SELECT * FROM csgo_inv WHERE nomor=? AND qty>0 ORDER BY star DESC, rowid ASC").all(n);
  },
  /** Jual 1 kartu: kurangi qty (hapus baris saat habis), tambah saldo sesuai harga. */
  async csgoSell(nomor, cardId) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    let sold = null;
    const run = database.transaction(() => {
      const row = database.prepare("SELECT * FROM csgo_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?)").get(n, String(cardId));
      if (!row || row.qty < 1) throw Object.assign(new Error("Kartu tidak ada di inventory."), { code: "NOT_OWNED" });
      if (row.locked) throw Object.assign(new Error("Kartu terkunci."), { code: "LOCKED", card: row });
      if (row.qty > 1) database.prepare("UPDATE csgo_inv SET qty=qty-1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(n, row.cardId);
      else database.prepare("DELETE FROM csgo_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
      database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(roundMoney(row.price), n);
      sold = row;
    });
    run();
    return { card: sold, user: await this.get(n), left: Math.max(0, sold.qty - 1) };
  },

  /** Kunci/buka kunci kartu (kartu terkunci tidak bisa dijual). Mengembalikan baris kartu atau null. */
  async csgoSetLock(nomor, cardId, locked) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const row = database.prepare("SELECT * FROM csgo_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId));
    if (!row) return null;
    database.prepare("UPDATE csgo_inv SET locked=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(locked ? 1 : 0, n, row.cardId);
    return { ...row, locked: locked ? 1 : 0 };
  },
  async csgoCard(nomor, cardId) {
    const n = normalizeNumber(nomor);
    return getDb().prepare("SELECT * FROM csgo_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(cardId)) || null;
  },
  /** Jual banyak sekaligus. entries: [{id, count}] jual 'count' lembar per ID. Kartu terkunci/tidak dimiliki dilewati. */
  async csgoSellMany(nomor, entries) {
    const n = normalizeNumber(nomor);
    const database = getDb();
    const result = { sold: [], locked: [], missing: [], total: 0 };
    const run = database.transaction(() => {
      for (const { id, count } of entries) {
        const row = database.prepare("SELECT * FROM csgo_inv WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0").get(n, String(id));
        if (!row) { result.missing.push(String(id)); continue; }
        if (row.locked) { result.locked.push(row); continue; }
        const take = Math.min(row.qty, Math.max(1, count || 1));
        if (take >= row.qty) database.prepare("DELETE FROM csgo_inv WHERE nomor=? AND cardId=?").run(n, row.cardId);
        else database.prepare("UPDATE csgo_inv SET qty=qty-?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?").run(take, n, row.cardId);
        const gain = roundMoney(row.price * take);
        database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(gain, n);
        result.total = roundMoney(result.total + gain);
        result.sold.push({ ...row, took: take, gain });
      }
    });
    run();
    return { ...result, user: await this.get(n) };
  },
  /** Jual semua kartu (semua lembar) dengan jumlah bintang tertentu, kecuali yang terkunci. */
  async csgoSellByStars(nomor, stars) {
    const n = normalizeNumber(nomor);
    const rows = getDb().prepare(`SELECT * FROM csgo_inv WHERE nomor=? AND qty>0 AND locked=0 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const lockedRows = getDb().prepare(`SELECT * FROM csgo_inv WHERE nomor=? AND qty>0 AND locked=1 AND star IN (${stars.map(() => "?").join(",") || "NULL"})`).all(n, ...stars);
    const res = await this.csgoSellMany(n, rows.map((r) => ({ id: r.cardId, count: r.qty })));
    return { ...res, locked: lockedRows };
  },

  /** Hari klaim daily terakhir (YYYY-MM-DD) atau null. */
  async lastDaily(nomor) {
    const n = normalizeNumber(nomor);
    return getDb().prepare("SELECT dailyClaim FROM users WHERE nomor=?").get(n)?.dailyClaim || null;
  },
  /** Klaim daily atomik: true bila hari ini belum diklaim (lalu hadiah ditambahkan), false bila sudah. */
  async claimDaily(nomor, dayKey, { money = 0, exp = 0 } = {}) {
    const u = await this.getOrCreate(nomor);
    const r = getDb().prepare("UPDATE users SET dailyClaim=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND (dailyClaim IS NULL OR dailyClaim<>?)").run(dayKey, u.nomor, dayKey);
    if (!r.changes) return null;
    if (money) await this.addMoney(u.nomor, money);
    let leveledUp = 0;
    if (exp) leveledUp = (await this.addExp(u.nomor, exp)).leveledUp;
    return { user: await this.get(u.nomor), leveledUp };
  },
  /** Tukar dua item gacha antar dua user dalam satu transaksi. type: "arkn" | "gi". */
  async tradeSwap(a, b, fees = {}) {
    const TBL = { arkn: "arkn_inv", gi: "gi_inv", ba: "ba_inv", gfl: "gfl_inv", gbf: "gbf_inv", csgo: "csgo_inv" };
    const database = getDb();
    const na = normalizeNumber(a.nomor), nb = normalizeNumber(b.nomor);
    const take = (side, nomor) => {
      const t = TBL[side.type];
      if (!t) throw Object.assign(new Error("Jenis item tidak valid."), { code: "BAD_TYPE" });
      const row = database.prepare(`SELECT * FROM ${t} WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0`).get(nomor, String(side.cardId));
      if (!row) throw Object.assign(new Error("Item tidak dimiliki."), { code: "NOT_OWNED", nomor, side });
      if (row.locked) throw Object.assign(new Error("Item terkunci."), { code: "LOCKED", nomor, side, row });
      return { t, row };
    };
    const give = ({ t, row }, from) => {
      if (row.qty > 1) database.prepare(`UPDATE ${t} SET qty=qty-1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?`).run(from, row.cardId);
      else database.prepare(`DELETE FROM ${t} WHERE nomor=? AND cardId=?`).run(from, row.cardId);
    };
    const receive = ({ t, row }, to) => {
      database.prepare(`INSERT INTO ${t} (nomor, cardId, charId, name, star, type, price, image, qty, locked) VALUES (?,?,?,?,?,?,?,?,1,0)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`).run(to, row.cardId, row.charId, row.name, row.star, row.type, row.price, row.image);
    };
    let out;
    const pay = (nomor, fee) => {
      const v = roundMoney(fee || 0);
      if (v <= 0) return;
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(v, nomor, v);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS", nomor });
    };
    database.transaction(() => {
      const ra = take(a, na), rb = take(b, nb);
      pay(na, fees.a); pay(nb, fees.b);
      give(ra, na); give(rb, nb);
      receive(ra, nb); receive(rb, na);
      out = { a: ra.row, b: rb.row };
    })();
    return out;
  },

  /* ---------- Shop (market antar user) ---------- */
  _shopId(table) {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const database = getDb();
    for (let i = 0; i < 50; i++) {
      let id = "";
      for (let k = 0; k < 5; k++) id += A[Math.floor(Math.random() * A.length)];
      if (!database.prepare(`SELECT 1 FROM ${table} WHERE id=?`).get(id)) return id;
    }
    throw new Error("Gagal membuat ID unik.");
  },
  /** Pasang item untuk dijual: 1 lembar diambil dari inventory (escrow) dan disimpan di listing. */
  async shopCreate(nomor, type, cardId, askPrice, maxActive = 15) {
    const TBL = { arkn: "arkn_inv", gi: "gi_inv", ba: "ba_inv", gfl: "gfl_inv", gbf: "gbf_inv", csgo: "csgo_inv" };
    const t = TBL[type];
    if (!t) throw Object.assign(new Error("Jenis item tidak valid."), { code: "BAD_TYPE" });
    const n = normalizeNumber(nomor);
    const database = getDb();
    let id;
    database.transaction(() => {
      const active = database.prepare("SELECT COUNT(*) AS c FROM shop_listings WHERE seller=? AND status='open'").get(n).c;
      if (active >= maxActive) throw Object.assign(new Error("Batas listing tercapai."), { code: "LIMIT", max: maxActive });
      const row = database.prepare(`SELECT * FROM ${t} WHERE nomor=? AND UPPER(cardId)=UPPER(?) AND qty>0`).get(n, String(cardId));
      if (!row) throw Object.assign(new Error("Item tidak dimiliki."), { code: "NOT_OWNED" });
      if (row.locked) throw Object.assign(new Error("Item terkunci."), { code: "LOCKED", row });
      if (row.qty > 1) database.prepare(`UPDATE ${t} SET qty=qty-1, updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND cardId=?`).run(n, row.cardId);
      else database.prepare(`DELETE FROM ${t} WHERE nomor=? AND cardId=?`).run(n, row.cardId);
      id = this._shopId("shop_listings");
      const ask = roundMoney(askPrice != null && askPrice > 0 ? askPrice : row.price);
      database.prepare("INSERT INTO shop_listings (id, seller, itemType, cardId, charId, name, star, kind, worth, image, askPrice) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
        .run(id, n, type, row.cardId, row.charId, row.name, row.star, row.type, row.price, row.image, ask);
    })();
    return this.shopGet(id);
  },
  async shopGet(id) {
    return getDb().prepare("SELECT * FROM shop_listings WHERE UPPER(id)=UPPER(?)").get(String(id || "")) || null;
  },
  async shopPage(page = 1, size = 6) {
    const database = getDb();
    const total = database.prepare("SELECT COUNT(*) AS c FROM shop_listings WHERE status='open'").get().c;
    const pages = Math.max(1, Math.ceil(total / size));
    const pg = Math.min(Math.max(1, Math.floor(page) || 1), pages);
    const rows = database.prepare("SELECT * FROM shop_listings WHERE status='open' ORDER BY createdAt DESC, rowid DESC LIMIT ? OFFSET ?").all(size, (pg - 1) * size);
    return { rows, total, pages, page: pg };
  },
  /** Item kembali ke penjual; semua penawaran terbuka dibatalkan. */
  async shopCancel(id, nomor, { force = false } = {}) {
    const TBL = { arkn: "arkn_inv", gi: "gi_inv", ba: "ba_inv", gfl: "gfl_inv", gbf: "gbf_inv", csgo: "csgo_inv" };
    const database = getDb();
    const n = normalizeNumber(nomor);
    let listing;
    database.transaction(() => {
      listing = database.prepare("SELECT * FROM shop_listings WHERE UPPER(id)=UPPER(?)").get(String(id));
      if (!listing || listing.status !== "open") throw Object.assign(new Error("Listing tidak aktif."), { code: "NOT_FOUND" });
      if (listing.seller !== n && !force) throw Object.assign(new Error("Bukan penjual."), { code: "NOT_SELLER" });
      const t = TBL[listing.itemType];
      database.prepare(`INSERT INTO ${t} (nomor, cardId, charId, name, star, type, price, image, qty, locked) VALUES (?,?,?,?,?,?,?,?,1,0)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`).run(listing.seller, listing.cardId, listing.charId, listing.name, listing.star, listing.kind, listing.worth, listing.image);
      database.prepare("UPDATE shop_listings SET status='cancelled' WHERE id=?").run(listing.id);
      database.prepare("UPDATE shop_bids SET status='cancelled' WHERE listingId=? AND status='pending'").run(listing.id);
    })();
    return listing;
  },
  async shopBidCreate(listingId, buyer, quote) {
    const database = getDb();
    const b = normalizeNumber(buyer);
    let id, dup = null;
    database.transaction(() => {
      const l = database.prepare("SELECT * FROM shop_listings WHERE UPPER(id)=UPPER(?)").get(String(listingId));
      if (!l || l.status !== "open") throw Object.assign(new Error("Listing tidak aktif."), { code: "NOT_FOUND" });
      if (l.seller === b) throw Object.assign(new Error("Tidak bisa membeli barang sendiri."), { code: "SELF" });
      dup = database.prepare("SELECT * FROM shop_bids WHERE listingId=? AND buyer=? AND status='pending'").get(l.id, b);
      if (dup) return;
      id = this._shopId("shop_bids");
      database.prepare("INSERT INTO shop_bids (id, listingId, buyer, price, pct, tax, fee, total) VALUES (?,?,?,?,?,?,?,?)")
        .run(id, l.id, b, l.askPrice, quote.pct, quote.tax, quote.fee, quote.total);
    })();
    if (dup) throw Object.assign(new Error("Penawaran sudah ada."), { code: "DUP", bid: dup });
    return this.shopBid(id);
  },
  async shopBid(id) {
    return getDb().prepare("SELECT * FROM shop_bids WHERE UPPER(id)=UPPER(?)").get(String(id || "")) || null;
  },
  async shopBidsFor(listingId) {
    return getDb().prepare("SELECT * FROM shop_bids WHERE listingId=? AND status='pending' ORDER BY createdAt ASC").all(listingId);
  },
  /** Hitung ulang total (pajak mengikuti saldo pembeli saat penjual setuju) dan tandai persetujuan penjual. */
  async shopBidSellerOk(id, quote) {
    getDb().prepare("UPDATE shop_bids SET sellerOk=1, pct=?, tax=?, fee=?, total=? WHERE UPPER(id)=UPPER(?) AND status='pending'").run(quote.pct, quote.tax, quote.fee, quote.total, String(id));
    return this.shopBid(id);
  },
  async shopBidBuyerOk(id) {
    getDb().prepare("UPDATE shop_bids SET buyerOk=1 WHERE UPPER(id)=UPPER(?) AND status='pending'").run(String(id));
    return this.shopBid(id);
  },
  async shopBidReject(id) {
    getDb().prepare("UPDATE shop_bids SET status='rejected' WHERE UPPER(id)=UPPER(?) AND status='pending'").run(String(id));
  },
  /** Eksekusi transaksi setelah kedua pihak konfirmasi: potong pembeli (harga+pajak+biaya admin), bayar penjual, pindah item. */
  async shopExecute(bidId) {
    const TBL = { arkn: "arkn_inv", gi: "gi_inv", ba: "ba_inv", gfl: "gfl_inv", gbf: "gbf_inv", csgo: "csgo_inv" };
    const database = getDb();
    let out;
    database.transaction(() => {
      const bid = database.prepare("SELECT * FROM shop_bids WHERE UPPER(id)=UPPER(?)").get(String(bidId));
      if (!bid || bid.status !== "pending" || !bid.sellerOk || !bid.buyerOk) throw Object.assign(new Error("Transaksi belum siap."), { code: "NOT_READY" });
      const l = database.prepare("SELECT * FROM shop_listings WHERE id=?").get(bid.listingId);
      if (!l || l.status !== "open") throw Object.assign(new Error("Listing tidak aktif."), { code: "NOT_FOUND" });
      const total = roundMoney(bid.total);
      const r = database.prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?").run(total, bid.buyer, total);
      if (!r.changes) throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
      database.prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(roundMoney(bid.price), l.seller);
      const t = TBL[l.itemType];
      database.prepare(`INSERT INTO ${t} (nomor, cardId, charId, name, star, type, price, image, qty, locked) VALUES (?,?,?,?,?,?,?,?,1,0)
        ON CONFLICT(nomor, cardId) DO UPDATE SET qty = qty + 1, updatedAt=CURRENT_TIMESTAMP`).run(bid.buyer, l.cardId, l.charId, l.name, l.star, l.kind, l.worth, l.image);
      database.prepare("UPDATE shop_listings SET status='sold', buyer=?, soldAt=CURRENT_TIMESTAMP WHERE id=?").run(bid.buyer, l.id);
      database.prepare("UPDATE shop_bids SET status='done' WHERE id=?").run(bid.id);
      database.prepare("UPDATE shop_bids SET status='cancelled' WHERE listingId=? AND status='pending'").run(l.id);
      out = { bid: { ...bid, status: "done" }, listing: { ...l, status: "sold", buyer: bid.buyer } };
    })();
    return out;
  },

  /** Klaim kode redeem atomik. Hasil: { status: "ok"|"used"|"full", user?, leveledUp?, claimed } */
  async redeemClaim(code, nomor, { limit = 0, money = 0, exp = 0 } = {}) {
    const database = getDb();
    const u = await this.getOrCreate(nomor);
    const key = String(code).toLowerCase();
    let status = "ok", claimed = 0;
    database.transaction(() => {
      if (database.prepare("SELECT 1 FROM redeem_claims WHERE code=? AND nomor=?").get(key, u.nomor)) { status = "used"; return; }
      claimed = database.prepare("SELECT COUNT(*) AS n FROM redeem_claims WHERE code=?").get(key).n;
      if (limit > 0 && claimed >= limit) { status = "full"; return; }
      database.prepare("INSERT INTO redeem_claims (code, nomor) VALUES (?,?)").run(key, u.nomor);
      claimed += 1;
    })();
    if (status !== "ok") return { status, claimed };
    if (money) await this.addMoney(u.nomor, money);
    let leveledUp = 0;
    if (exp) leveledUp = (await this.addExp(u.nomor, exp)).leveledUp;
    return { status, claimed, leveledUp, user: await this.get(u.nomor) };
  },

  /** Waktu (ms epoch) cooldown Guest Word berakhir; 0 bila tidak ada. */
  async gswCooldown(nomor) {
    const n = normalizeNumber(nomor);
    return Number(getDb().prepare("SELECT gswCd FROM users WHERE nomor=?").get(n)?.gswCd) || 0;
  },
  async setGswCooldown(nomor, untilMs) {
    const n = normalizeNumber(nomor);
    getDb().prepare("UPDATE users SET gswCd=? WHERE nomor=?").run(Math.floor(untilMs) || 0, n);
  },
  /** Cooldown Shiritori (ms epoch). */
  async skCooldown(nomor) {
    return Number(getDb().prepare("SELECT skCd FROM users WHERE nomor=?").get(normalizeNumber(nomor))?.skCd) || 0;
  },
  async setSkCooldown(nomor, untilMs) {
    getDb().prepare("UPDATE users SET skCd=? WHERE nomor=?").run(Math.floor(untilMs) || 0, normalizeNumber(nomor));
  },
  /** Cooldown Math Random (ms epoch). */
  async mrCooldown(nomor) {
    return Number(getDb().prepare("SELECT mrCd FROM users WHERE nomor=?").get(normalizeNumber(nomor))?.mrCd) || 0;
  },
  async setMrCooldown(nomor, untilMs) {
    getDb().prepare("UPDATE users SET mrCd=? WHERE nomor=?").run(Math.floor(untilMs) || 0, normalizeNumber(nomor));
  },
  /** Grup terakhir tempat user memakai game kata/matematika (tujuan hasil akhir). */
  async gameGroup(nomor) {
    return getDb().prepare("SELECT gameGrp FROM users WHERE nomor=?").get(normalizeNumber(nomor))?.gameGrp || null;
  },
  /** ID thread DM asli user di Facebook (dicatat saat user chat pribadi ke bot). */
  async dmThread(nomor) {
    return getDb().prepare("SELECT dmThread FROM users WHERE nomor=?").get(normalizeNumber(nomor))?.dmThread || null;
  },
  async setDmThread(nomor, threadID) {
    getDb().prepare("UPDATE users SET dmThread=? WHERE nomor=? AND IFNULL(dmThread,'') <> ?").run(String(threadID), normalizeNumber(nomor), String(threadID));
  },
  async setGameGroup(nomor, jid) {
    getDb().prepare("UPDATE users SET gameGrp=? WHERE nomor=?").run(jid || null, normalizeNumber(nomor));
  },
  /** Atur flag boost user (true -> API gacha dipanggil dengan boost=true). */
  async setBoost(nomor, value) {
    const n = normalizeNumber(nomor);
    if (!n) throw new Error("Nomor tidak valid");
    await this.getOrCreate(n);
    getDb().prepare("UPDATE users SET boost=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(value ? 1 : 0, n);
    return this.get(n);
  },
  async setBorder(nomor, borderId) {
    const n = normalizeNumber(nomor);
    if (!n) throw new Error("Nomor tidak valid");
    await this.getOrCreate(n);
    getDb().prepare("UPDATE users SET cardBorder=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(borderId || null, n);
    return this.get(n);
  },
  async setEquippedAch(nomor, achId) {
    const n = normalizeNumber(nomor);
    if (!n) throw new Error("Nomor tidak valid");
    const u = await this.getOrCreate(n);
    if (achId && !(u.achievements || []).includes(String(achId))) {
      const err = new Error("Achievement belum dimiliki");
      err.code = "ACH_NOT_OWNED";
      throw err;
    }
    getDb().prepare("UPDATE users SET equippedAch=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(achId || null, n);
    return this.get(n);
  },

  async addMoney(nomor, amount) {
    const u = await this.getOrCreate(nomor);
    getDb().prepare("UPDATE users SET money=ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=?")
      .run(roundMoney(amount), u.nomor);
    return this.get(u.nomor);
  },
  async subtractMoney(nomor, amount) {
    const value = roundMoney(amount);
    if (!Number.isFinite(Number(amount)) || value < 0) {
      throw Object.assign(new Error("Harga tidak valid."), { code: "INVALID_AMOUNT" });
    }
    const u = await this.getOrCreate(nomor);
    const result = getDb().prepare("UPDATE users SET money=ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor=? AND ROUND(money, 2) >= ?")
      .run(value, u.nomor, value);
    if (!result.changes) {
      throw Object.assign(new Error("Saldo tidak mencukupi."), { code: "INSUFFICIENT_FUNDS" });
    }
    return this.get(u.nomor);
  },
  /** Tambah EXP; mengembalikan { user, leveledUp } (leveledUp = jumlah kenaikan level). */
  async addExp(nomor, amount) {
    const u = await this.getOrCreate(nomor);
    const next = applyExp(u.level, u.exp, amount);
    getDb()
      .prepare("UPDATE users SET level=?, exp=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?")
      .run(next.level, next.exp, u.nomor);
    return { user: await this.get(u.nomor), leveledUp: next.leveledUp };
  },
  /** Atur EXP level saat ini; kelebihan dari batas level naik level otomatis (level tidak pernah turun). */
  async setExp(nomor, exp) {
    const u = await this.getOrCreate(nomor);
    const next = applyExp(u.level, 0, Math.max(0, Math.trunc(Number(exp) || 0)));
    getDb().prepare("UPDATE users SET level=?, exp=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(next.level, next.exp, u.nomor);
    return { user: await this.get(u.nomor), leveledUp: next.leveledUp };
  },
  /** Atur level secara langsung (EXP direset ke 0). */
  async setLevel(nomor, level) {
    const u = await this.getOrCreate(nomor);
    const value = Math.min(MAX_LEVEL, Math.max(1, Math.trunc(Number(level) || 1)));
    getDb().prepare("UPDATE users SET level=?, exp=0, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(value, u.nomor);
    return this.get(u.nomor);
  },
  /**
   * Transfer uang antar user secara atomik.
   * Error (properti `code`): INVALID_AMOUNT, SELF_TRANSFER, SENDER_NOT_FOUND, TARGET_NOT_FOUND, INSUFFICIENT_FUNDS.
   */
  async transfer(fromNomor, toNomor, amount, fee = 0) {
    const feeValue = roundMoney(Math.max(0, Number(fee) || 0));
    const value = Number(amount);
    const fail = (code, message) => Object.assign(new Error(message), { code });
    if (!Number.isSafeInteger(value) || value <= 0) throw fail("INVALID_AMOUNT", "Jumlah harus bilangan bulat lebih dari 0.");
    const from = normalizeNumber(fromNomor);
    const to = normalizeNumber(toNomor);
    if (!from) throw fail("SENDER_NOT_FOUND", "Pengirim tidak ditemukan.");
    if (!to) throw fail("TARGET_NOT_FOUND", "Penerima tidak ditemukan.");
    if (from === to) throw fail("SELF_TRANSFER", "Tidak dapat mengirim uang ke diri sendiri.");
    const database = getDb();
    const run = database.transaction(() => {
      const sender = database.prepare("SELECT * FROM users WHERE nomor = ?").get(from);
      const target = database.prepare("SELECT * FROM users WHERE nomor = ?").get(to);
      if (!sender) throw fail("SENDER_NOT_FOUND", "Pengirim tidak ditemukan.");
      if (!target) throw fail("TARGET_NOT_FOUND", "Penerima tidak ditemukan.");
      if (roundMoney(sender.money) < roundMoney(value + feeValue)) throw fail("INSUFFICIENT_FUNDS", "Saldo tidak mencukupi.");
      database.prepare("UPDATE users SET money = ROUND(money - ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor = ?").run(roundMoney(value + feeValue), from);
      database.prepare("UPDATE users SET money = ROUND(money + ?, 2), updatedAt=CURRENT_TIMESTAMP WHERE nomor = ?").run(value, to);
    });
    run();
    return { from: await this.get(from), to: await this.get(to) };
  },
  async ban(nomor, reason = null) {
    return this.set(nomor, { status: { banned: true, bannedReason: reason } });
  },
  async unban(nomor) {
    const n = normalizeNumber(nomor);
    await this.getOrCreate(n);
    getDb().prepare("UPDATE users SET warns=0, warnLog='[]' WHERE nomor=?").run(n);
    return this.set(n, { status: { banned: false, bannedReason: null } });
  },
  /** Tambah 1 warn. Pada warn ke-`limit` user otomatis dibanned. Hasil: { user, warns, banned, limit } */
  async warn(nomor, reason, by = null, limit = 3) {
    const n = normalizeNumber(nomor);
    if (!n) throw new Error("Nomor tidak valid");
    await this.getOrCreate(n);
    const database = getDb();
    const row = database.prepare("SELECT warns, warnLog FROM users WHERE nomor=?").get(n);
    const log = safeJsonArray(row?.warnLog, []);
    log.push({ reason: String(reason || "").slice(0, 200), by: by || null, at: new Date().toISOString() });
    const warns = (Number(row?.warns) || 0) + 1;
    database.prepare("UPDATE users SET warns=?, warnLog=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(warns, JSON.stringify(log.slice(-10)), n);
    let banned = false;
    if (warns >= limit) {
      await this.ban(n, `Mencapai ${limit} warn. Warn terakhir: ${String(reason || "-").slice(0, 120)}`);
      banned = true;
    }
    return { user: await this.get(n), warns, banned, limit };
  },
  /** Kurangi 1 warn (min 0). */
  async unwarn(nomor) {
    const n = normalizeNumber(nomor);
    await this.getOrCreate(n);
    const database = getDb();
    const row = database.prepare("SELECT warns, warnLog FROM users WHERE nomor=?").get(n);
    const log = safeJsonArray(row?.warnLog, []);
    log.pop();
    database.prepare("UPDATE users SET warns=?, warnLog=?, updatedAt=CURRENT_TIMESTAMP WHERE nomor=?").run(Math.max(0, (Number(row?.warns) || 0) - 1), JSON.stringify(log), n);
    return this.get(n);
  },
  /** Tambah counter statistik game (sinkron, aman dipanggil di mana saja). */
  bumpStat(nomor, stat, amount = 1) {
    const n = normalizeNumber(nomor);
    if (!n || !stat) return;
    getDb().prepare("INSERT INTO game_stats (nomor, stat, value) VALUES (?,?,?) ON CONFLICT(nomor, stat) DO UPDATE SET value = value + excluded.value").run(n, String(stat), Number(amount) || 0);
  },
  /** Simpan rekor tertinggi statistik game. */
  maxStat(nomor, stat, value) {
    const n = normalizeNumber(nomor);
    if (!n || !stat) return;
    getDb().prepare("INSERT INTO game_stats (nomor, stat, value) VALUES (?,?,?) ON CONFLICT(nomor, stat) DO UPDATE SET value = MAX(value, excluded.value)").run(n, String(stat), Number(value) || 0);
  },
  /** Baca satu counter statistik game (0 bila belum ada). */
  getStat(nomor, stat) {
    const n = normalizeNumber(nomor);
    if (!n) return 0;
    const row = getDb().prepare("SELECT value FROM game_stats WHERE nomor = ? AND stat = ?").get(n, String(stat));
    return Number(row?.value) || 0;
  },
  /** Data tambahan leaderboard per user: statistik game, total aset (saldo + semua inventory + modal saham), jumlah kartu dimiliki. */
  async leaderboardExtras() {
    const database = getDb();
    const out = new Map();
    const row = (n) => { if (!out.has(n)) out.set(n, { stats: {}, inventory: 0, owned: 0, stock: 0 }); return out.get(n); };
    for (const r of database.prepare("SELECT nomor, stat, value FROM game_stats").all()) row(r.nomor).stats[r.stat] = Number(r.value) || 0;
    for (const t of ["arkn_inv", "gi_inv", "ba_inv", "gfl_inv", "gbf_inv", "csgo_inv"]) {
      for (const r of database.prepare(`SELECT nomor, SUM(price*qty) AS v, SUM(qty) AS q FROM ${t} WHERE qty>0 GROUP BY nomor`).all()) {
        const e = row(r.nomor); e.inventory += Number(r.v) || 0; e.owned += Number(r.q) || 0;
      }
    }
    for (const r of database.prepare("SELECT nomor, SUM(cost) AS v FROM stock_pos WHERE qty>0 GROUP BY nomor").all()) row(r.nomor).stock += Number(r.v) || 0;
    for (const r of database.prepare("SELECT nomor, cover, vanity FROM users WHERE cover IS NOT NULL OR vanity IS NOT NULL").all()) {
      const e = row(r.nomor); e.cover = r.cover || null; e.vanity = r.vanity || null;
    }
    return out;
  },
  async getAll() {
    return getDb().prepare("SELECT * FROM users ORDER BY userID").all().map(toUser);
  },
  async count() {
    const r = getDb().prepare("SELECT COUNT(*) total, SUM(banned) banned FROM users").get();
    return { total: r.total || 0, banned: r.banned || 0 };
  },
};

/* ---------- personalities (Personality Bot) ---------- */

/** Sesi login dashboard users (SQLite). Token asli tidak disimpan, hanya hash SHA-256. */
export const webSessionData = {
  create({ tokenHash, userID, ttlMs, ip, ua }) {
    const now = Date.now();
    getDb().prepare("INSERT INTO web_sessions (tokenHash,userID,createdAt,lastSeen,expiresAt,ip,ua) VALUES (?,?,?,?,?,?,?)")
      .run(tokenHash, Number(userID), now, now, now + ttlMs, ip || null, String(ua || "").slice(0, 160));
  },
  /** Cari sesi aktif; kedaluwarsa dihapus. lastSeen diperbarui paling sering sekali per menit. */
  get(tokenHash) {
    const row = getDb().prepare("SELECT * FROM web_sessions WHERE tokenHash = ?").get(tokenHash);
    if (!row) return null;
    const now = Date.now();
    if (row.expiresAt < now) { getDb().prepare("DELETE FROM web_sessions WHERE tokenHash = ?").run(tokenHash); return null; }
    if (now - row.lastSeen > 60_000) getDb().prepare("UPDATE web_sessions SET lastSeen = ? WHERE tokenHash = ?").run(now, tokenHash);
    return row;
  },
  delete(tokenHash) { return getDb().prepare("DELETE FROM web_sessions WHERE tokenHash = ?").run(tokenHash).changes; },
  deleteUser(userID, exceptHash = null) {
    return getDb().prepare("DELETE FROM web_sessions WHERE userID = ? AND tokenHash IS NOT ?").run(Number(userID), exceptHash).changes;
  },
  listUser(userID) {
    return getDb().prepare("SELECT tokenHash, createdAt, lastSeen, expiresAt, ip, ua FROM web_sessions WHERE userID = ? AND expiresAt > ? ORDER BY lastSeen DESC").all(Number(userID), Date.now());
  },
  /** Batasi jumlah sesi per user: hapus yang terlama. */
  trim(userID, keep) {
    const rows = getDb().prepare("SELECT tokenHash FROM web_sessions WHERE userID = ? ORDER BY lastSeen DESC").all(Number(userID));
    for (const r of rows.slice(keep)) getDb().prepare("DELETE FROM web_sessions WHERE tokenHash = ?").run(r.tokenHash);
  },
  prune() { return getDb().prepare("DELETE FROM web_sessions WHERE expiresAt < ?").run(Date.now()).changes; },
};

export const personalityData = {
  list() {
    return getDb().prepare("SELECT * FROM personalities ORDER BY builtin DESC, createdAt, id").all();
  },
  get(id) {
    return getDb().prepare("SELECT * FROM personalities WHERE id=?").get(String(id || "")) || null;
  },
  nameOf(id) {
    return this.get(id)?.name || (id === "michelle" ? "Michelle" : String(id || "Bot"));
  },
  create({ id, name, persona = "", wa = false, fb = false }) {
    getDb().prepare("INSERT INTO personalities (id, name, persona, wa, fb, builtin) VALUES (?,?,?,?,?,0)").run(id, name, persona, wa ? 1 : 0, fb ? 1 : 0);
    return this.get(id);
  },
  remove(id) {
    return getDb().prepare("DELETE FROM personalities WHERE id=? AND builtin=0").run(id).changes > 0;
  },
};

/* ---------- groupsData ---------- */

export const groupsData = {
  /** Hapus semua data grup dan reset hitungan GID. */
  async resetAll() {
    const database = getDb();
    let removed = 0;
    database.transaction(() => {
      removed = database.prepare("SELECT COUNT(*) AS n FROM wa_groups").get().n;
      database.prepare("DELETE FROM wa_groups").run();
      database.prepare("DELETE FROM sqlite_sequence WHERE name='wa_groups'").run();
    })();
    return { groups: removed };
  },
  async get(groupID) {
    if (!groupID) return null;
    return toGroup(getDb().prepare("SELECT * FROM wa_groups WHERE groupID = ?").get(groupID));
  },
  async getByGid(gid) {
    return toGroup(getDb().prepare("SELECT * FROM wa_groups WHERE gid = ?").get(Number(gid)));
  },
  async create(groupID, groupName = "Unknown") {
    getDb()
      .prepare("INSERT OR IGNORE INTO wa_groups (groupID, groupName) VALUES (?, ?)")
      .run(groupID, groupName || "Unknown");
    return this.get(groupID);
  },
  async getOrCreate(groupID, groupName) {
    const g = await this.get(groupID);
    if (g) {
      if (groupName && groupName !== g.groupName) return this.set(groupID, { groupName });
      return g;
    }
    return this.create(groupID, groupName);
  },
  /** Update sebagian data: { groupName, status: { regist, banned, bannedReason } } */
  async set(groupID, data = {}) {
    const current = await this.getOrCreate(groupID);
    const next = {
      groupName: data.groupName ?? current.groupName,
      regist: data.status?.regist ?? current.status.regist,
      banned: data.status?.banned ?? current.status.banned,
      bannedReason: data.status?.bannedReason !== undefined ? data.status.bannedReason : current.status.bannedReason,
    };
    getDb()
      .prepare(
        "UPDATE wa_groups SET groupName=?, regist=?, banned=?, bannedReason=?, updatedAt=CURRENT_TIMESTAMP WHERE groupID=?",
      )
      .run(next.groupName, next.regist ? 1 : 0, next.banned ? 1 : 0, next.bannedReason || null, groupID);
    return this.get(groupID);
  },
  async regist(groupID, botId = "michelle") {
    await this.set(groupID, { status: { regist: true } });
    getDb().prepare("UPDATE wa_groups SET regBot=? WHERE groupID=?").run(botId, groupID);
    return this.get(groupID);
  },
  async unregist(groupID) {
    await this.set(groupID, { status: { regist: false } });
    getDb().prepare("UPDATE wa_groups SET regBot=NULL WHERE groupID=?").run(groupID);
    return this.get(groupID);
  },
  /** Cabut registrasi semua grup milik satu bot (dipakai saat Personality dihapus). */
  async unregistAllOf(botId) {
    const r = getDb().prepare("UPDATE wa_groups SET regist=0, regBot=NULL WHERE regist=1 AND COALESCE(regBot,'michelle')=?").run(botId);
    return r.changes || 0;
  },
  async ban(groupID, reason = null) {
    return this.set(groupID, { status: { banned: true, bannedReason: reason } });
  },
  async unban(groupID) {
    return this.set(groupID, { status: { banned: false, bannedReason: null } });
  },
  async getAll() {
    return getDb().prepare("SELECT * FROM wa_groups ORDER BY gid").all().map(toGroup);
  },
  async count() {
    const r = getDb()
      .prepare("SELECT COUNT(*) total, SUM(regist) regist, SUM(banned) banned FROM wa_groups")
      .get();
    return { total: r.total || 0, regist: r.regist || 0, banned: r.banned || 0 };
  },
};
