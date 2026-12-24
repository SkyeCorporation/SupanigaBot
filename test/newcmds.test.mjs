import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

test("rps: aturan menang/kalah/seri dan alias", () => {
  const rps = require("../cmds/rps.js");
  assert.equal(rps._judge("r", "s"), "win");
  assert.equal(rps._judge("p", "r"), "win");
  assert.equal(rps._judge("s", "p"), "win");
  assert.equal(rps._judge("r", "p"), "lose");
  assert.equal(rps._judge("s", "s"), "draw");
  assert.equal(rps._parseChoice("R"), "r");
  assert.equal(rps._parseChoice("gunting"), "s");
  assert.equal(rps._parseChoice("x"), null);
});

test("rps: ronde menang/kalah 3x memakai format dan mengakhiri game", async () => {
  const rps = require("../cmds/rps.js");
  const user = { task: null }; let money = 0;
  const usersData = {
    get: async () => user, setTask: async (_, t) => { user.task = t; }, clearTask: async () => { user.task = null; },
    addMoney: async (_, m) => { money += m; }, maxStat: () => {}, bumpStat: () => {}, getOrCreate: async () => ({}), setGameGroup: async () => {},
    dmThread: async () => null,
  };
  const out = [];
  const api = { platform: "whatsapp", reply: async (t) => out.push(t), sendMessage: async (t) => out.push(t) };
  const event = { senderNumber: "628111", chatJid: "628111@s.whatsapp.net", isGroup: false, platform: "whatsapp" };
  await rps.onStart({ api, args: [], event, usersData, prefix: ".", role: 3 });
  assert.match(out[0], /^# RPS Game\n\n\*Streak\*: 0\n\*Point\*: 0/);
  const orig = Math.random;
  try {
    Math.random = () => 0.99; // bot memilih Scissors
    await rps.onReply({ api, event, text: "r", usersData }); // menang
    assert.match(out.at(-1), /Bot: Scissors,\nKamu: Rock,\n\*Streak:\* 1\n\*Point:\*  0\+1\n\nKamu menang/);
    Math.random = () => 0; // bot memilih Rock
    await rps.onReply({ api, event, text: "p", usersData }); // Paper vs Rock = menang
    assert.match(out.at(-1), /Point:\*  1\+2/);
    for (let i = 1; i <= 3; i++) await rps.onReply({ api, event, text: "s", usersData }); // Scissors vs Rock = kalah
    assert.match(out.at(-2) ?? out.at(-1), /Kamu kalah/);
    assert.match(out.at(-1), /Kamu kalah 3\/3[\s\S]*RPS Game selesai/);
    assert.equal(user.task, null);
    assert.equal(money, 1.5);
  } finally { Math.random = orig; }
});

test("translate: alias bahasa dan parsing romaji", async () => {
  const tr = require("../cmds/translate.js");
  assert.equal(tr._langOf("jepang"), "ja");
  assert.equal(tr._langOf("JA"), "ja");
  assert.equal(tr._langOf("id"), "id");
  assert.equal(tr._langOf("zzz"), null);
  const fake = async () => ({ ok: true, json: async () => [[["米", "Rice", null, null, 1], [null, null, "Kome", "Rice"]], null, "en"] });
  const r = await tr._googleTranslate("Rice", "ja", fake);
  assert.equal(r.text, "米");
  assert.equal(r.romanized, "Kome");
});

test("upscale: skala dan hasil gambar", async () => {
  const up = require("../cmds/upscale.js");
  assert.equal(up._pickScale(100, 100), 4);
  assert.equal(up._pickScale(1500, 1000), 2);
  assert.equal(up._pickScale(3000, 2000), 1);
  const sharp = require("sharp");
  const src = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#f80" } }).png().toBuffer();
  const out = await up._upscaleBuffer(src);
  assert.equal(out.outW, 256);
  assert.equal(out.outH, 192);
});

test("redeem: merry-christmas ada dan achievement 0007 bintang 3", () => {
  const codes = require("../codeRedeem.json");
  const e = codes.find((c) => c.code === "merry-christmas");
  assert.equal(e.reward.money, 67);
  assert.equal(e.achievement, "0007");
  const { getAchievement } = require("../cmds/lib/achievements.js");
  const a = getAchievement("0007");
  assert.equal(a.name, "Snowy Days!");
  assert.equal(a.stars, 3);
});

test("leaderboard: urut, banned dikecualikan, gambar HD", async () => {
  const lb = require("../cmds/leaderboard.js");
  const mk = (id, nama, money, banned = false) => ({ userID: id, nama, money, level: 1, exp: 0, totalChat: id, totalCommand: 0, status: { banned } });
  const users = [mk(1, "A", 10), mk(2, "B", 500), mk(3, "C", 9999, true), mk(4, "D<&>", 50)];
  assert.deepEqual(lb._rank(users, "money").map((r) => r.u.userID), [2, 4, 1]);
  const png = await lb._render(users, "money", 2);
  assert.equal(png.slice(1, 4).toString(), "PNG");
  assert.ok(png.readUInt32BE(16) >= 2400);
  await lb._render([], "level", null);
});

test("c cmoney: set, tambah, kurang, tolak negatif dan non-admin", async () => {
  const c = require("../cmds/c.js");
  let u = { userID: 1, nama: "X", nomor: "62811", money: 100 };
  const usersData = { getByID: async (id) => (id === 1 ? { ...u } : null), set: async (n, d) => { u = { ...u, ...d }; return u; } };
  const out = [];
  const api = { reply: async (t) => out.push(t) };
  const run = (args, role = 3) => c.onStart({ api, event: { senderNumber: "628", chatJid: "x" }, args, groupsData: {}, usersData, config: { admin: [], moderator: [] }, utils: { normalizeNumber: (x) => x }, prefix: ".", role, user: {} });
  await run(["cmoney", "1", "520"]); assert.equal(u.money, 520);
  await run(["cmoney", "1", "+10"]); assert.equal(u.money, 530);
  await run(["cmoney", "1", "-20"]); assert.equal(u.money, 510);
  await run(["cmoney", "1", "-9999"]); assert.equal(u.money, 510); assert.match(out.at(-1), /negatif/);
  await run(["cmoney", "1", "5"], 2); assert.equal(u.money, 510); assert.match(out.at(-1), /Admin Bot/);
  await run(["cmoney", "9", "5"]); assert.match(out.at(-1), /tidak ditemukan/);
});

test("leaderboard: kategori game, aset, gacha memakai extras", async () => {
  const lb = require("../cmds/leaderboard.js");
  const mk = (id, money) => ({ userID: id, nomor: `n${id}`, nama: `U${id}`, money, level: 1, exp: 0, totalChat: 0, totalCommand: 0, status: { banned: false } });
  const users = [mk(1, 100), mk(2, 50), mk(3, 10)];
  const extras = new Map([
    ["n1", { stats: { rps_streak: 3, gacha: 2 }, inventory: 10, owned: 5, stock: 0 }],
    ["n2", { stats: { rps_streak: 9, gsw: 4, mathr_hard: 1 }, inventory: 900, owned: 1, stock: 100 }],
  ]);
  const ids = (mode) => lb._rank(users, mode, extras).map((r) => r.u.userID);
  assert.deepEqual(ids("rps"), [2, 1]); // user tanpa nilai disembunyikan
  assert.deepEqual(ids("asset"), [2, 1, 3]);
  assert.deepEqual(ids("gsw"), [2]);
  assert.deepEqual(ids("mathr"), [2]);
  assert.deepEqual(ids("gacha"), [1]); // hanya counter pull/bulk, bukan isi inventory
  for (const m of Object.keys(lb._modes)) await lb._render(users, m, 1, extras);
});

test("gemini: kuota habis di semua key -> pindah ke model cadangan", async () => {
  const ai = require("../cmds/ai.js");
  process.env.GEMINI_API_KEY = "k1"; process.env.GEMINI_API_KEY_2 = "k2";
  delete process.env.GEMINI_MODEL; delete process.env.GEMINI_FALLBACK_MODELS;
  ai._resetModelCooldown();
  assert.deepEqual(ai._geminiModels(), ["gemini-3.5-flash-lite", "gemini-4-hydrogen"]);
  const calls = [];
  const fake = async (url) => {
    calls.push(decodeURIComponent(url.match(/models\/([^:]+):/)[1]));
    if (/flash-lite/.test(url)) return { ok: false, status: 429, json: async () => ({ error: { message: "You exceeded your current quota" } }) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }) };
  };
  const r = await ai._callGemini({}, fake);
  assert.equal(r.candidates[0].content.parts[0].text, "ok");
  assert.deepEqual(calls, ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", "gemini-4-hydrogen"]);
  calls.length = 0;
  await ai._callGemini({}, fake); // model utama sedang istirahat: langsung ke cadangan
  assert.deepEqual(calls, ["gemini-4-hydrogen"]);
});

