/**
 * Koneksi WhatsApp (Baileys) + QR ke dashboard.
 */
import fs from "node:fs";
import makeWASocket, {
  Browsers, DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion, fetchLatestWaWebVersion,
} from "baileys";
import pino from "pino";
import QRCode from "qrcode";
import { SESSION_DIR, SESSION_BACKUP_DIR } from "./paths.js";
import { markConnected } from "./waSafety.js";
import { log, rawTerminal, onSignalError } from "./logger.js";
import { healSessionFiles, createHealMonitor, backupSession, backupInfo, restoreSession } from "./sessionHeal.js";
import { setState, state } from "./state.js";
import { handleMessage, invalidateGroup, cachedGroupMetadata } from "./handler.js";
import { pnJidToNumber } from "./number.js";

let sock = null;
let reconnectTimer = null;
let generation = 0; // naik setiap kali socket lama harus diabaikan
let starting = false;
let failures = 0; // gagal sambung beruntun (untuk jeda bertahap)
let lastDecryptLog = 0;
let forbidden = 0; // penolakan 403 beruntun dari WhatsApp
let lastDecryptFail = 0;
let backupTimer = null;
let restoredOn403 = false;
const BACKUP_FIRST_MS = 3 * 60 * 1000; // setelah tersambung stabil
const BACKUP_EVERY_MS = 6 * 60 * 60 * 1000;
const BACKUP_QUIET_MS = 10 * 60 * 1000; // tidak ada gagal dekripsi selama ini

// Versi WhatsApp Web. Versi bawaan Baileys cepat kedaluwarsa; begitu ditolak server
// (kode 405) QR tidak pernah muncul, jadi versi terbaru diambil saat menyambung.
const VERSION_TTL_MS = 6 * 60 * 60 * 1000;
const VERSION_TIMEOUT_MS = 8000;
let waVersion = null;
let waVersionAt = 0;

export function isValidWaVersion(v) {
  return Array.isArray(v) && v.length === 3 && v.every((n) => Number.isInteger(n) && n >= 0);
}

async function resolveWaVersion() {
  if (waVersion && Date.now() - waVersionAt < VERSION_TTL_MS) return waVersion;
  for (const fetcher of [fetchLatestWaWebVersion, fetchLatestBaileysVersion]) {
    try {
      const result = await fetcher({ signal: AbortSignal.timeout(VERSION_TIMEOUT_MS) });
      if (result?.isLatest && isValidWaVersion(result.version)) {
        waVersion = result.version;
        waVersionAt = Date.now();
        log.info(`Versi WhatsApp Web: ${waVersion.join(".")}`);
        return waVersion;
      }
    } catch {
      /* coba sumber berikutnya */
    }
  }
  if (!waVersion) log.warn("Gagal mengambil versi WhatsApp Web terbaru, memakai versi bawaan.");
  return waVersion; // null → Baileys memakai versi bawaannya
}

/** Jeda sambung ulang: 2 dtk, 4 dtk, 8 dtk … maksimal 30 dtk. */
export function reconnectDelay(attempt) {
  return Math.min(30000, 2000 * 2 ** Math.max(0, attempt - 1));
}

function scheduleStart(delay) {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    startBot().catch((err) => {
      log.error(`Gagal memulai bot: ${err.message}`);
      failures += 1;
      scheduleStart(reconnectDelay(failures));
    });
  }, delay);
}

export function getSocket() {
  return sock;
}

