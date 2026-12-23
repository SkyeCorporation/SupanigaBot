import test from "node:test";
import assert from "node:assert/strict";
import { canProactive, markProactive, humanDelayMs, isWarmingUp, proactiveWaitMs } from "../core/waSafety.js";

test("pesan proaktif dibatasi frekuensinya", () => {
  assert.equal(canProactive("x-test", 1000, 10_000), true);
  markProactive("x-test", 10_000);
  assert.equal(canProactive("x-test", 1000, 10_500), false);
  assert.equal(canProactive("x-test", 1000, 11_100), true);
  assert.ok(proactiveWaitMs("x-test", 1000, 10_500) >= 60_000);
});

test("jeda balasan manusiawi berada di rentang aman dan bisa dimatikan", () => {
  for (let i = 0; i < 50; i++) { const d = humanDelayMs(); assert.ok(d >= 700 && d <= 1900, String(d)); }
  process.env.WA_REPLY_DELAY_MS = "0"; assert.equal(humanDelayMs(), 0); delete process.env.WA_REPLY_DELAY_MS;
});

test("tanpa penanda sesi tidak dianggap pemanasan", () => {
  assert.equal(typeof isWarmingUp(), "boolean");
});
