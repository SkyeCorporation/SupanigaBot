/** ID bot (angka) atau vanity (huruf+angka, awalan @ boleh, tanpa membedakan besar kecil). */
function botID(value) {
 const text = String(value || "").trim();
 if (/^#?[1-9]\d*$/.test(text)) {
  const id = Number(text.replace("#", ""));
  return Number.isSafeInteger(id) ? id : null;
 }
 const vanity = text.replace(/^@/, "");
 return /^[A-Za-z0-9]{2,8}$/.test(vanity) && /[A-Za-z]/.test(vanity) ? vanity : null;
}

async function findGroup({ api, event, groupsData, prefix }, action, value) {
 if (value !== undefined) {
 const id = botID(value);
 if (!id) {
 await api.reply("Opsi tidak valid.");
 return null;
 }
 const group = await groupsData.getByGid(id);
 if (!group) await api.reply(`Grup dengan GID ${id} tidak ditemukan.`);
 return group;
 }
 if (!event.isGroup) {
 await api.reply("Opsi tidak valid.");
 return null;
 }
 return groupsData.get(event.chatJid);
}

function formatDateTime(value) {
 const date = value instanceof Date ? value : new Date(value);
 if (Number.isNaN(date.getTime())) return String(value || "—");
 return new Intl.DateTimeFormat("id-ID", {
 dateStyle: "medium",
 timeStyle: "short",
 }).format(date);
}

function wrapLine(text, maxChars, maxLines) {
 const words = String(text || "").split(" ").filter(Boolean);
 const lines = [];
 let line = "";
 for (let word of words) {
 while (word.length > maxChars) {
 if (line) { lines.push(line); line = ""; }
 lines.push(word.slice(0, maxChars));
 word = word.slice(maxChars);
 }
 if (!line) line = word;
 else if (line.length + 1 + word.length <= maxChars) line += ` ${word}`;
 else { lines.push(line); line = word; }
 if (lines.length === maxLines) break;
 }
 if (line && lines.length < maxLines) lines.push(line);
 if (words.length && lines.length === maxLines) {
 const joined = lines.join(" ");
 if (joined.length < String(text || "").length) {
 const last = lines[maxLines - 1];
 lines[maxLines - 1] = `${last.slice(0, Math.max(1, maxChars - 1))}…`;
 }
 }
 return lines.filter(Boolean);
}

