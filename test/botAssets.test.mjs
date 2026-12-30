import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import * as B from "../core/botAssets.js";
import os from "node:os";
import { personalityData, initDatabase } from "../core/database.js";
initDatabase(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ba-")), "t.db"));
const require = createRequire(import.meta.url);

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

test("imageKind dan nama stiker", () => {
  assert.equal(B.imageKind(PNG), "png");
  assert.equal(B.imageKind(Buffer.from("<svg onload=x>.........")), null);
  assert.equal(B.stickerName("Marah Banget!.PNG"), "marah banget");
  assert.equal(B.stickerName("../../x"), "x");
});

test("cookie: validasi, simpan, baca ulang; cookie tanpa c_user ditolak", () => {
  const id = "tbot-cookie";
  const dir = path.join(path.dirname(new URL("../core/paths.js", import.meta.url).pathname), "..", "personalities", id);
  try { personalityData.create({ id, name: "TbotCookie", persona: "uji coba bot", wa: false, fb: false }); } catch {}
  try {
    assert.equal(B.writeCookie(id, "bukan json").ok, false);
    assert.equal(B.writeCookie(id, JSON.stringify([{ key: "c_user", value: "1" }])).ok, false);
    const good = [{ key: "c_user", value: "1" }, { key: "xs", value: "x" }];
    const w = B.writeCookie(id, JSON.stringify(good));
    assert.equal(w.ok, true);
    assert.equal(w.info.valid, true);
    assert.deepEqual(JSON.parse(B.readCookie(id).cookie), good);
    assert.equal(B.writeCookie("../etc", "[]").status, 404);
  } finally {
    personalityData.remove(id);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("stiker persona: simpan di expressionAI/<Nama>, ganti, hapus, tolak non-gambar", () => {
  const id = "tbot-stk";
  try { personalityData.create({ id, name: "TbotStk", persona: "uji coba bot", wa: false, fb: false }); } catch {}
  const dir = path.join(B.EXPRESSION_ROOT, "TbotStk");
  try {
    assert.equal(B.saveSticker(id, "marah", Buffer.from("bukan gambar bukan gambar")).ok, false);
    const a = B.saveSticker(id, "Marah", PNG);
    assert.equal(a.ok, true);
    assert.ok(fs.existsSync(path.join(dir, "marah.png")));
    assert.equal(B.saveSticker(id, "marah", PNG).replaced, true);
    assert.equal(B.stickersOf(id).items.length, 1);
    assert.ok(B.stickerFile(id, "marah.png"));
    assert.equal(B.stickerFile(id, "../../package.json"), null);
    assert.equal(B.removeSticker(id, "marah.png").ok, true);
    assert.equal(B.stickersOf(id).items.length, 0);
    assert.equal(B.saveSticker(id, "x", Buffer.alloc(5 * 1024 * 1024)).status, 413);
  } finally {
    personalityData.remove(id);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("persona untuk Luxion mendapat semua tools, untuk lainnya tidak", () => {
  const prev = { ...process.env };
  process.env.PERSONA_ID = "rina"; process.env.PERSONA_NAME = "Rina"; process.env.PERSONA_DIR = "/tmp/none";
  const rt = require("../cmds/lib/persona-runtime.cjs");
  const lux = rt.systemInstruction({ luxion: true });
  const other = rt.systemInstruction({ luxion: false });
  assert.match(lux, /jalankan_shell/);
  assert.match(lux, /amagi_perintah/);
  assert.doesNotMatch(other, /jalankan_shell/);
  assert.match(other, /tidak punya akses shell/);
  Object.assign(process.env, prev);
});
