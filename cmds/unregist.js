module.exports = {
  config: {
    name: "unregist",
    aliases: ["ugr"],
    cooldown: 5,
    description: "Mencabut registrasi grup",
    category: "Admin Grup",
    price: 0,
    role: 2,
  },
  onStart: async function (ctx) {
    const { api, event, groupsData, user, role, utils } = ctx;
    if (!event.isGroup) return api.reply("Command ini hanya untuk grup.");
    const g = await groupsData.unregist(event.chatJid);
    try {
      const { notifyAllAdmins, formatGroupRegistration } = await import("../core/adminNotify.js");
      const roleName = utils?.ROLE_NAMES?.[role] || "Moderator/Admin";
      await notifyAllAdmins(
        formatGroupRegistration({
          groupName: g.groupName,
          groupId: g.groupID,
          role: roleName,
          adminNumber: event.senderNumber,
          adminName: user?.nama || event.senderName || "—",
          adminUserId: user?.userID,
          action: "unregist",
        }),
      );
    } catch (e) {
      console.warn("[unregist] notify:", e?.message || e);
    }
    await api.reply(`🚫 Registrasi grup *${g.groupName}* dicabut. Bot hanya merespon admin & moderator bot.`);
  },
};
