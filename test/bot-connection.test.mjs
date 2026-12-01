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