export async function startBot() {
  clearTimeout(reconnectTimer);
  if (starting) return sock;
  starting = true;
  const gen = ++generation;
  try {
    setState({ status: "connecting" });
    log.system("Menghubungkan ke WhatsApp…");

    const version = await resolveWaVersion();
    if (gen !== generation) return sock; // dibatalkan (mis. logout) saat menunggu

    fs.mkdirSync(SESSION_DIR, { recursive: true });
    const { state: auth, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
    if (gen !== generation) return sock;

    sock = makeWASocket({
      auth,
      ...(version ? { version } : {}),
      logger: pino({ level: "silent" }),
      browser: Browsers.ubuntu("Chrome"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      cachedGroupMetadata: async (jid) => cachedGroupMetadata(jid),
    });
    attachEvents(sock, gen, saveCreds);
    return sock;
  } finally {
    starting = false;
  }
}

function attachEvents(current, gen, saveCreds) {
  const stale = () => gen !== generation || current !== sock;

  // Socket lama tidak boleh menulis ulang kredensial setelah sesi dihapus.
  current.ev.on("creds.update", () => {
    if (stale()) return;
    saveCreds().catch((err) => log.error(`Gagal menyimpan sesi: ${err.message}`));
  });

  current.ev.on("connection.update", async (update) => {
    if (stale()) return;
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      try {
        const dataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 360, color: { dark: "#05070d", light: "#ffffff" } });
        if (stale()) return;
        failures = 0;
        setState({ status: "qr", qr: dataUrl, qrUpdatedAt: Date.now() });
        log.info("QR Code baru tersedia — scan lewat Dashboard Web (WhatsApp > Perangkat tertaut).");
        QRCode.toString(qr, { type: "terminal", small: true }).then(rawTerminal).catch(() => {});
      } catch (err) {
        log.error(`Gagal membuat gambar QR: ${err.message}`);
      }
    }

    if (connection === "open") {
      failures = 0;
      forbidden = 0;
      markConnected();
      scheduleBackup(BACKUP_FIRST_MS, gen);
      const botNumber = pnJidToNumber(current.user?.id) || null;
      setState({
        status: "connected",
        qr: null,
        botNumber,
        botName: current.user?.name || current.user?.verifiedName || null,
        connectedAt: Date.now(),
      });
      log.success(`Terhubung sebagai ${botNumber || "bot"}${state.botName ? ` (${state.botName})` : ""}`);
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === 403 || process.env.WA_DEBUG === "1") {
        const err = lastDisconnect?.error;
        let detail = "";
        try { detail = JSON.stringify(err?.data ?? err?.output?.payload ?? {}).slice(0, 300); } catch { /* abaikan */ }
        log.warn(`[WA] Alasan putus (kode ${code ?? "?"}): ${String(err?.message || "tidak ada pesan").slice(0, 200)} ${detail}`);
      }
      generation += 1; // socket ini selesai
      setState({ status: "disconnected", connectedAt: null, qr: null });

      if (code === DisconnectReason.loggedOut) {
        log.warn("Sesi WhatsApp keluar. Menghapus sesi & membuat QR baru…");
        resetSession();
        failures = 0;
        setState({ botNumber: null, botName: null });
        scheduleStart(1500);
        return;
      }
      if (code === DisconnectReason.restartRequired) {
        scheduleStart(500);
        return;
      }
      if (code === 403) {
        // 403 = WhatsApp menolak nomor/sesi ini (dibatasi sementara atau perangkat tertaut dicabut).
        // Menyambung terus-menerus hanya memperburuk pembatasan, jadi dibatasi dan lalu berhenti.
        forbidden += 1;
        if (forbidden >= 2 && !restoredOn403 && backupInfo(SESSION_BACKUP_DIR)) {
          restoredOn403 = true;
          log.warn("[WA] Sesi sekarang ditolak berulang. Mencoba memulihkan dari cadangan sesi terakhir yang sehat…");
          recoverSession("otomatis: 403 berulang", { useBackup: true }).catch((e) => log.error(`Pemulihan dari cadangan gagal: ${e.message}`));
          return;
        }
        if (forbidden >= 3) {
          log.error("WhatsApp menolak koneksi (kode 403) 3 kali berturut-turut. Bot berhenti mencoba agar nomor tidak makin dibatasi.");
          log.error("Cek di HP bot: apakah nomor dibatasi/diblokir sementara, dan apakah bot masih ada di Perangkat tertaut. Tunggu beberapa jam, lalu Restart. Bila bot sudah tidak tertaut, pakai Logout sesi di dashboard lalu scan QR baru.");
          setState({ status: "disconnected", connectedAt: null, qr: null });
          return;
        }
        log.warn(`WhatsApp menolak koneksi (kode 403, percobaan ${forbidden}/3). Mencoba lagi dalam 60 detik…`);
        scheduleStart(60000);
        return;
      }
      forbidden = 0;
      failures += 1;
      if (code === 405) {
        // Versi WhatsApp Web ditolak server → ambil ulang versi terbaru.
        waVersionAt = 0;
        log.warn("WhatsApp menolak versi klien (kode 405). Mengambil versi terbaru lalu mencoba lagi…");
      }
      const delay = reconnectDelay(failures);
      log.warn(`Koneksi terputus (kode ${code ?? "?"}). Menyambung ulang dalam ${Math.round(delay / 1000)} detik…`);
      scheduleStart(delay);
    }
  });

  current.ev.on("messages.upsert", async ({ messages, type }) => {
    for (const m of messages) {
      // Pesan yang gagal didekripsi datang tanpa isi (stub CIPHERTEXT) dan sebelumnya terbuang diam-diam.
      const failed = !m?.message && m?.messageStubType === 2;
      if (failed) {
        lastDecryptFail = Date.now();
        healMonitor.hit();
        if (Date.now() - lastDecryptLog > 5000) {
          lastDecryptLog = Date.now();
          const why = String(m.messageStubParameters?.[0] || "").slice(0, 120);
          log.warn(`[WA] Pesan dari ${String(m.key?.participant || m.key?.remoteJid || "?").split("@")[0]} gagal didekripsi${why ? `: ${why}` : ""}`);
        }
      }
      if (process.env.WA_DEBUG === "1") {
        log.info(`[WA-DEBUG] upsert type=${type} jid=${m?.key?.remoteJid} fromMe=${!!m?.key?.fromMe} isi=${m?.message ? Object.keys(m.message)[0] : "kosong"} stub=${m?.messageStubType ?? "-"}`);
      }
    }
    if (type !== "notify") return;
    for (const m of messages) {
      handleMessage(current, m).catch((err) => log.error(`Handler error: ${err.message}`));
    }
  });

  current.ev.on("groups.update", (updates) => updates.forEach((u) => u.id && invalidateGroup(u.id)));
  current.ev.on("group-participants.update", async (update) => {
    if (update?.id) invalidateGroup(update.id);
    try {
      const botJid = current.user?.id;
      if (!botJid || !update?.id) return;
      const botNum = String(botJid).split(":")[0].split("@")[0];
      const action = String(update.action || "");
      const participants = update.participants || [];
      const botAdded =
        action === "add" &&
        participants.some((p) => {
          const id = String(p || "");
          return id.includes(botNum) || id === botJid;
        });
      if (!botAdded) return;

      let subject = update.id;
      let inviterNumber = null;
      let inviterName = "—";
      let inviterUserId = null;
      try {
        const meta = await current.groupMetadata(update.id).catch(() => null);
        if (meta?.subject) subject = meta.subject;
      } catch {
        /* ignore */
      }
      try {
        const author = update.author || update.actor;
        if (author) {
          const { resolveNumber } = await import("./handler.js").catch(() => ({}));
          // resolve via number util
          const { normalizeNumber } = await import("./number.js");
          inviterNumber = normalizeNumber(author);
        }
        if (inviterNumber) {
          const { usersData } = await import("./database.js");
          const u = await usersData.get(inviterNumber);
          if (u) {
            inviterName = u.nama || inviterName;
            inviterUserId = u.userID;
          }
        }
      } catch {
        /* ignore */
      }

      // pastikan grup ada di DB
      try {
        const { groupsData } = await import("./database.js");
        await groupsData.getOrCreate(update.id, subject);
      } catch {
        /* ignore */
      }

      const { notifyAllAdmins, formatGroupAdded } = await import("./adminNotify.js");
      await notifyAllAdmins(
        formatGroupAdded({
          groupName: subject,
          groupId: update.id,
          inviterNumber: inviterNumber || String(update.author || "—"),
          inviterName,
          inviterUserId,
        }),
      );
      log.system(`[WA] Bot ditambahkan ke grup: ${subject}`);
    } catch (error) {
      log.warn(`[WA] group-add notify: ${error?.message || error}`);
    }
  });
}

