import test from "node:test";
import assert from "node:assert/strict";
import { initDatabase, usersData } from "../core/database.js";
import * as ua from "../core/userAuth.js";

initDatabase(":memory:");
const sent = [];
ua.__setSender(async (nomor, text) => { sent.push({ nomor, text }); return true; });

test("deteksi platform dan tautan WhatsApp sampai login", async () => {
  const wa = await usersData.getOrCreate("6281234567890", "Tester");
  const fb = await usersData.getOrCreate("fb1234567", "Orang FB");
  const d = await ua.detect(String(wa.userID));
  assert.equal(d.platform, "whatsapp"); assert.equal(d.supported, true); assert.equal(d.linked, false);
  assert.ok(!JSON.stringify(d).includes("6281234567890"), "nomor penuh tidak boleh bocor");
  assert.equal((await ua.detect(String(fb.userID))).supported, false);
  await assert.rejects(() => ua.startLink(String(fb.userID)), /Facebook/);
  await assert.rejects(() => ua.detect("zzzzzz"), /tidak ditemukan/);

  const { linkId } = await ua.startLink(String(wa.userID));
  const code = sent.at(-1).text.match(/\*(\d{6})\*/)[1];
  await assert.rejects(() => ua.verifyLink(linkId, code === "000000" ? "111111" : "000000"), /salah/);
  await ua.verifyLink(linkId, code);
  const password = sent.at(-1).text.match(/Password: \*([^*]+)\*/)[1];
  assert.match(password, /^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/);
  assert.ok(!usersData.webPassHash(wa.userID).includes(password), "password harus berupa hash");
  await assert.rejects(() => ua.verifyLink(linkId, code), /kedaluwarsa/);

  await assert.rejects(() => ua.login(String(wa.userID), "salah"), /salah/);
  const { token, user } = await ua.login(String(wa.userID), password);
  assert.equal(user.userID, wa.userID); assert.match(token, /^[a-f0-9]{64}$/);
  const req = { headers: { cookie: `${ua.USER_COOKIE}=${token}` } };
  assert.equal(ua.sessionOf(req).userID, wa.userID);
  assert.equal(ua.liveView(user).platform, "whatsapp");
  assert.ok(!("nomor" in ua.liveView(user)));
  ua.logoutToken(token); assert.equal(ua.sessionOf(req), null);
  await assert.rejects(() => ua.login(String(fb.userID), "apa-saja"), /salah/);
});

test("kode salah berulang membatalkan tautan", async () => {
  const u = await usersData.getOrCreate("6289999999999", "Dua");
  const { linkId } = await ua.startLink(String(u.userID));
  for (let i = 0; i < 4; i++) await assert.rejects(() => ua.verifyLink(linkId, "000001"), /salah/);
  await assert.rejects(() => ua.verifyLink(linkId, "000001"), /Terlalu banyak/);
  await assert.rejects(() => ua.verifyLink(linkId, "000001"), /kedaluwarsa/);
});
