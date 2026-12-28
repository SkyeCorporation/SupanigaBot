/** Gambar papan catur (PNG) untuk bot WhatsApp/Messenger: papan, jam, penilaian langkah terakhir dan riwayat singkat. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { Chess } from "./rules.js";
import { formatClock, remainingMs } from "./clock.js";
import { RATING_META } from "./rating.js";
import { BOT_NAME, BOT_TAGLINE, DIFFICULTIES, botColor, botTier } from "./types.js";

const require = createRequire(import.meta.url);
const { svgToPng, esc, FONTS } = require("../../cmds/lib/render.js");
const sharp = require("sharp");

const ASSET = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "public", "dashboard", "users", "chess");
const read = (...p) => fs.readFileSync(path.join(ASSET, ...p));
const inner = (svg) => String(svg).replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

const W = 720, SQ = 80, BX = 40, BY = 112;
const C = { bg1: "#0a0f24", bg2: "#161d45", panel: "#1b2452", light: "#e1eaf7", dark: "#6c8fc7", last: "#f5df63", check: "#f0483a", text: "#eef2ff", dim: "#93a3d6", cyan: "#5ee7ff", gold: "#f7c948" };

const pieceCache = new Map(), ratingCache = new Map(), avatarCache = new Map();
const piece = (code) => { if (!pieceCache.has(code)) pieceCache.set(code, inner(read("pieces", `${code}.svg`))); return pieceCache.get(code); };
const ratingInner = (r) => { if (!ratingCache.has(r)) ratingCache.set(r, inner(read("ratings", `${r}.svg`))); return ratingCache.get(r); };

async function avatar(tier, size = 64) {
  const key = `${tier}:${size}`;
  if (avatarCache.has(key)) return avatarCache.get(key);
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`);
  const png = await sharp(read("bot", `esdeath-${tier}.jpg`)).resize(size, size, { fit: "cover", position: "top" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  const uri = `data:image/png;base64,${png.toString("base64")}`;
  avatarCache.set(key, uri);
  return uri;
}

const moveNo = (m) => `${Math.ceil(m.ply / 2)}${m.color === "w" ? "." : "..."}`;

function ratingBadge(rating, x, y, size, used) {
  used.add(rating);
  return `<use href="#r-${rating}" x="${x}" y="${y}" width="${size}" height="${size}"/>`;
}

function playerBar(game, color, y, now, used, avatars) {
  const p = color === "w" ? game.white : game.black;
  const name = p ? p.name : "Menunggu lawan";
  const clock = game.clock ? formatClock(remainingMs(game.clock, color, game.moves.length % 2 === 0 ? "w" : "b", now)) : "";
  const turn = game.status === "active" && (game.moves.length % 2 === 0 ? "w" : "b") === color;
  const isBot = p?.bot;
  const sub = isBot ? `${DIFFICULTIES[game.difficulty]?.label ?? ""} · Elo ${DIFFICULTIES[game.difficulty]?.elo ?? ""}` : color === "w" ? "Putih" : "Hitam";
  const last = [...game.moves].reverse().find((m) => m.color === color);
  const lastRating = last ? RATING_META[last.rating] : null;
  const av = isBot ? `<image href="${avatars}" x="${BX}" y="${y + 6}" width="56" height="56"/><circle cx="${BX + 28}" cy="${y + 34}" r="28" fill="none" stroke="${C.cyan}" stroke-width="2"/>`
    : `<circle cx="${BX + 28}" cy="${y + 34}" r="28" fill="${color === "w" ? "#f3f6ff" : "#10162e"}" stroke="${C.cyan}" stroke-width="2"/><text x="${BX + 28}" y="${y + 43}" text-anchor="middle" font-family="${FONTS.ui}" font-weight="700" font-size="26" fill="${color === "w" ? "#10162e" : "#f3f6ff"}">${esc((name || "?").slice(0, 1).toUpperCase())}</text>`;
  const clockBox = game.clock ? `<rect x="${W - BX - 150}" y="${y + 12}" width="150" height="46" rx="12" fill="${turn ? C.cyan : C.panel}" stroke="${C.cyan}" stroke-opacity="0.45"/><text x="${W - BX - 75}" y="${y + 44}" text-anchor="middle" font-family="${FONTS.code}" font-weight="700" font-size="30" fill="${turn ? C.bg1 : C.text}">${esc(clock)}</text>` : "";
  const badge = lastRating && last ? `<g>${ratingBadge(last.rating, W - BX - (game.clock ? 210 : 62), y + 14, 42, used)}</g>` : "";
  return `
    <rect x="${BX - 8}" y="${y}" width="${W - 2 * BX + 16}" height="68" rx="16" fill="${C.panel}" stroke="${turn ? C.cyan : "#2a3677"}" stroke-width="${turn ? 2 : 1}"/>
    ${av}
    <text x="${BX + 70}" y="${y + 30}" font-family="${FONTS.ui}" font-weight="700" font-size="24" fill="${C.text}">${esc(name)}</text>
    <text x="${BX + 70}" y="${y + 54}" font-family="${FONTS.ui}" font-size="16" fill="${C.dim}">${esc(sub)}</text>
    ${clockBox}${badge}`;
}

/** Render PNG posisi game saat ini. flip=true menggambar dari sisi Hitam. */
export async function renderGameImage(game, flip = false) {
  const chess = new Chess(game.fen);
  const used = new Set();
  const now = Date.now();
  const last = game.moves.at(-1);
  const hl = new Set(last ? [last.from, last.to] : []);
  let checkSq = null;
  if (chess.inCheck()) for (const row of chess.board()) for (const p of row) if (p && p.type === "k" && p.color === chess.turn()) checkSq = p.square;

  const squares = [], pieces = [];
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const file = flip ? 7 - f : f, rank = flip ? r : 7 - r;
    const sq = "abcdefgh"[file] + (rank + 1);
    const x = BX + f * SQ, y = BY + r * SQ;
    const lightSq = (file + rank) % 2 === 1;
    squares.push(`<rect x="${x}" y="${y}" width="${SQ}" height="${SQ}" fill="${lightSq ? C.light : C.dark}"/>`);
    if (hl.has(sq)) squares.push(`<rect x="${x}" y="${y}" width="${SQ}" height="${SQ}" fill="${C.last}" fill-opacity="0.55"/>`);
    if (sq === checkSq) squares.push(`<rect x="${x}" y="${y}" width="${SQ}" height="${SQ}" fill="${C.check}" fill-opacity="0.6"/>`);
    if (f === 0) squares.push(`<text x="${x + 4}" y="${y + 16}" font-family="${FONTS.code}" font-size="13" font-weight="700" fill="${lightSq ? C.dark : C.light}">${rank + 1}</text>`);
    if (r === 7) squares.push(`<text x="${x + SQ - 4}" y="${y + SQ - 5}" text-anchor="end" font-family="${FONTS.code}" font-size="13" font-weight="700" fill="${lightSq ? C.dark : C.light}">${"abcdefgh"[file]}</text>`);
    const p = chess.get(sq);
    if (p) pieces.push(`<g transform="translate(${x} ${y}) scale(${SQ / 45})">${piece(p.color + p.type.toUpperCase())}</g>`);
  }
  // lencana penilaian di petak tujuan
  let toBadge = "";
  if (last) {
    const file = "abcdefgh".indexOf(last.to[0]), rank = Number(last.to[1]) - 1;
    const f = flip ? 7 - file : file, r = flip ? rank : 7 - rank;
    toBadge = ratingBadge(last.rating, BX + f * SQ + SQ - 30, BY + r * SQ - 8, 38, used);
  }

  const boardBottom = BY + 8 * SQ;
  const botSide = botColor(game);
  const topColor = flip ? "w" : "b", bottomColor = flip ? "b" : "w";
  const avatars = botSide ? await avatar(botTier(game.difficulty)) : "";
  const top = playerBar(game, topColor, 22, now, used, topColor === botSide ? avatars : "");
  const bottom = playerBar(game, bottomColor, boardBottom + 14, now, used, bottomColor === botSide ? avatars : "");

  // banner penilaian langkah terakhir tiap pemain + riwayat 6 langkah sebelumnya
  let y = boardBottom + 14 + 68 + 14;
  const banners = [];
  for (const color of ["w", "b"]) {
    const m = [...game.moves].reverse().find((x) => x.color === color);
    if (!m) continue;
    const meta = RATING_META[m.rating];
    banners.push(`<rect x="${BX - 8}" y="${y}" width="${W - 2 * BX + 16}" height="64" rx="14" fill="${meta.color}" fill-opacity="0.16" stroke="${meta.color}" stroke-opacity="0.7"/>`);
    banners.push(ratingBadge(m.rating, BX + 4, y + 8, 48, used));
    banners.push(`<text x="${BX + 66}" y="${y + 29}" font-family="${FONTS.ui}" font-weight="700" font-size="23" fill="${meta.color}">${esc(meta.label)}</text>`);
    banners.push(`<text x="${BX + 66}" y="${y + 52}" font-family="${FONTS.ui}" font-size="16" fill="${C.text}">${esc(m.by)} · ${esc(moveNo(m))} ${esc(m.san)}</text>`);
    y += 74;
  }
  const prev = game.moves.slice(-7, -1).reverse();
  if (prev.length) {
    banners.push(`<text x="${BX}" y="${y + 18}" font-family="${FONTS.ui}" font-weight="700" font-size="15" fill="${C.dim}">LANGKAH SEBELUMNYA</text>`);
    y += 28;
    prev.forEach((m, i) => {
      const col = i % 2, row = Math.floor(i / 2), x = BX + col * 330, yy = y + row * 40;
      banners.push(ratingBadge(m.rating, x, yy + 2, 30, used));
      banners.push(`<text x="${x + 40}" y="${yy + 23}" font-family="${FONTS.ui}" font-size="17" fill="${C.text}">${esc(moveNo(m))} ${esc(m.san)} <tspan fill="${RATING_META[m.rating].color}">${esc(RATING_META[m.rating].label)}</tspan></text>`);
    });
    y += Math.ceil(prev.length / 2) * 40;
  }
  let footer = game.result ? game.result.message : game.status === "waiting" ? `Menunggu lawan. Kode room ${game.code}` : `Giliran ${chess.turn() === "w" ? "Putih" : "Hitam"}${chess.inCheck() ? " (skak)" : ""}`;
  const H = y + 70;
  const symbols = [...used].map((r) => `<symbol id="r-${r}" viewBox="0 0 48 48">${ratingInner(r)}</symbol>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.bg1}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient>${symbols}</defs>
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    ${top}
    <rect x="${BX - 6}" y="${BY - 6}" width="${8 * SQ + 12}" height="${8 * SQ + 12}" rx="10" fill="#232e66"/>
    ${squares.join("")}${pieces.join("")}${toBadge}
    ${bottom}
    ${banners.join("")}
    <text x="${W / 2}" y="${H - 34}" text-anchor="middle" font-family="${FONTS.ui}" font-weight="700" font-size="20" fill="${game.result ? C.gold : C.cyan}">${esc(footer)}</text>
    <text x="${W / 2}" y="${H - 12}" text-anchor="middle" font-family="${FONTS.ui}" font-size="13" fill="${C.dim}">${esc(`${BOT_NAME} · ${BOT_TAGLINE}`)}</text>
  </svg>`;
  return svgToPng(svg);
}
