/**
 * Kartu pasar (LANDSCAPE 1200x675): tema terminal fintech gelap - kisi halus, aksen hijau (naik) / merah (turun),
 * panel kaca, garis area bergradien. Tanpa clip-path (resvg memotong grup clip).
 */
const { icon } = require("./icons");
const { T, clip, money, FONTS, esc } = require("./cardKit");
const { svgToPng } = require("./render");

/** Render HD: coba skala 3 (3600x2025), turun ke 2 atau 1 bila berkas terlalu besar untuk WhatsApp. */
const MAX_BYTES = 3.5 * 1024 * 1024;
async function toImage(svg, maxScale = 3) {
  let out = null;
  for (const sc of [3, 2, 1].filter((x) => x <= maxScale)) {
    out = svgToPng(svg, { scale: sc });
    if (out.length <= MAX_BYTES) return out;
  }
  return out;
}

/** Ikon SVG garis (grid 24) khusus kartu pasar. */
const ICO = {
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-5 3 3 5-7"/>',
  candle: '<path d="M7 3v3M7 16v5M17 6v3M17 18v3"/><rect x="5" y="6" width="4" height="10" rx="1"/><rect x="15" y="9" width="4" height="9" rx="1"/>',
  up: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  down: '<path d="m3 7 6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
  arrowUp: '<path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/>',
  arrowDown: '<path d="M12 4v15M5.5 12.5 12 19l6.5-6.5"/>',
  open: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  volume: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  wallet: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H19v14H5.5A2.5 2.5 0 0 1 3 16.5z"/><path d="M19 9.5h-4a2 2 0 0 0 0 4h4"/>',
  pie: '<path d="M12 3v9h9"/><path d="M20.5 15A9 9 0 1 1 9 3.5"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2c-.6-.8-1.6-1.2-2.8-1.2-1.7 0-2.8.9-2.8 2.1 0 3 5.8 1.6 5.8 4.4 0 1.3-1.2 2.2-3 2.2-1.3 0-2.4-.5-3-1.4M12 6v2M12 16v2"/>',
  bank: '<path d="M3 10 12 4l9 6zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5A3 3 0 0 1 16 10M12 13v4M8 20h8M10 17h4"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  pulse: '<path d="M3 12h4l2.5-6.5 5 13L17 12h4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  percent: '<path d="M19 5 5 19"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  cards: '<rect x="3" y="6" width="13" height="15" rx="2"/><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3H19a2 2 0 0 1 2 2v11.5a1.5 1.5 0 0 1-1.5 1.5H16"/>',
  gem: '<path d="M6 4h12l3.5 5L12 21 2.5 9z"/><path d="M2.5 9h19M9 4l-2 5 5 12M15 4l2 5-5 12"/>',
  receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  gauge: '<path d="M4 17a8.5 8.5 0 1 1 16 0"/><path d="m12 15 4-5"/><circle cx="12" cy="15" r="1.2"/>',
  alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 10v5M12 17.8v.1"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3 8 7.5 9.5 4.5-1.5 7.5-5 7.5-9.5V6z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>',
};
const ic = (name, x, y, size, color, o = {}) =>
  `<g transform="translate(${x} ${y}) scale(${(size / 24).toFixed(4)})" fill="none" stroke="${color}" stroke-width="${o.sw || 1.8}" stroke-linecap="round" stroke-linejoin="round"${o.op != null ? ` stroke-opacity="${o.op}"` : ""}>${ICO[name] || ""}</g>`;
/** Label kecil berikon: ikon di kiri, teks kapital di kanan. */
const lab = (x, y, name, text, color = MUTE) => `${ic(name, x, y - 13, 15, color)}${T(x + 22, y, text, { size: 12, weight: 600, fill: color, ls: 2 })}`;
/** Gambar persegi (cover) sebagai isi lingkaran lewat pattern - tanpa clip-path. */
const dimsOf = (buf) => {
  try {
    if (buf[0] === 0x89) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xff) {
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        i += 2 + len;
      }
    }
  } catch { /* abaikan */ }
  return null;
};
const avatarCircle = (id, buf, cx, cy, r) => {
  if (!buf || !buf.length) return "";
  const mime = buf[0] === 0xff ? "jpeg" : buf[0] === 0x89 ? "png" : null;
  const d = mime && dimsOf(buf);
  if (!d || !d.w || !d.h) return "";
  const k = Math.max((2 * r) / d.w, (2 * r) / d.h), iw = d.w * k, ih = d.h * k;
  return `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}"><image href="data:image/${mime};base64,${buf.toString("base64")}" x="${((2 * r - iw) / 2).toFixed(2)}" y="${((2 * r - ih) / 2).toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" preserveAspectRatio="none"/></pattern></defs><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})"/>`;
};

