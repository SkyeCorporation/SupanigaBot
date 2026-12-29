const grp = require("./lib/gameGroup");

module.exports = {
  config: {
    name: "nya",
    cooldown: 10,
    description: "Memeriksa kecepatan respons bot. Subcommand: dm (tes pengiriman ke chat pribadi)",
    usage: "nya | nya dm",
    category: "Umum",
    price: 0,
    role: 0,
  },
  onStart: async function ({ api, event, args, usersData }) {
    if (String(args?.[0] || "").toLowerCase() === "dm") {
      // Grup: jawab Nyaaw.. di grup, kirim Meow.. ke chat pribadi. Chat pribadi: cukup Meow..
      const dm = await grp.dmTarget(usersData, event.senderNumber, event);
      if (!event.isGroup) {
        try { return await api.sendMessage("Meow..", dm); }
        catch (e) { console.warn(`[nya] kirim DM (${dm}) gagal: ${e?.message || e}`); return api.reply(grp.dmFailText("pesan", e, dm)).catch(() => {}); }
      }
      await api.sendMessage("Nyaaw..");
      try {
        await api.sendMessage("Meow..", dm);
      } catch (e) {
        console.warn(`[nya] kirim DM (${dm}) gagal: ${e?.message || e}`);
        await api.reply(grp.dmFailText("pesan", e, dm)).catch(() => {});
      }
      return;
    }
    await api.sendMessage(`Nyaaw..`);
  },
};
