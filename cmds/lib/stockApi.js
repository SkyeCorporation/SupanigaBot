/**
 * Klien API pasar (saham + crypto): https://supaniga-streams.lovable.app/api/market/*
 *   data?symbol=SCC&range=1d   -> angka, titik grafik 0-1, path SVG, candle, rumus
 *   search?q=bank              -> cari simbol
 *   list                       -> aset pilihan + rentang waktu
 * Bentuk JSON dibaca secara toleran (nama kunci bisa berbeda), harga selalu diambil LIVE (cache pendek).
 */
const BASE = String(process.env.STOCK_API_BASE || "https://supaniga-streams.lovable.app").replace(/\/$/, "");
const RANGES = ["1h", "1d", "1w", "1m", "1y"];
const RANGE_MS = { "1h": 3600e3, "1d": 86400e3, "1w": 7 * 86400e3, "1m": 30 * 86400e3, "1y": 365 * 86400e3 };
const SEED = [
  ["SCC", "Supaniga Coin", "Crypto"], ["BTC", "Bitcoin", "Crypto"], ["ETH", "Ethereum", "Crypto"], ["SOL", "Solana", "Crypto"], ["DOGE", "Dogecoin", "Crypto"],
  ["AAPL", "Apple Inc.", "Saham"], ["NVDA", "NVIDIA Corp.", "Saham"], ["TSLA", "Tesla Inc.", "Saham"], ["BBCA.JK", "Bank Central Asia", "Saham ID"],
];

async function getJson(path, ms = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(BASE + path, { headers: { accept: "application/json", "user-agent": "SupanigaMX/1.0" }, signal: ctl.signal });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    return await r.json();
  } finally { clearTimeout(t); }
}

const key = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, "");
const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") { const n = Number(v.replace(/[, %$]/g, "")); return v.trim() !== "" && Number.isFinite(n) ? n : null; }
  return null;
};
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

/** Cari nilai pertama dengan nama kunci (tanpa huruf besar/simbol) di objek bersarang (BFS, kedalaman <= 3). */
function find(root, names, test = (v) => v !== undefined && v !== null) {
  const want = new Set(names.map(key));
  const q = [[root, 0]];
  while (q.length) {
    const [o, d] = q.shift();
    if (!isObj(o)) continue;
    for (const [k, v] of Object.entries(o)) if (want.has(key(k)) && test(v)) return v;
    if (d < 3) for (const v of Object.values(o)) if (isObj(v)) q.push([v, d + 1]);
  }
  return undefined;
}
const findNum = (root, names) => { const v = find(root, names, (x) => num(x) !== null); return v === undefined ? null : num(v); };
const findStr = (root, names) => { const v = find(root, names, (x) => typeof x === "string" && x.trim()); return v === undefined ? null : v.trim(); };
const findArr = (root, names, min = 2) => { const v = find(root, names, (x) => Array.isArray(x) && x.length >= min); return v || null; };

function parseCandles(arr) {
  const out = [];
  for (const c of arr || []) {
    let o, h, l, cl, t, v;
    if (Array.isArray(c) && c.length >= 5) { [t, o, h, l, cl, v] = c.map(num); }
    else if (isObj(c)) {
      const g = (...n) => findNum(c, n);
      o = g("o", "open"); h = g("h", "high"); l = g("l", "low"); cl = g("c", "close", "price"); t = g("t", "time", "timestamp", "date", "x"); v = g("v", "volume");
      if (t == null) { const s = findStr(c, ["time", "date", "datetime"]); if (s && !Number.isNaN(Date.parse(s))) t = Date.parse(s); }
    }
    if (cl != null && o != null && h != null && l != null) out.push({ t: t ?? null, o, h, l, c: cl, v: v ?? null });
  }
  return out;
}
function parsePoints(arr) {
  const out = [];
  for (const p of arr || []) {
    if (typeof p === "number" || typeof p === "string") { const n = num(p); if (n !== null) out.push(n); }
    else if (Array.isArray(p)) { const n = num(p[p.length > 1 ? 1 : 0]); if (n !== null) out.push(n); }
    else if (isObj(p)) { const n = findNum(p, ["y", "v", "value", "close", "price", "p", "c"]); if (n !== null) out.push(n); }
  }
  return out;
}

