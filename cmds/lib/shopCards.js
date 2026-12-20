/**
 * Kartu Market Shop: daftar penjualan (grid) dan detail satu listing. Tanpa clip-path (resvg memotong grup clip);
 * gambar item diisi lewat <pattern> pada rect.
 */
const { kit } = require("./stockCards");
const { T, clip, FONTS, starPath, esc } = require("./cardKit");
const { ic, rect, pill, base, svgWrap, toImage, ICO, INK, MUTE, GOLD, UP, EDGE, PANEL } = kit;

Object.assign(ICO, {
  store: '<path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5 12.5V20h14v-7.5M10 20v-4.5h4V20"/>',
  tag: '<path d="M3 12.5V4h8.5L21 13.5 13.5 21z"/><circle cx="7.8" cy="8.3" r="1.3"/>',
  seller: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>',
  hash: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  coinS: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2c-.6-.8-1.6-1.2-2.8-1.2-1.7 0-2.8.9-2.8 2.1 0 3 5.8 1.6 5.8 4.4 0 1.3-1.2 2.2-3 2.2-1.3 0-2.4-.5-3-1.4M12 6v2M12 16v2"/>',
});

/** base() memakai ikon chart di judul; ganti dengan ikon toko. */
const hdr = (svg) => svg.replace(ic("chart", 44, 36, 22, GOLD, { sw: 2 }), ic("store", 44, 36, 22, GOLD, { sw: 2 }));
const LABEL = { arkn: "ARKNIGHTS", gi: "GENSHIN", ba: "BLUE ARCHIVE", gfl: "GIRLS FRONTLINE", gbf: "GRANBLUE", csgo: "CS:GO" };
const GCOL = { arkn: "#5aa9ff", gi: "#f2b84b", ba: "#35d0e0", gfl: "#b27cff", gbf: "#ef5d6c", csgo: "#ff9a52" };
const STORE = {
  arkn: () => require("./arknStore"), gi: () => require("./giStore"), ba: () => require("./baStore"),
  gfl: () => require("./gflStore"), gbf: () => require("./gbfStore"), csgo: () => require("./csgoStore"),
};
const fmt = (n) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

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

/** Rect berisi gambar (cover, fokus ke bagian atas) lewat pattern. Placeholder bila gambar tidak ada. */
function coverRect(id, buf, x, y, w, h, r, color) {
  const mime = buf && (buf[0] === 0xff ? "jpeg" : buf[0] === 0x89 ? "png" : null);
  const d = mime && dimsOf(buf);
  if (!d || !d.w || !d.h) {
    return `${rect(x, y, w, h, { r, fill: "#0b1320", stroke: EDGE })}${ic("gem", x + w / 2 - 26, y + h / 2 - 26, 52, color, { sw: 1.4, op: 0.45 })}`;
  }
  const k = Math.max(w / d.w, h / d.h), iw = d.w * k, ih = d.h * k;
  const ox = (w - iw) / 2, oy = 0; // fokus bagian atas (wajah karakter)
  return `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}"><image href="data:image/${mime};base64,${buf.toString("base64")}" x="${ox.toFixed(2)}" y="${oy.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" preserveAspectRatio="none"/></pattern></defs><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#${id})"/>`;
}

async function loadImg(l, maxSide) {
  if (!l.image) return null;
  try { return await STORE[l.itemType]().getImage(l.image, { maxSide }); }
  catch (e) { console.warn(`[shop] gambar gagal ${l.id}: ${e.message}`); return null; }
}

const rar = require("./rarity");
const pips = (n, x, y, size, color) => {
  const count = Math.max(0, Math.min(Number(n) || 0, 10));
  let out = "";
  for (let i = 0; i < count; i++) out += `<path d="${starPath(x + size / 2 + i * (size + 3), y + size / 2, size / 2)}" fill="${color}"/>`;
  return out;
};
const dateText = (v) => String(v || "").slice(0, 10);

