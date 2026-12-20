const fs = require("node:fs");
const path = require("node:path");
const { svgToPng, esc, fontSafe, FONTS } = require("./render");
const { svgIcon } = require("./card-icons");

const ACH_FILE = path.join(__dirname, "..", "..", "achievements.json");

/** Warna dan nama rarity berdasarkan jumlah bintang (semakin banyak semakin tinggi). */
const STAR_STYLES = Object.freeze({
  1: { color: "#4ade80", rarity: "Emerald" },
  2: { color: "#38bdf8", rarity: "Azure" },
  3: { color: "#fbbf24", rarity: "Gold" },
  4: { color: "#dc143c", rarity: "Crimson" },
  5: { color: "#a5b4fc", rarity: "Platinum Premium" },
});

function styleOf(stars) {
  const key = Math.min(5, Math.max(1, Number(stars) || 1));
  return STAR_STYLES[key];
}

function withStarStyle(ach) {
  if (!ach) return ach;
  const style = styleOf(ach.stars);
  return { ...ach, color: style.color, rarity: style.rarity };
}

function loadAchievements() {
  try {
    const raw = JSON.parse(fs.readFileSync(ACH_FILE, "utf8"));
    return Object.fromEntries(Object.entries(raw).map(([id, ach]) => [id, withStarStyle(ach)]));
  } catch {
    return {};
  }
}

function getAchievement(id) {
  const all = loadAchievements();
  const key = String(id || "").replace(/\D/g, "").padStart(4, "0");
  return all[key] || all[String(id)] || null;
}

/** Polygon bintang SVG (tanpa emoji). */
const { fantasyStarRow } = require("./fantasyStar");
const { platinumDefs, platinumBack, platinumFront, tierBack, tierFront } = require("./platinumFx");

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
  // Bintang putih bergaya fantasi; parameter color dipertahankan demi kompatibilitas.
  const n = Math.min(5, Math.max(1, Number(count) || 1));
  return fantasyStarRow(n, x, y, { size: Math.min(15, gap * 0.4), gap, onlyFilled: false, tint: color });
}

