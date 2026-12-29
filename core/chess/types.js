

























/** Engine view of the current position, from White's side. */


















/** Chess clock: time left per side, and since when the side to move has been losing time. */

























export const DIFFICULTIES = {
  easy: { label: "Easy", elo: 800, blurb: "Santai, sering salah langkah" },
  normal: { label: "Normal", elo: 1600, blurb: "Pemain klub yang solid" },
  hard: { label: "Hard", elo: 2100, blurb: "Tajam dan jarang meleset" },
  champion: { label: "Champion", elo: 3200, blurb: "Mesin terkuat, tanpa ampun" },
};

export const BOT_NAME = "Michelle Chess";
export const BOT_TAGLINE = "Powered by Skye Corporation";

/** Colour the bot plays in a bot game, or null in a player game. */
export function botColor(game ) {
  if (game.mode !== "ai") return null;
  return game.white.bot ? "w" : "b";
}

/** Easy and Normal share the calm portrait; Hard and Champion the fierce one. */
export function botTier(d ) {
  return d === "hard" || d === "champion" ? "fierce" : "calm";
}

export function isDifficulty(v ) {
  return v === "easy" || v === "normal" || v === "hard" || v === "champion";
}
