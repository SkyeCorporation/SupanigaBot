/**
 * Nama panggilan Michelle yang bisa dipakai TANPA prefix di awal pesan:
 * Michelle, Michell, Miche, Chell, Elle (dan "esdeath" sebagai nama lama).
 * Contoh: "Elle, tolong jelaskan ini" -> "michelle tolong jelaskan ini".
 */
export const MICHELLE_NAMES = ["michelle", "michell", "miche", "chell", "elle", "esdeath"];

const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Personality Bot dipanggil dengan namanya sendiri (nama lengkap atau kata pertama), bukan nama Michelle. */
export function callNames(personaName = process.env.PERSONA_NAME || "") {
  const full = String(personaName).trim().toLowerCase();
  if (!full) return MICHELLE_NAMES;
  return [...new Set([full, full.split(/\s+/)[0]])].filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
}

const CALL_RE = new RegExp(`^(?:${callNames().map(escapeRe).join("|")})(?=$|[\\s,.:;!?~-])`, "i");

/** Kembalikan sisa pesan setelah nama panggilan, atau null bila pesan tidak diawali nama Michelle. */
export function matchMichelleCall(text) {
  const raw = String(text || "").trim();
  if (!CALL_RE.test(raw)) return null;
  return raw.replace(CALL_RE, "").replace(/^[\s,.:;!?~-]+/, "").trim();
}

/** Bentuk body command standar dari pesan yang memanggil Michelle. */
export function michelleBody(rest) {
  return rest ? `michelle ${rest}` : "michelle";
}
