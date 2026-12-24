import { personalityData } from "./database.js";

/** Identitas bot untuk proses ini: "michelle" (utama) atau id Personality Bot. */
export const BOT_ID = process.env.PERSONA_ID || "michelle";
export const IS_PERSONA = BOT_ID !== "michelle";

export function botName(id = BOT_ID) {
  try { return personalityData.nameOf(id); } catch { return id === "michelle" ? "Michelle" : String(id); }
}
