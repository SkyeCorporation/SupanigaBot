/**
 * .imagen — generate gambar via Imagine Worker (Bearer IMAGINE_WORKER_SECRET).
 * Task command: task aktif sampai gambar terkirim / error / .cancel
 * models:1 … models:5 di prompt.
 */

const MODELS = {
  1: {
    id: "flux-1-schnell",
    label: "Flux Schnell",
    // Skema resmi: prompt + steps (1-8) saja. TIDAK menerima seed.
    params: { steps: "4" },
    seed: false,
  },
  2: {
    id: "lucid-origin",
    label: "Lucid Origin",
    params: { width: "1024", height: "1024", guidance: "4.5", num_steps: "25" },
    seed: true,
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
    seed: true,
  },
  4: {
    id: "sdxl-lightning",
    label: "SDXL Lightning",
    params: {
      width: "1024",
      height: "1024",
      num_steps: "4",
      negative_prompt: "blur, watermark, low quality",
    },
    seed: true,
  },
  5: {
    id: "sd-xl-base",
    label: "SDXL Base",
    params: { width: "1024", height: "1024", num_steps: "20", guidance: "7.5" },
    seed: true,
  },
};

function clean(text, max = 200) {
  return String(text || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
}

function parsePrompt(raw) {
  let text = String(raw || "").trim();
  let modelKey = 1;
  const m = text.match(/\bmodels?\s*:\s*(\d+)\b/i);
  if (m) {
    modelKey = Number(m[1]);
    text = text.replace(m[0], "").replace(/\s+/g, " ").trim();
  }
  if (!MODELS[modelKey]) {
    return { error: `Model models:${modelKey} tidak ada. Pilih 1–5.` };
  }
  return { prompt: text, modelKey, model: MODELS[modelKey] };
}

/** Encode query seperti curl --data-urlencode: spasi = %20 (bukan +). */
function buildQuery(params) {
  const parts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") continue;
    const raw = String(value).replace(/\s+/g, " ").trim();
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(raw)}`);
  }
  return parts.join("&");
}

async function fetchImage(prompt, model) {
  const base = String(process.env.IMAGINE_WORKER_URL || process.env.IMAGINE_BASE || "")
    .trim()
    .replace(/\/+$/, "");
  const secret = String(
    process.env.IMAGINE_WORKER_SECRET || process.env.IMAGINE_SECRET || "",
  ).trim();

  if (!base) {
    throw new Error("IMAGINE_WORKER_URL belum di-set (URL worker, contoh https://xxx.workers.dev).");
  }
  if (!secret) {
    throw new Error("IMAGINE_WORKER_SECRET belum di-set.");
  }

  const cleanPrompt = String(prompt || "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const params = { prompt: cleanPrompt, model: model.id, ...(model.params || {}) };
  // Hanya kirim seed ke model yang skemanya memang menerima seed.
  if (model.seed) params.seed = String(Math.floor(Math.random() * 1e9));

  const url = `${base}/?${buildQuery(params)}`;
  const headers = {
    Authorization: `Bearer ${secret}`,
    Accept: "image/*,application/octet-stream,*/*",
  };

  const attempt = () =>
    fetch(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(180000),
      redirect: "follow",
    });

  let response = await attempt();

  // 502 deterministik — jangan retry. 429/503/504 boleh retry sekali.
  if ([429, 503, 504].includes(response.status)) {
    await new Promise((r) => setTimeout(r, 2000));
    response = await attempt();
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    throw new Error(`Worker HTTP ${response.status}: ${errBody.slice(0, 300)}`);
  }

  const ctype = String(response.headers.get("content-type") || "").toLowerCase();
  const buffer = Buffer.from(await response.arrayBuffer());

  if (ctype.includes("json") || ctype.startsWith("text/")) {
    throw new Error(`Worker mengembalikan non-gambar: ${buffer.toString("utf8").slice(0, 300)}`);
  }
  if (buffer.length < 500) {
    throw new Error(`Respons worker terlalu kecil (${buffer.length} byte).`);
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

    const parsed = parsePrompt(raw);
    if (parsed.error) return api.reply(`❌ ${parsed.error}`);

    const { prompt, modelKey, model } = parsed;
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

    try {
      const buffer = await fetchImage(prompt, model);
      await api.sendMessage({
        image: buffer,
        caption:
          `*Imagen · ${model.label}*\n` +
          `models:${modelKey} · \`${model.id}\`\n` +
          `_${clean(prompt, 140)}_`,
      });
    } catch (error) {
      const msg = String(error?.message || error).slice(0, 300);
      await api.reply(`❌ Imagen gagal: ${msg}`).catch(() => {});
    } finally {
      try {
        await usersData.clearTask(event.senderNumber);
      } catch {
        /* ignore */
      }
    }
  },
};