const W = 1200, H = 675;
const BG = "#070b12", PANEL = "#0e1520", EDGE = "#1f2b3b", INK = "#e9eef6", MUTE = "#7f8ea3", GOLD = "#f2b84b";
const UP = "#22c58b", DOWN = "#ef5d6c", FLAT = "#8b97a8";
const dir = (v) => (v > 0.005 ? UP : v < -0.005 ? DOWN : FLAT);

/** Harga: desimal menyesuaikan besarnya angka. */
const fmtPrice = (v) => {
  if (v == null || !Number.isFinite(v)) return "-";
  const a = Math.abs(v);
  const d = a >= 1000 ? 2 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};
const fmtQty = (q) => Number(q).toLocaleString("en-US", { maximumFractionDigits: 8 });
const pct = (v) => (v == null || !Number.isFinite(v) ? "-" : `${v > 0.005 ? "+" : v < -0.005 ? "" : ""}${Math.abs(v) < 0.005 ? "0.00" : v.toFixed(2)}%`);
const signed = (v) => `${v > 0.005 ? "+" : v < -0.005 ? "-" : ""}${money(Math.abs(v))}`;
const compact = (v) => {
  if (v == null) return "-";
  const a = Math.abs(v);
  if (a >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return v.toFixed(2);
};

const rect = (x, y, w, h, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 14}" fill="${o.fill || PANEL}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1}"` : ""}${o.op != null ? ` fill-opacity="${o.op}"` : ""}/>`;
const pill = (x, y, w, h, text, color, o = {}) =>
  `${rect(x, y, w, h, { r: h / 2, fill: color, op: 0.16, stroke: color, sw: 1 })}${T(x + w / 2, y + h / 2 + (o.size || 15) * 0.35, text, { size: o.size || 15, weight: 700, fill: color, anchor: "middle", font: FONTS.ui })}`;

function base(id, title, sub, extra = "", W = 1200, H = 675) {
  return `<defs>
  <linearGradient id="bg${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b1320"/><stop offset="1" stop-color="${BG}"/></linearGradient>
  <radialGradient id="gl${id}" cx="0.85" cy="0" r="0.9"><stop offset="0" stop-color="${GOLD}" stop-opacity="0.13"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></radialGradient>
  <pattern id="gr${id}" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#ffffff" stroke-opacity="0.035"/></pattern>${extra}
</defs>
<rect width="${W}" height="${H}" fill="url(#bg${id})"/><rect width="${W}" height="${H}" fill="url(#gr${id})"/><rect width="${W}" height="${H}" fill="url(#gl${id})"/>
${rect(14, 14, W - 28, H - 28, { r: 22, fill: "none", stroke: EDGE })}
${ic("chart", 44, 36, 22, GOLD, { sw: 2 })}${T(76, 53, title, { size: 15, weight: 700, fill: GOLD, font: FONTS.display, ls: 3 })}
${sub ? T(W - 44, 52, sub, { size: 14, weight: 600, fill: MUTE, anchor: "end", ls: 1.5 }) : ""}`;
}
const svgWrap = (inner, W = 1200, H = 675) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${inner}</svg>`;

/** Jalur garis dari deret nilai pada kotak (x,y,w,h). Mengembalikan {line, area, pts, min, max}. */
function plot(vals, x, y, w, h, pad = 0.08) {
  const v = vals.filter((n) => Number.isFinite(n));
  if (v.length < 2) return null;
  let mn = Math.min(...v), mx = Math.max(...v);
  if (mx === mn) { mx += Math.abs(mx) * 0.01 || 1; mn -= Math.abs(mn) * 0.01 || 1; }
  const span = mx - mn;
  const lo = mn - span * pad, hi = mx + span * pad;
  const pts = v.map((n, i) => [x + (i / (v.length - 1)) * w, y + h - ((n - lo) / (hi - lo)) * h]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
  return { line, area: `${line}L${x + w} ${y + h}L${x} ${y + h}Z`, pts, lo, hi, mn, mx };
}
const spark = (id, vals, x, y, w, h, color) => {
  const p = plot(vals, x, y, w, h, 0.12);
  if (!p) return `<path d="M${x} ${y + h / 2}H${x + w}" stroke="${MUTE}" stroke-opacity="0.4" stroke-width="2" stroke-dasharray="4 4"/>`;
  return `<defs><linearGradient id="sp${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
