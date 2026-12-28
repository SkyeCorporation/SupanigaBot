/**
 * Pintu masuk catur untuk perintah bot (.chess). Mengembalikan bentuk { ok, status, data } seperti API Skyechess lama,
 * tetapi dijalankan langsung di proses ini (mandiri, tanpa server luar).
 */
import { botColor, BOT_NAME, DIFFICULTIES, isDifficulty } from "./types.js";
import { RATING_META } from "./rating.js";
import { parseTimes, timeLabel } from "./clock.js";
import { GameError, createAiGame, getGame, playBot, playMove, resignGame, colorName, cleanCode } from "./game.js";
import { gameView, moveView } from "./view.js";
import { renderGameImage } from "./image.js";

const fail = (error, status = 400, room = null) => ({ ok: false, status, data: { success: false, error, room } });

export async function call(path, params = {}) {
  const p = String(path).toLowerCase();
  const userID = params.userID != null ? Number(params.userID) : null;
  try {
    if (p === "vsai/creategame") {
      const mode = String(params.mode || "easy").toLowerCase();
      if (!isDifficulty(mode)) return fail("mode harus easy, normal, hard atau champion.");
      const minutes = parseTimes(params.times == null ? "" : String(params.times));
      if (minutes === "invalid") return fail("times harus angka menit (misal 1, 5, 10; maksimal 180) atau none.");
      let game = await createAiGame(mode, params.name || null, null, minutes, userID);
      const mine = botColor(game) === "w" ? "b" : "w";
      let message = `Game melawan ${BOT_NAME} (${DIFFICULTIES[mode].label}, Elo ${DIFFICULTIES[mode].elo}) dibuat. Waktu: ${timeLabel(minutes)}. Kamu ${colorName(mine)}.`;
      if (mine === "b") {
        game = await playBot(game.code);
        const first = game.moves.at(-1);
        message += first ? ` ${BOT_NAME} membuka dengan ${first.san}. Giliranmu.` : "";
      } else message += " Silakan melangkah.";
      return { ok: true, status: 200, data: gameView(game, message, { langkahBot: moveView(game.moves.at(-1)) }, userID) };
    }
    if (p === "vsai/move") {
      const out = await playMove({ code: params.room, userID, from: params.petak || "", to: params.ke || "", promotion: params.promosi || null, autoBot: true });
      let message = `${out.move.by} memainkan ${out.move.san} (${RATING_META[out.move.rating].label}).`;
      if (out.botMove) message += ` ${out.botMove.by} membalas ${out.botMove.san} (${RATING_META[out.botMove.rating].label}).`;
      if (out.game.result) message += ` ${out.game.result.message} Sesi berakhir.`;
      const rewards = (out.game.rewards || []).filter((r) => r.userID === userID && r.amount > 0);
      if (rewards.length) message += ` Hadiah: $${rewards[0].amount.toLocaleString("id-ID")}.`;
      return { ok: true, status: 200, data: gameView(out.game, message, { langkahKamu: moveView(out.move), langkahBot: moveView(out.botMove) }, userID) };
    }
    if (p === "vsai/resign") {
      const game = await resignGame(params.room, null, userID);
      return { ok: true, status: 200, data: gameView(game, `${game.result?.message ?? ""} Sesi berakhir.`, {}, userID) };
    }
    if (p === "getsession") {
      const game = await getGame(params.room);
      return { ok: true, status: 200, data: gameView(game, game.result?.message ?? "Sesi aktif.", {}, userID) };
    }
    return fail(`Endpoint ${path} tidak ada.`, 404);
  } catch (err) {
    if (err instanceof GameError) return fail(err.message, err.status, cleanCode(params.room || "") || null);
    console.error("[chess]", err?.message || err);
    return fail("Terjadi gangguan di server.", 500);
  }
}

/** Gambar PNG papan untuk room; null bila gagal. Bot game digambar dari sisi pemain. */
export async function boardPng(room) {
  try {
    const game = await getGame(room);
    return await renderGameImage(game, botColor(game) === "w");
  } catch (err) {
    console.warn(`[chess] gambar gagal: ${err?.message || err}`);
    return null;
  }
}
