/**
 * .imagen — generate gambar via Imagine Worker (Bearer IMAGINE_WORKER_SECRET).
 * Task command: task aktif sampai gambar terkirim / error / .cancel
 * models:1 … models:5 di prompt.
 */
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");

const WORK_DIR = path.join(__dirname, "..", "tmp", "imagen");
try {
  fs.mkdirSync(WORK_DIR, { recursive: true });
} catch {}

const MODELS = {
  1: {
    id: "flux-1-schnell",
    label: "Flux Schnell",
    params: { steps: "4" },
  },
  2: {
    id: "lucid-origin",
    label: "Lucid Origin",
    params: { width: "1024", height: "1024", guidance: "4.5", num_steps: "25" },
  },
  3: {
    id: "phoenix-1.0",
    label: "Phoenix 1.0",
    params: {
      width: "1024",
      height: "1024",
      num_steps: "30",
      guidance: "2",
      negative_prompt: "blur, distorsi, watermark, low quality",
    },
  },
  4: {
    id: "sdxl-lightning",
    label: "SDXL Lightning",
    params: { width: "1024", height: "1024", num_steps: "4" },
  },
  5: {
    id: "sd-xl-base",
    label: "SDXL Base",
    params: { width: "1024", height: "1024", num_steps: "20", guidance: "7.5" },
  },
};

function clean(text, max = 200) {
  return String(text || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
}

function parsePrompt(raw) {
  let text = String(raw || "").trim();
  let modelKey = 1;
  const m = text.match(/\bmodels?\s*:\s*(\d)\b/i);
  if (m) {
    modelKey = Number(m[1]);
    text = text.replace(/\bmodels?\s*:\s*\d\b/i, "").trim();
  }
  if (!MODELS[modelKey]) modelKey = 1;
  return { prompt: text, modelKey, model: MODELS[modelKey] };
}

/** Encode query seperti curl --data-urlencode: spasi = %20 (bukan +). */
function buildQuery(params) {
  const parts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") continue;
    // Normalisasi spasi / newline di nilai, lalu encode penuh
    const raw = String(value).replace(/[\r\n\t]+/g, " ").replace(/ +/g, " ").trim();
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(raw)}`);
  }
  return parts.join("&");
}

async function fetchImage(prompt, model) {
  const base = String(
    process.env.IMAGINE_WORKER_URL || process.env.IMAGINE_BASE || "",
  )
    .trim()
    .replace(/\/$/, "");
  const secret = String(
    process.env.IMAGINE_WORKER_SECRET || process.env.IMAGINE_SECRET || "SKYECORP-LUXION",
  ).trim();
  if (!base) {
    throw new Error(
      "IMAGINE_WORKER_URL belum di-set (URL worker, contoh https://xxx.workers.dev).",
    );
  }

  // Prompt bersih: spasi tunggal, tanpa karakter kontrol
  const cleanPrompt = String(prompt || "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ +/g, " ")
    .trim();

  const params = {
    prompt: cleanPrompt,
    model: model.id,
    ...(model.params || {}),
  };
  if (!params.seed) params.seed = String(Math.floor(Math.random() * 1e9));

  const query = buildQuery(params);
  // Hindari // ganda; path boleh kosong di root worker
  const url = `${base}/${query ? `?${query}` : ""}`.replace(/([^:])\/\//g, "$1/");

  const headers = {
    Authorization: `Bearer ${secret}`,
    Accept: "image/*,application/octet-stream,*/*",
  };

  let response = await fetch(url, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(120000),
    redirect: "follow",
  });

  // 502/503 kadang transient — sekali retry singkat
  if (response.status === 502 || response.status === 503) {
    await new Promise((r) => setTimeout(r, 1500));
    response = await fetch(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(120000),
      redirect: "follow",
    });
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    throw new Error(`Worker HTTP ${response.status}: ${errBody.slice(0, 180)}`);
  }

  const ctype = String(response.headers.get("content-type") || "");
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 500) {
    throw new Error("Respons worker terlalu kecil / bukan gambar.");
  }
  if (ctype.includes("json") || ctype.includes("text/plain") || ctype.includes("text/html")) {
    throw new Error(`Worker mengembalikan non-gambar: ${buffer.toString("utf8").slice(0, 180)}`);
  }
  return buffer;
}

module.exports = {
  config: {
    name: "imagen",
    aliases: ["imggen", "imagineai"],
    cooldown: 35,
    description: "Generate gambar AI (Imagine Worker). Pilih model: models:1 … models:5",
    usage:
      "imagen <prompt> [models:1-5]\n" +
      "1 flux-schnell · 2 lucid-origin · 3 phoenix · 4 sdxl-lightning · 5 sd-xl-base",
    category: "AI",
    price: 5.5,
    role: 0,
    task: "Generate Imagen",
  },

  async onStart({ api, args, event, usersData, prefix }) {
    const raw = args.join(" ").trim();
    if (!raw) {
      return api.reply(
        [
          `*${prefix}imagen* <prompt> [models:N]`,
          "",
          "models:1 flux-1-schnell (default, cepat)",
          "models:2 lucid-origin",
          "models:3 phoenix-1.0",
          "models:4 sdxl-lightning",
          "models:5 sd-xl-base",
          "",
          `Contoh: ${prefix}imagen kucing bersayap models:1`,
          `Harga: 5,5 · Cooldown 35 dtk (admin bebas cooldown, tetap 1 task)`,
          `Batalkan antrean: ${prefix}cancel`,
        ].join("\n"),
      );
    }

    const { prompt, modelKey, model } = parsePrompt(raw);
    if (!prompt || prompt.length < 2) {
      return api.reply("Prompt kosong setelah memparse models:N.");
    }
    if (prompt.length > 500) {
      return api.reply("Prompt maksimal 500 karakter.");
    }

    await api.reply(
      `🎨 *Imagen* · ${model.label} (models:${modelKey})\n` +
        `Prompt: _${clean(prompt, 100)}_\n` +
        `Sedang generate… (task aktif — ${prefix}cancel untuk batal)`,
    );

    const filePath = path.join(WORK_DIR, `img_${Date.now()}.jpg`);
    try {
      const buffer = await fetchImage(prompt, model);
      await fsp.writeFile(filePath, buffer);
      await api.sendMessage({
        image: buffer,
        caption:
          `*Imagen · ${model.label}*\n` +
          `models:${modelKey} · \`${model.id}\`\n` +
          `_${clean(prompt, 140)}_`,
      });
      try {
        await usersData.clearTask(event.senderNumber);
      } catch {
        /* ignore */
      }
    } catch (error) {
      const msg = String(error?.message || error).slice(0, 300);
      await api.reply(`❌ Imagen gagal: ${msg}`).catch(() => {});
      try {
        await usersData.clearTask(event.senderNumber);
      } catch {
        /* ignore */
      }
    } finally {
      await fsp.unlink(filePath).catch(() => {});
    }
  },
};
