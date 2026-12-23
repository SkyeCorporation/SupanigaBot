import test from "node:test";
import assert from "node:assert/strict";
import { __sendFbPayload } from "../core/facebook.js";

test("DM FB: HTTP gagal -> jatuh ke MQTT", async () => {
  const calls = [];
  const api = {
    sendMessage: async () => { throw new Error("[object Object]"); },
    sendMessageMqtt: async (t, id) => { calls.push([t, id]); return { threadID: id }; },
  };
  const r = await __sendFbPayload(api, "halo", "123", undefined, true);
  assert.equal(r.threadID, "123");
  assert.deepEqual(calls, [["halo", "123"]]);
});

test("DM FB: semua gagal -> pesan error berisi petunjuk", async () => {
  const api = { sendMessage: async () => { throw new Error("[object Object]"); }, sendMessageMqtt: async () => { throw new Error("x"); } };
  await assert.rejects(__sendFbPayload(api, "halo", "9", undefined, true), /Message Requests/);
});
