import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as R from "../core/michelleRepair.js";

const entry = (message, code = "ERR", script = "core/x.js:1") => ({ time: new Date().toISOString(), message, code, script });
const reset = () => { try { fs.unlinkSync(R.TASK_PATH); } catch {} };

test("maskSecrets menyamarkan key, token, dan cookie", () => {
  const t = R.maskSecrets("key=AIzaSyA1234567890123456789012345 ghp_abcdefghijklmnopqrstuvwxyz1234 c_user=100123 xs=abc%3Adef");
  assert.doesNotMatch(t, /AIza|ghp_|100123|abc%3A/);
});

test("classifyIntent: setuju, tolak, selesai, ambigu", () => {
  for (const s of ["ya", "oke gas", "Setuju, silakan lanjutkan", "boleh sikat", "iya kerjakan"]) assert.equal(R.classifyIntent(s), "yes", s);
  for (const s of ["tidak", "jangan dulu", "gak usah", "nanti dulu ya", "belum setuju"]) assert.equal(R.classifyIntent(s), "no", s);
  for (const s of ["sudah", "udah beres", "done"]) assert.equal(R.classifyIntent(s), "done", s);
  assert.equal(R.classifyIntent("cuaca bagus hari ini"), null);
});

test("heuristicCategory: cookie dan apikey selalu butuh admin", () => {
  assert.equal(R.heuristicCategory(entry("Cookie expired, checkpoint")), "needs_cookie");
  assert.equal(R.heuristicCategory(entry("API key not valid")), "needs_apikey");
  assert.equal(R.heuristicCategory(entry("mqtt listen gagal", "X", "core/facebook.js")), "restart_facebook");
});

test("pipeline dua otak menulis Task.json; pagar kategori menolak AI meloloskan cookie jadi otomatis", async () => {
  reset();
  const calls = [];
  const fetchImpl = async (url, init) => {
    const key = init.headers["x-goog-api-key"];
    calls.push(key);
    const body = JSON.parse(init.body);
    const sys = body.systemInstruction.parts[0].text;
    const sig = R.signatureOf(entry("Cookie expired", "FB", "core/facebook.js"));
    const out = sys.startsWith("Kamu Otak A")
      ? { summary: "ringkas", issues: [{ sig, title: "Cookie habis", cause: "c", solution: "ganti cookie", category: "restart_facebook" }] }
      : { received: true, tasks: [{ sig, title: "Cookie habis", category: "restart_facebook", steps: ["ganti"], solution: "ganti cookie" }] };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }) };
  };
  const env = { GEMINI_API_KEY: "AIzaAAAAAAAAAAAAAAAAAAAAAAAA", GEMINI_API_KEY_2: "AIzaBBBBBBBBBBBBBBBBBBBBBBBB" };
  const r = await R.processErrors([entry("Cookie expired", "FB", "core/facebook.js")], { fetchImpl, env });
  assert.equal(r.mode, "dua-otak");
  assert.ok(calls.includes(env.GEMINI_API_KEY) && calls.includes(env.GEMINI_API_KEY_2));
  const file = JSON.parse(fs.readFileSync(R.TASK_PATH, "utf8"));
  assert.equal(file.tasks.length, 1);
  assert.equal(file.tasks[0].category, "needs_cookie");
  assert.equal(file.tasks[0].status, "pending");
  assert.doesNotMatch(JSON.stringify(file), /AIzaAAAA|AIzaBBBB/);
  reset();
});

test("tanpa AI tetap membuat tugas (heuristik)", async () => {
  reset();
  const r = await R.processErrors([entry("fetch failed ECONNRESET")], { env: {}, fetchImpl: async () => { throw new Error("x"); } });
  assert.equal(r.mode, "heuristic");
  assert.equal(r.tasks.length, 1);
  reset();
});

test("persetujuan -> perbaikan otomatis; cookie dieskalasi satu per satu; penolakan pindah admin", async () => {
  reset();
  await R.processErrors([entry("mqtt gagal", "FB", "core/facebook.js"), entry("Cookie expired checkpoint", "FB2", "core/x.js")], { env: {}, fetchImpl: async () => { throw new Error("x"); } });
  const sent = [];
  const sock = { sendMessage: async (jid, m) => sent.push([jid, m.text]) };
  // pasang state persetujuan seperti requestApproval, tanpa menunggu jeda kirim
  let st = R.readStore();
  st.state.approvals[R.LUXION_NUMBER] = { askedAt: Date.now(), taskIds: st.tasks.map((t) => t.id) };
  R.writeStore(st);
  const actions = { restart_facebook: async () => ({ ok: true, note: "mulai ulang" }) };
  const order = [R.LUXION_NUMBER, "6285814194251"];
  const reply = await R.handleAdminReply({ number: R.LUXION_NUMBER, text: "oke gas kerjakan", sock, actions, order });
  assert.match(reply, /Berhasil \(1\)/);
  assert.match(reply, /Belum selesai \(1\)/);
  st = R.readStore();
  const cookie = st.tasks.find((t) => t.category === "needs_cookie");
  assert.ok(["needs_admin", "waiting_admin"].includes(cookie.status));
  assert.equal(st.tasks.find((t) => t.category === "restart_facebook").status, "done");

  // eskalasi manual ke admin pertama, lalu ditolak, lalu admin ke-2 menerima
  await new Promise((r) => setTimeout(r, 100));
  assert.match(sent.at(-1)[1], /bersedia membantu/);
  assert.doesNotMatch(sent.at(-1)[1], /AIza/);
  const no = await R.handleAdminReply({ number: R.LUXION_NUMBER, text: "gabisa sekarang, tidak", sock, order });
  assert.match(no, /admin lain/);
  await new Promise((r) => setTimeout(r, 50));
  st = R.readStore();
  assert.deepEqual(st.tasks.find((t) => t.id === cookie.id).escalation.refused, [R.LUXION_NUMBER]);
  reset();
});

test("memori penuh -> tugas selesai dipadatkan jadi daftar sudah/belum", () => {
  const s = { tasks: [], ledger: { done: [], notDone: [] }, state: { approvals: {}, escalations: {} } };
  for (let i = 0; i < 14; i++) s.tasks.push({ sig: `s${i}`, title: `selesai ${i}`, status: "done", doneAt: "x" });
  s.tasks.push({ sig: "o", title: "belum", status: "pending", category: "code_bug", solution: "x".repeat(900), evidence: [1, 2, 3] });
  assert.equal(R.compactIfFull(s), true);
  assert.equal(s.tasks.length, 1);
  assert.equal(s.ledger.done.length, 14);
  assert.equal(s.ledger.notDone[0].title, "belum");
  assert.match(R.ledgerText({ ...s }), /Sudah dikerjakan \(14\)/);
});
