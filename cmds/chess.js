const grp = require("./lib/gameGroup");

const TASK = "Chess";
const LEVELS = { easy: "Easy (Elo 800)", normal: "Normal (Elo 1600)", hard: "Hard (Elo 2100)", champion: "Champion (Elo 3200)" };
const IDLE_MS = 6 * 60 * 60 * 1000; // sesi dibuang bila tidak ada aktivitas
const MOVE_RE = /^([a-h][1-8])\s*[-,>]?\s*([a-h][1-8])\s*([qrbn])?$/i;

const LINK_RE = /^link$/i;
let hooked = false;
const sessions = new Map(); // nomor -> { room, nomor, chatJid, groupJid, at }

/** Catur berjalan mandiri di proses bot (core/chess); bentuk balasan sama dengan API Skyechess lama. */
async function call(path, params) {
  const { call: run } = await import("../core/chess/botApi.js");
  return run(path, params);
}

/** Gambar papan (PNG) dari room di balasan; null bila gagal. Tidak pernah mengirim link. */
async function boardImage(d) {
  if (!d?.room) return null;
  const { boardPng } = await import("../core/chess/botApi.js");
  return boardPng(d.room);
}

async function sendBoard(send, d, extra = "") {
  const caption = [d.message, extra].filter(Boolean).join("\n\n");
  const img = await boardImage(d);
  return send(img ? { image: img, caption } : caption);
}

function drop(s) {
  sessions.delete(s.nomor);
}

