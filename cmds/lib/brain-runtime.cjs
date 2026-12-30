const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const CONFIG_PATH = path.resolve(__dirname, "../../database/brain.json");
const BRAINS = Object.freeze({
  1: { name: "Gemini 4.0", provider: "gemini" },
  2: { name: "Nemotron 3.5 Super VL", provider: "nvidia", model: "nvidia/nemotron-3.5-super-vl-120b-a12b" },
  3: { name: "Kimi K3.1 Pro", provider: "nvidia", model: "moonshotai/kimi-k3.1-pro" },
  4: { name: "Mistral Large 4 1T", provider: "nvidia", model: "mistralai/mistral-large-4-1t-a52b" },
  5: { name: "MiniMax M3.1 Flash", provider: "nvidia", model: "minimaxai/minimax-m3.1-flash" },
});

function getBrain() {
  try {
    const value = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    return BRAINS[value.brain] ? Number(value.brain) : 1;
  } catch {
    return 1;
  }
}

function setBrain(brain) {
  const id = Number(brain);
  if (!BRAINS[id]) throw new Error("Pilihan brain tidak valid.");
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  const temp = `${CONFIG_PATH}.tmp`;
  fs.writeFileSync(temp, JSON.stringify({ brain: id }, null, 2));
  fs.renameSync(temp, CONFIG_PATH);
  return id;
}

function getApiKey() {
  return String(process.env.NVIDIA_API_KEY || process.env["NVDIA-API"] || process.env.NVDIA_API || "").trim();
}

function isLuxion(number) {
  const raw = String(number || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.endsWith("6285243751428")) return true;
  // Facebook id Luxion
  if (["61596933914431", "61597627022896", "61597636989289"].includes(digits)) return true;
  return false;
}

async function videoFrames(inlineData) {
  const mimeType = String(inlineData.mimeType || "video/mp4").toLowerCase().split(";")[0];
  const extension = mimeType.includes("webm") ? "webm" : mimeType.includes("quicktime") ? "mov" : "mp4";
  const buffer = Buffer.from(inlineData.data, "base64");
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "supaniga-video-"));
  const input = path.join(dir, `input.${extension}`);
  const pattern = path.join(dir, "frame-%02d.jpg");
  try {
    await fsp.writeFile(input, buffer);
    const { findFfmpeg, runFfmpeg } = require("./ffmpeg");
    const ffmpeg = await findFfmpeg();
    if (!ffmpeg) throw new Error("ffmpeg tidak tersedia untuk membaca video.");
    await runFfmpeg(ffmpeg, ["-i", input, "-vf", "fps=1,scale=768:-2", "-frames:v", "8", "-q:v", "5", pattern], 90000);
    const files = (await fsp.readdir(dir)).filter((name) => /^frame-\d+\.jpg$/.test(name)).sort().slice(0, 8);
    if (!files.length) throw new Error("Video tidak menghasilkan frame yang dapat dibaca.");
    return await Promise.all(files.map(async (name) => ({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${(await fsp.readFile(path.join(dir, name))).toString("base64")}` },
    })));
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function toOpenAIMessages(body) {
  const messages = [];
  const system = (body.systemInstruction?.parts || []).map((part) => part.text || "").join("\n").trim();
  if (system) messages.push({ role: "system", content: system });
  // Gemini function responses only contain the function name. Keep IDs in order
  // so repeated calls to the same function in a loop map to their own response.
  const toolIds = new Map();
  let callIndex = 0;

  for (const item of body.contents || []) {
    const role = item.role === "model" ? "assistant" : "user";
    const parts = item.parts || [];
    const toolResponses = parts.filter((part) => part.functionResponse);
    if (toolResponses.length) {
      for (const part of toolResponses) {
        const ids = toolIds.get(part.functionResponse.name);
        const callId = ids?.shift();
        if (callId) messages.push({ role: "tool", tool_call_id: callId, content: JSON.stringify(part.functionResponse.response || {}) });
      }
      continue;
    }

    const functionCalls = parts.filter((part) => part.functionCall);
    const text = parts.filter((part) => typeof part.text === "string").map((part) => part.text).join("\n");
    if (functionCalls.length && role === "assistant") {
      const tool_calls = functionCalls.map((part) => {
        const id = `call_${++callIndex}`;
        const name = part.functionCall.name;
        const ids = toolIds.get(name) || [];
        ids.push(id);
        toolIds.set(name, ids);
        return { id, type: "function", function: { name, arguments: JSON.stringify(part.functionCall.args || {}) } };
      });
      messages.push({ role: "assistant", ...(text ? { content: text } : { content: null }), tool_calls });
      continue;
    }

    const content = [];
    for (const part of parts) {
      if (typeof part.text === "string") content.push({ type: "text", text: part.text });
      if (!part.inlineData?.data) continue;
      const mimeType = String(part.inlineData.mimeType || "").toLowerCase().split(";")[0];
      if (mimeType.startsWith("image/")) {
        if (mimeType === "image/webp" || mimeType === "image/gif") {
          try {
            const sharp = require("sharp");
            const jpeg = await sharp(Buffer.from(part.inlineData.data, "base64"), { failOn: "none", pages: 1 })
              .rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
            content.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpeg.toString("base64")}` } });
            continue;
          } catch (error) {
            console.warn(`[michelle] Gagal mengonversi sticker/gambar: ${error.message}`);
          }
        }
        content.push({ type: "image_url", image_url: { url: `data:${mimeType};base64,${part.inlineData.data}` } });
      } else if (mimeType.startsWith("video/")) {
        content.push({ type: "text", text: "Frame video berikut ditampilkan berurutan dari awal hingga akhir:" });
        content.push(...await videoFrames(part.inlineData));
      }
    }
    if (content.length) messages.push({ role, content: content.length === 1 && content[0].type === "text" ? content[0].text : content });
  }
  return messages;
}

