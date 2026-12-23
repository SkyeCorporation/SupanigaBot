import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const grp = createRequire(import.meta.url)("../cmds/lib/gameGroup.js");

test("jawaban game: DM selalu, grup hanya Facebook + reply", () => {
  assert.equal(grp.acceptsAnswer({ isGroup: false, platform: "whatsapp" }, null), true);
  assert.equal(grp.acceptsAnswer({ isGroup: true, platform: "whatsapp" }, "x"), false);
  assert.equal(grp.acceptsAnswer({ isGroup: true, platform: "facebook" }, null), false);
  assert.equal(grp.acceptsAnswer({ isGroup: true, platform: "facebook" }, "mid"), true);
});