<path d="${p.area}" fill="url(#sp${id})"/><path d="${p.line}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
};

/* ---------------- GRAFIK ---------------- */
/** Susun candle dari deret titik bila API tidak menyediakan candle (maks 60 batang). */
function synthCandles(pts) {
  const v = (pts || []).filter((n) => Number.isFinite(n));
  if (v.length < 4) return null;
  const size = Math.max(1, Math.ceil(v.length / 60)), out = [];
  for (let i = 0; i < v.length; i += size) {
    const g = v.slice(Math.max(0, i - (i ? 1 : 0)), i + size);
    out.push({ o: g[0], c: g[g.length - 1], h: Math.max(...g), l: Math.min(...g) });
  }
  return out.length >= 2 ? out : null;
}

function buildGraph(d, range, ranges, style = "candle", scaleNote = "") {
  const c = dir(d.changePct ?? d.change ?? 0);
  const cx = 44, cy = 250, cw = 1112, ch = 300;
  let chart = "";
  const grid = (lo, hi) => {
    let s = "";
    for (let i = 0; i <= 4; i++) {
      const y = cy + (i / 4) * ch, val = hi - (i / 4) * (hi - lo);
      s += `<path d="M${cx} ${y}H${cx + cw - 80}" stroke="#fff" stroke-opacity="0.06" stroke-dasharray="3 6"/>${T(cx + cw, y + 5, fmtPrice(val), { size: 13, fill: MUTE, anchor: "end", font: FONTS.mono })}`;
    }
    return s;
  };
  const pw = cw - 90;
  const candles = style === "graph" ? null : (d.candles && d.candles.length >= 2 ? d.candles.slice(-80) : synthCandles(d.normalized ? [] : d.points));
  if (style === "graph" && !(d.points && d.points.length >= 2) && d.candles && d.candles.length >= 2) d = { ...d, points: d.candles.map((k) => k.c) };
  if (candles) {
    const hi0 = Math.max(...candles.map((k) => k.h)), lo0 = Math.min(...candles.map((k) => k.l));
    const span = hi0 - lo0 || hi0 * 0.02 || 1, lo = lo0 - span * 0.08, hi = hi0 + span * 0.08;
    const Y = (v) => cy + ch - ((v - lo) / (hi - lo)) * ch;
    const step = pw / candles.length, bw = Math.max(2, Math.min(14, step * 0.62));
    chart = grid(lo, hi) + candles.map((k, i) => {
      const x = cx + step * (i + 0.5), col = k.c >= k.o ? UP : DOWN;
      const top = Y(Math.max(k.o, k.c)), bot = Y(Math.min(k.o, k.c));
      return `<path d="M${x.toFixed(1)} ${Y(k.h).toFixed(1)}V${Y(k.l).toFixed(1)}" stroke="${col}" stroke-width="1.6"/><rect x="${(x - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, bot - top).toFixed(1)}" fill="${col}" rx="1"/>`;
    }).join("");
  } else {
    const p = plot(d.points, cx, cy, pw, ch, 0.1);
    if (p) {
      const last = p.pts[p.pts.length - 1];
      chart = `<defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="0.35"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>${d.normalized ? "" : grid(p.lo, p.hi)}
<path d="${p.area}" fill="url(#ga)"/><path d="${p.line}" fill="none" stroke="${c}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M${last[0].toFixed(1)} ${cy}V${cy + ch}" stroke="${c}" stroke-opacity="0.25" stroke-dasharray="3 5"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="9" fill="${c}" fill-opacity="0.2"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4.5" fill="${c}"/>`;
    } else chart = T(cx + pw / 2, cy + ch / 2, "Data grafik belum tersedia", { size: 20, fill: MUTE, anchor: "middle" });
  }
  const tabs = ranges.map((r, i) => {
    const x = W - 44 - (ranges.length - i) * 74, on = r === range;
    return `${rect(x, 70, 64, 32, { r: 16, fill: on ? GOLD : PANEL, op: on ? 1 : 0.9, stroke: on ? GOLD : EDGE })}${T(x + 32, 91, r.toUpperCase(), { size: 14, weight: 700, fill: on ? "#1a1203" : MUTE, anchor: "middle" })}`;
  }).join("");
  const stat = (i, label, val, icon, col) => {
    const x = 44 + i * 278;
    return `${rect(x, 572, 262, 70, { r: 14 })}${rect(x + 14, 584, 4, 46, { r: 2, fill: col })}${lab(x + 32, 600, icon, label, col)}${T(x + 32, 629, val, { size: 24, weight: 700, fill: INK, font: FONTS.mono })}`;
  };
  const badge = d.symbol.replace(/\..*$/, "").slice(0, 4);
  return svgWrap(`${base("g", "MARKET  /  GRAFIK", scaleNote || (style === "graph" ? "MODE GRAFIK" : "MODE CANDLESTICK"))}
${tabs}
${rect(44, 70, 92, 92, { r: 24, fill: c, op: 0.14, stroke: c })}${ic((d.type || "").match(/saham|stock/i) ? "bank" : "coin", 78, 80, 24, c, { sw: 1.8, op: 0.9 })}${T(90, 136, badge, { size: badge.length > 3 ? 20 : 24, weight: 800, fill: c, anchor: "middle", font: FONTS.display })}
${T(156, 98, clip(d.name || d.symbol, 560, 30), { size: 30, weight: 700, fill: INK })}
${T(156, 130, `${d.symbol}  ·  ${[d.type, d.exchange].filter(Boolean).join(" · ") || "Market"}`, { size: 16, weight: 600, fill: MUTE, ls: 1 })}
${T(44, 214, fmtPrice(d.price), { size: 54, weight: 700, fill: INK, font: FONTS.mono })}
${pill(44 + Math.max(300, fmtPrice(d.price).length * 32 + 20), 180, 168, 38, pct(d.changePct), c, { size: 20 })}${ic((d.changePct ?? 0) < 0 ? "arrowDown" : "arrowUp", 44 + Math.max(300, fmtPrice(d.price).length * 32 + 20) + 14, 188, 22, c, { sw: 2.4 })}
${T(W - 44, 214, d.normalized ? "" : `${signed(d.change || 0)} / ${range.toUpperCase()}`, { size: 18, weight: 600, fill: c, anchor: "end", font: FONTS.mono })}
${chart}
${stat(0, "OPEN", fmtPrice(d.open), "open", GOLD)}${stat(1, "HIGH", fmtPrice(d.high), "arrowUp", UP)}${stat(2, "LOW", fmtPrice(d.low), "arrowDown", DOWN)}${stat(3, "VOLUME", compact(d.volume), "volume", "#5aa9ff")}`);
}

