const fs = require("node:fs");
const path = require("node:path");
const { getAvatar } = require("./avatar-store.cjs");
const { renderProfileCard } = require("./profile-card");
const { raceLabel } = require("./race");
const { getAchievement } = require("./achievements");

const TEMPLATE_JPG = path.join(__dirname, "..", "..", "template.jpg");

function roleName(user, config, normalizeNumber) {
  const inList = (list) => Array.isArray(list) && list.some((value) => normalizeNumber(value) === user.nomor);
  if (inList(config?.admin)) return "Admin Bot";
  if (inList(config?.moderator)) return "Moderator Bot";
  return "User";
}

function displayName(user, { platform } = {}) {
  const nama = String(user?.nama || "").trim();
  if (!nama || /^unknown$/i.test(nama) || /^fb\s*user$/i.test(nama)) {
    return "Unknown";
  }
  return nama;
}

async function resolveAvatarUrl(api, user, { platform } = {}) {
  // Prioritas: setav (DB avatar kolom atau avatar-store)
  const custom =
    user?.avatar ||
    (await getAvatar(user.nomor).catch(() => null));
  if (custom) return custom;

  if (platform === "facebook" || api?.platform === "facebook") {
    if (fs.existsSync(TEMPLATE_JPG)) return `file://${TEMPLATE_JPG}`;
    return null;
  }
  if (typeof api.profilePictureUrl === "function") {
    return await api.profilePictureUrl(user.nomor).catch(() => null);
  }
  return null;
}

async function sendStatusCard({ api, user, title, config, utils, roleLabel, event }) {
  const platform = event?.platform || api?.platform || "whatsapp";
  const role = roleLabel || roleName(user, config, utils.normalizeNumber);
  const ach = user.equippedAch ? getAchievement(user.equippedAch) : null;
  await api.typing?.(true);
  try {
    const avatarUrl = await resolveAvatarUrl(api, user, { platform });
    const image = await renderProfileCard({
      name: displayName(user, { platform }),
      userID: user.userID,
      money: user.money,
      level: user.level,
      exp: user.exp,
      expToNext: user.expToNext,
      role,
      avatarUrl,
      title,
      race: raceLabel(user.race || "human"),
      totalChat: user.totalChat || 0,
      totalCommand: user.totalCommand || 0,
      achievement: ach ? `${ach.id} ${ach.name}` : "— none —",
    });
    return await api.reply({ image });
  } finally {
    await api.typing?.(false);
  }
}

module.exports = { sendStatusCard, roleName, displayName, resolveAvatarUrl, TEMPLATE_JPG };
