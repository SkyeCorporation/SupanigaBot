/**
 * Aturan catur lengkap (tanpa dependensi), API sengaja dibuat mirip chess.js:
 * Chess(fen), move({from,to,promotion}), moves({verbose}), undo(), fen(), turn(), inCheck(), isCheckmate(), dll.
 * File ini murni JavaScript ES module sehingga dipakai server (Node) dan browser (papan interaktif).
 */
export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const EMPTY = 0;
const PIECES = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
const TYPES = [null, "p", "n", "b", "r", "q", "k"];
const BLACK = 8; // kode hitam = tipe + 8

const sqName = (i) => "abcdefgh"[i & 7] + (8 - (i >> 3)); // i=0 -> a8
const sqIndex = (s) => ("abcdefgh".indexOf(s[0])) + (8 - Number(s[1])) * 8;
const colorOf = (p) => (p & BLACK ? "b" : "w");
const typeOf = (p) => p & 7;

const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

export class Chess {
  constructor(fen = START_FEN) {
    this.load(fen);
  }

  load(fen) {
    const parts = String(fen).trim().split(/\s+/);
    if (parts.length < 4) throw new Error("FEN tidak valid");
    this.b = new Array(64).fill(EMPTY);
    const rows = parts[0].split("/");
    if (rows.length !== 8) throw new Error("FEN tidak valid");
    rows.forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += Number(ch);
        else {
          const t = PIECES[ch.toLowerCase()];
          if (!t || f > 7) throw new Error("FEN tidak valid");
          this.b[r * 8 + f++] = ch === ch.toLowerCase() ? t + BLACK : t;
        }
      }
      if (f !== 8) throw new Error("FEN tidak valid");
    });
    this.side = parts[1] === "b" ? "b" : "w";
    this.castle = { K: parts[2].includes("K"), Q: parts[2].includes("Q"), k: parts[2].includes("k"), q: parts[2].includes("q") };
    this.ep = parts[3] !== "-" ? sqIndex(parts[3]) : -1;
    this.half = Number(parts[4]) || 0;
    this.full = Number(parts[5]) || 1;
    this.stack = [];
    this.keys = [this._key()];
    return this;
  }

  _kingSq(color) {
    const k = PIECES.k + (color === "b" ? BLACK : 0);
    return this.b.indexOf(k);
  }

  /** Apakah petak sq diserang oleh warna `by`? */
  _attacked(sq, by) {
    const b = this.b, off = by === "b" ? BLACK : 0;
    const r = sq >> 3, f = sq & 7;
    // pion
    const pr = by === "w" ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) for (const df of [-1, 1]) { const pf = f + df; if (pf >= 0 && pf < 8 && b[pr * 8 + pf] === PIECES.p + off) return true; }
    for (const [dr, df] of KNIGHT) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && b[rr * 8 + ff] === PIECES.n + off) return true; }
    for (const [dr, df] of KING) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && b[rr * 8 + ff] === PIECES.k + off) return true; }
    for (const [dr, df] of ROOK_DIRS) {
      let rr = r + dr, ff = f + df;
      while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) { const p = b[rr * 8 + ff]; if (p) { if (p === PIECES.r + off || p === PIECES.q + off) return true; break; } rr += dr; ff += df; }
    }
    for (const [dr, df] of BISHOP_DIRS) {
      let rr = r + dr, ff = f + df;
      while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) { const p = b[rr * 8 + ff]; if (p) { if (p === PIECES.b + off || p === PIECES.q + off) return true; break; } rr += dr; ff += df; }
    }
    return false;
  }

  /** Daftar petak bidak warna `color` yang menyerang `square`. */
  attackers(square, color) {
    const sq = sqIndex(square), off = color === "b" ? BLACK : 0, b = this.b, out = [];
    const r = sq >> 3, f = sq & 7;
    const pr = color === "w" ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) for (const df of [-1, 1]) { const pf = f + df; if (pf >= 0 && pf < 8 && b[pr * 8 + pf] === PIECES.p + off) out.push(sqName(pr * 8 + pf)); }
    for (const [dr, df] of KNIGHT) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && b[rr * 8 + ff] === PIECES.n + off) out.push(sqName(rr * 8 + ff)); }
    for (const [dr, df] of KING) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && b[rr * 8 + ff] === PIECES.k + off) out.push(sqName(rr * 8 + ff)); }
    const slide = (dirs, kinds) => {
      for (const [dr, df] of dirs) {
        let rr = r + dr, ff = f + df;
        while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) { const p = b[rr * 8 + ff]; if (p) { if (kinds.includes(p)) out.push(sqName(rr * 8 + ff)); break; } rr += dr; ff += df; }
      }
    };
    slide(ROOK_DIRS, [PIECES.r + off, PIECES.q + off]);
    slide(BISHOP_DIRS, [PIECES.b + off, PIECES.q + off]);
    return out;
  }

  _pseudo() {
    const b = this.b, me = this.side, opp = me === "w" ? "b" : "w", moves = [];
    const mine = (p) => p && colorOf(p) === me;
    const push = (from, to, piece, captured, flags, promotion) => moves.push({ from, to, piece, captured, flags, promotion });
    for (let from = 0; from < 64; from++) {
      const p = b[from];
      if (!p || colorOf(p) !== me) continue;
      const t = typeOf(p), r = from >> 3, f = from & 7;
      if (t === 1) {
        const dir = me === "w" ? -1 : 1, startRank = me === "w" ? 6 : 1, lastRank = me === "w" ? 0 : 7;
        const r1 = r + dir;
        if (r1 >= 0 && r1 < 8 && !b[r1 * 8 + f]) {
          if (r1 === lastRank) for (const pr of ["q", "r", "b", "n"]) push(from, r1 * 8 + f, "p", null, "np", pr);
          else {
            push(from, r1 * 8 + f, "p", null, "n");
            if (r === startRank && !b[(r + 2 * dir) * 8 + f]) push(from, (r + 2 * dir) * 8 + f, "p", null, "b");
          }
        }
        for (const df of [-1, 1]) {
          const ff = f + df;
          if (ff < 0 || ff > 7 || r1 < 0 || r1 > 7) continue;
          const to = r1 * 8 + ff, q = b[to];
          if (q && colorOf(q) === opp) {
            if (r1 === lastRank) for (const pr of ["q", "r", "b", "n"]) push(from, to, "p", TYPES[typeOf(q)], "cp", pr);
            else push(from, to, "p", TYPES[typeOf(q)], "c");
          } else if (to === this.ep) push(from, to, "p", "p", "e");
        }
      } else if (t === 2 || t === 6) {
        for (const [dr, df] of t === 2 ? KNIGHT : KING) {
          const rr = r + dr, ff = f + df;
          if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue;
          const to = rr * 8 + ff, q = b[to];
          if (!q) push(from, to, TYPES[t], null, "n");
          else if (colorOf(q) !== me) push(from, to, TYPES[t], TYPES[typeOf(q)], "c");
        }
        if (t === 6) {
          const home = me === "w" ? 60 : 4;
          if (from === home && !this._attacked(home, opp)) {
            const ks = me === "w" ? this.castle.K : this.castle.k, qs = me === "w" ? this.castle.Q : this.castle.q;
            const rook = PIECES.r + (me === "b" ? BLACK : 0);
            if (ks && b[home + 3] === rook && !b[home + 1] && !b[home + 2] && !this._attacked(home + 1, opp) && !this._attacked(home + 2, opp)) push(from, home + 2, "k", null, "k");
            if (qs && b[home - 4] === rook && !b[home - 1] && !b[home - 2] && !b[home - 3] && !this._attacked(home - 1, opp) && !this._attacked(home - 2, opp)) push(from, home - 2, "k", null, "q");
          }
        }
      } else {
        const dirs = t === 3 ? BISHOP_DIRS : t === 4 ? ROOK_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
        for (const [dr, df] of dirs) {
          let rr = r + dr, ff = f + df;
          while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) {
            const to = rr * 8 + ff, q = b[to];
            if (!q) push(from, to, TYPES[t], null, "n");
            else { if (colorOf(q) !== me) push(from, to, TYPES[t], TYPES[typeOf(q)], "c"); break; }
            rr += dr; ff += df;
          }
        }
      }
    }
    void mine;
    return moves;
  }

  _make(m) {
    const b = this.b, me = this.side;
    const undo = { m, captured: b[m.to], ep: this.ep, castle: { ...this.castle }, half: this.half, full: this.full, epCap: -1, piece: b[m.from] };
    const piece = b[m.from];
    b[m.from] = EMPTY;
    if (m.flags.includes("e")) { const cs = m.to + (me === "w" ? 8 : -8); undo.epCap = b[cs]; b[cs] = EMPTY; }
    b[m.to] = m.promotion ? PIECES[m.promotion] + (me === "b" ? BLACK : 0) : piece;
    if (m.flags.includes("k")) { b[m.to + 1] = EMPTY; b[m.to - 1] = PIECES.r + (me === "b" ? BLACK : 0); }
    if (m.flags.includes("q")) { b[m.to - 2] = EMPTY; b[m.to + 1] = PIECES.r + (me === "b" ? BLACK : 0); }
    // hak rokade
    if (typeOf(piece) === 6) { if (me === "w") { this.castle.K = false; this.castle.Q = false; } else { this.castle.k = false; this.castle.q = false; } }
    for (const sq of [m.from, m.to]) {
      if (sq === 63) this.castle.K = false; if (sq === 56) this.castle.Q = false;
      if (sq === 7) this.castle.k = false; if (sq === 0) this.castle.q = false;
    }
    this.ep = m.flags.includes("b") ? (m.from + m.to) >> 1 : -1;
    this.half = typeOf(piece) === 1 || m.captured ? 0 : this.half + 1;
    if (me === "b") this.full += 1;
    this.side = me === "w" ? "b" : "w";
    this.stack.push(undo);
  }

  _unmake() {
    const u = this.stack.pop(), m = u.m, b = this.b;
    this.side = this.side === "w" ? "b" : "w";
    const me = this.side;
    b[m.from] = u.piece;
    b[m.to] = u.captured;
    if (m.flags.includes("e")) { b[m.to] = EMPTY; b[m.to + (me === "w" ? 8 : -8)] = u.epCap; }
    if (m.flags.includes("k")) { b[m.to + 1] = PIECES.r + (me === "b" ? BLACK : 0); b[m.to - 1] = EMPTY; }
    if (m.flags.includes("q")) { b[m.to - 2] = PIECES.r + (me === "b" ? BLACK : 0); b[m.to + 1] = EMPTY; }
    this.ep = u.ep; this.castle = u.castle; this.half = u.half; this.full = u.full;
    return u;
  }

  _legal() {
    const me = this.side, opp = me === "w" ? "b" : "w", out = [];
    for (const m of this._pseudo()) {
      this._make(m);
      const king = this._kingSq(me);
      const ok = king >= 0 && !this._attacked(king, opp);
      this._unmake();
      if (ok) out.push(m);
    }
    return out;
  }

  _san(m, legal) {
    if (m.flags.includes("k")) return "O-O" + this._suffix(m);
    if (m.flags.includes("q")) return "O-O-O" + this._suffix(m);
    let s = "";
    const files = "abcdefgh";
    if (m.piece !== "p") {
      s += m.piece.toUpperCase();
      const clash = legal.filter((o) => o !== m && o.piece === m.piece && o.to === m.to);
      if (clash.length) {
        const sameFile = clash.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = clash.some((o) => (o.from >> 3) === (m.from >> 3));
        if (!sameFile) s += files[m.from & 7];
        else if (!sameRank) s += String(8 - (m.from >> 3));
        else s += sqName(m.from);
      }
    } else if (m.captured) s += files[m.from & 7];
    if (m.captured) s += "x";
    s += sqName(m.to);
    if (m.promotion) s += "=" + m.promotion.toUpperCase();
    return s + this._suffix(m);
  }

  _suffix(m) {
    this._make(m);
    const check = this._attacked(this._kingSq(this.side), this.side === "w" ? "b" : "w");
    let suffix = "";
    if (check) suffix = this._legal().length === 0 ? "#" : "+";
    this._unmake();
    return suffix;
  }

  _verbose(m, legal, eager = true) {
    const rec = { color: this.side, from: sqName(m.from), to: sqName(m.to), piece: m.piece, captured: m.captured || undefined, promotion: m.promotion || undefined, flags: m.flags };
    if (eager) { rec.san = this._san(m, legal); }
    else {
      // SAN dihitung saat diminta, hanya selama posisi belum berubah (mesin pencari tidak membutuhkannya).
      const depth = this.stack.length; let san;
      Object.defineProperty(rec, "san", { enumerable: true, get: () => { if (san === undefined) san = this.stack.length === depth ? this._san(m, legal) : ""; return san; } });
    }
    Object.defineProperty(rec, "_raw", { value: m, enumerable: false });
    return rec;
  }

  /** Jalankan langkah hasil moves({verbose}) tanpa menghitung SAN (jalur cepat untuk mesin). */
  playVerbose(v) { this._make(v._raw); }
  /** Pasangan playVerbose. */
  unplay() { this._unmake(); }

  moves({ verbose = false, square = null } = {}) {
    let legal = this._legal();
    const all = legal;
    if (square) legal = legal.filter((m) => sqName(m.from) === square);
    return legal.map((m) => (verbose ? this._verbose(m, all, false) : this._san(m, all)));
  }

  move(input) {
    const legal = this._legal();
    let found = null;
    if (typeof input === "string") {
      const want = input.replace(/[+#!?]/g, "");
      found = legal.find((m) => this._san(m, legal).replace(/[+#]/g, "") === want);
    } else if (input && input.from && input.to) {
      const from = sqIndex(input.from), to = sqIndex(input.to);
      const promo = input.promotion ? String(input.promotion).toLowerCase() : null;
      found = legal.find((m) => m.from === from && m.to === to && (m.promotion || null) === (m.promotion ? promo : null));
    }
    if (!found) throw new Error(`Langkah tidak sah: ${typeof input === "string" ? input : `${input?.from}${input?.to}`}`);
    const rec = this._verbose(found, legal);
    this._make(found);
    this.keys.push(this._key());
    return rec;
  }

  undo() {
    if (!this.stack.length) return null;
    this.keys.pop();
    const u = this._unmake();
    return { from: sqName(u.m.from), to: sqName(u.m.to), piece: u.m.piece, flags: u.m.flags };
  }

  get(square) {
    const p = this.b[sqIndex(square)];
    return p ? { type: TYPES[typeOf(p)], color: colorOf(p) } : undefined;
  }

  board() {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      const row = [];
      for (let f = 0; f < 8; f++) { const p = this.b[r * 8 + f]; row.push(p ? { square: sqName(r * 8 + f), type: TYPES[typeOf(p)], color: colorOf(p) } : null); }
      rows.push(row);
    }
    return rows;
  }

  turn() { return this.side; }

  _castleStr() {
    return (this.castle.K ? "K" : "") + (this.castle.Q ? "Q" : "") + (this.castle.k ? "k" : "") + (this.castle.q ? "q" : "") || "-";
  }

  fen() {
    let out = "";
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) { out += empty; empty = 0; }
        const ch = TYPES[typeOf(p)];
        out += colorOf(p) === "w" ? ch.toUpperCase() : ch;
      }
      if (empty) out += empty;
      if (r < 7) out += "/";
    }
    return `${out} ${this.side} ${this._castleStr()} ${this.ep >= 0 ? sqName(this.ep) : "-"} ${this.half} ${this.full}`;
  }

  /** Kunci posisi untuk pengulangan: ep hanya dihitung bila benar-benar bisa ditangkap. */
  _key() {
    let epStr = "-";
    if (this.ep >= 0) {
      const me = this.side, dir = me === "w" ? 1 : -1, r = (this.ep >> 3) + dir, f = this.ep & 7;
      const pawn = PIECES.p + (me === "b" ? BLACK : 0);
      for (const df of [-1, 1]) { const ff = f + df; if (r >= 0 && r < 8 && ff >= 0 && ff < 8 && this.b[r * 8 + ff] === pawn) { epStr = sqName(this.ep); break; } }
    }
    return `${this.fen().split(" ").slice(0, 3).join(" ")} ${epStr}`;
  }

  inCheck() { const k = this._kingSq(this.side); return k >= 0 && this._attacked(k, this.side === "w" ? "b" : "w"); }
  isCheckmate() { return this.inCheck() && this._legal().length === 0; }
  isStalemate() { return !this.inCheck() && this._legal().length === 0; }
  isDrawByFiftyMoves() { return this.half >= 100; }
  isThreefoldRepetition() {
    const key = this.keys[this.keys.length - 1];
    return this.keys.filter((k) => k === key).length >= 3;
  }
  isInsufficientMaterial() {
    const pieces = [];
    for (let i = 0; i < 64; i++) { const p = this.b[i]; if (p && typeOf(p) !== 6) pieces.push({ t: typeOf(p), sq: i, c: colorOf(p) }); }
    if (pieces.length === 0) return true;
    if (pieces.some((p) => p.t === 1 || p.t === 4 || p.t === 5)) return false;
    if (pieces.length === 1) return true; // K+B atau K+N lawan K
    if (pieces.every((p) => p.t === 3)) { // hanya gajah: aman bila semuanya di warna petak yang sama
      const shade = (sq) => ((sq >> 3) + (sq & 7)) & 1;
      return pieces.every((p) => shade(p.sq) === shade(pieces[0].sq));
    }
    return false;
  }
  isDraw() { return this.isStalemate() || this.isInsufficientMaterial() || this.isThreefoldRepetition() || this.isDrawByFiftyMoves(); }
  isGameOver() { return this.isCheckmate() || this.isDraw(); }

  history() { return this.stack.map((u) => ({ from: sqName(u.m.from), to: sqName(u.m.to) })); }

  /** Hitung jumlah node (untuk uji perft). */
  perft(depth) {
    if (depth === 0) return 1;
    let n = 0;
    for (const m of this._legal()) { this._make(m); n += depth === 1 ? 1 : this.perft(depth - 1); this._unmake(); }
    return n;
  }
}
