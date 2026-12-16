/**
 * Kartu Granblue Fantasy: tema "Grand Crystal / Skydom" - latar biru kerajaan berbintang dengan sinar cahaya
 * berwarna elemen, bingkai emas berornamen, bingkai rarity (R perak, SR emas, SSR pelangi prismatik),
 * pita nama bergaya GBF dan panel info kaca gelap.
 */
const { icon } = require("./icons");
const { getImage } = require("./gbfStore");
const { T, clip, money, pool, artLoader, toImage, FONTS } = require("./cardKit");
const loadArt = artLoader(getImage, "gbf");

const GOLD = "#e8c566", GOLD2 = "#fff0b8", GOLD3 = "#a67c1f", NAVY = "#0a1a38", CREAM = "#fdf6e3", MUTE = "#9fb6dc";
const ELEM = { fire: "#ff5a3c", water: "#3aa0ff", earth: "#c98a3e", wind: "#43d18a", light: "#ffe14a", dark: "#b072ff" };
const TIERS = { 1: "R", 2: "SR", 3: "SSR" };
const elemOf = (type) => {
  const m = String(type || "").toLowerCase().match(/fire|water|earth|wind|light|dark/);
  return m ? { name: m[0].toUpperCase(), c: ELEM[m[0]] } : null;
};
const tierText = (type, star) => {
  const m = String(type || "").match(/^(R|SR|SSR)\b/i);
  return m ? m[1].toUpperCase() : TIERS[Math.min(3, Math.max(1, Number(star) || 1))];
};
const rarGrad = (t) => (t === "SSR" ? "url(#rSSR)" : t === "SR" ? "url(#rSR)" : "url(#rR)");
const accent = (t) => (t === "SSR" ? "#ffe27a" : t === "SR" ? "#d5dde6" : "#e0a070");

const defs = (c1) => `
  <linearGradient id="rSSR" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.3" stop-color="#ffd23a"/><stop offset="0.55" stop-color="#f0a818"/><stop offset="0.8" stop-color="#ffe27a"/><stop offset="1" stop-color="#b8780a"/></linearGradient>
  <linearGradient id="rSR" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1f4f7"/><stop offset="0.35" stop-color="#aab4c0"/><stop offset="0.65" stop-color="#6d7885"/><stop offset="1" stop-color="#c3ccd6"/></linearGradient>
  <linearGradient id="rR" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9b384"/><stop offset="0.45" stop-color="#a8683a"/><stop offset="1" stop-color="#5e3418"/></linearGradient>
  <radialGradient id="floor" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.75"/><stop offset="0.4" stop-color="#9ccfff" stop-opacity="0.3"/><stop offset="1" stop-color="#9ccfff" stop-opacity="0"/></radialGradient>
  <pattern id="lat" width="64" height="64" patternUnits="userSpaceOnUse"><path d="M32 6L58 32L32 58L6 32Z" fill="none" stroke="#9fc4ff" stroke-opacity="0.07" stroke-width="1.5"/><path d="M32 22L42 32L32 42L22 32Z" fill="#9fc4ff" fill-opacity="0.04"/></pattern>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD2}"/><stop offset="0.5" stop-color="${GOLD}"/><stop offset="1" stop-color="${GOLD3}"/></linearGradient>
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050f26"/><stop offset="0.45" stop-color="#0f2f66"/><stop offset="1" stop-color="#2a6aa8"/></linearGradient>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#081a40"/><stop offset="0.55" stop-color="#17448f"/><stop offset="1" stop-color="#2f78c4"/></linearGradient>
  <radialGradient id="aura2" cx="0.5" cy="0.5" r="0.62"><stop offset="0" stop-color="${c1}" stop-opacity="0.6"/><stop offset="0.6" stop-color="${c1}" stop-opacity="0.18"/><stop offset="1" stop-color="${c1}" stop-opacity="0"/></radialGradient>
  <radialGradient id="aura" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${c1}" stop-opacity="0.85"/><stop offset="0.55" stop-color="${c1}" stop-opacity="0.25"/><stop offset="1" stop-color="${c1}" stop-opacity="0"/></radialGradient>
  <linearGradient id="panel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16346a" stop-opacity="0.92"/><stop offset="1" stop-color="#091a3c" stop-opacity="0.95"/></linearGradient>
  <linearGradient id="ribbon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d4a94"/><stop offset="1" stop-color="#0a2150"/></linearGradient>`;


