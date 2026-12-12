/**
 * Adapter SQLite dinamis.
 * 1) better-sqlite3 (native, tercepat) bila binding-nya bisa dimuat.
 * 2) node:sqlite bawaan Node (>= 22.5) sebagai cadangan otomatis, tanpa compile
 *    sama sekali — cocok untuk host yang memblokir install-script npm.
 * Antarmuka yang dipakai bot sama: prepare().get/all/run, exec, pragma, close.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export let sqliteEngine = "";
export let sqliteFallbackReason = "";

function wrapNodeSqlite(DatabaseSync, file) {
  const raw = new DatabaseSync(file);
  return {
    raw,
    prepare: (sql) => raw.prepare(sql),
    exec: (sql) => raw.exec(sql),
    pragma(text) {
      const rows = raw.prepare(`PRAGMA ${text}`).all();
      return rows;
    },
    transaction(fn) {
      return (...args) => {
        raw.exec("BEGIN");
        try {
          const out = fn(...args);
          raw.exec("COMMIT");
          return out;
        } catch (error) {
          try { raw.exec("ROLLBACK"); } catch {}
          throw error;
        }
      };
    },
    close: () => raw.close(),
  };
}

export function openSqlite(file) {
  if (process.env.SQLITE_ENGINE !== "node") {
    try {
      const Database = require("better-sqlite3");
      const db = new Database(file);
      sqliteEngine = "better-sqlite3";
      return db;
    } catch (error) {
      sqliteFallbackReason = String(error?.message || error).split("\n")[0].slice(0, 160);
    }
  }
  try {
    const { DatabaseSync } = require("node:sqlite");
    const db = wrapNodeSqlite(DatabaseSync, file);
    sqliteEngine = "node:sqlite";
    return db;
  } catch (error) {
    throw new Error(
      `SQLite tidak tersedia: better-sqlite3 gagal (${sqliteFallbackReason || "dinonaktifkan"}) dan node:sqlite tidak ada ` +
      `(${error?.message}). Gunakan Node.js 22.5+ atau jalankan: npm rebuild better-sqlite3`
    );
  }
}
