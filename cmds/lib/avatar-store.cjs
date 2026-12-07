let columnReady = false;

function identityKey(number) {
  const s = String(number || "").trim();
  if (/^fb\d{5,22}$/i.test(s)) return s.toLowerCase();
  const digits = s.replace(/\D/g, "");
  return digits || null;
}

async function database() {
  const { getDb } = await import("../../core/database.js");
  const db = getDb();
  if (!columnReady) {
    const columns = new Set(db.prepare("PRAGMA table_info(users)").all().map((c) => c.name));
    if (!columns.has("avatar")) db.exec("ALTER TABLE users ADD COLUMN avatar TEXT");
    columnReady = true;
  }
  return db;
}

async function getAvatar(number) {
  const db = await database();
  const key = identityKey(number);
  if (!key) return null;
  const row = db
    .prepare("SELECT avatar FROM users WHERE nomor = ? OR replace(nomor, 'fb', '') = ?")
    .get(key, key.replace(/^fb/i, ""));
  return row?.avatar || null;
}

async function setAvatar(number, avatar) {
  const db = await database();
  const key = identityKey(number);
  if (!key) throw new Error("Nomor pengguna tidak valid.");
  const url = avatar || null;
  // update semua baris yang cocok (fb… / digit)
  const r = db
    .prepare(
      "UPDATE users SET avatar = ?, updatedAt = CURRENT_TIMESTAMP WHERE nomor = ? OR replace(nomor, 'fb', '') = ?",
    )
    .run(url, key, key.replace(/^fb/i, ""));
  if (!r.changes) {
    db.prepare("UPDATE users SET avatar = ?, updatedAt = CURRENT_TIMESTAMP WHERE nomor = ?").run(url, String(number));
  }
}

module.exports = { getAvatar, setAvatar, identityKey };