/** data: { rows:[listing+{sellerName,sellerID,img}], page, pages, total } */
function buildList(d) {
  const W = 1200, CW = 372, CH = 318, GAP = 12, X0 = 30, Y0 = 104;
  const rowsN = Math.max(1, Math.ceil(d.rows.length / 3));
  const H = Y0 + rowsN * (CH + GAP) + 54;
  let body = "";
  if (!d.rows.length) {
    body = `${ic("store", 552, 250, 96, GOLD, { sw: 1.2, op: 0.5 })}${T(600, 410, "Belum ada item yang dijual", { size: 26, weight: 700, fill: INK, anchor: "middle" })}${T(600, 446, "Jual item Anda dengan .shop sell <game> <ID item> [harga]", { size: 16, fill: MUTE, anchor: "middle" })}`;
  }
  d.rows.forEach((l, i) => {
    const x = X0 + (i % 3) * (CW + GAP), y = Y0 + Math.floor(i / 3) * (CH + GAP);
    const c = GCOL[l.itemType] || GOLD;
    body += `${rect(x, y, CW, CH, { r: 18, stroke: EDGE })}${rect(x, y, CW, 4, { r: 2, fill: c })}`;
    body += coverRect(`ci${i}`, l.img, x + 10, y + 12, CW - 20, 176, 12, c);
    body += `${rect(x + 18, y + 20, 92, 26, { r: 13, fill: "#070b12", op: 0.78 })}${ic("hash", x + 26, y + 25, 15, GOLD, { sw: 2 })}${T(x + 46, y + 38, l.id, { size: 15, weight: 800, fill: GOLD, font: FONTS.mono, ls: 1 })}`;
    body += `${rect(x + CW - 148, y + 20, 130, 26, { r: 13, fill: "#070b12", op: 0.78 })}${T(x + CW - 83, y + 38, LABEL[l.itemType] || l.itemType.toUpperCase(), { size: 11, weight: 700, fill: c, anchor: "middle", ls: 1.5 })}`;
    body += l.itemType === "gbf"
      ? `${rect(x + 18, y + 158, 64, 24, { r: 12, fill: "#070b12", op: 0.72 })}${T(x + 50, y + 175, rar.gbfTier(l.kind, l.star), { size: 15, weight: 800, fill: GOLD, anchor: "middle", ls: 1 })}`
      : `${rect(x + 18, y + 158, 170, 24, { r: 12, fill: "#070b12", op: 0.72 })}${pips(l.star, x + 26, y + 162, 15, GOLD)}`;
    body += T(x + 20, y + 218, clip(l.name, CW - 40, 21), { size: 21, weight: 700, fill: INK });
    body += `${ic("seller", x + 20, y + 232, 16, MUTE, { sw: 2 })}${T(x + 42, y + 245, `${clip(l.sellerName, 190, 14)}  #${l.sellerID}`, { size: 14, fill: MUTE })}`;
    body += `${ic("coinS", x + 20, y + 268, 26, GOLD, { sw: 1.8 })}${T(x + 54, y + 290, `${fmt(l.askPrice)}`, { size: 28, weight: 800, fill: GOLD, font: FONTS.mono })}`;
    body += T(x + CW - 20, y + 290, `item ${l.cardId}`, { size: 13, fill: MUTE, anchor: "end", font: FONTS.mono });
  });
  const foot = `${T(W / 2, H - 22, `Halaman ${d.page} dari ${d.pages}  -  ${d.total} item dijual  -  .shop list <halaman>  -  .shop bid <ID link>`, { size: 14, fill: MUTE, anchor: "middle", ls: 0.5 })}`;
  const inner = `${hdr(base("sl", "MARKET SHOP", `LISTING ${d.page}/${d.pages}`, "", W, H))}${body}${foot}`;
  return { svg: svgWrap(inner, W, H) };
}

