import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as A from "../core/amagi.js";
import * as R from "../core/michelleRepair.js";

const env = { GEMINI_API_KEY: "AIzaAAAAAAAAAAAAAAAAAAAAAAAA", GEMINI_API_KEY_2: "AIzaBBBBBBBBBBBBBBBBBBBBBBBB", GEMINI_API_KEY_3: "AIzaCCCCCCCCCCCCCCCCCCCCCCCC" };
const okFetch = (text) => async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) });
const cleanup = () => { for (const f of [A.AMAGI_FILE, R.TASK_PATH]) try { fs.unlinkSync(f); } catch {} };

test("pool key bergiliran (tidak menumpuk di satu key)", () => {
  A.__resetKeyState();
  const seen = [A.pickKeys(1, env)[0], A.pickKeys(1, env)[0], A.pickKeys(1, env)[0], A.pickKeys(1, env)[0]];
  assert.equal(new Set(seen.slice(0, 3)).size, 3);
  assert.equal(seen[3], seen[0]);
});

test("key kena kuota diistirahatkan dan panggilan pindah ke key lain", async () => {
  A.__resetKeyState();
  const used = [];
  const f = async (url, init) => {
    const k = init.headers["x-goog-api-key"]; used.push(k);
    if (k === env.GEMINI_API_KEY) return { ok: false, status: 429, json: async () => ({ error: { message: "quota exceeded" } }) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "hai" }] } }] }) };
  };
  const out = await A.askBrain(1, { system: "s", user: "u", key: env.GEMINI_API_KEY, fetchImpl: f, env });
  assert.equal(out, "hai");
  assert.ok(used.length >= 2);
  const s = await A.status({ env });
  assert.equal(s.keysResting, 1);
  A.__resetKeyState();
});

test("daftar brain: Gemini siap, NVIDIA mati tanpa key; ganti ditolak bila mati", async () => {
  cleanup();
  const rows = A.listBrains(env);
  assert.equal(rows[0].ready, true);
  assert.equal(rows.find((r) => r.id === 2).ready, false);
  assert.throws(() => A.setBrain(2, env), /belum bisa dipakai/);
  const env2 = { ...env, NVIDIA_API_KEY: "nvapi-xxxxxxxxxxxxxxxx" };
  assert.equal(A.setBrain(3, env2), 3);
  assert.equal(A.getBrain(), 3);
  const seen = [];
  const f = async (url, init) => { seen.push(url); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "OK" } }] }) }; };
  const st = await A.status({ live: true, fetchImpl: f, env: env2 });
  assert.match(seen[0], /integrate\.api\.nvidia\.com|generativelanguage/);
  assert.equal(st.brains.find((b) => b.id === 3).online, true);
  assert.match(A.statusText(st), /Kimi K3\.1 Pro: menyala/);
  cleanup();
});

test("perintah hanya untuk Luxion; perintah Luxion menjalankan aksi aman dan dilaporkan", async () => {
  cleanup();
  const no = await A.runCommand("perbaiki", { isLuxion: false });
  assert.equal(no.ok, false);
  await R.processErrors([{ time: "x", message: "mqtt gagal", code: "FB", script: "core/facebook.js" }], { env: {}, fetchImpl: async () => { throw new Error("x"); } });
  let ran = 0;
  const actions = { restart_facebook: async () => { ran++; return { ok: true, note: "mulai ulang" }; } };
  const r = await A.runCommand("kerjakan semua perbaikan", { isLuxion: true, env, actions, fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(r.ok, true);
  assert.ok(r.aksi.includes("jalankan_perbaikan"));
  assert.equal(ran, 1);
  assert.match(r.hasil, /Berhasil \(1\)/);
  assert.equal(R.readStore().reports.length, 1);
  cleanup();
});
