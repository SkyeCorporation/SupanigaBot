/**
 * Pemuat .env tanpa dependensi. Dipakai app.js (import pertama) dan launcher index.js.
 * Urutan: variabel dari panel hosting menang; .env hanya mengisi yang belum ada/kosong.
 * File yang dibaca: .env, lalu .env.local (menimpa .env) di folder root bot.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function parseEnv(text) {
  const out = {};
  for (const rawLine of String(text).replace(/^﻿/, "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    const q = value[0];
    if ((q === '"' || q === "'") && value.lastIndexOf(q) > 0) {
      value = value.slice(1, value.lastIndexOf(q));
      if (q === '"') value = value.replace(/\\n/g, "\n").replace(/\\"/g, '"');
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    out[m[1]] = value;
  }
  return out;
}

export function loadEnvFiles(dir = ROOT) {
  const loaded = [];
  const merged = {};
  for (const name of [".env", ".env.local"]) {
    const file = path.join(dir, name);
    try {
      if (!fs.statSync(file).isFile()) continue;
      Object.assign(merged, parseEnv(fs.readFileSync(file, "utf8")));
      loaded.push(name);
    } catch {}
  }
  let applied = 0;
  for (const [key, value] of Object.entries(merged)) {
    if (value === "") continue;
    if (process.env[key] === undefined || process.env[key] === "") { process.env[key] = value; applied++; }
  }
  return { loaded, applied };
}

export const envLoadResult = loadEnvFiles();
