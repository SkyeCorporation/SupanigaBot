const fs = require("node:fs");
const API = require("./lib/stockApi");
const { resolveAvatarUrl } = require("./lib/user-status");
const cards = require("./lib/stockCards");

const PAGE_SIZE = 10;
const MIN_COST = 0.01;
const money = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
// Rapikan teks WhatsApp: satu spasi saja, tanpa spasi di ujung baris, maksimal satu baris kosong.
const tidy = (t) => String(t).replace(/[ \t]{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const plain = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 8 });
const signed = (v) => `${v > 0.005 ? "+" : v < -0.005 ? "-" : ""}${money(Math.abs(v))}`;
const pct = (v) => (v == null || !Number.isFinite(v) ? "-" : Math.abs(v) < 0.005 ? "0.00%" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);
const parseNum = (s) => {
  const v = Number(String(s).replace(",", ".").replace(/^\$/, ""));
  return Number.isFinite(v) ? v : NaN;
};
const floorQty = (q) => Math.floor(q * 1e8 + 1e-6) / 1e8;

/** Foto profil user (custom /setav, atau foto WhatsApp) sebagai Buffer; null bila tidak ada. */
async function fetchAvatarBuf(api, user, event) {
  try {
    const url = await resolveAvatarUrl(api, user, { platform: event?.platform });
    if (!url) return null;
    if (String(url).startsWith("file://")) return fs.readFileSync(String(url).slice(7));
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length && b.length < 6e6 ? b : null;
  } catch { return null; }
}

async function live(symbol, range = "1d") {
  const d = await API.getData(symbol, range);
  return d.ok ? API.toGame(d) : null;
}

