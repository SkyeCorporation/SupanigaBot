/**
 * Kartu intel Cardinal: Group Intelligence (c gi) dan User Intelligence (c ui).
 * Panel kaca bertingkat, ikon SVG, KPI, cincin level, dan data live bila tersedia.
 * Font: Chakra Petch (judul + label) dan IBM Plex Mono (ID + angka), keduanya di assets/fonts.
 * Semua teks dipasang dengan perkiraan lebar glyph supaya tidak ada yang meluber.
 */
const { esc, fontSafe, FONTS, svgToPng } = require("./render");
const { icon } = require("./icons");
const { wrapText } = require("./shellCard");

const W = 1200;
const MX = 84; // tepi kiri konten
const CW = W - MX * 2; // lebar konten (1032)

const C = Object.freeze({
  cyan: "#22d3ee",
  violet: "#a78bfa",
  green: "#34d399",
  amber: "#fbbf24",
  red: "#f87171",
  rose: "#fb7185",
  text: "#f1f5f9",
  soft: "#cbd5e1",
  dim: "#8497b3",
  faint: "#51627d",
  line: "#25354f",
});

// Lebar rata-rata glyph (em), sudah dengan cadangan: Chakra Petch bold campuran 0,50; kapital 0,65.
const EM = { ui: 0.56, uiCaps: 0.68, mono: 0.6 };

const TZ = "Asia/Jayapura";

/* ---------- util ---------- */

/** Parse tanggal dari SQLite (CURRENT_TIMESTAMP = UTC tanpa zona) atau nilai Date/ISO biasa. */
function parseDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") return new Date(value > 1e12 ? value : value * 1000);
  const text = String(value || "").trim();
  if (!text) return null;
  const date = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text) ? new Date(`${text.replace(" ", "T")}Z`) : new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
  const date = parseDate(value);
  if (!date) return "—";
  try {
    return new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function formatStamp(value) {
  const date = parseDate(value) || new Date();
  try {
    const text = new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
    return `${text.replace(/\./g, ":")} WIT`;
  } catch {
    return date.toISOString();
  }
}

/** "214 hari", "7 bln 3 hr", "2 th 1 bln". */
function humanAge(value, now = new Date()) {
  const date = parseDate(value);
  if (!date) return { value: "—", unit: "" };
  const days = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 86400000));
  if (days < 1) return { value: "0", unit: "hari" };
  if (days < 60) return { value: String(days), unit: "hari" };
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  if (years) return { value: `${years} th ${months} bln`, unit: "" };
  return { value: `${months} bln ${days % 30} hr`, unit: "" };
}

const num = (n) => (Number(n) || 0).toLocaleString("id-ID");

/** Pilih ukuran font terbesar yang masih muat; bila terlalu panjang, potong teksnya. */
function fit(text, maxW, max, min, em, ls = 0) {
  let value = String(text ?? "");
  let size = Math.floor((maxW / Math.max(value.length, 1) - ls) / em);
  if (size >= min) return { text: value, size: Math.min(max, size) };
  size = min;
  const chars = Math.max(4, Math.floor(maxW / (min * em + ls)));
  if (value.length > chars) value = `${value.slice(0, chars - 1).trimEnd()}…`;
  return { text: value, size };
}

function T(x, y, text, o = {}) {
  const { size = 16, weight = 500, fill = C.text, font = FONTS.ui, anchor, ls, opacity, extra = "" } = o;
  return `<text x="${x}" y="${y}" font-family="${font}" font-weight="${weight}" font-size="${size}" fill="${fill}"` +
    `${anchor ? ` text-anchor="${anchor}"` : ""}${ls ? ` letter-spacing="${ls}"` : ""}${opacity != null ? ` fill-opacity="${opacity}"` : ""}${extra}>${esc(text)}</text>`;
}

const caps = (x, y, text, o = {}) => T(x, y, String(text).toUpperCase(), { size: 13, weight: 600, fill: C.dim, ls: 2.4, ...o });

/* ---------- komponen ---------- */