/* ---------------- PORTOFOLIO ---------------- */
const PALETTE = ["#f2b84b", "#22c58b", "#5aa9ff", "#b27cff", "#ef5d6c", "#35d0e0", "#ff9a52", "#8b97a8"];
function donut(cx, cy, R, r, parts) {
  const tot = parts.reduce((a, b) => a + b.v, 0) || 1;
  let a0 = -Math.PI / 2, out = `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="#fff" stroke-opacity="0.05" stroke-width="${R - r}"/>`;
  for (const p of parts) {
    const frac = p.v / tot;
    if (frac <= 0) continue;
    const a1 = a0 + Math.min(frac, 0.9999) * Math.PI * 2, gap = frac < 0.999 ? 0.02 : 0;
    const s = a0 + gap, e = Math.max(s + 0.001, a1 - gap), large = e - s > Math.PI ? 1 : 0, m = (R + r) / 2;
    out += `<path d="M${(cx + m * Math.cos(s)).toFixed(1)} ${(cy + m * Math.sin(s)).toFixed(1)}A${m} ${m} 0 ${large} 1 ${(cx + m * Math.cos(e)).toFixed(1)} ${(cy + m * Math.sin(e)).toFixed(1)}" fill="none" stroke="${p.c}" stroke-width="${R - r}"/>`;
    a0 = a1;
  }
  return out;
}

