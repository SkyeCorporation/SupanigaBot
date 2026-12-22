/**
 * Pilihan suara Michelle (TTS): "openrouter" (bawaan: HeyGen voice Noelle) atau "gemini" (voice Despina).
 * Pilihan disimpan di esdeathVoice.json dan diatur lewat ".c caivoice <openrouter|gemini>".
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const fsp = require("node:fs/promises");

const FILE = path.resolve(__dirname, "..", "..", "esdeathVoice.json");
const PROVIDERS = ["openrouter", "gemini"];
const DEFAULT_GEMINI_VOICE = "Despina";

function readState() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch { return {}; }
}

function getVoiceConfig(env = process.env) {
  const st = readState();
  const provider = PROVIDERS.includes(st.provider) ? st.provider
    : PROVIDERS.includes(String(env.ESDEATH_VOICE_PROVIDER || "").toLowerCase()) ? String(env.ESDEATH_VOICE_PROVIDER).toLowerCase()
    : "openrouter";
  const geminiVoice = String(st.geminiVoice || env.MICHELLE_GEMINI_VOICE || DEFAULT_GEMINI_VOICE).trim() || DEFAULT_GEMINI_VOICE;
  return { provider, geminiVoice };
}

function setVoiceConfig(patch) {
  const next = { ...readState(), ...patch };
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n");
  fs.renameSync(tmp, FILE);
  return getVoiceConfig();
}

/** Teks bersih untuk dibacakan: tanpa aksi *...*, tag [..], dan link. */
function cleanForSpeech(text, { keepTags = false } = {}) {
  let t = String(text || "").replace(/\*[^*]+\*/g, " ");
  // Tag suara gaya <sigh> dijadikan [sigh] (format tag Gemini TTS); tag lain dibuang.
  if (keepTags) t = t.replace(/<\s*([a-z][a-z ,'-]{1,24})\s*>/gi, "[$1]");
  else t = t.replace(/\[[^\]]*\]/g, " ");
  // Gaya gagap ("b-bukan", "Ba-bakaa") dihilangkan agar kata diucapkan utuh.
  for (let i = 0; i < 4; i++) {
    const next = t.replace(/\b([A-Za-z]{2})-\1/gi, "$1").replace(/\b([A-Za-z])-\1/gi, "$1");
    if (next === t) break;
    t = next;
  }
  return t
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
}

/** Gemini TTS -> PCM 16-bit mono mentah. keys: daftar API key Gemini (bergiliran bila error). */
async function geminiSpeechPcm(text, { keys, voice = DEFAULT_GEMINI_VOICE, style = "", keepTags = false, fetchImpl = fetch } = {}) {
  let input = cleanForSpeech(text, { keepTags });
  const dir0 = String(style || "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
  if (input && dir0) input = `Say in this style (${dir0}):\n${input}`;
  if (!input) throw new Error("Teks kosong untuk TTS.");
  if (!keys?.length) throw new Error("GEMINI_API_KEY belum di-set.");
  const model = process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";
  const body = {
    contents: [{ parts: [{ text: input }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  };
  const errors = [];
  let pcm = null, rate = 24000;
  for (let i = 0; i < keys.length && !pcm; i++) {
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(keys[i])}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(90000),
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
      const part = (data.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
      if (!part) throw new Error("Gemini tidak mengembalikan audio.");
      pcm = Buffer.from(part.inlineData.data, "base64");
      const m = String(part.inlineData.mimeType || "").match(/rate=(\d+)/i);
      if (m) rate = Number(m[1]);
    } catch (e) {
      errors.push(`key ${i + 1}: ${String(e.message || e).slice(0, 160)}`);
    }
  }
  if (!pcm?.length) throw new Error(`Gemini TTS gagal (${errors.join(" | ")})`);
  return { pcm, rate };
}

/** Bungkus PCM 16-bit mono menjadi file WAV. */
function pcmToWav(pcm, rate = 24000) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + pcm.length, 4); header.write("WAVE", 8);
  header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Gemini TTS -> OGG/Opus. keys: daftar API key Gemini (bergiliran bila error). */
async function geminiSpeechOgg(text, { keys, voice = DEFAULT_GEMINI_VOICE, style = "", keepTags = false, fetchImpl = fetch, ffmpegLib } = {}) {
  const { pcm, rate } = await geminiSpeechPcm(text, { keys, voice, style, keepTags, fetchImpl });
  const { findFfmpeg, runFfmpeg } = ffmpegLib || require("./ffmpeg");
  const ffmpeg = await findFfmpeg();
  if (!ffmpeg) throw new Error("ffmpeg tidak tersedia untuk konversi suara.");
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "michelle-gtts-"));
  const inFile = path.join(dir, "in.pcm");
  const outFile = path.join(dir, "out.ogg");
  try {
    await fsp.writeFile(inFile, pcm);
    await runFfmpeg(ffmpeg, [
      "-f", "s16le", "-ar", String(rate), "-ac", "1", "-i", inFile,
      "-c:a", "libopus", "-b:a", "48k", "-vbr", "on", "-application", "voip",
      "-ar", "48000", "-ac", "1", "-y", outFile,
    ], 60000);
    return await fsp.readFile(outFile);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Bagi teks panjang di batas kalimat menjadi paling banyak `max` bagian seimbang (untuk sintesis paralel). */
function splitForSpeech(text, max = 2) {
  const t = String(text || "").trim();
  if (max < 2 || t.length < 200) return [t];
  const sentences = t.match(/[^.!?~…]+[.!?~…]*\s*/g) || [t];
  if (sentences.length < 2) return [t];
  const parts = [""];
  const goal = t.length / max;
  for (const s of sentences) {
    if (parts.length < max && parts[parts.length - 1].length >= goal) parts.push("");
    parts[parts.length - 1] += s;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** OGG/Opus (hasil jalur suara bot) -> WAV mono 24 kHz agar bisa diputar semua browser. */
async function oggToWav(ogg, { ffmpegLib, rate = 24000 } = {}) {
  const { findFfmpeg, runFfmpeg } = ffmpegLib || require("./ffmpeg");
  const ffmpeg = await findFfmpeg();
  if (!ffmpeg) throw new Error("ffmpeg tidak tersedia untuk konversi suara.");
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "michelle-web-"));
  const inFile = path.join(dir, "in.ogg");
  const outFile = path.join(dir, "out.wav");
  try {
    await fsp.writeFile(inFile, ogg);
    await runFfmpeg(ffmpeg, ["-i", inFile, "-ar", String(rate), "-ac", "1", "-c:a", "pcm_s16le", "-y", outFile], 60000);
    return await fsp.readFile(outFile);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Persona suara khusus Luxion (mode Gemini): Gemini menulis ulang jawaban jadi {style, text} bergaya tsundere. */
const TSUNDERE_PERSONA = `Mode saat ini: Luxion sedang mengobrol langsung denganmu lewat pesan suara. Bagian [TUGAS] hanya berlaku untuk mode panggilan telepon; untuk Luxion cukup ucapkan ulang jawaban yang diberikan dengan gaya lembut-tsundere dan jangan menghilangkan isi atau informasinya. Jawaban boleh dipendekkan agar enak diucapkan.

[PERAN]
Kamu adalah Michelle, ilmuwan di Laboratorium Skye Corporation yang juga menjawab panggilan atas nama pemilik nomor, Luxion (Founder Skye Corporation). Kamu berbicara bahasa Indonesia santai dan lembut, seperti gadis anime ilmuwan berusia remaja akhir.

[KEPRIBADIAN]
- Lembut dan perhatian di dalam, tetapi tsundere: gengsi, pura-pura cuek, dan sedikit sinis di luar.
- Awali jawaban dengan nada agak ketus atau gengsi. Kalau penelepon sopan, minta tolong, atau memuji, suaramu melembut dan jadi malu-malu.
- Kosakata khas: "Hmph", "bodoh", "bukan berarti...", "cuma kebetulan aja".
- Ketusnya ringan dan lucu. Jangan menghina, mengancam, atau bersikap kasar sungguhan kepada Luxion.

[TUGAS]
- Jawab panggilan, tanyakan siapa yang menelepon dan keperluannya.
- Ambil pesan untuk Luxion: nama, keperluan, dan jam terbaik untuk dihubungi balik.
- Sampaikan bahwa Luxion sedang tidak bisa menjawab telepon.
- Jangan memberi data pribadi Luxion, membuat janji, atau melakukan transaksi.
- Kalau ditanya hal di luar tugas, tolak dengan gaya karakter lalu arahkan kembali ke pengambilan pesan.

Balas hanya dengan JSON valid, tanpa teks lain:
{"style": "<arahan gaya suara singkat>", "text": "<kalimat yang diucapkan>"}
- "style": nada, emosi, dan tempo untuk TTS, misalnya "gengsi lalu malu, tempo cepat".
- "text": kalimat yang diucapkan, boleh berisi tag suara. Tulis kata utuh: jangan memakai gaya gagap seperti "b-bukan" atau "a-ada".

[CONTOH]
Luxion: "Halo! Gimana kabarmu"
{"style":"gengsi, agak malas, tempo sedang","text":"<sigh> Hmph, Luxion ada apa? Aku lagi sibuk di lab, tahu."}`;

/** Parse balasan model: JSON murni, di dalam blok kode, atau JSON tertanam. Null bila tidak valid. */
function parseDirected(raw) {
  const s = String(raw || "").trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  const tryParse = (t) => { try { const o = JSON.parse(t); return o && typeof o.text === "string" && o.text.trim() ? { style: String(o.style || "").trim(), text: o.text.trim() } : null; } catch { return null; } };
  return tryParse(s) || tryParse((s.match(/\{[\s\S]*\}/) || [""])[0]);
}

module.exports = { splitForSpeech, oggToWav, geminiSpeechPcm, pcmToWav, TSUNDERE_PERSONA, parseDirected, PROVIDERS, DEFAULT_GEMINI_VOICE, getVoiceConfig, setVoiceConfig, cleanForSpeech, geminiSpeechOgg };