/**
 * Pulihkan sesi enkripsi tanpa logout: hapus file session-* / sender-key-*,
 * tutup socket lama, lalu sambung ulang. creds.json tetap, jadi tidak perlu scan QR.
 */
export async function recoverSession(reason = "manual", { useBackup = false } = {}) {
  const old = sock;
  generation += 1; // abaikan semua event dari socket lama
  sock = null;
  clearTimeout(reconnectTimer);
  clearTimeout(backupTimer);
  setState({ status: "connecting", qr: null, connectedAt: null });
  try {
    old?.end?.(undefined);
  } catch {
    /* sudah tertutup */
  }
  failures = 0;
  forbidden = 0;
  if (useBackup && restoreSession(SESSION_DIR, SESSION_BACKUP_DIR)) {
    log.warn(`[WA] Pemulihan sesi (${reason}): sesi dikembalikan dari cadangan, menyambung ulang…`);
    scheduleStart(800);
    return { mode: "backup", removed: 0 };
  }
  const removed = healSessionFiles(SESSION_DIR);
  log.warn(`[WA] Pemulihan sesi (${reason}): ${removed} file sesi enkripsi dihapus, menyambung ulang…`);
  scheduleStart(800);
  return { mode: "heal", removed };
}

/** Info cadangan sesi untuk dashboard: { at } atau null. */
export function sessionBackupInfo() {
  return backupInfo(SESSION_BACKUP_DIR);
}