/** rows: [{symbol,name,qty,cost,price,value,pl,plPct}] ; user: {name, level, money}; stat: {realized,trades,wins,losses} */
function buildPortfolio({ user, rows, stat, avatarBuf }) {
  const invested = rows.reduce((a, r) => a + r.cost, 0), value = rows.reduce((a, r) => a + r.value, 0);
  const unreal = value - invested, unrealPct = invested > 0 ? (unreal / invested) * 100 : 0;
  const cash = user.money || 0, equity = cash + value, c = dir(unreal);
  const parts = [...rows].sort((a, b) => b.value - a.value).map((r, i) => ({ v: r.value, c: PALETTE[Math.min(i, 7)], s: r.symbol }));
  if (cash > 0) parts.push({ v: cash, c: "#3a4658", s: "CASH" });
  const avatar = avatarCircle("avp", avatarBuf, 224, 156, 57);
  const winRate = stat.trades ? Math.round((stat.wins / stat.trades) * 100) : 0;
  // kanvas portofolio lebih lebar dan tinggi
  const PW = 1280, PH = 780, EX = PH - 675, WX = PW - 1200;
  // kartu profil (kiri)
  const left = `${rect(44, 80, 360, 551 + EX, { r: 20 })}
${rect(44, 80, 360, 6, { r: 3, fill: GOLD })}
<circle cx="224" cy="156" r="66" fill="${GOLD}" fill-opacity="0.12"/><circle cx="224" cy="156" r="60" fill="#0b1320" stroke="${GOLD}" stroke-width="3"/>${avatar || `${ic("user", 198, 130, 52, GOLD, { sw: 1.6 })}`}<circle cx="224" cy="156" r="60" fill="none" stroke="${GOLD}" stroke-width="3"/>${rect(186, 202, 76, 22, { r: 11, fill: GOLD })}${T(224, 218, `LV ${user.level ?? 1}`, { size: 13, weight: 800, fill: "#1a1203", anchor: "middle", ls: 1 })}
${T(224, 254, clip(user.name || "Trader", 320, 26), { size: 26, weight: 700, fill: INK, anchor: "middle" })}
${ic("shield", 150, 262, 16, MUTE)}${T(172, 275, "VERIFIED TRADER", { size: 12, weight: 600, fill: MUTE, ls: 2 })}
<path d="M70 292H378" stroke="${EDGE}"/><g transform="translate(0 ${Math.round(EX * 0.4)})">
${lab(70, 322, "wallet", "TOTAL EQUITY")}${T(70, 358, money(equity), { size: 34, weight: 700, fill: INK, font: FONTS.mono })}
${lab(70, 392, "up", "UNREALIZED P/L")}${T(70, 424, signed(unreal), { size: 26, weight: 700, fill: c, font: FONTS.mono })}${pill(300, 402, 78, 30, pct(unrealPct), c, { size: 14 })}
${lab(70, 458, "trophy", "REALIZED P/L")}${T(70, 488, signed(stat.realized || 0), { size: 22, weight: 700, fill: dir(stat.realized || 0), font: FONTS.mono })}
</g><g transform="translate(0 ${EX})"><path d="M70 508H378" stroke="${EDGE}"/>
${lab(70, 540, "coin", "CASH")}${T(70, 566, money(cash), { size: 20, weight: 700, fill: INK, font: FONTS.mono })}
${lab(218, 540, "pie", "INVESTED")}${T(218, 566, money(invested), { size: 20, weight: 700, fill: INK, font: FONTS.mono })}
${lab(70, 598, "swap", "TRADES")}${T(70, 620, `${stat.trades || 0}`, { size: 18, weight: 700, fill: INK, font: FONTS.mono })}
${lab(218, 598, "pulse", "WIN RATE")}${T(218, 620, `${winRate}% (${stat.wins || 0}W ${stat.losses || 0}L)`, { size: 18, weight: 700, fill: INK, font: FONTS.mono })}</g>`;
  // tabel + donut (kanan)
  const tx = 428, tw = 728 + WX;
  let right = `${rect(tx, 80, tw, 551 + EX, { r: 20 })}${ic("list", tx + 26, 98, 20, GOLD, { sw: 2 })}${T(tx + 56, 116, "HOLDINGS", { size: 14, weight: 700, fill: INK, ls: 2 })}${ic("pie", tx + tw - 44, 98, 20, MUTE)}`;
  if (!rows.length) {
    right += `${donut(tx + tw / 2, 330 + EX / 2, 90, 60, parts)}${T(tx + tw / 2, 460 + EX / 2, "Belum ada posisi", { size: 24, weight: 700, fill: INK, anchor: "middle" })}${T(tx + tw / 2, 492 + EX / 2, "Mulai dengan: stock buy btc 0.01", { size: 16, fill: MUTE, anchor: "middle", font: FONTS.mono })}`;
  } else {
    const cols = [tx + 26, tx + 210, tx + 380, tx + 560, tx + tw - 24];
    const heads = ["ASSET", "QTY", "AVG", "VALUE", "P/L"];
    right += heads.map((h, i) => T(cols[i], 150, h, { size: 12, weight: 600, fill: MUTE, ls: 2, anchor: i === 4 ? "end" : undefined })).join("") + `<path d="M${tx + 26} 160H${tx + tw - 24}" stroke="${EDGE}"/>`;
    const shown = [...rows].sort((a, b) => b.value - a.value).slice(0, 8);
    shown.forEach((r, i) => {
      const y = 200 + i * 54, col = dir(r.pl), pc = PALETTE[Math.min(i, 7)];
      right += `<circle cx="${cols[0] + 6}" cy="${y - 6}" r="6" fill="${pc}"/>${T(cols[0] + 22, y, clip(r.symbol, 120, 18), { size: 18, weight: 700, fill: INK })}${T(cols[1], y, fmtQty(r.qty), { size: 16, fill: INK, font: FONTS.mono })}${T(cols[2], y, fmtPrice(r.cost / r.qty), { size: 16, fill: MUTE, font: FONTS.mono })}${T(cols[3], y, money(r.value), { size: 16, weight: 600, fill: INK, font: FONTS.mono })}${T(cols[4], y - 6, `${signed(r.pl)}`, { size: 15, weight: 700, fill: col, anchor: "end", font: FONTS.mono })}${T(cols[4], y + 12, pct(r.plPct), { size: 12, weight: 600, fill: col, anchor: "end", font: FONTS.mono })}`;
    });
    if (rows.length > 8) right += T(cols[0], 200 + 8 * 54 - 12, `+${rows.length - 8} aset lainnya`, { size: 13, fill: MUTE });
    // legenda alokasi
    const dx = tx + 26, dy = 520 + EX;
    const total = parts.reduce((a, b) => a + b.v, 0) || 1;
    let lx = tx + 200;
    right += `<path d="M${tx + 26} ${500 + EX}H${tx + tw - 24}" stroke="${EDGE}"/>${donut(dx + 52, dy + 42, 50, 32, parts)}${T(dx + 52, dy + 47, `${rows.length}`, { size: 18, weight: 800, fill: INK, anchor: "middle", font: FONTS.display })}`;
    parts.slice(0, 6).forEach((p, i) => {
      const x = lx + (i % 3) * (190 + WX / 3), y = 548 + EX + Math.floor(i / 3) * 40;
      right += `<rect x="${x}" y="${y - 12}" width="12" height="12" rx="3" fill="${p.c}"/>${T(x + 20, y, `${clip(p.s, 80, 14)} ${((p.v / total) * 100).toFixed(1)}%`, { size: 14, weight: 600, fill: INK, font: FONTS.mono })}`;
    });
  }
  return svgWrap(`${base("p", "MARKET  /  PORTFOLIO", "PAPER TRADING", "", PW, PH)}${left}${right}`, PW, PH);
}