/** Rapikan respons data menjadi bentuk tetap. */
function normalizeData(json, symbol, range) {
  const root = isObj(json?.data) ? json.data : isObj(json?.result) ? json.result : json;
  const candles = parseCandles(findArr(root, ["candles", "candle", "ohlc", "ohlcv", "klines", "bars"]));
  let pts = parsePoints(findArr(root, ["points", "graph", "chart", "series", "line", "prices", "closes", "sparkline", "history"], 3));
  let open = findNum(root, ["open", "openPrice", "o"]);
  let high = findNum(root, ["high", "highPrice", "dayHigh", "h"]);
  let low = findNum(root, ["low", "lowPrice", "dayLow", "l"]);
  let price = findNum(root, ["price", "last", "lastPrice", "current", "currentPrice", "close", "regularMarketPrice", "c"]);
  let normalized = false;
  if (candles.length) {
    pts = candles.map((c) => c.c);
    if (open == null) open = candles[0].o;
    if (high == null) high = Math.max(...candles.map((c) => c.h));
    if (low == null) low = Math.min(...candles.map((c) => c.l));
    if (price == null) price = candles[candles.length - 1].c;
  } else if (pts.length) {
    const inUnit = pts.every((v) => v >= -0.0001 && v <= 1.0001);
    if (inUnit) {
      if (high != null && low != null && high > low) pts = pts.map((v) => low + v * (high - low));
      else normalized = true;
    }
    if (price == null && !normalized) price = pts[pts.length - 1];
  }
  if (price == null && pts.length && !normalized) price = pts[pts.length - 1];
  if (open == null && pts.length && !normalized) open = pts[0];
  let changePct = findNum(root, ["changePct", "changePercent", "pctChange", "percentChange", "changePercentage", "percent", "pct", "chgPct", "changeRate"]);
  let change = findNum(root, ["changeAbs", "changeAmount", "priceChange", "delta"]);
  if (changePct == null && open && price != null) changePct = ((price - open) / open) * 100;
  if (change == null && open != null && price != null) change = price - open;
  const ok = price != null && Number.isFinite(price) && price > 0;
  return {
    ok, symbol: String(symbol).toUpperCase(), range,
    name: findStr(root, ["name", "longName", "shortName", "title", "description"]) || null,
    exchange: findStr(root, ["exchange", "market", "source", "fullExchangeName"]) || null,
    currency: findStr(root, ["currency", "quote", "quoteCurrency", "unit"]) || null,
    type: findStr(root, ["type", "assetType", "kind", "class", "category"]) || null,
    price, open, high, low, change, changePct,
    volume: findNum(root, ["volume", "vol", "totalVolume"]),
    points: pts, normalized, candles, updatedAt: Date.now(),
  };
}

const cache = new Map();
const TTL = 12_000;
/** Data pasar langsung dari API (cache 12 detik agar tetap dinamis). Mengembalikan { ok:false } bila simbol tidak valid. */
async function getData(symbol, range = "1d", { fresh = false } = {}) {
  const sym = String(symbol).trim().toUpperCase();
  const rg = RANGES.includes(range) ? range : "1d";
  const k = `${sym}|${rg}`;
  const hit = cache.get(k);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.v;
  let json;
  try { json = await getJson(`/api/market/data?symbol=${encodeURIComponent(sym)}&range=${rg}`); }
  catch (e) { if (e.status === 404 || e.status === 400 || e.status === 422) return { ok: false, symbol: sym, range: rg, notFound: true }; throw e; }
  const v = normalizeData(json, sym, rg);
  v.raw = json;
  if (v.ok) cache.set(k, { at: Date.now(), v });
  return v;
}

