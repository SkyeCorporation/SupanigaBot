/**
 * Kartu gambar laporan error Michelle (dikirim ke chat pribadi Luxion + admin).
 * Satu kartu per error (kode, waktu, script, pesan) dan kartu ringkasan/saran dari AI.
 * Teks di-wrap per kata sehingga tidak ada yang meluber keluar gambar. Data sensitif
 * seperti API key di pesan error disamarkan sebelum digambar.
 */
const { esc, fontSafe, FONTS } = require("./render");
const { icon } = require("./icons");
const { wrapText } = require("./shellCard");

const W = 1100;
const MARGIN = 40;
const CARD_W = W - MARGIN * 2;
const MAX_ERRORS = 4;

const COLOR = Object.freeze({
  fail: "#ff6b7a",
  warn: "#ffb86b",
  ice: "#4da3ff",
  cyan: "#7fdcff",
  text: "#eaf3ff",
  dim: "#7a93b0",
  soft: "#9eb6d4",
});

const BODY_EM = 0.46; // Rajdhani, sudah dengan cadangan
const MONO_EM = 0.54;

/** Samarkan token/API key agar tidak ikut tergambar. */
function redact(text) {
  return String(text ?? "")
    .replace(/([?&](?:key|token|apikey|api_key|access_token)=)[^&\s"']+/gi, "$1***")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 ***")
    .replace(/\b(?:ghp|gho|ghs|github_pat|sk|AIza)[A-Za-z0-9_-]{16,}/g, (m) => `${m.slice(0, 4)}***`)
    .replace(/[A-Za-z0-9_-]{40,}/g, (m) => `${m.slice(0, 4)}***`);
}

/** Ringkas path stack ke bentuk "cmds/ai.js:123". */
function shortScript(raw) {
  let s = String(raw || "").replace(/file:\/\//g, "").replace(/^\s*at\s+/, "");
  const m = s.match(/((?:cmds|core|database|expressionAI|assets)\/[^\s)]+|index\.js[^\s)]*)/);
  if (m) s = m[1];
  else if (/\(([^()]+)\)\s*$/.test(s)) s = s.match(/\(([^()]+)\)\s*$/)[1];
  else {
    const p = s.match(/([^/\\\s()]+\.(?:c?js|mjs|ts)(?::\d+){0,2})/);
    if (p) s = p[1];
  }
  return s.replace(/^\(+|\)+$/g, "").trim() || "-";
}

