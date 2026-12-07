/**
 * Kartu status — HUD space-tech (lebih luas, panel rapi, uang $).
 */
const sharp = require("sharp");
const { svgToPng, esc, fontSafe, FONTS } = require("./render");
const { PALETTES } = require("./collage");

const W = 1400;
const H = 780;
const AV = 280;
const AX = 80;
const AY = 160;

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const f1 = (n) => Math.round(n * 10) / 10;

function formatMoney(value) {
  const n = Math.round((Number(value) || 0) * 100) / 100;
  return (
    "$" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: n % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}

async function fetchAvatar(url) {
  if (!url) return null;
  try {
    if (String(url).startsWith("file://")) {
      const fs = require("node:fs");
      const filePath = String(url).slice("file://".length);
      if (fs.existsSync(filePath)) return fs.readFileSync(filePath);
      return null;
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length ? buffer : null;
  } catch {
    return null;
  }
}

function initialsAvatar(name, theme) {
  const initials =
    fontSafe(name, 40, "U")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "U";
  return svgToPng(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${AV}" height="${AV}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0" stop-color="${theme.base2}"/><stop offset="1" stop-color="${theme.base1}"/></linearGradient></defs>` +
      `<rect width="${AV}" height="${AV}" fill="url(#g)"/>` +
      `<text x="${AV / 2}" y="${AV / 2 + 34}" text-anchor="middle" font-family="${FONTS.display}" font-weight="900" font-size="104" fill="${theme.a}">${esc(initials)}</text></svg>`,
  );
}

async function avatarLayer(buffer, name, theme) {
  const source = buffer || initialsAvatar(name, theme);
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${AV}" height="${AV}"><circle cx="${AV / 2}" cy="${AV / 2}" r="${AV / 2}" fill="#fff"/></svg>`,
  );
  try {
    return await sharp(source, { failOn: "none" })
      .resize(AV, AV, { fit: "cover", position: "attention" })
      .composite([{ input: mask, blend: "dest-in" }])
      .png()
      .toBuffer();
  } catch {
    return sharp(initialsAvatar(name, theme))
      .composite([{ input: mask, blend: "dest-in" }])
      .png()
      .toBuffer();
  }
}

async function nebula(theme) {
  const parts = [];
  parts.push(`<rect width="${W}" height="${H}" fill="${theme.base1}"/>`);
  for (let i = 0; i < 5; i++) {
    const x = rand(-100, W);
    const y = rand(-80, H);
    const r = rand(120, 320);
    parts.push(
      `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${i % 2 ? theme.a : theme.b}" opacity="${f1(rand(0.04, 0.12))}"/>`,
    );
  }
  for (let i = 0; i < 80; i++) {
    parts.push(
      `<circle cx="${f1(rand(0, W))}" cy="${f1(rand(0, H))}" r="${f1(rand(0.4, 1.6))}" fill="#fff" fill-opacity="${f1(rand(0.15, 0.7))}"/>`,
    );
  }
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${parts.join("")}</svg>`))
    .png()
    .toBuffer();
}

function starPoly(cx, cy, outer = 10, inner = 4) {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts[0]} L${pts.slice(1).join(" ")} Z`;
}

/** Panel bevel standar — semua konten di dalam batas */
function panel(x, y, w, h, stroke, fill = "rgba(8,15,30,0.78)") {
  return (
    `<path d="M${x + 12} ${y} H${x + w} V${y + h - 12} L${x + w - 12} ${y + h} H${x} V${y + 12} Z" fill="${fill}" stroke="${stroke}" stroke-opacity="0.9" stroke-width="1.8"/>`
  );
}

function overlay(theme, data) {
  const parts = [];
  const cx = AX + AV / 2;
  const cy = AY + AV / 2;
  const progress = Math.max(0.02, Math.min(1, data.exp / Math.max(1, data.expToNext)));

  // Header bar
  parts.push(panel(40, 36, W - 80, 64, theme.a, "rgba(6,12,28,0.88)"));
  parts.push(
    `<text x="64" y="76" font-family="${FONTS.display}" font-size="20" fill="${theme.a}" letter-spacing="4">${esc(data.title)}</text>`,
  );
  parts.push(
    `<text x="${W - 64}" y="76" text-anchor="end" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8">${esc(data.stamp)}</text>`,
  );

  // Avatar ring
  const r2 = AV / 2 + 28;
  const circ = 2 * Math.PI * r2;
  parts.push(
    `<circle cx="${cx}" cy="${cy}" r="${AV / 2 + 8}" fill="none" stroke="${theme.a}" stroke-width="10" opacity="0.45"/>`,
  );
  parts.push(
    `<circle cx="${cx}" cy="${cy}" r="${r2}" fill="none" stroke="#fff" stroke-opacity="0.12" stroke-width="5"/>`,
  );
  parts.push(
    `<circle cx="${cx}" cy="${cy}" r="${r2}" fill="none" stroke="${theme.b}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${f1(circ * progress)} ${f1(circ)}" transform="rotate(-90 ${cx} ${cy})"/>`,
  );

  // Level badge under avatar
  const bx = cx - 70;
  const by = AY + AV + 24;
  parts.push(
    `<path d="M${bx + 12} ${by} H${bx + 140} L${bx + 152} ${by + 20} L${bx + 140} ${by + 40} H${bx + 12} L${bx} ${by + 20} Z" fill="rgba(8,15,30,0.9)" stroke="${theme.a}" stroke-width="2"/>`,
  );
  parts.push(
    `<text x="${cx}" y="${by + 28}" text-anchor="middle" font-family="${FONTS.display}" font-weight="800" font-size="20" fill="#fff" letter-spacing="2">LV ${data.level}</text>`,
  );

  // Right column
  const px = 460;
  const nameSize = data.name.length > 18 ? 36 : data.name.length > 12 ? 44 : 52;
  parts.push(
    `<text x="${px}" y="150" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8" letter-spacing="3">CODENAME</text>`,
  );
  parts.push(
    `<text x="${px}" y="205" font-family="${FONTS.display}" font-weight="900" font-size="${nameSize}" fill="#f8fafc">${esc(data.name)}</text>`,
  );
  parts.push(`<rect x="${px}" y="220" width="100" height="4" fill="${theme.a}"/>`);
  parts.push(`<rect x="${px + 110}" y="220" width="36" height="4" fill="${theme.b}"/>`);

  // Row: USER ID + SALDO
  parts.push(panel(px, 250, 300, 88, theme.a));
  parts.push(
    `<text x="${px + 22}" y="280" font-family="${FONTS.mono}" font-size="12" fill="#94a3b8" letter-spacing="2">USER ID</text>`,
  );
  parts.push(
    `<text x="${px + 22}" y="318" font-family="${FONTS.display}" font-weight="700" font-size="28" fill="#fff">#${String(data.userID).padStart(4, "0")}</text>`,
  );

  parts.push(panel(px + 320, 250, 360, 88, theme.b));
  parts.push(
    `<text x="${px + 342}" y="280" font-family="${FONTS.mono}" font-size="12" fill="#94a3b8" letter-spacing="2">BALANCE</text>`,
  );
  parts.push(
    `<text x="${px + 342}" y="318" font-family="${FONTS.display}" font-weight="700" font-size="28" fill="${theme.b}">${esc(data.money)}</text>`,
  );

  // EXP bar
  const ey = 370;
  const ew = 680;
  parts.push(
    `<text x="${px}" y="${ey}" font-family="${FONTS.mono}" font-size="13" fill="#94a3b8" letter-spacing="2">EXP PROGRESS</text>`,
  );
  parts.push(
    `<text x="${px + ew}" y="${ey}" text-anchor="end" font-family="${FONTS.mono}" font-size="13" fill="${theme.a}">${data.exp} / ${data.expToNext}</text>`,
  );
  parts.push(
    `<path d="M${px} ${ey + 14} H${px + ew} L${px + ew - 10} ${ey + 36} H${px + 10} Z" fill="#fff" fill-opacity="0.08" stroke="#fff" stroke-opacity="0.15"/>`,
  );
  const fill = Math.max(20, ew * progress);
  parts.push(
    `<path d="M${px} ${ey + 14} H${f1(px + fill)} L${f1(px + fill - 10)} ${ey + 36} H${px + 10} Z" fill="url(#bar)"/>`,
  );

  // Stats row: RACE / CHAT / CMD / ROLE — lebar cukup, font mengecil jika panjang
  const statsY = 430;
  const race = fontSafe(data.race || "Human", 16, "Human");
  const role = fontSafe(data.role || "USER", 14, "USER");
  const cellW = 165;
  const gap = 12;
  const cells = [
    { label: "RACE", value: race, accent: theme.a },
    { label: "CHAT", value: String(data.totalChat ?? 0), accent: theme.b },
    { label: "CMD", value: String(data.totalCommand ?? 0), accent: theme.a },
    { label: "ROLE", value: role, accent: theme.b },
  ];
  cells.forEach((c, i) => {
    const x = px + i * (cellW + gap);
    parts.push(panel(x, statsY, cellW, 78, c.accent));
    parts.push(
      `<text x="${x + 16}" y="${statsY + 28}" font-family="${FONTS.mono}" font-size="11" fill="#94a3b8" letter-spacing="2">${c.label}</text>`,
    );
    const vSize = String(c.value).length > 12 ? 15 : String(c.value).length > 8 ? 17 : 20;
    parts.push(
      `<text x="${x + 16}" y="${statsY + 58}" font-family="${FONTS.display}" font-weight="700" font-size="${vSize}" fill="#fff">${esc(c.value)}</text>`,
    );
  });

  // Achievement strip — full width of right column, stars di dalam panel
  const achY = 530;
  const achW = 680;
  const achColor = data.achColor || theme.b;
  const achLabel = fontSafe(data.achievement || "NONE", 36, "NONE");
  const starN = Math.min(5, Math.max(0, Number(data.achStars) || 0));
  parts.push(panel(px, achY, achW, 90, achColor));
  parts.push(
    `<text x="${px + 20}" y="${achY + 28}" font-family="${FONTS.mono}" font-size="11" fill="#94a3b8" letter-spacing="2">ACHIEVEMENT</text>`,
  );
  parts.push(
    `<text x="${px + 20}" y="${achY + 62}" font-family="${FONTS.display}" font-weight="700" font-size="20" fill="#fff">${esc(achLabel)}</text>`,
  );
  for (let i = 0; i < starN; i++) {
    const sx = px + achW - 30 - (starN - 1 - i) * 28;
    const sy = achY + 48;
    parts.push(
      `<path d="${starPoly(sx, sy, 11, 4.5)}" fill="${achColor}" stroke="#fff" stroke-opacity="0.35"/>`,
    );
  }

  // Footer — terpisah, tidak nabrak ACH
  parts.push(panel(40, H - 70, W - 80, 42, "rgba(148,163,184,0.35)", "rgba(6,12,28,0.75)"));
  parts.push(
    `<text x="64" y="${H - 42}" font-family="${FONTS.mono}" font-size="13" fill="#64748b" letter-spacing="2">SUPANIGA MX · ORBITAL STATUS</text>`,
  );
  parts.push(
    `<text x="${W - 64}" y="${H - 42}" text-anchor="end" font-family="${FONTS.display}" font-weight="700" font-size="16" fill="${theme.a}">SupanigaMX</text>`,
  );

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>` +
    `<linearGradient id="edge" x1="0" x2="1"><stop offset="0" stop-color="${theme.a}"/><stop offset="1" stop-color="${theme.b}"/></linearGradient>` +
    `<linearGradient id="bar" x1="0" x2="1"><stop offset="0" stop-color="${theme.a}"/><stop offset="1" stop-color="${theme.b}"/></linearGradient>` +
    `</defs>${parts.join("")}</svg>`
  );
}

/**
 * @returns {Promise<Buffer>} JPEG kartu status
 */
async function renderProfileCard(data) {
  const theme = pick(PALETTES);
  const name = fontSafe(data.name, 22, `USER ${data.userID}`);
  const info = {
    title: fontSafe(data.title || "USER STATUS", 24, "USER STATUS").toUpperCase(),
    stamp: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    name,
    userID: data.userID,
    money: formatMoney(data.money),
    level: Number(data.level) || 1,
    exp: Number(data.exp) || 0,
    expToNext: Number(data.expToNext) || 100,
    role: fontSafe(data.role || "USER", 18, "USER").toUpperCase(),
    race: data.race || "Human",
    totalChat: data.totalChat ?? 0,
    totalCommand: data.totalCommand ?? 0,
    achievement: data.achievement || "NONE",
    achColor: data.achColor || null,
    achStars: data.achStars || 0,
  };
  const [bg, avatar] = await Promise.all([
    nebula(theme),
    fetchAvatar(data.avatarUrl).then((buf) => avatarLayer(buf, name, theme)),
  ]);
  return sharp(bg)
    .composite([
      { input: svgToPng(overlay(theme, info)), left: 0, top: 0 },
      { input: avatar, left: AX, top: AY },
    ])
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
}

module.exports = { renderProfileCard, formatMoney };
