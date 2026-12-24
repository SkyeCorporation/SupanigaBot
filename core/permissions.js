/**
 * Aturan izin & respon bot (pure function, mudah dites).
 *
 * Role command:
 *   0 = semua user
 *   1 = admin grup
 *   2 = moderator bot
 *   3 = admin bot
 */
import { normalizeNumber } from "./number.js";

export const ROLE = Object.freeze({ USER: 0, GROUP_ADMIN: 1, MODERATOR: 2, ADMIN: 3 });

export const ROLE_NAMES = Object.freeze({
  0: "Semua User",
  1: "Admin Grup",
  2: "Moderator Bot",
  3: "Admin Bot",
});

function inList(list, number) {
  const n = normalizeNumber(number);
  if (!n || !Array.isArray(list)) return false;
  return list.some((x) => normalizeNumber(x) === n);
}

/** Samakan identitas FB (fb123 / 123) untuk cek admin. */
function identityKeys(number) {
  const n = normalizeNumber(number);
  if (!n) return [];
  const keys = new Set([n]);
  if (/^fb\d+$/i.test(n)) keys.add(n.slice(2));
  else if (/^\d{10,20}$/.test(n)) keys.add(`fb${n}`);
  return [...keys];
}

function inAdminList(list, number) {
  if (!Array.isArray(list)) return false;
  const keys = identityKeys(number);
  if (!keys.length) return false;
  return list.some((x) => {
    const y = normalizeNumber(x);
    if (!y) return false;
    const yKeys = identityKeys(y);
    return keys.some((k) => yKeys.includes(k) || y === k);
  });
}

/** Level role tertinggi yang dimiliki user. */
export function getRoleLevel({ number, isGroupAdmin = false, config }) {
  if (inAdminList(config?.admin, number)) return ROLE.ADMIN;
  if (inList(config?.moderator, number)) return ROLE.MODERATOR;
  if (isGroupAdmin) return ROLE.GROUP_ADMIN;
  return ROLE.USER;
}

/**
 * Apakah bot boleh merespon pesan ini?
 * - User yang dibanned tidak direspon (admin/moderator pun, mis. setelah 3 warn).
 * - Admin & moderator bot yang tidak dibanned selalu direspon.
 * - Grup yang dibanned / belum diregist hanya merespon admin & moderator bot.
 */
export function shouldRespond({ roleLevel, user, group, isGroup, botId = "michelle" }) {
  // User banned (termasuk admin/moderator yang terkena 3 warn) tidak direspon.
  if (user?.status?.banned) return { ok: false, reason: "user_banned" };
  // Grup yang diregistrasi bot lain: bot ini diam (termasuk untuk admin) kecuali .c gr / .c ugr (lihat isRegistCommand).
  if (isGroup && group?.status?.regist && (group.status.regBot || "michelle") !== botId) {
    return { ok: false, reason: "group_other_bot", owner: group.status.regBot || "michelle" };
  }
  if (roleLevel >= ROLE.MODERATOR) return { ok: true };
  if (isGroup) {
    if (!group) return { ok: false, reason: "group_unregistered" };
    if (group.status?.banned) return { ok: false, reason: "group_banned" };
    if (!group.status?.regist) return { ok: false, reason: "group_unregistered" };
  }
  return { ok: true };
}

/** Apakah role user cukup untuk command dengan role tertentu. */
export function hasPermission(roleLevel, requiredRole = 0) {
  return Number(roleLevel) >= Number(requiredRole || 0);
}


/** Perintah registrasi (.c gr / .c ugr) tetap diproses bot lain agar bisa menjawab "sudah diregistrasi bot lain". */
export function isRegistCommand(commandName, args = []) {
  const a = String(args?.[0] || "").toLowerCase();
  return String(commandName || "").toLowerCase() === "c" && (a === "gr" || a === "ugr");
}

/** Pesan resmi saat grup sudah diregistrasi bot lain. */
export function otherBotRegistMessage(botName) {
  return `# Group Registration\n\nGroup ini telah masuk kedalam data *${botName}* mohon melakukan unregistrasi menggunakan bot itu terlebih dahulu`;
}
