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
      // Grup: jawab Nyaaw.. di grup, kirim Meow.. ke chat pribadi, lalu laporkan tujuan dan hasil API (untuk diagnosis).
      const { target: dm, source } = await grp.dmTargetInfo(usersData, event.senderNumber, event);
      if (event.isGroup) await api.sendMessage("Nyaaw..");
      try {
        const info = await api.sendMessage("Meow..", dm);
        const got = info && typeof info === "object" ? ` Balasan API: threadID=${info.threadID ?? "-"}, messageID=${info.messageID ?? "-"}.` : "";
        console.log(`[nya] DM ke ${dm} (${source}) terkirim.${got}`);
        if (event.isGroup) await api.reply(`Tes DM: Meow.. dikirim ke ${dm} (${source}).${got}\nBila tidak masuk, cek folder Permintaan Pesan atau Spam di Messenger, dan kirim pesan pribadi ke bot sekali supaya thread DM tercatat.`).catch(() => {});
      } catch (e) {
        console.warn(`[nya] kirim DM (${dm}) gagal: ${e?.message || e}`);
        await api.reply(grp.dmFailText("pesan", e, `${dm}, ${source}`)).catch(() => {});
      }
      return;
    }
    await api.sendMessage(`Nyaaw..`);
  },
};
