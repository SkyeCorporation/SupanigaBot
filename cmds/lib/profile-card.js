/**
 * Kartu identitas profesional untuk .status dan .whois.
 * Foto profil dipertahankan terang, sedangkan hierarki data, ikon SVG,
 * aksen per pengguna, dan panel achievement dibuat konsisten.
 */
const sharp = require("sharp");
const { svgToPng, esc, fontSafe, FONTS } = require("./render");
const { PALETTES } = require("./collage");
const { svgIcon } = require("./card-icons");
const { fantasyStar } = require("./fantasyStar");
const { getBorder } = require("./cardBorders");
const { platinumDefs, platinumBack, platinumFront, tierBack, tierFront } = require("./platinumFx");

const W = 1400;
const H = 840;
const AV = 288;
const AX = 92;
const AY = 186;

const TIERS = [
  { min: 50, name: "MYTHIC", color: "#f0abfc" },
  { min: 35, name: "DIAMOND", color: "#67e8f9" },
  { min: 25, name: "PLATINUM", color: "#c7d2fe" },
  { min: 15, name: "GOLD", color: "#fbbf24" },
  { min: 7, name: "SILVER", color: "#cbd5e1" },
  { min: 0, name: "BRONZE", color: "#fb923c" },
];
const tierOf = (level) => TIERS.find((tier) => (Number(level) || 0) >= tier.min) || TIERS[TIERS.length - 1];

function formatMoney(value) {
  const number = Math.round((Number(value) || 0) * 100) / 100;
  return `$${number.toLocaleString("en-US", {
    minimumFractionDigits: number % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatNumber(value) {
  return Math.max(0, Number(value) || 0).toLocaleString("en-US");
}

async function fetchAvatar(url) {
  if (!url) return null;
  try {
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

async function initialsAvatar(name, theme) {
  const initials = fontSafe(name, 40, "U").split(" ").filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "U";
  return svgToPng(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${AV}" height="${AV}"><defs>` +
      `<linearGradient id="avatarBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2f4ff"/><stop offset="1" stop-color="${theme.a}"/></linearGradient>` +
      `<pattern id="avatarGrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#0f172a" stroke-opacity="0.06"/></pattern></defs>` +
      `<rect width="${AV}" height="${AV}" fill="url(#avatarBg)"/><rect width="${AV}" height="${AV}" fill="url(#avatarGrid)"/>` +
      `<circle cx="${AV / 2}" cy="${AV / 2}" r="94" fill="#ffffff" fill-opacity="0.3"/>` +
      `<text x="${AV / 2}" y="${AV / 2 + 32}" text-anchor="middle" font-family="${FONTS.display}" font-weight="800" font-size="90" fill="#0f2740">${esc(initials)}</text></svg>`,
  );
}

async function avatarLayer(buffer, name, theme) {
  const source = buffer || (await initialsAvatar(name, theme));
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${AV}" height="${AV}"><rect width="${AV}" height="${AV}" rx="30" fill="#fff"/></svg>`,
  );
  try {
    // Tidak ada overlay gelap di atas foto. Sedikit peningkatan exposure menjaga
    // foto asli tetap jelas setelah kompresi JPEG WhatsApp.
    return await sharp(source, { failOn: "none" })
      .resize(AV, AV, { fit: "cover", position: "attention" })
      .modulate({ brightness: 1.08, saturation: 1.04 })
      .linear(1.03, -2)
      .composite([{ input: mask, blend: "dest-in" }])
      .png()
      .toBuffer();
  } catch {
    return sharp(await initialsAvatar(name, theme)).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  }
}