function formatTime(iso, timeMs) {
  const d = new Date(iso || timeMs || Date.now());
  if (Number.isNaN(d.getTime())) return "-";
  try {
    const parts = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jayapura",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
    return `${parts.replace(/\./g, ":")} WIT`;
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

function pill(x, y, label, color) {
  const w = Math.round(label.length * 15 * 0.5 + 34);
  return {
    w,
    svg:
      `<rect x="${x}" y="${y}" width="${w}" height="30" rx="15" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-opacity="0.55"/>` +
      `<circle cx="${x + 16}" cy="${y + 15}" r="4" fill="${color}"/>` +
      `<text x="${x + 28}" y="${y + 20.5}" font-family="${FONTS.body}" font-weight="700" font-size="15" fill="${color}">${esc(label)}</text>`,
  };
}

function errorCard(entry, index, y) {
  const color = index === 0 ? COLOR.fail : COLOR.warn;
  const textX = 134;
  const rightX = MARGIN + CARD_W - 22;
  const code = fontSafe(String(entry.code || "ERROR").toUpperCase(), 24, "ERROR");
  const codeW = Math.round(code.length * 13 * MONO_EM + 30);
  const script = fontSafe(shortScript(entry.script), 78, "-");
  const msgMax = Math.floor((rightX - textX) / (19 * BODY_EM));
  const msgLines = wrapText(fontSafe(redact(entry.message), msgMax * 3, "(tanpa pesan)"), msgMax, 3);
  const cardH = 20 + 34 + 12 + 24 + 10 + msgLines.length * 27 + 20;

  let s = "";
  s += `<rect x="${MARGIN}" y="${y}" width="${CARD_W}" height="${cardH}" rx="16" fill="url(#card)" stroke="${color}" stroke-opacity="0.38" stroke-width="1.5"/>`;
  s += `<rect x="${MARGIN + 10}" y="${y + 16}" width="5" height="${cardH - 32}" rx="2.5" fill="${color}"/>`;
  // lencana ikon + nomor
  s += `<circle cx="${MARGIN + 58}" cy="${y + 37}" r="22" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.7"/>`;
  s += icon(index === 0 ? "alert" : "bug", MARGIN + 46, y + 25, 24, color, { sw: 2 });
  // baris 1: kode + waktu
  const rowY = y + 20;
  s += `<rect x="${textX}" y="${rowY}" width="${codeW}" height="30" rx="8" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.6"/>`;
  s += `<text x="${textX + codeW / 2}" y="${rowY + 20}" text-anchor="middle" font-family="${FONTS.mono}" font-size="15" fill="${color}" letter-spacing="1">${esc(code)}</text>`;
  s += icon("clock", rightX - 150, rowY + 4, 22, COLOR.dim, { sw: 2 });
  s += `<text x="${rightX}" y="${rowY + 21}" text-anchor="end" font-family="${FONTS.body}" font-weight="500" font-size="17" fill="${COLOR.soft}">${esc(formatTime(entry.time, entry.timeMs))}</text>`;
  // baris 2: script
  const scriptY = rowY + 34 + 12 + 14;
  s += icon("file", textX - 2, scriptY - 17, 20, COLOR.cyan, { sw: 2 });
  s += `<text x="${textX + 28}" y="${scriptY}" xml:space="preserve" font-family="${FONTS.mono}" font-size="16" fill="${COLOR.cyan}">${esc(script)}</text>`;
  // pesan
  const msgTop = scriptY + 10;
  s += `<rect x="${textX - 12}" y="${msgTop}" width="${rightX - textX + 12}" height="${msgLines.length * 27 + 16}" rx="10" fill="#050c18" stroke="#16294a"/>`;
  msgLines.forEach((line, i) => {
    s += `<text x="${textX}" y="${msgTop + 27 + i * 27 - 4}" font-family="${FONTS.body}" font-weight="500" font-size="19" fill="#ffc9cf">${esc(line)}</text>`;
  });
  return { svg: s, height: cardH };
}

/** Hapus penanda markdown tanpa merusak nama teknis seperti AI_HTTP_429 atau GEMINI_API_KEY_2. */
function stripMarkdown(text) {
  return String(text || "")
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,;:!?])/g, "$1$2")
    .replace(/[*`#>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Pisahkan aksi roleplay *...* di awal ringkasan AI dari isi utamanya. */
function splitSummary(summary) {
  let text = redact(String(summary || "")).replace(/\r/g, "").trim();
  let action = "";
  const m = text.match(/^\*([^*\n]{1,140})\*\s*/);
  if (m) {
    action = m[1].trim();
    text = text.slice(m[0].length);
  }
  text = stripMarkdown(text);
  return { action, text };
}

/**
 * Bangun SVG kartu laporan error.
 * @param {{ entries: object[], summary?: string, total?: number, aiFailed?: boolean }} data
 */
function buildErrorReportSvg({ entries, summary, total, aiFailed } = {}) {
  const all = Array.isArray(entries) ? entries : [];
  const count = Number.isFinite(total) ? total : all.length;
  const shown = all.slice(-MAX_ERRORS).reverse(); // terbaru di atas
  const hidden = Math.max(0, count - shown.length);
  const newest = all[all.length - 1];

  let body = "";
  body += `<text x="${MARGIN}" y="58" font-family="${FONTS.display}" font-weight="700" font-size="30" fill="url(#title)">MICHELLE AGENT</text>`;
  body += `<text x="${MARGIN}" y="88" font-family="${FONTS.body}" font-weight="700" font-size="17" letter-spacing="3" fill="${COLOR.dim}">LAPORAN ERROR  ·  KHUSUS LUXION</text>`;
  const labels = [{ text: `${count} ERROR`, color: COLOR.fail }];
  if (newest) labels.push({ text: formatTime(newest.time, newest.timeMs), color: COLOR.ice });
  const widths = labels.map((l) => pill(0, 0, l.text, l.color).w);
  let px = W - MARGIN - (widths.reduce((a, b) => a + b, 0) + (labels.length - 1) * 10);
  labels.forEach((l, i) => {
    body += pill(px, 40, l.text, l.color).svg;
    px += widths[i] + 10;
  });
  body += `<rect x="${MARGIN}" y="108" width="${CARD_W}" height="1.5" fill="url(#rule)"/>`;

  let y = 132;
  shown.forEach((entry, i) => {
    const card = errorCard(entry, i, y);
    body += card.svg;
    y += card.height + 14;
  });
  if (hidden) {
    body += `<text x="${MARGIN + 4}" y="${y + 14}" font-family="${FONTS.body}" font-weight="500" font-size="15" fill="${COLOR.dim}">+${hidden} error lain tidak ditampilkan</text>`;
    y += 34;
  }

  // ringkasan & saran AI
  const { action, text } = splitSummary(summary);
  const sumMax = Math.floor((CARD_W - 68) / (20 * BODY_EM));
  const sumLines = wrapText(fontSafe(text, sumMax * 7, "Tidak ada ringkasan."), sumMax, 7);
  const actionLine = action ? wrapText(fontSafe(action, sumMax, ""), sumMax, 1)[0] : "";
  const sumH = 70 + (actionLine ? 30 : 0) + sumLines.length * 29;
  body += `<rect x="${MARGIN}" y="${y}" width="${CARD_W}" height="${sumH}" rx="16" fill="url(#concl)" stroke="${COLOR.ice}" stroke-opacity="0.6" stroke-width="1.5"/>`;
  body += `<rect x="${MARGIN + 10}" y="${y + 16}" width="5" height="${sumH - 32}" rx="2.5" fill="${COLOR.ice}"/>`;
  body += icon("wrench", MARGIN + 30, y + 20, 24, COLOR.cyan, { sw: 2 });
  body += `<text x="${MARGIN + 64}" y="${y + 39}" font-family="${FONTS.display}" font-weight="700" font-size="15" letter-spacing="2" fill="${COLOR.cyan}">RINGKASAN DAN SARAN</text>`;
  if (aiFailed) {
    body += `<text x="${MARGIN + CARD_W - 24}" y="${y + 39}" text-anchor="end" font-family="${FONTS.body}" font-weight="500" font-size="15" fill="${COLOR.warn}">ringkasan AI tidak tersedia</text>`;
  }
  let ty = y + 76;
  if (actionLine) {
    body += `<text x="${MARGIN + 34}" y="${ty}" font-family="${FONTS.body}" font-weight="500" font-size="20" fill="${COLOR.cyan}">${esc(actionLine)}</text>`;
    ty += 30;
  }
  sumLines.forEach((line, i) => {
    body += `<text x="${MARGIN + 34}" y="${ty + i * 29}" font-family="${FONTS.body}" font-weight="500" font-size="20" fill="${COLOR.text}">${esc(line)}</text>`;
  });
  y += sumH + 18;

  body += icon("shield", MARGIN, y, 18, "#3d536f", { sw: 2 });
  body += `<text x="${MARGIN + 26}" y="${y + 14}" font-family="${FONTS.body}" font-weight="700" font-size="13" letter-spacing="2" fill="#3d536f">MOHON DIPERBAIKI, LUXION DAN ADMIN</text>`;
  body += `<text x="${W - MARGIN}" y="${y + 14}" text-anchor="end" font-family="${FONTS.body}" font-weight="700" font-size="13" letter-spacing="2" fill="#3d536f">SUPANIGABOT  ·  MICHELLE AGENT</text>`;
  const H = y + 40;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#050b16"/><stop offset="1" stop-color="#0b1830"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.92" cy="0" r="0.6">
      <stop offset="0" stop-color="${COLOR.fail}" stop-opacity="0.22"/><stop offset="1" stop-color="${COLOR.fail}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="title" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${COLOR.cyan}"/><stop offset="1" stop-color="${COLOR.ice}"/>
    </linearGradient>
    <linearGradient id="rule" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${COLOR.fail}" stop-opacity="0.85"/><stop offset="1" stop-color="${COLOR.fail}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0f2040"/><stop offset="1" stop-color="#0a1830"/>
    </linearGradient>
    <linearGradient id="concl" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#16315a"/><stop offset="1" stop-color="#0f2342"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${body}
</svg>`;
}

module.exports = { buildErrorReportSvg, redact, shortScript, splitSummary, stripMarkdown, MAX_ERRORS };
