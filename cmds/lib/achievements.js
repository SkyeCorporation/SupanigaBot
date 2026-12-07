const fs = require("node:fs");
const path = require("node:path");
const { svgToPng, esc, fontSafe, FONTS } = require("./render");

const ACH_FILE = path.join(__dirname, "..", "..", "achievements.json");

function loadAchievements() {
  try {
    return JSON.parse(fs.readFileSync(ACH_FILE, "utf8"));
  } catch {
    return {};
  }
}

function getAchievement(id) {
  const all = loadAchievements();
  return all[String(id).padStart(4, "0")] || all[String(id)] || null;
}

/** Cek syarat & grant achievement baru. Return list ach yang baru didapat. */
async function evaluateAchievements(user, usersData) {
  if (!user?.nomor) return [];
  const owned = new Set(user.achievements || []);
  const unlocked = [];

  const tryGrant = async (id, ok) => {
    if (!ok || owned.has(id)) return;
    const res = await usersData.addAchievement(user.nomor, id);
    if (res?.added) {
      owned.add(id);
      unlocked.push(getAchievement(id));
    }
  };

  await tryGrant("0001", (user.totalChat || 0) >= 10);

  const hist = user.raceHistory || [];
  const reinCount = Math.max(0, hist.length - 1); // initial human doesn't count as rein
  await tryGrant("0002", reinCount >= 1 || hist.length > 1);

  const races = new Set(hist);
  if (user.race) races.add(user.race);
  await tryGrant("0003", races.has("slime"));
  await tryGrant("0004", races.has("goblin"));
  await tryGrant("0005", races.has("human") && reinCount >= 1);

  return unlocked.filter(Boolean);
}

async function renderAchievementCard(ach, userName = "User") {
  const stars = "★".repeat(Math.min(5, Number(ach.stars) || 1));
  const color = ach.color || "#9ca3af";
  const W = 900;
  const H = 520;
  const name = fontSafe(ach.name, 28, "Achievement");
  const desc = fontSafe(ach.desc || "", 48, "");
  const uname = fontSafe(userName, 24, "User");
  const id = fontSafe(ach.id, 12, "0000");

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#020617"/>
      <stop offset="50%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <linearGradient id="neon" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#22d3ee"/>
      <stop offset="100%" stop-color="${color}"/>
    </linearGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="8"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="780" cy="80" r="140" fill="#22d3ee" opacity="0.08"/>
  <circle cx="100" cy="420" r="160" fill="${color}" opacity="0.12"/>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="28" fill="#0b1224" stroke="url(#neon)" stroke-width="2.5"/>
  <text x="70" y="100" font-family="${FONTS.display}" font-size="18" fill="#67e8f9" letter-spacing="4">ACHIEVEMENT UNLOCKED</text>
  <text x="70" y="150" font-family="${FONTS.mono}" font-size="16" fill="#94a3b8">ID ${esc(id)}</text>
  <text x="70" y="220" font-family="${FONTS.display}" font-weight="700" font-size="44" fill="#f8fafc">${esc(name)}</text>
  <text x="70" y="270" font-family="${FONTS.display}" font-size="28" fill="${color}" filter="url(#glow)">${esc(stars)}</text>
  <text x="70" y="330" font-family="${FONTS.mono}" font-size="20" fill="#cbd5e1">${esc(desc)}</text>
  <text x="70" y="400" font-family="${FONTS.display}" font-size="18" fill="#94a3b8">Pilot · ${esc(uname)}</text>
  <text x="70" y="450" font-family="${FONTS.mono}" font-size="13" fill="#64748b">SUPANIGA · ORBITAL ARCHIVE</text>
</svg>`;
  return svgToPng(svg);
}

module.exports = {
  loadAchievements,
  getAchievement,
  evaluateAchievements,
  renderAchievementCard,
};
