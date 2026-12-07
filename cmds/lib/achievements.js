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
  const key = String(id || "").replace(/\D/g, "").padStart(4, "0");
  return all[key] || all[String(id)] || null;
}

/** Polygon bintang (tanpa emot) */
function starPath(cx, cy, outer = 14, inner = 6, points = 5) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts[0]} L${pts.slice(1).join(" ")} Z`;
}

function starsRow(count, x, y, color, gap = 36) {
  const n = Math.min(5, Math.max(1, Number(count) || 1));
  let out = "";
  for (let i = 0; i < n; i++) {
    const cx = x + i * gap;
    out += `<path d="${starPath(cx, y, 13, 5.5)}" fill="${color}" stroke="#fff" stroke-opacity="0.35" stroke-width="1"/>`;
    out += `<path d="${starPath(cx, y, 13, 5.5)}" fill="${color}" opacity="0.35" filter="url(#achGlow)"/>`;
  }
  return out;
}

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
  const reinCount = Math.max(0, hist.length - 1);
  await tryGrant("0002", reinCount >= 1 || hist.length > 1);
  const races = new Set(hist);
  if (user.race) races.add(user.race);
  await tryGrant("0003", races.has("slime"));
  await tryGrant("0004", races.has("goblin"));
  await tryGrant("0005", races.has("human") && reinCount >= 1);

  return unlocked.filter(Boolean);
}

async function renderAchievementCard(ach, ownerId = "0") {
  const color = ach.color || "#9ca3af";
  const W = 1000;
  const H = 560;
  const name = fontSafe(ach.name, 30, "Achievement");
  const desc = fontSafe(ach.desc || "", 50, "");
  const id = fontSafe(ach.id, 12, "0000");
  const owner = fontSafe(String(ownerId), 16, "0");
  const starCount = Math.min(5, Number(ach.stars) || 1);

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#020617"/>
      <stop offset="45%" stop-color="#0b1224"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#111827"/>
    </linearGradient>
    <linearGradient id="neon" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#22d3ee"/>
      <stop offset="50%" stop-color="${color}"/>
      <stop offset="100%" stop-color="#a78bfa"/>
    </linearGradient>
    <linearGradient id="badge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${color}"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <filter id="achGlow"><feGaussianBlur stdDeviation="6"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="860" cy="90" r="180" fill="${color}" opacity="0.1"/>
  <circle cx="120" cy="480" r="160" fill="#22d3ee" opacity="0.08"/>
  <!-- outer frame -->
  <path d="M48 72 H${W - 48} L${W - 28} 92 V${H - 72} L${W - 48} ${H - 52} H48 L28 ${H - 72} V92 Z"
        fill="url(#panel)" stroke="url(#neon)" stroke-width="2.5"/>
  <path d="M48 72 H220 L240 92 H48 Z" fill="${color}" opacity="0.9"/>
  <text x="64" y="88" font-family="${FONTS.mono}" font-size="14" fill="#0f172a" font-weight="700">UNLOCKED</text>

  <text x="70" y="140" font-family="${FONTS.display}" font-size="16" fill="#67e8f9" letter-spacing="5">ORBITAL ARCHIVE</text>
  <text x="70" y="200" font-family="${FONTS.display}" font-weight="800" font-size="48" fill="#f8fafc">${esc(name)}</text>

  <!-- star panel -->
  <path d="M70 230 H420 L440 250 V310 L420 330 H70 L50 310 V250 Z" fill="#020617" stroke="${color}" stroke-width="2"/>
  <text x="78" y="262" font-family="${FONTS.mono}" font-size="12" fill="#94a3b8" letter-spacing="2">TOTAL STARS</text>
  ${starsRow(starCount, 96, 298, color)}
  <text x="300" y="304" font-family="${FONTS.display}" font-size="22" fill="${color}">×${starCount}</text>

  <!-- id badge -->
  <path d="M470 240 H620 L640 260 V320 L620 340 H470 L450 320 V260 Z" fill="url(#badge)" stroke="#fff" stroke-opacity="0.2"/>
  <text x="485" y="280" font-family="${FONTS.mono}" font-size="12" fill="#e2e8f0">ACH ID</text>
  <text x="485" y="316" font-family="${FONTS.display}" font-weight="800" font-size="32" fill="#fff">${esc(id)}</text>

  <path d="M70 370 H${W - 90} L${W - 70} 390 V450 L${W - 90} 470 H70 L50 450 V390 Z" fill="#020617" stroke="#1e293b"/>
  <text x="78" y="410" font-family="${FONTS.mono}" font-size="13" fill="#94a3b8" letter-spacing="2">OBJECTIVE</text>
  <text x="78" y="448" font-family="${FONTS.display}" font-size="22" fill="#e2e8f0">${esc(desc)}</text>

  <text x="70" y="510" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8">Owner by ID${esc(owner)}</text>
  <text x="${W - 70}" y="510" text-anchor="end" font-family="${FONTS.mono}" font-size="13" fill="#64748b">SUPANIGA · TECH</text>
</svg>`;
  return svgToPng(svg);
}

module.exports = {
  loadAchievements,
  getAchievement,
  evaluateAchievements,
  renderAchievementCard,
  starsRow,
  starPath,
};