async function evaluateAchievements(user, usersData) {
  if (!user?.nomor) return [];
  const owned = new Set(user.achievements || []);
  const unlocked = [];

  const tryGrant = async (id, ok) => {
    if (!ok || owned.has(id)) return;
    const def = getAchievement(id);
    // Achievement khusus: hanya boleh diberikan ke pemilik userID tertentu.
    if (def?.onlyUserID != null && Number(user.userID) !== Number(def.onlyUserID)) return;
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
  await tryGrant("0005", reinCount >= 1 && String(user.race || "") === "human");
  await tryGrant("0006", Number(user.userID) === 1);

  // Achievement kustom (dibuat admin lewat .custach): otomatis diberikan saat pemiliknya aktif di grup.
  for (const [id, def] of Object.entries(loadAchievements())) {
    if (def.grantUserID != null && Number(def.grantUserID) === Number(user.userID)) await tryGrant(id, true);
  }

  return unlocked.filter(Boolean);
}

/** Kartu profesional saat pengguna mendapatkan achievement baru. */
async function renderAchievementCard(ach, ownerId = "0") {
  const color = ach.color || "#94a3b8";
  const W = 1100;
  const H = 640;
  const name = fontSafe(ach.name, 28, "Achievement");
  const desc = fontSafe(ach.desc || "", 54, "");
  const id = fontSafe(ach.id, 12, "0000");
  const owner = fontSafe(String(ownerId), 18, "0");
  const starCount = Math.min(5, Math.max(1, Number(ach.stars) || 1));
  const platinum = starCount >= 5;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    ${platinumDefs()}
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050b16"/><stop offset="0.58" stop-color="#0b1a2c"/><stop offset="1" stop-color="#07111f"/></linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#67e8f9"/><stop offset="0.5" stop-color="${color}"/><stop offset="1" stop-color="#fbbf24"/></linearGradient>
    <radialGradient id="halo"><stop offset="0" stop-color="${color}" stop-opacity="0.22"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#d7e8f7" stroke-opacity="0.025"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#grid)"/>
  <circle cx="250" cy="330" r="300" fill="url(#halo)"/>
  <path d="M48 92V48h44M1008 48h44v44M48 548v44h44M1008 592h44v-44" fill="none" stroke="url(#accent)" stroke-width="2"/>

  <rect x="54" y="50" width="42" height="42" rx="13" fill="#5eead4" fill-opacity="0.1" stroke="#5eead4" stroke-opacity="0.3"/>
  ${svgIcon("check", 64, 60, 22, "#5eead4")}
  <text x="114" y="72" font-family="${FONTS.display}" font-size="18" font-weight="700" fill="#eff8fc" letter-spacing="2.5">ACHIEVEMENT UNLOCKED</text>
  <text x="114" y="92" font-family="${FONTS.mono}" font-size="11" fill="#819aad" letter-spacing="2">NEW MILESTONE ADDED TO YOUR COLLECTION</text>
  <rect x="882" y="56" width="160" height="34" rx="17" fill="#ffffff" fill-opacity="0.04" stroke="#ffffff" stroke-opacity="0.12"/>
  <text x="962" y="78" text-anchor="middle" font-family="${FONTS.mono}" font-size="12" fill="#b5c9d8" letter-spacing="2">ARCHIVE / ${esc(id)}</text>

  ${platinum ? platinumBack(54, 126, 992, 420, 30) : tierBack(54, 126, 992, 420, 30, color, starCount)}
  <path d="M54 156a30 30 0 0 1 30-30h190" fill="none" stroke="url(#accent)" stroke-width="3"/>

  <!-- Medali dan trophy seluruhnya SVG. -->
  <circle cx="252" cy="332" r="132" fill="${color}" fill-opacity="0.045" stroke="${color}" stroke-opacity="0.16"/>
  <circle cx="252" cy="332" r="108" fill="#ffffff" fill-opacity="0.035" stroke="url(#accent)" stroke-width="2" stroke-dasharray="3 8"/>
  <path d="M252 210 352 268v128l-100 58-100-58V268Z" fill="${color}" fill-opacity="0.08" stroke="url(#accent)" stroke-width="2"/>
  <circle cx="252" cy="332" r="68" fill="${color}" fill-opacity="0.12"/>
  ${svgIcon("trophy", 208, 288, 88, platinum ? "#e0f2fe" : color, 1.35)}
  <path d="M170 452h164" stroke="${color}" stroke-opacity="0.25"/>
  <text x="252" y="482" text-anchor="middle" font-family="${FONTS.mono}" font-size="11" fill="#8da4b7" letter-spacing="3">MILESTONE ${esc(id)}</text>

  <text x="442" y="184" font-family="${FONTS.mono}" font-size="12" fill="${color}" letter-spacing="3">NEW ACHIEVEMENT</text>
  <text x="442" y="246" font-family="${FONTS.display}" font-size="${name.length > 20 ? 34 : 44}" font-weight="800" fill="${platinum ? "url(#platGrad)" : color}">${esc(name)}</text>
  <text x="442" y="286" font-family="${FONTS.mono}" font-size="11" fill="#7892a7" letter-spacing="2">RARITY / ${starCount} OF 5 STARS · ${esc(String(ach.rarity || styleOf(starCount).rarity).toUpperCase())}</text>
  ${starsRow(starCount, 454, 326, color, 38)}

  <rect x="442" y="366" width="556" height="102" rx="18" fill="#ffffff" fill-opacity="0.035" stroke="#ffffff" stroke-opacity="0.1"/>
  ${svgIcon("spark", 462, 387, 26, color)}
  <text x="504" y="397" font-family="${FONTS.mono}" font-size="11" fill="#8da4b7" letter-spacing="2">OBJECTIVE COMPLETED</text>
  <text x="464" y="440" font-family="${FONTS.body}" font-size="24" font-weight="600" fill="#e2edf4">${esc(desc)}</text>

  ${platinum ? platinumFront(54, 126, 992, 420, 30, "unlock") : tierFront(54, 126, 992, 420, 30, color, starCount, "unlock")}
  <path d="M54 576H1046" stroke="#ffffff" stroke-opacity="0.08"/>
  ${svgIcon("user", 56, 592, 22, "#7892a7")}
  <text x="90" y="609" font-family="${FONTS.mono}" font-size="12" fill="#8da4b7">Unlocked by ${esc(owner)}</text>
  <text x="1044" y="609" text-anchor="end" font-family="${FONTS.body}" font-size="15" font-weight="700" fill="#9db2c2" letter-spacing="2">SUPANIGA MX • ACHIEVEMENT SYSTEM</text>
</svg>`;
  return svgToPng(svg);
}

module.exports = {
  loadAchievements,
  getAchievement,
  evaluateAchievements,
  renderAchievementCard,
  starsRow,
  STAR_STYLES,
  styleOf,
  starPath,
};