async function renderGroupInfoImageLegacy(group) {
 const { svgToPng, esc, fontSafe, FONTS } = require("./lib/render");
 const { svgIcon } = require("./lib/card-icons");
 const W = 1200;
 const H = 780;
 const registration = group.status?.regist ? "VERIFIED" : "PENDING";
 const access = group.status?.banned ? "LOCKED" : "ACTIVE";
 const registrationColor = group.status?.regist ? "#34d399" : "#fbbf24";
 const accessColor = group.status?.banned ? "#f87171" : "#67e8f9";
 const name = fontSafe(group.groupName || "Unknown Group", 36, "Group");
 const gid = fontSafe(String(group.gid ?? "—"), 14, "—");
 const gidFull = fontSafe(String(group.groupID || "—"), 64, "—");
 const created = fontSafe(formatDateTime(group.createdAt), 36, "—");
 const reason = group.status?.bannedReason
 ? fontSafe(String(group.status.bannedReason), 72, "")
 : "";
 const securityLines = reason
 ? wrapLine(`Banned: ${reason}`, 36, 2)
 : ["No active restriction"];

 const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
 <defs>
 <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
 <stop offset="0%" stop-color="#020617"/>
 <stop offset="52%" stop-color="#0f172a"/>
 <stop offset="100%" stop-color="#082f49"/>
 </linearGradient>
 <linearGradient id="surface" x1="0" y1="0" x2="1" y2="1">
 <stop offset="0%" stop-color="#162033"/>
 <stop offset="100%" stop-color="#0b1120"/>
 </linearGradient>
 <linearGradient id="edge" x1="0" y1="0" x2="1" y2="0">
 <stop offset="0%" stop-color="#22d3ee"/>
 <stop offset="48%" stop-color="#818cf8"/>
 <stop offset="100%" stop-color="#34d399"/>
 </linearGradient>
 <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
 <stop offset="0%" stop-color="#172036"/>
 <stop offset="100%" stop-color="#0f172a"/>
 </linearGradient>
 <filter id="glow"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
 </defs>

 <rect width="${W}" height="${H}" fill="url(#bg)"/>
 <path d="M0 620 C240 560 360 690 620 610 C850 540 980 640 1200 580 L1200 780 L0 780 Z" fill="#0ea5e9" opacity="0.06"/>
 <circle cx="1020" cy="118" r="185" fill="#22d3ee" opacity="0.07"/>
 <circle cx="130" cy="650" r="210" fill="#818cf8" opacity="0.08"/>

 <rect x="52" y="54" width="1116" height="696" rx="34" fill="#020617" opacity="0.45"/>
 <rect x="42" y="42" width="1116" height="696" rx="34" fill="url(#surface)" stroke="url(#edge)" stroke-width="2.5"/>
 <rect x="58" y="58" width="1084" height="664" rx="26" fill="none" stroke="#243247" stroke-width="1.4" opacity="0.9"/>

 <g opacity="0.16">
 <polygon points="928,606 1010,562 1092,606 1010,650" fill="#164e63"/>
 <polygon points="928,606 1010,650 1010,716 928,672" fill="#0e7490"/>
 <polygon points="1092,606 1010,650 1010,716 1092,672" fill="#155e75"/>
 <path d="M1010 562v126M928 606l164 0" stroke="#67e8f9" stroke-width="1" opacity="0.35"/>
 </g>

 <text x="84" y="106" font-family="${FONTS.display}" font-size="20" fill="#67e8f9" letter-spacing="4">CARDINAL · GROUP INTELLIGENCE</text>
 <text x="84" y="164" font-family="${FONTS.display}" font-weight="700" font-size="42" fill="#f8fafc">${esc(name)}</text>
 <rect x="84" y="184" width="300" height="5" rx="2.5" fill="url(#edge)" filter="url(#glow)"/>

 <rect x="770" y="86" width="156" height="42" rx="21" fill="#0f172a" stroke="#1e293b"/>
 <circle cx="794" cy="107" r="6" fill="${registrationColor}"/>
 <text x="810" y="113" font-family="${FONTS.display}" font-weight="700" font-size="17" fill="${registrationColor}">${registration}</text>
 <rect x="944" y="86" width="156" height="42" rx="21" fill="#0f172a" stroke="#1e293b"/>
 ${svgIcon("shield", 960, 95, 24, accessColor, 1.8)}
 <text x="994" y="113" font-family="${FONTS.display}" font-weight="700" font-size="17" fill="${accessColor}">${access}</text>

 <rect x="84" y="226" width="500" height="150" rx="22" fill="#0b1220" opacity="0.55"/>
 <rect x="78" y="220" width="500" height="150" rx="22" fill="url(#panel)" stroke="#263349" stroke-width="1.5"/>
 ${svgIcon("id", 108, 246, 34, "#22d3ee", 1.8)}
 <text x="156" y="258" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8" letter-spacing="2">BOT GROUP ID</text>
 <text x="108" y="326" font-family="${FONTS.display}" font-weight="700" font-size="58" fill="#22d3ee">${esc(gid)}</text>

 <rect x="622" y="226" width="494" height="150" rx="22" fill="#0b1220" opacity="0.55"/>
 <rect x="616" y="220" width="494" height="150" rx="22" fill="url(#panel)" stroke="#263349" stroke-width="1.5"/>
 ${svgIcon("check", 646, 246, 34, registrationColor, 1.8)}
 <text x="694" y="258" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8" letter-spacing="2">REGISTRATION STATUS</text>
 <text x="646" y="308" font-family="${FONTS.display}" font-weight="700" font-size="30" fill="${registrationColor}">${registration}</text>
 <text x="646" y="342" font-family="${FONTS.mono}" font-size="16" fill="#94a3b8">Access: ${access}</text>
 ${svgIcon("shield", 1034, 246, 34, accessColor, 1.8)}

 <rect x="84" y="408" width="1032" height="126" rx="22" fill="#0b1220" opacity="0.55"/>
 <rect x="78" y="402" width="1032" height="126" rx="22" fill="#0f172a" stroke="#263349" stroke-width="1.5"/>
 ${svgIcon("chat", 108, 442, 38, "#a78bfa", 1.7)}
 <text x="164" y="444" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8" letter-spacing="2">GROUP ID / THREAD</text>
 <text x="108" y="494" font-family="${FONTS.mono}" font-size="24" fill="#e2e8f0">${esc(gidFull)}</text>

 <rect x="84" y="566" width="500" height="110" rx="20" fill="#0b1220" opacity="0.55"/>
 <rect x="78" y="560" width="500" height="110" rx="20" fill="url(#panel)" stroke="#263349" stroke-width="1.5"/>
 ${svgIcon("race", 108, 586, 34, "#fbbf24", 1.8)}
 <text x="156" y="598" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8" letter-spacing="2">CREATED</text>
 <text x="108" y="644" font-family="${FONTS.display}" font-size="25" fill="#cbd5e1">${esc(created)}</text>

 <rect x="622" y="566" width="494" height="110" rx="20" fill="#0b1220" opacity="0.55"/>
 <rect x="616" y="560" width="494" height="110" rx="20" fill="${reason ? "#2a1218" : "url(#panel)"}" stroke="${reason ? "#7f1d1d" : "#263349"}" stroke-width="1.5"/>
 ${svgIcon(reason ? "shield" : "spark", 646, 586, 34, reason ? "#f87171" : "#34d399", 1.8)}
 <text x="694" y="598" font-family="${FONTS.mono}" font-size="14" fill="#94a3b8" letter-spacing="2">SECURITY NOTE</text>
 <text x="646" y="632" font-family="${FONTS.display}" font-size="20" fill="${reason ? "#fca5a5" : "#a7f3d0"}">${esc(securityLines[0] || "")}</text>
 ${securityLines[1] ? `<text x="646" y="658" font-family="${FONTS.display}" font-size="16" fill="#fda4af">${esc(securityLines[1])}</text>` : ""}

 <text x="84" y="704" font-family="${FONTS.mono}" font-size="13" fill="#64748b">SUPANIGA MX · PENGUIN · LIVE GROUP SNAPSHOT</text>
</svg>`;
 return svgToPng(svg);
}

async function renderUserInfoImageLegacy(user, roleLabel) {
 const { svgToPng, esc, fontSafe, FONTS } = require("./lib/render");
 const W = 1100;
 const H = 680;
 const name = fontSafe(user.nama || "Unknown", 32, "User");
 const nomor = fontSafe(String(user.nomor || "—"), 36, "—");
 const money = (Math.round((Number(user.money) || 0) * 100) / 100).toLocaleString("id-ID");
 const task = user.task ? fontSafe(String(user.task), 36, "—") : "— none —";
 const banned = user.status?.banned ? "BANNED" : "ACTIVE";
 const banColor = user.status?.banned ? "#f87171" : "#34d399";

 const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
 <defs>
 <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
 <stop offset="0%" stop-color="#020617"/>
 <stop offset="100%" stop-color="#1e1b4b"/>
 </linearGradient>
 <linearGradient id="neon" x1="0" y1="0" x2="1" y2="0">
 <stop offset="0%" stop-color="#818cf8"/><stop offset="100%" stop-color="#22d3ee"/>
 </linearGradient>
 </defs>
 <rect width="${W}" height="${H}" fill="url(#bg)"/>
 <rect x="36" y="36" width="${W - 72}" height="${H - 72}" rx="28" fill="#0b1020" stroke="url(#neon)" stroke-width="2"/>
 <text x="72" y="100" font-family="${FONTS.display}" font-size="20" fill="#a5b4fc" letter-spacing="3">CARDINAL · USER INTEL</text>
 <text x="72" y="160" font-family="${FONTS.display}" font-weight="700" font-size="40" fill="#f8fafc">${esc(name)}</text>
 <text x="72" y="200" font-family="${FONTS.mono}" font-size="18" fill="#94a3b8">UID ${esc(String(user.userID ?? "—"))} · ${esc(roleLabel || "User")}</text>

 <rect x="72" y="240" width="440" height="100" rx="16" fill="#111827"/>
 <text x="96" y="278" font-family="${FONTS.mono}" font-size="13" fill="#64748b">IDENTITY</text>
 <text x="96" y="318" font-family="${FONTS.mono}" font-size="22" fill="#e2e8f0">${esc(nomor)}</text>

 <rect x="540" y="240" width="450" height="100" rx="16" fill="#111827"/>
 <text x="564" y="278" font-family="${FONTS.mono}" font-size="13" fill="#64748b">BALANCE</text>
 <text x="564" y="318" font-family="${FONTS.display}" font-size="32" fill="#34d399">${esc(money)}</text>

 <rect x="72" y="370" width="440" height="100" rx="16" fill="#111827"/>
 <text x="96" y="408" font-family="${FONTS.mono}" font-size="13" fill="#64748b">LEVEL / EXP</text>
 <text x="96" y="448" font-family="${FONTS.display}" font-size="28" fill="#67e8f9">Lv ${esc(String(user.level ?? 0))} · EXP ${esc(String(user.exp ?? 0))}</text>

 <rect x="540" y="370" width="450" height="100" rx="16" fill="#111827"/>
 <text x="564" y="408" font-family="${FONTS.mono}" font-size="13" fill="#64748b">ACCOUNT</text>
 <text x="564" y="448" font-family="${FONTS.display}" font-size="28" fill="${banColor}">${banned}</text>

 <rect x="72" y="500" width="918" height="90" rx="16" fill="#0f172a"/>
 <text x="96" y="538" font-family="${FONTS.mono}" font-size="13" fill="#64748b">ACTIVE TASK</text>
 <text x="96" y="572" font-family="${FONTS.display}" font-size="24" fill="#fbbf24">${esc(task)}</text>
</svg>`;
 return svgToPng(svg);
}

