const runtime = require("./lib/brain-runtime.cjs");

function brainDescription(id) {
  const brain = runtime.BRAINS[id];
  if (id === 1) {
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    return `${brain.name} (model aktif: ${model})`;
  }
  return `${brain.name} (${brain.model})`;
}

module.exports = {
  config: {
    name: "brain",
    cooldown: 3,
    description: "Atur dan cek model AI Esdeath (khusus Luxion)",
    usage: "brain change <1-5> | brain list | brain cek",
    category: "Admin",
    price: 0,
    role: 3,
  },
  async onStart({ api, args, event, prefix }) {
    if (!runtime.isLuxion(event.senderNumber)) return api.reply("⛔ Pengaturan brain hanya dapat digunakan oleh Luxion.");
    const action = String(args[0] || "").toLowerCase();
    const brainIds = Object.keys(runtime.BRAINS).map(Number).sort((a, b) => a - b);
    if (action === "list") {
      const rows = brainIds.map((id) => `${id}. ${brainDescription(id)}`);
      return api.reply([
        "🧠 *Daftar brain Esdeath*",
        ...rows,
        "Semua brain menggunakan reasoning effort *high*.",
        `Pilih dengan: ${prefix}brain change <1-${brainIds.length}>`,
      ].join("\n"));
    }
    if (["cek", "check"].includes(action)) {
      const id = runtime.getBrain();
      return api.reply(`🧠 Brain aktif: *${id}. ${brainDescription(id)}*\nReasoning effort: *high*`);
    }
    if (action === "change") {
      const id = Number(args[1]);
      if (!runtime.BRAINS[id]) return api.reply(`Pilihan tidak valid. Gunakan ${prefix}brain list.`);
      if (id !== 1 && !runtime.getApiKey()) return api.reply("NVIDIA API key belum tersedia. Atur NVIDIA_API_KEY pada environment hosting terlebih dahulu.");
      runtime.setBrain(id);
      return api.reply(`✅ Brain Esdeath diubah ke *${id}. ${brainDescription(id)}*.\nReasoning effort: *high*`);
    }
    return api.reply(`Gunakan:\n• ${prefix}brain list\n• ${prefix}brain cek\n• ${prefix}brain change <1-${brainIds.length}>`);
  },
};
