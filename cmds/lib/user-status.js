const { getAvatar } = require("./avatar-store.cjs");

function roleName(user, config, normalizeNumber) {
  const inList = (list) => Array.isArray(list) && list.some((value) => normalizeNumber(value) === user.nomor);
  if (inList(config?.admin)) return "Admin Bot";
  if (inList(config?.moderator)) return "Moderator Bot";
  return "User";
}

async function sendStatusCard({ api, user, title, config, utils, roleLabel }) {
  const role = roleLabel || roleName(user, config, utils.normalizeNumber);
  await api.typing?.(true);
  try {
    const customAvatar = await getAvatar(user.nomor).catch(() => null);
    const avatarUrl = customAvatar || await api.profilePictureUrl(user.nomor).catch(() => null);
    const image = await renderProfileCard({
      name: user.nama,
      userID: user.userID,
      money: user.money,
      level: user.level,
      exp: user.exp,
      expToNext: user.expToNext,
      role,
      avatarUrl,
      title,
    });
    return await api.reply({ image });
  } finally {
    await api.typing?.(false);
  }
}

const { renderProfileCard } = require("./profile-card");
module.exports = { sendStatusCard, roleName };
