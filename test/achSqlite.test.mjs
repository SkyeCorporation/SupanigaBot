import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import Database from "better-sqlite3";
import { initDatabase, usersData, getDb } from "../core/database.js";

const require = createRequire(import.meta.url);

test("achievement: katalog dan milik user pindah dari JSON ke SQLite, lalu bisa ditambah", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ach-")), "t.db");
  // database "lama": kolom users.achievements masih berisi JSON
  const old = new Database(file);
  old.exec("CREATE TABLE users (userID INTEGER PRIMARY KEY AUTOINCREMENT, nomor TEXT NOT NULL UNIQUE, nama TEXT NOT NULL DEFAULT 'Unknown', money INTEGER NOT NULL DEFAULT 0, banned INTEGER NOT NULL DEFAULT 0, bannedReason TEXT, createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, achievements TEXT NOT NULL DEFAULT '[]')");
  old.prepare("INSERT INTO users (nomor, nama, achievements) VALUES ('6281111111111','Lama', ?)").run(JSON.stringify(["0001", "0002"]));
  old.close();

  initDatabase(file);
  const u = await usersData.get("6281111111111");
  assert.deepEqual(u.achievements, ["0001", "0002"]);
  assert.equal(getDb().prepare("SELECT achievements FROM users WHERE userID=?").get(u.userID).achievements, "[]");
  assert.ok(getDb().prepare("SELECT COUNT(*) n FROM achievement_defs").get().n >= 1, "katalog terisi dari berkas awal");

  const store = require("../cmds/lib/achStore.cjs");
  assert.ok(store.all()["0001"]);
  store.upsert({ id: "9001", name: "Khusus", desc: "Tes", stars: 3, onlyUserID: u.userID, grantUserID: u.userID });
  const def = require("../cmds/lib/achievements.js").getAchievement("9001");
  assert.equal(def.name, "Khusus"); assert.equal(def.onlyUserID, u.userID); assert.equal(def.grantUserID, u.userID);

  assert.equal((await usersData.addAchievement("6281111111111", "9001")).added, true);
  assert.equal((await usersData.addAchievement("6281111111111", "9001")).added, false);
  assert.deepEqual((await usersData.get("6281111111111")).achievements, ["0001", "0002", "9001"]);
  await usersData.setEquippedAch("6281111111111", "9001");
  await assert.rejects(() => usersData.setEquippedAch("6281111111111", "0999"), /belum dimiliki/);
  // idempoten: init ulang tidak menggandakan
  initDatabase(file);
  assert.equal((await usersData.get("6281111111111")).achievements.length, 3);
});