function normItems(json) {
  const arr = Array.isArray(json) ? json : json?.results || json?.data || json?.items || json?.assets || json?.symbols || json?.list || [];
  const items = Array.isArray(arr) ? arr : isObj(arr) ? Object.values(arr).flat() : [];
  const out = [];
  for (const it of items) {
    if (typeof it === "string") out.push({ symbol: it.toUpperCase(), name: "", type: "" });
    else if (isObj(it)) {
      const symbol = findStr(it, ["symbol", "ticker", "code", "id"]);
      if (symbol) out.push({ symbol: symbol.toUpperCase(), name: findStr(it, ["name", "longName", "shortName", "description", "title"]) || "", type: findStr(it, ["type", "assetType", "kind", "class", "category"]) || "", exchange: findStr(it, ["exchange", "market"]) || "" });
    }
  }
  return out;
}
async function search(q) { return normItems(await getJson(`/api/market/search?q=${encodeURIComponent(q)}`)); }
async function list() {
  const json = await getJson("/api/market/list");
  const ranges = (find(json, ["ranges", "range", "timeframes"], Array.isArray) || []).map(String);
  return { items: normItems(json), ranges };
}

const kindOf = (it) => {
  const t = String(it.type || "").toLowerCase();
  if (/crypto|coin|token/.test(t)) return "Crypto";
  if (/\.jk$/i.test(it.symbol)) return "Saham ID";
  if (/stock|equity|saham|share/.test(t)) return "Saham";
  return it.type ? it.type : "Aset";
};

let catalogCache = { at: 0, items: null, building: null };
const CAT_TTL = 30 * 60_000;
const QUERIES = [..."abcdefghijklmnopqrstuvwxyz0123456789", "bank", "coin", "tech", "energy", "gold", "oil", "mining", "telkom", "usd", "usdt", "inc", "corp", "group", "ai", "pharma", "food", "auto", "cloud"];
/** Semua aset yang dikenal: daftar API + hasil pencarian huruf/angka/kata umum (dicache 30 menit). */
async function catalog({ force = false } = {}) {
  if (!force && catalogCache.items && Date.now() - catalogCache.at < CAT_TTL) return catalogCache.items;
  if (catalogCache.building) return catalogCache.building;
  catalogCache.building = (async () => {
    const map = new Map();
    const add = (it) => { if (it?.symbol && !map.has(it.symbol)) map.set(it.symbol, { symbol: it.symbol, name: it.name || "", type: kindOf(it), exchange: it.exchange || "" }); else if (it?.symbol) { const c = map.get(it.symbol); if (!c.name && it.name) c.name = it.name; } };
    for (const [symbol, name, type] of SEED) add({ symbol, name, type });
    try { (await list()).items.forEach(add); } catch { /* lanjut */ }
    let fails = 0, i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (i < QUERIES.length && fails < 6) {
        const q = QUERIES[i++];
        try { (await search(q)).forEach(add); fails = 0; } catch { fails++; }
      }
    }));
    const items = [...map.values()].sort((a, b) => (a.type === b.type ? a.symbol.localeCompare(b.symbol) : a.type.localeCompare(b.type)));
    catalogCache = { at: Date.now(), items, building: null };
    return items;
  })().finally(() => { catalogCache.building = null; });
  return catalogCache.building;
}

const SCALE = Number(process.env.STOCK_PRICE_SCALE) || 1;
const IDR_RATE = Number(process.env.STOCK_IDR_RATE) || 16500;
/** Faktor konversi harga asli -> mata uang game ($). Aset rupiah (.JK / IDR) dibagi kurs. */
const factorOf = (d) => (/\.JK$/i.test(d.symbol) || /^(IDR|RP)$/i.test(d.currency || "") ? SCALE / IDR_RATE : SCALE);
/** Salinan data dengan semua harga dikonversi ke mata uang game. */
function toGame(d) {
  const f = factorOf(d);
  if (f === 1) return d;
  const m = (v) => (v == null ? v : v * f);
  return { ...d, price: m(d.price), open: m(d.open), high: m(d.high), low: m(d.low), change: m(d.change), points: d.normalized ? d.points : d.points.map(m), candles: d.candles.map((c) => ({ ...c, o: c.o * f, h: c.h * f, l: c.l * f, c: c.c * f })) };
}

module.exports = { toGame, factorOf, RANGES, RANGE_MS, getData, search, list, catalog, normalizeData, getJson, kindOf };
