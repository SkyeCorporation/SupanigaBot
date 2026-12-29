/**
 * API publik untuk /dashboard/users (tanpa login): Whois, cari & putar/unduh musik YouTube.
 * Semua rute dibatasi per IP, tidak membuka data sensitif (nomor telepon tidak pernah dikirim).
 */
import { createRequire } from "node:module";
import { config } from "./config.js";
import { getRoleLevel } from "./permissions.js";
import { usersData } from "./database.js";
import { normalizeNumber } from "./number.js";
import * as ua from "./userAuth.js";
import { inventoryOf, inventoryFingerprint } from "./inventory.js";
import * as chess from "./chess/game.js";
import { timingSafeEqual } from "node:crypto";
import { gameView, moveView } from "./chess/view.js";
import { botColor, isDifficulty, DIFFICULTIES, BOT_NAME } from "./chess/types.js";
import { parseTimes, timeLabel } from "./chess/clock.js";
import { gamesOfUser, openGamesOfUser } from "./chess/store.js";
import { AI_REWARD, PVP_WIN, PVP_DRAW, PVP_LOSE, DAILY_CAP } from "./chess/rewards.js";

const require = createRequire(import.meta.url);
const { renderStatusImage } = require("../cmds/lib/user-status.js");
const yt = require("../cmds/lib/ytWeb.cjs");

export const WA_GROUP_URL = "https://chat.whatsapp.com/L70PXRjjv7rJOhUWlkqo8O";

const buckets = new Map(); // "name|ip" -> number[]
function limit(name, max, windowMs) {
  return (req, res, next) => {
    const key = `${name}|${req.ip}`;
    const now = Date.now();
    const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
      return res.status(429).json({ error: "Terlalu banyak permintaan. Coba lagi sebentar." });
    }
    list.push(now);
    buckets.set(key, list);
    if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.some((t) => now - t < windowMs)) buckets.delete(k);
    next();
  };
}

const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    const status = Number(error?.status) || 500;
    const msg = status === 500 ? "Terjadi kesalahan pada server. Coba lagi nanti." : error.message;
    if (status === 500) console.error(`[public] ${req.path}: ${error?.message || error}`);
    if (!res.headersSent) res.status(status).json({ error: msg });
  }
};

