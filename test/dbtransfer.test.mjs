import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { openSqlite } from "../core/sqlite.js";
import * as T from "../core/dbTransfer.js";
import * as B from "../core/backup.js";
import * as MC from "../core/minecraft.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "dbt-"));
function makeDb(file, users = 2) {
  const db = openSqlite(file);
  db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, nama TEXT)");
  for (let i = 0; i < users; i++) db.prepare("INSERT INTO users (nama) VALUES (?)").run(`u${i}`);
  db.close();
}

test("validateDb: menolak non-SQLite dan db tanpa tabel users, menerima db valid", () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, "x.db"), "bukan database sama sekali");
  assert.equal(T.validateDb(path.join(d, "x.db")).ok, false);
  const other = path.join(d, "o.db"); const o = openSqlite(other); o.exec("CREATE TABLE a (x)"); o.close();
  assert.match(T.validateDb(other).error, /tabel users/);
  const good = path.join(d, "g.db"); makeDb(good, 3);
  const v = T.validateDb(good);
  assert.equal(v.ok, true); assert.equal(v.users, 3);
});

test("applyPendingImport: database lama dicadangkan lalu diganti; berkas rusak dibuang", () => {
  const d = tmp();
  const main = path.join(d, "supaniga.db"), pending = path.join(d, "supaniga.db.import"), bk = path.join(d, "bk");
  makeDb(main, 1); makeDb(pending, 5);
  const msg = T.applyPendingImport({ main, pending, backupDir: bk });
  assert.match(msg, /5 user/);
  assert.equal(T.validateDb(main).users, 5);
  assert.equal(fs.readdirSync(bk).length, 1);
  assert.equal(fs.existsSync(pending), false);
  fs.writeFileSync(pending, "rusak");
  assert.match(T.applyPendingImport({ main, pending, backupDir: bk }), /dibatalkan/);
  assert.equal(T.validateDb(main).users, 5);
  assert.equal(T.applyPendingImport({ main, pending, backupDir: bk }), null);
});

test("runBackup menyalin cmds, database, expressionAI dan melewati cache, node_modules, wal", async () => {
  const root = tmp(), dest = path.join(tmp(), "Backup");
  for (const [f, c] of [["cmds/a.js", "1"], ["cmds/node_modules/x.js", "x"], ["database/supaniga.db-wal", "w"], ["database/cache/big.bin", "b"], ["database/data.json", "{}"], ["expressionAI/marah.png", "p"], ["expressionAI/Rina/senang.png", "p"]]) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), c);
  }
  makeDb(path.join(root, "database", "supaniga.db"));
  const r = await B.runBackup({ root, dest, snapshot: async (out) => fs.copyFileSync(path.join(root, "database", "supaniga.db"), out) });
  assert.ok(fs.existsSync(path.join(dest, "cmds", "a.js")));
  assert.ok(!fs.existsSync(path.join(dest, "cmds", "node_modules")));
  assert.ok(!fs.existsSync(path.join(dest, "database", "cache")));
  assert.ok(!fs.existsSync(path.join(dest, "database", "supaniga.db-wal")));
  assert.ok(fs.existsSync(path.join(dest, "database", "data.json")));
  assert.ok(fs.existsSync(path.join(dest, "expressionAI", "Rina", "senang.png")));
  assert.equal(T.validateDb(path.join(dest, "database", "supaniga.db")).ok, true);
  assert.equal(r.parts.expressionAI, 2);
});

function fakeJava(json) {
  const varint = (n) => { const o = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return Buffer.from(o); };
  return new Promise((res) => {
    const srv = net.createServer((c) => c.on("data", () => {
      const s = Buffer.from(JSON.stringify(json));
      const body = Buffer.concat([varint(0), varint(s.length), s]);
      c.write(Buffer.concat([varint(body.length), body]));
    }));
    srv.listen(0, "127.0.0.1", () => res(srv));
  });
}

test("javaPing membaca status, pemain, dan MOTD; offline memberi alasan jelas", async () => {
  const srv = await fakeJava({ version: { name: "Paper 1.26", protocol: 900 }, players: { online: 3, max: 20, sample: [{ name: "Luxion" }, { name: "Rina" }] }, description: { text: "§aSkyeCorp ", extra: [{ text: "SMP" }] } });
  const port = srv.address().port;
  const j = await MC.javaPing({ host: "127.0.0.1", port });
  assert.equal(j.players.online, 3);
  assert.equal(j.motd, "SkyeCorp SMP");
  const st = await MC.serverStatus({ java: { host: "127.0.0.1", port } });
  const txt = MC.statusText(st);
  assert.match(txt, /ONLINE/); assert.match(txt, /Player: \*3\/20\*/); assert.match(txt, /- Luxion/);
  assert.match(txt, /Port: 27710/); assert.match(txt, /Java & Bedrock \(Geyser\)/);
  srv.close();
  const off = await MC.serverStatus({ java: { host: "127.0.0.1", port, timeout: 800 } });
  assert.match(MC.statusText(off), /Status: \*SLEEP\*/);
  assert.doesNotMatch(MC.statusText(off), /OFFLINE/);
  assert.doesNotMatch(MC.statusText(off), /Nyalakan/);
  assert.match(MC.statusText(off, undefined, { admin: true }), /Nyalakan dulu/);
});
