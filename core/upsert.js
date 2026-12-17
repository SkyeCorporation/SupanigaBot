/**
 * Pemilihan pesan dari event Baileys "messages.upsert" (fungsi murni, tanpa dependensi).
 *  - "notify": semua pesan diproses.
 *  - "append": hanya pesan masuk (bukan fromMe) yang umurnya <= LATE_MAX_AGE_SEC; sisanya dilewati.
 *  - tipe lain: diabaikan.
 */
export const LATE_MAX_AGE_SEC = 120;
export const SEEN_MAX = 2000;

/** messageTimestamp bisa number, string, atau Long ({low, high, toNumber()}). Hasil: detik, atau null. */
export function tsSeconds(ts) {
  if (ts == null) return null;
  let n;
  if (typeof ts === "object") {
    if (typeof ts.toNumber === "function") n = ts.toNumber();
    else if (typeof ts.low === "number") n = (ts.high || 0) * 4294967296 + (ts.low >>> 0);
    else n = Number(ts);
  } else n = Number(ts);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function pickUpsertMessages(messages, type, nowMs = Date.now()) {
  const arr = Array.isArray(messages) ? messages : [];
  if (type === "notify") return { list: arr.slice(), late: 0, skipped: 0 };
  if (type !== "append") return { list: [], late: 0, skipped: 0 };
  const list = [];
  let skipped = 0;
  for (const m of arr) {
    if (!m || m.key?.fromMe) continue;
    const ts = tsSeconds(m.messageTimestamp);
    if (ts != null && nowMs / 1000 - ts <= LATE_MAX_AGE_SEC) list.push(m);
    else skipped++;
  }
  return { list, late: list.length, skipped };
}

/** Penanda pesan yang sudah diproses (maks SEEN_MAX id) agar notify+append tidak diproses dua kali. */
export function createSeen(max = SEEN_MAX) {
  const ids = new Set();
  return {
    /** true bila id baru (belum pernah dilihat); false bila duplikat. Pesan tanpa id selalu dianggap baru. */
    add(m) {
      const id = m?.key?.id;
      if (!id) return true;
      const k = `${m.key.remoteJid || ""}|${id}`;
      if (ids.has(k)) return false;
      ids.add(k);
      if (ids.size > max) ids.delete(ids.values().next().value);
      return true;
    },
    get size() { return ids.size; },
  };
}
