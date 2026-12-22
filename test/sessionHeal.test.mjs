import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isSignalError, isHealableFile, healSessionFiles, createHealMonitor } from "../core/sessionHeal.js";

test("isSignalError mengenali error dekripsi libsignal", () => {
  assert.equal(isSignalError(["Decrypted message with closed session."]), false);
  assert.equal(isSignalError(["Failed to decrypt", new Error("No matching sessions found for message")]), true);
  assert.equal(isSignalError(["Session error:", new Error("Bad MAC")]), true);
  assert.equal(isSignalError(["Terhubung sebagai 628"]), false);
  assert.equal(isSignalError([]), false);
});

test("healSessionFiles hanya menghapus session-* dan sender-key-*", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heal-"));
  const keep = ["creds.json", "pre-key-1.json", "app-state-sync-key-A.json"];
  const drop = ["session-628123.0.json", "sender-key-grup--628--0.json"];
  for (const n of [...keep, ...drop]) fs.writeFileSync(path.join(dir, n), "{}");
  assert.equal(healSessionFiles(dir), 2);
  assert.deepEqual(fs.readdirSync(dir).sort(), keep.sort());
  assert.equal(healSessionFiles(path.join(dir, "tidak-ada")), 0);
  assert.equal(isHealableFile("creds.json"), false);
});

test("createHealMonitor memicu setelah ambang dan menahan selama cooldown", () => {
  let t = 0, healed = 0;
  const m = createHealMonitor({ threshold: 3, windowMs: 1000, cooldownMs: 5000, now: () => t, onHeal: () => healed++ });
  t = 0; m.hit(); t = 100; m.hit();
  assert.equal(healed, 0);
  t = 200; m.hit();
  assert.equal(healed, 1);
  for (t = 300; t < 900; t += 100) m.hit(); // masih cooldown
  assert.equal(healed, 1);
  t = 6000; m.hit(); t = 6100; m.hit(); t = 6200; m.hit();
  assert.equal(healed, 2);
  t = 20000; m.hit(); t = 25000; m.hit(); // di luar jendela, tidak memicu
  assert.equal(healed, 2);
});