/** Detail listing PORTRAIT 900x1400. data: { l: listing, sellerName, sellerID, img, bids } */
function buildDetail(d) {
  const W = 900, H = 1400, l = d.l, c = GCOL[l.itemType] || GOLD, X = 40, CW = W - 80;
  let b = coverRect("dti", d.img, X, 90, CW, 720, 22, c);
  b += rect(X, 90, CW, 720, { r: 22, fill: "none", stroke: c, sw: 2 });
  b += `${rect(X + 22, 112, 150, 38, { r: 19, fill: "#070b12", op: 0.8 })}${ic("hash", X + 34, 120, 22, GOLD, { sw: 2 })}${T(X + 64, 139, l.id, { size: 22, weight: 800, fill: GOLD, font: FONTS.mono, ls: 1.5 })}`;
  b += `${rect(W - X - 240, 112, 218, 38, { r: 19, fill: "#070b12", op: 0.85 })}${pill(W - X - 240, 112, 218, 38, LABEL[l.itemType] || l.itemType, c, { size: 15 })}`;
  if (l.status !== "open") b += pill(W - X - 240, 160, 218, 38, l.status.toUpperCase(), "#ef5d6c", { size: 15 });
  b += T(X, 880, clip(l.name, CW, 46), { size: 46, weight: 800, fill: INK });
  b += l.itemType === "gbf"
    ? `${pill(X, 904, 110, 40, rar.gbfTier(l.kind, l.star), GOLD, { size: 22 })}${T(X + 126, 932, "TIER", { size: 15, weight: 600, fill: MUTE, ls: 3 })}`
    : `${pips(l.star, X, 906, 34, GOLD)}${T(X + Math.min(l.star, 10) * 37 + 10, 934, l.itemType === "csgo" ? `Tier ${l.star}` : `${l.star} bintang`, { size: 20, fill: MUTE })}`;
  const row = (y, icon, label, value) => `${rect(X, y, CW, 74, { r: 16 })}${ic(icon, X + 22, y + 22, 30, GOLD, { sw: 1.8 })}${T(X + 70, y + 30, label, { size: 13, weight: 600, fill: MUTE, ls: 2.5 })}${T(X + 70, y + 58, value, { size: 24, weight: 700, fill: INK })}`;
  b += row(972, "seller", "PENJUAL", `${clip(d.sellerName, 560, 24)}  (ID ${d.sellerID})`);
  b += row(1056, "tag", "ID ITEM", `${l.cardId}  -  ${LABEL[l.itemType] || l.itemType}`);
  b += `${rect(X, 1142, CW, 150, { r: 20, stroke: GOLD, fill: "#0e1520" })}${ic("coinS", X + 26, 1164, 38, GOLD, { sw: 1.8 })}${T(X + 78, 1190, "HARGA", { size: 14, weight: 600, fill: MUTE, ls: 3 })}${T(X + 78, 1262, fmt(l.askPrice), { size: 64, weight: 800, fill: GOLD, font: FONTS.mono })}`;
  b += T(W - X - 24, 1196, `${d.bids || 0} penawaran masuk`, { size: 15, fill: MUTE, anchor: "end" });
  b += T(W - X - 24, 1236, "Harga + pajak + biaya admin 20%", { size: 14, fill: MUTE, anchor: "end" });
  b += T(W - X - 24, 1270, `.shop bid ${l.id}`, { size: 24, weight: 800, fill: UP, anchor: "end", font: FONTS.mono });
  b += T(W / 2, 1346, `Dipasang ${dateText(l.createdAt)}  -  SupanigaMX Market Shop`, { size: 14, fill: MUTE, anchor: "middle", ls: 1 });
  return { svg: svgWrap(`${hdr(base("sd", "MARKET SHOP", `LISTING ${l.id}`, "", W, H))}${b}`, W, H) };
}

async function renderList(d) {
  for (const l of d.rows) l.img = await loadImg(l, 520);
  return toImage(buildList(d).svg, 2);
}
async function renderDetail(d) {
  d.img = await loadImg(d.l, 1000);
  return toImage(buildDetail(d).svg, 2);
}
module.exports = { buildList, buildDetail, renderList, renderDetail };
