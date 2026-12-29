import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyFbThread, __sendFbPayload } from "../core/facebook.js";

test("DM tidak dianggap grup hanya karena threadID berbeda dari senderID", () => {
  const dm = classifyFbThread({ threadID: "999", senderID: "111", participantIDs: ["111", "222"], threadName: "Budi" });
  assert.equal(dm.privateChat, true);
  assert.equal(classifyFbThread({ threadID: "999", senderID: "111", isGroup: false, participantIDs: ["1", "2", "3"] }).privateChat, true, "isGroup eksplisit false menang");
  assert.equal(classifyFbThread({ threadID: "111", senderID: "111" }).privateChat, true);
  assert.equal(classifyFbThread({ threadID: "999", senderID: "111", participantIDs: ["1", "2"], threadName: "x" }).privateChat, true, "dua peserta dan nama thread bukan grup");
});

test("grup sungguhan tetap dikenali", () => {
  assert.equal(classifyFbThread({ threadID: "999", senderID: "111", isGroup: true }).isGroup, true);
  assert.equal(classifyFbThread({ threadID: "999", senderID: "111", participantIDs: ["1", "2", "3"] }).isGroup, true);
});

test("balasan terkutip gagal -> kirim biasa sekali, tanpa pesan ganda", async () => {
  const calls = [];
  const api = { sendMessage(...a) { calls.push(a); if (a[2] === "mid") return Promise.reject(new Error("MessageID should be string")); return Promise.resolve({ messageID: "ok" }); } };
  const r = await __sendFbPayload(api, "halo", "T1", "mid", false, true);
  assert.equal(r.messageID, "ok");
  assert.equal(calls.length, 2);
  assert.equal(calls[0][2], "mid");
  assert.equal(calls[1][1], "T1");
});

test("balasan terkutip sukses -> hanya satu panggilan", async () => {
  let n = 0;
  const api = { sendMessage() { n++; return Promise.resolve({ messageID: "ok" }); } };
  await __sendFbPayload(api, "halo", "T1", "mid", false, true);
  assert.equal(n, 1);
});

test("DM: bila kirim biasa gagal, dicoba sebagai chat satu orang (isSingleUser)", async () => {
  const calls = [];
  const api = { sendMessage(...a) { calls.push(a); return a[3] === true ? Promise.resolve({ messageID: "ok" }) : Promise.reject(new Error("tolak")); } };
  const r = await __sendFbPayload(api, "halo", "U1", undefined, false, true);
  assert.equal(r.messageID, "ok");
  assert.ok(calls.at(-1)[3] === true);
});

test("indikator mengetik dinyalakan lalu dimatikan di sekitar pengiriman, kegagalannya tidak menggagalkan kirim", async () => {
  const typing = [];
  const api = {
    sendMessage: () => Promise.resolve({ messageID: "ok" }),
    sendTypingIndicator: (on, t) => { typing.push([on, t]); return Promise.reject(new Error("mqtt belum tersambung")); },
  };
  const r = await __sendFbPayload(api, "halo", "T7", undefined, false, false);
  assert.equal(r.messageID, "ok");
  assert.deepEqual(typing, [[true, "T7"], [false, "T7"]]);
});
