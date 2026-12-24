const grp = require("./lib/gameGroup");
const TASK = "Trade";
const TTL = 10 * 60 * 1000;
const ADMIN_FEE = 2.5; // biaya admin per pihak, ditambah pajak masing-masing
const offers = new Map(); // nomor -> { to, toID, type, cardId, name, star, chatJid, confirmed, at }
const TYPES = { arkn: "arkn", ak: "arkn", arknights: "arkn", gi: "gi", genshin: "gi", ba: "ba", bluearchive: "ba", gfl: "gfl", girlsfrontline: "gfl", gbf: "gbf", granblue: "gbf", granbluefantasy: "gbf", csgo: "csgo", cs: "csgo", cs2: "csgo", skin: "csgo" };
const LABEL = { arkn: "Arknights", gi: "Genshin Impact", ba: "Blue Archive", gfl: "Girls Frontline", gbf: "Granblue Fantasy", csgo: "CS:GO" };
const fresh = (o) => o && Date.now() - o.at < TTL;
const rar = require("./lib/rarity");
const stars = (n, type, kind) => rar.stars(type, kind, n);
const itemText = (o) => `${String(o.name).replace(/\s+/g, " ")} (${LABEL[o.type]}, ID ${o.cardId}, ${rar.plain(o.type, o.kind, o.star)})`;