const intel = require("./lib/intelCards");

async function renderGroupInfoImage(group, live = null, stats = null) {
 try {
  return await intel.renderGroupIntelImage({ group, live, stats, now: new Date() });
 } catch (error) {
  console.error("[c gi] kartu intel gagal, pakai desain lama:", error.message);
  return renderGroupInfoImageLegacy(group);
 }
}

async function renderUserInfoImage(user, roleLabel, extra = {}) {
 try {
  return await intel.renderUserIntelImage({ user, roleLabel, extra, now: new Date() });
 } catch (error) {
  console.error("[c ui] kartu intel gagal, pakai desain lama:", error.message);
  return renderUserInfoImageLegacy(user, roleLabel);
 }
}

async function collectGroupExtras({ api, groupsData }, group) {
 let live = null;
 const jid = String(group.groupID || "");
 if (api?.sock?.groupMetadata && jid.endsWith("@g.us")) {
  try {
   const meta = await Promise.race([
    api.sock.groupMetadata(jid),
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3500)),
   ]);
   live = intel.normalizeLive(meta);
  } catch {}
 }
 let stats = null;
 try {
  const all = await groupsData.getAll();
  if (Array.isArray(all)) stats = { total: all.length, registered: all.filter((g) => g?.status?.regist).length };
 } catch {}
 return { live, stats };
}

