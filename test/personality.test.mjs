import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { shouldRespond, isRegistCommand, otherBotRegistMessage } from "../core/permissions.js";
import { validateName, validatePersona, parseCookie, uniqueId, slugify } from "../core/personality.js";
import { callNames } from "../core/michelleNames.js";

const require = createRequire(import.meta.url);

test("registrasi grup per bot: bot lain diam, termasuk untuk admin", () => {
  const group = { status: { regist: true, regBot: "rina" } };
  const user = { status: {} };
  assert.deepEqual(shouldRespond({ roleLevel: 0, user, group, isGroup: true, botId: "michelle" }), { ok: false, reason: "group_other_bot", owner: "rina" });
  assert.equal(shouldRespond({ roleLevel: 3, user, group, isGroup: true, botId: "michelle" }).reason, "group_other_bot");
  assert.equal(shouldRespond({ roleLevel: 0, user, group, isGroup: true, botId: "rina" }).ok, true);
  // data lama tanpa regBot = milik Michelle
  const legacy = { status: { regist: true } };
  assert.equal(shouldRespond({ roleLevel: 0, user, group: legacy, isGroup: true, botId: "michelle" }).ok, true);
  assert.equal(shouldRespond({ roleLevel: 0, user, group: legacy, isGroup: true, botId: "rina" }).reason, "group_other_bot");
  // grup belum diregistrasi: perilaku lama
  assert.equal(shouldRespond({ roleLevel: 0, user, group: { status: {} }, isGroup: true, botId: "rina" }).reason, "group_unregistered");
  assert.equal(shouldRespond({ roleLevel: 3, user, group: { status: {} }, isGroup: true, botId: "rina" }).ok, true);
  assert.equal(shouldRespond({ roleLevel: 0, user, group: null, isGroup: false, botId: "rina" }).ok, true);
});

test("hanya .c gr / .c ugr yang diteruskan ke bot lain; pesan resmi", () => {
  assert.equal(isRegistCommand("c", ["gr"]), true);
  assert.equal(isRegistCommand("C", ["UGR", "3"]), true);
  assert.equal(isRegistCommand("c", ["gi"]), false);
  assert.equal(isRegistCommand("ping", []), false);
  assert.equal(
    otherBotRegistMessage("Michelle"),
    "# Group Registration\n\nGroup ini telah masuk kedalam data *Michelle* mohon melakukan unregistrasi menggunakan bot itu terlebih dahulu",
  );
});

test("validasi nama, personality, cookie", () => {
  assert.equal(validateName("Rina").ok, true);
  assert.equal(validateName("R").ok, false);
  assert.equal(validateName("a".repeat(25)).ok, false);
  assert.equal(validateName("Rina!").ok, false);
  assert.equal(validateName("  Rina   Sky ").value, "Rina Sky");
  assert.equal(validatePersona("pendek").ok, false);
  assert.equal(validatePersona("Kamu adalah barista ramah.").ok, true);
  assert.deepEqual(parseCookie(""), { ok: true, value: null });
  assert.equal(parseCookie("bukan json").ok, false);
  assert.equal(parseCookie("[]").ok, false);
  assert.equal(parseCookie('[{"key":"c_user","value":"1"}]').ok, false);
  assert.equal(parseCookie('[{"key":"c_user","value":"1"},{"key":"xs","value":"2"}]').ok, true);
  assert.equal(parseCookie('{"cookies":[{"name":"c_user","value":"1"},{"name":"xs","value":"2"}]}').ok, true);
});

test("id unik dan nama panggilan persona", () => {
  assert.equal(slugify("Rina Sky"), "rina-sky");
  assert.equal(uniqueId("Rina", ["michelle"]), "rina");
  assert.equal(uniqueId("Rina", ["michelle", "rina", "rina-2"]), "rina-3");
  assert.notEqual(uniqueId("Michelle", ["michelle"]), "michelle");
  assert.deepEqual(callNames("Rina Sky"), ["rina sky", "rina"]);
  assert.ok(callNames("").includes("michelle"));
});

test("persona runtime: instruksi memakai nama dan karakter persona", () => {
  process.env.PERSONA_ID = "rina";
  process.env.PERSONA_NAME = "Rina";
  process.env.PERSONA_DIR = "/tmp/__tidak_ada__";
  delete require.cache[require.resolve("../cmds/lib/persona-runtime.cjs")];
  const rt = require("../cmds/lib/persona-runtime.cjs");
  assert.equal(rt.isPersona, true);
  const text = rt.systemInstruction({ isGroup: true });
  assert.match(text, /Kamu adalah Rina/);
  assert.doesNotMatch(text, /Michelle dari Laboratorium/);
  assert.match(text, /KONTEKS GRUP/);
  delete process.env.PERSONA_ID; delete process.env.PERSONA_NAME; delete process.env.PERSONA_DIR;
});

test(".c gr: bot pemilik grup mendaftarkan atas namanya sendiri", async () => {
  const c = require("../cmds/c.js");
  const replies = [];
  const calls = [];
  const mk = (group) => ({
    api: { reply: async (t) => replies.push(String(t?.text ?? t)) },
    event: { isGroup: true, chatJid: "1@g.us", senderNumber: "628" },
    args: ["gr"], role: 3, prefix: ".", config: { admin: [] }, utils: {},
    usersData: {},
    groupsData: {
      get: async () => group,
      regist: async (id, bot) => { calls.push(["regist", id, bot]); return { ...group, groupName: "G", gid: 5 }; },
      unregist: async (id) => { calls.push(["unregist", id]); return group; },
    },
  });
  await c.onStart(mk({ groupID: "1@g.us", groupName: "G", gid: 5, status: { regist: true, regBot: "michelle" } }));
  // BOT_ID proses tes = michelle (pemilik): tidak ditolak
  assert.equal(calls[0]?.[0], "regist");
  assert.equal(calls[0][2], "michelle");
});
