/**
 * Kartu identitas futuristik untuk .status dan .whois.
 * Panel asimetris, bingkai avatar orbital, dan kartu data berpotongan diagonal
 * menjaga seluruh informasi tetap jelas, dinamis, dan tidak monoton.
 */
const sharp = require("sharp");
const { svgToPng, esc, fontSafe, FONTS } = require("./render");
const { PALETTES } = require("./collage");

const W = 1400;
const H = 800;
const AV = 280;
const AX = 88;
const AY = 186;

const rand = (min, max) => min + Math.random() * (max - min);
const f1 = (n) => Math.round(n * 10) / 10;

function formatMoney(value) {
  const number = Math.round((Number(value) || 0) * 100) / 100;
  return `$${number.toLocaleString("en-US", {
    minimumFractionDigits: number % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

async function fetchAvatar(url) {
  if (!url) return null;
  try {
    // Foto profil default Facebook dapat berupa berkas lokal.
    if (String(url).startsWith("file://")) {
      const fs = require("node:fs");
      return fs.readFileSync(String(url).slice("file://".length));
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length ? buffer : null;
  } catch {
    return null;
  }
}

function initialsAvatar(name, theme) {
  const initials = fontSafe(name, 40, "U").split(" ").filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "U";
  return svgToPng(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${AV}" height="${AV}"><defs>` +
    `<linearGradient id="avatarBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${theme.base2}"/><stop offset="1" stop-color="${theme.base1}"/></linearGradient>` +
    `<pattern id="avatarGrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="${theme.a}" stroke-opacity="0.12"/></pattern></defs>` +
    `<rect width="${AV}" height="${AV}" fill="url(#avatarBg)"/><rect width="${AV}" height="${AV}" fill="url(#avatarGrid)"/>` +
    `<circle cx="${AV / 2}" cy="${AV / 2}" r="96" fill="none" stroke="${theme.a}" stroke-opacity="0.25"/>` +
    `<text x="${AV / 2}" y="${AV / 2 + 34}" text-anchor="middle" font-family="${FONTS.display}" font-weight="900" font-size="98" fill="${theme.a}">${esc(initials)}</text></svg>`,
  );
}

async function avatarLayer(buffer, name, theme) {
  const source = buffer || initialsAvatar(name, theme);
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${AV}" height="${AV}"><circle cx="${AV / 2}" cy="${AV / 2}" r="${AV / 2}" fill="#fff"/></svg>`);
  try {
    return await sharp(source, { failOn: "none" }).resize(AV, AV, { fit: "cover", position: "attention" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  } catch {
    return sharp(initialsAvatar(name, theme)).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  }
}

async function nebula(theme) {
  const w = W / 8;
  const h = H / 8;
  const blobs = Array.from({ length: 8 }, (_, index) =>
    `<ellipse cx="${f1(rand(-0.1, 1.1) * w)}" cy="${f1(rand(-0.1, 1.1) * h)}" rx="${f1(rand(0.14, 0.34) * w)}" ry="${f1(rand(0.1, 0.26) * h)}" fill="${[theme.a, theme.b, theme.c][index % 3]}" fill-opacity="${f1(rand(0.1, 0.24))}" transform="rotate(${Math.round(rand(-35, 35))} ${w / 2} ${h / 2})"/>`,
  ).join("");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${theme.base1}"/><stop offset="0.52" stop-color="${theme.base2}"/><stop offset="1" stop-color="${theme.base1}"/></linearGradient></defs>` +
    `<rect width="100%" height="100%" fill="url(#bg)"/>${blobs}</svg>`,
  );
  return sharp(svg).blur(9).resize(W, H, { kernel: "cubic" }).blur(4).png().toBuffer();
}

function cutPanel(x, y, w, h, cut) {
  return `M${x + cut} ${y} H${x + w} V${y + h - cut} L${x + w - cut} ${y + h} H${x} V${y + cut} Z`;
}

function arc(cx, cy, radius, start, end) {
  const x1 = cx + radius * Math.cos(start);
  const y1 = cy + radius * Math.sin(start);
  const x2 = cx + radius * Math.cos(end);
  const y2 = cy + radius * Math.sin(end);
  return `M${f1(x1)} ${f1(y1)} A${radius} ${radius} 0 ${end - start > Math.PI ? 1 : 0} 1 ${f1(x2)} ${f1(y2)}`;
}

function starPoly(cx, cy, outer = 10, inner = 4) {
  const points = [];
  for (let index = 0; index < 10; index++) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    points.push(`${f1(cx + radius * Math.cos(angle))},${f1(cy + radius * Math.sin(angle))}`);
  }
  return `M${points[0]} L${points.slice(1).join(" ")} Z`;
}

