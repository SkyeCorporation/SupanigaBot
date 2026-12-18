/**
 * Kartu laporan pajak dan aset (1200x675): indikator pajak (gauge), total kekayaan, saldo, kartu gacha, saham.
 * Tanpa clip-path (resvg memotong grup clip).
 */
const { kit } = require("./stockCards");
const { T, clip, money, FONTS } = require("./cardKit");
const { ic, lab, rect, pill, base, svgWrap, toImage, dir, ICO, INK, MUTE, GOLD, UP, DOWN, EDGE, PANEL } = kit;

const W = 1200;
const ORANGE = "#ff9a52";
const taxTier = (pct) => (pct < 15.5 ? { n: "NORMAL", c: UP } : pct < 30 ? { n: "NAIK", c: GOLD } : pct < 60 ? { n: "TINGGI", c: ORANGE } : { n: "EKSTREM", c: DOWN });
const GAMES = { arkn: "Arknights", gi: "Genshin", ba: "Blue Archive", gfl: "Girls Frontline", gbf: "Granblue", csgo: "CS:GO" };
const GCOL = { arkn: "#5aa9ff", gi: "#f2b84b", ba: "#35d0e0", gfl: "#b27cff", gbf: "#ef5d6c", csgo: "#ff9a52" };

/** Busur setengah lingkaran (kiri ke kanan) dari fraksi f0 ke f1 (0..1). */
function arc(cx, cy, r, f0, f1, color, w) {
  const pt = (f) => { const a = Math.PI * (1 - f); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const [x0, y0] = pt(f0), [x1, y1] = pt(f1);
  if (f1 - f0 < 0.002) return "";
  return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
}

/**
 * data: { name, level, cash, cards:{arkn:{count,value},...}, stock:{value,cost,positions}, taxPct, samplePrice, sampleTotal, freeUntil, maxPct }
 */
function buildTax(d) {
  const cardsValue = Object.values(d.cards).reduce((a, g) => a + g.value, 0);
  const cardsCount = Object.values(d.cards).reduce((a, g) => a + g.count, 0);
  const stockValue = d.stock.value, stockPl = d.stock.value - d.stock.cost;
  const net = d.cash + cardsValue + stockValue;
  const tier = taxTier(d.taxPct);
  const f = Math.max(0, Math.min(1, (d.taxPct - 15) / 85));
  // ---- panel kiri: pajak ----
  const gx = 232, gy = 360, gr = 126;
  let left = `${rect(44, 80, 376, 551, { r: 20 })}${rect(44, 80, 376, 5, { r: 2.5, fill: tier.c })}
${ic("percent", 70, 104, 22, tier.c, { sw: 2 })}${T(102, 122, "TAX RATE", { size: 15, weight: 700, fill: INK, ls: 3 })}
${arc(gx, gy, gr, 0, 1, "#ffffff", 22).replace('stroke="#ffffff"', 'stroke="#ffffff" stroke-opacity="0.07"')}
${arc(gx, gy, gr, 0, f, tier.c, 22)}
${T(gx - gr, gy + 34, "15%", { size: 13, weight: 600, fill: MUTE, anchor: "middle", font: FONTS.mono })}${T(gx + gr, gy + 34, "100%+", { size: 13, weight: 600, fill: MUTE, anchor: "middle", font: FONTS.mono })}
${T(gx, gy - 28, `${Number(d.taxPct).toFixed(2)}%`, { size: 50, weight: 700, fill: INK, anchor: "middle", font: FONTS.mono })}
${T(gx, gy + 6, "PAJAK SAAT INI", { size: 12, weight: 600, fill: MUTE, anchor: "middle", ls: 2 })}
${pill(gx - 54, gy + 56, 108, 32, tier.n, tier.c, { size: 14 })}
<path d="M70 ${gy + 112}H394" stroke="${EDGE}"/>
${lab(70, gy + 142, "receipt", "CONTOH COMMAND")}
${T(70, gy + 172, `Harga ${money(d.samplePrice)}`, { size: 16, weight: 600, fill: MUTE })}${T(394, gy + 172, money(d.sampleTotal), { size: 22, weight: 700, fill: tier.c, anchor: "end", font: FONTS.mono })}
${T(70, gy + 202, d.cash > d.freeUntil ? `Saldo lebih ${money(d.cash - d.freeUntil)} dari batas ${money(d.freeUntil)}` : `Pajak naik setelah saldo > ${money(d.freeUntil)}`, { size: 13, weight: 500, fill: MUTE })}`;
  // ---- kanan atas: net worth ----
  const rx = 444, rw = 712;
  const seg = [
    { v: d.cash, c: GOLD, n: "SALDO" }, { v: cardsValue, c: "#5aa9ff", n: "KARTU" }, { v: Math.max(0, stockValue), c: UP, n: "SAHAM" },
  ];
  const tot = seg.reduce((a, b) => a + b.v, 0) || 1;
  let bx = rx + 26, bar = `<rect x="${rx + 26}" y="190" width="${rw - 52}" height="12" rx="6" fill="#fff" fill-opacity="0.06"/>`;
  seg.forEach((sg, i) => {
    const w = ((rw - 52) * sg.v) / tot;
    if (w >= 1) bar += `<rect x="${bx.toFixed(1)}" y="190" width="${Math.max(2, w - 2).toFixed(1)}" height="12" rx="${i === 0 ? 6 : 3}" fill="${sg.c}"/>`;
    bx += w;
  });
  let right = `${rect(rx, 80, rw, 140, { r: 20 })}
${lab(rx + 26, 112, "gem", "TOTAL KEKAYAAN")}${T(rx + 26, 168, money(net), { size: 50, weight: 700, fill: INK, font: FONTS.mono })}
${T(rx + rw - 26, 112, clip(d.name || "Trader", 260, 20), { size: 20, weight: 700, fill: INK, anchor: "end" })}${T(rx + rw - 26, 136, `LEVEL ${d.level ?? 1}`, { size: 13, weight: 600, fill: MUTE, anchor: "end", ls: 2 })}
${bar}`;
  // ---- tiles ----
  const tile = (i, icon, col, label, value, sub, subCol) => {
    const x = rx + i * 244;
    return `${rect(x, 236, 224, 140, { r: 18 })}${rect(x + 18, 254, 40, 40, { r: 12, fill: col, op: 0.14, stroke: col })}${ic(icon, x + 26, 262, 24, col, { sw: 1.9 })}
${T(x + 70, 280, label, { size: 12, weight: 600, fill: MUTE, ls: 2 })}${T(x + 18, 336, money(value), { size: 28, weight: 700, fill: INK, font: FONTS.mono })}${T(x + 18, 362, sub, { size: 13, weight: 600, fill: subCol || MUTE })}`;
  };
  right += tile(0, "wallet", GOLD, "SALDO DOLLAR", d.cash, `${((d.cash / tot) * 100).toFixed(1)}% dari total`);
  right += tile(1, "cards", "#5aa9ff", "ASET KARTU", cardsValue, `${cardsCount.toLocaleString("en-US")} kartu`);
  right += tile(2, "up", UP, "ASET STOCK", stockValue, d.stock.positions ? `P/L ${stockPl >= 0.005 ? "+" : stockPl <= -0.005 ? "-" : ""}${money(Math.abs(stockPl))}` : "Belum ada posisi", d.stock.positions ? dir(stockPl) : MUTE);
  // ---- breakdown kartu ----
  right += `${rect(rx, 392, rw, 239, { r: 20 })}${ic("layers", rx + 26, 410, 20, GOLD, { sw: 2 })}${T(rx + 56, 427, "INVENTORY KARTU", { size: 14, weight: 700, fill: INK, ls: 2 })}${T(rx + rw - 26, 427, `${money(cardsValue)}`, { size: 16, weight: 700, fill: MUTE, anchor: "end", font: FONTS.mono })}`;
  const maxV = Math.max(1, ...Object.values(d.cards).map((g) => g.value));
  Object.keys(GAMES).forEach((k, i) => {
    const g = d.cards[k] || { count: 0, value: 0 };
    const col = i % 2, row = Math.floor(i / 2), x = rx + 26 + col * 346, y = 456 + row * 56;
    right += `<circle cx="${x + 6}" cy="${y + 10}" r="6" fill="${GCOL[k]}"/>${T(x + 22, y + 16, GAMES[k], { size: 16, weight: 700, fill: INK })}${T(x + 322, y + 16, money(g.value), { size: 16, weight: 700, fill: INK, anchor: "end", font: FONTS.mono })}
<rect x="${x}" y="${y + 26}" width="322" height="6" rx="3" fill="#fff" fill-opacity="0.06"/>${g.value > 0 ? `<rect x="${x}" y="${y + 26}" width="${Math.max(6, (322 * g.value) / maxV).toFixed(1)}" height="6" rx="3" fill="${GCOL[k]}"/>` : ""}${T(x + 22, y + 46, `${g.count} kartu`, { size: 12, weight: 500, fill: MUTE })}`;
  });
  return svgWrap(`${base("t", "TAX  /  ASSET REPORT", "FINANCIAL STATEMENT")}${left}${right}`, W, 675);
}

const renderTax = (data, maxScale = 3) => toImage(buildTax(data), maxScale);
module.exports = { renderTax, buildTax };