function background(theme, numericID) {
  const shift = numericID % 5;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050b16"/><stop offset="0.52" stop-color="#0a182a"/><stop offset="1" stop-color="#07111f"/></linearGradient>
    <radialGradient id="haloA"><stop offset="0" stop-color="${theme.a}" stop-opacity="0.22"/><stop offset="1" stop-color="${theme.a}" stop-opacity="0"/></radialGradient>
    <radialGradient id="haloB"><stop offset="0" stop-color="${theme.b}" stop-opacity="0.12"/><stop offset="1" stop-color="${theme.b}" stop-opacity="0"/></radialGradient>
    <pattern id="bgGrid" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M56 0H0V56" fill="none" stroke="#d7e8f7" stroke-opacity="0.025"/></pattern>
  </defs><rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#bgGrid)"/>
  <circle cx="${1120 + shift * 22}" cy="80" r="480" fill="url(#haloA)"/><circle cx="100" cy="790" r="390" fill="url(#haloB)"/>
  <path d="M820 0h580v250L1050 0Z" fill="${theme.a}" fill-opacity="0.025"/>
  <path d="M0 700 430 270M0 730 460 270" stroke="${theme.a}" stroke-opacity="0.07"/>
  </svg>`;
  return svgToPng(svg);
}

function roundedPanel(x, y, w, h, stroke = "#ffffff", opacity = 0.045, radius = 22) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="#ffffff" fill-opacity="${opacity}" stroke="${stroke}" stroke-opacity="0.14"/>`;
}

