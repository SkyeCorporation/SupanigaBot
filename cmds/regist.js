module.exports = {
  config: {
    name: "regist",
    cooldown: 5,
    description: "Mendaftarkan grup ini agar bot dapat digunakan",
    category: "Admin Grup",
    price: 0,
    role: 2,
  },
  onStart: async function (ctx) {
    const { api, event, groupsData, user, role, utils } = ctx;
    if (!event.isGroup) return api.reply("Command ini hanya untuk grup.");
    const g = await groupsData.regist(event.chatJid);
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
          action: "regist",
        }),
      );
    } catch (e) {
      console.warn("[regist] notify:", e?.message || e);
    }
    await api.reply(`✅ Grup *${g.groupName}* (GID ${g.gid}) berhasil diregistrasi. Bot aktif untuk semua anggota.`);
  },
};