module.exports = {
  config: {
    name: "stock",
    aliases: ["saham", "stocks", "crypto"],
    cooldown: 4,
    description: "Trading saham dan crypto dengan harga live: buy, sell, pf, market, graph",
    usage: "stock buy <simbol> <jumlah> | sell <simbol> <jumlah|all> | pf | market [hal] | graph <simbol> [1h|1d|1w|1m|1y]",
    category: "Economy",
    price: 0,
    role: 0,
  },
  async onStart({ api: rawBot, args, event, usersData, prefix, role }) {
    const bot = Object.create(rawBot);
    bot.reply = (m) => rawBot.reply(typeof m === "string" ? tidy(m) : m && m.caption ? { ...m, caption: tidy(m.caption) } : m);
    const nomor = event.senderNumber;
    const p = `${prefix}stock`;
    const sub = String(args[0] || "").toLowerCase();

    const sendCard = async (build, caption, fallbackText) => {
      let image;
      try {
        image = await build(3);
        return await bot.reply(caption ? { image, caption } : { image });
      } catch (e) {
        if (!/upload|media|timeout|ECONN|socket/i.test(String(e?.message || e))) throw e;
        console.warn(`[stock] kirim gambar gagal (${e.message}); ulang ukuran lebih kecil`);
      }
      try {
        image = await build(2);
        return await bot.reply(caption ? { image, caption } : { image });
      } catch (e) {
        if (!/upload|media|timeout|ECONN|socket/i.test(String(e?.message || e))) throw e;
      }
      try {
        image = await build(1);
        return await bot.reply(caption ? { image, caption } : { image });
      } catch (e) {
        if (!fallbackText) throw e;
        return bot.reply(fallbackText);
      }
    };
    const help = () =>
      bot.reply([
        "*Stock & Crypto*",
        `*${p} buy <simbol> <jumlah>* beli, contoh ${p} buy btc 0.03`,
        `*${p} buy <simbol> $<modal>* beli dengan nominal, contoh ${p} buy sol $50`,
        `*${p} sell <simbol> <jumlah|all>* jual, contoh ${p} sell btc 0.03`,
        `*${p} pf* portofolio, untung dan rugi`,
        `*${p} market [halaman]* status dan daftar semua aset`,
        `*${p} graph <simbol> [1h|1d|1w|1m|1y]* grafik aset`,
        `*${p} change candlestick* atau *${p} change graph* ganti tampilan grafik`,
        "Harga mengikuti pasar secara langsung.",
      ].join("\n"));
    const unavailable = (e) => bot.reply(`API pasar sedang tidak bisa dihubungi (${String(e?.message || e).slice(0, 80)}). Coba lagi sebentar lagi.`);
    const notFound = async (sym) => {
      let hint = "";
      try {
        const r = (await API.search(sym)).slice(0, 5);
        if (r.length) hint = `\nMungkin maksud kamu: ${r.map((x) => `*${x.symbol}*`).join(", ")}`;
      } catch { /* abaikan */ }
      return bot.reply(`Simbol *${sym.toUpperCase()}* tidak ditemukan.${hint}\nLihat daftar dengan *${p} market*.`);
    };

    if (!sub || ["help", "menu"].includes(sub)) return help();

    /* ---------- BUY ---------- */
    if (sub === "buy" || sub === "beli") {
      const sym = String(args[1] || "").toUpperCase();
      const amt = String(args[2] || "");
      if (!sym || !amt) return bot.reply(`Format: *${p} buy <simbol> <jumlah>*\nContoh: *${p} buy btc 0.03*`);
      let d;
      try { d = await live(sym); } catch (e) { return unavailable(e); }
      if (!d) return notFound(sym);
      const price = d.price;
      let qty, cost;
      if (amt.startsWith("$")) {
        const budget = parseNum(amt);
        if (!(budget > 0)) return bot.reply("Nominal tidak valid.");
        qty = floorQty(budget / price);
        cost = Math.round(qty * price * 100) / 100;
      } else {
        qty = parseNum(amt);
        if (!(qty > 0)) return bot.reply("Jumlah harus angka lebih dari 0.");
        qty = floorQty(qty);
        cost = Math.round(qty * price * 100) / 100;
      }
      if (!(qty > 0) || cost < MIN_COST) return bot.reply(`Nilai pembelian terlalu kecil (minimal ${money(MIN_COST)}).`);
      const me = await usersData.get(nomor).catch(() => null);
      if (!me) return bot.reply("Kamu belum terdaftar.");
      if ((me.money || 0) + 1e-9 < cost) return bot.reply(`Saldo tidak cukup.\nButuh *${money(cost)}* untuk ${plain(qty)} *${d.symbol}*, saldo kamu *${money(me.money || 0)}*.`);
      try { await usersData.stockBuy(nomor, d.symbol, d.name, qty, cost); }
      catch (e) { if (e.code === "INSUFFICIENT_FUNDS") return bot.reply("Saldo tidak cukup."); throw e; }
      const pos = (await usersData.stockPositions(nomor)).find((x) => x.symbol === d.symbol);
      return bot.reply([
        `*Pembelian berhasil*`,
        `Aset: *${d.symbol}*${d.name ? ` (${d.name})` : ""}`,
        `Jumlah: *${plain(qty)}*`,
        `Harga: *${cards.fmtPrice(price)}*`,
        `Total: *${money(cost)}*`,
        pos ? `Kepemilikan: *${plain(pos.qty)}* (rata-rata ${cards.fmtPrice(pos.cost / pos.qty)})` : "",
        `Cek hasilnya dengan *${p} pf*`,
      ].filter(Boolean).join("\n"));
    }

    /* ---------- SELL ---------- */
    if (sub === "sell" || sub === "jual") {
      const sym = String(args[1] || "").toUpperCase();
      const amt = String(args[2] || "").toLowerCase();
      if (!sym || !amt) return bot.reply(`Format: *${p} sell <simbol> <jumlah|all>*\nContoh: *${p} sell btc 0.03*`);
      const positions = await usersData.stockPositions(nomor);
      const pos = positions.find((x) => x.symbol === sym);
      if (!pos) return bot.reply(`Kamu tidak punya *${sym}*. Lihat milikmu dengan *${p} pf*.`);
      let qty = amt === "all" || amt === "semua" ? pos.qty : parseNum(amt);
      if (!(qty > 0)) return bot.reply("Jumlah harus angka lebih dari 0 atau *all*.");
      if (qty > pos.qty + 1e-9) return bot.reply(`Kepemilikan *${sym}* hanya *${plain(pos.qty)}*.`);
      if (qty > pos.qty - 1e-8) qty = pos.qty; else qty = floorQty(qty);
      let d;
      try { d = await live(sym); } catch (e) { return unavailable(e); }
      if (!d) return bot.reply(`Harga *${sym}* tidak tersedia sekarang. Coba lagi.`);
      const proceeds = Math.round(qty * d.price * 100) / 100;
      let r;
      try { r = await usersData.stockSell(nomor, sym, qty, proceeds); }
      catch (e) { if (e.code === "NOT_ENOUGH" || e.code === "NO_POSITION") return bot.reply("Kepemilikan tidak cukup."); throw e; }
      const plPct = r.cost > 0 ? (r.pl / r.cost) * 100 : 0;
      return bot.reply([
        `*Penjualan berhasil*`,
        `Aset: *${sym}*`,
        `Jumlah: *${plain(r.qty)}*`,
        `Harga: *${cards.fmtPrice(d.price)}*`,
        `Diterima: *${money(r.proceeds)}*`,
        `${r.pl >= 0 ? "Profit" : "Loss"}: *${signed(r.pl)}* (${pct(plPct)})`,
        `Saldo: *${money(r.user?.money || 0)}*`,
      ].join("\n"));
    }

    /* ---------- PORTFOLIO ---------- */
    if (["pf", "portfolio", "portofolio", "p"].includes(sub)) {
      const me = await usersData.get(nomor).catch(() => null);
      if (!me) return bot.reply("Kamu belum terdaftar.");
      const positions = await usersData.stockPositions(nomor);
      const stat = await usersData.stockStat(nomor);
      let rows = [];
      let stale = 0;
      await Promise.all(positions.map(async (pos) => {
        let price = null;
        try { price = (await live(pos.symbol))?.price ?? null; } catch { /* pakai modal */ }
        if (price == null) { stale++; price = pos.qty > 0 ? pos.cost / pos.qty : 0; }
        const value = pos.qty * price, pl = value - pos.cost;
        rows.push({ symbol: pos.symbol, name: pos.name, qty: pos.qty, cost: pos.cost, price, value, pl, plPct: pos.cost > 0 ? (pl / pos.cost) * 100 : 0 });
      }));
      rows.sort((a, b) => b.value - a.value);
      const invested = rows.reduce((a, r) => a + r.cost, 0), value = rows.reduce((a, r) => a + r.value, 0), pl = value - invested;
      const text = [
        `*Portofolio ${me.nama || ""}*`.trim(),
        `Nilai aset: *${money(value)}*`,
        `Modal: *${money(invested)}*`,
        `${pl >= 0 ? "Profit" : "Loss"}: *${signed(pl)}* (${pct(invested > 0 ? (pl / invested) * 100 : 0)})`,
        `Saldo: *${money(me.money || 0)}*`,
        stale ? `Catatan: ${stale} harga tidak terbaca, dihitung dari modal.` : "",
      ].filter(Boolean).join("\n");
      const avatarBuf = await fetchAvatarBuf(rawBot, me, event);
      const data = { user: { name: me.nama && !/^unknown$/i.test(me.nama) ? me.nama : "Trader", level: me.level, money: me.money }, rows, stat, avatarBuf };
      return sendCard((sc) => cards.renderPortfolio(data, sc), text, text);
    }

    /* ---------- MARKET ---------- */
    if (["market", "m", "pasar"].includes(sub)) {
      let all;
      try { all = await API.catalog(); } catch (e) { return unavailable(e); }
      const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
      const page = Math.min(pages, Math.max(1, parseInt(args[1], 10) || 1));
      const slice = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      let liveOk = false;
      const items = await Promise.all(slice.map(async (a) => {
        try {
          const d = await live(a.symbol);
          if (d) { liveOk = true; return { ...a, name: a.name || d.name || "", price: d.price, changePct: d.changePct, points: d.points }; }
        } catch { /* lewati */ }
        return { ...a };
      }));
      const counts = {};
      for (const a of all) counts[a.type] = (counts[a.type] || 0) + 1;
      const up = items.filter((i) => (i.changePct ?? 0) > 0).length, down = items.filter((i) => (i.changePct ?? 0) < 0).length;
      const meta = { page, pages, total: all.length, offset: (page - 1) * PAGE_SIZE, live: liveOk, counts, up, down };
      const text = [
        `*Market ${liveOk ? "Live" : "Offline"}*`,
        `Total aset: *${all.length}* (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")})`,
        `Halaman *${page}/${pages}*${page < pages ? ` - lanjut dengan *${p} market ${page + 1}*` : ""}`,
      ].join("\n");
      return sendCard((sc) => cards.renderMarket(items, meta, sc), text, text + "\n" + items.map((i) => `${i.symbol} ${i.price != null ? cards.fmtPrice(i.price) : "-"} ${cards.pct(i.changePct)}`).join("\n"));
    }

    /* ---------- CHANGE (gaya grafik) ---------- */
    if (["change", "ubah", "mode", "style", "ganti"].includes(sub)) {
      const v = String(args[1] || "").toLowerCase();
      const cur = (await usersData.stockStat(nomor)).style === "graph" ? "graph" : "candle";
      if (!v) return bot.reply(`Tampilan grafik sekarang: *${cur === "graph" ? "graph (garis)" : "candlestick"}*\nGanti dengan *${p} change candlestick* atau *${p} change graph*`);
      const next = /^(candle|candlestick|lilin|candles)$/.test(v) ? "candle" : /^(graph|grafik|line|garis|chart)$/.test(v) ? "graph" : null;
      if (!next) return bot.reply(`Pilihan tidak dikenal. Gunakan *${p} change candlestick* atau *${p} change graph*`);
      await usersData.stockSetStyle(nomor, next);
      return bot.reply(`Tampilan grafik diganti ke *${next === "graph" ? "graph (garis)" : "candlestick"}*.\nCoba *${p} graph btc*`);
    }

    /* ---------- GRAPH ---------- */
    if (["graph", "grafik", "chart", "g"].includes(sub)) {
      const sym = String(args[1] || "").toUpperCase();
      if (!sym) return bot.reply(`Format: *${p} graph <simbol> [1h|1d|1w|1m|1y]*\nContoh: *${p} graph btc 1w*`);
      const rg = String(args[2] || "1d").toLowerCase();
      const range = API.RANGES.includes(rg) ? rg : "1d";
      let d;
      try { d = await live(sym, range); } catch (e) { return unavailable(e); }
      if (!d) return notFound(sym);
      const style = (await usersData.stockStat(nomor)).style === "graph" ? "graph" : "candle";
      const text = [
        `*${d.symbol}*${d.name ? ` - ${d.name}` : ""}`,
        `Harga: *${cards.fmtPrice(d.price)}* (${pct(d.changePct)} / ${range})`,
        d.high != null && d.low != null ? `High ${cards.fmtPrice(d.high)} - Low ${cards.fmtPrice(d.low)}` : "",
      ].filter(Boolean).join("\n");
      return sendCard((sc) => cards.renderGraph(d, range, API.RANGES, sc, style), text, text);
    }

    /* ---------- RAW (admin, bantu cek bentuk JSON API) ---------- */
    if (sub === "raw" && role >= 2) {
      const sym = String(args[1] || "BTC").toUpperCase();
      try {
        const d = await API.getData(sym, "1d", { fresh: true });
        const s = JSON.stringify(d.raw, (k, v) => (Array.isArray(v) && v.length > 3 ? [...v.slice(0, 3), `...(${v.length} item)`] : v), 1).slice(0, 3000);
        return bot.reply(`*RAW ${sym}*\nterbaca: price=${d.price} open=${d.open} high=${d.high} low=${d.low} change=${d.changePct} titik=${d.points.length} candle=${d.candles.length}\n\n${s}`);
      } catch (e) { return unavailable(e); }
    }

    return help();
  },
};
