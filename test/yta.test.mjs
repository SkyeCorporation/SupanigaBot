import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { isDurationAllowed, normalizeProxyUrl, youtubeUrl } = require("../cmds/yta.js");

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

test("YTA accepts credentialed proxy entries in host:port:user:pass form", () => {
 const proxy = new URL(normalizeProxyUrl("192.0.2.1:6014:test-user:test-pass"));
 assert.equal(proxy.protocol, "http:");
 assert.equal(proxy.hostname, "192.0.2.1");
 assert.equal(proxy.port, "6014");
 assert.equal(proxy.username, "test-user");
 assert.equal(proxy.password, "test-pass");
 assert.throws(() => normalizeProxyUrl("not-a-proxy"), /Format proxy tidak valid/);
});
