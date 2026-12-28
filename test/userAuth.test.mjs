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

test("sesi tersimpan di SQLite, bertahan setelah database dibuka ulang, dan bisa dicabut", async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const { initDatabase: init, usersData: users, webSessionData } = await import("../core/database.js");
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sess-")), "s.db");
  init(file);
  const u = await users.getOrCreate("6285555555555", "Sesi");
  users.setWebPass(u.userID, "scrypt$00$00");
  const mod = await import("../core/userAuth.js");
  // buat sesi langsung lewat lapisan data (login lengkap sudah diuji di atas)
  webSessionData.create({ tokenHash: "h1", userID: u.userID, ttlMs: 60_000, ip: "1.2.3.4", ua: "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36" });
  webSessionData.create({ tokenHash: "h2", userID: u.userID, ttlMs: 60_000 });
  webSessionData.create({ tokenHash: "old", userID: u.userID, ttlMs: -1000 });
  init(file); // "restart"
  assert.ok(webSessionData.get("h1")); assert.equal(webSessionData.get("old"), null);
  assert.equal(webSessionData.listUser(u.userID).length, 2);
  assert.equal(webSessionData.deleteUser(u.userID, "h1"), 1);
  assert.ok(webSessionData.get("h1")); assert.equal(webSessionData.get("h2"), null);
  assert.equal(typeof mod.logoutAll, "function");
});
