/**
 * Pembuat PDF dari teks Markdown (dipakai tool `buat_pdf` Michelle di semua brain).
 * Mendukung: judul #/##/###, paragraf, **tebal**, `kode`, bullet, daftar bernomor,
 * kutipan >, blok kode ```, tabel |a|b|, garis ---. Halaman A4 dengan header judul,
 * nomor halaman, dan font bawaan (Chakra Petch + IBM Plex Mono).
 */
const path = require("node:path");

const FONT_DIR = path.join(__dirname, "..", "..", "assets", "fonts");
const FONT_FILES = {
  body: path.join(FONT_DIR, "ChakraPetch-Medium.ttf"),
  semi: path.join(FONT_DIR, "ChakraPetch-SemiBold.ttf"),
  bold: path.join(FONT_DIR, "ChakraPetch-Bold.ttf"),
  mono: path.join(FONT_DIR, "IBMPlexMono-Regular.ttf"),
  monoBold: path.join(FONT_DIR, "IBMPlexMono-SemiBold.ttf"),
};

const C = { navy: "#0b1530", accent: "#0ea5e9", accent2: "#8b5cf6", ink: "#0f172a", body: "#1e293b", muted: "#64748b", line: "#e2e8f0", soft: "#f1f5f9", codeBg: "#0f172a", codeInk: "#e2e8f0" };
const PAGE = { size: "A4", margin: 56 };
const MAX_CHARS = 60000;

/** Hapus karakter yang tidak ada di font (emoji, aksara non-Latin) agar tidak jadi kotak. */
function clean(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/\t/g, "    ")
    .normalize("NFC")
    .replace(/[^\n -~ -ɏ–—•…·→←✓×]/g, "");
}

/** Pecah teks menjadi segmen {t, bold, code}. */
function inline(text) {
  const segments = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)]+\))/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) segments.push({ t: text.slice(last, m.index) });
    const token = m[0];
    if (token.startsWith("**") || token.startsWith("__")) segments.push({ t: token.slice(2, -2), bold: true });
    else if (token.startsWith("`")) segments.push({ t: token.slice(1, -1), code: true });
    else if (token.startsWith("[")) {
      const mm = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      segments.push({ t: mm ? `${mm[1]} (${mm[2]})` : token });
    } else segments.push({ t: token.slice(1, -1) });
    last = m.index + token.length;
  }
  if (last < text.length) segments.push({ t: text.slice(last) });
  return segments.filter((s) => s.t);
}

function parseMarkdown(markdown) {
  const lines = clean(markdown).split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = line.match(/^\s*```\s*(\w*)/);
    if (fence) {
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      i++;
      blocks.push({ type: "code", text: code.join("\n"), lang: fence[1] });
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (h) { blocks.push({ type: "heading", level: Math.min(3, h[1].length), text: h[2] }); i++; continue; }
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) { blocks.push({ type: "rule" }); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const split = (row) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const header = split(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(split(lines[i++]));
      blocks.push({ type: "table", header, rows });
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      blocks.push({ type: "quote", text: quote.join(" ") });
      continue;
    }
    if (/^\s*([-*+•])\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items = [];
      while (i < lines.length && (/^\s*([-*+•])\s+/.test(lines[i]) || /^\s*\d+[.)]\s+/.test(lines[i]))) {
        const indent = (lines[i].match(/^\s*/)[0].length / 2) | 0;
        items.push({ indent: Math.min(2, indent), text: lines[i].replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, "") });
        i++;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }
    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*```|\s*>|\s*([-*+•])\s+|\s*\d+[.)]\s+|\s*\|)/.test(lines[i])) para.push(lines[i++].trim());
    blocks.push({ type: "para", text: para.join(" ") });
  }
  return blocks;
}

function safeFileName(name, fallback = "dokumen") {
  const base = clean(name).replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim().replace(/\.pdf$/i, "").slice(0, 60);
  return `${base || fallback}.pdf`;
}

