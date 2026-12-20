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
    body += `${rect(x + 18, y + 158, 170, 24, { r: 12, fill: "#070b12", op: 0.72 })}${pips(l.star, x + 26, y + 162, 15, GOLD)}`;
    body += T(x + 20, y + 218, clip(l.name, CW - 40, 21), { size: 21, weight: 700, fill: INK });
    body += `${ic("seller", x + 20, y + 232, 16, MUTE, { sw: 2 })}${T(x + 42, y + 245, `${clip(l.sellerName, 190, 14)}  #${l.sellerID}`, { size: 14, fill: MUTE })}`;
    body += `${ic("coinS", x + 20, y + 268, 26, GOLD, { sw: 1.8 })}${T(x + 54, y + 290, `${fmt(l.askPrice)}`, { size: 28, weight: 800, fill: GOLD, font: FONTS.mono })}`;
    body += T(x + CW - 20, y + 290, `item ${l.cardId}`, { size: 13, fill: MUTE, anchor: "end", font: FONTS.mono });
  });
  const foot = `${T(W / 2, H - 22, `Halaman ${d.page} dari ${d.pages}  -  ${d.total} item dijual  -  .shop list <halaman>  -  .shop bid <ID link>`, { size: 14, fill: MUTE, anchor: "middle", ls: 0.5 })}`;
  const inner = `${hdr(base("sl", "MARKET SHOP", `LISTING ${d.page}/${d.pages}`, "", W, H))}${body}${foot}`;
  return { svg: svgWrap(inner, W, H) };
}

/** data: { l: listing, sellerName, sellerID, img, bids } */
function buildDetail(d) {
  const W = 1200, H = 675, l = d.l, c = GCOL[l.itemType] || GOLD;
  const rx = 560;
  let b = coverRect("dti", d.img, 44, 84, 480, 540, 20, c);
  b += rect(44, 84, 480, 540, { r: 20, fill: "none", stroke: c });
  b += `${rect(64, 104, 110, 30, { r: 15, fill: "#070b12", op: 0.8 })}${ic("hash", 74, 110, 17, GOLD, { sw: 2 })}${T(97, 125, l.id, { size: 17, weight: 800, fill: GOLD, font: FONTS.mono, ls: 1 })}`;
  b += `${pill(rx, 92, 190, 30, LABEL[l.itemType] || l.itemType, c, { size: 13 })}`;
  b += T(rx, 176, clip(l.name, 600, 42), { size: 42, weight: 800, fill: INK });
  b += `${pips(l.star, rx, 198, 26, GOLD)}${T(rx + (Math.min(l.star, 10)) * 29 + 8, 220, l.itemType === "csgo" ? `Tier ${l.star}` : `${l.star} bintang`, { size: 16, fill: MUTE })}`;
  const row = (y, icon, label, value, col = INK) => `${rect(rx, y, 596, 62, { r: 14 })}${ic(icon, rx + 18, y + 19, 24, GOLD, { sw: 1.8 })}${T(rx + 58, y + 26, label, { size: 12, weight: 600, fill: MUTE, ls: 2 })}${T(rx + 58, y + 50, value, { size: 20, weight: 700, fill: col })}`;
  b += row(246, "seller", "PENJUAL", `${clip(d.sellerName, 420, 20)}  (ID ${d.sellerID})`);
  b += row(318, "tag", "ID ITEM", `${l.cardId}`, INK);
  b += row(390, "clock", "DIPASANG", `${dateText(l.createdAt)}  -  ${d.bids} penawaran masuk`);
  b += `${rect(rx, 470, 596, 120, { r: 16, stroke: GOLD, fill: "#0e1520" })}${ic("coinS", rx + 22, 488, 30, GOLD, { sw: 1.8 })}${T(rx + 64, 510, "HARGA", { size: 12, weight: 600, fill: MUTE, ls: 2 })}${T(rx + 64, 560, `${fmt(l.askPrice)}`, { size: 52, weight: 800, fill: GOLD, font: FONTS.mono })}`;
  b += T(rx + 574, 520, "Pembeli membayar harga + pajak + biaya admin 20%", { size: 13, fill: MUTE, anchor: "end" });
  b += T(rx + 574, 548, `Beli: .shop bid ${l.id}`, { size: 18, weight: 700, fill: UP, anchor: "end", font: FONTS.mono });
  const status = l.status === "open" ? null : l.status.toUpperCase();
  if (status) b += pill(rx + 410, 92, 186, 30, status, "#ef5d6c", { size: 13 });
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
