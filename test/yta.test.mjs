import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { isDurationAllowed, youtubeUrl } = require("../cmds/yta.js");

test("YTA accepts durations up to 10 minutes only", () => {
 assert.equal(isDurationAllowed(600), true);
 assert.equal(isDurationAllowed(601), false);
 assert.equal(isDurationAllowed(0), false);
 assert.equal(isDurationAllowed(Number.NaN), false);
});

test("YTA builds a canonical URL from the selected YouTube video ID", () => {
 assert.equal(youtubeUrl("abcdefghijk"), "https://www.youtube.com/watch?v=abcdefghijk");
 assert.throws(() => youtubeUrl(""), /ID video YouTube tidak valid/);
});
