module.exports = {
 config: {
 name: "mc",
 cooldown: 10,
 description: "Melihat status server Minecraft SkyeCorp",
 category: "Umum",
 price: 0,
 role: 0,
 },
 async onStart({ api }) {
 const mc = await import("../core/minecraft.js");
 const st = await mc.serverStatus();
 return api.reply(mc.statusText(st));
 },
};