function overlay(theme, data) {
  const rightX = 438;
  const inner = 482;
  const right = 1300;
  const contentWidth = right - inner;
  const progress = Math.max(0, Math.min(1, data.exp / Math.max(1, data.expToNext)));
  const achievementColor = data.achievement === "NONE" ? "#8294a8" : data.achColor || "#4ade80";
  const parts = [];
  const tierColor = tierOf(data.level).color;
  const tierRank = TIERS.length - TIERS.indexOf(tierOf(data.level));
  const custom = getBorder(data.border);
  const frameColor = custom ? (custom.rainbow ? "url(#platGrad)" : custom.color) : tierColor;
  const frameSw = custom ? 3.4 : 2;

  // Header dan identitas produk.
  parts.push(`<rect x="22" y="22" width="1356" height="796" rx="36" fill="none" stroke="${custom ? frameColor : "url(#accent)"}" stroke-opacity="${custom ? 0.9 : 0.38}" stroke-width="${custom ? 3 : 1.5}"/><rect x="30" y="30" width="1340" height="780" rx="30" fill="none" stroke="#ffffff" stroke-opacity="0.05"/>`);
  parts.push(`<path d="M56 86V56h30M1314 56h30v30M56 754v30h30M1314 784h30v-30" fill="none" stroke="${theme.a}" stroke-opacity="0.55" stroke-width="2"/>`);
  parts.push(`<rect x="58" y="48" width="34" height="34" rx="10" fill="url(#accent)" fill-opacity="0.2" stroke="${theme.a}" stroke-opacity="0.55"/>`);
  parts.push(svgIcon("shield", 65, 55, 20, theme.a, 1.7));
  parts.push(`<text x="108" y="68" font-family="${FONTS.display}" font-weight="700" font-size="18" fill="#f3f8fc" letter-spacing="3">SUPANIGA MX</text>`);
  parts.push(`<text x="108" y="88" font-family="${FONTS.mono}" font-size="11" fill="#8ea5b9" letter-spacing="2">PROFESSIONAL MEMBER IDENTITY</text>`);
  parts.push(`<rect x="1138" y="51" width="198" height="36" rx="18" fill="#ffffff" fill-opacity="0.045" stroke="#ffffff" stroke-opacity="0.12"/>`);
  parts.push(`<circle cx="1160" cy="69" r="4" fill="#5eead4"/><circle cx="1160" cy="69" r="8" fill="none" stroke="#5eead4" stroke-opacity="0.2"/>`);
  parts.push(`<text x="1178" y="74" font-family="${FONTS.mono}" font-size="12" fill="#c7d5e1" letter-spacing="1.5">PROFILE VERIFIED</text>`);
  parts.push(`<path d="M56 116H1344" stroke="#d7e8f7" stroke-opacity="0.09"/><path d="M56 116H278" stroke="url(#accent)" stroke-width="2"/>`);

  // Panel kiri: foto terang tanpa filter gelap, level, ID, dan role.
  parts.push(roundedPanel(56, 146, 350, 622, theme.a, 0.035, 30));
  parts.push(`<rect x="80" y="174" width="312" height="312" rx="42" fill="#dcecf7" fill-opacity="0.08" stroke="${frameColor}" stroke-opacity="${custom ? 1 : 0.75}" stroke-width="${frameSw}"/>`);
  parts.push(`<path d="M80 222v-28a20 20 0 0 1 20-20h28M344 174h28a20 20 0 0 1 20 20v28M80 438v28a20 20 0 0 0 20 20h28M344 486h28a20 20 0 0 0 20-20v-28" fill="none" stroke="${frameColor}" stroke-width="${custom ? 4.5 : 3}"/>`);
  parts.push(`<rect x="92" y="498" width="288" height="92" rx="18" fill="url(#accent)" fill-opacity="0.11" stroke="${theme.a}" stroke-opacity="0.28"/>`);
  parts.push(svgIcon("level", 112, 521, 30, theme.a));
  parts.push(`<text x="158" y="522" font-family="${FONTS.mono}" font-size="11" fill="#9db1c3" letter-spacing="2">ACCOUNT LEVEL</text>`);
  parts.push(`<text x="158" y="552" font-family="${FONTS.display}" font-weight="800" font-size="26" fill="#f5f9fc">LEVEL ${data.level}</text>`);
  for (let i = 0; i < tierRank; i++) parts.push(fantasyStar(165 + i * 22, 573, 7.5, { tint: tierColor }));
  parts.push(svgIcon("id", 96, 621, 25, "#8ea5b9"));
  parts.push(`<text x="136" y="629" font-family="${FONTS.mono}" font-size="11" fill="#8298ab" letter-spacing="2">USER ID</text>`);
  parts.push(`<text x="376" y="641" text-anchor="end" font-family="${FONTS.display}" font-weight="700" font-size="23" fill="#edf6fc">#${String(data.userID).padStart(4, "0")}</text>`);
  parts.push(`<path d="M92 664H380" stroke="#ffffff" stroke-opacity="0.08"/>`);
  parts.push(svgIcon("shield", 96, 684, 25, theme.b));
  parts.push(`<text x="136" y="692" font-family="${FONTS.mono}" font-size="11" fill="#8298ab" letter-spacing="2">ACCESS ROLE</text>`);
  parts.push(`<text x="376" y="704" text-anchor="end" font-family="${FONTS.body}" font-weight="700" font-size="21" fill="#edf6fc">${esc(data.role)}</text>`);
  parts.push(`<circle cx="101" cy="743" r="4" fill="#5eead4"/><text x="116" y="748" font-family="${FONTS.mono}" font-size="11" fill="#8ea5b9" letter-spacing="1.5">ACTIVE MEMBER</text>`);
  parts.push(`<text x="380" y="748" text-anchor="end" font-family="${FONTS.mono}" font-size="11" fill="#657d91">${esc(data.serial)}</text>`);

  // Panel kanan dan hierarki nama.
  parts.push(roundedPanel(rightX, 146, 906, 622, "#d7e8f7", 0.035, 30));
  parts.push(`<path d="M438 176a30 30 0 0 1 30-30h172" fill="none" stroke="url(#accent)" stroke-width="3"/>`);
  parts.push(`<text x="${inner}" y="184" font-family="${FONTS.mono}" font-size="12" fill="${theme.a}" letter-spacing="3">${esc(data.title)} / PERSONAL PROFILE</text>`);
  const nameSize = Math.round(Math.max(30, Math.min(54, (right - inner - 330) / (Math.max(data.name.length, 1) * 0.8))));
  parts.push(`<text x="${inner}" y="244" font-family="${FONTS.display}" font-weight="800" font-size="${nameSize}" fill="#f5f9fc" letter-spacing="0.5">${esc(data.name)}</text>`);
  const tier = tierOf(data.level);
  const rolePillW = Math.min(300, 52 + data.role.length * 10);
  parts.push(`<rect x="${inner}" y="265" width="${rolePillW}" height="30" rx="15" fill="${theme.a}" fill-opacity="0.09" stroke="${theme.a}" stroke-opacity="0.3"/>`);
  parts.push(svgIcon("shield", inner + 10, 270, 20, theme.a, 1.6));
  parts.push(`<text x="${inner + 38}" y="285" font-family="${FONTS.mono}" font-size="12" fill="#c6d8e6" letter-spacing="1.5">${esc(data.role)}</text>`);
  const tierX = inner + rolePillW + 12;
  const tierW = 56 + (tier.name.length + 5) * 11.4;
  parts.push(`<rect x="${tierX}" y="265" width="${tierW}" height="30" rx="15" fill="${tier.color}" fill-opacity="0.1" stroke="${tier.color}" stroke-opacity="0.5"/>`);
  parts.push(fantasyStar(tierX + 20, 280, 8, { tint: tier.color }));
  parts.push(`<text x="${tierX + 38}" y="285" font-family="${FONTS.mono}" font-weight="700" font-size="12" fill="${tier.color}" letter-spacing="2">${tier.name} TIER</text>`);
  parts.push(`<text x="${right}" y="282" text-anchor="end" font-family="${FONTS.mono}" font-size="12" fill="#6f879b" letter-spacing="2">${esc(data.stamp)}</text>`);

  // Saldo dan ras: kartu dengan ikon SVG dan garis aksen.
  const fitSize = (text, avail, max) => Math.max(15, Math.min(max, Math.floor(avail / (Math.max(String(text).length, 1) * 0.74))));
  const statCard = (x, width, label, value, icon, accent, maxSize) =>
    `<rect x="${x}" y="320" width="${width}" height="100" rx="20" fill="#ffffff" fill-opacity="0.04" stroke="${accent}" stroke-opacity="0.26"/>` +
    `<path d="M${x + 24} 321H${x + width - 24}" stroke="${accent}" stroke-opacity="0.7" stroke-width="2"/>` +
    `<rect x="${x + 18}" y="340" width="52" height="52" rx="15" fill="${accent}" fill-opacity="0.12" stroke="${accent}" stroke-opacity="0.3"/>` +
    svgIcon(icon, x + 30, 352, 28, accent) +
    `<text x="${x + 86}" y="348" font-family="${FONTS.mono}" font-size="11" fill="#8da4b7" letter-spacing="2">${esc(label)}</text>` +
    `<text x="${x + 86}" y="392" font-family="${FONTS.display}" font-weight="700" font-size="${fitSize(value, width - 86 - 20, maxSize)}" fill="#f4f8fb">${esc(value)}</text>`;
  parts.push(statCard(inner, 394, "CURRENT BALANCE", data.money, "coin", "#fbbf24", 30));
  parts.push(statCard(inner + 414, contentWidth - 414, "CHARACTER RACE", data.race, "race", theme.a, 28));

  // EXP dan progres.
  parts.push(`<text x="${inner}" y="452" font-family="${FONTS.mono}" font-size="11" fill="#91a7ba" letter-spacing="2">EXPERIENCE PROGRESS</text>`);
  parts.push(`<text x="${right}" y="452" text-anchor="end" font-family="${FONTS.mono}" font-size="12" fill="${theme.a}">${formatNumber(data.exp)} / ${formatNumber(data.expToNext)} EXP</text>`);
  parts.push(`<rect x="${inner}" y="466" width="${contentWidth}" height="18" rx="9" fill="#ffffff" fill-opacity="0.055"/>`);
  if (progress > 0) parts.push(`<rect x="${inner}" y="466" width="${Math.max(12, contentWidth * progress)}" height="18" rx="9" fill="url(#accent)"/>`);
  parts.push(fantasyStar(inner + 10 + (contentWidth - 20) * progress, 475, 9, { tint: theme.a }));
  parts.push(`<text x="${inner}" y="506" font-family="${FONTS.mono}" font-size="10" fill="#637c90" letter-spacing="1.5">NEXT LEVEL ${data.level + 1}</text>`);
  parts.push(`<text x="${right}" y="506" text-anchor="end" font-family="${FONTS.body}" font-weight="700" font-size="15" fill="#b8cbd9">${Math.round(progress * 100)}% · ${formatNumber(Math.max(0, data.expToNext - data.exp))} EXP lagi</text>`);

  // Kotak statistik yang dipertegas: total chat, total command, aktivitas.
  const totalChat = Number(data.totalChatRaw) || 0;
  const totalCmd = Number(data.totalCommandRaw) || 0;
  const cmdRatio = totalChat + totalCmd > 0 ? Math.round((totalCmd / (totalChat + totalCmd)) * 100) : 0;
  const kpis = [
    { label: "TOTAL CHAT", value: formatNumber(data.totalChat), icon: "chat", color: theme.a, sub: "pesan terkirim" },
    { label: "TOTAL COMMAND", value: formatNumber(data.totalCommand), icon: "command", color: theme.b, sub: "perintah dipakai" },
    { label: "ACTIVITY", value: formatNumber(totalChat + totalCmd), icon: "spark", color: "#5eead4", sub: `${cmdRatio}% berupa command` },
  ];
  const kw = (contentWidth - 32) / 3;
  const kMax = Math.max(1, ...kpis.map((k) => Number(String(k.value).replace(/,/g, '')) || 0));
  kpis.forEach((k, index) => {
    const x = inner + index * (kw + 16);
    parts.push(`<rect x="${x}" y="530" width="${kw}" height="104" rx="20" fill="${k.color}" fill-opacity="0.07" stroke="${k.color}" stroke-opacity="0.42" stroke-width="1.4"/>`);
    parts.push(`<path d="M${x + 22} 531H${x + kw - 22}" stroke="${k.color}" stroke-width="2.5"/>`);
    parts.push(`<rect x="${x + 16}" y="550" width="50" height="50" rx="15" fill="${k.color}" fill-opacity="0.16" stroke="${k.color}" stroke-opacity="0.4"/>`);
    parts.push(svgIcon(k.icon, x + 28, 562, 26, k.color));
    parts.push(`<text x="${x + 80}" y="562" font-family="${FONTS.mono}" font-size="10.5" fill="#9fb4c6" letter-spacing="2">${k.label}</text>`);
    parts.push(`<text x="${x + 80}" y="597" font-family="${FONTS.display}" font-weight="800" font-size="${k.value.length > 8 ? 27 : 34}" fill="#ffffff">${esc(k.value)}</text>`);
    parts.push(`<rect x="${x + 80}" y="625" width="${kw - 100}" height="4" rx="2" fill="#ffffff" fill-opacity="0.08"/>`);
    parts.push(`<rect x="${x + 80}" y="625" width="${Math.max(4, ((kw - 100) * (Number(String(k.value).replace(/,/g, "")) || 0)) / kMax)}" height="4" rx="2" fill="${k.color}"/>`);
    parts.push(`<text x="${x + 80}" y="618" font-family="${FONTS.body}" font-weight="600" font-size="13" fill="${k.color}" fill-opacity="0.85">${esc(k.sub)}</text>`);
  });

  // Achievement yang sedang dipasang.
  const noAch = data.achievement === "NONE";
  const level = Math.min(5, Math.max(0, Number(data.achStars) || 0));
  const platinum = !noAch && level >= 5;
  if (platinum) {
    parts.push(platinumBack(inner, 652, contentWidth, 88, 18));
  } else if (!noAch && level >= 1) {
    parts.push(tierBack(inner, 652, contentWidth, 88, 18, achievementColor, level));
  } else {
    parts.push(`<rect x="${inner}" y="652" width="${contentWidth}" height="88" rx="18" fill="${achievementColor}" fill-opacity="0.05" stroke="${achievementColor}" stroke-opacity="0.35" stroke-width="1"${noAch ? ' stroke-dasharray="7 6"' : ""}/>`);
  }
  parts.push(`<rect x="${inner + 16}" y="668" width="54" height="54" rx="16" fill="${achievementColor}" fill-opacity="0.12"/>`);
  parts.push(svgIcon(data.achievement === "NONE" ? "medal" : "trophy", inner + 29, 681, 28, platinum ? "#e0f2fe" : achievementColor));
  parts.push(`<text x="${inner + 86}" y="678" font-family="${FONTS.mono}" font-size="10" fill="${achievementColor}" letter-spacing="2">EQUIPPED ACHIEVEMENT${data.achRarity ? " · " + esc(data.achRarity.toUpperCase()) : ""}</text>`);
  parts.push(`<text x="${inner + 86}" y="711" font-family="${FONTS.body}" font-weight="700" font-size="${noAch ? 18 : 21}" fill="${noAch ? "#7f93a6" : platinum ? "url(#platGrad)" : achievementColor}">${esc(noAch ? "Belum ada achievement dipasang · gunakan .setach" : data.achievement)}</text>`);
  const starCount = Math.min(5, Math.max(0, Number(data.achStars) || 0));
  for (let index = 0; index < 5; index++) {
    parts.push(fantasyStar(right - 24 - (4 - index) * 30, 696, 11, { filled: index < starCount, tint: achievementColor }));
  }

  if (platinum) parts.push(platinumFront(inner, 652, contentWidth, 88, 18, "st"));
  else if (!noAch && level >= 1) parts.push(tierFront(inner, 652, contentWidth, 88, 18, achievementColor, level, "st"));

  parts.push(`<path d="M56 794H1344" stroke="#ffffff" stroke-opacity="0.08"/>`);
  parts.push(`<text x="56" y="819" font-family="${FONTS.body}" font-weight="700" font-size="15" fill="#a9bdcc" letter-spacing="2">SupanigaMX</text>`);
  parts.push(`<text x="224" y="819" font-family="${FONTS.mono}" font-size="10" fill="#60798e" letter-spacing="2">IDENTITY • PROGRESS • ACHIEVEMENT</text>`);
  parts.push(`<text x="1344" y="819" text-anchor="end" font-family="${FONTS.mono}" font-size="11" fill="#60798e" letter-spacing="1.5">CARD / ${esc(data.serial)}</text>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${theme.a}"/><stop offset="1" stop-color="${theme.b}"/></linearGradient>
    ${platinumDefs()}
    <filter id="achGlow" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="14"/></filter>
  </defs>${parts.join("")}</svg>`;
}

function starPath(cx, cy, outer = 10, inner = 4) {
  const points = [];
  for (let index = 0; index < 10; index++) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`);
  }
  return `M${points[0]} L${points.slice(1).join(" ")} Z`;
}

/** @returns {Promise<Buffer>} JPEG kartu status */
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
    totalChatRaw: data.totalChat ?? 0,
    totalCommandRaw: data.totalCommand ?? 0,
    achievement: fontSafe(data.achievement || "NONE", 36, "NONE"),
    achColor: data.achColor || null,
    achStars: data.achStars || 0,
    achRarity: fontSafe(data.achRarity || "", 20, ""),
  };
  const [bg, avatar] = await Promise.all([
    Promise.resolve(background(theme, numericID)),
    fetchAvatar(data.avatarUrl).then((buffer) => avatarLayer(buffer, name, theme)),
  ]);
  return sharp(bg)
    .composite([
      { input: svgToPng(overlay(theme, info)), left: 0, top: 0 },
      { input: avatar, left: AX, top: AY },
    ])
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

module.exports = { renderProfileCard, formatMoney, buildProfileOverlay: overlay, tierOf };
