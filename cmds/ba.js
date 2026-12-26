const sellAll = require("./lib/sellAll");
const { renderPull, renderGrid, money } = require("./lib/baCards");

const store = require("./lib/baStore");
const merge = require("./lib/baMerge");

const PULL_COST = Number(process.env.BA_PULL_COST) || 12.5;
const MAX_BULK = 10;
const PAGE_SIZE = 10;

const norm = store.norm;
const list = store.list;
const api = (p) => store.apiGet(p);
const single = (json) => norm(json?.character || json?.data || json?.result || json);

/** Boost hanya aktif bila flag boost user di database bernilai true. */
const isBoosted = async (usersData, nomor) => (await usersData.get(nomor).catch(() => null))?.boost === true;

/** Undian selalu dari API (peluang sama persis dengan web). Katalog lokal hanya cadangan bila API gagal. */
async function drawCards(count, boost = false) {
  try {
    let cards;
    if (count === 1) {
      const card = single(await api("/api/bluearchive/gachaPull" + (boost ? "?boost=true" : "")));
      cards = card ? [card] : [];
    } else {
      cards = list(await api(`/api/bluearchive/bulk?count=${count}${boost ? "&boost=true" : ""}`)).map(norm).filter(Boolean).slice(0, count);
    }
    if (cards.length) return cards;
  } catch (e) {
    console.warn(`[ba] API undian gagal (${e.message}); memakai katalog lokal`);
  }
  return store.pickLocal(count) || [];
}

