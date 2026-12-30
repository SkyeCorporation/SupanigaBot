const runtime = require("./lib/brain-runtime.cjs");

module.exports = {
 config: {
 name: "amagi",
 cooldown: 3,
 description: "Amagi AI, alat perbaikan bot (khusus Luxion)",
 usage: "amagi list | amagi cek | amagi ganti <id> | amagi <perintah>",
 category: "Admin",
 price: 0,
 role: 3,
 },
 async onStart({ api, args, event, prefix }) {
 if (!runtime.isLuxion(event.senderNumber)) return api.reply("Amagi AI hanya dapat digunakan oleh Luxion.");
 const amagi = await import("../core/amagi.js");
 const action = String(args[0] || "").toLowerCase();
 if (!action) return api.reply(`Gunakan:\n- ${prefix}amagi list\n- ${prefix}amagi cek\n- ${prefix}amagi ganti <id>\n- ${prefix}amagi <perintah perbaikan>`);
 if (action === "list") return api.reply(amagi.statusText(await amagi.status()));
 if (action === "cek") return api.reply(amagi.statusText(await amagi.status({ live: true })));
 if (action === "ganti") {
 try {
 amagi.setBrain(args[1]);
 return api.reply(`Brain Amagi diubah.\n${amagi.statusText(await amagi.status())}`);
 } catch (e) {
 return api.reply(e.message);
 }
 }
 const r = await amagi.runCommand(args.join(" "), { isLuxion: true });
 return api.reply(r.ok ? `*Amagi AI*\n${r.ringkasan}` : r.error);
 },
};