test("c cexp: set, tambah, kurang, naik level, tolak non-admin", async () => {
  const c = require("../cmds/c.js");
  const { applyExp } = await import("../core/level.js");
  let u = { userID: 1, nama: "X", nomor: "62811", level: 2, exp: 50 };
  const usersData = {
    getByID: async (id) => (id === 1 ? { ...u } : null),
    setExp: async (_, e) => { const n = applyExp(u.level, 0, e); u = { ...u, level: n.level, exp: n.exp }; return { user: u, leveledUp: n.leveledUp }; },
  };
  const out = [];
  const api = { reply: async (t) => out.push(t) };
  const run = (args, role = 3) => c.onStart({ api, event: { senderNumber: "628", chatJid: "x" }, args, groupsData: {}, usersData, config: { admin: [], moderator: [] }, utils: { normalizeNumber: (x) => x }, prefix: ".", role, user: {} });
  await run(["cexp", "1", "120"]); assert.equal(u.exp, 120); assert.equal(u.level, 2);
  await run(["cexp", "1", "+100"]); assert.equal(u.level, 3); assert.equal(u.exp, 20); // 220 - 200 (batas level 2)
  await run(["cexp", "1", "-999"]); assert.equal(u.exp, 0); assert.equal(u.level, 3);
  await run(["cexp", "1", "5"], 2); assert.match(out.at(-1), /Admin Bot/);
  await run(["cexp", "9", "5"]); assert.match(out.at(-1), /tidak ditemukan/);
});

