/**
 * Koneksi WhatsApp (Baileys) + QR ke dashboard.
 */
import fs from "node:fs";
import makeWASocket, {
  Browsers, DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion, fetchLatestWaWebVersion,
} from "baileys";
import pino from "pino";
import QRCode from "qrcode";
import { SESSION_DIR } from "./paths.js";
import { log, rawTerminal } from "./logger.js";
import { setState, state } from "./state.js";
import { handleMessage, invalidateGroup, cachedGroupMetadata } from "./handler.js";
import { pnJidToNumber } from "./number.js";
import { pickUpsertMessages, createSeen } from "./upsert.js";

export { pickUpsertMessages };
const seen = createSeen(2000);
const WATCHDOG_MS = 60_000;

/** Log Baileys level warn ke atas diteruskan ke logger bot (tanpa kunci/isi pesan) agar kegagalan dekripsi terlihat. */
const baileysLogger = pino({ level: process.env.WA_LOG_LEVEL || "warn" }, {
  write(line) {
    try {
      const o = JSON.parse(line);
      const msg = String(o.msg || o.err?.message || "").slice(0, 160);
      if (!msg) return;
      const err = o.err?.message && o.err.message !== msg ? ` (${String(o.err.message).slice(0, 100)})` : "";
      log.warn(`[WA-lib] ${msg}${err}`);
    } catch { /* ignore */ }
  },
});

let sock = null;
let reconnectTimer = null;
let generation = 0; // naik setiap kali socket lama harus diabaikan
let starting = false;
let failures = 0; // gagal sambung beruntun (untuk jeda bertahap)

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
      logger: baileysLogger,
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
  let gotUpsert = false;
  let upsertWatchdog = null;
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
      const botNumber = pnJidToNumber(current.user?.id) || null;
      setState({
        status: "connected",
        qr: null,
        botNumber,
        botName: current.user?.name || current.user?.verifiedName || null,
        connectedAt: Date.now(),
      });
      log.success(`Terhubung sebagai ${botNumber || "bot"}${state.botName ? ` (${state.botName})` : ""}`);
      gotUpsert = false;
      clearTimeout(upsertWatchdog);
      upsertWatchdog = setTimeout(() => {
        if (!stale() && !gotUpsert) log.warn("[WA] 60 detik sejak terhubung belum ada satu pun event messages.upsert. Bila ada yang mengirim pesan: sesi dipakai bot lain, sesi enkripsi rusak, atau antrean pesan macet.");
      }, WATCHDOG_MS);
      upsertWatchdog.unref?.();
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      clearTimeout(upsertWatchdog);
      log.warn(`[WA] Koneksi ditutup (kode ${code ?? "?"}${lastDisconnect?.error?.message ? `: ${String(lastDisconnect.error.message).slice(0, 80)}` : ""})`);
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
      failures += 1;
      if (code === DisconnectReason.connectionReplaced) {
        log.warn("[WA] Kode 440: sesi ini dipakai proses/perangkat LAIN. Ada bot lain dengan nomor yang sama yang masih berjalan — matikan yang lain, jika tidak keduanya akan saling memutus.");
      }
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
    if (stale()) return;
    gotUpsert = true;
    clearTimeout(upsertWatchdog);
    const { list, late, skipped } = pickUpsertMessages(messages, type, Date.now());
    if (type === "append" && (late || skipped)) {
      log.warn(`[WA] ${late + skipped} pesan masuk bertipe "append": ${late} diproses (umur <= 120 detik), ${skipped} dilewati.`);
    }
    for (const m of list) {
      if (!seen.add(m)) continue;
      // Bukti pesan sampai ke aplikasi (tanpa isi chat).
      const jid = m.key?.remoteJid;
      if (!m.key?.fromMe && jid && !/status@broadcast|@newsletter|@broadcast/.test(jid)) {
        log.info(`[WA] Pesan masuk (${type}) dari ${jid.endsWith("@g.us") ? "grup" : pnJidToNumber(jid) || "kontak"}${m.message ? "" : " (isi kosong/gagal dekripsi)"}`);
      }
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

function resetSession() {
  try {
    fs.rmSync(SESSION_DIR, { recursive: true, force: true });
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