/* ---------------- MARKET ---------------- */
/** items: [{symbol,name,type,price,changePct,points}] untuk halaman ini; meta: {page,pages,total,live,counts:{Crypto,Saham,..},gainers,losers} */
function buildMarket(items, meta) {
  const live = meta.live;
  const col = live ? UP : DOWN;
  let s = `${rect(44, 70, 1112, 92, { r: 18 })}
<circle cx="78" cy="116" r="22" fill="${col}" fill-opacity="0.14" stroke="${col}" stroke-opacity="0.5"/>${ic("pulse", 64, 102, 28, col, { sw: 2 })}
${T(116, 108, `MARKET ${live ? "LIVE" : "OFFLINE"}`, { size: 22, weight: 700, fill: INK, font: FONTS.display, ls: 2 })}${T(116, 136, live ? "Harga diperbarui langsung dari API pasar" : "API pasar tidak merespons", { size: 14, fill: MUTE })}`;
  const kIcon = { ASET: "layers", CRYPTO: "coin", SAHAM: "bank", NAIK: "up", TURUN: "down" };
  const kpis = [["ASET", `${meta.total}`], ...Object.entries(meta.counts || {}).slice(0, 2).map(([k, v]) => [k.toUpperCase(), `${v}`]), ["NAIK", `${meta.up ?? 0}`], ["TURUN", `${meta.down ?? 0}`]];
  kpis.slice(0, 5).forEach(([k, v], i) => {
    const x = 440 + i * 142;
    s += `<path d="M${x - 14} 92V140" stroke="${EDGE}"/>${lab(x, 112, kIcon[k] || "coin", k, k === "NAIK" ? UP : k === "TURUN" ? DOWN : MUTE)}${T(x, 146, v, { size: 28, weight: 700, fill: k === "NAIK" ? UP : k === "TURUN" ? DOWN : INK, font: FONTS.mono })}`;
  });
  s += `${rect(44, 176, 1112, 440, { r: 18 })}`;
  const cx = [72, 196, 520, 640, 780, 920];
  ["#", "SIMBOL", "NAMA", "JENIS", "HARGA", "24J", "TREN"].forEach((h, i) => {
    const xs = [72, 150, 262, 510, 720, 830, 880][i];
    s += T(xs, 208, h, { size: 12, weight: 600, fill: MUTE, ls: 2, anchor: i === 4 || i === 5 ? "end" : undefined });
  });
  s += `<path d="M64 220H1136" stroke="${EDGE}"/>`;
  const rh = 38;
  items.forEach((it, i) => {
    const y = 250 + i * rh, cc = dir(it.changePct ?? 0), n = meta.offset + i + 1;
    if (i % 2 === 0) s += `<rect x="58" y="${y - 26}" width="1084" height="${rh}" rx="8" fill="#fff" fill-opacity="0.025"/>`;
    s += `${T(72, y, `${n}`, { size: 14, fill: MUTE, font: FONTS.mono })}${rect(112, y - 23, 28, 28, { r: 8, fill: cc, op: 0.14 })}${ic(/saham/i.test(it.type || "") ? "bank" : "coin", 117, y - 18, 18, cc, { sw: 1.8 })}${T(150, y, clip(it.symbol, 100, 17), { size: 17, weight: 700, fill: INK })}${T(262, y, clip(it.name || "-", 225, 15), { size: 15, fill: MUTE })}${T(510, y, clip(it.type || "-", 110, 14), { size: 14, fill: MUTE })}`;
    if (it.price != null) {
      s += `${T(720, y, fmtPrice(it.price), { size: 16, weight: 600, fill: INK, anchor: "end", font: FONTS.mono })}${T(830, y, pct(it.changePct), { size: 15, weight: 700, fill: cc, anchor: "end", font: FONTS.mono })}${spark(`m${i}`, it.points || [], 870, y - 24, 260, 28, cc)}`;
    } else s += T(720, y, "-", { size: 16, fill: MUTE, anchor: "end" });
  });
  s += ic("list", 72, 626, 16, MUTE) + T(94, 640, `Halaman ${meta.page}/${meta.pages}  ·  ${meta.total} aset`, { size: 14, weight: 600, fill: MUTE, ls: 1 }) + T(1128, 640, "stock market <hal>   stock graph <simbol>", { size: 14, fill: MUTE, anchor: "end", font: FONTS.mono });
  return svgWrap(`${base("m", "MARKET  /  OVERVIEW", `HALAMAN ${meta.page}/${meta.pages}`)}${s}`);
}

const renderGraph = (d, range, ranges, maxScale = 3, style = "candle") => toImage(buildGraph(d, range, ranges, style), maxScale);
const renderPortfolio = (data, maxScale = 3) => toImage(buildPortfolio(data), maxScale);
const renderMarket = (items, meta, maxScale = 3) => toImage(buildMarket(items, meta), maxScale);

module.exports = { kit: { ic, lab, rect, pill, base, svgWrap, toImage, dir, plot, spark, donut, PALETTE, ICO, BG, PANEL, EDGE, INK, MUTE, GOLD, UP, DOWN, FLAT }, renderGraph, renderPortfolio, renderMarket, buildGraph, buildPortfolio, buildMarket, fmtPrice, fmtQty, pct, signed };