function defs(accent) {
  return `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050912"/><stop offset="0.55" stop-color="#0a1223"/><stop offset="1" stop-color="#0b1a30"/></linearGradient>
    <linearGradient id="edge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.cyan}"/><stop offset="0.5" stop-color="${C.violet}"/><stop offset="1" stop-color="${C.green}"/></linearGradient>
    <linearGradient id="panel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16213a"/><stop offset="1" stop-color="#0d1527"/></linearGradient>
    <linearGradient id="hl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.cyan}"/><stop offset="1" stop-color="${C.violet}"/></linearGradient>
    <radialGradient id="g1" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${accent}" stop-opacity="0.22"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${C.violet}" stop-opacity="0.2"/><stop offset="1" stop-color="${C.violet}" stop-opacity="0"/></radialGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="10"/></filter>
    <filter id="glow" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="5"/></filter>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#fff" stroke-opacity="0.035"/></pattern>
  </defs>`;
}

function backdrop(H, accent, watermarkIcon) {
  return (
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>` +
    `<rect width="${W}" height="${H}" fill="url(#grid)"/>` +
    `<circle cx="1040" cy="120" r="320" fill="url(#g1)"/>` +
    `<circle cx="120" cy="${H - 90}" r="340" fill="url(#g2)"/>` +
    icon(watermarkIcon, W - 420, H - 400, 340, accent, { sw: 0.6, opacity: 0.07 }) +
    `<rect x="36" y="36" width="${W - 72}" height="${H - 72}" rx="36" fill="#050912" fill-opacity="0.35" stroke="url(#edge)" stroke-width="2"/>` +
    `<rect x="48" y="48" width="${W - 96}" height="${H - 96}" rx="28" fill="none" stroke="${C.line}" stroke-opacity="0.8"/>`
  );
}

function panel(x, y, w, h, o = {}) {
  const { r = 20, stroke = C.line, fill = "url(#panel)" } = o;
  return (
    `<rect x="${x}" y="${y + 8}" width="${w}" height="${h}" rx="${r}" fill="#000" fill-opacity="0.45" filter="url(#soft)"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.3"/>` +
    `<rect x="${x + 18}" y="${y + 1}" width="${w - 36}" height="1.4" fill="url(#hl)"/>`
  );
}

