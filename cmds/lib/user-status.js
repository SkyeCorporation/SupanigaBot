const fs = require("node:fs");
const path = require("node:path");
const { getAvatar } = require("./avatar-store.cjs");
const { getCover } = require("./cover-store.cjs");
const { getVanity } = require("./vanity-store.cjs");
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

function displayName(user) {
  const nama = String(user?.nama || "").trim();
  if (!nama || /^unknown$/i.test(nama) || /^fb\s*user$/i.test(nama)) return "Unknown";
  return nama;
}

async function resolveAvatarUrl(api, user) {
  // Foto kustom (.setav) bila ada; selain itu selalu template (tidak memakai foto profil WhatsApp/Facebook).
  const custom = user?.avatar || (await getAvatar(user.nomor).catch(() => null));
  if (custom) return custom;
  return fs.existsSync(TEMPLATE_JPG) ? `file://${TEMPLATE_JPG}` : null;
}

/** Total pull + bulk di semua gacha (counter statistik, bukan isi inventory). */
async function gachaTotal(nomor) {
  try {
    const { usersData } = await import("../../core/database.js");
    return usersData.getStat(nomor, "gacha");
  } catch {
    return 0;
  }
}

/** Render kartu status jadi buffer gambar (dipakai bot dan halaman web publik). */
async function renderStatusImage({ api, user, title, config, utils, roleLabel, platform = "whatsapp" }) {
  const role = roleLabel || roleName(user, config, utils.normalizeNumber);
  const ach = user.equippedAch ? getAchievement(user.equippedAch) : null;
  const avatarUrl = await resolveAvatarUrl(api, user, { platform });
  return renderProfileCard({
      name: displayName(user),
      userID: user.userID,
      money: user.money,
      level: user.level,
      exp: user.exp,
      expToNext: user.expToNext,
      role,
      avatarUrl,
      title,
      race: raceLabel(user.race || "human"),
      coverUrl: await getCover(user.nomor).catch(() => null),
      vanity: await getVanity(user.nomor).catch(() => null),
      totalAch: Array.isArray(user.achievements) ? user.achievements.length : 0,
      rein: Math.max(0, (Array.isArray(user.raceHistory) ? user.raceHistory.length : 1) - 1),
      warns: user.warns || 0,
      totalGacha: await gachaTotal(user.nomor),
      since: user.createdAt || null,
      totalChat: user.totalChat || 0,
      totalCommand: user.totalCommand || 0,
      achievement: ach ? `${ach.id} ${ach.name}` : "NONE",
      achColor: ach?.color || "#64748b",
      achStars: ach?.stars || 0,
      achRarity: ach?.rarity || "",
      border: user.cardBorder || null,
  });
}

async function sendStatusCard({ api, user, title, config, utils, roleLabel, event }) {
  const platform = event?.platform || api?.platform || "whatsapp";
  try {
    const image = await renderStatusImage({ api, user, title, config, utils, roleLabel, platform });
    return await api.reply({ image });
  } catch (error) {
    return api.reply(`Gagal render status: ${error.message || error}`);
  }
}

module.exports = { sendStatusCard, renderStatusImage, roleName, displayName, resolveAvatarUrl, TEMPLATE_JPG };
