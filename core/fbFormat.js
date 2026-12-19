/**
 * Messenger tidak punya markdown WhatsApp, jadi *tebal* dan _miring_ diubah ke huruf Unicode
 * (Mathematical Sans-Serif Bold / Italic / Bold Italic). Hanya dipakai untuk pesan Facebook.
 */
const A = (code) => code; // pembantu keterbacaan
const SETS = {
  bold: { up: 0x1d5d4, lo: 0x1d5ee, digit: 0x1d7ec },
  italic: { up: 0x1d608, lo: 0x1d622, digit: null },
  boldItalic: { up: 0x1d63c, lo: 0x1d656, digit: 0x1d7ec },
};

function mapChar(ch, kind) {
  const s = SETS[kind], c = ch.codePointAt(0);
  if (c >= 65 && c <= 90) return String.fromCodePoint(A(s.up + c - 65));
  if (c >= 97 && c <= 122) return String.fromCodePoint(s.lo + c - 97);
  if (c >= 48 && c <= 57 && s.digit) return String.fromCodePoint(s.digit + c - 48);
  return ch;
}
const mapText = (t, kind) => Array.from(t, (ch) => mapChar(ch, kind)).join("");

// huruf bold -> ASCII asalnya (agar italic di dalam bold bisa menjadi bold-italic)
const BOLD_REV = new Map();
for (let i = 0; i < 26; i++) { BOLD_REV.set(String.fromCodePoint(SETS.bold.up + i), String.fromCharCode(65 + i)); BOLD_REV.set(String.fromCodePoint(SETS.bold.lo + i), String.fromCharCode(97 + i)); }
for (let i = 0; i < 10; i++) BOLD_REV.set(String.fromCodePoint(SETS.bold.digit + i), String.fromCharCode(48 + i));

const W = "\\p{L}\\p{N}_";
const BOLD_RE = new RegExp(`(?<![${W}*])\\*(?=[^\\s*])([^*\\n]*?[^\\s*])\\*(?![${W}*])`, "gu");
const ITALIC_RE = new RegExp(`(?<![${W}])_(?=[^\\s_])([^_\\n]*?[^\\s_])_(?![${W}])`, "gu");

/** Ubah *tebal* dan _miring_ (gaya WhatsApp) menjadi huruf tebal dan miring Unicode. */
export function toFbText(text) {
  if (typeof text !== "string" || !text || !/[*_]/.test(text)) return text;
  // pisahkan blok kode ```...``` agar tidak diubah
  return text.split(/(```[\s\S]*?```)/).map((part, i) => {
    if (i % 2) return part;
    let out = part.replace(BOLD_RE, (_, inner) =>
      inner
        .replace(ITALIC_RE, (__, it) => `\u0001${it}\u0002`)
        .split(/\u0001([^\u0002]*)\u0002/)
        .map((seg, k) => mapText(seg, k % 2 ? "boldItalic" : "bold"))
        .join(""));
    out = out.replace(ITALIC_RE, (_, inner) => Array.from(inner, (ch) => (BOLD_REV.has(ch) ? mapChar(BOLD_REV.get(ch), "boldItalic") : mapChar(ch, "italic"))).join(""));
    return out;
  }).join("");
}

/** Terapkan ke payload sendMessage FCA (string atau { body }). */
export function fbPayload(payload) {
  if (typeof payload === "string") return toFbText(payload);
  if (payload && typeof payload.body === "string") return { ...payload, body: toFbText(payload.body) };
  return payload;
}
