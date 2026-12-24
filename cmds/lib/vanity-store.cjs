const { identityKey } = require("./avatar-store.cjs");

const MAX_LEN = 8;
const MIN_LEN = 3;
let ready = false;

/** Validasi vanity: 3-8 karakter, hanya huruf dan angka, angka wajib disertai huruf. Mengembalikan { ok, value | error }. */
function validateVanity(input) {
  const raw = String(input ?? "").trim().replace(/^[@#]/, "");
  if (!raw) return { ok: false, error: "Vanity kosong." };
  if (!/^[A-Za-z0-9]+$/.test(raw)) return { ok: false, error: "Vanity hanya boleh huruf dan angka (tanpa spasi atau simbol)." };
  if (raw.length > MAX_LEN) return { ok: false, error: `Vanity maksimal ${MAX_LEN} karakter.` };
  if (raw.length < MIN_LEN) return { ok: false, error: `Vanity minimal ${MIN_LEN} karakter.` };
  if (!/[A-Za-z]/.test(raw)) return { ok: false, error: "Angka harus disertai huruf (tidak boleh angka saja)." };
  return { ok: true, value: raw.toLowerCase() };
}

async function database() {
  const { getDb } = await import("../../core/database.js");
  const db = getDb();
  if (!ready) {
    const columns = new Set(db.prepare("PRAGMA table_info(users)").all().map((c) => c.name));
    if (!columns.has("vanity")) db.exec("ALTER TABLE users ADD COLUMN vanity TEXT");
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_vanity ON users(vanity) WHERE vanity IS NOT NULL");
    ready = true;
  }
  return db;
}

async function getVanity(number) {
  const db = await database();
  const key = identityKey(number);
  if (!key) return null;
  const row = db.prepare("SELECT vanity FROM users WHERE nomor = ? OR replace(nomor, 'fb', '') = ?").get(key, key.replace(/^fb/i, ""));
  return row?.vanity || null;
}

/** Atur vanity (null = hapus). Melempar Error bila sudah dipakai user lain. */
async function setVanity(number, value) {
  const db = await database();
  const key = identityKey(number);
  if (!key) throw new Error("Nomor pengguna tidak valid.");
  const bare = key.replace(/^fb/i, "");
  if (value) {
    const owner = db.prepare("SELECT nomor FROM users WHERE vanity = ?").get(value);
    if (owner && owner.nomor !== key && owner.nomor.replace(/^fb/i, "") !== bare) throw new Error(`Vanity "${value}" sudah dipakai user lain.`);
  }
  try {
    const r = db.prepare("UPDATE users SET vanity = ?, updatedAt = CURRENT_TIMESTAMP WHERE nomor = ? OR replace(nomor, 'fb', '') = ?").run(value || null, key, bare);
    if (!r.changes) db.prepare("UPDATE users SET vanity = ?, updatedAt = CURRENT_TIMESTAMP WHERE nomor = ?").run(value || null, String(number));
  } catch (error) {
    if (/UNIQUE/i.test(error?.message)) throw new Error(`Vanity "${value}" sudah dipakai user lain.`);
    throw error;
  }
}

module.exports = { validateVanity, getVanity, setVanity, MAX_LEN, MIN_LEN };
