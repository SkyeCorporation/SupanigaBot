const path = require("node:path");

let columnReady = false;
async function database() {
  const { getDb } = await import("../../core/database.js");
  const db = getDb();
  if (!columnReady) {
    const columns = new Set(db.prepare("PRAGMA table_info(users)").all().map((column) => column.name));
    if (!columns.has("avatar")) db.exec("ALTER TABLE users ADD COLUMN avatar TEXT");
    columnReady = true;
  }
  return db;
}

async function getAvatar(number) {
  const db = await database();
  const normalized = String(number || "").replace(/\D/g, "");
  if (!normalized) return null;
  return db.prepare("SELECT avatar FROM users WHERE nomor = ?").get(normalized)?.avatar || null;
}

async function setAvatar(number, avatar) {
  const db = await database();
  const normalized = String(number || "").replace(/\D/g, "");
  if (!normalized) throw new Error("Nomor pengguna tidak valid.");
  db.prepare("UPDATE users SET avatar = ?, updatedAt = CURRENT_TIMESTAMP WHERE nomor = ?").run(avatar || null, normalized);
}

module.exports = { getAvatar, setAvatar };