/** Ukuran piksel dari data URI PNG/JPEG (tanpa library). */
const dimsOf = (uri) => {
  try {
    const b = Buffer.from(String(uri).split(",")[1], "base64");
    if (b[0] === 0x89) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b[0] === 0xff) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1], len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
        i += 2 + len;
      }
    }
  } catch {}
  return null;
};
/** Taruh gambar utuh (tidak terpotong) di kotak, rata tengah-bawah, dengan ukuran eksplisit. */
const place = (uri, x, y, w, h, zoom = 1) => {
  const d = dimsOf(uri);
  if (!d || !d.w || !d.h) return `<image href="${uri}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMax meet"/>`;
  const k = Math.min(w / d.w, h / d.h) * zoom, iw = d.w * k, ih = d.h * k;
  return `<image href="${uri}" x="${(x + (w - iw) / 2).toFixed(2)}" y="${(y + h - ih).toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" preserveAspectRatio="none"/>`;
};
const diamond = (cx, cy, r) => `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;
const rnd = (seed) => { let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const rays = (cx, cy, R, n, op) => {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a1 = (i / n) * Math.PI * 2, a2 = a1 + (Math.PI * 2 / n) * 0.45;
    d += `M${cx} ${cy}L${(cx + R * Math.cos(a1)).toFixed(1)} ${(cy + R * Math.sin(a1)).toFixed(1)}L${(cx + R * Math.cos(a2)).toFixed(1)} ${(cy + R * Math.sin(a2)).toFixed(1)}Z`;
  }
  return `<path d="${d}" fill="#fff" fill-opacity="${op}"/>`;
};
const stars = (seed, W, H, n, y0 = 0) => {
  const r = rnd(seed); let o = "";
  for (let i = 0; i < n; i++) {
    const x = (r() * W).toFixed(0), y = (y0 + r() * (H - y0)).toFixed(0), s = 1 + r() * 2.4;
    o += r() > 0.8
      ? `<path d="M${x} ${y - s * 4}L${+x + s * 1.1} ${y}L${x} ${+y + s * 4}L${x - s * 1.1} ${y}Z" fill="${GOLD2}" fill-opacity="0.9"/>`
      : `<circle cx="${x}" cy="${y}" r="${s.toFixed(1)}" fill="#fff" fill-opacity="${(0.3 + r() * 0.6).toFixed(2)}"/>`;
  }
  return o;
};

/** Sinar cahaya yang dipotong manual ke persegi (tanpa clip-path; resvg memotong grup clip dengan salah). */
const clipPoly = (pts, x0, y0, x1, y1) => {
  const edges = [
    (p) => p[0] >= x0, (p) => p[0] <= x1, (p) => p[1] >= y0, (p) => p[1] <= y1,
  ];
  const cut = [
    (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])],
    (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])],
    (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0],
    (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1],
  ];
  let out = pts;
  for (let e = 0; e < 4 && out.length; e++) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length], ia = edges[e](a), ib = edges[e](b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(cut[e](a, b));
    }
  }
  return out;
};
const raysIn = (cx, cy, n, op, x0, y0, x1, y1) => {
  const R = 3000; let d = "";
  for (let i = 0; i < n; i++) {
    const a1 = (i / n) * Math.PI * 2, a2 = a1 + (Math.PI * 2 / n) * 0.45;
    const poly = clipPoly([[cx, cy], [cx + R * Math.cos(a1), cy + R * Math.sin(a1)], [cx + R * Math.cos(a2), cy + R * Math.sin(a2)]], x0, y0, x1, y1);
    if (poly.length > 2) d += "M" + poly.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L") + "Z";
  }
  return `<path d="${d}" fill="#fff" fill-opacity="${op}"/>`;
};
const starsIn = (seed, x0, y0, x1, y1, n) => {
  const r = rnd(seed); let o = "";
  for (let i = 0; i < n; i++) {
    const x = x0 + 8 + r() * (x1 - x0 - 16), y = y0 + 8 + r() * (y1 - y0 - 16), z = 1 + r() * 2.2;
    o += r() > 0.8
      ? `<path d="M${x.toFixed(0)} ${(y - z * 4).toFixed(0)}L${(x + z).toFixed(0)} ${y.toFixed(0)}L${x.toFixed(0)} ${(y + z * 4).toFixed(0)}L${(x - z).toFixed(0)} ${y.toFixed(0)}Z" fill="${GOLD2}" fill-opacity="0.9"/>`
      : `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${z.toFixed(1)}" fill="#fff" fill-opacity="${(0.3 + r() * 0.6).toFixed(2)}"/>`;
  }
  return o;
};
/** Persegi dengan sudut atas/bawah membulat berbeda. */
const rrPath = (x, y, w, h, rt, rb) => `M${x + rt} ${y}H${x + w - rt}Q${x + w} ${y} ${x + w} ${y + rt}V${y + h - rb}Q${x + w} ${y + h} ${x + w - rb} ${y + h}H${x + rb}Q${x} ${y + h} ${x} ${y + h - rb}V${y + rt}Q${x} ${y} ${x + rt} ${y}Z`;
const corner = (x, y, sx, sy) => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})"><path d="M0 46C0 18 18 0 46 0" fill="none" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/><path d="M12 56C12 30 30 12 56 12" fill="none" stroke="${GOLD}" stroke-width="2" stroke-opacity="0.8"/><path d="${diamond(6, 6, 11)}" fill="url(#gold)" stroke="${NAVY}" stroke-width="2"/><circle cx="50" cy="-4" r="3.5" fill="${GOLD}"/><circle cx="-4" cy="50" r="3.5" fill="${GOLD}"/></g>`;
const flourish = (x1, x2, y) => { const m = (x1 + x2) / 2; return `<path d="M${x1} ${y}H${m - 30}M${m + 30} ${y}H${x2}" stroke="url(#gold)" stroke-width="2.5"/><path d="${diamond(m, y, 10)}" fill="url(#gold)"/><path d="${diamond(m - 24, y, 5)}" fill="${GOLD}"/><path d="${diamond(m + 24, y, 5)}" fill="${GOLD}"/>`; };
const emblem = (cx, cy, r, label) => `<path d="${diamond(cx, cy, r + 8)}" fill="${rarGrad(label)}"/><path d="${diamond(cx, cy, r)}" fill="${NAVY}" stroke="url(#gold)" stroke-width="3"/><path d="${diamond(cx, cy, r - 12)}" fill="none" stroke="${accent(label)}" stroke-width="2"/>${T(cx, cy + 10, label, { size: label.length > 2 ? 28 : 36, weight: 700, anchor: "middle", fill: GOLD2, ls: 1 })}`;

async function renderPull(card, { cost, owner, mode, qty, locked, maxScale } = {}) {
  const show = mode === "show";
  const W = 800, H = 1440;
  const tl = tierText(card.type, card.star), el = elemOf(card.type), c1 = el ? el.c : "#7fb4ff";
  const uri = await loadArt(card, maxScale && maxScale < 2 ? 1000 : 1400);
  const ax = 76, ay = 150, aw = 648, ah = 830;
  const nameSize = card.name.length > 24 ? 32 : card.name.length > 16 ? 40 : 48;
  const who = `${show ? "Dimiliki oleh" : "Didapatkan oleh"} ${clip(owner || "User", 330, 18, 0.6)}`;
  const cell = (x, w, ic, label, value, col) =>
    `${icon(ic, x + w / 2 - 12, 1118, 24, col, { sw: 2 })}${T(x + w / 2, 1172, value, { size: String(value).length > 9 ? 22 : 28, weight: 700, anchor: "middle", fill: CREAM })}${T(x + w / 2, 1198, label, { size: 12, font: FONTS.code, anchor: "middle", fill: MUTE, ls: 2 })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${defs(c1)}
    <clipPath id="card"><rect width="${W}" height="${H}" rx="36"/></clipPath>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    ${rays(W / 2, 520, 1500, 28, 0.045)}
    <ellipse cx="${W / 2}" cy="540" rx="560" ry="620" fill="url(#aura)" opacity="0.55"/>
    <rect width="${W}" height="${H}" fill="url(#lat)"/>
    ${stars("bg" + card.id, W, H, 90)}
    
    <!-- header -->
    ${T(W / 2, 74, show ? "CREW ARCHIVE" : "GRAND CRYSTAL DRAW", { size: 36, weight: 700, anchor: "middle", fill: GOLD2, ls: 7 })}
    ${T(W / 2, 104, "SKYDOM / GRANBLUE FANTASY", { size: 13, font: FONTS.code, anchor: "middle", fill: MUTE, ls: 5 })}
    ${flourish(90, W - 90, 126)}
    <!-- frame -->
    <rect x="${ax - 14}" y="${ay - 14}" width="${aw + 28}" height="${ah + 28}" rx="30" fill="none" stroke="${rarGrad(tl)}" stroke-width="9"/>
    <rect x="${ax - 4}" y="${ay - 4}" width="${aw + 8}" height="${ah + 8}" rx="24" fill="none" stroke="url(#gold)" stroke-width="2.5"/>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="20" fill="url(#sky)"/>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="20" fill="url(#aura2)"/>
    ${raysIn(ax + aw / 2, ay + ah * 0.55, 22, 0.1, ax, ay, ax + aw, ay + ah)}
    ${starsIn("art" + card.id, ax, ay, ax + aw, ay + ah, 26)}
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="20" fill="url(#lat)"/>
    <ellipse cx="${ax + aw / 2}" cy="${ay + ah - 30}" rx="${aw * 0.48}" ry="70" fill="url(#floor)"/>
    <ellipse cx="${ax + aw / 2}" cy="${ay + ah - 22}" rx="${aw * 0.36}" ry="22" fill="none" stroke="${accent(tl)}" stroke-opacity="0.7" stroke-width="3"/>
    <ellipse cx="${ax + aw / 2}" cy="${ay + ah - 22}" rx="${aw * 0.44}" ry="30" fill="none" stroke="${accent(tl)}" stroke-opacity="0.35" stroke-width="2"/>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${ah}" rx="20" fill="none" stroke="#fff" stroke-opacity="0.18" stroke-width="2"/>
    ${uri ? place(uri, ax + 6, ay + 6, aw - 12, ah - 12, 1.3) : icon("user", W / 2 - 90, ay + 330, 180, "#fff", { sw: 1, opacity: 0.5 })}
    ${corner(ax - 18, ay - 18, 1, 1)}${corner(ax + aw + 18, ay - 18, -1, 1)}${corner(ax - 18, ay + ah + 18, 1, -1)}${corner(ax + aw + 18, ay + ah + 18, -1, -1)}
    ${emblem(ax + 22, ay + 30, 56, tl)}
    ${el ? `<g><rect x="${ax + aw - 178}" y="${ay + 6}" width="176" height="46" rx="23" fill="${NAVY}" stroke="${el.c}" stroke-width="3.5"/><circle cx="${ax + aw - 150}" cy="${ay + 29}" r="11" fill="${el.c}" stroke="#fff" stroke-width="2"/>${T(ax + aw - 128, ay + 37, el.name, { size: 20, weight: 700, font: FONTS.code, fill: "#fff", ls: 3 })}</g>` : ""}
    <!-- ribbon nameplate -->
    <path d="M30 ${ay + ah - 10}L70 ${ay + ah + 20}L70 ${ay + ah + 100}L30 ${ay + ah + 90}L52 ${ay + ah + 50}Z M${W - 30} ${ay + ah - 10}L${W - 70} ${ay + ah + 20}L${W - 70} ${ay + ah + 100}L${W - 30} ${ay + ah + 90}L${W - 52} ${ay + ah + 50}Z" fill="#071634" stroke="${GOLD3}" stroke-width="2"/>
    <rect x="56" y="${ay + ah + 8}" width="${W - 112}" height="92" rx="10" fill="url(#ribbon)" stroke="url(#gold)" stroke-width="4"/>
    <rect x="66" y="${ay + ah + 17}" width="${W - 132}" height="74" rx="6" fill="none" stroke="${GOLD}" stroke-opacity="0.55" stroke-width="1.5"/>
    ${T(W / 2, ay + ah + 68, clip(card.name, 560, nameSize, 0.56), { size: nameSize, weight: 700, anchor: "middle", fill: GOLD2 })}
    <!-- info panel -->
    <rect x="60" y="1100" width="${W - 120}" height="130" rx="22" fill="url(#panel)" stroke="url(#gold)" stroke-width="2.5"/>
    ${cell(60, 226, "id", "CHARACTER ID", String(card.id), "#6cc0ff")}
    ${cell(286, 228, "coin", "SELL VALUE", money(card.price), GOLD)}
    ${cell(514, 226, "layers", "TIER / ELEMENT", String(card.type || "-").toUpperCase(), c1)}
    <path d="M286 1120V1210M514 1120V1210" stroke="${GOLD}" stroke-opacity="0.35"/>
    ${icon("user", 66, 1262, 24, GOLD, { sw: 2 })}${T(102, 1282, who, { size: 19, weight: 600, fill: CREAM })}
    ${card.rarity != null ? T(W - 66, 1282, `DROP ${card.rarity}%`, { size: 16, font: FONTS.code, anchor: "end", fill: GOLD, ls: 1 }) : ""}
    ${show
      ? `${icon("lock", 66, 1312, 22, locked ? GOLD : MUTE, { sw: 2 })}${T(98, 1330, `Jumlah x${qty || 1} / ${locked ? "Terkunci" : "Tidak terkunci"}`, { size: 16, font: FONTS.code, fill: MUTE })}`
      : `${icon("bolt", 66, 1312, 22, "#6cc0ff", { sw: 2 })}${T(98, 1330, `Biaya ${money(cost ?? 0)}`, { size: 16, font: FONTS.code, fill: MUTE })}`}
    ${flourish(60, W - 60, 1378)}
    ${T(W / 2, 1414, "SUPANIGA MX / GRANBLUE FANTASY", { size: 13, font: FONTS.code, anchor: "middle", fill: MUTE, ls: 4 })}
  </g>
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="34" fill="none" stroke="url(#gold)" stroke-width="5"/>
  <rect x="12" y="12" width="${W - 24}" height="${H - 24}" rx="27" fill="none" stroke="${GOLD}" stroke-opacity="0.4" stroke-width="1.5"/>
  </svg>`;
  return toImage(svg, maxScale);
}

async function renderGrid(cards, { title, sub, chip, cols = 5, footLeft, footRight, showQty = false, maxScale }) {
  const TW = 200, TH = 276, GAP = 20, MX = 44;
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const W = MX * 2 + cols * TW + (cols - 1) * GAP;
  const top = 168;
  const H = cards.length ? top + rows * TH + (rows - 1) * GAP + 100 : 540;
  const uris = await pool(cards, 4, (c) => loadArt(c, 700));
  const tiles = cards.map((c, i) => {
    const x = MX + (i % cols) * (TW + GAP), y = top + Math.floor(i / cols) * (TH + GAP);
    const artH = 210, tl = tierText(c.type, c.star), el = elemOf(c.type), ec = el ? el.c : "#7fb4ff";
    const tw = tl.length * 13 + 24;
    return `<radialGradient id="a${i}" cx="0.5" cy="0.55" r="0.6"><stop offset="0" stop-color="${ec}" stop-opacity="0.7"/><stop offset="1" stop-color="${ec}" stop-opacity="0"/></radialGradient>
    <path d="${rrPath(x, y, TW, artH, 16, 0)}" fill="url(#sky)"/>
    <path d="${rrPath(x, y, TW, artH, 16, 0)}" fill="url(#a${i})"/>
    ${raysIn(x + TW / 2, y + artH * 0.6, 14, 0.12, x, y, x + TW, y + artH)}
    ${starsIn("g" + c.id, x, y, x + TW, y + artH, 8)}
    <ellipse cx="${x + TW / 2}" cy="${y + artH - 6}" rx="${TW * 0.46}" ry="22" fill="url(#floor)"/>
    ${uris[i] ? place(uris[i], x + 4, y + 4, TW - 8, artH - 6, 1.15) : icon("user", x + TW / 2 - 28, y + 72, 56, "#fff", { sw: 1.3, opacity: 0.6 })}
    <rect x="${x}" y="${y + artH}" width="${TW}" height="3" fill="url(#gold)"/>
    <path d="${rrPath(x, y + artH + 3, TW, TH - artH - 3, 0, 16)}" fill="url(#ribbon)"/>
    ${T(x + TW / 2, y + artH + 34, clip(c.name, TW - 20, 17, 0.58), { size: 17, weight: 700, anchor: "middle", fill: GOLD2 })}
    ${T(x + TW / 2, y + artH + 56, `ID ${c.id} / ${money(c.price)}`, { size: 12, font: FONTS.code, anchor: "middle", fill: MUTE })}
    <rect x="${x}" y="${y}" width="${TW}" height="${TH}" rx="16" fill="none" stroke="${rarGrad(tl)}" stroke-width="4.5"/>
    <rect x="${x + 3.5}" y="${y + 3.5}" width="${TW - 7}" height="${TH - 7}" rx="13" fill="none" stroke="${GOLD}" stroke-opacity="0.55" stroke-width="1"/>
    <rect x="${x + 8}" y="${y + 8}" width="${tw}" height="28" rx="14" fill="${NAVY}" stroke="${rarGrad(tl)}" stroke-width="2.5"/>${T(x + 8 + tw / 2, y + 28, tl, { size: 15, weight: 700, font: FONTS.code, anchor: "middle", fill: GOLD2 })}
    ${el ? `<circle cx="${x + TW - 22}" cy="${y + 22}" r="12" fill="${el.c}" stroke="#fff" stroke-width="2.5"/>` : ""}
    ${showQty && c.qty > 1 ? `<rect x="${x + TW - 58}" y="${y + artH - 34}" width="50" height="26" rx="13" fill="${NAVY}" stroke="${GOLD}" stroke-width="1.5"/>${T(x + TW - 33, y + artH - 15, `x${c.qty}`, { size: 14, weight: 700, font: FONTS.code, anchor: "middle", fill: GOLD2 })}` : ""}
    ${c.locked ? `<circle cx="${x + 26}" cy="${y + artH - 22}" r="15" fill="${NAVY}" stroke="${GOLD}" stroke-width="1.5"/>${icon("lock", x + 18, y + artH - 30, 16, GOLD2, { sw: 2.2 })}` : ""}`;
  }).join("");
  const empty = cards.length ? "" : `${icon("user", W / 2 - 40, 230, 80, GOLD, { sw: 1.2, opacity: 0.7 })}${T(W / 2, 370, "Inventory masih kosong", { size: 24, weight: 700, anchor: "middle", fill: CREAM })}${T(W / 2, 402, "Gunakan .gbf pull atau .gbf bulk untuk memulai.", { size: 16, anchor: "middle", fill: MUTE })}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>${defs("#6fb2ff")}</defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#lat)"/>
  ${rays(W / 2, 60, 1800, 40, 0.04)}
  ${stars("grid" + cards.length, W, H, 70)}
  ${T(W / 2, 62, title, { size: 34, weight: 700, anchor: "middle", fill: GOLD2, ls: 7 })}
  ${T(W / 2, 92, sub, { size: 13, font: FONTS.code, anchor: "middle", fill: MUTE, ls: 4 })}
  ${chip ? `<rect x="${W - MX - chip.w}" y="80" width="${chip.w}" height="32" rx="16" fill="${NAVY}" stroke="url(#gold)" stroke-width="2"/>${T(W - MX - chip.w / 2, 101, chip.text, { size: 13, font: FONTS.code, weight: 700, anchor: "middle", fill: GOLD2, ls: 1.5 })}` : ""}
  ${flourish(MX, W - MX, 124)}
  ${tiles}${empty}
  ${flourish(MX, W - MX, H - 68)}
  ${T(MX, H - 26, footLeft || "", { size: 14, font: FONTS.code, fill: CREAM })}
  ${T(W - MX, H - 26, footRight || "SUPANIGA MX / GRANBLUE FANTASY", { size: 12, font: FONTS.code, anchor: "end", fill: MUTE, ls: 2 })}
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="22" fill="none" stroke="url(#gold)" stroke-width="4"/>
  </svg>`;
  return toImage(svg, maxScale);
}

module.exports = { renderPull, renderGrid, money };
