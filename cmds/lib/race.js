const fs = require("node:fs");
const path = require("node:path");

const RACE_FILE = path.join(__dirname, "..", "..", "race.json");

function loadRaces() {
 try {
 return JSON.parse(fs.readFileSync(RACE_FILE, "utf8"));
 } catch {
 return {
 default: "human",
 races: [{ id: "human", name: "Human", chance: 72.5 }],
 };
 }
}

/**
 * Roll ras dengan rate sesuai race.json.
 * Metode: cek dari yang TERLANGKA ke yang umum.
 * Setiap ras diuji dengan peluang absolut chance% (0–100).
 * Contoh: God 0.01% benar ~1/10000; yang gagal lanjut ke Malaikat 7.77%, dst.
 * Fallback: default (Human).
 */
function rollRace() {
 const data = loadRaces();
 const list = [...(data.races || [])];
 if (!list.length) return { id: "human", name: "Human", chance: 72.5 };

 // Rarest first (chance kecil  lebih dulu)
 list.sort((a, b) => Number(a.chance) - Number(b.chance));

 for (const r of list) {
 const pct = Math.max(0, Math.min(100, Number(r.chance) || 0));
 if (Math.random() * 100 < pct) {
 return { id: r.id, name: r.name, chance: pct };
 }
 }
 const defId = data.default || "human";
 const def = list.find((r) => r.id === defId) || { id: "human", name: "Human", chance: 72.5 };
 return { id: def.id, name: def.name, chance: Number(def.chance) || 0 };
}

function raceLabel(id) {
 const data = loadRaces();
 const hit = (data.races || []).find((r) => r.id === id);
 return hit?.name || id || "Human";
}

module.exports = { loadRaces, rollRace, raceLabel };
