/**
 * Hasil akhir game DM (gsw, shiritori, mathr) juga dikirim ke grup terakhir tempat user memakai game tsb.
 */
const isGroupJid = (j) => typeof j === "string" && j.length > 0;

/** Tujuan DM user: JID WhatsApp, atau ID Facebook (nomor "fb123" -> "123"). */
function dmJidFor(nomor, event) {
  if (event?.platform === "facebook" || /^fb\d+$/i.test(String(nomor))) return String(nomor).replace(/^fb/i, "");
  return `${nomor}@s.whatsapp.net`;
}

/** Tujuan DM yang paling tepat: untuk Facebook memakai thread DM asli yang tercatat, bila ada. */
async function dmTarget(usersData, nomor, event) {
  const fallback = dmJidFor(nomor, event);
  if (event?.platform === "facebook" || /^fb\d+$/i.test(String(nomor))) {
    try { return (await usersData.dmThread(nomor)) || fallback; } catch { return fallback; }
  }
  return fallback;
}

/** Catat grup tempat perintah dipakai (hanya bila dipakai di grup; WhatsApp dan Facebook). */
async function remember(usersData, event) {
  try {
    // Facebook: chatJid grup adalah kunci DB (fb:...), tujuan kirim yang benar adalah threadID asli.
    const jid = event?.platform === "facebook" ? event.threadID && String(event.threadID) : event?.chatJid;
    if (event?.isGroup && isGroupJid(jid)) await usersData.setGameGroup(event.senderNumber, jid);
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

/**
 * Facebook di grup: DM bot tidak andal (chat pribadi Messenger terenkripsi, bot tidak bisa membaca/mengirim),
 * jadi game dimainkan langsung di grup. Jawaban hanya diterima bila membalas (reply) pesan.
 */
function fbGroup(event) {
  return event?.platform === "facebook" && !!event?.isGroup;
}

/** Jawaban game diterima di chat pribadi, atau di grup Facebook bila pesan membalas pesan lain. */
function acceptsAnswer(event, quotedId) {
  if (!event?.isGroup) return true;
  return fbGroup(event) && !!quotedId;
}

const REPLY_HINT = "\n\nBalas (reply) pesan ini untuk menjawab.";

/** Pesan gagal kirim ke DM yang memuat alasan asli dari platform (tanpa menebak penyebab). */
function dmFailText(what, error, target) {
  const reason = String(error?.message || error || "tidak diketahui").replace(/\s+/g, " ").slice(0, 300);
  return `Gagal mengirim ${what} ke DM (tujuan: ${target}).\nAlasan: ${reason}`;
}

module.exports = { dmFailText, remember, announce, dmJidFor, dmTarget, fbGroup, acceptsAnswer, REPLY_HINT };
