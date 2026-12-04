const fs = require("node:fs");
const path = require("node:path");

const CONFIG_PATH = path.resolve(__dirname, "../../database/brain.json");
const BRAINS = Object.freeze({
  1: { name: "Gemini 4.0", provider: "gemini" },
  2: { name: "Nemotron 3.5 Super VL", provider: "nvidia", model: "nvidia/nemotron-3.5-super-vl-120b-a12b" },
  3: { name: "Kimi K3.1 Pro", provider: "nvidia", model: "moonshotai/kimi-k3.1-pro" },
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
  return String(number || "").replace(/\D/g, "").endsWith("6285243751428");
}

function toOpenAIMessages(body) {
  const messages = [];
  const system = (body.systemInstruction?.parts || []).map((part) => part.text || "").join("\n").trim();
  if (system) messages.push({ role: "system", content: system });
  const toolIds = new Map();
  let callIndex = 0;

  for (const item of body.contents || []) {
    const role = item.role === "model" ? "assistant" : "user";
    const parts = item.parts || [];
    const toolResponses = parts.filter((part) => part.functionResponse);
    if (toolResponses.length) {
      for (const part of toolResponses) {
        const name = part.functionResponse.name;
        const callId = toolIds.get(name);
        if (callId) messages.push({ role: "tool", tool_call_id: callId, content: JSON.stringify(part.functionResponse.response || {}) });
      }
      continue;
    }

    const functionCalls = parts.filter((part) => part.functionCall);
    const text = parts.filter((part) => typeof part.text === "string").map((part) => part.text).join("\n");
    if (functionCalls.length && role === "assistant") {
      const tool_calls = functionCalls.map((part) => {
        const id = `call_${++callIndex}`;
        toolIds.set(part.functionCall.name, id);
        return { id, type: "function", function: { name: part.functionCall.name, arguments: JSON.stringify(part.functionCall.args || {}) } };
      });
      messages.push({ role: "assistant", ...(text ? { content: text } : { content: null }), tool_calls });
      continue;
    }

    const content = [];
    for (const part of parts) {
      if (typeof part.text === "string") content.push({ type: "text", text: part.text });
      if (part.inlineData?.data && String(part.inlineData.mimeType || "").startsWith("image/")) {
        content.push({ type: "image_url", image_url: { url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}` } });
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

const originalFetch = globalThis.fetch.bind(globalThis);
if (!globalThis.__supanigaBrainFetchInstalled) {
  globalThis.__supanigaBrainFetchInstalled = true;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url;
    if (!String(url || "").includes("generativelanguage.googleapis.com") || getBrain() === 1) {
      return originalFetch(input, init);
    }

    const brain = BRAINS[getBrain()];
    const apiKey = getApiKey();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: { message: "NVIDIA API belum dikonfigurasi. Atur NVIDIA_API_KEY pada environment hosting." } }), {
        status: 503, headers: { "content-type": "application/json" },
      });
    }

    try {
      const body = JSON.parse(init.body || "{}");
      const tools = (body.tools || []).flatMap((group) => (group.functionDeclarations || []).map((fn) => ({
        type: "function", function: { name: fn.name, description: fn.description || "", parameters: fn.parameters || { type: "object", properties: {} } },
      })));
      const generation = body.generationConfig || {};
      const payload = {
        model: brain.model,
        messages: toOpenAIMessages(body),
        max_tokens: generation.maxOutputTokens || 1200,
        temperature: generation.temperature ?? 0.8,
        top_p: generation.topP ?? 0.95,
        reasoning_effort: "high",
        parallel_tool_calls: true,
        stream: false,
        ...(tools.length ? { tools, tool_choice: "auto" } : {}),
        ...(brain.model.startsWith("nvidia/") ? { chat_template_kwargs: { enable_thinking: true } } : {}),
      };
      const response = await originalFetch("https://integrate.api.nvidia.com/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(120000),
      });
      const data = await response.json().catch(() => ({}));
      const adapted = response.ok ? toGeminiResponse(data) : { error: { message: data.error?.message || data.message || `NVIDIA API HTTP ${response.status}` } };
      return new Response(JSON.stringify(adapted), { status: response.status, headers: { "content-type": "application/json" } });
    } catch (error) {
      return new Response(JSON.stringify({ error: { message: error.message || String(error) } }), {
        status: 502, headers: { "content-type": "application/json" },
      });
    }
  };
}

// The existing Esdeath command checks for a Gemini key before calling fetch.
// This placeholder is only used to pass that guard; the bridge never sends it to NVIDIA.
if (![process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].some((key) => String(key || "").trim())) {
  process.env.GEMINI_API_KEY = "__supaniga_provider_bridge__";
}

module.exports = { BRAINS, getBrain, setBrain, getApiKey, isLuxion };
