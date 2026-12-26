import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const merge = require("../cmds/lib/baMerge.js");

test("merge BA: peluang turun, harga naik pelan, ID <ID>B<bintang>, butuh 3 kartu, batas 5 bintang", () => {
  const t = merge.table();
  assert.deepEqual(t.map((x) => x.chance), [0.75, 0.35, 0.2, 0.1]);
  const chances = t.map((x) => x.chance);
  assert.deepEqual([...chances].sort((a, b) => b - a), chances, "peluang harus menurun");
  assert.equal(merge.NEED, 3);
  const p1 = merge.plan({ cardId: "372", star: 1, price: 10 });
  assert.equal(p1.ok, true);
  assert.equal(p1.newId, "372B2");
  assert.equal(p1.nextStar, 2);
  assert.equal(p1.newPrice, 15);
  assert.equal(p1.fee, 0.75);
  const p2 = merge.plan({ cardId: "372B2", star: 2, price: 15 });
  assert.equal(p2.newId, "372B3"); // basis tetap 372, bukan 372B2B3
  assert.equal(p2.newPrice, 22);
  assert.ok(p2.chance < p1.chance);
  // kartu asli 2 bintang yang di-merge langsung ke B3; harga ikut bintang, bukan riwayat merge
  assert.equal(merge.plan({ cardId: "500", star: 2, price: 20 }).newPrice, 29.33);
  assert.equal(merge.plan({ cardId: "372B5", star: 5, price: 50 }).ok, false);
  // akhiran B<n> hanya dianggap hasil merge bila n = bintang kartu
  assert.deepEqual(merge.parseId("abcB3", 3), { base: "abc", merged: true });
  assert.deepEqual(merge.parseId("abcB3", 1), { base: "abcB3", merged: false });
  // kenaikan harga per bintang kecil (maks x1,6 per langkah)
  for (const x of t) assert.ok(x.mult > 1 && x.mult <= 1.6, `mult ${x.mult}`);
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
  const c = { id: "372", charId: "c", name: "Aru", star: 1, type: "Striker", price: 10, image: "i" };
  const res = { cardId: "372B2", star: 2, price: 15 };
  await usersData.baBuy(nomor, [c, c], 0);
  await assert.rejects(usersData.baMerge(nomor, "372", { fee: 0.75, success: true, result: res }), { code: "NEED_THREE" });
  await usersData.baBuy(nomor, [c, c, c], 0); // total 5
  await assert.rejects(usersData.baMerge(nomor, "372", { fee: 500, success: true, result: res }), { code: "INSUFFICIENT_FUNDS" });
  const m0 = (await usersData.get(nomor)).money;
  // gagal: 3 kartu menyusut jadi 1 (5 -> 3), biaya terpotong
  await usersData.baMerge(nomor, "372", { fee: 0.75, success: false, result: res });
  assert.equal((await usersData.baCard(nomor, "372")).qty, 3);
  assert.equal(Math.round(((await usersData.get(nomor)).money - m0) * 100) / 100, -0.75);
  // sukses: 3 kartu jadi 1 kartu hasil
  await usersData.baMerge(nomor, "372", { fee: 0.75, success: true, result: res });
  assert.equal(await usersData.baCard(nomor, "372"), null);
  const merged = await usersData.baCard(nomor, "372b2");
  assert.equal(merged.star, 2);
  assert.equal(merged.price, 15);
  assert.equal(merged.locked, 1);
  assert.equal(merged.name, "Aru");
});
