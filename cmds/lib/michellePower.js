/**
 * Perangkat tempur Michelle (ilmuwan Laboratorium Skye) untuk mode bertarung roleplay.
 * Dipakai bila user menyerang / mengajak bertarung.
 */

const POWERS = [
  { id: "cryo_burst", name: "Cryo Burst Emitter", type: "burst", power: 90, desc: "Pemancar kriogenik ciptaan lab; ledakan dingin berdaya tinggi tapi boros energi." },
  { id: "plasma_needle", name: "Plasma Needle", type: "attack", power: 74, desc: "Jarum plasma presisi yang menembus pertahanan lawan." },
  { id: "gravity_lance", name: "Gravity Lance", type: "attack", power: 80, desc: "Tombak gravitasi yang menekan dan menghentakkan lawan ke tanah." },
  { id: "nano_swarm", name: "Nano Swarm", type: "summon", power: 84, desc: "Kawanan nanobot yang menyerang beruntun dari segala arah." },
  { id: "tesla_coil", name: "Tesla Coil Gauntlet", type: "control", power: 76, desc: "Sarung tangan listrik yang melumpuhkan gerakan lawan sesaat." },
  { id: "chrono_flask", name: "Chrono Flask", type: "ultimate", power: 98, desc: "Tabung eksperimen terlarang yang memperlambat waktu di sekitar lawan." },
  { id: "aegis_field", name: "Aegis Field Generator", type: "defense", power: 70, desc: "Medan pelindung energi yang menahan serangan masuk." },
  { id: "acid_vial", name: "Acid Vial", type: "attack", power: 68, desc: "Tabung reaksi berisi cairan korosif yang dilempar jarak dekat." },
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
 * @returns {{ narrative: string, power: object, userHp: number, michelleHp: number, result: string }}
 */
function resolveCombatRound(userName = "User", aggression = 50) {
  const power = pickPower(aggression > 70 ? "burst" : aggression > 40 ? "attack" : "control");
  const userHit = Math.floor(20 + Math.random() * 45);
  const michelleHit = Math.floor(power.power * (0.55 + Math.random() * 0.45));
  const userHp = Math.max(0, 100 - michelleHit);
  const michelleHp = Math.max(0, 100 - userHit);

  let result = "ongoing";
  if (userHp <= 0 && michelleHp <= 0) result = "draw";
  else if (userHp <= 0) result = "michelle_win";
  else if (michelleHp <= 0) result = "user_win";
  else if (michelleHit >= userHit + 15) result = "michelle_advantage";
  else if (userHit >= michelleHit + 15) result = "user_advantage";

  const narrative = [
    `*Michelle membetulkan kacamata dan menyiapkan perangkat dari jas labnya.*`,
    `Teknik: **${power.name}** (${power.type}) — ${power.desc}`,
    `${userName} menahan serangan (~${userHit} impact). Michelle menerima ~${michelleHit} tekanan balik.`,
    `Status ringkas → ${userName}: ${userHp}/100 · Michelle: ${michelleHp}/100 · Hasil: ${result.replace(/_/g, " ")}`,
  ].join("\n");

  return { narrative, power, userHp, michelleHp, result, userHit, michelleHit };
}

function combatSystemPromptBlock() {
  const names = POWERS.map((p) => `${p.name} [${p.type}/${p.power}]`).join("; ");
  return [
    "MODE BERTARUNG: Jika pengguna menyerang, menantang, atau mengajak bertarung, masuk roleplay tempur.",
    "Gunakan perangkat dan eksperimen ciptaan Laboratorium Skye dari katalog internal: " + names + ". Kamu ilmuwan, bukan penyihir: jelaskan efeknya dengan gaya sains-fiksi singkat.",
    "Jangan bilang kamu tidak bisa bertarung. Deskripsikan teknik, dampak, dan status singkat secara profesional (dalam karakter, tetap di batas aturan).",
    "Boleh menang atau terdesak secara naratif agar seru, tapi tetap cerdas dan percaya diri sebagai Michelle.",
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
