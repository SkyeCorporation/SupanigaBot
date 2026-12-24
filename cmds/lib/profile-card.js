/**
 * Kartu profil untuk .status dan .whois (rombak total).
 * Sampul (.setbg) menempati bagian atas kartu, foto profil bulat menimpa sampul di sisi kiri,
 * dan seluruh palet warna kartu diturunkan dari warna dominan sampul.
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
const COVER_H = 370;
const AV = 224; // diameter foto profil
const AV_CX = 190;
const AV_CY = 368;
const WARN_LIMIT = 3;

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
  return `$${number.toLocaleString("en-US", { minimumFractionDigits: number % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

function formatNumber(value) {
  return Math.max(0, Number(value) || 0).toLocaleString("en-US");
}

/** Singkat angka besar agar muat di kartu: 1.2K, 3.4M. */
function compact(value) {
  const n = Math.max(0, Number(value) || 0);
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e5) return `${(n / 1e3).toFixed(0)}K`;
  return formatNumber(n);
}

async function fetchImage(url) {
  if (!url) return null;
  try {
    const text = String(url);
    if (text.startsWith("file://")) return require("node:fs").readFileSync(text.slice("file://".length));
    const response = await fetch(text, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length ? buffer : null;
  } catch {
    return null;
  }
}

// ---------- palet warna dari sampul ----------

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function mixHex(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

const hueDistance = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** Ambil warna dominan + aksen kedua dari gambar sampul. Mengembalikan tema kartu. */
async function paletteFromImage(buffer) {
  const { data } = await sharp(buffer, { failOn: "none" }).resize(64, 64, { fit: "cover" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bins = Array.from({ length: 24 }, () => ({ w: 0, h: 0, s: 0, l: 0, n: 0, x: 0, y: 0 }));
  let sumL = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 3) {
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    sumL += l;
    count++;
    if (s < 0.14 || l < 0.1 || l > 0.92) continue; // abaikan abu-abu, hampir hitam dan hampir putih
    const weight = s * (1 - Math.abs(l - 0.5) * 1.1) + 0.02;
    const bin = bins[Math.floor(h / 15) % 24];
    bin.w += weight; bin.n += 1; bin.s += s * weight; bin.l += l * weight;
    bin.x += Math.cos((h * Math.PI) / 180) * weight; bin.y += Math.sin((h * Math.PI) / 180) * weight;
  }
  const ranked = bins.filter((b) => b.w > 0).sort((a, b) => b.w - a.w);
  const hueOf = (b) => ((Math.atan2(b.y, b.x) * 180) / Math.PI + 360) % 360;
  if (!ranked.length || ranked[0].w < 1.2) {
    // sampul monokrom: gunakan nada netral kebiruan sesuai terang gelapnya
    const bright = sumL / Math.max(1, count);
    return buildTheme(215, 0.18, bright > 0.5 ? 0.68 : 0.62, 215 + 25, 0.22, 0.66, "neutral");
  }
  const first = ranked[0];
  const h1 = hueOf(first);
  const s1 = first.s / first.w;
  const second = ranked.find((b) => hueDistance(hueOf(b), h1) >= 40 && b.w > first.w * 0.18);
  const h2 = second ? hueOf(second) : h1 + 38;
  const s2 = second ? second.s / second.w : s1;
  return buildTheme(h1, s1, 0.6, h2, s2, 0.64, second ? "cover" : "cover-mono");
}

function buildTheme(h1, s1, l1, h2, s2, l2, source) {
  const sat1 = Math.max(0.5, Math.min(0.9, s1 * 1.1));
  const sat2 = Math.max(0.45, Math.min(0.9, s2 * 1.05));
  return {
    source,
    a: hslToHex(h1, source === "neutral" ? s1 : sat1, l1),
    b: hslToHex(h2, source === "neutral" ? s2 : sat2, l2),
    base1: hslToHex(h1, Math.min(0.55, s1 + 0.1), 0.045),
    base2: hslToHex(h1, Math.min(0.5, s1 + 0.05), 0.105),
    deep: hslToHex(h1, Math.min(0.5, s1 + 0.05), 0.07),
  };
}

function defaultTheme(numericID) {
  const p = PALETTES[numericID % PALETTES.length];
  return { source: "default", a: p.a, b: p.b, base1: p.base1, base2: p.base2, deep: p.base1 };
}

// ---------- lapisan gambar ----------

function background(theme) {
  return svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${theme.base2}"/><stop offset="1" stop-color="${theme.base1}"/></linearGradient>
    <radialGradient id="glowA"><stop offset="0" stop-color="${theme.a}" stop-opacity="0.2"/><stop offset="1" stop-color="${theme.a}" stop-opacity="0"/></radialGradient>
    <radialGradient id="glowB"><stop offset="0" stop-color="${theme.b}" stop-opacity="0.14"/><stop offset="1" stop-color="${theme.b}" stop-opacity="0"/></radialGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#ffffff" stroke-opacity="0.022"/></pattern>
  </defs><rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#grid)"/>
  <circle cx="1180" cy="700" r="520" fill="url(#glowB)"/><circle cx="220" cy="560" r="480" fill="url(#glowA)"/></svg>`);
}

async function coverLayer(buffer) {
  if (!buffer) return null;
  try {
    return await sharp(buffer, { failOn: "none" }).rotate().resize(W, COVER_H, { fit: "cover", position: "attention" }).modulate({ saturation: 1.05 }).jpeg({ quality: 92 }).toBuffer();
  } catch {
    return null;
  }
}

async function initialsAvatar(name, theme) {
  const initials = fontSafe(name, 40, "U").split(" ").filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "U";
  return svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="${AV}" height="${AV}"><defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${theme.a}"/><stop offset="1" stop-color="${theme.b}"/></linearGradient></defs>
    <rect width="${AV}" height="${AV}" fill="url(#g)"/>
    <text x="${AV / 2}" y="${AV / 2 + 28}" text-anchor="middle" font-family="${FONTS.ui}" font-weight="700" font-size="84" fill="#ffffff" fill-opacity="0.95">${esc(initials)}</text></svg>`);
}

async function avatarLayer(buffer, name, theme) {
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${AV}" height="${AV}"><circle cx="${AV / 2}" cy="${AV / 2}" r="${AV / 2}" fill="#fff"/></svg>`);
  const render = (src, fit = "cover") => sharp(src, { failOn: "none" }).resize(AV, AV, { fit, position: "attention" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  try {
    return await render(buffer || (await initialsAvatar(name, theme)));
  } catch {
    return render(await initialsAvatar(name, theme));
  }
}

// ---------- overlay ----------

function overlay(theme, d) {
  const parts = [];
  const tier = tierOf(d.level);
  const tierRank = TIERS.length - TIERS.indexOf(tier);
  const custom = getBorder(d.border);
  const frame = custom ? (custom.rainbow ? "url(#platGrad)" : custom.color) : "url(#accent)";
  const frameOpacity = custom ? 0.95 : 0.55;
  const hasAch = d.achievement !== "NONE";
  const achColor = hasAch ? d.achColor || "#4ade80" : "#8294a8";
  const progress = Math.max(0, Math.min(1, d.exp / Math.max(1, d.expToNext)));
  const L = 340; // kolom kanan mulai
  const R = 1344;

  // gradasi: scrim atas (agar teks header terbaca) dan fade sampul ke warna kartu
  parts.push(`<rect x="0" y="0" width="${W}" height="150" fill="url(#scrimTop)"/>`);
  parts.push(`<rect x="0" y="${COVER_H - 190}" width="${W}" height="190" fill="url(#fadeBottom)"/>`);
  if (!d.hasCover) {
    // tanpa sampul: pita desain bergaya palet
    parts.push(`<rect x="0" y="0" width="${W}" height="${COVER_H}" fill="url(#noCover)"/>`);
    parts.push(`<path d="M0 ${COVER_H} L${W * 0.62} 0 H${W * 0.8} L${W * 0.18} ${COVER_H}Z" fill="#ffffff" fill-opacity="0.035"/><path d="M${W * 0.5} ${COVER_H} L${W} 40 V${COVER_H}Z" fill="${theme.b}" fill-opacity="0.08"/>`);
    parts.push(`<rect x="0" y="0" width="${W}" height="${COVER_H}" fill="url(#fadeBottom)"/>`);
  }

  // bingkai kartu
  parts.push(`<rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="30" fill="none" stroke="${frame}" stroke-opacity="${frameOpacity}" stroke-width="${custom ? 3 : 1.6}"/>`);
  parts.push(`<rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="24" fill="none" stroke="#ffffff" stroke-opacity="0.05"/>`);

  // header di atas sampul
  parts.push(`<rect x="52" y="44" width="40" height="40" rx="12" fill="#06101c" fill-opacity="0.55" stroke="${theme.a}" stroke-opacity="0.7"/>`);
  parts.push(svgIcon("shield", 60, 52, 24, theme.a, 1.7));
  parts.push(`<text x="106" y="62" font-family="${FONTS.ui}" font-weight="700" font-size="19" fill="#ffffff" letter-spacing="3">SUPANIGA MX</text>`);
  parts.push(`<text x="106" y="82" font-family="${FONTS.code}" font-size="11.5" fill="#dbe7f1" fill-opacity="0.85" letter-spacing="2.5">MEMBER IDENTITY</text>`);
  const titleW = 56 + d.title.length * 12.5;
  parts.push(`<rect x="${R - titleW}" y="48" width="${titleW}" height="38" rx="19" fill="#06101c" fill-opacity="0.55" stroke="#ffffff" stroke-opacity="0.22"/>`);
  parts.push(`<circle cx="${R - titleW + 22}" cy="67" r="4.5" fill="${theme.a}"/>`);
  parts.push(`<text x="${R - titleW + 38}" y="73" font-family="${FONTS.ui}" font-weight="600" font-size="15" fill="#ffffff" letter-spacing="2.5">${esc(d.title)}</text>`);

  // lingkar foto profil
  parts.push(`<circle cx="${AV_CX}" cy="${AV_CY}" r="${AV / 2 + 14}" fill="${theme.base1}"/>`);
  parts.push(`<circle cx="${AV_CX}" cy="${AV_CY}" r="${AV / 2 + 7}" fill="none" stroke="url(#accent)" stroke-width="5"/>`);
  parts.push(`<circle cx="${AV_CX}" cy="${AV_CY}" r="${AV / 2 + 14}" fill="none" stroke="#ffffff" stroke-opacity="0.12"/>`);
  // lencana level di tepi foto
  const bx = AV_CX + 86, by = AV_CY + 86;
  parts.push(`<circle cx="${bx}" cy="${by}" r="35" fill="${theme.base1}"/><circle cx="${bx}" cy="${by}" r="30" fill="url(#accent)"/>`);
  parts.push(`<text x="${bx}" y="${by - 11}" text-anchor="middle" font-family="${FONTS.code}" font-weight="600" font-size="9" fill="#06101c" letter-spacing="1.5">LV</text>`);
  parts.push(`<text x="${bx}" y="${by + 14}" text-anchor="middle" font-family="${FONTS.ui}" font-weight="700" font-size="${String(d.level).length > 2 ? 19 : 24}" fill="#06101c">${d.level}</text>`);

  // identitas
  const nameSize = Math.round(Math.max(34, Math.min(60, (R - L - 40) / (Math.max(d.name.length, 1) * 0.58))));
  parts.push(`<text x="${L}" y="${COVER_H + 52}" font-family="${FONTS.ui}" font-weight="700" font-size="${nameSize}" fill="#ffffff">${esc(d.name)}</text>`);
  const pill = (x, text, color, icon, minW = 0) => {
    const w = Math.max(minW, 46 + text.length * 10.2);
    return { w, svg: `<rect x="${x}" y="${COVER_H + 72}" width="${w}" height="34" rx="17" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-opacity="0.55"/>` +
      svgIcon(icon, x + 11, COVER_H + 79, 20, color, 1.7) +
      `<text x="${x + 38}" y="${COVER_H + 94}" font-family="${FONTS.code}" font-weight="600" font-size="13" fill="#eaf3fa" letter-spacing="1.4">${esc(text)}</text>` };
  };
  let px = L;
  for (const [text, color, icon] of [[d.role, theme.a, "shield"], [d.race, theme.b, "race"], [`${tier.name} TIER`, tier.color, "trophy"], [`ID #${String(d.userID).padStart(4, "0")}`, "#94a3b8", "id"]]) {
    const p = pill(px, text, color, icon);
    parts.push(p.svg);
    px += p.w + 12;
  }
  for (let i = 0; i < tierRank; i++) parts.push(fantasyStar(R - 16 - (tierRank - 1 - i) * 24, COVER_H + 38, 8.5, { tint: tier.color }));

  // progress EXP
  const barX = L, barW = R - L, barY = COVER_H + 142;
  parts.push(svgIcon("bolt", barX, barY - 24, 20, theme.a, 1.8));
  parts.push(`<text x="${barX + 28}" y="${barY - 8}" font-family="${FONTS.code}" font-size="12.5" fill="#a9bccd" letter-spacing="2.4">EXP  LEVEL ${d.level}</text>`);
  parts.push(`<text x="${R}" y="${barY - 8}" text-anchor="end" font-family="${FONTS.code}" font-weight="600" font-size="14" fill="#ffffff">${formatNumber(d.exp)} <tspan fill="#7f93a6">/ ${formatNumber(d.expToNext)}</tspan>  <tspan fill="${theme.a}">${Math.round(progress * 100)}%</tspan></text>`);
  parts.push(`<rect x="${barX}" y="${barY}" width="${barW}" height="16" rx="8" fill="#ffffff" fill-opacity="0.08"/>`);
  if (progress > 0) parts.push(`<rect x="${barX}" y="${barY}" width="${Math.max(16, barW * progress)}" height="16" rx="8" fill="url(#accent)"/>`);
  parts.push(`<rect x="${barX}" y="${barY}" width="${barW}" height="16" rx="8" fill="none" stroke="#ffffff" stroke-opacity="0.1"/>`);

  // kiri bawah foto: nama pengguna ringkas tidak diulang; ruang dipakai untuk 'member since'
  parts.push(`<text x="${AV_CX}" y="${AV_CY + 152}" text-anchor="middle" font-family="${FONTS.code}" font-size="11.5" fill="#8ea3b6" letter-spacing="2.5">${esc(d.since)}</text>`);

  // kartu statistik
  const gap = 14;
  const tiles = [
    { label: "TOTAL CHAT", value: compact(d.totalChat), icon: "chat", color: theme.a },
    { label: "TOTAL COMMAND", value: compact(d.totalCommand), icon: "command", color: theme.b },
    { label: "ACHIEVEMENT", value: formatNumber(d.totalAch), icon: "trophy", color: "#fbbf24" },
    { label: "REINKARNASI", value: formatNumber(d.rein), icon: "cycle", color: "#c084fc" },
    { label: "WARNING", value: `${d.warns}/${WARN_LIMIT}`, icon: "warn", color: d.warns >= WARN_LIMIT ? "#ef4444" : d.warns > 0 ? "#fb923c" : "#34d399", sub: d.warns ? "peringatan aktif" : "tidak ada" },
    { label: "SALDO", value: d.moneyCompact, icon: "coin", color: "#facc15", full: d.money },
  ];
  const tw = (W - 112 - gap * (tiles.length - 1)) / tiles.length;
  const ty = COVER_H + 190;
  const th = 112;
  tiles.forEach((t, i) => {
    const x = 56 + i * (tw + gap);
    parts.push(`<rect x="${x}" y="${ty}" width="${tw}" height="${th}" rx="20" fill="#ffffff" fill-opacity="0.045" stroke="#ffffff" stroke-opacity="0.1"/>`);
    parts.push(`<path d="M${x + 22} ${ty + 1}H${x + tw - 22}" stroke="${t.color}" stroke-width="3" stroke-linecap="round"/>`);
    parts.push(`<rect x="${x + 16}" y="${ty + 20}" width="40" height="40" rx="12" fill="${t.color}" fill-opacity="0.15" stroke="${t.color}" stroke-opacity="0.4"/>`);
    parts.push(svgIcon(t.icon, x + 24, ty + 28, 24, t.color, 1.8));
    parts.push(`<text x="${x + 66}" y="${ty + 44}" font-family="${FONTS.code}" font-size="10.5" fill="#9fb3c5" letter-spacing="1.6">${t.label}</text>`);
    const size = t.value.length > 8 ? 25 : t.value.length > 6 ? 30 : 36;
    parts.push(`<text x="${x + 18}" y="${ty + 96}" font-family="${FONTS.ui}" font-weight="700" font-size="${size}" fill="${t.label === "WARNING" ? t.color : "#ffffff"}">${esc(t.value)}</text>`);
    if (t.sub) parts.push(`<text x="${x + tw - 16}" y="${ty + 96}" text-anchor="end" font-family="${FONTS.body}" font-weight="600" font-size="14" fill="${t.color}" fill-opacity="0.9">${esc(t.sub)}</text>`);
  });

  // achievement terpasang
  const ay = ty + th + 16, ah = 66;
  const stars = Math.min(5, Math.max(0, Number(d.achStars) || 0));
  const platinum = hasAch && stars >= 5;
  if (platinum) parts.push(platinumBack(56, ay, W - 112, ah, 18));
  else if (hasAch && stars >= 1) parts.push(tierBack(56, ay, W - 112, ah, 18, achColor, stars));
  else parts.push(`<rect x="56" y="${ay}" width="${W - 112}" height="${ah}" rx="18" fill="${achColor}" fill-opacity="0.05" stroke="${achColor}" stroke-opacity="0.35"${hasAch ? "" : ' stroke-dasharray="7 6"'}/>`);
  parts.push(`<rect x="72" y="${ay + 11}" width="44" height="44" rx="13" fill="${achColor}" fill-opacity="0.14"/>`);
  parts.push(svgIcon(hasAch ? "trophy" : "medal", 81, ay + 20, 26, platinum ? "#e0f2fe" : achColor, 1.8));
  parts.push(`<text x="134" y="${ay + 27}" font-family="${FONTS.code}" font-size="10.5" fill="${achColor}" letter-spacing="2.2">EQUIPPED ACHIEVEMENT${d.achRarity ? " / " + esc(d.achRarity.toUpperCase()) : ""}</text>`);
  parts.push(`<text x="134" y="${ay + 52}" font-family="${FONTS.ui}" font-weight="600" font-size="${hasAch ? 22 : 18}" fill="${hasAch ? (platinum ? "url(#platGrad)" : achColor) : "#7f93a6"}">${esc(hasAch ? d.achievement : "Belum ada achievement dipasang (.setach)")}</text>`);
  for (let i = 0; i < 5; i++) parts.push(fantasyStar(W - 72 - (4 - i) * 30, ay + 33, 11, { filled: i < stars, tint: achColor }));
  if (platinum) parts.push(platinumFront(56, ay, W - 112, ah, 18, "st"));
  else if (hasAch && stars >= 1) parts.push(tierFront(56, ay, W - 112, ah, 18, achColor, stars, "st"));

  // footer
  parts.push(`<text x="56" y="${H - 34}" font-family="${FONTS.ui}" font-weight="700" font-size="14" fill="#9db2c3" letter-spacing="3">SUPANIGA MX</text>`);
  parts.push(`<text x="${R}" y="${H - 34}" text-anchor="end" font-family="${FONTS.code}" font-size="11" fill="#667f93" letter-spacing="1.5">${esc(d.stamp)}  /  ${esc(d.serial)}</text>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${theme.a}"/><stop offset="1" stop-color="${theme.b}"/></linearGradient>
    <linearGradient id="scrimTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#030812" stop-opacity="0.62"/><stop offset="1" stop-color="#030812" stop-opacity="0"/></linearGradient>
    <linearGradient id="fadeBottom" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${theme.base2}" stop-opacity="0"/><stop offset="0.55" stop-color="${theme.base2}" stop-opacity="0.72"/><stop offset="1" stop-color="${mixHex(theme.base2, theme.base1, COVER_H / H)}" stop-opacity="1"/></linearGradient>
    <linearGradient id="noCover" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${theme.a}" stop-opacity="0.38"/><stop offset="1" stop-color="${theme.b}" stop-opacity="0.3"/></linearGradient>
    ${platinumDefs()}
  </defs>${parts.join("")}</svg>`;
}

/** @returns {Promise<Buffer>} JPEG kartu profil (resolusi 1.5x) */
async function renderProfileCard(data) {
  const numericID = Math.abs(Number(data.userID) || 0);
  const name = fontSafe(data.name, 24, `USER ${data.userID}`);
  const [coverBuf, avatarBuf] = await Promise.all([
    data.coverBuffer ? Promise.resolve(data.coverBuffer) : fetchImage(data.coverUrl),
    fetchImage(data.avatarUrl),
  ]);
  const cover = await coverLayer(coverBuf);
  let theme = defaultTheme(numericID);
  if (cover) {
    try { theme = await paletteFromImage(coverBuf); } catch { /* pakai palet bawaan */ }
  }
  const info = {
    title: fontSafe(data.title || "USER STATUS", 18, "USER STATUS").toUpperCase(),
    stamp: new Date().toISOString().slice(0, 10),
    serial: `ID-${String(data.userID).padStart(4, "0")}`,
    since: data.since ? `MEMBER SEJAK ${String(data.since).slice(0, 10)}` : "ACTIVE MEMBER",
    name,
    userID: data.userID,
    money: formatMoney(data.money),
    moneyCompact: formatMoney(data.money).length > 9 ? `$${compact(data.money)}` : formatMoney(data.money),
    level: Number(data.level) || 1,
    exp: Number(data.exp) || 0,
    expToNext: Math.max(1, Number(data.expToNext) || 100),
    role: fontSafe(data.role || "USER", 18, "USER").toUpperCase(),
    race: fontSafe(data.race || "Human", 16, "Human").toUpperCase(),
    totalChat: data.totalChat ?? 0,
    totalCommand: data.totalCommand ?? 0,
    totalAch: Number(data.totalAch) || 0,
    rein: Number(data.rein) || 0,
    warns: Math.max(0, Math.trunc(Number(data.warns) || 0)),
    achievement: fontSafe(data.achievement || "NONE", 40, "NONE"),
    achColor: data.achColor || null,
    achStars: data.achStars || 0,
    achRarity: fontSafe(data.achRarity || "", 20, ""),
    border: data.border || null,
    hasCover: !!cover,
  };
  const layers = [];
  if (cover) layers.push({ input: cover, left: 0, top: 0 });
  layers.push({ input: svgToPng(overlay(theme, info)), left: 0, top: 0 });
  layers.push({ input: await avatarLayer(avatarBuf, name, theme), left: Math.round(AV_CX - AV / 2), top: Math.round(AV_CY - AV / 2) });
  const flat = await sharp(await background(theme)).composite(layers).png().toBuffer();
  return sharp(flat).resize(Math.round(W * 1.5), Math.round(H * 1.5), { kernel: "lanczos3" }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

module.exports = { renderProfileCard, formatMoney, buildProfileOverlay: overlay, tierOf, paletteFromImage };
