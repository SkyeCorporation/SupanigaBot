import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { isDurationAllowed } = require("../cmds/yta.js");

test("YTA accepts durations up to 10 minutes only", () => {
 assert.equal(isDurationAllowed(600), true);
 assert.equal(isDurationAllowed(601), false);
 assert.equal(isDurationAllowed(0), false);
 assert.equal(isDurationAllowed(Number.NaN), false);
});
