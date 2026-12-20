/**
 * Sub command "sellall" untuk semua command gacha.
 * Alur: .arkn sellall -> task "sell all items <nama>" -> user ketik Yes / Ya -> semua item tidak terkunci terjual.
 */
const TASK_PREFIX = "sell all items";
const TTL = 3 * 60 * 1000;
const pending = new Map(); // `${chat}|${nomor}` -> { type, label, at }
const LABEL = { arkn: "arkn", gi: "gi", ba: "ba", gfl: "gfl", gbf: "gbf", csgo: "csgo" };
const key = (chatJid, nomor) => `${chatJid}|${nomor}`;
const fmt = (n) => Number(n || 0).toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const taskName = (type) => `${TASK_PREFIX} *${LABEL[type] || type}*`;

async function start({ type, usersData, event, reply, prefix }) {
  const rows = await usersData[`${type}Inventory`](event.senderNumber);
  const free = rows.filter((r) => !r.locked);
  const locked = rows.filter((r) => r.locked);
  if (!free.length) return reply(rows.length ? `Semua item ${LABEL[type]} Anda terkunci, tidak ada yang bisa dijual.` : `Inventory ${LABEL[type]} Anda kosong.`);
  const count = free.reduce((s, r) => s + r.qty, 0);
  const total = free.reduce((s, r) => s + r.qty * (Number(r.price) || 0), 0);
  pending.set(key(event.chatJid, event.senderNumber), { type, at: Date.now() });
  await usersData.setTask(event.senderNumber, taskName(type));
  return reply([
    `*Jual semua item ${LABEL[type]}*`,
    `*Item dijual:* ${fmt(count)} (${free.length} jenis)`,
    `*Perkiraan diterima:* ${fmt(total)}`,
    locked.length ? `*Dilewati (terkunci):* ${locked.length} jenis` : null,
    "Ketik *Yes* atau *Ya* untuk melanjutkan. Ketik *No* atau ${prefix}cancel untuk membatalkan.".replace("${prefix}", prefix),
  ].filter(Boolean).join("\n"));
}

function hasPending(chatJid, nomor, quotedId, text) {
  const p = pending.get(key(chatJid, nomor));
  if (!p) return false;
  if (Date.now() - p.at > TTL) { pending.delete(key(chatJid, nomor)); return false; }
  return /^(yes|ya|y|no|tidak|batal)$/i.test(String(text || "").trim());
}

async function onReply({ api, event, text, usersData }) {
  const k = key(event.chatJid, event.senderNumber);
  const p = pending.get(k);
  if (!p) return false;
  const u = await usersData.get(event.senderNumber);
  if (!String(u?.task || "").startsWith(TASK_PREFIX)) { pending.delete(k); return false; } // sudah dibatalkan
  pending.delete(k);
  await usersData.clearTask(event.senderNumber).catch(() => {});
  if (!/^(yes|ya|y)$/i.test(String(text).trim())) { await api.reply("Penjualan dibatalkan."); return true; }
  const rows = (await usersData[`${p.type}Inventory`](event.senderNumber)).filter((r) => !r.locked);
  if (!rows.length) { await api.reply("Tidak ada item yang bisa dijual."); return true; }
  const r = await usersData[`${p.type}SellMany`](event.senderNumber, rows.map((x) => ({ id: x.cardId, count: x.qty })));
  const cnt = r.sold.reduce((s, c) => s + c.took, 0);
  await api.reply([
    `*Berhasil menjual semua item ${LABEL[p.type]}*`,
    `*Terjual:* ${fmt(cnt)} item (${r.sold.length} jenis)`,
    `*Total diterima:* ${fmt(r.total)}`,
    r.locked?.length ? `*Dilewati (terkunci):* ${r.locked.length} jenis` : null,
    `*Saldo Anda:* ${fmt(r.user.money)}`,
  ].filter(Boolean).join("\n"));
  return true;
}

module.exports = { start, hasPending, onReply, TASK_PREFIX };
