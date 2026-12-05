/**
 * Facebook Messenger bridge — login via ./cookieFB.json (appstate FCA).
 * - Satu database users (userID AUTOINCREMENT lanjut)
 * - Prefix & cmds sama; file di cmds/ tidak diubah
 * - Identitas FB di kolom nomor: "fb" + facebookUserId
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { commands, commandList } from "./commands.js";
import { usersData, groupsData } from "./database.js";
import { log } from "./logger.js";
import { maskNumber, normalizeNumber } from "./number.js";
import { getRoleLevel, shouldRespond, hasPermission, ROLE_NAMES } from "./permissions.js";
import { state, bus } from "./state.js";
import { EXP_PER_COMMAND, EXP_PER_MESSAGE, MESSAGE_EXP_COOLDOWN_MS, randomMessageMoney } from "./level.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COOKIE_PATH = path.join(ROOT, "cookieFB.json");
const cooldowns = new Map();
const messageExpAt = new Map();

let apiFB = null;
let stopping = false;

/** Identitas stabil untuk kolom users.nomor */
export function fbIdentity(facebookUserId) {
  const id = String(facebookUserId || "").replace(/\D/g, "");
  if (!id || id.length < 5) return null;
  return normalizeNumber(`fb${id}`);
}

function errorText(error) {
  return String(error?.message || error || "Kesalahan tidak diketahui").replace(/[\r\n\t]+/g, " ").slice(0, 700);
}

async function grantExp(api, nomor, amount) {
  try {
    const { user, leveledUp } = await usersData.addExp(nomor, amount);
    if (leveledUp > 0) await api.reply(`Selamat, ${user.nama}. Level Anda naik menjadi Level ${user.level}.`);
  } catch (error) {
    log.warn(`[FB] Gagal menambah EXP: ${errorText(error)}`);
  }
}

async function grantMessageExp(api, nomor) {
  const last = messageExpAt.get(nomor) || 0;
  if (Date.now() - last < MESSAGE_EXP_COOLDOWN_MS) return;
  messageExpAt.set(nomor, Date.now());
  if (messageExpAt.size > 5000) messageExpAt.delete(messageExpAt.keys().next().value);
  await grantExp(api, nomor, EXP_PER_MESSAGE);
  try {
    await usersData.addMoney(nomor, randomMessageMoney());
  } catch (error) {
    log.warn(`[FB] Gagal menambah saldo pesan: ${errorText(error)}`);
  }
}

/** API mirip createApi WA agar cmds tetap kompatibel. */
function createFbApi(api, threadID, messageID) {
  return {
    sock: null,
    chatJid: String(threadID),
    platform: "facebook",
    async sendMessage(content, to = threadID) {
      const body = typeof content === "string" ? content : content?.text || content?.caption || "";
      const target = to || threadID;
      if (content && typeof content === "object" && content.image) {
        return api.sendMessage(content.caption || body || "(gambar)", target, messageID || undefined);
      }
      return api.sendMessage(String(body || content || ""), target, messageID || undefined);
    },
    async reply(content) {
      const body = typeof content === "string" ? content : content?.text || content?.caption || "";
      if (content && typeof content === "object" && content.image) {
        return api.sendMessage(content.caption || "(gambar)", threadID, messageID);
      }
      return api.sendMessage(String(body || ""), threadID, messageID);
    },
    async downloadMedia() {
      return null;
    },
    async react() {},
    async typing() {},
    async profilePictureUrl() {
      return null;
    },
    async getGroupMeta() {
      return null;
    },
    resolveNumber: async () => null,
  };
}

