/**
 * Cek server Minecraft tanpa API pihak ketiga.
 * Java: Server List Ping (TCP). Bedrock (Geyser): RakNet unconnected ping (UDP).
 */
import net from "node:net";
import dgram from "node:dgram";

export const MC = {
  name: "Minecraft Server SkyeCorp",
  host: process.env.MC_HOST || "mc.skyecorporation.my.id",
  port: Number(process.env.MC_PORT) || 27710,
  bedrockPort: Number(process.env.MC_BEDROCK_PORT) || Number(process.env.MC_PORT) || 27710,
  max: 20,
  device: "Java & Bedrock (Geyser)",
  version: "1.26±",
};

const varint = (n) => { const o = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return Buffer.from(o); };
const mcString = (s) => { const b = Buffer.from(s, "utf8"); return Buffer.concat([varint(b.length), b]); };
const packet = (id, body = Buffer.alloc(0)) => { const p = Buffer.concat([varint(id), body]); return Buffer.concat([varint(p.length), p]); };

function readVarint(buf, off) {
  let r = 0, shift = 0;
  for (let i = 0; i < 5; i++) {
    if (off + i >= buf.length) return null;
    const b = buf[off + i];
    r |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return { value: r, size: i + 1 };
    shift += 7;
  }
  throw new Error("varint tidak valid");
}

export function cleanMotd(d) {
  const walk = (x) => (typeof x === "string" ? x : !x ? "" : `${x.text || ""}${x.translate && !x.text ? "" : ""}${(x.extra || []).map(walk).join("")}`);
  return walk(d).replace(/§./g, "").replace(/\s+/g, " ").trim();
}

export function javaPing({ host = MC.host, port = MC.port, timeout = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port });
    let buf = Buffer.alloc(0), done = false;
    const t0 = Date.now();
    const finish = (err, val) => { if (done) return; done = true; clearTimeout(timer); sock.destroy(); err ? reject(err) : resolve(val); };
    const timer = setTimeout(() => finish(new Error("timeout")), timeout);
    sock.once("connect", () => {
      const port2 = Buffer.alloc(2); port2.writeUInt16BE(port);
      sock.write(Buffer.concat([packet(0, Buffer.concat([varint(767), mcString(host), port2, varint(1)])), packet(0)]));
    });
    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      try {
        const len = readVarint(buf, 0);
        if (!len || buf.length < len.size + len.value) return;
        const body = buf.subarray(len.size, len.size + len.value);
        const id = readVarint(body, 0);
        if (id.value !== 0) return finish(new Error("balasan tidak dikenal"));
        const sl = readVarint(body, id.size);
        const json = JSON.parse(body.subarray(id.size + sl.size, id.size + sl.size + sl.value).toString("utf8"));
        finish(null, {
          online: true, latency: Date.now() - t0, motd: cleanMotd(json.description),
          version: String(json.version?.name || "").replace(/§./g, ""), protocol: json.version?.protocol ?? null,
          players: { online: Number(json.players?.online ?? 0), max: Number(json.players?.max ?? 0), sample: (json.players?.sample || []).map((p) => String(p.name || "").replace(/§./g, "")).filter(Boolean).slice(0, 20) },
        });
      } catch (e) { finish(e); }
    });
    sock.once("error", (e) => finish(e));
    sock.once("close", () => finish(new Error("koneksi ditutup")));
  });
}

const MAGIC = Buffer.from("00ffff00fefefefefdfdfdfd12345678", "hex");

export function bedrockPing({ host = MC.host, port = MC.bedrockPort, timeout = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    const s = dgram.createSocket("udp4");
    const t0 = Date.now();
    const timer = setTimeout(() => { s.close(); reject(new Error("timeout")); }, timeout);
    s.once("error", (e) => { clearTimeout(timer); try { s.close(); } catch {} reject(e); });
    s.once("message", (m) => {
      clearTimeout(timer); s.close();
      try {
        if (m[0] !== 0x1c) throw new Error("balasan tidak dikenal");
        const len = m.readUInt16BE(33);
        const parts = m.subarray(35, 35 + len).toString("utf8").split(";");
        resolve({ online: true, latency: Date.now() - t0, motd: parts[1] || "", version: parts[3] || "", players: { online: Number(parts[4] || 0), max: Number(parts[5] || 0) } });
      } catch (e) { reject(e); }
    });
    const ping = Buffer.alloc(33); ping[0] = 0x01; ping.writeBigInt64BE(BigInt(Date.now()), 1); MAGIC.copy(ping, 9); ping.writeBigInt64BE(2n, 25);
    s.send(ping, port, host, (e) => { if (e) { clearTimeout(timer); try { s.close(); } catch {} reject(e); } });
  });
}

const reason = (e) => ({ ECONNREFUSED: "koneksi ditolak (server mati)", ENOTFOUND: "domain tidak ditemukan", ETIMEDOUT: "tidak merespons", EAI_AGAIN: "DNS gagal" }[e?.code] || (e?.message === "timeout" ? "tidak merespons (timeout)" : String(e?.message || e).slice(0, 80)));

export async function serverStatus(opts = {}) {
  const [j, b] = await Promise.allSettled([javaPing(opts.java), bedrockPing(opts.bedrock)]);
  return {
    java: j.status === "fulfilled" ? j.value : { online: false, error: reason(j.reason) },
    bedrock: b.status === "fulfilled" ? b.value : { online: false, error: reason(b.reason) },
  };
}

export function statusText(st, cfg = MC) {
  const j = st.java, b = st.bedrock;
  const on = j.online || b.online;
  const main = j.online ? j : b.online ? b : null;
  const l = [`*${cfg.name}*`, "", `Status: *${on ? "ONLINE" : "OFFLINE"}*`];
  if (main) {
    l.push(`Player: *${main.players.online}/${cfg.max}*`);
    if (j.online) l.push(`Java: online (${j.latency} ms)${j.version ? `, ${j.version}` : ""}`);
    else l.push(`Java: offline (${j.error})`);
    l.push(b.online ? `Bedrock: online (${b.latency} ms)` : `Bedrock: tidak terdeteksi (${b.error})`);
    if (main.motd) l.push(`MOTD: ${main.motd}`);
    const names = j.online ? j.players.sample : [];
    if (names.length) l.push("", `*Sedang main (${names.length}):*`, ...names.map((n) => `- ${n}`));
    else if (main.players.online === 0) l.push("", "Belum ada pemain yang online.");
  } else {
    l.push(`Alasan: ${j.error}`);
  }
  l.push("", "*Info Server*", `Address: ${cfg.host}`, `Port: ${cfg.port}`, `Max: ${cfg.max} Player`, `Device: ${cfg.device}`, `Version: ${cfg.version}`);
  return l.join("\n");
}
