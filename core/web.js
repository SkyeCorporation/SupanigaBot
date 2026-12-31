/**
 * Web dashboard (Express) — QR Code, spesifikasi hosting, console live.
 * File manager dashboard memakai core/files.js (path sensitif selalu ditolak).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { config, getPort } from "./config.js";
import { ROOT, DASHBOARD_DIR } from "./paths.js";
import { log, getLogs } from "./logger.js";
import { bus, publicStatus } from "./state.js";
import { systemInfo } from "./system.js";
import { publicCommands, loadCommands } from "./commands.js";
import { usersData, groupsData } from "./database.js";
import { sqliteEngine } from "./sqlite.js";
import { logoutBot, recoverSession, sessionBackupInfo, requestPairing, cancelPairing, PairingError } from "./bot.js";
import { michelleWeb } from "./michelleWeb.js";
import { listPersonalities, createPersonality, deletePersonality, restartPersonality, relinkPersonalityWa, pairPersonality, cancelPersonalityPairing, personalityLogs, MAX_PERSONALITIES } from "./personality.js";
import { matchMichelleCall, michelleBody } from "./michelleNames.js";
import { mountPublicApi } from "./publicApi.js";
import { runShell, shellEnabled } from "./shell.js";
import { updateStatus, pullUpdate, validBranch, RESTART_EXIT_CODE } from "./updater.js";
import {
  listTree, readFile, writeFile, createEntry, renameEntry, deleteEntry, uploadFile,
  checkSyntax, resolvePath, mimeOf, MAX_TEXT_BYTES, MAX_UPLOAD_BYTES,
} from "./files.js";

const COOKIE = "penguin_sid";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const sessions = new Map(); // token -> expiresAt
const alphaMediaStore = new Map(); // id -> { buffer, mime, at }
const ALPHA_MEDIA_TTL_MS = 15 * 60 * 1000;
function pruneAlphaMedia() {
  const now = Date.now();
  for (const [id, item] of alphaMediaStore) {
    if (now - item.at > ALPHA_MEDIA_TTL_MS) alphaMediaStore.delete(id);
  }
}
function storeAlphaMedia(buffer, mime = "image/jpeg") {
  pruneAlphaMedia();
  const id = crypto.randomBytes(12).toString("hex");
  alphaMediaStore.set(id, { buffer, mime, at: Date.now() });
  return id;
}

const failures = new Map(); // ip -> { count, until }

export const APP_INFO = {
  name: "Supaniga MX's",
  edition: "Penguin 1.0.0 Pro",
  version: "1.0.0",
  developer: "Demian (Luxion)",
  role: "Fullstack Developer",
};

function passwordMatches(input, expected) {
  const a = crypto.createHash("sha256").update(String(input), "utf8").digest();
  const b = crypto.createHash("sha256").update(String(expected), "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

function getToken(req) {
  const auth = String(req.headers.authorization || "");
  const bearer = auth.match(/^Bearer\s+([a-f0-9]+)$/i);
  if (bearer) return bearer[1];
  const headerToken = String(req.headers["x-dashboard-token"] || "").trim();
  if (/^[a-f0-9]{32,}$/i.test(headerToken)) return headerToken;
  const queryToken = String(req.query?.token || "").trim();
  if (/^[a-f0-9]{32,}$/i.test(queryToken)) return queryToken;
  const header = req.headers.cookie || "";
  const m = header.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]+)`));
  return m?.[1] || null;
}

function isAuthed(req) {
  const token = getToken(req);
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (!expiresAt || expiresAt < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function requireAuth(req, res, next) {
  if (isAuthed(req)) return next();
  res.status(401).json({ error: "unauthorized" });
}

function requestHost(req) {
  const forwarded = String(req.get("x-forwarded-host") || "").split(",")[0].trim();
  return (forwarded || req.get("host") || "").toLowerCase();
}

function requireSameOrigin(req, res, next) {
  const origin = req.get("origin");
  // Beberapa klien (EventSource, form internal, proxy) tidak mengirim Origin — izinkan bila sudah autentikasi cookie/token.
  if (!origin) return next();
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const host = requestHost(req);
    if (originHost && host && originHost !== host) {
      return res.status(403).json({ error: "Origin tidak diizinkan." });
    }
  } catch {
    return res.status(403).json({ error: "Origin tidak valid." });
  }
  next();
}

async function overview() {
  const [users, groups, groupList] = await Promise.all([usersData.count(), groupsData.count(), groupsData.getAll()]);
  return {
    app: APP_INFO,
    prefix: config.prefix,
    status: publicStatus(),
    system: systemInfo(),
    commands: publicCommands(),
    database: {
      engine: `SQLite (${sqliteEngine || "?"})`, users, groups,
      groupList: groupList.slice(-50).reverse(), admins: config.admin.length, moderators: config.moderator.length,
    },
    logs: getLogs(),
  };
}

export function startWeb() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", true);
  app.use(express.json({ limit: "2mb" }));

  mountPublicApi(app);
  app.get("/api/health", (_req, res) => res.json({ ok: true, app: "supaniga-penguin" }));
  app.get("/api/session", (req, res) => res.json({ authenticated: isAuthed(req), app: APP_INFO }));

  app.post("/api/login", (req, res) => {
    const ip = req.ip || "unknown";
    const failure = failures.get(ip);
    if (failure && failure.until > Date.now()) {
      return res.status(429).json({ ok: false, error: `Terlalu banyak percobaan. Coba lagi ${Math.ceil((failure.until - Date.now()) / 60000)} menit lagi.` });
    }
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!passwordMatches(password, config.dashboard.password)) {
      const count = (failure?.count || 0) + 1;
      failures.set(ip, { count, until: count >= 5 ? Date.now() + 5 * 60 * 1000 : 0 });
      log.warn("Percobaan login dashboard gagal");
      return res.status(401).json({ ok: false, error: "Sandi salah." });
    }
    failures.delete(ip);
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, Date.now() + SESSION_MS);
    const forwardedProto = String(req.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
    const isHttps = req.secure || forwardedProto === "https";
    // Cookie + token di body: beberapa proxy/hosting memblokir cookie cross-site; frontend menyimpan token sebagai cadangan.
    const cookieFlags = [
      `${COOKIE}=${token}`,
      "HttpOnly",
      "Path=/",
      "SameSite=Lax",
      `Max-Age=${SESSION_MS / 1000}`,
    ];
    if (isHttps) cookieFlags.push("Secure");
    res.setHeader("Set-Cookie", cookieFlags.join("; "));
    log.info("Login dashboard berhasil");
    res.json({ ok: true, token, expiresIn: SESSION_MS });
  });

  app.post("/api/logout", (req, res) => {
    const token = getToken(req);
    if (token) sessions.delete(token);
    res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
    res.json({ ok: true });
  });

  app.get("/api/overview", requireAuth, async (_req, res) => res.json(await overview()));
  app.get("/api/system", requireAuth, (_req, res) => res.json(systemInfo()));

  // ---------- File manager (seluruh folder bot, kecuali path yang dilindungi) ----------
  const sendError = (res, error, fallback) => res.status(error.status || 500).json({ error: error.message || fallback });
  const noStore = (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); };

  app.get("/api/fs/tree", requireAuth, noStore, (_req, res) => {
    try { res.json({ ...listTree(), maxTextBytes: MAX_TEXT_BYTES, maxUploadBytes: MAX_UPLOAD_BYTES }); }
    catch (error) { sendError(res, error, "Gagal membaca daftar file."); }
  });

  app.get("/api/fs/file", requireAuth, noStore, (req, res) => {
    try { res.json(readFile(req.query.path)); }
    catch (error) { sendError(res, error, "Gagal membaca file."); }
  });

  // Isi mentah untuk pratinjau gambar dan unduhan. CSP sandbox mencegah file
  // (misalnya SVG) menjalankan skrip di origin dashboard.
  app.get("/api/fs/raw", requireAuth, noStore, (req, res) => {
    try {
      const { relative, absolute } = resolvePath(req.query.path);
      if (!fs.statSync(absolute).isFile()) return res.status(400).json({ error: "Yang dipilih bukan file." });
      res.setHeader("Content-Type", mimeOf(relative));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
      if (req.query.download) res.attachment(path.posix.basename(relative));
      fs.createReadStream(absolute).on("error", (error) => sendError(res, error, "Gagal membaca file.")).pipe(res);
    } catch (error) { sendError(res, error, "Gagal membaca file."); }
  });

  app.post("/api/fs/check", requireAuth, requireSameOrigin, async (req, res) => {
    try {
      if (typeof req.body?.content !== "string") return res.status(400).json({ error: "Konten file harus berupa teks." });
      res.json(await checkSyntax(req.body.path, req.body.content));
    } catch (error) { sendError(res, error, "Gagal memeriksa sintaks."); }
  });

  app.put("/api/fs/file", requireAuth, requireSameOrigin, async (req, res) => {
    try {
      const { path: target, content, sha256: expectedHash, force, skipCheck } = req.body || {};
      if (typeof content !== "string") return res.status(400).json({ error: "Konten file harus berupa teks." });
      if (!skipCheck) {
        const check = await checkSyntax(target, content);
        if (!check.ok) return res.status(422).json({ error: "Sintaks tidak valid.", check });
      }
      const saved = writeFile(target, content, { expectedHash, force: force === true });
      log.warn(`File diedit dari dashboard: ${saved.path}`);
      res.json({ ok: true, ...saved });
    } catch (error) { sendError(res, error, "Gagal menyimpan file."); }
  });

  app.post("/api/fs/create", requireAuth, requireSameOrigin, (req, res) => {
    try {
      const type = req.body?.type === "dir" ? "dir" : "file";
      const created = createEntry(req.body?.path, type, typeof req.body?.content === "string" ? req.body.content : "");
      log.warn(`${type === "dir" ? "Folder" : "File"} dibuat dari dashboard: ${created.path}`);
      res.json({ ok: true, ...created });
    } catch (error) { sendError(res, error, "Gagal membuat file."); }
  });

  app.post("/api/fs/rename", requireAuth, requireSameOrigin, (req, res) => {
    try {
      const moved = renameEntry(req.body?.from, req.body?.to);
      log.warn(`Dashboard mengganti nama: ${moved.from} -> ${moved.to}`);
      res.json({ ok: true, ...moved });
    } catch (error) { sendError(res, error, "Gagal mengganti nama."); }
  });

  app.post("/api/fs/delete", requireAuth, requireSameOrigin, (req, res) => {
    try {
      const removed = deleteEntry(req.body?.path);
      log.warn(`Dashboard menghapus: ${removed.path}`);
      res.json({ ok: true, ...removed });
    } catch (error) { sendError(res, error, "Gagal menghapus."); }
  });

  app.post(
    "/api/fs/upload", requireAuth, requireSameOrigin,
    express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
    (req, res) => {
      try {
        const saved = uploadFile(req.query.path, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), { overwrite: req.query.overwrite === "1" });
        log.warn(`File diunggah dari dashboard: ${saved.path} (${saved.size} byte)`);
        res.json({ ok: true, ...saved });
      } catch (error) { sendError(res, error, "Gagal mengunggah file."); }
    },
  );

  // Shell admin: hanya untuk sesi dashboard yang sudah login dan dari origin yang sama.
  app.get("/api/shell", requireAuth, (_req, res) => res.json({ enabled: shellEnabled(), cwd: ROOT }));
  app.post("/api/shell", requireAuth, requireSameOrigin, async (req, res) => {
    const command = typeof req.body?.command === "string" ? req.body.command.trim() : "";
    if (!command) return res.status(400).json({ error: "Perintah shell kosong." });
    if (command.length > 4000) return res.status(400).json({ error: "Perintah terlalu panjang (maksimal 4000 karakter)." });
    if (!shellEnabled()) return res.status(403).json({ error: "Fitur shell dinonaktifkan (DISABLE_SHELL)." });
    log.warn(`Shell dari dashboard: ${command.slice(0, 300)}`);
    try {
      res.setHeader("Cache-Control", "no-store");
      res.json(await runShell(command));
    } catch (error) {
      res.status(500).json({ error: error.message || "Gagal menjalankan perintah." });
    }
  });

  app.get("/api/update/status", requireAuth, noStore, async (req, res) => {
    res.json(await updateStatus(req.query?.branch));
  });
  app.post("/api/update/pull", requireAuth, requireSameOrigin, async (req, res) => {
    const branch = validBranch(req.body?.branch);
    if (!branch) return res.status(400).json({ ok: false, error: "Nama branch tidak valid." });
    log.warn(`Update dari dashboard: pull timpa origin/${branch} (database dipertahankan)`);
    const result = await pullUpdate(branch);
    const restart = !!req.body?.restart && result.ok;
    res.setHeader("Cache-Control", "no-store");
    res.status(result.ok ? 200 : 500).json({ ...result, restarting: restart });
    if (restart) {
      log.warn("Memulai ulang bot setelah update…");
      setTimeout(() => process.exit(RESTART_EXIT_CODE), 1200);
    }
  });

  // ---- Import/Export database ----
  app.get("/api/database/export", requireAuth, noStore, async (_req, res) => {
    const t = await import("./dbTransfer.js");
    const { getDb } = await import("./database.js");
    let file = "";
    try {
      file = await t.exportSnapshot(getDb);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      res.download(file, `supaniga-${stamp}.db`, (err) => {
        fs.rm(file, { force: true }, () => {});
        if (err && !res.headersSent) res.status(500).json({ ok: false, error: "Export gagal dikirim." });
      });
    } catch (error) {
      if (file) fs.rm(file, { force: true }, () => {});
      res.status(500).json({ ok: false, error: `Export gagal: ${String(error.message || error).slice(0, 120)}` });
    }
  });
  app.get("/api/database/import", requireAuth, noStore, async (_req, res) => {
    res.json({ ok: true, ...(await import("./dbTransfer.js")).pendingInfo() });
  });
  app.post("/api/database/import", requireAuth, requireSameOrigin, noStore, express.raw({ type: () => true, limit: "200mb" }), async (req, res) => {
    const t = await import("./dbTransfer.js");
    const out = t.stageImport(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    if (!out.ok) return res.status(out.status || 400).json({ ok: false, error: out.error });
    log.warn(`Import database disiapkan dari dashboard (${out.users} user); diterapkan saat restart`);
    res.json({ ok: true, users: out.users, bytes: out.bytes, pending: true });
  });
  app.delete("/api/database/import", requireAuth, requireSameOrigin, noStore, async (_req, res) => {
    (await import("./dbTransfer.js")).cancelImport();
    res.json({ ok: true });
  });
  app.post("/api/restart", requireAuth, requireSameOrigin, noStore, (_req, res) => {
    log.warn("Restart dari dashboard (terapkan import database)");
    res.json({ ok: true, restarting: true });
    setTimeout(() => process.exit(RESTART_EXIT_CODE), 1200);
  });

  app.post("/api/wa/logout", requireAuth, async (_req, res) => {
    log.warn("Logout sesi WhatsApp diminta dari dashboard");
    await logoutBot();
    res.json({ ok: true });
  });
  // Pairing Code: alternatif QR pada socket yang sama. Hanya admin; kode tidak pernah masuk log.
  const pairingHits = [];
  app.post("/api/wa/pairing", requireAuth, requireSameOrigin, noStore, async (req, res) => {
    const now = Date.now();
    while (pairingHits.length && now - pairingHits[0] > 10 * 60_000) pairingHits.shift();
    if (pairingHits.length && now - pairingHits.at(-1) < 10_000) return res.status(429).json({ error: "Tunggu beberapa detik sebelum meminta kode lagi." });
    if (pairingHits.length >= 6) return res.status(429).json({ error: "Terlalu banyak permintaan kode. Coba lagi dalam beberapa menit." });
    try {
      pairingHits.push(now);
      const pairing = await requestPairing(req.body?.phone);
      res.json({ ok: true, pairing });
    } catch (error) {
      if (!(error instanceof PairingError)) log.error(`pairing: ${error?.message || error}`);
      res.status(error instanceof PairingError ? error.status : 500).json({ error: error instanceof PairingError ? error.message : "Terjadi kesalahan saat membuat kode." });
    }
  });
  app.get("/api/wa/pairing", requireAuth, noStore, (_req, res) => res.json({ ok: true, pairing: publicStatus().pairing, event: publicStatus().pairingEvent, status: publicStatus().status }));
  app.delete("/api/wa/pairing", requireAuth, requireSameOrigin, noStore, (_req, res) => res.json({ ok: true, cancelled: cancelPairing() }));
  app.post("/api/wa/heal", requireAuth, requireSameOrigin, async (_req, res) => {
    log.warn("Pemulihan sesi WhatsApp diminta dari dashboard");
    const result = await recoverSession("dashboard", { useBackup: true });
    res.json({ ok: true, ...result });
  });
  app.get("/api/wa/backup", requireAuth, noStore, (_req, res) => res.json({ ok: true, backup: sessionBackupInfo() }));
  // ---- Personality Bot: banyak bot (WA/FB) dengan karakter sendiri ----
  app.get("/api/personalities", requireAuth, noStore, (_req, res) => res.json({ ok: true, max: MAX_PERSONALITIES, items: listPersonalities() }));
  app.post("/api/personalities", requireAuth, requireSameOrigin, async (req, res) => {
    const b = req.body || {};
    const out = await createPersonality({ name: b.name, persona: b.persona, cookie: b.cookie, wa: b.wa });
    if (out.ok) log.success(`[Personality] ${out.name} dibuat dari dashboard`);
    res.status(out.ok ? 200 : 400).json(out);
  });
  app.delete("/api/personalities/:id", requireAuth, requireSameOrigin, async (req, res) => {
    const out = await deletePersonality(String(req.params.id));
    if (out.ok) log.warn(`[Personality] ${req.params.id} dihapus dari dashboard`);
    res.status(out.ok ? 200 : 400).json(out);
  });
  app.post("/api/personalities/:id/restart", requireAuth, requireSameOrigin, async (req, res) => {
    const out = await restartPersonality(String(req.params.id));
    res.status(out.ok ? 200 : 400).json(out);
  });
  app.post("/api/personalities/:id/relink", requireAuth, requireSameOrigin, (req, res) => {
    const out = relinkPersonalityWa(String(req.params.id));
    res.status(out.ok ? 200 : 400).json(out);
  });
  const personaPairHits = new Map();
  app.post("/api/personalities/:id/pairing", requireAuth, requireSameOrigin, noStore, async (req, res) => {
    const id = String(req.params.id), now = Date.now();
    const hits = (personaPairHits.get(id) || []).filter((t) => now - t < 10 * 60_000);
    if (hits.length && now - hits.at(-1) < 10_000) return res.status(429).json({ error: "Tunggu beberapa detik sebelum meminta kode lagi." });
    if (hits.length >= 6) return res.status(429).json({ error: "Terlalu banyak permintaan kode. Coba lagi dalam beberapa menit." });
    hits.push(now); personaPairHits.set(id, hits);
    const out = await pairPersonality(id, req.body?.phone);
    res.status(out.ok ? 200 : out.status || 500).json(out.ok ? { ok: true, pairing: out.pairing } : { error: out.error });
  });
  app.delete("/api/personalities/:id/pairing", requireAuth, requireSameOrigin, noStore, (req, res) => res.json(cancelPersonalityPairing(String(req.params.id))));
  app.get("/api/personalities/:id/logs", requireAuth, noStore, (req, res) => res.json({ ok: true, lines: personalityLogs(String(req.params.id)) }));
  // ---- Aset per bot: cookie Facebook dan stiker ekspresi ----
  const botFail = (res, out) => res.status(out.status || 400).json({ error: out.error });
  app.get("/api/bots", requireAuth, noStore, async (_req, res) => res.json({ ok: true, items: (await import("./botAssets.js")).listBots() }));
  app.get("/api/bots/:id/cookie", requireAuth, noStore, async (req, res) => {
    const out = (await import("./botAssets.js")).readCookie(String(req.params.id));
    out.ok ? res.json(out) : botFail(res, out);
  });
  app.put("/api/bots/:id/cookie", requireAuth, requireSameOrigin, noStore, async (req, res) => {
    const assets = await import("./botAssets.js");
    const out = assets.writeCookie(String(req.params.id), req.body?.cookie);
    if (!out.ok) return botFail(res, out);
    log.warn(`[Bot] cookie ${out.row.name} diperbarui dari dashboard`);
    let restarted = false;
    if (req.body?.restart) {
      try {
        if (out.row.builtin) {
          const fb = await import("./facebook.js");
          fb.stopFacebook();
          setTimeout(() => fb.startFacebook().catch(() => {}), 2500);
          restarted = true;
        } else {
          restarted = !!(await restartPersonality(out.row.id)).ok;
        }
      } catch { /* cookie tetap tersimpan */ }
    }
    res.json({ ok: true, info: out.info, restarted });
  });
  app.get("/api/bots/:id/stickers", requireAuth, noStore, async (req, res) => {
    const out = (await import("./botAssets.js")).stickersOf(String(req.params.id));
    out.ok ? res.json(out) : botFail(res, out);
  });
  app.get("/api/bots/:id/stickers/:file", requireAuth, noStore, async (req, res) => {
    const f = (await import("./botAssets.js")).stickerFile(String(req.params.id), String(req.params.file));
    if (!f) return res.status(404).json({ error: "Stiker tidak ditemukan." });
    res.setHeader("Content-Type", f.kind);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(f.file);
  });
  app.post("/api/bots/:id/stickers", requireAuth, requireSameOrigin, noStore, express.raw({ type: () => true, limit: "5mb" }), async (req, res) => {
    const out = (await import("./botAssets.js")).saveSticker(String(req.params.id), req.query.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    out.ok ? res.json(out) : botFail(res, out);
  });
  app.delete("/api/bots/:id/stickers/:file", requireAuth, requireSameOrigin, noStore, async (req, res) => {
    const out = (await import("./botAssets.js")).removeSticker(String(req.params.id), String(req.params.file));
    out.ok ? res.json(out) : botFail(res, out);
  });
  // ---- Michelle AI (chat dan telepon dari dashboard). Rekaman suara hanya diproses di memori. ----
  const michelleError = (res, error) => res.status(error?.status || 500).json({ error: String(error?.message || error).slice(0, 300) });
  app.get("/api/michelle/history", requireAuth, noStore, (_req, res) => res.json({ ok: true, messages: michelleWeb.history(40) }));
  app.post("/api/michelle/chat", requireAuth, requireSameOrigin, async (req, res) => {
    try {
      const out = await michelleWeb.turn({ text: req.body?.text, mode: req.body?.mode, wantVoice: !!req.body?.voice });
      res.json({ ok: true, ...out });
    } catch (error) { michelleError(res, error); }
  });
  app.post("/api/michelle/voice", requireAuth, requireSameOrigin, express.raw({ type: ["audio/*", "application/octet-stream"], limit: "12mb" }), async (req, res) => {
    try {
      const mime = String(req.get("content-type") || "").split(";")[0];
      const out = await michelleWeb.turn({
        audio: { buffer: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), mime: mime === "application/octet-stream" ? "audio/wav" : mime },
        mode: req.query?.mode, wantVoice: req.query?.voice !== "0",
      });
      res.json({ ok: true, ...out });
    } catch (error) { michelleError(res, error); }
  });
  app.post("/api/michelle/clear", requireAuth, requireSameOrigin, (_req, res) => { michelleWeb.clear(); res.json({ ok: true }); });
  app.post("/api/cmds/reload", requireAuth, (_req, res) => {
    const total = loadCommands();
    res.json({ ok: true, total, commands: publicCommands() });
  });

  app.get("/api/alpha-media/:id", requireAuth, (req, res) => {
    pruneAlphaMedia();
    const item = alphaMediaStore.get(String(req.params.id || ""));
    if (!item) return res.status(404).json({ error: "Media tidak ditemukan atau sudah kedaluwarsa." });
    res.setHeader("Content-Type", item.mime || "image/jpeg");
    res.setHeader("Cache-Control", "private, max-age=60");
    res.send(item.buffer);
  });

    // Alpha Tester: uji command sebagai Admin-Tester di chat grup virtual (preview ImgBB untuk attachment)
  app.post("/api/alpha-test", requireAuth, requireSameOrigin, async (req, res) => {
    try {
      const raw = String(req.body?.command || "").trim();
      if (!raw) return res.status(400).json({ ok: false, error: "Command kosong" });
      const prefix = config.prefix || ".";
      // Dukung "michelle ..." tanpa prefix di tester
      let body = raw;
      if (!raw.startsWith(prefix) && matchMichelleCall(raw) !== null) {
        body = michelleBody(matchMichelleCall(raw));
      } else if (raw.startsWith(prefix)) {
        body = raw.slice(prefix.length).trim();
      }
      const [name, ...args] = body.split(/\s+/);
      const { commands } = await import("./commands.js");
      const command = commands.get(String(name || "").toLowerCase());
      if (!command) return res.json({ ok: false, error: `Command "${name}" tidak ditemukan` });

      const { uploadToImgbb } = await import("./imgbb.js");
      const replies = [];

      function toImageBuffer(image) {
        if (!image) return null;
        if (Buffer.isBuffer(image)) return image;
        if (image instanceof Uint8Array) return Buffer.from(image);
        if (typeof image === "string" && image.startsWith("data:")) {
          const b64 = image.split(",")[1] || "";
          return Buffer.from(b64, "base64");
        }
        if (image && image.data) return toImageBuffer(image.data);
        return null;
      }

      async function pushImage(image, caption) {
        const buf = toImageBuffer(image);
        if (!buf?.length) {
          replies.push({ type: "image", caption: caption || "(gambar)", error: "Buffer gambar kosong" });
          return;
        }
        const mime = buf[0] === 0x89 ? "image/png" : buf[0] === 0x47 ? "image/gif" : "image/jpeg";
        const id = storeAlphaMedia(buf, mime);
        const localUrl = `/api/alpha-media/${id}`;

        // Opsional: mirror ke ImgBB (tidak memblokir preview lokal)
        let remoteUrl = "";
        try {
          const up = await uploadToImgbb(buf);
          if (up.ok) remoteUrl = up.url;
        } catch { /* ignore */ }

        replies.push({
          type: "image",
          url: localUrl,
          remoteUrl: remoteUrl || undefined,
          caption: caption || "",
          bytes: buf.length,
        });
      }

      const mockApi = {
        reply: async (content) => {
          if (typeof content === "string") replies.push({ type: "text", text: content });
          else if (content && content.image) await pushImage(content.image, content.caption || "");
          else if (content && content.sticker) replies.push({ type: "sticker", text: "(sticker)" });
          else if (content && typeof content === "object") replies.push({ type: "other", data: String(content.text || content) });
          else replies.push({ type: "other", data: String(content) });
          return { key: { id: "alpha-" + Date.now() } };
        },
        sendMessage: async (c) => {
          if (c && c.image) await pushImage(c.image, c.caption || "");
          else return mockApi.reply(c);
          return { key: { id: "alpha-" + Date.now() } };
        },
        typing: async () => {},
        profilePictureUrl: async () => null,
        downloadMedia: async () => null,
      };
      const virtualUser = {
        userID: 0,
        nama: "Admin-Tester",
        nomor: "0",
        money: 0,
        level: 999,
        exp: 0,
        expToNext: 99900,
        status: { banned: false },
      };
      const event = {
        chatJid: "120363alpha@g.us",
        senderNumber: "0",
        senderName: "Admin-Tester",
        isGroup: true,
        body: raw.startsWith(prefix) ? raw : (prefix + body),
      };
      try {
        await command.onStart({
          api: mockApi,
          event,
          args,
          user: virtualUser,
          group: { groupID: event.chatJid, groupName: "Alpha Lab // SEC", gid: 0, status: { regist: true, banned: false } },
          role: 3,
          config,
          prefix,
          commandName: command.config.name,
          usersData,
          groupsData,
          commands: (await import("./commands.js")).commandList,
          utils: {
            normalizeNumber: (n) => String(n || "").replace(/\D/g, ""),
            ROLE_NAMES: { 0: "User", 1: "Premium", 2: "Moderator Bot", 3: "Admin Bot" },
            uptime: () => process.uptime() * 1000,
          },
        });
      } catch (cmdErr) {
        replies.push({ type: "text", text: `Error command: ${cmdErr.message || cmdErr}` });
      }
      res.json({ ok: true, command: command.config.name, replies });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message || String(error) });
    }
  });


  // Tambah/kurang saldo by userID (bot id). Tidak mengubah skema DB / UI dashboard.
  // Contoh: GET /api/addMoney?botid=1&add=5
  //         GET /api/addMoney?botid=1&sub=5  (atau &kurang=5)
  // Auth: header/query key = MONEY_API_KEY / ADD_MONEY_KEY, atau sesi dashboard.
  async function handleAddMoney(req, res) {
    try {
      const envKey = String(process.env.MONEY_API_KEY || process.env.ADD_MONEY_KEY || "").trim();
      const provided = String(req.query.key || req.headers["x-api-key"] || req.body?.key || "").trim();
      const allowed = envKey ? provided === envKey : isAuthed(req);
      if (!allowed) {
        return res.status(401).json({
          ok: false,
          error: envKey
            ? "Unauthorized. Sertakan key=... (MONEY_API_KEY) atau header x-api-key."
            : "Unauthorized. Login dashboard atau set MONEY_API_KEY di environment.",
        });
      }

      const botid = Number(req.query.botid ?? req.query.id ?? req.body?.botid ?? req.body?.id);
      if (!Number.isInteger(botid) || botid < 1) {
        return res.status(400).json({ ok: false, error: "botid wajib bilangan bulat >= 1 (contoh: botid=1)." });
      }

      const rawAdd = req.query.add ?? req.body?.add;
      const rawSub = req.query.sub ?? req.query.kurang ?? req.body?.sub ?? req.body?.kurang;
      const hasAdd = rawAdd !== undefined && rawAdd !== null && String(rawAdd).trim() !== "";
      const hasSub = rawSub !== undefined && rawSub !== null && String(rawSub).trim() !== "";
      if (hasAdd === hasSub) {
        return res.status(400).json({
          ok: false,
          error: "Pakai salah satu: add=... untuk menambah, atau sub=/kurang= untuk mengurangi.",
        });
      }

      const amount = Number(hasAdd ? rawAdd : rawSub);
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ ok: false, error: "Nilai add/sub harus angka lebih dari 0." });
      }

      const user = await usersData.getByID(botid);
      if (!user) {
        return res.status(404).json({ ok: false, error: `User dengan botid/userID ${botid} tidak ditemukan.` });
      }

      const updated = hasAdd
        ? await usersData.addMoney(user.nomor, amount)
        : await usersData.subtractMoney(user.nomor, amount);

      return res.json({
        ok: true,
        action: hasAdd ? "add" : "sub",
        amount,
        botid: updated.userID,
        nomor: updated.nomor,
        nama: updated.nama,
        money: updated.money,
        before: user.money,
      });
    } catch (error) {
      const code = error.code || "";
      if (code === "INSUFFICIENT_FUNDS") {
        return res.status(400).json({ ok: false, error: "Saldo tidak mencukupi.", code });
      }
      if (code === "INVALID_AMOUNT") {
        return res.status(400).json({ ok: false, error: error.message || "Jumlah tidak valid.", code });
      }
      log.error(`addMoney API: ${error.message || error}`);
      return res.status(500).json({ ok: false, error: error.message || "Gagal mengubah saldo." });
    }
  }
  app.get("/api/addMoney", handleAddMoney);
  app.get("/api/addmoney", handleAddMoney);
  app.post("/api/addMoney", handleAddMoney);
  app.post("/api/addmoney", handleAddMoney);

  app.get("/api/stream", requireAuth, (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const onLog = (entry) => send("log", entry);
    const onStatus = (status) => send("status", status);
    const onStats = () => send("status", publicStatus());
    bus.on("log", onLog); bus.on("status", onStatus); bus.on("stats", onStats);
    const timer = setInterval(() => send("system", systemInfo()), 2000);
    const ping = setInterval(() => res.write(": ping\n\n"), 20000);
    send("status", publicStatus());
    req.on("close", () => {
      bus.off("log", onLog); bus.off("status", onStatus); bus.off("stats", onStats);
      clearInterval(timer); clearInterval(ping);
    });
  });

  app.use("/api", (error, _req, res, next) => {
    if (!error) return next();
    if (error.type === "entity.too.large") return res.status(413).json({ error: "Ukuran data melebihi batas yang diizinkan." });
    res.status(error.status || 400).json({ error: error.message || "Permintaan tidak valid." });
  });

  app.use("/assets", express.static(path.join(ROOT, "assets"), { maxAge: "7d" }));
  // Halaman HTML memakai __ORIGIN__ pada meta tag (og:image, canonical, dll.) agar URL-nya absolut sesuai domain yang dipakai.
  const htmlCache = new Map();
  const serveHtml = (file) => (req, res, next) => {
    try {
      const full = path.join(DASHBOARD_DIR, file);
      const mtime = fs.statSync(full).mtimeMs;
      let hit = htmlCache.get(file);
      if (!hit || hit.mtime !== mtime) { hit = { mtime, text: fs.readFileSync(full, "utf8") }; htmlCache.set(file, hit); }
      const origin = `${req.protocol}://${req.get("host")}`.replace(/[<>"'\s]/g, "");
      res.setHeader("Cache-Control", "no-cache");
      res.type("html").send(hit.text.replaceAll("__ORIGIN__", origin));
    } catch { next(); }
  };
  app.get("/robots.txt", (req, res) => res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /dashboard/admin/\nDisallow: /api/\n\nSitemap: ${req.protocol}://${req.get("host")}/sitemap.xml\n`.replace(/[<>"']/g, "")));
  app.get("/sitemap.xml", (req, res) => res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${`${req.protocol}://${req.get("host")}`.replace(/[<>"'&\s]/g, "")}/</loc></url></urlset>\n`));
  // Publik (global): / dan /dashboard/ → pilihan Users/Admin; /dashboard/users/ → halaman users. Admin: /dashboard/admin/ (login, noindex).
  app.get("/dashboard/index.html", (_req, res) => res.redirect(301, "/dashboard/"));
  app.get(["/", "/dashboard", "/dashboard/"], serveHtml("index.html"));
  app.get(["/dashboard/users", "/dashboard/users/", "/dashboard/users/index.html"], serveHtml("users/index.html"));
  app.get(["/dashboard/users/chess", "/dashboard/users/chess/", "/dashboard/users/chess/index.html"], (req, res, next) => (req.path === "/dashboard/users/chess" ? res.redirect(301, "/dashboard/users/chess/") : next()), serveHtml("users/chess/index.html"));
  // Mesin aturan yang sama dipakai server dan browser (tanpa dependensi).
  app.get("/dashboard/users/chess/rules.js", (_req, res) => { res.setHeader("Cache-Control", "no-cache"); res.type("application/javascript").sendFile(path.join(ROOT, "core", "chess", "rules.js")); });
  app.get(["/dashboard/admin", "/dashboard/admin/", "/dashboard/admin/index.html"], (req, res, next) => (req.path === "/dashboard/admin" ? res.redirect(301, "/dashboard/admin/") : next()), serveHtml("admin/index.html"));
  app.get("/dashboard/admin/michelle.html", serveHtml("admin/michelle.html"));
  app.get("/dashboard/michelle.html", (_req, res) => res.redirect(301, "/dashboard/admin/michelle.html"));
  app.get("/favicon.ico", (_req, res) => res.redirect(301, "/dashboard/favicon.ico"));
  app.use("/dashboard", express.static(DASHBOARD_DIR, {
    index: false,
    maxAge: 0,
    etag: true,
    // HTML/JS/CSS selalu divalidasi ulang (ETag) agar hasil update langsung tampil tanpa cache lama.
    setHeaders: (res, filePath) => { res.setHeader("Cache-Control", filePath.includes(`${path.sep}vendor${path.sep}`) ? "public, max-age=86400" : "no-cache"); },
  }));
  import("./chess/store.js").then((m) => { const run = () => { try { m.pruneOldGames(); } catch {} }; run(); setInterval(run, 6 * 3600_000).unref?.(); }).catch(() => {});
  const port = getPort();
  app.listen(port, "0.0.0.0", () => log.success(`Dashboard web aktif di port ${port} → buka http://localhost:${port}/dashboard/`));
  return app;
}
