/**
 * Sisi anak (child) dari Personality Bot: dijalankan di dalam proses persona.
 * Meneruskan status (QR, nomor, koneksi) ke proses utama lewat IPC dan menerima perintah.
 */
import fs from "node:fs";
import path from "node:path";
import { bus, state, publicStatus } from "./state.js";
import { PERSONA_DIR } from "./paths.js";
import { log } from "./logger.js";

function snapshot() {
  return { ...publicStatus(), facebook: state.facebook || null };
}

export function runPersonaChild({ startBot, startFacebook }) {
  const send = (msg) => { try { process.send?.(msg); } catch { /* induk sudah pergi */ } };
  let timer = null;
  const push = () => {
    clearTimeout(timer);
    timer = setTimeout(() => send({ type: "status", status: snapshot() }), 150);
  };
  bus.on("status", push);
  setInterval(push, 20_000).unref?.();

  process.on("disconnect", () => process.exit(0)); // induk mati: ikut berhenti
  process.on("message", async (msg) => {
    if (msg?.type === "wa-send") {
      // Kirim satu pesan teks lewat socket WhatsApp persona ini (dipakai verifikasi dashboard users).
      let ok = false;
      try {
        const sock = (await import("./bot.js")).getSocket();
        if (sock && state.status === "connected") { await sock.sendMessage(String(msg.jid), { text: String(msg.text) }); ok = true; }
      } catch { /* dilaporkan sebagai gagal */ }
      send({ type: "wa-send-result", id: msg.id, ok });
      return;
    }
    if (msg?.type === "wa-logout") {
      try { (await import("./bot.js")).logoutBot?.(); } catch (e) { log.error(`[persona] logout: ${e?.message || e}`); }
    }
  });

  const wantWa = process.env.PERSONA_WA === "1";
  const hasCookie = fs.existsSync(path.join(PERSONA_DIR, "cookieFB.json"));
  if (wantWa) startBot().catch((err) => log.error(`Gagal memulai bot: ${err.message}`));
  else bus.emit("status", {});
  if (hasCookie) startFacebook().catch((err) => log.error(`[FB] Gagal memulai: ${err?.message || err}`));
  send({ type: "ready", wa: wantWa, fb: hasCookie });
  push();
}