async function collectUserExtras({ usersData }, user) {
 const extra = {};
 try {
  const { raceLabel } = require("./lib/race");
  extra.raceName = raceLabel(user.race);
 } catch {}
 try {
  const { getAchievement } = require("./lib/achievements");
  extra.achievementTitle = getAchievement(user.equippedAch)?.name || null;
 } catch {}
 try {
  const all = await usersData.getAll();
  if (Array.isArray(all) && all.length) {
   extra.totalUsers = all.length;
   const lvl = (u) => (Number(u.level) || 0) * 1e9 + (Number(u.exp) || 0);
   extra.rankLevel = 1 + all.filter((u) => lvl(u) > lvl(user)).length;
   extra.rankMoney = 1 + all.filter((u) => (Number(u.money) || 0) > (Number(user.money) || 0)).length;
  }
 } catch {}
 return extra;
}

async function notifyRegist(context, group, action) {
 try {
 const { notifyAllAdmins, formatGroupRegistration } = await import("../core/adminNotify.js");
 const { event, user, role, utils } = context;
 const roleName = utils?.ROLE_NAMES?.[role] || (role >= 3 ? "Admin Bot" : "Moderator Bot");
 const text = formatGroupRegistration({
 groupName: group.groupName,
 groupId: group.groupID,
 role: roleName,
 adminNumber: event.senderNumber,
 adminName: user?.nama || event.senderName || "—",
 adminUserId: user?.userID,
 action,
 when: new Date(),
 });
 await notifyAllAdmins(text);
 } catch (error) {
 console.warn("[c] notify regist:", error?.message || error);
 }
}

// Reset database (udbr/dbr): admin masuk task konfirmasi, lalu membalas RESET dalam 60 detik.
const RESET_TASK = "Reset Database";
const RESET_TTL = 60 * 1000;
const resetPending = new Map();
const resetKey = (chatJid, sender) => `${chatJid}:${sender}`;