function toGeminiResponse(result) {
  const choice = result.choices?.[0]?.message || {};
  const parts = [];
  if (typeof choice.content === "string" && choice.content) parts.push({ text: choice.content });
  for (const call of choice.tool_calls || []) {
    if (call.type !== "function" || !call.function?.name) continue;
    let args = {};
    try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* use empty args */ }
    parts.push({ functionCall: { name: call.function.name, args } });
  }
  return { candidates: [{ content: { role: "model", parts }, finishReason: choice.finish_reason || "STOP" }] };
}

const originalFetch = globalThis.__supanigaOriginalFetch || (globalThis.__supanigaOriginalFetch = globalThis.fetch.bind(globalThis));
if (!globalThis.__supanigaBrainFetchInstalled) {
  globalThis.__supanigaBrainFetchInstalled = true;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url;
    if (!String(url || "").includes("generativelanguage.googleapis.com") || getBrain() === 1) return originalFetch(input, init);

    const brain = BRAINS[getBrain()];
    const apiKey = getApiKey();
    if (!apiKey) return new Response(JSON.stringify({ error: { message: "NVIDIA API belum dikonfigurasi. Atur NVIDIA_API_KEY pada environment hosting." } }), {
      status: 503, headers: { "content-type": "application/json" },
    });

    try {
      const body = JSON.parse(init.body || "{}");
      const tools = (body.tools || []).flatMap((group) => (group.functionDeclarations || []).map((fn) => ({
        type: "function", function: { name: fn.name, description: fn.description || "", parameters: fn.parameters || { type: "object", properties: {} } },
      })));
      const generation = body.generationConfig || {};
      const payload = {
        model: brain.model,
        messages: await toOpenAIMessages(body),
        max_tokens: generation.maxOutputTokens || 1200,
        temperature: generation.temperature ?? 0.8,
        top_p: generation.topP ?? 0.95,
        reasoning_effort: "high",
        parallel_tool_calls: true,
        stream: false,
        ...(tools.length ? { tools, tool_choice: "auto" } : {}),
        ...(brain.model.startsWith("nvidia/") ? { chat_template_kwargs: { enable_thinking: true } } : {}),
      };

      let response;
      let data = {};
      const maxAttempts = 4;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        response = await originalFetch("https://integrate.api.nvidia.com/v1/chat/completions", {
          method: "POST",
          headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(120000),
        });
        data = await response.json().catch(() => ({}));
        const overloaded = /temporarily overloaded|overloaded|try again/i.test(String(data.error?.message || data.message || ""));
        const retryable = [408, 425, 429, 500, 502, 503, 504].includes(response.status) || overloaded;
        if (response.ok || !retryable || attempt === maxAttempts - 1) break;
        const delay = Math.min(8000, 1000 * (2 ** attempt)) + Math.floor(Math.random() * 400);
        console.warn(`[michelle] ${brain.name} sementara sibuk (HTTP ${response.status}); mencoba lagi ${attempt + 2}/${maxAttempts} dalam ${delay}ms.`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      const adapted = response.ok ? toGeminiResponse(data) : { error: { message: data.error?.message || data.message || `NVIDIA API HTTP ${response.status}` } };
      return new Response(JSON.stringify(adapted), { status: response.status, headers: { "content-type": "application/json" } });
    } catch (error) {
      return new Response(JSON.stringify({ error: { message: error.message || String(error) } }), {
        status: 502, headers: { "content-type": "application/json" },
      });
    }
  };
}

if (![process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3, process.env.GEMINI_API_KEY_4, process.env.GEMINI_API_KEY_5].some((key) => String(key || "").trim())) {
  process.env.GEMINI_API_KEY = "__supaniga_provider_bridge__";
}

module.exports = { BRAINS, getBrain, setBrain, getApiKey, isLuxion };