const money = (n) => `$${Number(n).toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;

/** Akhiri sesi dan umumkan skor ke grup terakhir user memakai perintah (hanya sekali per sesi). */
async function finish(s, d, usersData, api, game = null) {
  if (s.done) return;
  s.done = true;
  drop(s);
  await usersData.clearTask(s.nomor).catch(() => {});
  const res = game?.result?.message || d?.hasil?.pesan || d?.message || "Pertandingan selesai.";
  const rw = (game?.rewards || d?.hadiah || []).find((r) => r.userID === s.userID);
  const reward = rw ? (rw.amount > 0 ? `*Hadiah:* ${money(rw.amount)}` : `*Hadiah:* ${rw.note || "tidak ada"}`) : "*Hadiah:* tidak ada (game terlalu singkat)";
  const name = (await usersData.get(s.nomor).catch(() => null))?.nama || "User";
  await grp.announce(api || s.api, usersData, s.nomor, `*Hasil Catur*\n*Pemain:* ${name}\n*Lawan:* Michelle Chess (${s.levelName})\n${res}\n${reward}`).catch(() => {});
}

/** Game yang selesai di web: umumkan hasilnya ke grup dan bersihkan sesi bot. */
async function ensureHook() {
  if (hooked) return;
  hooked = true;
  const { onFinish } = await import("../core/chess/notify.js");
  onFinish(async (game) => {
    for (const s of [...sessions.values()]) {
      if (s.room === game.code && s.api && s.usersData) await finish(s, null, s.usersData, s.api, game);
    }
  });
}

async function sendLink(api, s, dmJid, viaDm, prefix) {
  const { gameLink } = await import("../core/chess/notify.js");
  const { ensureLinkKey } = await import("../core/chess/game.js");
  const text = [
    "*Catur web*",
    `Buka link ini untuk bermain, tanpa perlu login (jangan dibagikan ke orang lain, siapa pun yang punya link bisa menjalankan game ini):\n${gameLink(s.room, await ensureLinkKey(s.room))}`,
    `Hasil akhir dan hadiah dikirim ke grup tempat kamu terakhir memakai perintah chess. Menyerah: ${prefix}chess resign`,
  ].join("\n");
  if (viaDm) { await api.sendMessage(text, dmJid); return api.reply("Link catur sudah dikirim ke DM bot anda."); }
  return api.reply(text);
}

module.exports = {
  config: {
    name: "chess",
    aliases: ["catur"],
    cooldown: 0,
    description: "Main catur melawan Michelle Chess di chat pribadi. Level: easy, normal, hard, champion",
    usage: "chess <easy|normal|hard|champion> [menit] [link] | chess link | chess resign",
    category: "Minigame",
    price: 0,
    role: 0,
    groupOnly: true,
    dmSubs: ["link", "resign", "stop", "menyerah", "board", "papan"],
  },

  // Langkah hanya dibaca di chat pribadi, saat ada sesi aktif, contoh: A2 A4
  hasPendingSelection(chatJid, nomor, quotedId, text, event) {
    if (!grp.acceptsAnswer(event, quotedId)) return false;
    const s = sessions.get(String(nomor));
    if (s && Date.now() - s.at > IDLE_MS) { drop(s); return false; }
    const t = String(text || "").trim();
    return !!s && (MOVE_RE.test(t) || LINK_RE.test(t));
  },

  async onReply({ api, event, text, usersData }) {
    const s = sessions.get(String(event.senderNumber));
    if (!s) return false;
    const u = await usersData.get(s.nomor);
    if (u?.task !== TASK) { drop(s); return false; } // sudah dibatalkan
    if (LINK_RE.test(String(text).trim())) {
      s.at = Date.now();
      const { gameLink } = await import("../core/chess/notify.js");
      const { ensureLinkKey } = await import("../core/chess/game.js");
      await api.reply(`*Catur web*\nLanjutkan permainan ini di web tanpa login (jangan dibagikan):\n${gameLink(s.room, await ensureLinkKey(s.room))}`);
      return true;
    }
    const m = String(text).trim().match(MOVE_RE);
    if (!m) return false;
    s.at = Date.now();
    const params = { room: s.room, userID: s.userID, petak: m[1].toUpperCase(), ke: m[2].toUpperCase(), promosi: (m[3] || "").toLowerCase() };
    let r;
    try {
      r = await call("vsai/move", params);
      if (r.status === 409 && /berubah/i.test(r.data?.error || "")) r = await call("vsai/move", params); // posisi baru berubah: ulang sekali
    } catch (e) {
      console.warn(`[chess] move gagal: ${e.message}`);
      await api.reply("Server catur tidak merespons. Coba kirim langkahnya lagi.");
      return true;
    }
    const d = r.data;
    if (!r.ok) {
      const err = String(d?.error || "");
      if (/sudah berakhir/i.test(err)) { await finish(s, d, usersData, api); await api.reply(err); return true; }
      if (/room .*tidak ditemukan/i.test(err)) { drop(s); await usersData.clearTask(s.nomor).catch(() => {}); await api.reply("Sesi catur sudah tidak ada. Mulai lagi dengan perintah chess."); return true; }
      if (r.status === 400 || /tidak sah|tidak dikenali/i.test(err)) { await api.reply("Gerakan tidak valid."); return true; }
      await api.reply(err || "Gerakan tidak valid.");
      return true;
    }
    await sendBoard((c) => api.reply(c), d);
    if (d.selesai) await finish(s, d, usersData, api);
    return true;
  },

  async onStart({ api, args, event, usersData, prefix }) {
    const nomor = event.senderNumber;
    await ensureHook();
    let list = args.map((x) => String(x));
    const linkMode = list.length > 0 && LINK_RE.test(list[list.length - 1]);
    if (linkMode) list = list.slice(0, -1);
    const sub = String(list[0] || (linkMode ? "link" : "")).toLowerCase();
    await grp.remember(usersData, event);
    const sess = sessions.get(nomor);
    if (sess && event.isGroup) sess.groupJid = event.chatJid; // hasil akhir ke grup terakhir pemakaian
    if (linkMode && sub === "link" && !list.length) {
      if (!sess) return api.reply(`Tidak ada permainan catur yang berjalan. Mulai dengan *${prefix}chess <level> [menit] link* untuk main di web.`);
      return sendLink(api, sess, await grp.dmTarget(usersData, nomor, event), event.isGroup && !grp.fbGroup(event), prefix);
    }
    if (sub === "link") {
      if (!sess) return api.reply(`Tidak ada permainan catur yang berjalan. Mulai dengan *${prefix}chess <level> [menit] link* untuk main di web.`);
      return sendLink(api, sess, await grp.dmTarget(usersData, nomor, event), event.isGroup && !grp.fbGroup(event), prefix);
    }

    if (["resign", "stop", "menyerah"].includes(sub)) {
      const s = sessions.get(nomor);
      if (!s) return api.reply("Tidak ada permainan catur yang sedang berjalan.");
      try {
        const r = await call("vsai/resign", { room: s.room, userID: s.userID });
        await finish(s, r.data, usersData, api);
        return sendBoard((c) => api.reply(c), r.data || { message: "Anda menyerah." });
      } catch {
        await finish(s, null, usersData, api);
        return api.reply("Anda menyerah. Permainan dihentikan.");
      }
    }

    if (["board", "papan"].includes(sub)) {
      const s = sessions.get(nomor);
      if (!s) return api.reply("Tidak ada permainan catur yang sedang berjalan.");
      try {
        const r = await call("getSession", { room: s.room, userID: s.userID });
        if (!r.ok) return api.reply(r.data?.error || "Gagal mengambil papan.");
        return sendBoard((c) => api.reply(c), r.data);
      } catch { return api.reply("Server catur tidak merespons."); }
    }

    if (!LEVELS[sub]) {
      return api.reply([
        "*Chess - lawan Michelle Chess*",
        `Gunakan: *${prefix}chess <level> [menit]*`,
        Object.entries(LEVELS).map(([k, v]) => `*${k}* ${v}`).join("\n"),
        "Tambahkan *link* di akhir untuk main di web (link dikirim ke DM), contoh: " + `${prefix}chess normal 3 link`,
        "Menit opsional (bawaan 5, boleh desimal, maksimal 180, atau none tanpa batas waktu).",
        `Contoh: ${prefix}chess normal 3`,
        "Papan dikirim ke chat pribadi. Langkah ditulis seperti *E2 E4*. Menyerah: " + `${prefix}chess resign`,
      ].join("\n"));
    }

    let times = null;
    if (list[1] != null) {
      const t = String(list[1]).toLowerCase().replace(",", ".");
      if (t === "none" || t === "tanpa") times = "none";
      else if (Number.isFinite(Number(t)) && Number(t) > 0 && Number(t) <= 180) times = t;
      else return api.reply("Waktu harus angka menit (misal 3, 5, 10; maksimal 180) atau none.");
    }

    if (linkMode && (event.platform === "facebook" || /^fb\d+$/i.test(String(nomor)))) return api.reply("Akun Facebook belum bisa login ke web, jadi mode link belum tersedia. Mainkan catur lewat chat.");
    const user = await usersData.get(nomor);
    if (user?.task && user.task !== TASK) return api.reply(`Kamu masih dalam task: *${user.task}*.\nKetik ${prefix}cancel untuk membatalkan.`);
    if (sessions.has(nomor)) {
      return api.reply(event.isGroup && !grp.fbGroup(event) ? "Permainan catur masih berjalan, lanjutkan di DM bot." : `Permainan catur masih berjalan. Ketik ${prefix}chess board untuk melihat papan atau ${prefix}chess resign untuk menyerah.`);
    }

    let r;
    try {
      r = await call("vsai/createGame", { mode: sub, times, userID: user?.userID, name: String(user?.nama || event.senderName || "Kamu").replace(/\s+/g, " ").trim().slice(0, 20) || "Kamu" });
    } catch (e) {
      console.warn(`[chess] create gagal: ${e.message}`);
      return api.reply("Server catur tidak merespons. Coba lagi nanti.");
    }
    if (!r.ok) return api.reply(r.data?.error || "Gagal membuat permainan catur.");

    const d = r.data;
    const dmJid = await grp.dmTarget(usersData, nomor, event);
    const viaDm = event.isGroup && !grp.fbGroup(event);
    const s = { room: d.room, nomor, userID: user?.userID, chatJid: viaDm ? dmJid : event.chatJid, groupJid: viaDm ? event.chatJid : null, levelName: LEVELS[sub], at: Date.now(), api, usersData, web: linkMode };
    sessions.set(nomor, s);
    await usersData.setTask(nomor, TASK);
    if (linkMode) return sendLink(api, s, dmJid, viaDm, prefix);
    const help = "Kirim langkah seperti *E2 E4*. Menyerah: " + `${prefix}chess resign` + (event.isGroup ? " Di grup, balas (reply) pesan bot saat mengirim langkah." : "");
    try {
      if (viaDm) await sendBoard((c) => api.sendMessage(c, dmJid), d, help);
      else await sendBoard((c) => api.reply(c), d, help);
    } catch (e) {
      console.warn(`[chess] kirim ke DM (${dmJid}) gagal: ${e?.message || e}`);
      drop(s);
      await usersData.clearTask(nomor).catch(() => {});
      return api.reply(`Gagal mengirim papan ke DM. Kirim pesan ke bot secara pribadi lebih dulu, lalu coba lagi.\nAlasan: ${String(e?.message || e).slice(0, 120)}`);
    }
    if (viaDm) return api.reply(`Permainan catur melawan Michelle Chess (${LEVELS[sub]}) sudah dimulai, silahkan periksa DM bot anda.`);
  },
};