module.exports = {
 renderGroupInfoImage,
 renderUserInfoImage,
 config: {
 name: "c",
 aliases: ["cardinal"],
 cooldown: 3,
 description: "Cardinal: registrasi grup, info grup/user (gambar), warn, moderasi. Ketik c help",
 usage: "c help | gr/ugr/gi [GID] | ui <ID user> | warn <ID user> <alasan> | ban/unban | gban/ungban | cmdload | cboost | cmoney | shcancel | cexp | custach | caivoice | udbr | dbr",
 category: "Admin",
 price: 0,
 role: 2,
 },
 hasPendingSelection(chatJid, senderNumber, quotedMessageId, text) {
 const key = resetKey(chatJid, senderNumber);
 const req = resetPending.get(key);
 if (!req) return false;
 if (req.expiresAt <= Date.now()) {
 resetPending.delete(key);
 return false;
 }
 return /^reset$/i.test(String(text || "").trim());
 },
 async onReply({ api, event, usersData, groupsData }) {
 const key = resetKey(event.chatJid, event.senderNumber);
 const req = resetPending.get(key);
 if (!req || req.expiresAt <= Date.now()) {
 resetPending.delete(key);
 return false;
 }
 const fresh = await usersData.get(event.senderNumber);
 if (fresh?.task !== RESET_TASK) {
 resetPending.delete(key);
 return false;
 }
 resetPending.delete(key);
 const lines = ["*Reset database selesai*"];
 const u = await usersData.resetAll();
 lines.push(`*User dihapus:* ${u.users}`);
 if (req.mode === "dbr") {
 const g = await groupsData.resetAll();
 lines.push(`*Grup dihapus:* ${g.groups}`);
 } else {
 lines.push("*Data grup:* dipertahankan");
 }
 lines.push("Hitungan ID mulai dari 1 lagi. Akun dibuat ulang otomatis saat user mengirim pesan.");
 await api.reply(lines.join("\n"));
 return true;
 },
 onStart: async function (context) {
 const { api, event, args, groupsData, usersData, config, utils, prefix, role, user } = context;
 if (!(role >= 2)) return api.reply("Command Cardinal khusus Moderator Bot dan Admin Bot.");
 const [rawAction, target, ...rest] = args;
 const action = rawAction?.toLowerCase();

 if (action === "caivoice") {
 if (!(role >= 3)) return api.reply("Pengaturan suara Michelle khusus Admin Bot.");
 const V = require("./lib/michelleVoice");
 const choice = String(target || "").toLowerCase();
 const label = (c) => (c.provider === "gemini" ? `Gemini (voice ${c.geminiVoice})` : "OpenRouter HeyGen (voice Noelle)");
 if (!choice) {
 return api.reply([
 "*Suara Michelle (TTS)*",
 `*Aktif:* ${label(V.getVoiceConfig())}`,
 `Ganti: *${prefix}c caivoice nvidia* (suara bawaan) atau *${prefix}c caivoice gemini [nama voice]*`,
 ].join("\n"));
 }
 let cfg;
 if (["gemini", "google"].includes(choice)) {
 const voice = rest[0] ? rest[0].replace(/[^A-Za-z]/g, "").slice(0, 30) : V.getVoiceConfig().geminiVoice;
 cfg = V.setVoiceConfig({ provider: "gemini", geminiVoice: (voice || V.DEFAULT_GEMINI_VOICE).replace(/^./, (ch) => ch.toUpperCase()) });
 } else if (["nvidia", "nvdia", "default", "bawaan", "openrouter", "heygen"].includes(choice)) {
 cfg = V.setVoiceConfig({ provider: "openrouter" });
 } else {
 return api.reply("Opsi tidak valid.");
 }
 return api.reply(`Suara Michelle sekarang: *${label(cfg)}*`);
 }

 if (action === "custach") {
 if (!(role >= 3)) return api.reply("Custom achievement khusus Admin Bot.");
 return require("./custach").onStart({ ...context, args: args.slice(1) });
 }

 if (action === "udbr" || action === "dbr") {
 if (!(role >= 3)) return api.reply("Reset database khusus Admin Bot.");
 const key = resetKey(event.chatJid, event.senderNumber);
 resetPending.set(key, { mode: action, expiresAt: Date.now() + RESET_TTL });
 await usersData.setTask(event.senderNumber, RESET_TASK);
 const scope = action === "udbr"
 ? "Semua data user (akun, saldo, level, EXP, achievement, avatar, inventory gacha) akan dihapus dan ID mulai dari 1 lagi. Data grup tidak dihapus."
 : "Semua data user dan semua data grup akan dihapus. ID user dan GID mulai dari 1 lagi.";
 return api.reply(`*Reset database (${action})*\n${scope}\nTindakan ini tidak bisa dibatalkan.\nBalas *RESET* dalam 60 detik untuk melanjutkan, atau ketik ${prefix}cancel untuk membatalkan.`);
 }

 if (action === "cmdload") {
 if (!(role >= 3)) return api.reply("Pemuatan command khusus Admin Bot.");
 const { loadCommands, loadCommand } = await import("../core/commands.js");
 if (!target) return api.reply(`${loadCommands()} command berhasil dimuat ulang.`);
 try {
 const command = loadCommand(target);
 return api.reply(`Command ${command.config.name} berhasil dimuat ulang.`);
 } catch (error) {
 return api.reply(`Gagal memuat command: ${error.message}`);
 }
 }

 if (action === "gr" || action === "ugr") {
 const group = await findGroup(context, action, target);
 if (!group) return;
 {
 const { BOT_ID, botName } = await import("../core/identity.js");
 const { otherBotRegistMessage } = await import("../core/permissions.js");
 const owner = group.status?.regist ? (group.status.regBot || "michelle") : null;
 if (owner && owner !== BOT_ID) return api.reply(otherBotRegistMessage(botName(owner)));
 if (action === "ugr" && !owner) return api.reply(`Grup *${group.groupName}* (GID ${group.gid}) belum diregistrasi.`);
 }
 const { BOT_ID: myBot } = await import("../core/identity.js");
 const updated = await (action === "gr" ? groupsData.regist(group.groupID, myBot) : groupsData.unregist(group.groupID));
 await notifyRegist(context, updated, action === "gr" ? "regist" : "unregist");
 return api.reply(
 `Grup *${updated.groupName}* (GID ${updated.gid}) ${
 action === "gr"
 ? "berhasil diregistrasi. Bot aktif untuk semua anggota."
 : "dicabut registrasinya. Bot hanya merespon admin dan moderator bot."
 }`,
 );
 }

 if (action === "gi") {
 const group = await findGroup(context, action, target);
 if (!group) return;
 try {
 const { live, stats } = await collectGroupExtras(context, group);
 const image = await renderGroupInfoImage(group, live, stats);
 return api.reply({ image });
 } catch (error) {
 return api.reply(`Gagal render info grup: ${error.message}`);
 }
 }

 if (action === "ui") {
 const id = botID(target);
 if (!id) return api.reply("Opsi tidak valid.");
 const targetUser = await usersData.getByID(id);
 if (!targetUser) return api.reply(`User ID ${id} tidak ditemukan.`);
 const roleLabel = (() => {
 const n = utils.normalizeNumber;
 const inList = (list) => Array.isArray(list) && list.some((x) => n(x) === targetUser.nomor);
 if (inList(config?.admin)) return "Admin Bot";
 if (inList(config?.moderator)) return "Moderator Bot";
 return "User";
 })();
 try {
 const extra = await collectUserExtras(context, targetUser);
 const image = await renderUserInfoImage(targetUser, roleLabel, extra);
 return api.reply({ image });
 } catch (error) {
 return api.reply(`Gagal render user intel: ${error.message}`);
 }
 }

 if (action === "cboost") {
 if (!(role >= 3)) return api.reply("Boost khusus Admin Bot.");
 const id = botID(target);
 if (!id) return api.reply("Opsi tidak valid.");
 const targetUser = await usersData.getByID(id);
 if (!targetUser) return api.reply(`User dengan ID ${id} tidak ditemukan.`);
 const mode = String(rest[0] || "").toLowerCase();
 const next = ["on", "true", "1"].includes(mode) ? true : ["off", "false", "0"].includes(mode) ? false : !targetUser.boost;
 const updated = await usersData.setBoost(targetUser.nomor, next);
 return api.reply(`Boost user #${updated.userID} (${updated.nama}): *${updated.boost ? "true" : "false"}*\nPull dan bulk gacha ${updated.boost ? "memakai" : "tidak memakai"} ?boost=true.`);
 }

 if (action === "shcancel") {
 if (!(role >= 2)) return api.reply("Batalkan penjualan shop khusus Moderator dan Admin Bot.");
 const listingId = String(target || "").trim();
 const reason = rest.join(" ").trim().slice(0, 200) || "Dibatalkan oleh admin";
 if (!listingId) return api.reply(`Gunakan: ${prefix}c shcancel <ID penjualan> [alasan]\nContoh: ${prefix}c shcancel A1B2 Harga tidak wajar`);
 let listing;
 try {
 listing = await usersData.shopCancel(listingId, event.senderNumber, { force: true });
 } catch (e) {
 if (e.code === "NOT_FOUND") return api.reply(`Penjualan ${listingId} tidak ditemukan atau sudah tidak aktif.`);
 throw e;
 }
 const { shopNotice } = require("./lib/shopNotice");
 const grp = require("./lib/gameGroup");
 const text = shopNotice(listing, { status: "Ditolak!", reason });
 let sent = false;
 try {
 await api.sendMessage(text, await grp.dmTarget(usersData, listing.seller, { platform: /^fb\d+$/i.test(String(listing.seller)) ? "facebook" : event.platform }));
 sent = true;
 } catch (e) { console.warn(`[c shcancel] gagal kirim ke penjual: ${e?.message || e}`); }
 const seller = await usersData.get(listing.seller).catch(() => null);
 return api.reply(`${text}\n\nItem dikembalikan ke inventory ${seller?.nama || "penjual"} (ID ${seller?.userID ?? "-"}). ${sent ? "Pemberitahuan sudah dikirim ke penjual lewat DM." : "Pemberitahuan DM ke penjual gagal terkirim."}`);
 }

 if (action === "cexp") {
 if (!(role >= 3)) return api.reply("Atur EXP khusus Admin Bot.");
 const id = botID(target);
 const raw = String(rest[0] ?? "").trim();
 if (!id || !/^[+-]?\d+$/.test(raw)) return api.reply(`Gunakan: ${prefix}c cexp <ID user> <jumlah>\nContoh: ${prefix}c cexp 1 500 (EXP jadi 500), ${prefix}c cexp 1 +100 (tambah), ${prefix}c cexp 1 -50 (kurangi)\nEXP dihitung per level; melebihi batas level akan naik level, dan level tidak pernah turun.`);
 const targetUser = await usersData.getByID(id);
 if (!targetUser) return api.reply(`User dengan ID ${id} tidak ditemukan.`);
 const amount = Number(raw);
 const relative = raw.startsWith("+") || raw.startsWith("-");
 const next = Math.max(0, relative ? targetUser.exp + amount : amount);
 const { user: after, leveledUp } = await usersData.setExp(targetUser.nomor, next);
 return api.reply(`*EXP diubah*\n*User:* #${targetUser.userID} (${targetUser.nama})\n*Sebelum:* Level ${targetUser.level}, ${targetUser.exp} EXP\n*Sesudah:* Level ${after.level}, ${after.exp} EXP${leveledUp ? ` (naik ${leveledUp} level)` : ""}`);
 }

 if (action === "cmoney") {
 if (!(role >= 3)) return api.reply("Atur uang khusus Admin Bot.");
 const id = botID(target);
 const raw = String(rest[0] ?? "").trim().replace(",", ".");
 if (!id || !/^[+-]?\d+(\.\d{1,2})?$/.test(raw)) return api.reply(`Gunakan: ${prefix}c cmoney <ID user> <jumlah>\nContoh: ${prefix}c cmoney 1 520 (set jadi 520), ${prefix}c cmoney 1 +10 (tambah), ${prefix}c cmoney 1 -20 (kurangi)`);
 const targetUser = await usersData.getByID(id);
 if (!targetUser) return api.reply(`User dengan ID ${id} tidak ditemukan.`);
 const amount = Number(raw);
 const relative = raw.startsWith("+") || raw.startsWith("-");
 const next = Math.round((relative ? targetUser.money + amount : amount) * 100) / 100;
 if (next < 0) return api.reply(`Saldo tidak boleh negatif. Saldo user #${targetUser.userID} sekarang $${targetUser.money}, hasilnya jadi $${next}.`);
 const updated = await usersData.set(targetUser.nomor, { money: next });
 return api.reply(`*Uang diubah*\n*User:* #${targetUser.userID} (${targetUser.nama})\n*Sebelum:* $${targetUser.money}\n*Sesudah:* $${updated.money ?? next}`);
 }

 if (action === "warn" || action === "unwarn") {
 const id = botID(target);
 const reason = rest.join(" ").trim();
 if (!id || (action === "warn" && !reason)) return api.reply("Opsi tidak valid.");
 const targetUser = await usersData.getByID(id);
 if (!targetUser) return api.reply(`User dengan ID ${id} tidak ditemukan.`);
 if (targetUser.nomor === event.senderNumber) return api.reply("Anda tidak dapat memberi warn kepada diri sendiri.");
 const { getRoleLevel } = await import("../core/permissions.js");
 const targetRole = getRoleLevel({ number: targetUser.nomor, isGroupAdmin: false, config });
 if (targetRole >= 3 && role < 3) return api.reply("Moderator Bot tidak dapat memberi warn kepada Admin Bot.");
 if (action === "unwarn") {
 const after = await usersData.unwarn(targetUser.nomor);
 return api.reply(`Warn user #${after.userID} (${after.nama}) dikurangi. Sekarang *${after.warns}/3*.`);
 }
 const result = await usersData.warn(targetUser.nomor, reason, user?.userID ? `#${user.userID}` : event.senderNumber, 3);
 const t = result.user;
 const lines = [
 `*Warn diberikan*`,
 `*User:* #${t.userID} (${t.nama})`,
 `*Warn:* ${result.warns}/${result.limit}`,
 `*Alasan:* ${reason}`,
 `*Oleh:* ${user?.nama || event.senderName || "—"}`,
 ];
 if (result.banned) lines.push("", `User mencapai ${result.limit} warn dan *otomatis dibanned*. Buka blokir dengan ${prefix}c unban ${t.userID}.`);
 await api.reply(lines.join("\n"));
 if (result.banned) {
 try {
 const { notifyAllAdmins } = await import("../core/adminNotify.js");
 await notifyAllAdmins([
 "*Auto-ban (3 warn)*",
 `*User:* #${t.userID} (${t.nama}) — ${t.nomor}`,
 `*Role:* ${targetRole >= 3 ? "Admin Bot" : targetRole >= 2 ? "Moderator Bot" : "User"}`,
 `*Warn terakhir:* ${reason}`,
 `*Oleh:* ${user?.nama || event.senderName || "—"}`,
 ].join("\n"));
 } catch (error) {
 console.warn("[c] notify auto-ban:", error?.message || error);
 }
 }
 return;
 }

 if (action === "help") {
 const p = prefix;
 const out = [
 "*CARDINAL — Daftar Opsi*",
 "",
 "*Grup*",
 `• ${p}c gr [GID] — registrasi grup`,
 `• ${p}c ugr [GID] — cabut registrasi`,
 `• ${p}c gi [GID] — info grup (gambar)`,
 `• ${p}c gban [alasan] — blokir grup ini`,
 `• ${p}c ungban — buka blokir grup ini`,
 "",
 "*User*",
 `• ${p}c ui <ID user> — intel user (gambar)`,
 `• ${p}c warn <ID user> <alasan> — beri warn (3 warn = banned)`,
 `• ${p}c unwarn <ID user> — kurangi 1 warn`,
 `• ${p}c ban <ID user> [alasan] — banned user`,
 `• ${p}c unban <ID user> — buka banned dan reset warn`,
 ];
 if (role >= 3) {
 out.push(
 "",
 "*Khusus Admin Bot*",
 `• ${p}c cmdload [nama] — muat ulang command`,
 `• ${p}c cboost <ID user> [on|off] — boost user`,
 `• ${p}c shcancel <ID penjualan> [alasan] — batalkan penjualan shop user`,
 `• ${p}c cexp <ID user> <jumlah|+jumlah|-jumlah> — atur EXP user`,
 `• ${p}c cmoney <ID user> <jumlah|+jumlah|-jumlah> — atur uang user`,
 `• ${p}c custach <bintang> <ID user> <ID ach> <nama> — achievement kustom`,
 `• ${p}c caivoice [nvidia|gemini] — suara Michelle`,
 `• ${p}c udbr — reset database user`,
 `• ${p}c dbr — reset database user dan grup`,
 );
 }
 out.push("", "Opsi lain tidak dikenali dan akan dibalas: Opsi tidak valid.");
 return api.reply(out.join("\n"));
 }

 if (action === "ban" || action === "unban") {
 const id = botID(target);
 if (!id) return api.reply("Opsi tidak valid.");
 const targetUser = await usersData.getByID(id);
 if (!targetUser) return api.reply(`User dengan ID ${id} tidak ditemukan.`);
 const protectedUser = [...(config.admin || []), ...(config.moderator || [])]
 .some((number) => utils.normalizeNumber(number) === utils.normalizeNumber(targetUser.nomor));
 if (action === "ban" && protectedUser) return api.reply("Admin dan moderator bot tidak bisa dibanned.");
 const reason = rest.join(" ").trim() || null;
 const updated = await usersData[action](targetUser.nomor, reason);
 return api.reply(`User #${updated.userID} (${updated.nama}) ${action === "ban" ? "dibanned" : "sudah tidak dibanned"}.${action === "ban" && reason ? `\nAlasan: ${reason}` : ""}`);
 }

 if (action === "gban" || action === "ungban") {
 if (!event.isGroup) return api.reply("Command ini hanya untuk grup.");
 const reason = args.slice(1).join(" ").trim() || null;
 const group = await groupsData[action === "gban" ? "ban" : "unban"](event.chatJid, reason);
 return api.reply(`Grup *${group.groupName}* (GID ${group.gid}) ${action === "gban" ? "dibanned" : "sudah tidak dibanned"}.${action === "gban" && reason ? `\nAlasan: ${reason}` : ""}`);
 }

 return api.reply("Opsi tidak valid.");
 },
};