/** Cadangkan sesi saat sehat: tersambung, dan tidak ada gagal dekripsi belakangan ini. */
function scheduleBackup(delay, gen) {
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => {
    if (gen !== generation || state.status !== "connected") return;
    if (Date.now() - lastDecryptFail < BACKUP_QUIET_MS) {
      scheduleBackup(BACKUP_FIRST_MS, gen); // belum tenang, coba lagi nanti
      return;
    }
    try {
      if (backupSession(SESSION_DIR, SESSION_BACKUP_DIR)) log.info("[WA] Cadangan sesi diperbarui.");
    } catch (error) {
      log.warn(`[WA] Gagal mencadangkan sesi: ${error.message}`);
    }
    scheduleBackup(BACKUP_EVERY_MS, gen);
  }, delay);
  backupTimer.unref?.();
}

// Pemulihan otomatis: banyak error dekripsi beruntun berarti sesi enkripsi rusak.
const healMonitor = createHealMonitor({ onHeal: () => recoverSession("otomatis: gagal dekripsi berulang") });
onSignalError(() => healMonitor.hit());

function resetSession() {
  try {
    fs.rmSync(SESSION_DIR, { recursive: true, force: true });
    fs.rmSync(SESSION_BACKUP_DIR, { recursive: true, force: true }); // cadangan sesi yang sudah dicabut tidak boleh dihidupkan lagi
  } catch (err) {
    log.error(`Gagal menghapus sesi: ${err.message}`);
  }
}

/**
 * Logout dari WhatsApp lalu munculkan QR baru (dipanggil dari dashboard).
 * Tidak bergantung pada event "close": sesi selalu dihapus dan QR baru selalu
 * diminta, juga saat bot sedang gagal menyambung atau socket sudah mati.
 */
export async function logoutBot() {
  const old = sock;
  const wasConnected = state.status === "connected";
  generation += 1; // abaikan semua event dari socket lama
  sock = null;
  clearTimeout(reconnectTimer);
  setState({ status: "connecting", botNumber: null, botName: null, qr: null, connectedAt: null });

  if (old) {
    if (wasConnected) {
      // Beri tahu WhatsApp agar perangkat tertaut dicabut; jangan menunggu selamanya.
      await Promise.race([
        old.logout().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    }
    try {
      old.end?.(undefined);
    } catch {
      /* sudah tertutup */
    }
  }

  resetSession();
  failures = 0;
  scheduleStart(500);
}