async function buildPdf({ title, subtitle = "", author = "", markdown = "" }) {
  const PDFDocument = require("pdfkit");
  const text = String(markdown || "").slice(0, MAX_CHARS);
  if (!text.trim()) throw new Error("Isi dokumen kosong.");
  const docTitle = clean(title).trim().slice(0, 120) || "Dokumen";
  const blocks = parseMarkdown(text);

  const doc = new PDFDocument({ size: PAGE.size, margin: PAGE.margin, bufferPages: true, info: { Title: docTitle, Author: clean(author) || "Michelle · SupanigaMX", Creator: "SupanigaMX" } });
  for (const [name, file] of Object.entries(FONT_FILES)) doc.registerFont(name, file);
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => { doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });

  const M = PAGE.margin;
  const W = doc.page.width - M * 2;
  const bottom = () => doc.page.height - M - 18;
  const ensure = (h) => { if (doc.y + h > bottom()) doc.addPage(); };

  // ----- sampul/judul -----
  const bandH = subtitle || author ? 150 : 128;
  doc.rect(0, 0, doc.page.width, bandH).fill(C.navy);
  doc.rect(0, bandH, doc.page.width, 4).fill(C.accent);
  doc.rect(doc.page.width * 0.55, bandH, doc.page.width * 0.45, 4).fill(C.accent2);
  doc.fillColor(C.accent).font("semi").fontSize(9).text("SUPANIGAMX  /  DOKUMEN", M, 34, { characterSpacing: 2.4 });
  doc.fillColor("#ffffff").font("bold").fontSize(docTitle.length > 48 ? 21 : 27).text(docTitle, M, 54, { width: W, lineGap: 2 });
  const afterTitle = doc.y;
  if (subtitle) doc.fillColor("#94a3b8").font("body").fontSize(11.5).text(clean(subtitle).slice(0, 180), M, afterTitle + 4, { width: W });
  const stamp = new Date().toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jayapura" });
  doc.fillColor("#64748b").font("mono").fontSize(8.5).text(`${clean(author) || "Michelle"}  ·  ${stamp} WIT`, M, bandH - 24, { width: W });
  doc.x = M; doc.y = bandH + 30;

  // ----- util teks: tata letak inline manual (tebal / kode / biasa dalam satu baris) -----
  const GAP = 3.5;
  const layoutInline = (segments, size, width) => {
    const lines = [[]];
    let cx = 0;
    const measure = (t, font, sz) => { doc.font(font).fontSize(sz); return doc.widthOfString(t); };
    for (const seg of segments) {
      const font = seg.code ? "mono" : seg.bold ? "bold" : "body";
      const sz = seg.code ? size - 1.2 : size;
      for (const tok of seg.t.split(/(\s+)/)) {
        if (!tok) continue;
        const isSpace = /^\s+$/.test(tok);
        const w = measure(isSpace ? " " : tok, font, sz);
        if (isSpace) { if (cx > 0) { lines[lines.length - 1].push({ t: " ", font, sz, w, code: seg.code }); cx += w; } continue; }
        if (cx + w > width && cx > 0) { lines.push([]); cx = 0; }
        if (w > width) {
          let chunk = "";
          for (const ch of tok) {
            if (measure(chunk + ch, font, sz) > width && chunk) { lines[lines.length - 1].push({ t: chunk, font, sz, w: measure(chunk, font, sz), code: seg.code }); lines.push([]); chunk = ""; cx = 0; }
            chunk += ch;
          }
          const cw = measure(chunk, font, sz);
          lines[lines.length - 1].push({ t: chunk, font, sz, w: cw, code: seg.code }); cx = cw;
          continue;
        }
        lines[lines.length - 1].push({ t: tok, font, sz, w, code: seg.code });
        cx += w;
      }
    }
    return lines.filter((l, i) => l.length || i === 0);
  };
  const plainHeight = (segments, size, width) => layoutInline(segments, size, width).length * (size * 1.22 + GAP);
  const writeInline = (segments, { size = 11, color = C.body, width = W, x = M } = {}) => {
    const lines = layoutInline(segments, size, width);
    const lh = size * 1.22 + GAP;
    let y = doc.y;
    for (const line of lines) {
      let cx = x;
      for (const tok of line) {
        if (tok.code) doc.roundedRect(cx - 1.5, y - 1, tok.w + 3, tok.sz + 4, 2.5).fill("#fce7f3");
        doc.font(tok.font).fontSize(tok.sz).fillColor(tok.code ? "#be185d" : color).text(tok.t, cx, y, { lineBreak: false });
        cx += tok.w;
      }
      y += lh;
    }
    doc.x = M;
    doc.y = y;
  };

  for (const block of blocks) {
    if (block.type === "heading") {
      const sizes = { 1: 19, 2: 15, 3: 12.5 };
      const size = sizes[block.level];
      ensure(size + 40);
      doc.moveDown(block.level === 1 ? 0.9 : 0.6);
      if (block.level === 1) doc.rect(M, doc.y + 2, 4, size + 2).fill(C.accent);
      doc.font("bold").fontSize(size).fillColor(block.level === 3 ? C.accent : C.ink).text(clean(block.text).replace(/\*\*/g, ""), block.level === 1 ? M + 14 : M, doc.y, { width: W - 14 });
      if (block.level <= 2) { doc.moveTo(M, doc.y + 3).lineTo(M + W, doc.y + 3).lineWidth(block.level === 1 ? 1.2 : 0.6).strokeColor(block.level === 1 ? C.accent : C.line).stroke(); doc.y += 9; }
      else doc.y += 3;
    } else if (block.type === "para") {
      const segs = inline(block.text);
      ensure(plainHeight(segs, 11, W) + 6);
      writeInline(segs);
      doc.moveDown(0.55);
    } else if (block.type === "list") {
      let n = 0;
      for (const item of block.items) {
        const segs = inline(item.text);
        const x = M + 8 + item.indent * 18;
        ensure(plainHeight(segs, 11, W - (x - M) - 14) + 6);
        const y = doc.y;
        if (block.ordered) { n++; doc.font("semi").fontSize(10.5).fillColor(C.accent).text(`${n}.`, x, y, { width: 22 }); }
        else doc.circle(x + 3, y + 6.2, item.indent ? 1.8 : 2.4).fill(item.indent ? C.muted : C.accent);
        doc.y = y;
        writeInline(segs, { x: x + 20, width: W - (x - M) - 22 });
        doc.moveDown(0.15);
      }
      doc.moveDown(0.45);
    } else if (block.type === "quote") {
      const segs = inline(block.text);
      const h = plainHeight(segs, 11, W - 30) + 16;
      ensure(h);
      const y = doc.y;
      doc.rect(M, y, W, h).fill(C.soft);
      doc.rect(M, y, 3.5, h).fill(C.accent2);
      doc.y = y + 8;
      writeInline(segs, { x: M + 16, width: W - 30, color: C.muted });
      doc.y = y + h + 8;
    } else if (block.type === "code") {
      const lines = clean(block.text).split("\n");
      doc.font("mono").fontSize(8.8);
      let idx = 0;
      while (idx < lines.length) {
        const room = Math.max(3, Math.floor((bottom() - doc.y - 16) / 12.2));
        if (room < 3) { doc.addPage(); continue; }
        const part = lines.slice(idx, idx + room);
        const text = part.join("\n");
        const h = doc.heightOfString(text, { width: W - 28, lineGap: 2 }) + 18;
        const y = doc.y;
        doc.roundedRect(M, y, W, h, 6).fill(C.codeBg);
        doc.font("mono").fontSize(8.8).fillColor(C.codeInk).text(text, M + 14, y + 9, { width: W - 28, lineGap: 2 });
        doc.y = y + h + 8;
        idx += room;
      }
    } else if (block.type === "rule") {
      ensure(16);
      doc.moveTo(M, doc.y + 6).lineTo(M + W, doc.y + 6).lineWidth(0.8).strokeColor(C.line).stroke();
      doc.y += 16;
    } else if (block.type === "table") {
      const cols = Math.max(block.header.length, ...block.rows.map((r) => r.length));
      const lens = Array.from({ length: cols }, (_, c) => Math.max(6, Math.min(40, ...[block.header[c] || "", ...block.rows.map((r) => r[c] || "")].map((v) => v.length).concat([6])) ));
      const maxLens = Array.from({ length: cols }, (_, c) => Math.max(6, Math.min(40, Math.max(String(block.header[c] || "").length, ...block.rows.map((r) => String(r[c] || "").length)))));
      const total = maxLens.reduce((a, b) => a + b, 0);
      const widths = maxLens.map((l) => Math.max(48, (l / total) * W));
      const scale = W / widths.reduce((a, b) => a + b, 0);
      const cw = widths.map((w) => w * scale);
      const drawRow = (cells, header, zebra) => {
        doc.font(header ? "bold" : "body").fontSize(9.6);
        const cellText = (c) => clean(String(cells[c] ?? "")).replace(/\*\*/g, "").replace(/`/g, "");
        const h = Math.max(...cw.map((w, c) => doc.heightOfString(cellText(c), { width: w - 14, lineGap: 2 }))) + 12;
        ensure(h + 2);
        const y = doc.y;
        if (header) doc.rect(M, y, W, h).fill(C.navy);
        else if (zebra) doc.rect(M, y, W, h).fill(C.soft);
        let x = M;
        cw.forEach((w, c) => {
          doc.font(header ? "bold" : "body").fontSize(9.6).fillColor(header ? "#ffffff" : C.body).text(cellText(c), x + 7, y + 6, { width: w - 14, lineGap: 2 });
          x += w;
        });
        if (!header) doc.moveTo(M, y + h).lineTo(M + W, y + h).lineWidth(0.4).strokeColor(C.line).stroke();
        doc.y = y + h;
      };
      drawRow(block.header, true, false);
      block.rows.forEach((row, r) => drawRow(row, false, r % 2 === 1));
      doc.y += 12;
    }
    doc.x = M;
  }

  // ----- header kecil + nomor halaman -----
  const range = doc.bufferedPageRange();
  for (let p = 0; p < range.count; p++) {
    doc.switchToPage(p);
    const prevBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 38;
    doc.moveTo(M, y - 8).lineTo(M + W, y - 8).lineWidth(0.5).strokeColor(C.line).stroke();
    doc.font("mono").fontSize(7.8).fillColor(C.muted).text("SUPANIGAMX · MICHELLE", M, y, { width: W / 2, lineBreak: false, characterSpacing: 1 });
    doc.text(`${p + 1} / ${range.count}`, M + W / 2, y, { width: W / 2, align: "right", lineBreak: false });
    if (p > 0) doc.font("semi").fontSize(8).fillColor(C.muted).text(docTitle.slice(0, 70), M, 28, { width: W, lineBreak: false });
    doc.page.margins.bottom = prevBottom;
  }
  doc.end();
  return { buffer: await done, pages: range.count, fileName: safeFileName(docTitle), blocks: blocks.length };
}

module.exports = { buildPdf, parseMarkdown, safeFileName, clean };
