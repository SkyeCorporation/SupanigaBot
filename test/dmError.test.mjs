import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

test("nya dm: galat asli ditampilkan, bukan saran palsu", async () => {
  const nya = require("../cmds/nya.js");
  const out = [];
  const api = {
    reply: async (m) => out.push(m),
    sendMessage: async (m, to) => { if (to) throw new Error("(#551) Pengguna ini tidak tersedia"); out.push(m); },
  };
  const usersData = { dmThread: async () => "THREAD9" };
  await nya.onStart({ api, event: { isGroup: true, senderNumber: "fb123", platform: "facebook" }, args: ["dm"], usersData });
  const msg = out.find((m) => /Gagal/.test(m));
  assert.match(msg, /Alasan: \(#551\) Pengguna ini tidak tersedia/);
  assert.match(msg, /tujuan: THREAD9/);
  assert.doesNotMatch(msg, /Kirim pesan ke bot secara pribadi lebih dulu/);
});
