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

/** Weighted random by chance values (relative weights). */
function rollRace() {
  const data = loadRaces();
  const list = data.races || [];
  if (!list.length) return { id: "human", name: "Human", chance: 72.5 };
  const total = list.reduce((s, r) => s + Math.max(0, Number(r.chance) || 0), 0);
  let t = Math.random() * total;
  for (const r of list) {
    t -= Math.max(0, Number(r.chance) || 0);
    if (t <= 0) return r;
  }
  return list[list.length - 1];
}

function raceLabel(id) {
  const data = loadRaces();
  const hit = (data.races || []).find((r) => r.id === id);
  return hit?.name || id || "Human";
}

module.exports = { loadRaces, rollRace, raceLabel };
