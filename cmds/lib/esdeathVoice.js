/**
 * Pilihan suara Esdeath (TTS): "openrouter" (bawaan: HeyGen voice Noelle) atau "gemini" (voice Despina).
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
  const geminiVoice = String(st.geminiVoice || env.ESDEATH_GEMINI_VOICE || DEFAULT_GEMINI_VOICE).trim() || DEFAULT_GEMINI_VOICE;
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
function cleanForSpeech(text) {
  return String(text || "")
    .replace(/\*[^*]+\*/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
}

/** Gemini TTS -> OGG/Opus. keys: daftar API key Gemini (bergiliran bila error). */
async function geminiSpeechOgg(text, { keys, voice = DEFAULT_GEMINI_VOICE, fetchImpl = fetch, ffmpegLib } = {}) {
  const input = cleanForSpeech(text);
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

  const { findFfmpeg, runFfmpeg } = ffmpegLib || require("./ffmpeg");
  const ffmpeg = await findFfmpeg();
  if (!ffmpeg) throw new Error("ffmpeg tidak tersedia untuk konversi suara.");
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "esdeath-gtts-"));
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

module.exports = { PROVIDERS, DEFAULT_GEMINI_VOICE, getVoiceConfig, setVoiceConfig, cleanForSpeech, geminiSpeechOgg };
