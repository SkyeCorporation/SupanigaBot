const { renderPull, renderGrid, money } = require("./lib/arknCards");

const store = require("./lib/arknStore");

const PULL_COST = Number(process.env.ARKN_PULL_COST) || 12;
const MAX_BULK = 10;
const PAGE_SIZE = 10;

const norm = store.norm;
const list = store.list;
const api = (p) => store.apiGet(p);
const single = (json) => norm(json?.character || json?.data || json?.result || json);

/** Dari katalog lokal bila ada (cepat), kalau tidak dari API. */
async function drawCards(count) {
  const local = store.pickLocal(count);
  if (local) return local;
  if (count === 1) {
    const card = single(await api("/api/gachaPull"));
    return card ? [card] : [];
  }
  return list(await api(`/api/bulk?count=${count}`)).map(norm).filter(Boolean).slice(0, count);
}

module.exports = {
  config: {
    name: "arkn",
    aliases: ["arknights", "ak"],
    cooldown: 5,
    description: "Gacha kartu Arknights: pull, bulk, inventory, sell",
    usage: "arkn pull | arkn bulk <1-10> | arkn inv [halaman] | arkn sell <ID>",
    category: "Game",
    price: 0,
    role: 0,
  },
  async onStart({ api: bot, args, event, usersData, prefix, role }) {
    const sub = String(args[0] || "").toLowerCase();
    const nomor = event.senderNumber;
    const help = () =>
      bot.reply(
        [
          "*Arknights Gacha*",
          `${prefix}arkn pull  - tarik 1 kartu (${money(PULL_COST)})`,
          `${prefix}arkn bulk <1-${MAX_BULK}>  - tarik banyak (${money(PULL_COST)} per kartu)`,
          `${prefix}arkn inv [halaman]  - lihat inventory`,
          `${prefix}arkn sell <ID>  - jual 1 kartu sesuai ID`,
          ...((role || 0) >= 3 ? [`${prefix}arkn sync  - unduh semua data dan gambar ke server`] : []),
        ].join("\n"),
      );
    if (!sub) return help();

    if (sub === "sync") {
      if ((role || 0) < 3) return bot.reply("Perintah sync hanya untuk owner bot.");
      const mode = String(args[1] || "").toLowerCase();
      const info = store.catalogInfo();
      const pr = store.progress();
      if (mode === "status" || (pr.running && mode !== "start")) {
        const lines = ["*Status Data Arknights*"];
        lines.push(info ? `Katalog lokal : ${info.total} kartu, ${info.images} gambar (sinkron ${info.syncedAt.slice(0, 16).replace("T", " ")} UTC)` : "Katalog lokal : belum ada (pull memakai API)");
        if (pr.running) lines.push(`Sinkron berjalan: ${pr.phase === "data" ? `mengambil data (${pr.done} kartu)` : `mengunduh gambar ${pr.done}/${pr.total} (berhasil ${pr.ok}, gagal ${pr.failed})`}`);
        if (pr.failed && pr.lastError) lines.push(`Error terakhir : ${pr.lastError.slice(0, 160)}`);
        return bot.reply(lines.join("\n"));
      }
      await bot.reply("Sinkronisasi dimulai: mengambil seluruh data dan gambar Arknights ke server. Proses berjalan di latar belakang, cek dengan " + prefix + "arkn sync status");
      store
        .sync()
        .then((r) => bot.reply(`*Sinkronisasi Selesai*\nTotal kartu : ${r.total}\nGambar tersimpan : ${r.images}\nGambar gagal : ${r.failed}${store.progress().lastError ? `\\nGagal terakhir: ${store.progress().lastError}` : ""}\n\nPull dan bulk sekarang memakai data lokal.`))
        .catch((e) => bot.reply(`Sinkronisasi gagal: ${e.message || e}`));
      return;
    }

    if (sub === "pull") {
      const user = await usersData.getOrCreate(nomor);
      if (Number(user.money) < PULL_COST) return bot.reply(`Saldo tidak cukup. Pull membutuhkan ${money(PULL_COST)}, saldo Anda ${money(user.money)}.`);
      const [card] = await drawCards(1);
      if (!card) throw new Error("Respons API tidak valid");
      let after;
      try {
        after = await usersData.arknBuy(nomor, [card], PULL_COST);
      } catch (e) {
        if (e.code === "INSUFFICIENT_FUNDS") return bot.reply("Saldo tidak cukup.");
        throw e;
      }
      const image = await renderPull(card, { balance: after.money, cost: PULL_COST, owner: after.nama || event.pushName || "User" });
      return bot.reply({ image });
    }

    if (sub === "bulk") {
      const n = Math.floor(Number(args[1]));
      if (!Number.isFinite(n) || n < 1) return bot.reply(`Gunakan: ${prefix}arkn bulk <1-${MAX_BULK}>\nContoh: ${prefix}arkn bulk 5`);
      const count = Math.min(MAX_BULK, n);
      const cost = PULL_COST * count;
      const user = await usersData.getOrCreate(nomor);
      if (Number(user.money) < cost) return bot.reply(`Saldo tidak cukup. ${count} pull membutuhkan ${money(cost)}, saldo Anda ${money(user.money)}.`);
      const cards = await drawCards(count);
      if (!cards.length) throw new Error("Respons API tidak valid");
      const paid = PULL_COST * cards.length;
      let after;
      try {
        after = await usersData.arknBuy(nomor, cards, paid);
      } catch (e) {
        if (e.code === "INSUFFICIENT_FUNDS") return bot.reply("Saldo tidak cukup.");
        throw e;
      }
      const image = await renderGrid(cards, {
        title: "BULK RECRUITMENT",
        sub: `ARKNIGHTS / ${cards.length} OPERATORS`,
        chip: { w: 210, text: `TOTAL ${money(paid)}` },
        cols: cards.length > 5 ? 5 : Math.max(2, cards.length),
        footLeft: `Saldo ${money(after.money)}`,
      });
      const best = [...cards].sort((a, b) => b.star - a.star)[0];
      const value = cards.reduce((s, c) => s + c.price, 0);
      const caption = [
        "*Hasil Bulk Pull*",
        `Didapatkan oleh: ${after.nama || "User"}`,
        `Jumlah kartu   : ${cards.length}`,
        `Total biaya    : ${money(paid)}`,
        `Nilai jual     : ${money(value)}`,
        `Kartu tertinggi: ${best.name} (${best.star} bintang, ID ${best.id})`,
        `Sisa saldo     : ${money(after.money)}`,
        "",
        `Seluruh kartu tersimpan di inventory. Gunakan ${prefix}arkn inv untuk melihat koleksi.`,
      ].join("\n");
      return bot.reply({ image, caption });
    }

    if (sub === "inv" || sub === "inventory") {
      const items = await usersData.arknInventory(nomor);
      const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
      const page = Math.min(pages, Math.max(1, Math.floor(Number(args[1])) || 1));
      const slice = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      const total = items.reduce((s, c) => s + c.qty, 0);
      const value = items.reduce((s, c) => s + c.qty * c.price, 0);
      const image = await renderGrid(
        slice.map((c) => ({ id: c.cardId, name: c.name, star: c.star, type: c.type, price: c.price, image: c.image, qty: c.qty })),
        {
          title: "OPERATOR INVENTORY",
          sub: `${total} KARTU / ${items.length} UNIK / NILAI ${money(value)}`,
          chip: { w: 180, text: `HALAMAN ${page}/${pages}` },
          cols: 5,
          showQty: true,
          accent: "#38bdf8",
          footLeft: items.length ? `Jual: ${prefix}arkn sell <ID>${pages > 1 ? `   Halaman lain: ${prefix}arkn inv <n>` : ""}` : "",
        },
      );
      return bot.reply({ image });
    }

    if (sub === "sell") {
      const id = String(args[1] || "").trim();
      if (!id) return bot.reply(`Gunakan: ${prefix}arkn sell <ID>\nContoh: ${prefix}arkn sell 372S0`);
      try {
        const { card, user, left } = await usersData.arknSell(nomor, id);
        return bot.reply(
          [
            "*Penjualan Berhasil*",
            `Kartu       : ${card.name} (ID ${card.cardId}, ${card.star} bintang)`,
            `Harga jual  : ${money(card.price)}`,
            `Sisa kartu  : ${left}`,
            `Saldo Anda  : ${money(user.money)}`,
          ].join("\n"),
        );
      } catch (e) {
        if (e.code === "NOT_OWNED") return bot.reply(`Kartu dengan ID ${id} tidak ada di inventory. Cek ${prefix}arkn inv`);
        throw e;
      }
    }
    return help();
  },
};