function iconBox(x, y, size, name, color) {
  return (
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${Math.round(size * 0.3)}" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.45"/>` +
    icon(name, x + size * 0.23, y + size * 0.23, size * 0.54, color, { sw: 1.9 })
  );
}

/** Pil status. Mengembalikan lebar agar bisa disusun berderet. */
function pill(x, y, text, color, iconName) {
  const label = String(text).toUpperCase();
  const w = Math.round(18 + (iconName ? 28 : 12) + label.length * (14 * EM.uiCaps + 1) + 8);
  let s = `<rect x="${x}" y="${y}" width="${w}" height="34" rx="17" fill="${color}" fill-opacity="0.13" stroke="${color}" stroke-opacity="0.55"/>`;
  if (iconName) s += icon(iconName, x + 12, y + 8, 18, color, { sw: 2.2 });
  else s += `<circle cx="${x + 18}" cy="${y + 17}" r="4.5" fill="${color}"/>`;
  s += T(x + (iconName ? 38 : 30), y + 22.5, label, { size: 14, weight: 700, fill: color, ls: 1 });
  return { svg: s, w };
}

function pillRow(x, y, items) {
  let cx = x;
  let svg = "";
  for (const [text, color, name] of items) {
    const p = pill(cx, y, text, color, name);
    svg += p.svg;
    cx += p.w + 12;
  }
  return svg;
}

function kpiTile(x, y, w, h, { iconName, label, value, sub, color }) {
  const v = fit(String(value), w - 48, 46, 24, 0.6);
  const s = sub ? fit(sub, w - 48, 14, 11, EM.ui) : null;
  return (
    panel(x, y, w, h) +
    iconBox(x + 22, y + 22, 44, iconName, color) +
    caps(x + 80, y + 50, label) +
    T(x + 24, y + h - 44, v.text, { size: v.size, weight: 700, fill: C.text }) +
    (s ? T(x + 24, y + h - 18, s.text, { size: s.size, weight: 500, fill: C.dim }) : "") +
    `<rect x="${x + 22}" y="${y + h - 5}" width="${w - 44}" height="3" rx="1.5" fill="${color}" fill-opacity="0.55"/>`
  );
}

function header({ caption, captionIcon, title, accent, x = MX, maxW = CW, pills }) {
  const t = fit(title, maxW, 52, 28, EM.ui);
  return (
    icon(captionIcon, x, 78, 28, accent, { sw: 2 }) +
    caps(x + 40, 99, caption, { size: 15, fill: accent, ls: 4 }) +
    T(x, 158, t.text, { size: t.size, weight: 700, fill: C.text }) +
    `<rect x="${x}" y="176" width="260" height="4" rx="2" fill="url(#edge)" filter="url(#glow)"/>` +
    pillRow(x, 202, pills)
  );
}

function footer(y, left, stamp) {
  return (
    `<rect x="${MX}" y="${y}" width="${CW}" height="1" fill="${C.line}"/>` +
    icon("sparkle", MX, y + 18, 18, C.faint, { sw: 2 }) +
    caps(MX + 28, y + 32, left, { size: 12, fill: C.faint, ls: 3 }) +
    icon("clock", W - MX - 214, y + 18, 18, C.faint, { sw: 2 }) +
    T(W - MX, y + 32, stamp, { size: 14, weight: 500, fill: C.dim, anchor: "end", font: FONTS.code })
  );
}

function wrap(svgBody, H, accent, watermarkIcon) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs(accent)}${backdrop(H, accent, watermarkIcon)}${svgBody}</svg>`;
}

/* ---------- Group Intelligence ---------- */

/** Ambil data live grup dari metadata Baileys ke bentuk sederhana. Kembalikan null bila kosong. */
function normalizeLive(meta) {
  if (!meta || typeof meta !== "object") return null;
  const participants = Array.isArray(meta.participants) ? meta.participants : [];
  const members = Number(meta.size) || participants.length || 0;
  if (!members && !meta.subject) return null;
  return {
    members,
    admins: participants.filter((p) => p?.admin).length,
    createdAt: meta.creation ? parseDate(Number(meta.creation)) : null,
    announce: !!meta.announce,
    restrict: !!meta.restrict,
    memberAddMode: meta.memberAddMode || null,
    description: String(meta.desc || "").replace(/\s+/g, " ").trim(),
  };
}

function platformOf(groupID) {
  const id = String(groupID || "");
  if (id.endsWith("@g.us")) return { name: "WhatsApp", icon: "chat" };
  if (/^\d+$/.test(id)) return { name: "Messenger", icon: "chat" };
  return { name: "Unknown", icon: "globe" };
}

function settingRow(x, y, w, { iconName, label, value, color }, last = false) {
  const label2 = String(value).toUpperCase();
  const bw = Math.round(label2.length * (13 * EM.uiCaps + 1) + 30);
  return (
    (last ? "" : `<rect x="${x + 16}" y="${y + 52}" width="${w - 32}" height="1" fill="${C.line}" fill-opacity="0.7"/>`) +
    icon(iconName, x + 30, y + 14, 24, color, { sw: 1.9 }) +
    T(x + 68, y + 32, label, { size: 17, weight: 500, fill: C.soft }) +
    `<rect x="${x + w - 30 - bw}" y="${y + 10}" width="${bw}" height="30" rx="15" fill="${color}" fill-opacity="0.13" stroke="${color}" stroke-opacity="0.5"/>` +
    T(x + w - 30 - bw / 2, y + 30, label2, { size: 13, weight: 700, fill: color, anchor: "middle", ls: 1 })
  );
}

/**
 * @param {{ group: object, live?: object|null, stats?: { total: number, registered: number }, now?: Date }} data
 */
function buildGroupIntelSvg({ group, live = null, stats = null, now = new Date() }) {
  const registered = !!group.status?.regist;
  const banned = !!group.status?.banned;
  const reason = group.status?.bannedReason ? fontSafe(String(group.status.bannedReason), 120, "") : "";
  const accent = banned ? C.red : registered ? C.cyan : C.amber;
  const name = fontSafe(group.groupName || "Unknown Group", 60, "Group");
  const platform = platformOf(group.groupID);
  const created = live?.createdAt || parseDate(group.createdAt);
  const age = humanAge(created, now);

  let body = header({
    caption: "CARDINAL // GROUP INTELLIGENCE",
    captionIcon: "shield",
    title: name,
    accent,
    pills: [
      [platform.name, C.violet, platform.icon],
      [registered ? "Verified" : "Pending", registered ? C.green : C.amber, registered ? "check" : "clock"],
      [banned ? "Locked" : "Active", banned ? C.red : C.cyan, banned ? "lock" : "bolt"],
    ],
  });

  // KPI
  const tw = (CW - 3 * 20) / 4;
  const ky = 268;
  const tiles = [
    { iconName: "hash", label: "Bot GID", value: `#${group.gid ?? "—"}`, sub: stats ? `dari ${num(stats.total)} grup di database` : "ID grup di database bot", color: C.cyan },
    { iconName: "users", label: "Anggota", value: live ? num(live.members) : "—", sub: live ? "anggota saat ini" : "metadata live tidak tersedia", color: C.violet },
    { iconName: "crown", label: "Admin grup", value: live ? num(live.admins) : "—", sub: live ? `${live.members ? Math.round((live.admins / live.members) * 100) : 0}% dari anggota` : "metadata live tidak tersedia", color: C.amber },
    { iconName: "calendar", label: "Usia grup", value: age.unit ? `${age.value} ${age.unit}` : age.value, sub: `${live?.createdAt ? "dibuat" : "tercatat di bot"} ${formatDate(created)}`, color: C.green },
  ];
  tiles.forEach((tile, i) => { body += kpiTile(MX + i * (tw + 20), ky, tw, 150, tile); });

  // Akses & pengaturan (kiri) + keamanan (kanan)
  const py = ky + 150 + 28;
  const lw = 650;
  const rw = CW - lw - 20;
  const rows = [
    { iconName: "check", label: "Registrasi bot", value: registered ? "Verified" : "Pending", color: registered ? C.green : C.amber },
    { iconName: banned ? "lock" : "bolt", label: "Akses bot", value: banned ? "Locked" : "Active", color: banned ? C.red : C.cyan },
  ];
  if (live) {
    rows.push(
      { iconName: "megaphone", label: "Kirim pesan", value: live.announce ? "Hanya admin" : "Semua anggota", color: live.announce ? C.amber : C.green },
      { iconName: "edit", label: "Edit info grup", value: live.restrict ? "Hanya admin" : "Semua anggota", color: live.restrict ? C.amber : C.green },
    );
    if (live.memberAddMode) rows.push({ iconName: "userplus", label: "Tambah anggota", value: live.memberAddMode === "admin_add" ? "Hanya admin" : "Semua anggota", color: live.memberAddMode === "admin_add" ? C.amber : C.green });
  }
  const ph = Math.max(300, 66 + rows.length * 53 + 4);
  body += panel(MX, py, lw, ph);
  body += icon("grid", MX + 28, py + 24, 22, accent, { sw: 2 });
  body += caps(MX + 62, py + 41, "Akses dan pengaturan", { size: 14, fill: C.soft });
  rows.forEach((row, i) => { body += settingRow(MX, py + 62 + i * 53, lw, row, i === rows.length - 1); });

  // keamanan
  const rx = MX + lw + 20;
  const secColor = banned ? C.red : C.green;
  body += panel(rx, py, rw, ph, { stroke: banned ? "#7f1d1d" : C.line, fill: banned ? "#2a1218" : "url(#panel)" });
  body += icon("shield", rx + 28, py + 24, 22, secColor, { sw: 2 });
  body += caps(rx + 62, py + 41, "Keamanan", { size: 14, fill: C.soft });
  body += `<circle cx="${rx + rw / 2}" cy="${py + 108}" r="38" fill="${secColor}" fill-opacity="0.1" stroke="${secColor}" stroke-opacity="0.5" stroke-dasharray="3 6"/>`;
  body += icon(banned ? "lock" : "shield", rx + rw / 2 - 22, py + 86, 44, secColor, { sw: 1.7 });
  body += T(rx + rw / 2, py + 180, banned ? "RESTRICTED" : "CLEAR", { size: 26, weight: 700, fill: secColor, anchor: "middle", ls: 2 });
  const noteMax = Math.floor((rw - 56) / (15 * EM.ui));
  const note = banned ? wrapText(reason ? `Alasan: ${reason}` : "Grup dibatasi oleh admin bot.", noteMax, 3) : ["Tidak ada pembatasan aktif"];
  note.forEach((line, i) => { body += T(rx + rw / 2, py + 208 + i * 21, line, { size: 15, weight: 500, fill: banned ? "#fca5a5" : C.dim, anchor: "middle" }); });
  if (stats && stats.total) {
    const pct = Math.round((stats.registered / stats.total) * 100);
    const by = py + ph - 52;
    body += caps(rx + 28, by, "Grup teregistrasi", { size: 11 });
    body += T(rx + rw - 28, by, `${num(stats.registered)} / ${num(stats.total)}  ·  ${pct}%`, { size: 13, weight: 500, fill: C.soft, anchor: "end", font: FONTS.code });
    body += `<rect x="${rx + 28}" y="${by + 12}" width="${rw - 56}" height="8" rx="4" fill="#1b2a45"/><rect x="${rx + 28}" y="${by + 12}" width="${Math.max(8, ((rw - 56) * pct) / 100)}" height="8" rx="4" fill="url(#bar)"/>`;
  }

  // identifier + deskripsi
  let y = py + ph + 28;
  const descLines = live?.description ? wrapText(fontSafe(live.description, 240, ""), Math.floor((CW - 80) / (16 * EM.ui)), 2) : [];
  const idText = fontSafe(String(group.groupID || "—"), 80, "—");
  const idH = 96 + (descLines.length ? 28 + descLines.length * 24 : 0);
  body += panel(MX, y, CW, idH);
  body += iconBox(MX + 24, y + 24, 44, "id", C.violet);
  body += caps(MX + 84, y + 44, "Group identifier");
  const idFit = fit(idText, CW - 118, 24, 14, EM.mono);
  body += T(MX + 84, y + 78, idFit.text, { size: idFit.size, weight: 500, fill: C.text, font: FONTS.code });
  if (descLines.length) {
    body += `<rect x="${MX + 24}" y="${y + 98}" width="${CW - 48}" height="1" fill="${C.line}"/>`;
    descLines.forEach((line, i) => { body += T(MX + 28, y + 128 + i * 24, line, { size: 16, weight: 500, fill: C.soft }); });
  }
  y += idH + 26;

  body += footer(y, "SupanigaMX  ·  Cardinal  ·  Live group snapshot", formatStamp(now));
  return wrap(body, y + 112, accent, "shield");
}

/* ---------- User Intelligence ---------- */

function ring(cx, cy, r, pct, color) {
  const c = 2 * Math.PI * r;
  const dash = Math.max(0.01, (c * Math.min(100, Math.max(0, pct))) / 100);
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1b2a45" stroke-width="14"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="url(#bar)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${dash.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r - 22}" fill="${color}" fill-opacity="0.06"/>`
  );
}

/**
 * @param {{ user: object, roleLabel?: string, extra?: { raceName?: string, rankLevel?: number, rankMoney?: number, totalUsers?: number, achievementTitle?: string }, now?: Date }} data
 */
function buildUserIntelSvg({ user, roleLabel = "User", extra = {}, now = new Date() }) {
  const banned = !!user.status?.banned;
  const accent = banned ? C.red : C.cyan;
  const name = fontSafe(user.nama || "Unknown", 40, "User");
  const level = Number(user.level) || 1;
  const exp = Number(user.exp) || 0;
  const need = Number(user.expToNext) || 0;
  const pct = need > 0 ? Math.min(100, Math.round((exp / need) * 100)) : 0;
  const money = (Math.round((Number(user.money) || 0) * 100) / 100).toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const reason = user.status?.bannedReason ? fontSafe(String(user.status.bannedReason), 120, "") : "";
  const age = humanAge(user.createdAt, now);
  const roleIcon = /admin/i.test(roleLabel) ? "crown" : /mod/i.test(roleLabel) ? "shield" : "user";
  const roleColor = /admin/i.test(roleLabel) ? C.amber : /mod/i.test(roleLabel) ? C.violet : C.soft;

  const pills = [
    [`UID ${user.userID ?? "—"}`, C.cyan, "id"],
    [roleLabel, roleColor, roleIcon],
    [banned ? "Banned" : "Active", banned ? C.red : C.green, banned ? "lock" : "check"],
  ];
  if (extra.raceName) pills.push([fontSafe(extra.raceName, 18, "Human"), C.violet, "race"]);

  // header dengan avatar inisial
  const ax = MX + 52, ay = 128;
  const initial = (String(name).match(/[\p{L}\p{N}]/u) || ["?"])[0].toUpperCase();
  let body =
    `<circle cx="${ax}" cy="${ay}" r="62" fill="none" stroke="url(#edge)" stroke-width="3" stroke-dasharray="2 7" opacity="0.7"/>` +
    `<circle cx="${ax}" cy="${ay}" r="50" fill="#0d1527" stroke="url(#edge)" stroke-width="4"/>` +
    `<circle cx="${ax}" cy="${ay}" r="42" fill="${accent}" fill-opacity="0.1"/>` +
    T(ax, ay + 16, initial, { size: 46, weight: 700, fill: C.text, anchor: "middle" });
  body += header({ caption: "CARDINAL // USER INTELLIGENCE", captionIcon: "user", title: name, accent, x: MX + 140, maxW: CW - 140, pills });

  // hero: cincin level + KPI
  const hy = 268;
  const hh = 300;
  const rw = 340;
  body += panel(MX, hy, rw, hh);
  body += caps(MX + 28, hy + 42, "Level progress", { size: 13, fill: C.soft });
  body += icon("level", MX + rw - 56, hy + 22, 26, C.violet, { sw: 2 });
  const cx = MX + rw / 2, cy = hy + 150;
  body += ring(cx, cy, 82, pct, accent);
  body += caps(cx, cy - 22, "Level", { size: 12, anchor: "middle" });
  body += T(cx, cy + 34, String(level), { size: level >= 100 ? 54 : 64, weight: 700, fill: C.text, anchor: "middle" });
  body += T(cx, hy + hh - 24, need ? `${num(exp)} / ${num(need)} EXP` : `${num(exp)} EXP`, { size: 17, weight: 500, fill: C.soft, anchor: "middle", font: FONTS.code });

  const kx = MX + rw + 20;
  const kw = CW - rw - 20;
  const tw = (kw - 2 * 20) / 3;
  const total = Number(extra.totalUsers) || 0;
  body += kpiTile(kx, hy, tw, 150, { iconName: "coin", label: "Saldo", value: money, sub: "total uang bot", color: C.green });
  body += kpiTile(kx + tw + 20, hy, tw, 150, { iconName: "trophy", label: "Rank level", value: extra.rankLevel ? `#${num(extra.rankLevel)}` : "—", sub: total ? `dari ${num(total)} user` : "belum ada data", color: C.amber });
  body += kpiTile(kx + 2 * (tw + 20), hy, tw, 150, { iconName: "medal", label: "Rank saldo", value: extra.rankMoney ? `#${num(extra.rankMoney)}` : "—", sub: total ? `dari ${num(total)} user` : "belum ada data", color: C.violet });

  // bar EXP ke level berikutnya
  const by = hy + 170;
  body += panel(kx, by, kw, 130);
  body += iconBox(kx + 22, by + 22, 44, "bolt", accent);
  body += caps(kx + 80, by + 50, "Menuju level berikutnya");
  body += T(kx + kw - 28, by + 50, `LV ${level}  →  LV ${level + 1}`, { size: 17, weight: 700, fill: C.text, anchor: "end" });
  const barW = kw - 56;
  body += `<rect x="${kx + 28}" y="${by + 76}" width="${barW}" height="16" rx="8" fill="#1b2a45"/>`;
  body += `<rect x="${kx + 28}" y="${by + 76}" width="${Math.max(16, (barW * pct) / 100)}" height="16" rx="8" fill="url(#bar)"/>`;
  body += T(kx + 28, by + 116, need ? `${num(Math.max(0, need - exp))} EXP lagi` : "Level maksimum", { size: 15, weight: 500, fill: C.dim });
  body += T(kx + kw - 28, by + 116, `${pct}%`, { size: 18, weight: 700, fill: accent, anchor: "end", font: FONTS.code });

  // statistik
  const sy = hy + hh + 28;
  const sw = (CW - 3 * 20) / 4;
  const achCount = Array.isArray(user.achievements) ? user.achievements.length : 0;
  const stat = [
    { iconName: "chat", label: "Total chat", value: num(user.totalChat), sub: "pesan tercatat", color: C.cyan },
    { iconName: "command", label: "Total command", value: num(user.totalCommand), sub: "command dijalankan", color: C.violet },
    { iconName: "trophy", label: "Achievement", value: num(achCount), sub: extra.achievementTitle ? `aktif: ${fontSafe(extra.achievementTitle, 28, "")}` : "belum ada yang dipasang", color: C.amber },
    { iconName: "calendar", label: "Member sejak", value: age.unit ? `${age.value} ${age.unit}` : age.value, sub: formatDate(user.createdAt), color: C.green },
  ];
  stat.forEach((tile, i) => { body += kpiTile(MX + i * (sw + 20), sy, sw, 150, tile); });

  // identitas, tugas, status akun
  const iy = sy + 150 + 28;
  const iw = (CW - 2 * 20) / 3;
  const ih = 138;
  const nomor = fontSafe(String(user.nomor || "—"), 36, "—");
  const nFit = fit(nomor, iw - 56, 24, 14, EM.mono);
  body += panel(MX, iy, iw, ih);
  body += iconBox(MX + 22, iy + 22, 44, "id", C.cyan) + caps(MX + 80, iy + 50, "Identitas");
  body += T(MX + 28, iy + 108, nFit.text, { size: nFit.size, weight: 500, fill: C.text, font: FONTS.code });

  const task = user.task ? fontSafe(String(user.task), 60, "—") : "";
  const tFit = fit(task || "Tidak ada", iw - 56, 24, 14, EM.ui);
  body += panel(MX + iw + 20, iy, iw, ih);
  body += iconBox(MX + iw + 42, iy + 22, 44, "activity", C.amber) + caps(MX + iw + 100, iy + 50, "Task aktif");
  body += T(MX + iw + 48, iy + 108, tFit.text, { size: tFit.size, weight: 600, fill: task ? C.amber : C.faint });

  const sx = MX + 2 * (iw + 20);
  const sc = banned ? C.red : C.green;
  body += panel(sx, iy, iw, ih, { stroke: banned ? "#7f1d1d" : C.line, fill: banned ? "#2a1218" : "url(#panel)" });
  body += iconBox(sx + 22, iy + 22, 44, banned ? "lock" : "shield", sc) + caps(sx + 80, iy + 50, "Status akun");
  body += T(sx + 28, iy + 98, banned ? "BANNED" : "ACTIVE", { size: 28, weight: 700, fill: sc, ls: 1 });
  const rLines = banned ? wrapText(reason ? `Alasan: ${reason}` : "Dibatasi oleh admin bot.", Math.floor((iw - 56) / (14 * EM.ui)), 1) : ["Tidak ada pembatasan"];
  body += T(sx + 28, iy + 124, rLines[0] || "", { size: 14, weight: 500, fill: banned ? "#fca5a5" : C.dim });

  const fy = iy + ih + 26;
  body += footer(fy, "SupanigaMX  ·  Cardinal  ·  Live user snapshot", formatStamp(now));
  return wrap(body, fy + 112, accent, "user");
}

async function renderGroupIntelImage(data) {
  return svgToPng(buildGroupIntelSvg(data));
}

async function renderUserIntelImage(data) {
  return svgToPng(buildUserIntelSvg(data));
}

module.exports = {
  buildGroupIntelSvg,
  buildUserIntelSvg,
  renderGroupIntelImage,
  renderUserIntelImage,
  normalizeLive,
  humanAge,
  parseDate,
  platformOf,
};
