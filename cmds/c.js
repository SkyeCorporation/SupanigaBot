function botID(value) {
  if (!/^#?[1-9]\d*$/.test(value || "")) return null;
  const id = Number(value.replace("#", ""));
  return Number.isSafeInteger(id) ? id : null;
}

async function findGroup({ api, event, groupsData, prefix }, action, value) {
  if (value !== undefined) {
    const id = botID(value);
    if (!id) {
      await api.reply(`Gunakan: ${prefix}c ${action} <ID bot grup>`);
      return null;
    }
    const group = await groupsData.getByGid(id);
    if (!group) await api.reply(`Grup dengan GID ${id} tidak ditemukan.`);
    return group;
  }
  if (!event.isGroup) {
    await api.reply(`Di chat pribadi, sertakan ID bot grup: ${prefix}c ${action} <ID>`);
    return null;
  }
  return groupsData.get(event.chatJid);
}

async function renderGroupInfoImage(group) {
  const { svgToPng, esc, fontSafe, FONTS } = require("./lib/render");
  const W = 1100;
  const H = 720;
  const regist = group.status?.regist ? "REGISTERED" : "PENDING";
  const banned = group.status?.banned ? "BANNED" : "CLEAR";
  const registColor = group.status?.regist ? "#34d399" : "#fbbf24";
  const banColor = group.status?.banned ? "#f87171" : "#67e8f9";
  const name = fontSafe(group.groupName || "Unknown Group", 36, "Group");
  const gid = String(group.gid ?? "—");
  const gidFull = fontSafe(String(group.groupID || "—"), 48, "—");
  const created = fontSafe(String(group.createdAt || "—"), 28, "—");
  const reason = group.status?.bannedReason
    ? fontSafe(String(group.status.bannedReason), 40, "")
    : "";

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#020617"/>
      <stop offset="55%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#082f49"/>
    </linearGradient>
    <linearGradient id="neon" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#22d3ee"/>
      <stop offset="50%" stop-color="#a78bfa"/>
      <stop offset="100%" stop-color="#34d399"/>
    </linearGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="980" cy="80" r="160" fill="#22d3ee" opacity="0.07"/>
  <circle cx="120" cy="600" r="200" fill="#a78bfa" opacity="0.08"/>
  <rect x="36" y="36" width="${W - 72}" height="${H - 72}" rx="28" fill="#0b1224" stroke="url(#neon)" stroke-width="2" opacity="0.95"/>
  <text x="72" y="100" font-family="${FONTS.display}" font-size="22" fill="#67e8f9" letter-spacing="4">CARDINAL · GROUP INTEL</text>
  <text x="72" y="158" font-family="${FONTS.display}" font-weight="700" font-size="42" fill="#f8fafc">${esc(name)}</text>
  <rect x="72" y="180" width="220" height="4" rx="2" fill="url(#neon)" filter="url(#glow)"/>

  <rect x="72" y="220" width="440" height="120" rx="18" fill="#111827" stroke="#1e293b"/>
  <text x="96" y="258" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8">BOT GID</text>
  <text x="96" y="310" font-family="${FONTS.display}" font-weight="700" font-size="48" fill="#22d3ee">${esc(gid)}</text>

  <rect x="540" y="220" width="450" height="120" rx="18" fill="#111827" stroke="#1e293b"/>
  <text x="564" y="258" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8">STATUS</text>
  <text x="564" y="300" font-family="${FONTS.display}" font-weight="700" font-size="28" fill="${registColor}">${regist}</text>
  <text x="564" y="336" font-family="${FONTS.display}" font-weight="600" font-size="22" fill="${banColor}">SECURITY · ${banned}</text>

  <rect x="72" y="370" width="918" height="100" rx="18" fill="#0f172a" stroke="#1e293b"/>
  <text x="96" y="408" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8">GROUP ID / THREAD</text>
  <text x="96" y="448" font-family="${FONTS.mono}" font-size="20" fill="#e2e8f0">${esc(gidFull)}</text>

  <rect x="72" y="500" width="918" height="100" rx="18" fill="#0f172a" stroke="#1e293b"/>
  <text x="96" y="538" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8">CREATED</text>
  <text x="96" y="578" font-family="${FONTS.display}" font-size="24" fill="#cbd5e1">${esc(created)}</text>
  ${
    reason
      ? `<text x="520" y="578" font-family="${FONTS.mono}" font-size="16" fill="#fca5a5">BAN: ${esc(reason)}</text>`
      : ""
  }
  <text x="72" y="660" font-family="${FONTS.mono}" font-size="13" fill="#64748b">SUPANIGA · PENGUIN · LIVE INTEL CARD</text>
</svg>`;
  return svgToPng(svg);
}

async function renderUserInfoImage(user, roleLabel) {
  const { svgToPng, esc, fontSafe, FONTS } = require("./lib/render");
  const W = 1100;
  const H = 680;
  const name = fontSafe(user.nama || "Unknown", 32, "User");
  const nomor = fontSafe(String(user.nomor || "—"), 36, "—");
  const money = (Math.round((Number(user.money) || 0) * 100) / 100).toLocaleString("id-ID");
  const task = user.task ? fontSafe(String(user.task), 36, "—") : "— none —";
  const banned = user.status?.banned ? "BANNED" : "ACTIVE";
  const banColor = user.status?.banned ? "#f87171" : "#34d399";

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#020617"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <linearGradient id="neon" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#818cf8"/><stop offset="100%" stop-color="#22d3ee"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="36" y="36" width="${W - 72}" height="${H - 72}" rx="28" fill="#0b1020" stroke="url(#neon)" stroke-width="2"/>
  <text x="72" y="100" font-family="${FONTS.display}" font-size="20" fill="#a5b4fc" letter-spacing="3">CARDINAL · USER INTEL</text>
  <text x="72" y="160" font-family="${FONTS.display}" font-weight="700" font-size="40" fill="#f8fafc">${esc(name)}</text>
  <text x="72" y="200" font-family="${FONTS.mono}" font-size="18" fill="#94a3b8">UID ${esc(String(user.userID ?? "—"))} · ${esc(roleLabel || "User")}</text>

  <rect x="72" y="240" width="440" height="100" rx="16" fill="#111827"/>
  <text x="96" y="278" font-family="${FONTS.mono}" font-size="13" fill="#64748b">IDENTITY</text>
  <text x="96" y="318" font-family="${FONTS.mono}" font-size="22" fill="#e2e8f0">${esc(nomor)}</text>

  <rect x="540" y="240" width="450" height="100" rx="16" fill="#111827"/>
  <text x="564" y="278" font-family="${FONTS.mono}" font-size="13" fill="#64748b">BALANCE</text>
  <text x="564" y="318" font-family="${FONTS.display}" font-size="32" fill="#34d399">${esc(money)}</text>

  <rect x="72" y="370" width="440" height="100" rx="16" fill="#111827"/>
  <text x="96" y="408" font-family="${FONTS.mono}" font-size="13" fill="#64748b">LEVEL / EXP</text>
  <text x="96" y="448" font-family="${FONTS.display}" font-size="28" fill="#67e8f9">Lv ${esc(String(user.level ?? 0))} · EXP ${esc(String(user.exp ?? 0))}</text>

  <rect x="540" y="370" width="450" height="100" rx="16" fill="#111827"/>
  <text x="564" y="408" font-family="${FONTS.mono}" font-size="13" fill="#64748b">ACCOUNT</text>
  <text x="564" y="448" font-family="${FONTS.display}" font-size="28" fill="${banColor}">${banned}</text>

  <rect x="72" y="500" width="918" height="90" rx="16" fill="#0f172a"/>
  <text x="96" y="538" font-family="${FONTS.mono}" font-size="13" fill="#64748b">ACTIVE TASK</text>
  <text x="96" y="572" font-family="${FONTS.display}" font-size="24" fill="#fbbf24">${esc(task)}</text>
</svg>`;
  return svgToPng(svg);
}

async function notifyRegist(context, group, action) {
  try {
    const { notifyAllAdmins, formatGroupRegistration } = await import("../core/adminNotify.js");
    const { event, user, role, utils } = context;
    const roleName = utils?.ROLE_NAMES?.[role] || (role >= 3 ? "Admin Bot" : "Moderator Bot");
    const text = formatGroupRegistration({
      groupName: group.groupName,
      groupId: group.groupID,
      role: roleName,
      adminNumber: event.senderNumber,
      adminName: user?.nama || event.senderName || "—",
      adminUserId: user?.userID,
      action,
      when: new Date(),
    });
    await notifyAllAdmins(text);
  } catch (error) {
    console.warn("[c] notify regist:", error?.message || error);
  }
}

module.exports = {
  config: {
    name: "c",
    aliases: ["cardinal"],
    cooldown: 3,
    description: "Cardinal: registrasi grup, info grup/user (gambar), moderasi, cmdload",
    usage: "c gr/ugr/gi [GID] | ui <ID user> | ban/unban | gban/ungban | cmdload",
    category: "Admin",
    price: 0,
    role: 2,
  },
  onStart: async function (context) {
    const { api, event, args, groupsData, usersData, config, utils, prefix, role, user } = context;
    if (!(role >= 2)) return api.reply("Command Cardinal khusus Moderator Bot dan Admin Bot.");
    const [rawAction, target, ...rest] = args;
    const action = rawAction?.toLowerCase();

    if (action === "cmdload") {
      if (!(role >= 3)) return api.reply("Pemuatan command khusus Admin Bot.");
      const { loadCommands, loadCommand } = await import("../core/commands.js");
      if (!target) return api.reply(`${loadCommands()} command berhasil dimuat ulang.`);
      try {
        const command = loadCommand(target);
        return api.reply(`Command ${command.config.name} berhasil dimuat ulang.`);
      } catch (error) {
        return api.reply(`Gagal memuat command: ${error.message}`);
      }
    }

    if (action === "gr" || action === "ugr") {
      const group = await findGroup(context, action, target);
      if (!group) return;
      const updated = await groupsData[action === "gr" ? "regist" : "unregist"](group.groupID);
      await notifyRegist(context, updated, action === "gr" ? "regist" : "unregist");
      return api.reply(
        `Grup *${updated.groupName}* (GID ${updated.gid}) ${
          action === "gr"
            ? "berhasil diregistrasi. Bot aktif untuk semua anggota."
            : "dicabut registrasinya. Bot hanya merespon admin dan moderator bot."
        }`,
      );
    }

    if (action === "gi") {
      const group = await findGroup(context, action, target);
      if (!group) return;
      try {
        const image = await renderGroupInfoImage(group);
        return api.reply({ image });
      } catch (error) {
        return api.reply(`Gagal render info grup: ${error.message}`);
      }
    }

    if (action === "ui") {
      const id = botID(target);
      if (!id) return api.reply(`Gunakan: ${prefix}c ui <ID user bot>\nContoh: ${prefix}c ui 12`);
      const targetUser = await usersData.getByID(id);
      if (!targetUser) return api.reply(`User ID ${id} tidak ditemukan.`);
      const roleLabel = (() => {
        const n = utils.normalizeNumber;
        const inList = (list) => Array.isArray(list) && list.some((x) => n(x) === targetUser.nomor);
        if (inList(config?.admin)) return "Admin Bot";
        if (inList(config?.moderator)) return "Moderator Bot";
        return "User";
      })();
      try {
        const image = await renderUserInfoImage(targetUser, roleLabel);
        return api.reply({ image });
      } catch (error) {
        return api.reply(`Gagal render user intel: ${error.message}`);
      }
    }

    if (action === "ban" || action === "unban") {
      const id = botID(target);
      if (!id) return api.reply(`Gunakan: ${prefix}c ${action} <ID bot user>${action === "ban" ? " [alasan]" : ""}`);
      const targetUser = await usersData.getByID(id);
      if (!targetUser) return api.reply(`User dengan ID ${id} tidak ditemukan.`);
      const protectedUser = [...(config.admin || []), ...(config.moderator || [])]
        .some((number) => utils.normalizeNumber(number) === utils.normalizeNumber(targetUser.nomor));
      if (action === "ban" && protectedUser) return api.reply("Admin dan moderator bot tidak bisa dibanned.");
      const reason = rest.join(" ").trim() || null;
      const updated = await usersData[action](targetUser.nomor, reason);
      return api.reply(`User #${updated.userID} (${updated.nama}) ${action === "ban" ? "dibanned" : "sudah tidak dibanned"}.${action === "ban" && reason ? `\nAlasan: ${reason}` : ""}`);
    }

    if (action === "gban" || action === "ungban") {
      if (!event.isGroup) return api.reply("Command ini hanya untuk grup.");
      const reason = args.slice(1).join(" ").trim() || null;
      const group = await groupsData[action === "gban" ? "ban" : "unban"](event.chatJid, reason);
      return api.reply(`Grup *${group.groupName}* (GID ${group.gid}) ${action === "gban" ? "dibanned" : "sudah tidak dibanned"}.${action === "gban" && reason ? `\nAlasan: ${reason}` : ""}`);
    }

    return api.reply(
      [
        "Cardinal",
        `${prefix}c gr [GID] — registrasi grup`,
        `${prefix}c ugr [GID] — cabut registrasi`,
        `${prefix}c gi [GID] — info grup (gambar)`,
        `${prefix}c ui <ID user> — intel user (gambar)`,
        `${prefix}c ban <ID user> [alasan]`,
        `${prefix}c unban <ID user>`,
        `${prefix}c gban [alasan]`,
        `${prefix}c ungban`,
        ...(role >= 3 ? [`${prefix}c cmdload [nama]`] : []),
      ].join("\n"),
    );
  },
};
