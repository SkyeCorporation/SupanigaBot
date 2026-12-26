import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const merge = require("../cmds/lib/baMerge.js");

test("merge BA: peluang turun, harga naik, ID baru, batas 5 bintang", () => {
  const chances = merge.table().map((t) => t.chance);
  assert.deepEqual([...chances].sort((a, b) => b - a), chances, "peluang harus menurun");
  const mult = merge.table().map((t) => t.mult);
  assert.deepEqual([...mult].sort((a, b) => a - b), mult, "harga harus naik");
  const p1 = merge.plan({ cardId: "372", star: 1, price: 10 });
  assert.equal(p1.ok, true);
  assert.equal(p1.newId, "372-M1");
  assert.equal(p1.nextStar, 2);
  assert.equal(p1.newPrice, 25);
  assert.equal(p1.fee, 2.5);
  const p2 = merge.plan({ cardId: "372-M1", star: 2, price: 25 });
  assert.equal(p2.newId, "372-M2");
  assert.equal(p2.newPrice, 70); // harga dasar 10 x 7
  assert.ok(p2.chance < p1.chance);
  assert.equal(merge.plan({ cardId: "372-M4", star: 5, price: 600 }).ok, false);
  assert.deepEqual(merge.parseId("abc-m3"), { base: "abc", level: 3 });
});

test("merge BA di database: sukses/gagal atomik, saldo dan kartu", async () => {
  let db;
  try { db = await import("../core/database.js"); } catch { return; } // better-sqlite3 tidak tersedia di lingkungan ini
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bam-")), "t.db");
  db.initDatabase(file);
  const { usersData } = db;
  const nomor = "628100000001";
  await usersData.getOrCreate(nomor, "T");
  await usersData.addMoney(nomor, 100);
  await usersData.baBuy(nomor, [{ id: "372", charId: "c", name: "Aru", star: 1, type: "Striker", price: 10, image: "i" }, { id: "372", charId: "c", name: "Aru", star: 1, type: "Striker", price: 10, image: "i" }], 0);
  await assert.rejects(usersData.baMerge(nomor, "372", { fee: 500, success: true, result: { cardId: "372-M1", star: 2, price: 25 } }), { code: "INSUFFICIENT_FUNDS" });
  const m0 = (await usersData.get(nomor)).money;
  // gagal: -1 kartu, biaya terpotong
  await usersData.baMerge(nomor, "372", { fee: 2.5, success: false, result: { cardId: "372-M1", star: 2, price: 25 } });
  assert.equal((await usersData.baCard(nomor, "372")).qty, 1);
  assert.equal(Math.round(((await usersData.get(nomor)).money - m0) * 100) / 100, -2.5);
  await assert.rejects(usersData.baMerge(nomor, "372", { fee: 0, success: true, result: { cardId: "372-M1", star: 2, price: 25 } }), { code: "NEED_TWO" });
  await usersData.baBuy(nomor, [{ id: "372", charId: "c", name: "Aru", star: 1, type: "Striker", price: 10, image: "i" }], 0);
  await usersData.baMerge(nomor, "372", { fee: 2.5, success: true, result: { cardId: "372-M1", star: 2, price: 25 } });
  assert.equal(await usersData.baCard(nomor, "372"), null);
  const merged = await usersData.baCard(nomor, "372-m1");
  assert.equal(merged.star, 2);
  assert.equal(merged.price, 25);
  assert.equal(merged.locked, 1);
  assert.equal(merged.name, "Aru");
});
