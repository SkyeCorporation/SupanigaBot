module.exports = {
 config: {
 name: "backup",
 cooldown: 30,
 description: "Salin cmds, database, dan expressionAI ke folder Backup",
 usage: "backup",
 category: "Admin",
 price: 0,
 role: 3,
 },
 async onStart({ api }) {
 const { runBackup, mb } = await import("../core/backup.js");
 const { getDb } = await import("../core/database.js");
 const { exportSnapshot } = await import("../core/dbTransfer.js");
 await api.reply("Membuat backup...");
 try {
 const r = await runBackup({
 snapshot: async (dest) => {
 const tmp = await exportSnapshot(getDb);
 try { require("node:fs").copyFileSync(tmp, dest); } finally { require("node:fs").rmSync(tmp, { force: true }); }
 },
 });
 return api.reply([
 "*Backup selesai*",
 `Folder: Backup/`,
 `- cmds: ${r.parts.cmds} file`,
 `- database: ${r.parts.database} file`,
 `- expressionAI: ${r.parts.expressionAI} file`,
 `Total: ${r.files} file, ${mb(r.bytes)}`,
 ].join("\n"));
 } catch (error) {
 return api.reply(`Backup gagal: ${String(error.message || error).slice(0, 160)}`);
 }
 },
};