// Rapikan teks WhatsApp: satu spasi saja, tanpa spasi di ujung baris, maksimal satu baris kosong.
const tidy = (t) => String(t).replace(/[ \t]{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

const plural = (n, w) => `${n} ${w}`;
const ids = (args) => args.join(" ").split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

module.exports = {
  hasPendingSelection: sellAll.hasPending,
  onReply: sellAll.onReply,
  config: {
    name: "ba",
    aliases: ["bluearchive", "schale"],
    cooldown: 5,
    description: "Gacha kartu Blue Archive: pull, bulk, inv, show, merge, lock, unlock, sell, sellc, sells, sellall",
    usage: "ba pull | bulk <1-10> | inv [hal] | show <ID> | merge <ID> | lock <ID> | unlock <ID> | sell <ID> | sellc <ID, ID> | sells <bintang, bintang> | sellall",
    category: "Gacha",
    price: 0,
    role: 0,
    groupOnly: true,
  },
  async onStart({ api: rawBot, args, event, usersData, prefix, role }) {
    const sub = String(args[0] || "").toLowerCase();
    const bot = Object.create(rawBot);
    bot.reply = (m) => rawBot.reply(typeof m === "string" ? tidy(m) : m && m.caption ? { ...m, caption: tidy(m.caption) } : m);
    const nomor = event.senderNumber;
    const p = `${prefix}ba`;
    // Kirim kartu; kalau upload media ke WhatsApp gagal, ulangi dengan gambar lebih kecil (skala 1).
    const sendCard = async (build, caption, fallbackText) => {
      let image;
      try {
        image = await build(2);
        return await bot.reply(caption ? { image, caption } : { image });
      } catch (e) {
        if (!/upload|media|timeout|ECONN|socket/i.test(String(e?.message || e))) throw e;
        console.warn(`[ba] kirim gambar gagal (${e.message}, ${image ? Math.round(image.length / 1024) : "?"} KB); ulang dengan ukuran lebih kecil`);
      }
      try {
        image = await build(1);
        return await bot.reply(caption ? { image, caption } : { image });
      } catch (e) {
        console.warn(`[ba] kirim ulang gagal (${e.message}, ${image ? Math.round(image.length / 1024) : "?"} KB)`);
        if (!fallbackText) throw e;
        return bot.reply(`${fallbackText}\n\nGambar kartu gagal dikirim (upload ke WhatsApp bermasalah). Hasilnya tetap tersimpan.`);
      }
    };
    const help = () =>
      bot.reply(
        [
          "*Blue Archive Gacha*",
          `*${p} pull* tarik 1 kartu (${money(PULL_COST)})`,
          `*${p} bulk <1-${MAX_BULK}>* tarik banyak (${money(PULL_COST)} per kartu)`,
          `*${p} inv [halaman]* lihat inventory`,
          `*${p} show <ID>* tampilkan kartu yang dimiliki`,
          `*${p} merge [ID]* gabung 3 kartu sama jadi 1 kartu bintang lebih tinggi (tanpa ID: lihat peluang)`,
          `*${p} lock <ID>* kunci kartu agar tidak terjual`,
          `*${p} unlock <ID>* buka kunci kartu`,
          `*${p} sell <ID>* jual 1 kartu`,
          `*${p} sellc <ID, ID, ID>* jual banyak kartu`,
          `*${p} sellall* jual semua kartu yang tidak terkunci (konfirmasi Yes/Ya)`,
          `*${p} sells <bintang, bintang>* jual semua kartu dengan jumlah bintang tertentu`,
        ].join("\n"),
      );
    if (!sub) return help();

    if (sub === "sync") {
      return bot.reply("Perintah sync tidak dipakai di sini. Data dan gambar diambil langsung dari API tanpa disimpan di server.");
    }
    if (sub === "pull") {
      const user = await usersData.getOrCreate(nomor);
      if (Number(user.money) < PULL_COST) return bot.reply(`Saldo tidak cukup. Pull membutuhkan ${money(PULL_COST)}, saldo Anda ${money(user.money)}.`);
      const [card] = await drawCards(1, await isBoosted(usersData, nomor));
      if (!card) throw new Error("Respons API tidak valid");
      let after;
      try {
        after = await usersData.baBuy(nomor, [card], PULL_COST);
      } catch (e) {
        if (e.code === "INSUFFICIENT_FUNDS") return bot.reply("Saldo tidak cukup.");
        throw e;
      }
      return sendCard((maxScale) => renderPull(card, { balance: after.money, cost: PULL_COST, owner: after.nama || event.pushName || "User", maxScale }), null,
        `*Hasil Pull*\n*Kartu:* ${card.name} (ID ${card.id})\n*Bintang:* ${card.star}\n*Nilai jual:* ${money(card.price)}\n*Sisa saldo:* ${money(after.money)}`);
    }

    if (sub === "bulk") {
      const n = Math.floor(Number(args[1]));
      if (!Number.isFinite(n) || n < 1) return bot.reply(`Gunakan: ${p} bulk <1-${MAX_BULK}>\nContoh: ${p} bulk 5`);
      const count = Math.min(MAX_BULK, n);
      const cost = PULL_COST * count;
      const user = await usersData.getOrCreate(nomor);
      if (Number(user.money) < cost) return bot.reply(`Saldo tidak cukup. ${count} pull membutuhkan ${money(cost)}, saldo Anda ${money(user.money)}.`);
      const cards = await drawCards(count, await isBoosted(usersData, nomor));
      if (!cards.length) throw new Error("Respons API tidak valid");
      const paid = PULL_COST * cards.length;
      let after;
      try {
        after = await usersData.baBuy(nomor, cards, paid);
      } catch (e) {
        if (e.code === "INSUFFICIENT_FUNDS") return bot.reply("Saldo tidak cukup.");
        throw e;
      }
      const build = (maxScale) => renderGrid(cards, {
        maxScale,
        title: "RECRUITMENT RESULTS",
        sub: `BLUE ARCHIVE / ${cards.length} STUDENTS`,
        chip: { w: 210, text: `TOTAL ${money(paid)}` },
        cols: cards.length > 5 ? 5 : Math.max(2, cards.length),
        footLeft: `Didapatkan oleh ${after.nama || event.pushName || "User"}`,
      });
      const best = [...cards].sort((a, b) => b.star - a.star)[0];
      const value = cards.reduce((sum, c) => sum + c.price, 0);
      const caption = [
        "*Hasil Bulk Pull*",
        `*Didapatkan oleh:* ${after.nama || "User"}`,
        `*Jumlah kartu:* ${cards.length}`,
        `*Total biaya:* ${money(paid)}`,
        `*Nilai jual:* ${money(value)}`,
        `*Kartu tertinggi:* ${best.name} (${best.star} bintang, ID ${best.id})`,
        `*Sisa saldo:* ${money(after.money)}`,
        `Seluruh kartu tersimpan di inventory. Gunakan ${p} inv untuk melihat koleksi.`,
      ].join("\n");
      return sendCard(build, caption, caption);
    }

    if (sub === "inv" || sub === "inventory") {
      const items = await usersData.baInventory(nomor);
      const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
      const page = Math.min(pages, Math.max(1, Math.floor(Number(args[1])) || 1));
      const slice = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      const total = items.reduce((sum, c) => sum + c.qty, 0);
      const value = items.reduce((sum, c) => sum + c.qty * c.price, 0);
      const build = (maxScale) => renderGrid(
        slice.map((c) => ({ id: c.cardId, name: c.name, star: c.star, type: c.type, price: c.price, image: c.image, qty: c.qty, locked: c.locked })),
        {
          maxScale,
          title: "STUDENT ROSTER",
          sub: `${total} KARTU / ${items.length} UNIK / NILAI ${money(value)}`,
          chip: { w: 180, text: `HALAMAN ${page}/${pages}` },
          cols: 5,
          showQty: true,
          accent: "#38bdf8",
          footLeft: items.length ? `Jual: ${p} sell <ID> / Kunci: ${p} lock <ID>${pages > 1 ? ` / Halaman: ${p} inv <n>` : ""}` : "",
        },
      );
      return sendCard(build, null, [`*Inventory*`, `*Total kartu:* ${total}`, `*Jenis:* ${items.length}`, `*Nilai:* ${money(value)}`, ...slice.map((c) => `- ${c.name} (ID ${c.cardId}, ${c.star} bintang) x${c.qty}${c.locked ? " [terkunci]" : ""}`)].join("\n"));
    }

    if (sub === "show") {
      const id = String(args[1] || "").trim();
      if (!id) return bot.reply(`Gunakan: ${p} show <ID>\nContoh: ${p} show 372S0`);
      const row = await usersData.baCard(nomor, id);
      if (!row) return bot.reply(`Kartu dengan ID ${id} tidak ada di inventory. Cek ${p} inv`);
      const user = await usersData.getOrCreate(nomor);
      return sendCard((maxScale) => renderPull(
        { id: row.cardId, name: row.name, star: row.star, type: row.type, price: row.price, rarity: null, image: row.image },
        { owner: user.nama || event.pushName || "User", mode: "show", qty: row.qty, locked: !!row.locked, maxScale },
      ));
    }

    if (sub === "merge") {
      const pct = (v) => `${Math.round(v * 100)}%`;
      const id = String(args[1] || "").trim();
      if (!id) {
        const lines = ["*Merge Blue Archive*", "Gabungkan 3 kartu dengan ID dan bintang yang sama persis menjadi 1 kartu dengan 1 bintang lebih tinggi (maks 5 bintang).", ""];
        for (const t of merge.table()) lines.push(`Ke bintang ${t.star}: peluang ${pct(t.chance)}, harga jual x${t.mult}`);
        lines.push("", `Biaya ${pct(merge.FEE_RATE)} dari harga kartu hasil, tidak kembali bila gagal.`);
        lines.push("Gagal: 3 kartu menyusut jadi 1 kartu.");
        lines.push("Kartu hasil merge ber-ID <ID>B<bintang> (contoh 372B2) dan otomatis terkunci.");
        lines.push(`Pakai: ${p} merge <ID>`);
        return bot.reply(lines.join("\n"));
      }
      const row = await usersData.baCard(nomor, id);
      if (!row) return bot.reply(`Kartu dengan ID ${id} tidak ada di inventory. Cek ${p} inv`);
      const plan = merge.plan(row);
      if (!plan.ok) return bot.reply(`${row.name} sudah bintang maksimal (${merge.MAX_STAR}).`);
      if (row.qty < merge.NEED) return bot.reply(`Merge butuh ${merge.NEED} kartu yang sama persis. ${row.name} (ID ${row.cardId}) baru ${row.qty}.`);
      const success = Math.random() < plan.chance;
      const result = { cardId: plan.newId, star: plan.nextStar, price: plan.newPrice };
      let out;
      try {
        out = await usersData.baMerge(nomor, row.cardId, { fee: plan.fee, success, result });
      } catch (e) {
        if (e.code === "INSUFFICIENT_FUNDS") return bot.reply(`Saldo tidak cukup. Biaya merge ${money(plan.fee)}.`);
        if (e.code === "NEED_THREE") return bot.reply(`Merge butuh ${merge.NEED} kartu yang sama persis.`);
        if (e.code === "NOT_OWNED") return bot.reply(`Kartu dengan ID ${id} tidak ada di inventory.`);
        throw e;
      }
      if (!success) {
        return bot.reply([
          "*Merge gagal*",
          `${row.name} (ID ${row.cardId}) ${plan.star} -> ${plan.nextStar} bintang (peluang ${pct(plan.chance)}).`,
          `${merge.NEED} kartu menyusut jadi 1 kartu.`,
          `Biaya: ${money(plan.fee)}`,
          `Saldo Anda: ${money(out.user.money)}`,
        ].join("\n"));
      }
      const user = out.user;
      const caption = [
        "*Merge berhasil*",
        `${row.name}: ${plan.star} -> ${plan.nextStar} bintang (ID ${plan.newId})`,
        `Harga jual: ${money(row.price)} -> ${money(plan.newPrice)}`,
        `Biaya: ${money(plan.fee)} / Saldo Anda: ${money(user.money)}`,
        "Kartu hasil merge dikunci otomatis.",
      ].join("\n");
      return sendCard((maxScale) => renderPull(
        { id: plan.newId, name: row.name, star: plan.nextStar, type: row.type, price: plan.newPrice, rarity: null, image: row.image },
        { owner: user.nama || event.pushName || "User", mode: "merge", qty: 1, locked: true, maxScale },
      ), caption, caption);
    }

    if (sub === "lock" || sub === "unlock") {
      const lock = sub === "lock";
      const list2 = ids(args.slice(1));
      if (!list2.length) return bot.reply(`Gunakan: ${p} ${sub} <ID>\nContoh: ${p} ${sub} 372S0`);
      const done = [];
      const missing = [];
      for (const id of list2) {
        const row = await usersData.baSetLock(nomor, id, lock);
        if (row) done.push(`${row.name} (ID ${row.cardId})`);
        else missing.push(id);
      }
      const lines = [];
      if (done.length) lines.push(`*Kartu ${lock ? "dikunci" : "dibuka kuncinya"}:* ${done.join(", ")}`);
      if (lock && done.length) lines.push("Kartu terkunci tidak akan ikut terjual.");
      if (missing.length) lines.push(`*Tidak ditemukan:* ${missing.join(", ")}`);
      return bot.reply(lines.join("\n"));
    }

    if (sub === "sellall") return sellAll.start({ type: "ba", usersData, event, reply: (m) => bot.reply(m), prefix });

    if (sub === "sell") {
      const id = String(args[1] || "").trim();
      if (!id) return bot.reply(`Gunakan: ${p} sell <ID>\nContoh: ${p} sell 372S0`);
      try {
        const { card, user, left } = await usersData.baSell(nomor, id);
        return bot.reply(
          [
            "*Penjualan berhasil*",
            `*Kartu:* ${card.name} (ID ${card.cardId}, ${card.star} bintang)`,
            `*Harga jual:* ${money(card.price)}`,
            `*Sisa kartu:* ${left}`,
            `*Saldo Anda:* ${money(user.money)}`,
          ].join("\n"),
        );
      } catch (e) {
        if (e.code === "NOT_OWNED") return bot.reply(`Kartu dengan ID ${id} tidak ada di inventory. Cek ${p} inv`);
        if (e.code === "LOCKED") return bot.reply(`Kartu ${e.card.name} (ID ${e.card.cardId}) sedang terkunci. Buka dengan ${p} unlock ${e.card.cardId}`);
        throw e;
      }
    }

    const report = (title, r) => {
      const lines = [`*${title}*`];
      if (r.sold.length) {
        const cnt = r.sold.reduce((sum, c) => sum + c.took, 0);
        lines.push(`*Terjual:* ${plural(cnt, "kartu")} dari ${r.sold.length} jenis`);
        for (const c of r.sold.slice(0, 15)) lines.push(`- ${c.name} (ID ${c.cardId}, ${c.star} bintang) x${c.took}: ${money(c.gain)}`);
        if (r.sold.length > 15) lines.push(`- dan ${r.sold.length - 15} jenis lainnya`);
        lines.push(`*Total diterima:* ${money(r.total)}`);
        lines.push(`*Saldo Anda:* ${money(r.user.money)}`);
      } else lines.push("Tidak ada kartu yang terjual.");
      if (r.locked.length) lines.push(`*Dilewati (terkunci):* ${r.locked.map((c) => `${c.name} (ID ${c.cardId})`).join(", ")}`);
      if (r.missing?.length) lines.push(`*Tidak ditemukan:* ${r.missing.join(", ")}`);
      return lines.join("\n");
    };

    if (sub === "sellc") {
      const list2 = ids(args.slice(1));
      if (!list2.length) return bot.reply(`Gunakan: ${p} sellc <ID, ID, ID>\nContoh: ${p} sellc 372S0, 450, 363`);
      // ID yang ditulis berulang = jual lebih dari 1 lembar.
      const counts = new Map();
      for (const id of list2) counts.set(id.toUpperCase(), (counts.get(id.toUpperCase()) || 0) + 1);
      const r = await usersData.baSellMany(nomor, [...counts].map(([id, count]) => ({ id, count })));
      return bot.reply(report("Penjualan banyak", r));
    }

    if (sub === "sells") {
      const stars = [...new Set(ids(args.slice(1)).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6))];
      if (!stars.length) return bot.reply(`Gunakan: ${p} sells <bintang, bintang>\nContoh: ${p} sells 3\n${p} sells 3, 2, 1`);
      const r = await usersData.baSellByStars(nomor, stars);
      return bot.reply(report(`Jual semua kartu bintang ${stars.join(", ")}`, { ...r, missing: [] }));
    }
    return help();
  },
};