export async function handleFacebookMessage(api, event) {
  try {
    if (!event || event.senderID == null) return;
    const selfId = api.getCurrentUserID?.();
    if (selfId && String(event.senderID) === String(selfId)) return;

    const text = String(event.body || "").trim();
    const prefix = config.prefix;
    const esdeathBare = !text.startsWith(prefix) && /^esdeath(?:\s|$)/i.test(text);
    const isCommand = text.startsWith(prefix) || esdeathBare;
    let body = "";
    if (esdeathBare) {
      const rest = text.replace(/^esdeath\s*/i, "").trim();
      body = rest ? `esdeath ${rest}` : "esdeath";
    } else if (text.startsWith(prefix)) {
      body = text.slice(prefix.length).trim();
    }
    if (isCommand && !body) return;

    const [rawName, ...args] = body ? body.split(/\s+/) : [];
    const commandName = rawName?.toLowerCase();

    const nomor = fbIdentity(event.senderID);
    if (!nomor) return;

    const nama = event.senderName || "FB User";
    const user = await usersData.getOrCreate(nomor, nama);
    if (nama && nama !== "FB User" && (!user.nama || user.nama === "Unknown")) {
      await usersData.set(nomor, { nama }).catch(() => {});
    }

    const isGroup = Boolean(event.isGroup);
    const group = null;
    const roleLevel = getRoleLevel({ number: nomor, isGroupAdmin: false, config });
    const allow = shouldRespond({ roleLevel, user, group, isGroup });
    if (!allow.ok) return;

    const chatJid = String(event.threadID || event.senderID);
    const botApi = createFbApi(api, chatJid, event.messageID);

    const msgEvent = {
      message: event,
      chatJid,
      isGroup,
      senderNumber: nomor,
      senderName: nama,
      body: text,
      mentionNumbers: [],
      quotedNumber: null,
      targetNumber: null,
      groupMeta: null,
      quotedMessageId: event.messageReply?.messageID || null,
      replyToBot: false,
      mediaMessage: null,
      quotedMediaMessage: null,
      platform: "facebook",
    };

    if (!isCommand) {
      if (text) await grantMessageExp(botApi, nomor);
      return;
    }

    const command = commands.get(commandName);
    if (!command) return;
    const cfg = command.config;
    if (!hasPermission(roleLevel, cfg.role)) {
      await botApi.reply(`⛔ Command ini khusus *${ROLE_NAMES[cfg.role] || "role " + cfg.role}* (role ${cfg.role}).`);
      return;
    }

    const cdKey = `${cfg.name}:${nomor}`;
    if (roleLevel < 3 && cfg.cooldown > 0) {
      const last = cooldowns.get(cdKey) || 0;
      const left = last + cfg.cooldown * 1000 - Date.now();
      if (left > 0) {
        await botApi.reply(`⏳ Tunggu *${Math.ceil(left / 1000)} detik* lagi untuk memakai *${prefix}${cfg.name}*.`);
        return;
      }
    }

    let charged = 0;
    if (cfg.price > 0) {
      try {
        const updatedUser = await usersData.subtractMoney(nomor, cfg.price);
        Object.assign(user, updatedUser);
        charged = cfg.price;
      } catch (error) {
        if (error.code !== "INSUFFICIENT_FUNDS") throw error;
        const current = await usersData.get(nomor);
        await botApi.reply(
          `💸 Saldo kamu kurang. Harga *${prefix}${cfg.name}*: ${cfg.price.toLocaleString("id-ID")} • Saldo: ${(current?.money ?? 0).toLocaleString("id-ID")}`,
        );
        return;
      }
    }
    cooldowns.set(cdKey, Date.now());

    log.cmd(`[FB] User #${user.userID} (${user.nama}) → ${prefix}${cfg.name}`);
    state.stats.commands++;
    bus.emit("stats", state.stats);

    try {
      await command.onStart({
        api: botApi,
        event: msgEvent,
        message: event,
        args,
        usersData,
        groupsData,
        threadsData: groupsData,
        user,
        group,
        role: roleLevel,
        config,
        prefix,
        commandName: cfg.name,
        commands: commandList,
        utils: {
          normalizeNumber,
          maskNumber,
          numberToJid: (n) => n,
          ROLE_NAMES,
          uptime: () => Date.now() - state.startedAt,
        },
      });
      await grantExp(botApi, nomor, EXP_PER_COMMAND);
    } catch (error) {
      state.stats.errors++;
      if (charged) await usersData.addMoney(nomor, charged);
      const detail = errorText(error);
      log.error(`[FB] Error command ${cfg.name}: ${detail}`);
      await botApi.reply(`❌ Error ${cfg.name}: ${detail}`).catch(() => {});
    }
  } catch (error) {
    log.error(`[FB] Handler: ${errorText(error)}`);
  }
}