function overlay(theme, data) {
  const cx = AX + AV / 2;
  const cy = AY + AV / 2;
  const px = 490;
  const py = 140;
  const pw = 846;
  const inner = 534;
  const right = 1292;
  const contentWidth = right - inner;
  const progress = Math.max(0, Math.min(1, data.exp / Math.max(1, data.expToNext)));
  const parts = [];

  // Tekstur latar: bintang, garis diagonal, dan grid teknis yang sangat halus.
  for (let i = 0; i < 170; i++) {
    parts.push(`<circle cx="${f1(rand(0, W))}" cy="${f1(rand(0, H))}" r="${f1(rand(0.3, 1.15))}" fill="#fff" fill-opacity="${f1(rand(0.12, 0.65))}"/>`);
  }
  parts.push(`<rect width="${W}" height="${H}" fill="url(#grid)" opacity="0.55"/>`);
  parts.push(`<path d="M0 590 L370 220 M1020 800 L1400 420 M1180 0 H1400 V220 Z" fill="url(#facet)" opacity="0.32"/>`);
  parts.push(`<path d="M0 680 L410 270 M0 710 L440 270" stroke="${theme.a}" stroke-opacity="0.1"/>`);

  // Bingkai luar dan header yang ringkas.
  parts.push(`<path d="M28 82 V28 H82 M1318 28 H1372 V82 M28 718 V772 H82 M1318 772 H1372 V718" fill="none" stroke="${theme.a}" stroke-opacity="0.75" stroke-width="2"/>`);
  parts.push(`<path d="M64 52 L72 44 L80 52 L72 60 Z" fill="${theme.a}"/><path d="M68 52 L72 48 L76 52 L72 56 Z" fill="${theme.base1}"/>`);
  parts.push(`<text x="96" y="59" font-family="${FONTS.display}" font-weight="700" font-size="18" fill="#fff" letter-spacing="4">SUPANIGA MX</text>`);
  parts.push(`<text x="64" y="98" font-family="${FONTS.mono}" font-size="14" fill="${theme.a}" letter-spacing="4">IDENTITY SYSTEM // ${esc(data.title)}</text>`);
  parts.push(`<rect x="1138" y="43" width="198" height="34" rx="17" fill="#fff" fill-opacity="0.055" stroke="#fff" stroke-opacity="0.14"/>`);
  parts.push(`<circle cx="1160" cy="60" r="4" fill="${theme.a}"/><circle cx="1160" cy="60" r="8" fill="none" stroke="${theme.a}" stroke-opacity="0.25"/>`);
  parts.push(`<text x="1178" y="65" font-family="${FONTS.mono}" font-size="13" fill="#fff" fill-opacity="0.8" letter-spacing="2">PROFILE ONLINE</text>`);
  parts.push(`<path d="M64 116 H376 L392 100 H1336" fill="none" stroke="url(#edge)" stroke-opacity="0.5"/>`);

  // Rel visual kiri dan panel oktagonal di belakang avatar.
  parts.push(`<path d="M64 174 V452 M58 190 H70 M58 226 H66 M58 262 H66 M58 298 H70 M58 334 H66 M58 370 H66 M58 406 H70 M58 442 H66" stroke="${theme.a}" stroke-opacity="0.5"/>`);
  parts.push(`<text x="54" y="486" transform="rotate(-90 54 486)" font-family="${FONTS.mono}" font-size="12" fill="#fff" fill-opacity="0.4" letter-spacing="3">MX / ${esc(data.serial)}</text>`);
  parts.push(`<path d="M${cx} 132 L${cx + 128} 182 L${cx + 178} 326 L${cx + 128} 470 L${cx} 520 L${cx - 128} 470 L${cx - 178} 326 L${cx - 128} 182 Z" fill="${theme.base1}" fill-opacity="0.3" stroke="${theme.a}" stroke-opacity="0.16"/>`);
  parts.push(`<circle cx="${cx}" cy="${cy}" r="157" fill="${theme.base1}" fill-opacity="0.5" stroke="#fff" stroke-opacity="0.08"/>`);
  parts.push(`<path d="${arc(cx, cy, 157, -2.75, -0.42)}" fill="none" stroke="url(#edge)" stroke-width="4" stroke-linecap="round"/>`);
  parts.push(`<path d="${arc(cx, cy, 157, 0.35, 2.35)}" fill="none" stroke="${theme.b}" stroke-width="4" stroke-linecap="round"/>`);
  parts.push(`<circle cx="${cx}" cy="${cy}" r="147" fill="none" stroke="${theme.a}" stroke-opacity="0.5" stroke-width="2"/>`);
  const ticks = [];
  for (let i = 0; i < 36; i++) {
    const angle = (Math.PI * 2 * i) / 36;
    const innerRadius = i % 3 === 0 ? 163 : 166;
    const outerRadius = 172;
    ticks.push(`M${f1(cx + innerRadius * Math.cos(angle))} ${f1(cy + innerRadius * Math.sin(angle))} L${f1(cx + outerRadius * Math.cos(angle))} ${f1(cy + outerRadius * Math.sin(angle))}`);
  }
  parts.push(`<path d="${ticks.join(" ")}" stroke="${theme.a}" stroke-opacity="0.38"/>`);
  parts.push(`<path d="M75 274 L61 260 L75 246 M381 378 L395 392 L381 406" fill="none" stroke="${theme.b}" stroke-width="2"/>`);

  // Badge level melayang dengan bentuk berbeda dari panel utama.
  const bx = cx - 87;
  const by = 490;
  parts.push(`<path d="M${bx + 18} ${by} H${bx + 156} L${bx + 174} ${by + 25} L${bx + 156} ${by + 50} H${bx + 18} L${bx} ${by + 25} Z" fill="url(#edge)" opacity="0.28" filter="url(#glow)"/>`);
  parts.push(`<path d="M${bx + 18} ${by} H${bx + 156} L${bx + 174} ${by + 25} L${bx + 156} ${by + 50} H${bx + 18} L${bx} ${by + 25} Z" fill="${theme.base1}" stroke="url(#edge)" stroke-width="2"/>`);
  parts.push(`<text x="${cx}" y="${by + 33}" text-anchor="middle" font-family="${FONTS.display}" font-weight="700" font-size="21" fill="#fff" letter-spacing="3">LEVEL ${data.level}</text>`);
  parts.push(`<text x="${cx}" y="578" text-anchor="middle" font-family="${FONTS.mono}" font-size="12" fill="#fff" fill-opacity="0.45" letter-spacing="3">ACTIVE MEMBER</text>`);

  // Panel identitas utama.
  parts.push(`<path d="${cutPanel(px, py, pw, 568, 30)}" fill="${theme.base1}" fill-opacity="0.72" stroke="url(#edge)" stroke-opacity="0.55" stroke-width="1.5"/>`);
  parts.push(`<path d="M${px + 30} ${py} H${px + 188} L${px + 206} ${py + 10} H${px + pw}" fill="none" stroke="${theme.a}" stroke-width="3"/>`);
  parts.push(`<path d="M${px + pw - 92} ${py + 568} H${px + 174} L${px + 158} ${py + 558} H${px}" fill="none" stroke="${theme.b}" stroke-opacity="0.65" stroke-width="2"/>`);
  parts.push(`<text x="${inner}" y="180" font-family="${FONTS.mono}" font-size="13" fill="${theme.a}" letter-spacing="4">PERSONAL DATA / ${esc(data.serial)}</text>`);
  parts.push(`<text x="${inner}" y="235" font-family="${FONTS.display}" font-weight="900" font-size="${data.name.length > 18 ? 36 : data.name.length > 13 ? 43 : 50}" fill="url(#title)" letter-spacing="1">${esc(data.name)}</text>`);
  parts.push(`<path d="M${inner} 255 H${inner + 54} L${inner + 64} 265 H${inner + 166}" fill="none" stroke="url(#edge)" stroke-width="3"/>`);
  parts.push(`<rect x="${inner + 184}" y="250" width="${Math.min(310, 32 + data.role.length * 10)}" height="28" rx="14" fill="${theme.a}" fill-opacity="0.1" stroke="${theme.a}" stroke-opacity="0.3"/>`);
  parts.push(`<text x="${inner + 202}" y="269" font-family="${FONTS.mono}" font-size="13" fill="#fff" fill-opacity="0.8" letter-spacing="2">${esc(data.role)}</text>`);

  const statCard = (x, width, label, value, accent, valueSize) =>
    `<path d="${cutPanel(x, 306, width, 106, 16)}" fill="#fff" fill-opacity="0.045" stroke="${accent}" stroke-opacity="0.32"/>` +
    `<path d="M${x} 322 V306 H${x + 16}" fill="none" stroke="${accent}" stroke-width="2"/>` +
    `<text x="${x + 20}" y="337" font-family="${FONTS.mono}" font-size="12" fill="${accent}" letter-spacing="3">${esc(label)}</text>` +
    `<text x="${x + 20}" y="382" font-family="${FONTS.display}" font-weight="700" font-size="${valueSize}" fill="#fff">${esc(value)}</text>`;
  parts.push(statCard(inner, 190, "USER ID", `#${String(data.userID).padStart(4, "0")}`, theme.a, 30));
  parts.push(statCard(inner + 206, contentWidth - 206, "CURRENT BALANCE", data.money, theme.b, data.money.length > 16 ? 24 : 30));

  // Progres EXP dengan indikator persen dan segmentasi diagonal.
  parts.push(`<text x="${inner}" y="457" font-family="${FONTS.mono}" font-size="12" fill="#fff" fill-opacity="0.65" letter-spacing="3">EXPERIENCE PROGRESS</text>`);
  parts.push(`<text x="${right}" y="457" text-anchor="end" font-family="${FONTS.mono}" font-size="13" fill="${theme.a}" letter-spacing="1">${data.exp} / ${data.expToNext} EXP</text>`);
  parts.push(`<path d="M${inner + 10} 474 H${right} L${right - 10} 496 H${inner} Z" fill="#fff" fill-opacity="0.06" stroke="#fff" stroke-opacity="0.14"/>`);
  const fillWidth = Math.max(0, contentWidth * progress);
  if (fillWidth > 0) {
    const endX = inner + Math.max(10, fillWidth);
    parts.push(`<path d="M${inner + 10} 474 H${f1(endX)} L${f1(Math.max(inner, endX - 10))} 496 H${inner} Z" fill="url(#bar)"/>`);
  }
  const segments = [];
  for (let x = inner + 30; x < right - 4; x += 30) segments.push(`M${x} 474 L${x - 10} 496`);
  parts.push(`<path d="${segments.join(" ")}" stroke="${theme.base1}" stroke-opacity="0.55" stroke-width="2"/>`);
  parts.push(`<text x="${inner}" y="516" font-family="${FONTS.mono}" font-size="11" fill="#fff" fill-opacity="0.42" letter-spacing="2">NEXT LEVEL</text>`);
  parts.push(`<text x="${right}" y="516" text-anchor="end" font-family="${FONTS.display}" font-weight="700" font-size="15" fill="#fff" fill-opacity="0.8">${Math.round(progress * 100)}%</text>`);

  // Statistik aktivitas dan pencapaian dari versi FBA tetap dipertahankan.
  const cells = [
    { label: "RACE", value: data.race, accent: theme.a },
    { label: "CHAT", value: String(data.totalChat), accent: theme.b },
    { label: "COMMAND", value: String(data.totalCommand), accent: theme.a },
    { label: "ROLE", value: data.role, accent: theme.b },
  ];
  cells.forEach((cell, index) => {
    const x = inner + index * 192;
    parts.push(`<path d="${cutPanel(x, 534, 180, 70, 12)}" fill="#fff" fill-opacity="0.04" stroke="${cell.accent}" stroke-opacity="0.28"/>`);
    parts.push(`<text x="${x + 15}" y="558" font-family="${FONTS.mono}" font-size="10" fill="${cell.accent}" letter-spacing="2">${cell.label}</text>`);
    const value = fontSafe(cell.value, 18, "-");
    const size = value.length > 13 ? 13 : value.length > 9 ? 16 : 19;
    parts.push(`<text x="${x + 15}" y="587" font-family="${FONTS.display}" font-weight="700" font-size="${size}" fill="#fff">${esc(value)}</text>`);
  });

  const achievementColor = data.achColor || theme.b;
  parts.push(`<path d="${cutPanel(inner, 620, contentWidth, 64, 14)}" fill="${achievementColor}" fill-opacity="0.055" stroke="${achievementColor}" stroke-opacity="0.38"/>`);
  parts.push(`<text x="${inner + 18}" y="644" font-family="${FONTS.mono}" font-size="10" fill="${achievementColor}" letter-spacing="2">ACHIEVEMENT</text>`);
  parts.push(`<text x="${inner + 18}" y="670" font-family="${FONTS.display}" font-weight="700" font-size="17" fill="#fff">${esc(data.achievement)}</text>`);
  const starCount = Math.min(5, Math.max(0, Number(data.achStars) || 0));
  for (let index = 0; index < starCount; index++) {
    const starX = right - 26 - (starCount - 1 - index) * 28;
    parts.push(`<path d="${starPoly(starX, 652, 10, 4)}" fill="${achievementColor}" stroke="#fff" stroke-opacity="0.3"/>`);
  }

  // Footer dan ornamen data kecil.
  parts.push(`<path d="M64 724 H1336" stroke="#fff" stroke-opacity="0.1"/>`);
  parts.push(`<text x="64" y="758" font-family="${FONTS.display}" font-weight="700" font-size="17" fill="#fff" letter-spacing="3">SupanigaMX</text>`);
  parts.push(`<text x="234" y="757" font-family="${FONTS.mono}" font-size="11" fill="#fff" fill-opacity="0.38" letter-spacing="2">FUTURE IDENTITY PROTOCOL</text>`);
  parts.push(`<text x="1336" y="757" text-anchor="end" font-family="${FONTS.mono}" font-size="12" fill="#fff" fill-opacity="0.5" letter-spacing="2">${esc(data.stamp)}</text>`);
  parts.push(`<rect x="1318" y="98" width="4" height="4" fill="${theme.a}"/><rect x="1328" y="98" width="4" height="4" fill="${theme.b}"/>`);

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>` +
    `<linearGradient id="edge" x1="0" x2="1"><stop offset="0" stop-color="${theme.a}"/><stop offset="1" stop-color="${theme.b}"/></linearGradient>` +
    `<linearGradient id="bar" x1="0" x2="1"><stop offset="0" stop-color="${theme.a}"/><stop offset="1" stop-color="${theme.b}"/></linearGradient>` +
    `<linearGradient id="title" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.72" stop-color="#ffffff"/><stop offset="1" stop-color="${theme.a}"/></linearGradient>` +
    `<linearGradient id="facet" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${theme.a}" stop-opacity="0"/><stop offset="1" stop-color="${theme.a}" stop-opacity="0.35"/></linearGradient>` +
    `<pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#fff" stroke-opacity="0.025"/></pattern>` +
    `<filter id="glow" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="8"/></filter>` +
    `</defs><rect width="${W}" height="${H}" fill="${theme.base1}" fill-opacity="0.28"/>${parts.join("")}</svg>`
  );
}

