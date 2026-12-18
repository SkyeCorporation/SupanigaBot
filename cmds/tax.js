const stockApi = require("./lib/stockApi");
const { renderTax } = require("./lib/taxCard");

const GAMES = ["arkn", "gi", "ba", "gfl", "gbf", "csgo"];
const SAMPLE_PRICE = 5;
const money = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
const tidy = (t) => String(t).replace(/[ \t]{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

module.exports = {
  config: {
    name: "tax",
    aliases: ["pajak", "aset", "asset", "networth", "kekayaan"],
    cooldown: 10,
    description: "Laporan pajak dan total aset: saldo, kartu gacha, saham",
    usage: "tax",
    category: "Economy",
    price: 0,
    role: 0,
  },
  async onStart({ api: rawApi, event, usersData }) {
    const nomor = event.senderNumber;
    const me = await usersData.get(nomor).catch(() => null);
    if (!me) return rawApi.reply("Kamu belum terdaftar.");
    const { taxPercent, chargeFor } = await import("../core/tax.js");

    // total kartu semua gacha
    const cards = {};
    for (const g of GAMES) {
      const rows = (await usersData[`${g}Inventory`](nomor).catch(() => [])) || [];
      cards[g] = { count: rows.reduce((a, r) => a + (Number(r.qty) || 0), 0), value: rows.reduce((a, r) => a + (Number(r.qty) || 0) * (Number(r.price) || 0), 0) };
    }
    // saham dengan harga live (gagal -> nilai modal)
    const positions = await usersData.stockPositions(nomor).catch(() => []);
    let stockValue = 0, stockCost = 0;
    await Promise.all(positions.map(async (pos) => {
      let price = null;
      try { const d = await withTimeout(stockApi.getData(pos.symbol, "1d"), 7000); if (d.ok) price = stockApi.toGame(d).price; } catch { /* pakai modal */ }
      stockCost += pos.cost;
      stockValue += price != null ? pos.qty * price : pos.cost;
    }));

    const cash = Number(me.money) || 0;
    const taxPct = taxPercent(cash);
    const sample = chargeFor(SAMPLE_PRICE, cash);
    const cardsValue = Object.values(cards).reduce((a, g) => a + g.value, 0);
    const data = {
      name: me.nama && !/^unknown$/i.test(me.nama) ? me.nama : "Trader", level: me.level, cash, cards,
      stock: { value: stockValue, cost: stockCost, positions: positions.length },
      taxPct, samplePrice: SAMPLE_PRICE, sampleTotal: sample.total, freeUntil: Number(process.env.TAX_FREE_UNTIL) || 150,
    };
    const net = cash + cardsValue + stockValue;
    const caption = tidy([
      `*Laporan Pajak dan Aset*`,
      `Pajak saat ini: *${taxPct.toFixed(2)}%*`,
      `Saldo dollar: *${money(cash)}*`,
      `Aset kartu: *${money(cardsValue)}*`,
      `Aset stock: *${money(stockValue)}*`,
      `Total kekayaan: *${money(net)}*`,
    ].join("\n"));
    const send = async (scale) => { const image = await renderTax(data, scale); return rawApi.reply({ image, caption }); };
    try { return await send(3); } catch (e) {
      if (!/upload|media|timeout|ECONN|socket/i.test(String(e?.message || e))) throw e;
    }
    try { return await send(2); } catch (e) {
      if (!/upload|media|timeout|ECONN|socket/i.test(String(e?.message || e))) throw e;
    }
    try { return await send(1); } catch { return rawApi.reply(caption); }
  },
};
