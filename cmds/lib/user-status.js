/**
 * Kirim kartu status user (dipakai .status dan .whois).
 */
const { renderProfileCard, formatMoney } = require("./profile-card");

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
    const avatarUrl = await api.profilePictureUrl(user.nomor).catch(() => null);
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
    // Kirim hanya gambar kartu status, tanpa teks caption
    return await api.reply({ image });
  } finally {
    await api.typing?.(false);
  }
}

module.exports = { sendStatusCard, roleName };
