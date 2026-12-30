/**
 * Handler pesan masuk -> eksekusi command.
 */
import { downloadMediaMessage, normalizeMessageContent } from "baileys";
import { config } from "./config.js";
import { commands, commandList } from "./commands.js";
import { usersData, groupsData } from "./database.js";
import { log } from "./logger.js";
import { resolveNumber, numberToJid, normalizeNumber, maskNumber } from "./number.js";
import { getRoleLevel, shouldRespond, hasPermission, isRegistCommand, ROLE_NAMES } from "./permissions.js";
import { BOT_ID } from "./identity.js";
import { state, bus } from "./state.js";
import { chargeFor, chargeText } from "./tax.js";
import { EXP_PER_COMMAND, EXP_PER_MESSAGE, MESSAGE_EXP_COOLDOWN_MS, randomMessageMoney } from "./level.js";
import { matchMichelleCall, michelleBody } from "./michelleNames.js";
import { humanDelay } from "./waSafety.js";

const cooldowns = new Map();
const messageExpAt = new Map();
const groupCache = new Map();
const GROUP_TTL = 5 * 60 * 1000;

export async function getGroupMeta(sock, jid, force = false) {
  const cached = groupCache.get(jid);
  if (!force && cached && Date.now() - cached.at < GROUP_TTL) return cached.data;
  try {
    const data = await sock.groupMetadata(jid);
    groupCache.set(jid, { data, at: Date.now() });
    return data;
  } catch {
    return cached?.data || null;
  }
}

export function invalidateGroup(jid) {
  groupCache.delete(jid);
}

export function cachedGroupMetadata(jid) {
  return groupCache.get(jid)?.data;
}

function getText(content) {
  if (!content) return "";
  return (
    content.conversation || content.extendedTextMessage?.text ||
    content.imageMessage?.caption || content.videoMessage?.caption ||
    content.documentMessage?.caption || content.buttonsResponseMessage?.selectedButtonId ||
    content.listResponseMessage?.singleSelectReply?.selectedRowId ||
    content.templateButtonReplyMessage?.selectedId || ""
  );
}

function getContextInfo(content) {
  if (!content) return null;
  for (const value of Object.values(content)) {
    if (value && typeof value === "object" && value.contextInfo) return value.contextInfo;
  }
  return null;
}

function mediaEnvelope(rawMessage, key) {
  if (!rawMessage) return null;
  const normalized = normalizeMessageContent(rawMessage);
  const types = ["imageMessage", "videoMessage", "audioMessage", "documentMessage", "stickerMessage"];
  const type = types.find((name) => normalized?.[name]);
  return type ? { key, message: rawMessage } : null;
}

function errorText(error) {
  return String(error?.message || error || "Kesalahan tidak diketahui").replace(/[\r\n\t]+/g, " ").slice(0, 700);
}

