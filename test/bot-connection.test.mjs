import test from "node:test";
import assert from "node:assert/strict";
import { reconnectDelay, isValidWaVersion } from "../core/bot.js";

test("Jeda sambung ulang naik bertahap dan berhenti di 30 detik", () => {
  assert.equal(reconnectDelay(1), 2000);
  assert.equal(reconnectDelay(2), 4000);
  assert.equal(reconnectDelay(3), 8000);
  assert.equal(reconnectDelay(10), 30000);
  assert.equal(reconnectDelay(0), 2000);
});

test("Versi WhatsApp Web hanya diterima bila berupa tiga angka bulat", () => {
  assert.equal(isValidWaVersion([2, 3000, 1056633114]), true);
  assert.equal(isValidWaVersion([2, 3000]), false);
  assert.equal(isValidWaVersion([2, 3000, "x"]), false);
  assert.equal(isValidWaVersion(null), false);
});

import { pickUpsertMessages as pickFromBot } from "../core/bot.js";
import { pickUpsertMessages, createSeen, tsSeconds } from "../core/upsert.js";

const NOW = 1_800_000_000_000;
const msg = (id, ageSec, fromMe = false, ts) => ({ key: { id, remoteJid: "628@s.whatsapp.net", fromMe }, messageTimestamp: ts ?? NOW / 1000 - ageSec });

test("bot.js mengekspor pickUpsertMessages yang sama", () => {
  assert.equal(pickFromBot, pickUpsertMessages);
});

test("notify: semua pesan diproses", () => {
  const r = pickUpsertMessages([msg("a", 5), msg("b", 9999, true)], "notify", NOW);
  assert.equal(r.list.length, 2);
  assert.deepEqual([r.late, r.skipped], [0, 0]);
});

test("append: hanya pesan masuk berumur <= 120 detik", () => {
  const r = pickUpsertMessages([msg("a", 10), msg("b", 120), msg("c", 121), msg("d", 5, true), { key: { id: "e", remoteJid: "628@s.whatsapp.net", fromMe: false } }], "append", NOW);
  assert.deepEqual(r.list.map((m) => m.key.id), ["a", "b"]);
  assert.equal(r.late, 2);
  assert.equal(r.skipped, 2); // c (terlalu lama) dan e (tanpa timestamp); d fromMe tidak dihitung
});

test("append: timestamp bertipe Long dan string dibaca benar", () => {
  const sec = NOW / 1000 - 30;
  const long = { low: sec >>> 0, high: Math.floor(sec / 4294967296), unsigned: true, toNumber: () => sec };
  const raw = { low: sec >>> 0, high: 0 };
  assert.equal(tsSeconds(long), sec);
  assert.equal(tsSeconds(raw), sec);
  assert.equal(tsSeconds(String(sec)), sec);
  assert.equal(pickUpsertMessages([msg("a", 0, false, long), msg("b", 0, false, String(sec))], "append", NOW).list.length, 2);
});

test("tipe lain diabaikan", () => {
  for (const t of ["prepend", "replace", undefined]) assert.deepEqual(pickUpsertMessages([msg("a", 1)], t, NOW), { list: [], late: 0, skipped: 0 });
});

test("Set id mencegah proses ganda dan dibatasi 2000", () => {
  const s = createSeen(2000);
  assert.equal(s.add(msg("x", 1)), true);
  assert.equal(s.add(msg("x", 1)), false);
  for (let i = 0; i < 2500; i++) s.add(msg("id" + i, 1));
  assert.equal(s.size, 2000);
  assert.equal(s.add(msg("x", 1)), true); // sudah terbuang dari Set
  assert.equal(s.add({ key: {} }), true); // tanpa id selalu baru
});
