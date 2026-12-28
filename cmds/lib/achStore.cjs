/**
 * Jembatan katalog achievement: database (ESM) mendaftarkan penyedia, modul CJS membaca dari SQLite lewat sini.
 * Tanpa penyedia (mis. skrip lepas), jatuh ke berkas achievements.json sebagai cadangan baca.
 */
const fs = require("node:fs");
const path = require("node:path");
const FILE = path.join(__dirname, "..", "..", "achievements.json");
let provider = null;

function fromFile() {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return {}; }
}

module.exports = {
  FILE,
  setProvider(p) { provider = p; },
  all() { return provider ? provider.all() : fromFile(); },
  upsert(def) {
    if (!provider) throw new Error("Database belum siap.");
    return provider.upsert(def);
  },
  /** Isi awal dari berkas lama (dipanggil database saat tabel masih kosong). */
  seedData() { return fromFile(); },
};