export async function handleMessage(sock, msg) {
  if (!msg?.message || msg.key?.fromMe) return;
  const chatJid = msg.key.remoteJid;
  if (!chatJid || chatJid === "status@broadcast" || chatJid.endsWith("@newsletter") || chatJid.endsWith("@broadcast")) return;

  state.stats.messages++;
  const content = normalizeMessageContent(msg.message);
  const text = getText(content).trim();
  const prefix = config.prefix;
  const isGroup = chatJid.endsWith("@g.us");
  const groupMeta = isGroup ? await getGroupMeta(sock, chatJid) : null;
  const ctx = getContextInfo(content);

  // Respond to a real WhatsApp mention of this bot anywhere in the message,
  // not just when the text starts with the bot's name. Resolve LID/PN mentions
  // through Baileys and group metadata so alternate JIDs work as well.
  const botNumbers = new Set([
    normalizeNumber(sock.user?.id),
    normalizeNumber(sock.user?.phoneNumber),
    normalizeNumber(sock.user?.jid),
  ].filter(Boolean));
  const botJids = new Set([sock.user?.id, sock.user?.lid, sock.user?.phoneNumber, sock.user?.jid].filter(Boolean));
  let mentionedBot = false;
  for (const jid of ctx?.mentionedJid || []) {
    if (botJids.has(jid)) {
      mentionedBot = true;
      break;
    }
    const mentionNumber = await resolveNumber(sock, jid, { groupMeta });
    if (mentionNumber && botNumbers.has(mentionNumber)) {
      mentionedBot = true;
      break;
    }
  }

  // Michelle can be called without prefix, or by mentioning the bot anywhere
  // in a regular message. Explicit prefixed commands retain normal routing.
  const michelleRest = text.startsWith(prefix) ? null : matchMichelleCall(text);
  const michelleBare = michelleRest !== null;
  const mentionCall = !text.startsWith(prefix) && !michelleBare && mentionedBot;
  const isCommand = text.startsWith(prefix) || michelleBare || mentionCall;
  let body = "";
  if (mentionCall) {
    const prompt = text.replace(/@\d+/g, " ").replace(/\s+/g, " ").trim();
    body = prompt ? `michelle ${prompt}` : "michelle";
  } else if (michelleBare) {
    body = michelleBody(michelleRest);
  } else if (text.startsWith(prefix)) {
    body = text.slice(prefix.length).trim();
  }
  if (isCommand && !body) return;
  const [rawName, ...args] = body ? body.split(/\s+/) : [];
  const commandName = rawName?.toLowerCase();

  const senderJid = isGroup ? msg.key.participant : chatJid;
  const senderAlt = isGroup ? msg.key.participantAlt : msg.key.remoteJidAlt;
  const nomor = await resolveNumber(sock, senderJid, { alt: senderAlt, groupMeta });
  if (!nomor) {
    if (isCommand) log.warn("Pesan dilewati: nomor pengirim tidak bisa dibaca dari WhatsApp");
    return;
  }

  const participant = groupMeta?.participants?.find(
    (item) => item.id === senderJid || item.lid === senderJid || normalizeNumber(item.phoneNumber) === nomor,
  );
  const isGroupAdmin = !!participant?.admin;
  const user = await usersData.getOrCreate(nomor, msg.pushName || "Unknown");
  const group = isGroup ? await groupsData.getOrCreate(chatJid, groupMeta?.subject) : null;
  const roleLevel = getRoleLevel({ number: nomor, isGroupAdmin, config });
  // Balasan admin atas permintaan persetujuan/bantuan Michelle Repair (hanya DM, bukan perintah).
  if (!isGroup && !isCommand && text) {
    try {
      const repair = await import("./michelleRepair.js");
      if (repair.hasPendingFor(nomor)) {
        const answer = await repair.handleAdminReply({ number: nomor, text, sock });
        if (answer) {
          await sock.sendMessage(chatJid, { text: answer }, { quoted: msg }).catch(() => {});
          return;
        }
      }
    } catch (error) {
      log.warn(`Michelle Repair: ${errorText(error)}`);
    }
  }
  const allow = shouldRespond({ roleLevel, user, group, isGroup, botId: BOT_ID });
  const registAttempt = !allow.ok && allow.reason === "group_other_bot" && roleLevel >= 2 && isCommand && isRegistCommand(commandName, args);
  if (!allow.ok && !registAttempt) return;

  const api = createApi(sock, msg, chatJid);

  const quotedMessageId = ctx?.stanzaId || null;
  const currentMedia = mediaEnvelope(msg.message, msg.key);
  const quotedMedia = ctx?.quotedMessage && quotedMessageId
    ? mediaEnvelope(ctx.quotedMessage, {
        remoteJid: chatJid,
        id: quotedMessageId,
        participant: ctx.participant || undefined,
        fromMe: false,
      })
    : null;
  const event = {
    message: msg,
    chatJid,
    isGroup,
    senderNumber: nomor,
    senderName: msg.pushName || user.nama,
    body: text,
    mentionNumbers: [],
    quotedNumber: null,
    targetNumber: null,
    groupMeta,
    quotedMessageId,
    replyToBot: false,
    mediaMessage: currentMedia,
    quotedMediaMessage: quotedMedia,
  };

  // Route plain chat to pending PIN/YTA selections (user just types "1" or
  // "1, 2, 3", no reply needed) and replies to the exact Michelle response.
  if (!isCommand && (text || currentMedia)) {
    for (const replyCommand of commandList) {
      const hasPending = replyCommand.hasPendingSelection || replyCommand.hasPendingReply;
      if (typeof hasPending !== "function") continue;
      if (!replyCommand.hasPendingSelection && !quotedMessageId) continue;
      let pending = false;
      try {
        pending = hasPending.call(replyCommand, chatJid, nomor, quotedMessageId, text, event);
      } catch (error) {
        log.error(`Gagal memeriksa balasan ${replyCommand.config.name}: ${errorText(error)}`);
      }
      if (!pending) continue;
      try {
        event.replyToBot = true;
        if (typeof replyCommand.onReply === "function") {
          const handled = await replyCommand.onReply({ api, event, text, quotedMessageId, usersData, groupsData, prefix });
          if (handled !== false) {
            if (replyCommand.config?.task) await usersData.clearTask(nomor).catch(() => {});
            return;
          }
        } else {
          await replyCommand.onStart({ api, event, args: [], prefix, commandName: replyCommand.config.name });
          return;
        }
      } catch (error) {
        const detail = errorText(error);
        log.error(`Error di balasan ${replyCommand.config.name}: ${detail}`);
        await api.reply(` Error ${replyCommand.config.name}: ${detail}`).catch(() => {});
        return;
      }
    }
  }

  if (!isCommand) {
    if (text) {
      await grantMessageExp(api, nomor);
      try {
        const fresh = await usersData.incTotalChat(nomor);
        if (isGroup && fresh) {
          const { evaluateAchievements, renderAchievementCard } = await import("../cmds/lib/achievements.js").catch(() => ({}));
          // CJS require fallback
        }
      } catch { /* ignore */ }
      try {
        if (isGroup) {
          const createRequire = (await import("node:module")).createRequire;
          const require = createRequire(import.meta.url);
          const { evaluateAchievements, renderAchievementCard } = require("../cmds/lib/achievements.js");
          const fresh = await usersData.get(nomor);
          const unlocked = await evaluateAchievements(fresh, usersData);
          for (const ach of unlocked) {
            try {
              const img = await renderAchievementCard(ach, fresh?.userID ?? 0);
              await api.sendMessage({ image: img });
            } catch { /* ignore one */ }
          }
        }
      } catch (e) {
        log.warn(`Achievement check: ${e?.message || e}`);
      }
    }
    return;
  }
  const command = commands.get(commandName);
  const where = isGroup ? `grup "${group?.groupName}" (GID ${group?.gid})` : "chat pribadi";
  // Unknown commands are ignored to prevent repeated typo/legacy command spam.
  if (!command) return;
  const cfg = command.config;
  if (!hasPermission(roleLevel, cfg.role)) {
    await api.reply(` Command ini khusus *${ROLE_NAMES[cfg.role]}* (role ${cfg.role}).`);
    return;
  }
  // Perintah khusus grup (gacha, memulai minigame); subcommand di dmSubs boleh di chat pribadi
  if (cfg.groupOnly && !isGroup && !(cfg.dmSubs || []).includes(String(args[0] || "").toLowerCase())) {
    await api.reply("Perintah ini tidak dapat dilakukan dalam private chat");
    return;
  }
  // Task: user yang sedang dalam task tidak boleh memulai task command lain
  if (cfg.task) {
    const fresh = await usersData.get(nomor);
    if (fresh?.task && fresh.task !== cfg.task) {
      await api.reply(
        `Kamu masih dalam task: *${fresh.task}*.\nSelesaikan pilihan nomornya atau ketik *${prefix}cancel* untuk membatalkan.`,
      );
      return;
    }
  }

  const cdKey = `${cfg.name}:${nomor}`;
  if (roleLevel < 2 && cfg.cooldown > 0) {
    const last = cooldowns.get(cdKey) || 0;
    const left = last + cfg.cooldown * 1000 - Date.now();
    if (left > 0) {
      await api.reply(`Tunggu *${Math.ceil(left / 1000)} detik* lagi untuk memakai *${prefix}${cfg.name}*.`);
      return;
    }
  }

  let charged = 0;
  if (cfg.price > 0) {
    const before = await usersData.get(nomor);
    const bill = chargeFor(cfg.price, before?.money ?? user.money ?? 0);
    try {
      const updatedUser = await usersData.subtractMoney(nomor, bill.total);
      Object.assign(user, updatedUser);
      charged = bill.total;
    } catch (error) {
      if (error.code !== "INSUFFICIENT_FUNDS") throw error;
      const current = await usersData.get(nomor);
      await api.reply(` Saldo kamu kurang. Harga *${prefix}${cfg.name}*: ${chargeText(bill)} • Saldo: ${(current?.money ?? 0).toLocaleString("id-ID")}`);
      return;
    }
  }
  cooldowns.set(cdKey, Date.now());
  event.charged = charged; // total biaya (termasuk pajak) yang sudah dipotong; command boleh me-refund bila gagal

  const mentionNumbers = [];
  for (const jid of ctx?.mentionedJid || []) {
    const number = await resolveNumber(sock, jid, { groupMeta });
    if (number) mentionNumbers.push(number);
  }
  const quotedNumber = ctx?.participant ? await resolveNumber(sock, ctx.participant, { groupMeta }) : null;
  Object.assign(event, { mentionNumbers, quotedNumber, targetNumber: mentionNumbers[0] || quotedNumber || null });

  log.cmd(`User #${user.userID} (${user.nama}) → ${prefix}${cfg.name} di ${where}`);
  state.stats.commands++;
  bus.emit("stats", state.stats);
  try {
    if (cfg.task) {
      await usersData.setTask(nomor, cfg.task);
      user.task = cfg.task;
    }
    await command.onStart({
      api, event, message: msg, args, usersData, groupsData, threadsData: groupsData,
      user, group, role: roleLevel, config, prefix, commandName: cfg.name,
      commands: commandList,
      utils: { normalizeNumber, maskNumber, numberToJid, ROLE_NAMES, uptime: () => Date.now() - state.startedAt },
    });
    await grantExp(api, nomor, EXP_PER_COMMAND);
    try { await usersData.incTotalCommand(nomor); } catch { /* ignore */ }
    try {
      if (isGroup) {
        const { createRequire } = await import("node:module");
        const require = createRequire(import.meta.url);
        const { evaluateAchievements, renderAchievementCard } = require("../cmds/lib/achievements.js");
        const fresh = await usersData.get(nomor);
        const unlocked = await evaluateAchievements(fresh, usersData);
        for (const ach of unlocked) {
          try {
            const img = await renderAchievementCard(ach, fresh?.nama || "User");
            await api.sendMessage({ image: img, caption: ` *${ach.id}* ${ach.name}` });
          } catch { /* ignore */ }
        }
      }
    } catch { /* ignore */ }
  } catch (error) {
    state.stats.errors++;
    if (charged) await usersData.addMoney(nomor, charged);
    const detail = errorText(error);
    log.error(`Error di command ${cfg.name}: ${detail}`);
    await api.reply(` Error ${cfg.name}: ${detail}`).catch(() => {});
  }
}

