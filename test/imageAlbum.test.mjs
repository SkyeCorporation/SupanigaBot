import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { sendImageAlbum } = require("../cmds/lib/imageAlbum.js");

test("sends multiple images under one album parent in order", async () => {
 const sent = [];
 const parentKey = { id: "album-1", remoteJid: "chat" };
 const api = {
  async sendMessage(content) {
   sent.push(content);
   if (content.album) return { key: parentKey };
  },
 };
 const images = [
  { buffer: Buffer.from("one"), caption: "first" },
  { buffer: Buffer.from("two"), caption: "second" },
 ];

 assert.deepEqual(await sendImageAlbum(api, images), []);
 assert.deepEqual(sent[0], { album: { expectedImageCount: 2 } });
 assert.equal(sent[1].albumParentKey, parentKey);
 assert.equal(sent[2].albumParentKey, parentKey);
 assert.deepEqual(sent.slice(1).map(({ caption }) => caption), ["first", "second"]);
});

test("sends a single image without creating an album", async () => {
 const sent = [];
 const api = { async sendMessage(content) { sent.push(content); } };
 const image = { buffer: Buffer.from("one"), caption: "only" };

 assert.deepEqual(await sendImageAlbum(api, [image]), []);
 assert.deepEqual(sent, [{ image: image.buffer, caption: image.caption }]);
});
