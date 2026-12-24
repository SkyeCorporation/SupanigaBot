let columnReady = false;
const { identityKey } = require("./avatar-store.cjs");

async function database() {
  const { getDb } = await import("../../core/database.js");
  const db = getDb();
  if (!columnReady) {
    const columns = new Set(db.prepare("PRAGMA table_info(users)").all().map((c) => c.name));
    if (!columns.has("cover")) db.exec("ALTER TABLE users ADD COLUMN cover TEXT");
    columnReady = true;
  }
  return db;
}

async function getCover(number) {
  const db = await database();
  const key = identityKey(number);
  if (!key) return null;
  const row = db.prepare("SELECT cover FROM users WHERE nomor = ? OR replace(nomor, 'fb', '') = ?").get(key, key.replace(/^fb/i, ""));
  return row?.cover || null;
}

async function setCover(number, cover) {
  const db = await database();
  const key = identityKey(number);
  if (!key) throw new Error("Nomor pengguna tidak valid.");
  const r = db
    .prepare("UPDATE users SET cover = ?, updatedAt = CURRENT_TIMESTAMP WHERE nomor = ? OR replace(nomor, 'fb', '') = ?")
    .run(cover || null, key, key.replace(/^fb/i, ""));
  if (!r.changes) db.prepare("UPDATE users SET cover = ?, updatedAt = CURRENT_TIMESTAMP WHERE nomor = ?").run(cover || null, String(number));
}

module.exports = { getCover, setCover };
