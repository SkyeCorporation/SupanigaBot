const { shopNotice } = require("./lib/shopNotice");
const grp = require("./lib/gameGroup");

const FEE_PCT = Number(process.env.SHOP_FEE_PCT) || 20; // biaya admin dari harga, ditanggung pembeli
const PAGE = 6;
const TYPES = { arkn: "arkn", ak: "arkn", arknights: "arkn", gi: "gi", genshin: "gi", ba: "ba", bluearchive: "ba", gfl: "gfl", girlsfrontline: "gfl", gbf: "gbf", granblue: "gbf", granbluefantasy: "gbf", csgo: "csgo", cs: "csgo", cs2: "csgo", skin: "csgo" };
const LABEL = { arkn: "Arknights", gi: "Genshin Impact", ba: "Blue Archive", gfl: "Girls Frontline", gbf: "Granblue Fantasy", csgo: "CS:GO" };
const rar = require("./lib/rarity");
const stars = (l) => rar.stars(l.itemType, l.kind, l.star);
const fmt = (n) => Number(n || 0).toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const clean = (t) => String(t || "").replace(/\s+/g, " ").trim();
const itemLine = (l) => `${l.id} *${l.cardId}: ${clean(l.name)} (${stars(l)})*`;

module.exports = {
  config: {
    name: "shop",
    aliases: ["market", "toko"],
    cooldown: 3,
    description: "Market antar user: jual item gacha, kirim penawaran, konfirmasi, lihat daftar",
    usage: "shop sell <game> <ID item> [harga] | bid <ID link> | confirm <ID struk> | list [hal] | cek <ID link> | cancel <ID link> | reject <ID struk> | bids",
    category: "Economy",
    price: 0,
    role: 0,
  },
  async onStart({ api, args, event, usersData, prefix, user, config }) {
    const me = event.senderNumber;
    const p = `${prefix}shop`;
    const sub = String(args[0] || "").toLowerCase();
    const { taxPercent } = await import("../core/tax.js");
    const { roundMoney } = await import("../core/level.js");

    const notify = async (nomor, text) => {
      try { return await api.sendMessage(text, await grp.dmTarget(usersData, nomor, { platform: /^fb\d+$/i.test(String(nomor)) ? "facebook" : event.platform })); }
      catch { return null; }
    };
    const who = async (nomor) => { const u = await usersData.get(nomor).catch(() => null); return { name: u?.nama || "User", id: u?.userID ?? "-", money: u?.money ?? 0 }; };
    const quote = (price, money) => {
      const pct = taxPercent(money);
      const tax = roundMoney((price * pct) / 100), fee = roundMoney((price * FEE_PCT) / 100);
      return { pct, tax, fee, total: roundMoney(price + tax + fee) };
    };
    const sendCard = async (render, caption) => {
      try { return await api.reply({ image: await render(), caption }); }
      catch (e) { console.warn(`[shop] kartu gagal: ${e.message}`); return api.reply(caption); }
    };
    // Info penjualan juga dikirim ke grup Shop (hanya WhatsApp; bila perintah dipakai di grup itu sendiri tidak diulang)
    const shopGroup = process.env.SHOP_GROUP_JID || config?.shopGroupJid || "120363414932850132@g.us";
    const announce = async (content) => {
      if (!shopGroup || event.platform === "facebook" || event.chatJid === shopGroup) return;
      try { await api.sendMessage(content, shopGroup); } catch (e) { console.warn(`[shop] gagal kirim ke grup shop: ${e.message}`); }
    };
    const withSeller = async (l) => { const s = await who(l.seller); return { ...l, sellerName: s.name, sellerID: s.id }; };

    if (!sub || sub === "help") {
      return api.reply([
        "*Market Shop*",
        `*${p} sell <arkn|gi|ba|gfl|gbf|csgo> <ID item> [harga]* jual item (tanpa harga memakai nilai item)`,
        `*${p} list [halaman]* daftar item dijual`,
        `*${p} cek <ID link>* detail item`,
        `*${p} bid <ID link>* kirim permintaan beli ke penjual`,
        `*${p} confirm <ID struk>* konfirmasi transaksi (penjual lalu pembeli)`,
        `*${p} reject <ID struk>* tolak permintaan beli (penjual)`,
        `*${p} bids* lihat permintaan beli untuk item Anda`,
        `*${p} cancel <ID link>* tarik item dari toko`,
        `Pembeli membayar harga + pajak + biaya admin ${FEE_PCT}%. Penjual menerima harga penuh.`,
      ].join("\n"));
    }

    if (sub === "sell") {
      const type = TYPES[String(args[1] || "").toLowerCase()];
      const cardId = String(args[2] || "").trim();
      const priceArg = args[3] != null ? Number(String(args[3]).replace(",", ".")) : null;
      if (!type || !cardId || (args[3] != null && (!Number.isFinite(priceArg) || priceArg <= 0 || priceArg > 1e9))) {
        return api.reply(`Gunakan: ${p} sell <arkn|gi|ba|gfl|gbf|csgo> <ID item> [harga]\nContoh: ${p} sell gi 19 25\n${p} sell arkn 289`);
      }
      let l;
      try { l = await usersData.shopCreate(me, type, cardId, priceArg); }
      catch (e) {
        if (e.code === "NOT_OWNED") return api.reply(`Item ${cardId} tidak ada di inventory ${LABEL[type]} Anda.`);
        if (e.code === "LOCKED") return api.reply(`Item ${clean(e.row.name)} (ID ${e.row.cardId}) sedang terkunci. Buka dengan ${prefix}${type} unlock ${e.row.cardId}`);
        if (e.code === "LIMIT") return api.reply(`Batas penjualan aktif ${e.max} item. Tarik salah satu dengan ${p} cancel <ID link>.`);
        throw e;
      }
      const cardsMod = require("./lib/shopCards");
      const sl = await withSeller(l);
      const sellCaption = [
        "*Item masuk ke Market Shop*",
        `*ID link penjualan:* ${l.id}`,
        `*Item:* ${l.cardId}: ${clean(l.name)} (${stars(l)})`,
        `*Harga:* ${fmt(l.askPrice)}`,
        `Tarik kembali dengan ${p} cancel ${l.id}`,
      ].join("\n");
      let png = null;
      try { png = await cardsMod.renderDetail({ l: sl, sellerName: sl.sellerName, sellerID: sl.sellerID, bids: 0 }); } catch (e) { console.warn(`[shop] kartu gagal: ${e.message}`); }
      const info = `*Penjualan baru di Market Shop*\n*ID link:* ${l.id}\n*Item:* ${l.cardId}: ${clean(l.name)} (${stars(l)})\n*Penjual:* ${clean(sl.sellerName)} (ID ${sl.sellerID})\n*Harga:* ${fmt(l.askPrice)}\nBeli dengan ${p} bid ${l.id}`;
      await announce(png ? { image: png, caption: info } : info);
      return api.reply(png ? { image: png, caption: sellCaption } : sellCaption);
    }

    if (sub === "list" || /^\d+$/.test(sub)) {
      const page = /^\d+$/.test(sub) ? Number(sub) : Number(args[1]) || 1;
      const pg = await usersData.shopPage(page, PAGE);
      const rows = [];
      for (const l of pg.rows) rows.push(await withSeller(l));
      const caption = [
        `*Market Shop* halaman ${pg.page}/${pg.pages} (${pg.total} item)`,
        ...rows.map((l) => `- ${itemLine(l)} | ${fmt(l.askPrice)} | ${clean(l.sellerName)} (${l.sellerID})`),
        `Detail: ${p} cek <ID link>. Beli: ${p} bid <ID link>`,
      ].join("\n");
      const cardsMod = require("./lib/shopCards");
      try { return await api.reply({ image: await cardsMod.renderList({ rows, page: pg.page, pages: pg.pages, total: pg.total }) }); } // hanya gambar
      catch (e) { console.warn(`[shop] kartu gagal: ${e.message}`); return api.reply(caption); }
    }

    if (["cek", "check", "show"].includes(sub)) {
      const l = await usersData.shopGet(args[1]);
      if (!l) return api.reply(`Listing ${args[1] || ""} tidak ditemukan. Lihat daftar dengan ${p} list`);
      const sl = await withSeller(l);
      const bids = (await usersData.shopBidsFor(l.id)).length;
      const cardsMod = require("./lib/shopCards");
      return sendCard(() => cardsMod.renderDetail({ l: sl, sellerName: sl.sellerName, sellerID: sl.sellerID, bids }), [
        `*Listing ${l.id}*${l.status === "open" ? "" : ` (${l.status})`}`,
        `*Item:* ${l.cardId}: ${clean(l.name)} (${stars(l)})`,
        `*Game:* ${LABEL[l.itemType]}`,
        `*Penjual:* ${clean(sl.sellerName)} (ID ${sl.sellerID})`,
        `*Harga:* ${fmt(l.askPrice)}`,
        l.status === "open" ? `Beli dengan ${p} bid ${l.id}` : null,
      ].filter(Boolean).join("\n"));
    }

    if (sub === "cancel") {
      try {
        const l = await usersData.shopCancel(args[1], me);
        return api.reply(`${shopNotice(l, { status: "Dibatalkan oleh pemilik" })}\n\nItem dikembalikan ke inventory Anda.`);
      } catch (e) {
        if (e.code === "NOT_FOUND") return api.reply(`Listing ${args[1] || ""} tidak ditemukan atau sudah tidak aktif.`);
        if (e.code === "NOT_SELLER") return api.reply("Itu bukan penjualan Anda.");
        throw e;
      }
    }

    if (sub === "bid") {
      const l = await usersData.shopGet(args[1]);
      if (!l || l.status !== "open") return api.reply(`Listing ${args[1] || ""} tidak ditemukan atau sudah tidak aktif. Lihat daftar dengan ${p} list`);
      const buyer = await who(me);
      const q = quote(l.askPrice, buyer.money);
      let bid;
      try { bid = await usersData.shopBidCreate(l.id, me, q); }
      catch (e) {
        if (e.code === "SELF") return api.reply("Anda tidak bisa membeli item sendiri.");
        if (e.code === "NOT_FOUND") return api.reply("Listing sudah tidak aktif.");
        if (e.code === "DUP") return api.reply(`Anda sudah mengirim permintaan beli untuk item ini. ID Struk: *${e.bid.id}*`);
        throw e;
      }
      await notify(l.seller, [
        "# Market Shop", "",
        `- Nama: *${clean(buyer.name)}*`,
        `- ID: *${buyer.id}*`,
        `- Pembelian: ${itemLine(l)}`,
        `- Harga: ${fmt(l.askPrice)}`,
        `- ID Struk: ${bid.id}`, "",
        `Terima dengan *${p} confirm ${bid.id}* atau tolak dengan *${p} reject ${bid.id}*`,
      ].join("\n"));
      return api.reply([
        "Permintaan beli terkirim ke penjual.",
        `*Item:* ${itemLine(l)}`,
        `*Harga:* ${fmt(l.askPrice)} + pajak ${fmt(q.pct)}% (${fmt(q.tax)}) + biaya admin ${FEE_PCT}% (${fmt(q.fee)}) = ${fmt(q.total)}`,
        `*ID Struk:* ${bid.id}`,
        "Tunggu penjual mengonfirmasi, lalu Anda akan diminta konfirmasi.",
      ].join("\n"));
    }

    if (sub === "reject") {
      const bid = await usersData.shopBid(args[1]);
      const l = bid && (await usersData.shopGet(bid.listingId));
      if (!bid || bid.status !== "pending" || !l) return api.reply(`Struk ${args[1] || ""} tidak ditemukan atau sudah selesai.`);
      if (l.seller !== me) return api.reply("Hanya penjual yang bisa menolak permintaan ini.");
      await usersData.shopBidReject(bid.id);
      await notify(bid.buyer, `Permintaan beli Anda (ID Struk ${bid.id}) untuk item ${itemLine(l)} ditolak penjual.`);
      return api.reply(`Permintaan ${bid.id} ditolak.`);
    }

    if (sub === "bids") {
      const rows = (await usersData.shopPage(1, 1000)).rows.filter((l) => l.seller === me);
      const lines = [];
      for (const l of rows) for (const b of await usersData.shopBidsFor(l.id)) {
        const by = await who(b.buyer);
        lines.push(`- Struk *${b.id}*: ${itemLine(l)} dari ${clean(by.name)} (${by.id}) ${b.sellerOk ? "(menunggu pembeli)" : ""}`);
      }
      return api.reply(lines.length ? ["*Permintaan beli untuk item Anda*", ...lines, `Konfirmasi: ${p} confirm <ID struk>`].join("\n") : "Belum ada permintaan beli untuk item Anda.");
    }

    if (sub === "confirm") {
      const bid = await usersData.shopBid(args[1]);
      const l = bid && (await usersData.shopGet(bid.listingId));
      if (!bid || bid.status !== "pending" || !l || l.status !== "open") return api.reply(`Struk ${args[1] || ""} tidak ditemukan atau sudah selesai.`);
      const seller = await who(l.seller), buyer = await who(bid.buyer);

      if (me === l.seller) {
        if (bid.sellerOk) return api.reply(`Anda sudah mengonfirmasi struk ini. Menunggu ${clean(buyer.name)} mengetik ${p} confirm ${bid.id}`);
        const q = quote(bid.price, buyer.money);
        const b2 = await usersData.shopBidSellerOk(bid.id, q);
        await notify(bid.buyer, [
          "# Market Shop", "",
          `- Nama: *${clean(seller.name)}*`,
          `- ID: *${seller.id}*`,
          `- Pembelian: ${itemLine(l)}`,
          `- Harga: ${fmt(b2.total)} (harga ${fmt(b2.price)} + pajak ${fmt(b2.pct)}% ${fmt(b2.tax)} + biaya admin ${FEE_PCT}% ${fmt(b2.fee)})`,
          `- ID Struk: ${bid.id}`, "",
          `Silahkan melakukan *${p} confirm ${bid.id}*. harga: total harga gabungan tax harga dan biaya admin`,
        ].join("\n"));
        return api.reply(`*${clean(seller.name)}* Mengonfirmasi transaksi ${bid.id}. Menunggu konfirmasi pembeli.`);
      }

      if (me === bid.buyer) {
        if (!bid.sellerOk) return api.reply(`Penjual belum mengonfirmasi struk ${bid.id}. Tunggu notifikasi dari penjual.`);
        await usersData.shopBidBuyerOk(bid.id);
        try {
          const done = await usersData.shopExecute(bid.id);
          const text = (role) => [
            "# Market Shop", "",
            `- Nama: *${clean(role === "buyer" ? seller.name : buyer.name)}*`,
            `- ID: *${role === "buyer" ? seller.id : buyer.id}*`,
            `- Pembelian: ${itemLine(l)}`,
            `- Harga: ${fmt(done.bid.total)}`,
            `- ID Struk: ${bid.id}`, "",
            role === "buyer" ? "Transaksi berhasil, item sudah masuk ke inventory Anda." : `Transaksi berhasil, ${fmt(done.bid.price)} sudah masuk ke saldo Anda.`,
          ].join("\n");
          await notify(l.seller, text("seller"));
          await announce(`*Market Shop: terjual*\n*ID link:* ${l.id}\n*Item:* ${l.cardId}: ${clean(l.name)} (${stars(l)})\n*Penjual:* ${clean(seller.name)} (ID ${seller.id})\n*Pembeli:* ${clean(buyer.name)} (ID ${buyer.id})\n*Harga:* ${fmt(done.bid.price)}`);
          return api.reply(text("buyer"));
        } catch (e) {
          if (e.code === "INSUFFICIENT_FUNDS") {
            await notify(l.seller, `Transaksi ${bid.id} belum bisa diproses: saldo pembeli tidak cukup.`);
            return api.reply("Mohon maaf.. transaksi tidak dapat dilakukan karena uang anda tidak cukup");
          }
          if (e.code === "NOT_FOUND" || e.code === "NOT_READY") return api.reply("Transaksi sudah tidak berlaku.");
          throw e;
        }
      }
      return api.reply("Struk ini bukan milik Anda.");
    }

    return api.reply(`Subcommand tidak dikenal. Ketik ${p} untuk bantuan.`);
  },
};
