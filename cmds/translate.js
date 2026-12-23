/**
 * translate — terjemahan teks ke bahasa pilihan. Bahasa non-Latin (Jepang, Korea, Mandarin, Arab, Rusia, dll)
 * ditampilkan dua versi: aksara asli dan huruf alfabet (romaji, pinyin, dst).
 */

// kode Google Translate -> [nama, alias...]
const LANGS = {
  id: ["Indonesia", "indonesia", "indo", "indonesian", "ind"],
  en: ["Inggris", "inggris", "english", "eng", "inggeris"],
  ja: ["Jepang", "jepang", "japan", "japanese", "jp", "jpn"],
  ko: ["Korea", "korea", "korean", "kr", "kor"],
  "zh-CN": ["Mandarin", "mandarin", "cina", "china", "chinese", "zh", "cn", "tionghoa", "zh-cn"],
  "zh-TW": ["Mandarin Tradisional", "zh-tw", "tw"],
  ar: ["Arab", "arab", "arabic", "ar"],
  ru: ["Rusia", "rusia", "russian", "russia", "ru"],
  es: ["Spanyol", "spanyol", "spanish", "es"],
  fr: ["Prancis", "prancis", "perancis", "french", "fr"],
  de: ["Jerman", "jerman", "german", "de"],
  it: ["Italia", "italia", "italian", "it"],
  pt: ["Portugis", "portugis", "portuguese", "pt"],
  nl: ["Belanda", "belanda", "dutch", "nl"],
  tr: ["Turki", "turki", "turkish", "tr"],
  th: ["Thailand", "thailand", "thai", "th"],
  vi: ["Vietnam", "vietnam", "vietnamese", "vi"],
  hi: ["Hindi", "hindi", "hi", "india"],
  ms: ["Melayu", "melayu", "malay", "ms"],
  jw: ["Jawa", "jawa", "javanese", "jv", "jw"],
  su: ["Sunda", "sunda", "sundanese", "su"],
  la: ["Latin", "latin", "la"],
  el: ["Yunani", "yunani", "greek", "el"],
  he: ["Ibrani", "ibrani", "hebrew", "he", "iw"],
  fa: ["Persia", "persia", "persian", "farsi", "fa"],
  pl: ["Polandia", "polandia", "polish", "pl"],
  sv: ["Swedia", "swedia", "swedish", "sv"],
  uk: ["Ukraina", "ukraina", "ukrainian", "uk"],
  fil: ["Filipina", "filipina", "tagalog", "filipino", "fil", "tl"],
};

const ALIAS = new Map();
for (const [code, [, ...names]] of Object.entries(LANGS)) {
  ALIAS.set(code.toLowerCase(), code);
  for (const n of names) ALIAS.set(n.toLowerCase(), code);
}

function langOf(input) {
  return ALIAS.get(String(input || "").trim().toLowerCase()) || null;
}

const MAX_CHARS = 1500;

/** Panggil Google Translate (endpoint gtx) dengan terjemahan + transliterasi alfabet. */
async function googleTranslate(text, target, fetchImpl = fetch) {
  const params = new URLSearchParams({ client: "gtx", sl: "auto", tl: target, dj: "0", q: text });
  const url = `https://translate.googleapis.com/translate_a/single?${params}&dt=t&dt=rm&dt=bd`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(20000), headers: { "user-agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`Layanan terjemahan merespons HTTP ${res.status}`);
  const data = await res.json();
  const segments = Array.isArray(data?.[0]) ? data[0] : [];
  let translated = "";
  let romanized = "";
  for (const seg of segments) {
    if (!Array.isArray(seg)) continue;
    if (typeof seg[0] === "string") translated += seg[0];
    if (typeof seg[2] === "string" && seg[2] && seg[0] == null) romanized += seg[2]; // baris transliterasi tujuan
    else if (typeof seg[3] === "string" && seg[3] && seg[0] == null) romanized += seg[3];
  }
  translated = translated.trim();
  if (!translated) throw new Error("Hasil terjemahan kosong.");
  const detected = typeof data?.[2] === "string" ? data[2] : null;
  return { text: translated, romanized: romanized.trim() || null, detected };
}

/** Cadangan: Gemini (bila ada API key) saat layanan utama gagal. */
async function geminiTranslate(text, target) {
  const ai = require("./ai");
  const name = LANGS[target]?.[0] || target;
  const body = {
    contents: [{ role: "user", parts: [{ text: `Terjemahkan teks berikut ke bahasa ${name}. Jawab HANYA dengan JSON {"text":"terjemahan","romanized":"huruf alfabet/romanisasi bila bahasa tujuan bukan aksara Latin, selain itu kosong"}.\n\nTeks:\n${text}` }] }],
    generationConfig: { responseMimeType: "application/json", maxOutputTokens: 1500 },
  };
  const result = await ai._callGemini(body);
  const raw = result?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  const parsed = JSON.parse(raw.replace(/^```json|```$/g, "").trim());
  if (!parsed?.text) throw new Error("Hasil terjemahan kosong.");
  return { text: String(parsed.text).trim(), romanized: String(parsed.romanized || "").trim() || null, detected: null };
}

async function translate(text, target) {
  try {
    return await googleTranslate(text, target);
  } catch (first) {
    try { return await geminiTranslate(text, target); }
    catch (second) { throw new Error(`${first.message} / ${second.message}`); }
  }
}

module.exports = {
  config: {
    name: "translate",
    aliases: ["trans", "tr", "translare"],
    cooldown: 3,
    description: "Terjemahkan teks ke bahasa lain (Jepang dan bahasa non-Latin disertai huruf alfabet)",
    usage: "translate <bahasa> <teks>",
    category: "Utilitas",
    price: 1.2,
    role: 0,
  },
  _langOf: langOf,
  _LANGS: LANGS,
  _googleTranslate: googleTranslate,
  async onStart({ api, args, prefix }) {
    const lang = langOf(args[0]);
    const text = args.slice(1).join(" ").trim();
    if (!args[0] || !text) {
      const list = Object.values(LANGS).slice(0, 14).map((l) => l[0]).join(", ");
      return api.reply([
        `Gunakan: *${prefix}translate <bahasa> <teks>*`,
        `Contoh: ${prefix}translate id Rice`,
        `${prefix}trans ja Selamat pagi`,
        `${prefix}tr en Terima kasih`,
        "",
        `Bahasa: id, en, ja, ko, zh, ar, ru, es, fr, de, dll (kode atau nama, mis. jepang). Contoh: ${list}.`,
        "Bahasa Jepang, Korea, Mandarin, Arab, Rusia, dst ditampilkan juga dalam huruf alfabet.",
      ].join("\n"));
    }
    if (!lang) return api.reply(`Bahasa "${args[0]}" tidak dikenal. Pakai kode seperti id, en, ja, ko, zh, ar atau nama seperti jepang, inggris.`);
    if (text.length > MAX_CHARS) return api.reply(`Teks terlalu panjang (maksimal ${MAX_CHARS} karakter).`);
    const r = await translate(text, lang);
    const lines = [`*Terjemahan ke ${LANGS[lang][0]}*`, r.text];
    if (r.romanized && r.romanized.toLowerCase() !== r.text.toLowerCase()) lines.push("", `*Alfabet:* ${r.romanized}`);
    return api.reply(lines.join("\n"));
  },
};
