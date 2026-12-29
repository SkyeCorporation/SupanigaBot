import { test } from "node:test";
import assert from "node:assert/strict";

test("proses anak persona menjawab wa-pair dengan galat PairingError yang ramah", async () => {
  const sent = [];
  process.send = (m) => sent.push(m);
  const { runPersonaChild } = await import("../core/personaChild.js");
  runPersonaChild({ startBot: async () => {}, startFacebook: async () => {} });
  process.emit("message", { type: "wa-pair", id: "t1", phone: "+62 812-3456-7890" });
  for (let i = 0; i < 50 && !sent.some((m) => m.type === "wa-pair-result"); i++) await new Promise((r) => setTimeout(r, 20));
  const r = sent.find((m) => m.type === "wa-pair-result");
  assert.equal(r.id, "t1");
  assert.equal(r.ok, false);
  assert.equal(r.status, 503); // socket belum siap di tes
  assert.match(r.error, /Socket WhatsApp belum siap|terputus/);
  process.emit("message", { type: "wa-pair", id: "t2", phone: "abc" });
  for (let i = 0; i < 50 && !sent.some((m) => m.id === "t2"); i++) await new Promise((r2) => setTimeout(r2, 20));
  assert.equal(sent.find((m) => m.id === "t2").status, 400, "nomor tidak valid ditolak");
  process.exit(0);
});
