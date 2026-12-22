/**
 * Kartu gambar "shell loop" Michelle Agent (khusus Luxion).
 * Membangun SVG bergaya terminal: header ringkasan, kartu per command
 * (command, status, exit code, durasi, cuplikan output) dan kartu kesimpulan.
 * Teks di-wrap per kata sehingga tidak ada yang meluber keluar gambar.
 */
const { esc, fontSafe, FONTS } = require("./render");

const W = 1100;
const MARGIN = 40;
const CARD_W = W - MARGIN * 2;
const MAX_SHELLS = 8;

const COLOR = Object.freeze({
  ok: "#3dff9a",
  fail: "#ff6b7a",
  ice: "#4da3ff",
  cyan: "#7fdcff",
  text: "#eaf3ff",
  dim: "#7a93b0",
  soft: "#9eb6d4",
});

// Lebar rata-rata glyph (dalam em) hasil pengukuran font bawaan di assets/fonts.
const MONO_EM = 0.54;
const BODY_EM = 0.46; // Rajdhani rata-rata 0.42, diberi cadangan agar aman

/** Bungkus teks per kata; kata yang lebih panjang dari baris dipotong paksa. */
function wrapText(text, maxChars, maxLines) {
  const words = String(text || "").split(" ").filter(Boolean);
  const lines = [];
  let line = "";
  let truncated = false;
  for (let word of words) {
    while (word.length > maxChars) {
      if (line) { lines.push(line); line = ""; }
      lines.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= maxChars) line += ` ${word}`;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    truncated = true;
  }
  if (truncated) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = `${last.length >= maxChars ? last.slice(0, maxChars - 1) : last}…`;
  }
  return lines;
}

/** Ambil sampai `maxLines` baris output (newline dipertahankan seperti terminal). */
function outputLines(raw, maxChars, maxLines) {
  const all = String(raw || "")
    .split(/\r?\n/)
    .map((l) => fontSafe(l, maxChars, ""))
    .filter(Boolean);
  if (!all.length) return [];
  const shown = all.slice(0, maxLines);
  if (all.length > maxLines) {
    const last = shown[maxLines - 1];
    shown[maxLines - 1] = last.endsWith("…") ? last : `${last.slice(0, maxChars - 2).trimEnd()} …`;
  }
  return shown;
}

function formatDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return "-";
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)} s` : `${Math.round(n)} ms`;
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

function stepCard(step, index, y) {
  const ok = !!step.ok;
  const color = ok ? COLOR.ok : COLOR.fail;
  const textX = 128;
  const rightX = MARGIN + CARD_W - 20;
  const cmdMax = Math.floor((rightX - 210 - textX) / (18 * MONO_EM));
  const cmdLines = wrapText(fontSafe(step.command, cmdMax * 2, "(command)"), cmdMax, 2);
  const outMax = Math.floor((rightX - textX - 24) / (14 * MONO_EM));
  const outLines = outputLines(step.output, outMax, 3);
  const showLines = outLines.length ? outLines : ["(tanpa output)"];

  const firstBase = y + 36;
  const lastBase = firstBase + (cmdLines.length - 1) * 25;
  const outTop = lastBase + 16;
  const outH = 22 + showLines.length * 20;
  const cardH = outTop + outH + 18 - y;

  let s = "";
  s += `<rect x="${MARGIN}" y="${y}" width="${CARD_W}" height="${cardH}" rx="16" fill="url(#card)" stroke="${color}" stroke-opacity="0.38" stroke-width="1.5"/>`;
  s += `<rect x="${MARGIN + 10}" y="${y + 16}" width="5" height="${cardH - 32}" rx="2.5" fill="${color}"/>`;
  // lencana nomor langkah
  s += `<circle cx="${MARGIN + 54}" cy="${y + 31}" r="17" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.7"/>`;
  s += `<text x="${MARGIN + 54}" y="${y + 37}" text-anchor="middle" font-family="${FONTS.display}" font-weight="700" font-size="15" fill="${color}">${index + 1}</text>`;
  // command
  cmdLines.forEach((line, i) => {
    const prefix = i === 0 ? `<tspan fill="${COLOR.ice}">$ </tspan>` : `<tspan fill="${COLOR.ice}" fill-opacity="0">$ </tspan>`;
    s += `<text x="${textX}" y="${firstBase + i * 25}" xml:space="preserve" font-family="${FONTS.mono}" font-size="18" fill="${COLOR.text}">${prefix}${esc(line)}</text>`;
  });
  // status + meta di kanan
  const badge = ok ? "OK" : "FAIL";
  const badgeW = ok ? 56 : 68;
  s += `<rect x="${rightX - badgeW}" y="${y + 16}" width="${badgeW}" height="26" rx="13" fill="${color}" fill-opacity="0.16" stroke="${color}" stroke-opacity="0.7"/>`;
  s += `<text x="${rightX - badgeW / 2}" y="${y + 34}" text-anchor="middle" font-family="${FONTS.display}" font-weight="700" font-size="12" fill="${color}">${badge}</text>`;
  const meta = `exit ${step.code ?? "?"}  ·  ${formatDuration(step.durationMs)}`;
  s += `<text x="${rightX - badgeW - 14}" y="${y + 34}" text-anchor="end" font-family="${FONTS.body}" font-weight="500" font-size="15" fill="${COLOR.dim}">${esc(meta)}</text>`;
  // blok output
  s += `<rect x="${textX - 12}" y="${outTop}" width="${rightX - textX + 12}" height="${outH}" rx="10" fill="#050c18" stroke="#16294a"/>`;
  showLines.forEach((line, i) => {
    const empty = !outLines.length;
    const fill = empty ? COLOR.dim : ok ? COLOR.soft : "#ffb3bb";
    s += `<text x="${textX}" y="${outTop + 26 + i * 20}" xml:space="preserve" font-family="${FONTS.mono}" font-size="14" fill="${fill}"${empty ? ' font-style="italic"' : ""}>${esc(line)}</text>`;
  });
  return { svg: s, height: cardH };
}

