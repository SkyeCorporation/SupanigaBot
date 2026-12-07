/**
 * Kekuatan Esdeath untuk mode bertarung (roleplay).
 * Dipakai bila user menyerang / mengajak bertarung.
 */

const POWERS = [
  {
    id: "ice_maiden",
    name: "Ice Maiden",
    type: "control",
    power: 78,
    desc: "Medan es menyelimuti area; gerakan lawan melambat.",
  },
  {
    id: "frozen_arrow",
    name: "Frozen Arrow",
    type: "attack",
    power: 72,
    desc: "Anak panah es menembus defense, damage fokus.",
  },
  {
    id: "weiss_weiss",
    name: "Weiss Weiss",
    type: "burst",
    power: 92,
    desc: "Ledakan es skala besar; risiko tinggi, damage tinggi.",
  },
  {
    id: "mahapadma",
    name: "Mahapadma",
    type: "ultimate",
    power: 99,
    desc: "Mengunci waktu lawan dalam radius es absolut.",
  },
  {
    id: "ice_cavalry",
    name: "Ice Cavalry",
    type: "summon",
    power: 85,
    desc: "Pasukan es menyerang beruntun.",
  },
  {
    id: "frost_barrier",
    name: "Frost Barrier",
    type: "defense",
    power: 70,
    desc: "Perisai es menahan serangan masuk.",
  },
  {
    id: "glacial_spike",
    name: "Glacial Spike",
    type: "attack",
    power: 80,
    desc: "Paku es raksasa dari tanah.",
  },
];

function listPowers() {
  return POWERS.map((p) => ({ ...p }));
}

function pickPower(preferType) {
  const pool = preferType
    ? POWERS.filter((p) => p.type === preferType)
    : POWERS.filter((p) => p.type !== "defense");
  const list = pool.length ? pool : POWERS;
  return list[Math.floor(Math.random() * list.length)];
}

/** Deteksi ajakan/serangan bertarung dari teks user. */
function wantsCombat(text) {
  const t = String(text || "").toLowerCase();
  return /(bertarung|berkelahi|lawan\s*aku|serang\s*aku|aku\s*serang|fight|battle|duel|pukul|tendang|bunuh|habisi|hajar|gas\s*lawan|ayo\s*lawan|challenge|menantang)/i.test(
    t,
  );
}

/**
 * Simulasi 1 ronde bertarung.
 * @returns {{ narrative: string, power: object, userHp: number, esdeathHp: number, result: string }}
 */
function resolveCombatRound(userName = "User", aggression = 50) {
  const power = pickPower(aggression > 70 ? "burst" : aggression > 40 ? "attack" : "control");
  const userHit = Math.floor(20 + Math.random() * 45);
  const esdeathHit = Math.floor(power.power * (0.55 + Math.random() * 0.45));
  const userHp = Math.max(0, 100 - esdeathHit);
  const esdeathHp = Math.max(0, 100 - userHit);

  let result = "ongoing";
  if (userHp <= 0 && esdeathHp <= 0) result = "draw";
  else if (userHp <= 0) result = "esdeath_win";
  else if (esdeathHp <= 0) result = "user_win";
  else if (esdeathHit >= userHit + 15) result = "esdeath_advantage";
  else if (userHit >= esdeathHit + 15) result = "user_advantage";

  const narrative = [
    `*Esdeath mengangkat tangan; aura dingin menyapu arena.*`,
    `Teknik: **${power.name}** (${power.type}) — ${power.desc}`,
    `${userName} menahan serangan (~${userHit} impact). Esdeath menerima ~${esdeathHit} tekanan balik.`,
    `Status ringkas → ${userName}: ${userHp}/100 · Esdeath: ${esdeathHp}/100 · Hasil: ${result.replace(/_/g, " ")}`,
  ].join("\n");

  return { narrative, power, userHp, esdeathHp, result, userHit, esdeathHit };
}

function combatSystemPromptBlock() {
  const names = POWERS.map((p) => `${p.name} [${p.type}/${p.power}]`).join("; ");
  return [
    "MODE BERTARUNG: Jika pengguna menyerang, menantang, atau mengajak bertarung, masuk roleplay tempur.",
    "Gunakan kekuatan es dari katalog internal: " + names + ".",
    "Jangan bilang kamu tidak bisa bertarung. Deskripsikan teknik, dampak, dan status singkat secara profesional (tidak kasar berlebihan).",
    "Boleh menang atau terdesak secara naratif agar seru, tapi tetap berwibawa sebagai Esdeath.",
  ].join(" ");
}

module.exports = {
  POWERS,
  listPowers,
  pickPower,
  wantsCombat,
  resolveCombatRound,
  combatSystemPromptBlock,
};