/**
 * @param {{ name: string, userID: number, money: number, level: number, exp: number, expToNext: number, role?: string, race?: string, totalChat?: number, totalCommand?: number, achievement?: string, achColor?: string|null, achStars?: number, avatarUrl?: string|null, title?: string }} data
 * @returns {Promise<Buffer>} JPEG kartu status
 */
async function renderProfileCard(data) {
  const numericID = Math.abs(Number(data.userID) || 0);
  const theme = PALETTES[numericID % PALETTES.length];
  const name = fontSafe(data.name, 22, `USER ${data.userID}`);
  const info = {
    title: fontSafe(data.title || "USER STATUS", 24, "USER STATUS").toUpperCase(),
    stamp: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    serial: `ID-${String(data.userID).padStart(4, "0")}`,
    name,
    userID: data.userID,
    money: formatMoney(data.money),
    level: Number(data.level) || 1,
    exp: Number(data.exp) || 0,
    expToNext: Math.max(1, Number(data.expToNext) || 100),
    role: fontSafe(data.role || "USER", 18, "USER").toUpperCase(),
    race: fontSafe(data.race || "Human", 16, "Human"),
    totalChat: data.totalChat ?? 0,
    totalCommand: data.totalCommand ?? 0,
    achievement: fontSafe(data.achievement || "NONE", 36, "NONE"),
    achColor: data.achColor || null,
    achStars: data.achStars || 0,
  };
  const [bg, avatar] = await Promise.all([nebula(theme), fetchAvatar(data.avatarUrl).then((buffer) => avatarLayer(buffer, name, theme))]);
  return sharp(bg)
    .composite([{ input: avatar, left: AX, top: AY }, { input: svgToPng(overlay(theme, info)), left: 0, top: 0 }])
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
}

module.exports = { renderProfileCard, formatMoney };