/** Bangun string SVG kartu shell loop. */
function buildShellLoopSvg(shells, conclusion) {
  const list = Array.isArray(shells) ? shells : [];
  const shown = list.slice(0, MAX_SHELLS);
  const okCount = list.filter((s) => s.ok).length;
  const failCount = list.length - okCount;
  const totalMs = list.reduce((sum, s) => sum + (Number(s.durationMs) || 0), 0);

  // header
  let body = "";
  body += `<text x="${MARGIN}" y="58" font-family="${FONTS.display}" font-weight="700" font-size="30" fill="url(#title)">MICHELLE AGENT</text>`;
  body += `<text x="${MARGIN}" y="88" font-family="${FONTS.body}" font-weight="700" font-size="17" letter-spacing="3" fill="${COLOR.dim}">SHELL LOOP  ·  KHUSUS LUXION</text>`;
  // pill ringkasan, rata kanan: lebar dihitung dulu, lalu digambar dari kiri ke kanan
  const labels = [{ text: `${okCount} OK`, color: COLOR.ok }];
  if (failCount) labels.push({ text: `${failCount} FAIL`, color: COLOR.fail });
  labels.push({ text: formatDuration(totalMs), color: COLOR.ice });
  const widths = labels.map((l) => pill(0, 0, l.text, l.color).w);
  let px = W - MARGIN - (widths.reduce((a, b) => a + b, 0) + (labels.length - 1) * 10);
  labels.forEach((l, i) => {
    body += pill(px, 40, l.text, l.color).svg;
    px += widths[i] + 10;
  });
  body += `<rect x="${MARGIN}" y="108" width="${CARD_W}" height="1.5" fill="url(#rule)"/>`;

  let y = 132;
  shown.forEach((step, i) => {
    const card = stepCard(step, i, y);
    body += card.svg;
    y += card.height + 14;
  });
  if (list.length > shown.length) {
    body += `<text x="${MARGIN + 4}" y="${y + 14}" font-family="${FONTS.body}" font-weight="500" font-size="15" fill="${COLOR.dim}">+${list.length - shown.length} command lain tidak ditampilkan</text>`;
    y += 34;
  }

  // kesimpulan
  // hapus penanda markdown, tetapi pertahankan garis bawah pada nama teknis (mis. my_var_name)
  const cleaned = String(conclusion || "")
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,;:!?])/g, "$1$2")
    .replace(/[*`#>]+/g, " ");
  const concMax = Math.floor((CARD_W - 56) / (20 * BODY_EM));
  const concLines = wrapText(fontSafe(cleaned, concMax * 5, "Selesai."), concMax, 5);
  const concH = 64 + concLines.length * 29;
  body += `<rect x="${MARGIN}" y="${y}" width="${CARD_W}" height="${concH}" rx="16" fill="url(#concl)" stroke="${COLOR.ice}" stroke-opacity="0.6" stroke-width="1.5"/>`;
  body += `<rect x="${MARGIN + 10}" y="${y + 16}" width="5" height="${concH - 32}" rx="2.5" fill="${COLOR.ice}"/>`;
  body += `<path d="M${MARGIN + 34} ${y + 26} l7 7 l-7 7 l-7 -7 z" fill="${COLOR.cyan}"/>`;
  body += `<text x="${MARGIN + 52}" y="${y + 39}" font-family="${FONTS.display}" font-weight="700" font-size="15" letter-spacing="2" fill="${COLOR.cyan}">KESIMPULAN</text>`;
  concLines.forEach((line, i) => {
    body += `<text x="${MARGIN + 34}" y="${y + 76 + i * 29}" font-family="${FONTS.body}" font-weight="500" font-size="20" fill="${COLOR.text}">${esc(line)}</text>`;
  });
  y += concH + 18;

  body += `<text x="${W - MARGIN}" y="${y + 14}" text-anchor="end" font-family="${FONTS.body}" font-weight="700" font-size="13" letter-spacing="2" fill="#3d536f">SUPANIGABOT  ·  MICHELLE AGENT</text>`;
  const H = y + 36;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#050b16"/><stop offset="1" stop-color="#0b1830"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.92" cy="0" r="0.6">
      <stop offset="0" stop-color="${COLOR.ice}" stop-opacity="0.28"/><stop offset="1" stop-color="${COLOR.ice}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="title" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${COLOR.cyan}"/><stop offset="1" stop-color="${COLOR.ice}"/>
    </linearGradient>
    <linearGradient id="rule" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${COLOR.ice}" stop-opacity="0.85"/><stop offset="1" stop-color="${COLOR.ice}" stop-opacity="0"/>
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

module.exports = { buildShellLoopSvg, wrapText, outputLines, MAX_SHELLS };
