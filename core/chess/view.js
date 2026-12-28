/** Bentuk JSON game catur (dipakai bot dan web). Nama kolom mengikuti API Skyechess agar kompatibel. */
import { Chess } from "./rules.js";
import { formatClock, remainingMs } from "./clock.js";
import { RATING_META } from "./rating.js";
import { BOT_NAME, BOT_TAGLINE, DIFFICULTIES, botColor } from "./types.js";
import { colorName } from "./game.js";

export function moveView(m) {
  if (!m) return null;
  const meta = RATING_META[m.rating];
  return { nomor: Math.ceil(m.ply / 2), warna: colorName(m.color), oleh: m.by, san: m.san, dari: m.from.toUpperCase(), ke: m.to.toUpperCase(), rating: meta.label, ratingKey: m.rating, simbol: meta.symbol };
}

/** viewer: userID yang melihat (untuk warnaKamu pada game lawan pemain). */
export function gameView(game, message = "", extra = {}, viewer = null) {
  const chess = new Chess(game.fen);
  const turn = chess.turn();
  const botSide = botColor(game);
  const level = game.difficulty ? DIFFICULTIES[game.difficulty] : null;
  const now = Date.now();
  const left = (c) => (game.clock ? remainingMs(game.clock, c, turn, now) : 0);
  let mine = null;
  if (botSide) mine = botSide === "w" ? "b" : "w";
  else if (viewer != null) mine = game.white.userID === viewer ? "w" : game.black?.userID === viewer ? "b" : null;
  return {
    success: true, message,
    room: game.code, mode: game.mode === "ai" ? "vsai" : "vsplayer", level: game.difficulty, status: game.status,
    giliran: game.status === "active" ? colorName(turn) : null,
    giliranWarna: game.status === "active" ? turn : null,
    giliranNama: game.status === "active" ? (turn === "w" ? game.white.name : (game.black?.name ?? null)) : null,
    skak: chess.inCheck(),
    pemain: { putih: game.white.name, hitam: game.black?.name ?? null },
    warnaKamu: mine ? colorName(mine) : null,
    warnaKamuKode: mine,
    bot: botSide ? { nama: `${BOT_NAME} — ${BOT_TAGLINE}`, level: level?.label ?? null, elo: level?.elo ?? null, warna: colorName(botSide) } : null,
    waktu: game.clock ? {
      menit: game.clock.initialMs / 60_000, berjalan: game.clock.runningSince !== null,
      putih: formatClock(left("w")), hitam: formatClock(left("b")),
      sisaDetikPutih: Math.ceil(left("w") / 1000), sisaDetikHitam: Math.ceil(left("b") / 1000),
    } : null,
    langkahTerakhir: moveView(game.moves.at(-1)),
    jumlahLangkah: game.moves.length,
    fen: game.fen,
    selesai: game.status === "finished",
    hasil: game.result ? { pemenang: game.result.winnerName, warna: game.result.winner ? colorName(game.result.winner) : null, alasan: game.result.reason, pesan: game.result.message } : null,
    hadiah: (game.rewards || []).filter((r) => viewer == null || r.userID === viewer),
    ...extra,
  };
}
