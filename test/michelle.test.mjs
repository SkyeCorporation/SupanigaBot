import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { matchMichelleCall, michelleBody } from "../core/michelleNames.js";

const require = createRequire(import.meta.url);

test("nama panggilan Michelle dikenali tanpa prefix", () => {
  assert.equal(matchMichelleCall("Michelle tolong jelaskan"), "tolong jelaskan");
  assert.equal(matchMichelleCall("Elle, jelaskan ini"), "jelaskan ini");
  assert.equal(matchMichelleCall("miche: halo"), "halo");
  assert.equal(matchMichelleCall("Michell!"), "");
  assert.equal(matchMichelleCall("CHELL"), "");
  assert.equal(matchMichelleCall("esdeath hai"), "hai"); // nama lama tetap bisa
  assert.equal(michelleBody("halo"), "michelle halo");
  assert.equal(michelleBody(""), "michelle");
});

test("kata lain yang mirip nama tidak memicu Michelle", () => {
  for (const t of ["Michelleku cantik", "elleven", "Eleanor", "Chelsea", "Mich", ".michelle x", "tolong elle"]) {
    assert.equal(matchMichelleCall(t), null, t);
  }
});

test("ingatan grup bersama, chat pribadi per orang", () => {
  const ai = require("../cmds/ai.js");
  const g1 = ai._conversationKey({ isGroup: true, chatJid: "123@g.us", senderNumber: "62811" });
  const g2 = ai._conversationKey({ isGroup: true, chatJid: "123@g.us", senderNumber: "62822" });
  assert.equal(g1, g2);
  assert.notEqual(ai._conversationKey({ isGroup: true, chatJid: "999@g.us", senderNumber: "62811" }), g1);
  const d1 = ai._conversationKey({ isGroup: false, chatJid: "62811@s.whatsapp.net", senderNumber: "62811" });
  const d2 = ai._conversationKey({ isGroup: false, chatJid: "62822@s.whatsapp.net", senderNumber: "62822" });
  assert.notEqual(d1, d2);
});

test("persona Michelle: ilmuwan lab, Luxion Founder, lembut ke Luxion, boleh marah ke pengguna biasa", () => {
  const ai = require("../cmds/ai.js");
  const luxion = ai._systemInstruction([], true, null);
  const admin = ai._systemInstruction([], false, "Rian");
  const user = ai._systemInstruction([], false, null, { isGroup: true });
  for (const p of [luxion, admin, user]) {
    assert.match(p, /Michelle/);
    assert.match(p, /Laboratorium Skye Corporation/);
    assert.match(p, /Founder Skye Corporation/);
    assert.match(p, /Elle, Miche, Michell, atau Chell/);
    assert.doesNotMatch(p, /Esdeath/);
  }
  assert.match(luxion, /Jangan pernah kasar, ketus berlebihan, atau toxic kepada Luxion/);
  assert.match(admin, /Jangan kasar atau toxic kepada admin/);
  assert.match(user, /toxic berlebihan/);
  assert.match(user, /BATAS MUTLAK/);
  assert.match(user, /KONTEKS GRUP/);
  assert.doesNotMatch(luxion, /KONTEKS GRUP/);
  assert.match(luxion, /jalankan_shell/);
  assert.doesNotMatch(user, /jalankan_shell/);
});

test("stiker ekspresi dari PNG tanpa latar tetap transparan", async () => {
  const sharp = require("sharp");
  const { toSticker } = require("../cmds/lib/sticker.js");
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><circle cx="150" cy="200" r="120" fill="#e33"/></svg>';
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const webp = await toSticker(png, { mime: "image/png", packname: "Michelle AI", author: "SupanigaMX" });
  const raw = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => [...raw.data.subarray((y * raw.info.width + x) * 4, (y * raw.info.width + x) * 4 + 4)];
  assert.equal(px(2, 2)[3], 0, "pojok harus transparan");
  assert.equal(px(256, 256)[3], 255, "isi harus solid");
  assert.equal(raw.info.width, 512);
});