function loadAppState() {
  if (!fs.existsSync(COOKIE_PATH)) {
    log.warn(`[FB] Tidak ada ${COOKIE_PATH} — isi appstate FCA untuk mengaktifkan Messenger`);
    return null;
  }
  try {
    const data = JSON.parse(fs.readFileSync(COOKIE_PATH, "utf8"));
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.appState)) return data.appState;
    if (data && Array.isArray(data.cookies)) return data.cookies;
    log.warn("[FB] cookieFB.json harus array appstate FCA");
    return null;
  } catch (error) {
    log.error(`[FB] Baca cookie gagal: ${errorText(error)}`);
    return null;
  }
}

function saveAppState(appState) {
  try {
    fs.writeFileSync(COOKIE_PATH, JSON.stringify(appState, null, 2));
  } catch (error) {
    log.warn(`[FB] Simpan cookie gagal: ${errorText(error)}`);
  }
}

export async function startFacebook() {
  if (stopping) return null;
  const appState = loadAppState();
  if (!appState) return null;

  let loginFn;
  try {
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    let mod;
    try {
      mod = require("ws3-fca");
    } catch {
      try {
        mod = await import("ws3-fca");
      } catch {
        try {
          mod = require("fca-unofficial");
        } catch {
          mod = await import("fca-unofficial").catch(() => null);
        }
      }
    }
    if (!mod) throw new Error("Paket ws3-fca / fca-unofficial tidak ditemukan. npm install ws3-fca");
    // Bentuk export bervariasi antar versi FCA
    loginFn =
      (typeof mod === "function" && mod) ||
      (typeof mod.default === "function" && mod.default) ||
      (typeof mod.login === "function" && mod.login) ||
      (typeof mod.default?.login === "function" && mod.default.login) ||
      (typeof mod.default?.default === "function" && mod.default.default) ||
      null;
    if (typeof loginFn !== "function") {
      const keys = mod && typeof mod === "object" ? Object.keys(mod).join(", ") : typeof mod;
      throw new Error(`Export login tidak dikenali (keys: ${keys}). Coba reinstall: npm install ws3-fca@latest`);
    }
  } catch (error) {
    log.error(`[FB] Modul login FB gagal dimuat: ${errorText(error)}`);
    return null;
  }

  return new Promise((resolve) => {
    try {
      loginFn({ appState }, (err, api) => {
        if (err || !api) {
          log.error(`[FB] Login gagal: ${errorText(err || "api null")}`);
          resolve(null);
          return;
        }
        apiFB = api;
        try {
          const st = api.getAppState?.();
          if (st) saveAppState(st);
        } catch {
          /* ignore */
        }

        api.setOptions?.({ listenEvents: true, selfListen: false, logLevel: "silent" });
        log.success(`[FB] Messenger online (uid ${api.getCurrentUserID?.() || "?"})`);
        state.facebook = { online: true, userID: api.getCurrentUserID?.() || null };
        bus.emit("status", { facebook: true });

        const onEvent = (error, event) => {
          if (error) {
            log.error(`[FB] listen: ${errorText(error)}`);
            return;
          }
          if (!event) return;
          if (event.type === "message" || event.type === "message_reply") {
            handleFacebookMessage(api, event).catch((e) => log.error(`[FB] ${errorText(e)}`));
          }
        };

        if (typeof api.listenMqtt === "function") api.listenMqtt(onEvent);
        else if (typeof api.listen === "function") api.listen(onEvent);
        else log.warn("[FB] API tidak punya listenMqtt/listen");

        resolve(api);
      });
    } catch (error) {
      log.error(`[FB] Exception: ${errorText(error)}`);
      resolve(null);
    }
  });
}

export function getFacebookApi() {
  return apiFB;
}

export function stopFacebook() {
  stopping = true;
  try {
    apiFB?.logout?.(() => {});
  } catch {
    /* ignore */
  }
  apiFB = null;
}
