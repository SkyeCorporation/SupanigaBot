import test from "node:test";
import assert from "node:assert/strict";
import { normalizePairingPhone, requestPairing, cancelPairing, PairingError } from "../core/bot.js";

test("nomor pairing dinormalisasi dan divalidasi", () => {
  assert.equal(normalizePairingPhone("628123456789"), "628123456789");
  assert.equal(normalizePairingPhone("+62 812-3456-789"), "628123456789");
  for (const bad of ["", "   ", "0812345678", "abc", "62812abc", "123", "6281234567890123"]) {
    assert.throws(() => normalizePairingPhone(bad), PairingError, bad);
  }
});

test("pairing ditolak bila socket belum siap dan tidak ada kode aktif", async () => {
  await assert.rejects(() => requestPairing("628123456789"), (e) => e instanceof PairingError && e.status === 503);
  await assert.rejects(() => requestPairing("0812"), (e) => e instanceof PairingError && e.status === 400);
  assert.equal(cancelPairing(), false);
});
