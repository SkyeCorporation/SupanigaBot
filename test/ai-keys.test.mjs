import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ai = require("../cmds/ai.js");

test("Gemini memakai key 2 dan 3 bila key sebelumnya error", async () => {
  Object.assign(process.env, { GEMINI_API_KEY: "k1", GEMINI_API_KEY_2: "k2", GEMINI_API_KEY_3: "k3" });
  assert.deepEqual(ai._geminiKeys(), ["k1", "k2", "k3"]);
  const used = [];
  const fakeFetch = async (url) => {
    const key = new URL(url).searchParams.get("key");
    used.push(key);
    if (key !== "k3") return { ok: false, status: 429, json: async () => ({ error: { message: "quota" } }) };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "hai" }] } }] }) };
  };
  const result = await ai._callGemini({}, fakeFetch);
  assert.deepEqual(used, ["k1", "k2", "k3"]);
  assert.equal(result.candidates[0].content.parts[0].text, "hai");
});

test("Semua key error -> error berisi detail tiap key", async () => {
  const fakeFetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
  await assert.rejects(ai._callGemini({}, fakeFetch), /API key 1.*API key 2.*API key 3/);
});
