import test from "node:test";
import assert from "node:assert/strict";
import { toFbText, fbPayload } from "../core/fbFormat.js";

test("tebal dan miring diubah ke huruf Unicode", () => {
  assert.equal(toFbText("*Halo* dunia"), "𝗛𝗮𝗹𝗼 dunia");
  assert.equal(toFbText("_miring_ saja"), "𝘮𝘪𝘳𝘪𝘯𝘨 saja");
  assert.equal(toFbText("*Total: 12*"), "𝗧𝗼𝘁𝗮𝗹: 𝟭𝟮");
});
test("tebal miring bersarang", () => {
  assert.equal(toFbText("*a _b_ c*"), "𝗮 𝙗 𝗰");
  assert.equal(toFbText("_a *b* c_"), "𝘢 𝙗 𝘤");
});
test("teks biasa, rumus, snake_case dan kode tidak berubah", () => {
  for (const t of ["3 * 4 * 5", "file_name_x.js", "a*b*c", "harga 5*", "tanpa format", "``` *x* _y_ ```"]) assert.equal(toFbText(t), t);
});
test("tiap baris terpisah dan payload body", () => {
  assert.equal(toFbText("*a*\n*b*"), "𝗮\n𝗯");
  assert.equal(toFbText("*a\nb*"), "*a\nb*");
  assert.deepEqual(fbPayload({ body: "*ok*", attachment: 1 }), { body: "𝗼𝗸", attachment: 1 });
  assert.equal(fbPayload(42), 42);
});
