import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createMichelleWeb, parseTurn, buildSystemInstruction, EMOTIONS } from "../core/michelleWeb.js";

const gem = (obj) => ({ candidates: [{ content: { parts: [{ text: typeof obj === "string" ? obj : JSON.stringify(obj) }] } }] });

test("parseTurn: JSON valid, kode blok, dan teks biasa", () => {
  const a = parseTurn('{"heard":"halo","text":"Hmph, apa?","style":"ketus","emotion":"angry","motion":"shake"}');
  assert.deepEqual([a.heard, a.text, a.emotion, a.motion], ["halo", "Hmph, apa?", "angry", "shake"]);
  const b = parseTurn('```json\n{"text":"hai","emotion":"tidakada","motion":"???"}\n```');
  assert.equal(b.emotion, "neutral");
  assert.equal(b.motion, "none");
  assert.ok(b.style.length > 0);
  const c = parseTurn("jawaban tanpa json");
  assert.equal(c.text, "jawaban tanpa json");
  assert.ok(EMOTIONS.includes(c.emotion));
});

test("buildSystemInstruction: Luxion, tsundere, mode telepon singkat", () => {
  const call = buildSystemInstruction({ mode: "call" });
  assert.match(call, /Luxion/);
  assert.match(call, /tsundere/i);
  assert.match(call, /TELEPON/);
  assert.match(buildSystemInstruction({ mode: "chat" }), /MODE: CHAT/);
});

test("giliran suara: audio dikirim ke Gemini sebagai lampiran, tidak disimpan, ingatan teks bertahan", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "esd-"));
  const historyFile = path.join(dir, "h.json");
  const calls = [];
  const web = createMichelleWeb({
    historyFile,
    keys: () => ["k1"],
    callGemini: async (body) => { calls.push(body); return gem({ heard: "halo michelle", text: "Hmph, apa?", style: "ketus", emotion: "smug", motion: "tilt" }); },
    speak: async (text, style) => ({ wav: Buffer.from("RIFFfake"), rate: 24000, text, style }),
  });
  const wav = Buffer.from("RIFF....WAVEfmt secret-audio-bytes");
  const r1 = await web.turn({ audio: { buffer: wav, mime: "audio/wav" }, mode: "call", wantVoice: true });
  assert.equal(r1.heard, "halo michelle");
  assert.equal(r1.emotion, "smug");
  assert.ok(r1.audio?.wav);
  const sent = calls[0].contents.at(-1).parts[0].inlineData;
  assert.equal(sent.mimeType, "audio/wav");
  assert.equal(Buffer.from(sent.data, "base64").toString(), wav.toString());

  // audio tidak pernah masuk ke file ingatan
  const disk = fs.readFileSync(historyFile, "utf8");
  assert.ok(!disk.includes("secret-audio-bytes") && !disk.includes(sent.data));
  assert.match(disk, /halo michelle/);

  // giliran kedua membawa ingatan sebelumnya
  await web.turn({ text: "kamu ingat aku bilang apa?", mode: "chat" });
  const second = calls[1].contents;
  assert.equal(second.length, 3);
  assert.equal(second[0].parts[0].text, "halo michelle");
  assert.equal(second[1].role, "model");

  const hist = web.history();
  assert.deepEqual(hist.map((m) => m.role), ["user", "michelle", "user", "michelle"]);
  web.clear();
  assert.equal(web.history().length, 0);
});

test("validasi: kosong, audio terlalu besar, format salah, tanpa key, TTS gagal tetap membalas teks", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "esd-"));
  const base = { historyFile: path.join(dir, "h.json"), callGemini: async () => gem({ text: "ok" }) };
  const web = createMichelleWeb({ ...base, keys: () => ["k"], speak: async () => { throw new Error("kuota habis"); } });
  await assert.rejects(web.turn({ text: "  " }), /kosong/i);
  await assert.rejects(web.turn({ audio: { buffer: Buffer.alloc(11 * 1024 * 1024), mime: "audio/wav" } }), /terlalu besar/i);
  await assert.rejects(web.turn({ audio: { buffer: Buffer.from("x"), mime: "video/mp4" } }), /format/i);
  const r = await web.turn({ text: "hai", wantVoice: true });
  assert.equal(r.text, "ok");
  assert.equal(r.audio, null);
  assert.match(r.voiceError, /kuota/);
  const none = createMichelleWeb({ ...base, keys: () => [], speak: async () => ({}) });
  await assert.rejects(none.turn({ text: "hai" }), /GEMINI_API_KEY/);
});

test("removeStutter menghapus gaya gagap tetapi menjaga kata berulang yang wajar", async () => {
  const { removeStutter } = await import("../core/michelleWeb.js");
  assert.equal(removeStutter("B-bukan begitu! T-tidak, a-ada apa? Ba-bakaa... B-b-bukan"), "Bukan begitu! Tidak, ada apa? Bakaa... Bukan");
  assert.equal(removeStutter("sehari-hari anak-anak"), "sehari-hari anak-anak");
});
