/**
 * Nama panggilan Michelle yang bisa dipakai TANPA prefix di awal pesan:
 * Michelle, Michell, Miche, Chell, Elle (dan "esdeath" sebagai nama lama).
 * Contoh: "Elle, tolong jelaskan ini" -> "michelle tolong jelaskan ini".
 */
export const MICHELLE_NAMES = ["michelle", "michell", "miche", "chell", "elle", "esdeath"];

const CALL_RE = /^(?:michelle|michell|miche|chell|elle|esdeath)(?=$|[\s,.:;!?~-])/i;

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