test("kartu profil: palet mengikuti warna dominan sampul dan semua data tampil", async () => {
  const sharp = require("sharp");
  const { paletteFromImage, renderProfileCard } = require("../cmds/lib/profile-card.js");
  const hue = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (!d) return 0;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  const blue = await sharp({ create: { width: 200, height: 100, channels: 3, background: "#1e40ff" } }).png().toBuffer();
  const red = await sharp({ create: { width: 200, height: 100, channels: 3, background: "#ff2a2a" } }).png().toBuffer();
  const tb = await paletteFromImage(blue);
  const tr = await paletteFromImage(red);
  assert.ok(Math.abs(hue(tb.a) - 230) < 25, `biru: ${tb.a}`);
  assert.ok(hue(tr.a) < 15 || hue(tr.a) > 345, `merah: ${tr.a}`);
  const gray = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#808080" } }).png().toBuffer();
  assert.equal((await paletteFromImage(gray)).source, "neutral");
  const base = { name: "U", userID: 2, money: 5, level: 1, exp: 0, expToNext: 100, totalChat: 1, totalCommand: 1, totalAch: 2, rein: 1, warns: 3 };
  const img = await renderProfileCard({ ...base, coverBuffer: blue });
  assert.equal((await sharp(img).metadata()).width, 2100);
  await renderProfileCard(base);
});

