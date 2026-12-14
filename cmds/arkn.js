const { renderPull, renderGrid, money } = require("./lib/arknCards");

const BASE = process.env.ARKN_API_BASE || "https://supaniga-streamdata.lovable.app";
const PULL_COST = Number(process.env.ARKN_PULL_COST) || 12;
const MAX_BULK = 10;
const PAGE_SIZE = 10;

async function api(path) {
  const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(25000), headers: { accept: "application/json", "user-agent": "SupanigaMX" } });
  if (!res.ok) throw new Error(`API Arknights error (${res.status})`);
  return res.json();
}

function norm(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = raw.id ?? raw.card_id;
  if (id == null) return null;
  const rv = raw.rarity_value ?? parseFloat(raw.rarity);
  return {
    id: String(id),
    charId: raw.char_id || null,
    name: String(raw.name || "Unknown"),
    star: Number(raw.star) || 1,
    type: raw.type || "original",
    price: Number(raw.price) || 0,
    rarity: Number.isFinite(rv) ? rv : null,
    image: raw.image || null,
  };
}

function list(json) {
  if (Array.isArray(json)) return json;
  for (const k of ["characters", "results", "data", "items", "cards"]) {
    if (Array.isArray(json?.[k])) return json[k];
  }
  return [];
}
const single = (json) => norm(json?.character || json?.data || json?.result || json);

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
  async onStart({ api: bot, args, event, usersData, prefix }) {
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
        ].join("\n"),
      );
    if (!sub) return help();

    if (sub === "pull") {
      const user = await usersData.getOrCreate(nomor);
      if (Number(user.money) < PULL_COST) return bot.reply(`Saldo tidak cukup. Pull membutuhkan ${money(PULL_COST)}, saldo Anda ${money(user.money)}.`);
      const card = single(await api("/api/gachaPull"));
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
      const cards = list(await api(`/api/bulk?count=${count}`)).map(norm).filter(Boolean).slice(0, count);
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
