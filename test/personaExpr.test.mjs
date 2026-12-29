import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

// Jalankan ai.js dalam proses terpisah agar PERSONA_* di environment berlaku.
const root = path.resolve(import.meta.dirname, "..");
const run = (env) => JSON.parse(execFileSync(process.execPath, ["-e", `
  const ai = require(${JSON.stringify(path.join(root, "cmds/ai.js"))});
  console.log(JSON.stringify(ai._listExpressions().map((e) => e.name).sort()));
`], { env: { ...process.env, NODE_PATH: process.env.NODE_PATH || "", ...env }, encoding: "utf8" }).trim().split("\n").pop());

test("ekspresi: Michelle di akar, persona di folder namanya, tanpa fallback", () => {
  const dir = path.join(root, "expressionAI");
  const made = [path.join(dir, "zzmichelle_tes.png"), path.join(dir, "ZzRina", "senang.png"), path.join(dir, "ZzRina", "marah.jpg")];
  fs.mkdirSync(path.join(dir, "ZzRina"), { recursive: true });
  for (const f of made) fs.writeFileSync(f, "x");
  try {
    assert.ok(run({}).includes("zzmichelle tes"));
    assert.deepEqual(run({ PERSONA_ID: "zzrina", PERSONA_NAME: "ZzRina", PERSONA_DIR: os.tmpdir() }), ["marah", "senang"]);
    assert.deepEqual(run({ PERSONA_ID: "zzrina", PERSONA_NAME: "zzrina", PERSONA_DIR: os.tmpdir() }), ["marah", "senang"], "huruf besar kecil tidak dibedakan");
    assert.deepEqual(run({ PERSONA_ID: "lain", PERSONA_NAME: "Lain", PERSONA_DIR: os.tmpdir() }), [], "bot tanpa folder tidak memakai ekspresi Michelle");
  } finally {
    fs.rmSync(made[0], { force: true });
    fs.rmSync(path.join(dir, "ZzRina"), { recursive: true, force: true });
  }
});