/** Tambah EXP dan umumkan kenaikan level. Kegagalan EXP tidak boleh mengganggu command. */
async function grantExp(api, nomor, amount) {
  try {
    const { user, leveledUp } = await usersData.addExp(nomor, amount);
    if (leveledUp > 0) await api.reply(`Selamat, ${user.nama}. Level Anda naik menjadi Level ${user.level}.`);
  } catch (error) {
    log.warn(`Gagal menambah EXP: ${errorText(error)}`);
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
    log.warn(`Gagal menambah saldo pesan: ${errorText(error)}`);
  }
}

function toContent(content) {
  return typeof content === "string" ? { text: content } : content;
}

export function createApi(sock, msg, chatJid) {
  return {
    sock,
    chatJid,
    async sendMessage(content, to = chatJid, options = {}) {
      const jid = typeof to === "string" && to.includes("@") ? to : numberToJid(to) || chatJid;
      await humanDelay();
      return sock.sendMessage(jid, toContent(content), options);
    },
    async reply(content) {
      await humanDelay();
      return sock.sendMessage(chatJid, toContent(content), { quoted: msg });
    },
    async downloadMedia(mediaMessage) {
      if (!mediaMessage?.message) throw new Error("Pesan media tidak tersedia untuk diunduh.");
      return downloadMediaMessage(mediaMessage, "buffer");
    },
    async react(emoji) {
      return sock.sendMessage(chatJid, { react: { text: emoji, key: msg.key } });
    },
    /** Indikator "sedang mengetik" (composing) atau berhenti (paused). */
    async typing(active = true, jid = chatJid) {
      try {
        await sock.sendPresenceUpdate(active ? "composing" : "paused", jid);
      } catch {
        /* indikator bersifat opsional */
      }
    },
    /** URL foto profil WhatsApp untuk nomor tertentu, atau null bila disembunyikan. */
    async profilePictureUrl(number) {
      const jid = numberToJid(number);
      if (!jid) return null;
      try {
        return (await sock.profilePictureUrl(jid, "image")) || null;
      } catch {
        return null;
      }
    },
    async getGroupMeta(jid = chatJid, force = false) {
      return getGroupMeta(sock, jid, force);
    },
    resolveNumber: (jid) => resolveNumber(sock, jid),
  };
}
