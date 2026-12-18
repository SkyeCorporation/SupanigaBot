/**
 * Hasil akhir game DM (gsw, shiritori, mathr) juga dikirim ke grup terakhir tempat user memakai game tsb.
 */
const isGroupJid = (j) => typeof j === "string" && j.endsWith("@g.us");

/** Catat grup tempat perintah dipakai (hanya bila dipakai di grup). */
async function remember(usersData, event) {
  try {
    if (event?.isGroup && isGroupJid(event.chatJid)) await usersData.setGameGroup(event.senderNumber, event.chatJid);
  } catch (e) { console.warn(`[game] gagal mencatat grup: ${e.message}`); }
}

/** Kirim teks hasil akhir ke grup terakhir user (bila ada). Tidak pernah melempar error. */
async function announce(api, usersData, nomor, text) {
  try {
    const jid = await usersData.gameGroup(nomor);
    if (!isGroupJid(jid) || !api?.sendMessage) return;
    const u = await usersData.get(nomor).catch(() => null);
    const name = u?.nama && !/^unknown$/i.test(u.nama) ? u.nama : `+${nomor}`;
    await api.sendMessage(`Hasil akhir *${name}*\n${text}`, jid);
  } catch (e) { console.warn(`[game] gagal kirim hasil ke grup: ${e.message}`); }
}

module.exports = { remember, announce };