module.exports = {
  config: {
    name: "trade",
    aliases: ["tukar"],
    cooldown: 2,
    description: "Tukar item gacha (arkn / gi) dengan user lain, wajib konfirmasi kedua pihak",
    usage: "trade <ID user> <arkn|gi|ba|gfl|gbf|csgo> <ID item> | trade confirm | trade cancel",
    category: "Economy",
    price: 0,
    role: 0,
    task: TASK,
  },
  async onStart({ api, args, event, usersData, prefix, user }) {
    const me = event.senderNumber;
    const p = `${prefix}trade`;
    const mine = () => (fresh(offers.get(me)) ? offers.get(me) : null);
    const release = async (n) => { offers.delete(n); await usersData.clearTask(n).catch(() => {}); };
    const bail = async (text) => { if (!mine()) await usersData.clearTask(me).catch(() => {}); return api.reply(text); };
    // Notifikasi ke user lain: DM lebih dulu, bila gagal ke chat tempat dia terakhir membuat penawaran
    const notify = async (nomor, text, fallbackChat) => {
      try { return await api.sendMessage(text, await grp.dmTarget(usersData, nomor, { platform: /^fb\d+$/i.test(String(nomor)) ? "facebook" : event.platform })); }
      catch { if (fallbackChat) return api.sendMessage(text, fallbackChat).catch(() => {}); }
    };
    const tell = (o, text) => o && notify(o.sender, text, o.chatJid);
    const myName = user?.nama || event.senderName || "User";
    const sub = String(args[0] || "").toLowerCase();

    if (!sub || sub === "help" || sub === "status") {
      const o = mine();
      if (!o) return bail([
        "*Trade item*",
        `*${p} <ID user> <arkn|gi|ba|gfl|gbf|csgo> <ID item>* tawarkan item Anda ke user tersebut`,
        `*${p} confirm* konfirmasi (kedua pihak wajib)`,
        `*${p} cancel* batalkan trade`,
        `Contoh: ${p} 2 arkn 44S0`,
        "Kedua user harus saling mengirim penawaran ke ID masing-masing, lalu keduanya mengetik confirm. Item terkunci tidak bisa ditukar.",
        `Biaya admin ${ADMIN_FEE}$ per pihak ditambah pajak masing-masing, dipotong saat trade berhasil.`,
      ].join("\n"));
      const other = fresh(offers.get(o.to)) && offers.get(o.to).to === me ? offers.get(o.to) : null;
      return api.reply([
        "*Status trade*",
        `*Penawaran Anda ke #${o.toID}:* ${itemText(o)}`,
        other ? `*Penawaran #${o.toID}:* ${itemText(other)}` : `Menunggu #${o.toID} mengirim penawaran balasan.`,
        `*Konfirmasi Anda:* ${o.confirmed ? "sudah" : "belum"}${other ? ` / *#${o.toID}:* ${other.confirmed ? "sudah" : "belum"}` : ""}`,
        `Ketik ${p} confirm untuk konfirmasi atau ${p} cancel untuk batal.`,
      ].join("\n"));
    }

    if (sub === "cancel") {
      const o = mine();
      if (!o) return bail("Tidak ada trade yang sedang berjalan.");
      const other = offers.get(o.to);
      await release(me);
      if (other && other.to === me) { await release(o.to); tell(other, `Trade dibatalkan oleh user #${user?.userID}.`); }
      return api.reply("Trade dibatalkan.");
    }

    if (sub === "confirm") {
      const o = mine();
      if (!o) return bail(`Anda belum membuat penawaran. Gunakan ${p} <ID user> <arkn|gi|ba|gfl|gbf|csgo> <ID item>`);
      const other = offers.get(o.to);
      const otherUser = await usersData.get(o.to);
      if (!fresh(other) || other.to !== me || otherUser?.task !== TASK) {
        return api.reply(`Belum bisa konfirmasi: #${o.toID} belum mengirim penawaran balasan ke Anda (atau sudah membatalkan). Minta dia mengetik ${p} ${user?.userID ?? "<ID Anda>"} <arkn|gi|ba|gfl|gbf|csgo> <ID item>`);
      }
      const { chargeFor, chargeText } = await import("../core/tax.js");
      const meU = await usersData.get(me);
      const feeMe = chargeFor(ADMIN_FEE, meU?.money ?? 0);
      o.confirmed = true;
      if (!other.confirmed) {
        tell(other, `*${myName}* Mengonfirmasi trade`);
        return api.reply(`Konfirmasi tercatat.\n*Anda memberi:* ${itemText(o)}\n*Anda menerima:* ${itemText(other)}\n*Biaya admin Anda:* ${chargeText(feeMe)}\nMenunggu #${o.toID} mengetik ${p} confirm.`);
      }
      const feeOt = chargeFor(ADMIN_FEE, otherUser?.money ?? 0);
      try {
        await usersData.tradeSwap({ nomor: me, type: o.type, cardId: o.cardId }, { nomor: o.to, type: other.type, cardId: other.cardId }, { a: feeMe.total, b: feeOt.total });
      } catch (e) {
        if (!["NOT_OWNED", "LOCKED", "BAD_TYPE", "INSUFFICIENT_FUNDS"].includes(e.code)) throw e;
        await release(me); await release(o.to);
        if (e.code === "INSUFFICIENT_FUNDS") {
          const msg = `Trade gagal: saldo ${e.nomor === me ? "Anda" : `#${o.toID}`} tidak cukup untuk biaya admin. Trade dibatalkan.`;
          tell(other, msg);
          return api.reply(msg);
        }
        const why = e.code === "LOCKED" ? "sedang terkunci" : "tidak lagi dimiliki";
        const who = e.nomor === me ? "Item Anda" : `Item #${o.toID}`;
        const msg = `Trade gagal: ${who} ${why}. Trade dibatalkan.`;
        tell(other, msg);
        return api.reply(msg);
      }
      await release(me); await release(o.to);
      const done = (give, get, fee) => `Trade berhasil dilakukan!`+`\n\n*Anda memberi:* ${itemText(give)}\n*Anda menerima:* ${itemText(get)}\n*Biaya admin:* ${chargeText(fee)}`;
      tell(other, done(other, o, feeOt));
      return api.reply(done(o, other, feeMe));
    }

    // trade <ID user> <jenis> <ID item>
    const rawTarget = String(args[0] || "").trim();
    const targetID = /^#?\d+$/.test(rawTarget) ? Math.floor(Number(rawTarget.replace("#", ""))) : (/^@?[A-Za-z0-9]{2,8}$/.test(rawTarget) && /[A-Za-z]/.test(rawTarget) ? rawTarget.replace(/^@/, "") : NaN);
    const type = TYPES[String(args[1] || "").toLowerCase()];
    const cardId = String(args[2] || "").trim();
    if ((typeof targetID === "number" && (!Number.isFinite(targetID) || targetID < 1)) || Number.isNaN(targetID) || !type || !cardId) return bail(`Gunakan: ${p} <ID user> <arkn|gi|ba|gfl|gbf|csgo> <ID item>\nContoh: ${p} 2 arkn 44S0`);
    const target = await usersData.getByID(targetID);
    if (!target) return bail(`User ${typeof targetID === "number" ? `dengan ID ${targetID}` : `@${targetID}`} tidak ditemukan.`);
    if (target.nomor === me) return bail("Tidak bisa trade dengan diri sendiri.");
    const row = await usersData[`${type}Card`](me, cardId);
    if (!row) return bail(`Item ${cardId} tidak ada di inventory ${LABEL[type]} Anda.`);
    if (row.locked) return bail(`Item ${row.name} (ID ${row.cardId}) sedang terkunci. Buka dengan ${prefix}${type} unlock ${row.cardId}`);
    const wasOther = offers.get(target.nomor);
    offers.set(me, { to: target.nomor, toID: target.userID, type, cardId: row.cardId, name: row.name, star: row.star, kind: row.type, chatJid: event.chatJid, sender: me, confirmed: false, at: Date.now() });
    const counter = fresh(wasOther) && wasOther.to === me ? wasOther : null;
    if (counter) counter.confirmed = false; // penawaran berubah, konfirmasi lama tidak berlaku
    const o = offers.get(me);
    const line = `${o.cardId}: ${String(o.name).replace(/\s+/g, " ")} (${stars(o.star, o.type, o.kind)})`;
    if (!counter) {
      notify(target.nomor, `Permintaan trade dari *${user?.userID}*. item *${o.cardId}*: *${String(o.name).replace(/\s+/g, " ")}* (${stars(o.star, o.type, o.kind)})`, null);
    } else {
      notify(target.nomor, `Permintaan trade dibalas oleh *${myName}* *(${user?.userID})*. Item: ${line}. silahkan melakukan *${p} confirm*\n\nBerhasil memproses trade.. silahkan tunggu konfirmasi kedua pihak`, counter.chatJid);
    }
    return api.reply([
      counter ? "Berhasil memproses trade.. silahkan tunggu konfirmasi kedua pihak" : "*Penawaran trade dibuat*",
      `*Anda memberi:* ${itemText(o)}`,
      counter ? `*Anda menerima:* ${itemText(counter)}` : `Menunggu #${target.userID} mengirim penawaran balasan: ${p} <ID Anda> <arkn|gi|ba|gfl|gbf|csgo> <ID item>`,
      counter ? `Kedua pihak wajib mengetik ${p} confirm. Ketik ${p} cancel untuk batal.` : `Setelah keduanya mengirim penawaran, kedua pihak wajib mengetik ${p} confirm.`,
    ].join("\n"));
  },
};
