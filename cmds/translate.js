const LANGUAGE_NAMES = {
  id: "Indonesia",
  en: "English",
  ja: "Japanese",
  jp: "Japanese",
  ko: "Korean",
  zh: "Chinese",
  es: "Spanish",
  fr: "French",
  de: "German",
  ar: "Arabic",
};

async function googleTranslate(text, target) {
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", "auto");
  url.searchParams.set("tl", target);
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  return data[0]?.map((part) => part[0]).join("") || "";
}

async function googleRomaji(text) {
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", "ja");
  url.searchParams.set("tl", "en");
  url.searchParams.set("dt", "rm");
  url.searchParams.set("q", text);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const candidates = [];
  for (const part of data?.[5] || []) {
    if (typeof part?.[2] === "string") candidates.push(part[2]);
  }
  return candidates.join(" ") || "";
}

module.exports = {
  config: {
    name: "translate",
    aliases: ["translare", "trans", "tr"],
    cooldown: 5,
    description: "Terjemahkan teks (harga 1.2$ + tax)",
    usage: "translate <bahasa> <text>",
    price: 1.2,
    role: 0,
  },
  onStart: async function ({ api, args, prefix, commandName }) {
    if (args.length < 2) {
      return api.reply(`Format: *${prefix}${commandName} <bahasa> <text>*\nContoh: *${prefix}tr id Rice*`);
    }
    const target = args.shift().toLowerCase();
    const language = target === "jp" ? "ja" : target;
    const text = args.join(" ");
    try {
      const translated = await googleTranslate(text, language);
      if (!translated) throw new Error("Hasil kosong");
      let result = [
        "🌐 *Translate*",
        `Bahasa: ${LANGUAGE_NAMES[language] || language.toUpperCase()}`,
        `Teks: ${translated}`,
      ];
      if (language === "ja") {
        const romaji = await googleRomaji(translated);
        if (romaji) result.push(`Alphabet/Romaji: ${romaji}`);
      }
      await api.reply(result.join("\n"));
    } catch (err) {
      throw err;
    }
  },
};