test("vanity: aturan huruf, angka, panjang", () => {
  const { validateVanity } = require("../cmds/lib/vanity-store.cjs");
  assert.deepEqual(validateVanity("Luxion1"), { ok: true, value: "Luxion1" });
  assert.deepEqual(validateVanity("@abc"), { ok: true, value: "abc" });
  assert.equal(validateVanity("12345678").ok, false); // angka saja
  assert.equal(validateVanity("abcdefghi").ok, false); // 9 karakter
  assert.equal(validateVanity("ab").ok, true); // minimal 2
  assert.equal(validateVanity("a").ok, false);
  assert.equal(validateVanity("a b c").ok, false);
  assert.equal(validateVanity("ab_cd").ok, false);
  assert.equal(validateVanity("abcdefg8").ok, true);
});

test("setname: batas 14 karakter dan karakter yang diizinkan", () => {
  const { _validateName } = require("../cmds/setname.js");
  assert.equal(_validateName("Demian_01-x").ok, true);
  assert.equal(_validateName("abcdefghijklmn").ok, true); // 14
  assert.equal(_validateName("a").ok, false); // minimal 2
  assert.equal(_validateName("abcdefghijklmno").ok, false); // 15
  assert.equal(_validateName("Luxion Skye").ok, false); // spasi
  assert.equal(_validateName("Luxion!").ok, false);
  assert.equal(_validateName("Lúxion").ok, false);
});

test("status: tanpa foto kustom selalu memakai template, bukan PP WhatsApp", async () => {
  const { resolveAvatarUrl, TEMPLATE_JPG } = require("../cmds/lib/user-status.js");
  let called = false;
  const api = { platform: "whatsapp", profilePictureUrl: async () => { called = true; return "https://x/pp.jpg"; } };
  const url = await resolveAvatarUrl(api, { nomor: "62800", avatar: null });
  assert.equal(called, false);
  assert.equal(url, `file://${TEMPLATE_JPG}`);
  assert.equal(await resolveAvatarUrl(api, { nomor: "62800", avatar: "https://i.ibb.co/a.jpg" }), "https://i.ibb.co/a.jpg");
});

test("setv: harga 12, refund bila gagal, biaya tetap bila berhasil", async () => {
  const setv = require("../cmds/setv.js");
  assert.equal(setv.config.price, 12);
  const store = require("../cmds/lib/vanity-store.cjs");
  const taken = new Set(["dipakai1"]);
  store.setVanity = async (_, v) => { if (v && taken.has(v)) throw new Error("sudah dipakai user lain"); };
  store.getVanity = async () => null;
  let money = 0;
  const usersData = { addMoney: async (_, m) => { money += m; } };
  const out = [];
  const run = async (arg) => { const event = { senderNumber: "62800", charged: 13.8 }; await setv.onStart({ api: { reply: async (t) => out.push(t) }, args: arg ? [arg] : [], event, usersData, prefix: "." }); };
  await run("dipakai1"); assert.equal(money, 13.8); // sudah dipakai -> refund
  await run("123"); assert.ok(Math.abs(money - 27.6) < 1e-9); // angka saja -> refund
  await run(""); assert.ok(Math.abs(money - 41.4) < 1e-9); // lihat info -> refund
  await run("bebas12"); assert.ok(Math.abs(money - 41.4) < 1e-9); // berhasil -> tidak refund
  assert.match(out.at(-1), /@bebas12.*Biaya: \$13.8/);
});

test("menu: harga memakai tanda $", () => {
  const fs = require("node:fs");
  assert.match(fs.readFileSync(new URL("../cmds/menu.js", import.meta.url), "utf8"), /`\$\$\{command\.price/);
});

test("shopNotice: format Shop Information", () => {
  const { shopNotice } = require("../cmds/lib/shopNotice.js");
  const t = shopNotice({ id: 7, itemType: "arkn", name: "Exusiai", star: 6 }, { status: "Ditolak!", reason: "Melanggar" });
  assert.match(t, /# Shop Information/);
  assert.match(t, /Status: Ditolak!/);
  assert.match(t, /Type: Arkn/);
  assert.match(t, /Item: Exusiai ★★★★★★/);
  assert.match(t, /Alasan: "Melanggar"/);
});
