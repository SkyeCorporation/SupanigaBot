/**
 * Kirim teks ke semua admin (WA pribadi + nomor FB di-skip untuk WA socket).
 * Admin list dari config.json (nomor WA & fb…).
 */
import { createRequire } from "node:module";
import { numberToJid, normalizeNumber } from "./number.js";

const require = createRequire(import.meta.url);
const LUXION = "6285243751428";

function adminNumbers() {
  let config = { admin: [] };
  try {
    config = require("./config.js").config || config;
  } catch {
    /* ignore */
  }
  const set = new Set([LUXION]);
  for (const a of config.admin || []) {
    const n = normalizeNumber(a);
    if (!n) continue;
    // WA sock hanya kirim ke nomor telepon, bukan fb…
    if (/^fb/i.test(n)) continue;
    set.add(n);
  }
  return [...set];
}

/**
 * @param {string} text
 * @param {{ alsoFacebook?: boolean }} [opts]
 */
export async function notifyAllAdmins(text, opts = {}) {
  const body = String(text || "").trim();
  if (!body) return { sent: 0 };

  let sock;
  try {
    sock = require("./bot.js").getSocket?.();
  } catch {
    sock = null;
  }

  let sent = 0;
  let waAllowed = true;
  try { waAllowed = !(await import("./waSafety.js")).isWarmingUp(); } catch { /* abaikan */ }
  if (sock && waAllowed) {
    for (const num of adminNumbers()) {
      const jid = numberToJid(num);
      if (!jid) continue;
      try {
        await sock.sendMessage(jid, { text: body });
        sent += 1;
      } catch {
        /* next */
      }
    }
  }

  // Facebook: kirim ke admin FB jika bridge online
  if (opts.alsoFacebook !== false) {
    try {
      const fb = await import("./facebook.js");
      const api = fb.getFacebookApi?.();
      if (api && typeof api.sendMessage === "function") {
        let config = { admin: [], luxionFacebookIds: ["61596933914431", "61597627022896", "61597636989289"] };
        try {
          config = require("./config.js").config || config;
        } catch {
          /* ignore */
        }
        const fbIds = new Set(config.luxionFacebookIds || ["61596933914431", "61597627022896", "61597636989289"]);
        for (const a of config.admin || []) {
          const n = normalizeNumber(a);
          if (n && /^fb\d+/i.test(n)) fbIds.add(n.replace(/^fb/i, ""));
          if (n && /^\d{10,20}$/.test(n) && !n.startsWith("62")) fbIds.add(n);
        }
        for (const id of fbIds) {
          try {
            await api.sendMessage(body, String(id));
            sent += 1;
          } catch {
            /* next */
          }
        }
      }
    } catch {
      /* FB offline */
    }
  }

  return { sent };
}

export function formatGroupAdded({ groupName, groupId, inviterNumber, inviterName, inviterUserId }) {
  return [
    "# Group Added",
    "",
    `Name: ${groupName || "—"}`,
    `ID: ${groupId || "—"}`,
    `Number: ${inviterNumber || "—"}`,
    `User: ${inviterName || "—"}`,
    `ID: ${inviterUserId != null ? inviterUserId : "—"}`,
    "",
    "*Aju banding untuk melakukan registrasi. Mohon tanggapan Moderator/Admin*",
  ].join("\n");
}

export function formatGroupRegistration({
  groupName,
  groupId,
  role,
  adminNumber,
  adminName,
  adminUserId,
  action = "regist",
  when = new Date(),
}) {
  const d = when instanceof Date ? when : new Date(when);
  const stamp = d.toLocaleString("id-ID", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const title = action === "unregist" ? "# Group Unregistration" : "# Group Registration";
  return [
    title,
    "",
    `Name: ${groupName || "—"}`,
    `ID: ${groupId || "—"}`,
    `Premission: Role ${role || "—"}`,
    `Number: ${adminNumber || "—"}`,
    `Admin: ${adminName || "—"}`,
    `ID: ${adminUserId != null ? adminUserId : "—"}`,
    "",
    `*${stamp}*`,
  ].join("\n");
}