const isHttps = (req) => req.secure || String(req.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase() === "https";
const setUserCookie = (req, res, token, maxAgeSec) => {
  const flags = [`${ua.USER_COOKIE}=${token}`, "HttpOnly", "Path=/", "SameSite=Lax", `Max-Age=${maxAgeSec}`];
  if (isHttps(req)) flags.push("Secure");
  res.setHeader("Set-Cookie", flags.join("; "));
};
const needUser = (req, res, next) => {
  const sess = ua.sessionOf(req);
  if (!sess) return res.status(401).json({ error: "Belum masuk." });
  req.userSession = sess;
  next();
};
const ownHosts = (req) => {
  const list = [req.get("host"), ...String(req.get("x-forwarded-host") || "").split(",")].map((h) => String(h || "").trim().toLowerCase()).filter(Boolean);
  try { list.push(new URL(process.env.PUBLIC_URL || "https://penguinproject.skyecorporation.my.id").host.toLowerCase()); } catch {}
  return list;
};
const sameSite = (req, res, next) => {
  const origin = req.get("origin");
  if (origin) { try { if (!ownHosts(req).includes(new URL(origin).host.toLowerCase())) return res.status(403).json({ error: "Origin tidak diizinkan." }); } catch { return res.status(403).json({ error: "Origin tidak valid." }); } }
  next();
};

export function mountPublicApi(app) {
  // ---- Akun users: tautkan WhatsApp, login, status live ----
  app.post("/api/user/detect", sameSite, limit("udetect", 20, 60_000), wrap(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...(await ua.detect(req.body?.ref)) });
  }));
  app.post("/api/user/link/start", sameSite, limit("ulink", 6, 10 * 60_000), wrap(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...(await ua.startLink(req.body?.ref, req.get("host"))) });
  }));
  app.post("/api/user/link/verify", sameSite, limit("uverify", 20, 10 * 60_000), wrap(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...(await ua.verifyLink(req.body?.linkId, req.body?.code)) });
  }));
  app.post("/api/user/login", sameSite, limit("ulogin", 15, 10 * 60_000), wrap(async (req, res) => {
    const ref = String(req.body?.ref || "").trim().toLowerCase().replace(/^[#@]/, "");
    if (!ua.allow("login-ref", ref.slice(0, 20), 8, 10 * 60_000)) throw Object.assign(new Error("Terlalu banyak percobaan untuk akun ini. Coba lagi nanti."), { status: 429 });
    const { token, user } = await ua.login(req.body?.ref, req.body?.password, { ip: req.ip, ua: req.get("user-agent") });
    setUserCookie(req, res, token, 7 * 24 * 3600);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, user: ua.liveView(user) });
  }));
  app.post("/api/user/logout", sameSite, (req, res) => {
    const sess = ua.sessionOf(req);
    if (sess) ua.logoutToken(sess.token);
    setUserCookie(req, res, "", 0);
    res.json({ ok: true });
  });
  app.get("/api/user/sessions", needUser, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, sessions: ua.sessionList(req.userSession.userID, req.userSession.token) });
  });
  app.post("/api/user/logout-all", sameSite, needUser, (req, res) => {
    const n = ua.logoutAll(req.userSession.userID);
    setUserCookie(req, res, "", 0);
    res.json({ ok: true, revoked: n });
  });
  app.get("/api/user/inventory", needUser, wrap(async (req, res) => {
    const user = await usersData.getByID(String(req.userSession.userID));
    if (!user) return res.status(401).json({ error: "Akun tidak ditemukan." });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...inventoryOf(user.nomor) });
  }));
  // ---- Catur (khusus user yang sudah login) ----
  const chessWrap = (fn) => wrap(async (req, res) => {
    try { await fn(req, res); } catch (error) {
      if (error instanceof chess.GameError) return res.status(error.status).json({ success: false, error: error.message });
      throw error;
    }
  });
  const chessState = (game, userID, message = "", extra = {}) => ({
    ...gameView(game, message, extra, userID),
    putihNama: game.white.name, hitamNama: game.black?.name ?? null,
    langkah: game.moves.map((m) => ({ ply: m.ply, color: m.color, san: m.san, from: m.from, to: m.to, promotion: m.promotion, rating: m.rating, by: m.by })),
  });
  const mustPlay = (game, userID) => {
    if (game.white.userID !== userID && game.black?.userID !== userID) throw new chess.GameError("Kamu bukan pemain di room ini.", 403);
  };
  // Pemain: sesi login, atau kunci link (k) dari DM bot untuk game melawan bot; hadiah tetap masuk ke pemilik game.
  const chessActor = async (req, code) => {
    const k = String(req.query?.k || req.body?.k || "");
    if (k) {
      const game = await chess.getGame(code);
      const a = Buffer.from(k), b = Buffer.from(String(game.linkKey || ""));
      if (game.linkKey && a.length === b.length && timingSafeEqual(a, b)) return { id: chess.aiOwner(game), key: true };
    }
    const sess = ua.sessionOf(req);
    if (sess) return { id: sess.userID, key: false };
    throw new chess.GameError(k ? "Link tidak valid." : "Belum masuk.", k ? 403 : 401);
  };
  // Cooldown membuat/bergabung game di web (admin dan moderator bebas).
  const CHESS_COOLDOWN_MS = 30_000;
  const chessCd = new Map();
  const cooldownLeft = (user) => {
    if (getRoleLevel({ number: user.nomor, config }) >= 2) return 0;
    return Math.max(0, Math.ceil(((chessCd.get(user.userID) || 0) + CHESS_COOLDOWN_MS - Date.now()) / 1000));
  };
  const startCooldown = (user) => { chessCd.set(user.userID, Date.now()); if (chessCd.size > 5000) for (const [k, t] of chessCd) if (Date.now() - t > CHESS_COOLDOWN_MS) chessCd.delete(k); };
  app.get("/api/chess/info", needUser, wrap(async (req, res) => {
    const u = await usersData.getByID(String(req.userSession.userID));
    res.json({
    ok: true, exempt: !!u && getRoleLevel({ number: u.nomor, config }) >= 2, bot: BOT_NAME, levels: Object.entries(DIFFICULTIES).map(([key, v]) => ({ key, label: v.label, elo: v.elo, blurb: v.blurb, reward: AI_REWARD[key] })),
    cooldown: CHESS_COOLDOWN_MS / 1000, pvp: { win: PVP_WIN, draw: PVP_DRAW, lose: PVP_LOSE }, dailyCap: DAILY_CAP,
    });
  }));
  app.get("/api/chess/mine", needUser, wrap(async (req, res) => {
    const id = req.userSession.userID;
    res.setHeader("Cache-Control", "no-store");
    const open = openGamesOfUser(id).map((g) => ({ code: g.code, mode: g.mode, level: g.difficulty, status: g.status, vs: g.white.userID === id ? (g.black?.name ?? "Menunggu lawan") : g.white.name, moves: g.moves.length }));
    const recent = gamesOfUser(id, 8).filter((g) => g.status === "finished").map((g) => ({ code: g.code, mode: g.mode, level: g.difficulty, result: g.result?.message, moves: g.moves.length, reward: (g.rewards || []).find((r) => r.userID === id)?.amount || 0 }));
    res.json({ ok: true, open, recent });
  }));
  app.post("/api/chess/new", sameSite, needUser, limit("cnew", 20, 10 * 60_000), chessWrap(async (req, res) => {
    const id = req.userSession.userID;
    const user = await usersData.getByID(String(id));
    if (!user) return res.status(401).json({ error: "Akun tidak ditemukan." });
    const wait = cooldownLeft(user);
    if (wait > 0) return res.status(429).json({ error: `Tunggu ${wait} detik sebelum membuat game catur baru.`, wait });
    if (openGamesOfUser(id).length >= 5) throw new chess.GameError("Kamu punya terlalu banyak game aktif. Selesaikan atau menyerah dulu.", 409);
    const rawMin = req.body?.minutes;
    const minutes = parseTimes(rawMin == null ? "" : rawMin === null || rawMin === "none" ? "none" : String(rawMin));
    if (minutes === "invalid") throw new chess.GameError("Waktu tidak valid.");
    const name = String(user.nama || "Kamu").replace(/\s+/g, " ").trim().slice(0, 20) || "Kamu";
    res.setHeader("Cache-Control", "no-store");
    startCooldown(user);
    if (req.body?.mode === "player") {
      const game = await chess.createPlayerGame(name, minutes, id);
      return res.json(chessState(game, id, `Room ${game.code} dibuat (waktu: ${timeLabel(minutes)}). Bagikan kodenya ke lawan.`));
    }
    const level = String(req.body?.level || "easy").toLowerCase();
    if (!isDifficulty(level)) throw new chess.GameError("Level harus easy, normal, hard atau champion.");
    const want = String(req.body?.side || "random");
    const side = want === "w" ? "w" : want === "b" ? "b" : null;
    let game = await chess.createAiGame(level, name, side, minutes, id);
    if (botColor(game) === "w") game = await chess.playBot(game.code);
    res.json(chessState(game, id, `Game melawan ${BOT_NAME} (${DIFFICULTIES[level].label}) dimulai.`));
  }));
  app.post("/api/chess/join", sameSite, needUser, limit("cjoin", 30, 10 * 60_000), chessWrap(async (req, res) => {
    const id = req.userSession.userID;
    const user = await usersData.getByID(String(id));
    const wait = user ? cooldownLeft(user) : 0;
    if (wait > 0) return res.status(429).json({ error: `Tunggu ${wait} detik sebelum bergabung ke game baru.`, wait });
    const game = await chess.joinPlayerGame(String(req.body?.code || ""), String(user?.nama || "Pemain").slice(0, 20), id);
    if (user) startCooldown(user);
    res.setHeader("Cache-Control", "no-store");
    res.json(chessState(game, id, `Masuk room ${game.code}.`));
  }));
  app.get("/api/chess/game/:code", limit("cget", 240, 60_000), chessWrap(async (req, res) => {
    const { id } = await chessActor(req, req.params.code);
    const game = await chess.getGame(req.params.code);
    mustPlay(game, id);
    res.setHeader("Cache-Control", "no-store");
    res.json(chessState(game, id, game.result?.message ?? ""));
  }));
  app.post("/api/chess/move", sameSite, limit("cmove", 120, 60_000), chessWrap(async (req, res) => {
    const { id } = await chessActor(req, String(req.body?.code || ""));
    const out = await chess.playMove({ code: String(req.body?.code || ""), userID: id, from: String(req.body?.from || ""), to: String(req.body?.to || ""), promotion: req.body?.promotion || null, autoBot: true });
    res.setHeader("Cache-Control", "no-store");
    res.json(chessState(out.game, id, out.game.result?.message ?? "", { langkahKamu: moveView(out.move), langkahBot: moveView(out.botMove) }));
  }));
  app.post("/api/chess/resign", sameSite, limit("cresign", 30, 60_000), chessWrap(async (req, res) => {
    const { id } = await chessActor(req, String(req.body?.code || ""));
    const game = await chess.resignGame(String(req.body?.code || ""), null, id);
    res.setHeader("Cache-Control", "no-store");
    res.json(chessState(game, id, game.result?.message ?? ""));
  }));

  app.get("/api/user/me", needUser, wrap(async (req, res) => {
    const user = await usersData.getByID(String(req.userSession.userID));
    res.setHeader("Cache-Control", "no-store");
    if (!user) return res.status(401).json({ error: "Akun tidak ditemukan." });
    res.json({ ok: true, user: ua.liveView(user) });
  }));
  app.get("/api/user/card", needUser, limit("ucard", 30, 60_000), wrap(async (req, res) => {
    const user = await usersData.getByID(String(req.userSession.userID));
    if (!user) return res.status(401).json({ error: "Akun tidak ditemukan." });
    const image = await renderStatusImage({ api: null, user, title: "STATUS", config, utils: { normalizeNumber }, platform: "web" });
    res.setHeader("Cache-Control", "no-store");
    res.type("png").send(image);
  }));
  const streams = new Map(); // userID -> jumlah koneksi
  app.get("/api/user/stream", needUser, (req, res) => {
    const { userID } = req.userSession;
    if ((streams.get(userID) || 0) >= 3) return res.status(429).json({ error: "Terlalu banyak tab terbuka." });
    streams.set(userID, (streams.get(userID) || 0) + 1);
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.flushHeaders?.();
    let last = "", lastInv = null, closed = false;
    const push = async () => {
      if (closed) return;
      if (!ua.sessionOf(req)) { res.write("event: expired\ndata: {}\n\n"); return end(); }
      try {
        const user = await usersData.getByID(String(userID));
        if (!user) return end();
        const json = JSON.stringify(ua.liveView(user));
        if (json !== last) { last = json; res.write(`event: user\ndata: ${json}\n\n`); }
        const fp = inventoryFingerprint(user.nomor);
        if (fp !== lastInv) { lastInv = fp; res.write(`event: inventory\ndata: ${JSON.stringify(inventoryOf(user.nomor))}\n\n`); }
      } catch { /* coba lagi pada siklus berikut */ }
    };
    const timer = setInterval(push, 2000);
    const ping = setInterval(() => !closed && res.write(": ping\n\n"), 15000);
    function end() {
      if (closed) return;
      closed = true; clearInterval(timer); clearInterval(ping);
      streams.set(userID, Math.max(0, (streams.get(userID) || 1) - 1));
      res.end();
    }
    req.on("close", end);
    push();
  });

  app.get("/api/public/info", (_req, res) => res.json({ ok: true, whatsappGroup: WA_GROUP_URL }));

  app.get("/api/public/whois", limit("whois", 20, 60_000), wrap(async (req, res) => {
    const q = String(req.query.q || "").trim().replace(/^[#@]/, "");
    if (!/^[A-Za-z0-9]{1,9}$/.test(q)) return res.status(400).json({ error: "Masukkan ID (angka) atau vanity (2-8 huruf/angka)." });
    const user = await usersData.getByID(q);
    if (!user) return res.status(404).json({ error: `User ${q} tidak ditemukan.` });
    const image = await renderStatusImage({ api: null, user, title: "WHOIS", config, utils: { normalizeNumber }, platform: "web" });
    res.setHeader("Cache-Control", "no-store");
    res.type("png").send(image);
  }));

  app.get("/api/public/music/search", limit("msearch", 30, 60_000), wrap(async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.status(400).json({ error: "Ketik judul lagu atau tempel link YouTube." });
    let results;
    try { results = await yt.search(q); } catch { return res.status(502).json({ error: "Pencarian YouTube gagal. Coba lagi nanti." }); }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, results });
  }));

  // Menyiapkan audio (bisa memakan waktu); setelah siap, file diambil lewat /file/:id.
  app.post("/api/public/music/prepare/:id", limit("mprep", 8, 10 * 60_000), wrap(async (req, res) => {
    let meta;
    try { meta = await yt.prepare(req.params.id); } catch (error) {
      if (error.status) throw error;
      console.error(`[public] music prepare: ${String(error?.message || error).replace(/https?:\/\/\S+/g, "[url]").slice(0, 300)}`);
      throw Object.assign(new Error("Gagal menyiapkan lagu. Video mungkin dibatasi atau terlalu panjang."), { status: 502 });
    }
    res.json({ ok: true, title: meta.title, duration: meta.duration, ext: meta.ext });
  }));

  app.get("/api/public/music/file/:id", limit("mfile", 60, 10 * 60_000), (req, res) => {
    const meta = yt.isId(req.params.id) ? yt.getCached(req.params.id) : null;
    if (!meta) return res.status(404).json({ error: "Lagu belum disiapkan atau sudah kedaluwarsa. Putar ulang." });
    const safe = meta.title.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 80) || "musik";
    res.type(meta.ext === "mp3" ? "audio/mpeg" : meta.ext === "webm" ? "audio/webm" : "audio/mp4");
    res.setHeader("Cache-Control", "no-store");
    if (req.query.dl) res.setHeader("Content-Disposition", `attachment; filename="music.${meta.ext}"; filename*=UTF-8''${encodeURIComponent(`${safe}.${meta.ext}`)}`);
    res.sendFile(meta.file, { acceptRanges: true }, (err) => { if (err && !res.headersSent) res.status(404).json({ error: "File tidak tersedia." }); });
  });
}
