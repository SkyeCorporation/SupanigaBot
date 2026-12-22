/* Halaman "Hubungi Esdeath AI": chat, pesan suara, dan telepon. Rekaman tidak disimpan di server. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const TOKEN_KEY = "penguin_dashboard_token";
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ================= API ================= */
  const token = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
  function authHeaders(extra = {}) {
    const t = token();
    return { ...(t ? { Authorization: `Bearer ${t}`, "X-Dashboard-Token": t } : {}), ...extra };
  }
  async function api(url, { method = "GET", json, body, headers } = {}) {
    const res = await fetch(url, {
      method, credentials: "same-origin",
      headers: authHeaders({ ...(json ? { "Content-Type": "application/json" } : {}), ...headers }),
      body: json ? JSON.stringify(json) : body,
    });
    const type = res.headers.get("content-type") || "";
    const data = type.includes("application/json") ? await res.json().catch(() => null) : null;
    if (res.status === 401) {
      // Sesi login habis (mis. bot restart). Hapus token lama, akhiri telepon, minta masuk ulang.
      try { localStorage.removeItem(TOKEN_KEY); } catch { /* abaikan */ }
      try { if (typeof callActive !== "undefined" && callActive) hangUp(); } catch { /* abaikan */ }
      const lock = document.getElementById("lock"); if (lock) lock.hidden = false;
      throw Object.assign(new Error("Sesi login habis. Masuk lagi lewat dashboard."), { status: 401 });
    }
    if (!res.ok) throw Object.assign(new Error(data?.error || `Server membalas HTTP ${res.status}`), { status: res.status });
    return data;
  }

  /* ================= AVATAR ================= */
  // tilt>0: marah ("\ /"), tilt<0: sedih ("/ \"). eyeH/eyeW: skala mata. mouthA: seberapa terlihat mulut.
  const EMO = {
    neutral:   { eyeH: 1,   eyeW: 1,    tilt: 0,   eyeY: 0,  smile: .35,  mw: 13, open: 0,   blush: 0,   happy: 0, mouthA: 0 },
    happy:     { eyeH: 1,   eyeW: 1,    tilt: 0,   eyeY: 0,  smile: 1,    mw: 21, open: .1,  blush: .6,  happy: 1, mouthA: 1 },
    laugh:     { eyeH: 1,   eyeW: 1,    tilt: 0,   eyeY: 0,  smile: .7,   mw: 26, open: .85, blush: .7,  happy: 1, mouthA: 1 },
    angry:     { eyeH: .78, eyeW: 1.06, tilt: 24,  eyeY: 2,  smile: -.7,  mw: 17, open: 0,   blush: 0,   happy: 0, mouthA: 1 },
    shy:       { eyeH: .8,  eyeW: .92,  tilt: -7,  eyeY: 4,  smile: .35,  mw: 11, open: 0,   blush: 1,   happy: 0, mouthA: 1 },
    sad:       { eyeH: .95, eyeW: .96,  tilt: -22, eyeY: 6,  smile: -.85, mw: 14, open: 0,   blush: 0,   happy: 0, mouthA: 1 },
    surprised: { eyeH: 1.2, eyeW: 1.12, tilt: 0,   eyeY: -2, smile: 0,    mw: 10, open: .75, blush: 0,   happy: 0, mouthA: 1 },
    smug:      { eyeH: .5,  eyeW: 1.05, tilt: 9,   eyeY: 6,  smile: .85,  mw: 19, open: 0,   blush: .15, happy: 0, mouthA: 1 },
    sleepy:    { eyeH: .24, eyeW: 1.04, tilt: -3,  eyeY: 8,  smile: 0,    mw: 11, open: .22, blush: 0,   happy: 0, mouthA: 1 },
    thinking:  { eyeH: .95, eyeW: .96,  tilt: 6,   eyeY: 0,  smile: -.1,  mw: 9,  open: 0,   blush: 0,   happy: 0, mouthA: .7 },
  };
  const NAVY = "#1b2a86";

  class Avatar {
    constructor(svg) {
      this.svg = svg;
      const q = (s) => svg.querySelector(s);
      this.el = { body: q("#esdBody"), shadow: q("#esdShadow"), face: q("#esdFace"), mouth: q("#mouth"), tongue: q("#tongue"), mouthG: q("#mouthG"), blushL: q("#blushL"), blushR: q("#blushR"), lobeL: q("#lobeL"), lobeR: q("#lobeR") };
      this.eyes = ["eyeL", "eyeR"].map((k) => { const g = q(`#${k}`); return { g, pill: g.querySelector(".pill"), arc: g.querySelector(".arc") }; });
      this.s = { x: 0, y: 0, vx: 0, vy: 0, sx: 1, sy: 1, vsx: 0, vsy: 0, r: 0, vr: 0 };
      this.p = { ...EMO.neutral };
      this.target = EMO.neutral;
      this.emotion = "neutral";
      this.state = "idle";
      this.effects = [];
      this.t = 0;
      this.gaze = { x: 0, y: 0, tx: 0, ty: 0, next: 1 };
      this.pointer = null;
      this.level = 0; this.mouthLevel = 0;
      this.blink = { next: 2.2, t: -1 };
      this.laughUntil = 0;
      this.last = performance.now();
      this.raf = requestAnimationFrame((n) => this.frame(n));
      svg.addEventListener("pointerdown", () => this.poke());
    }
    setEmotion(name) {
      const key = EMO[name] ? name : "neutral";
      this.emotion = key; this.target = EMO[key];
      if (key === "laugh") { this.laughUntil = this.t + 1.9; this.motion("shake"); }
    }
    setState(st) { this.state = st; }
    setLevel(v) { this.level = clamp(v, 0, 1); }
    lookAt(x, y) { this.pointer = x === null ? null : { x: clamp(x, -1, 1), y: clamp(y, -1, 1) }; }
    poke() { this.setEmotion("surprised"); this.motion("jump"); clearTimeout(this._pk); this._pk = setTimeout(() => { if (this.emotion === "surprised") this.setEmotion("neutral"); }, 1100); }
    motion(name) {
      const s = this.s, add = (dur, f) => this.effects.push({ t0: this.t, dur, f });
      switch (name) {
        case "bounce": s.vy -= 520; s.vsy -= 2.4; s.vsx += 1.6; break;
        case "jump": s.vy -= 900; s.vsy += 3; s.vsx -= 1.6; break;
        case "squish": s.vsx += 4.6; s.vsy -= 4.6; break;
        case "shake": add(0.9, (u) => ({ r: Math.sin(u * 46) * 7 * (1 - u), x: Math.sin(u * 46 + 1) * 6 * (1 - u) })); break;
        case "wiggle": add(1.1, (u) => ({ x: Math.sin(u * 40) * 16 * (1 - u), r: Math.sin(u * 40) * 4 * (1 - u) })); break;
        case "nod": add(1.0, (u) => ({ y: Math.sin(u * 24) * 15 * (1 - u), sy: 1 - Math.abs(Math.sin(u * 24)) * 0.05 * (1 - u) })); break;
        case "tilt": add(1.8, (u) => ({ r: Math.sin(u * Math.PI) * 13 })); break;
        case "spin": add(1.0, (u) => ({ r: (u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2) * 360, y: -Math.sin(u * Math.PI) * 26 })); break;
        case "float": add(2.4, (u) => ({ y: -Math.sin(u * Math.PI) * 34 + Math.sin(u * 20) * 4 })); break;
        default: break;
      }
    }
    frame(now) {
      const dt = clamp((now - this.last) / 1000, 0.001, 0.05);
      this.last = now; this.t += dt;
      this.update(dt); this.draw();
      this.raf = requestAnimationFrame((n) => this.frame(n));
    }
    update(dt) {
      const s = this.s, t = this.t;
      const spring = (pos, vel, rest, k, c) => { vel += (-k * (pos - rest) - c * vel) * dt; return [pos + vel * dt, vel]; };
      [s.x, s.vx] = spring(s.x, s.vx, 0, 110, 13);
      [s.y, s.vy] = spring(s.y, s.vy, 0, 120, 12);
      [s.sx, s.vsx] = spring(s.sx, s.vsx, 1, 210, 11);
      [s.sy, s.vsy] = spring(s.sy, s.vsy, 1, 210, 11);
      [s.r, s.vr] = spring(s.r, s.vr, 0, 90, 9);
      this.off = { x: 0, y: 0, r: 0, sx: 1, sy: 1 };
      this.effects = this.effects.filter((e) => {
        const u = (t - e.t0) / e.dur;
        if (u >= 1) return false;
        const o = e.f(u);
        this.off.x += o.x || 0; this.off.y += o.y || 0; this.off.r += o.r || 0; this.off.sx *= o.sx || 1; this.off.sy *= o.sy || 1;
        return true;
      });
      const k = 1 - Math.exp(-dt * 10);
      for (const key in this.target) this.p[key] = lerp(this.p[key], this.target[key], k);
      this.mouthLevel = this.level > this.mouthLevel ? lerp(this.mouthLevel, this.level, 1 - Math.exp(-dt * 28)) : lerp(this.mouthLevel, this.level, 1 - Math.exp(-dt * 12));
      const b = this.blink;
      b.next -= dt;
      if (b.next <= 0 && b.t < 0) { b.t = 0; b.next = 2 + Math.random() * 4.2; if (Math.random() < .18) b.next = .25; }
      if (b.t >= 0) { b.t += dt; if (b.t > .2) b.t = -1; }
      this.blinkAmt = b.t < 0 ? 0 : Math.sin((b.t / .2) * Math.PI);
      const g = this.gaze;
      g.next -= dt;
      if (g.next <= 0) { g.next = 1 + Math.random() * 2.4; g.tx = (Math.random() - .5) * .7; g.ty = (Math.random() - .5) * .4; }
      let tx = g.tx, ty = g.ty;
      if (this.state === "thinking") { tx = .6; ty = -.7; }
      else if (this.state === "listening") { tx = g.tx * .3; ty = g.ty * .3; }
      else if (this.state === "speaking") { tx = g.tx * .5; ty = g.ty * .4; }
      else if (this.pointer) { tx = this.pointer.x; ty = this.pointer.y * .8; }
      if (this.emotion === "shy") { tx = -.7; ty = .5; } else if (this.emotion === "sad") ty = .6; else if (this.emotion === "smug") tx = .6;
      g.x = lerp(g.x, tx, 1 - Math.exp(-dt * 9)); g.y = lerp(g.y, ty, 1 - Math.exp(-dt * 9));
    }
    draw() {
      const s = this.s, o = this.off, p = this.p, t = this.t, E = this.el;
      const talk = this.state === "speaking" ? this.mouthLevel : 0;
      const breathe = Math.sin(t * 2.1) * 0.012;
      const idleY = Math.sin(t * 1.3) * 4;
      const laughing = t < this.laughUntil;
      const lbounce = laughing ? Math.abs(Math.sin(t * 13)) * -14 : 0;
      const X = s.x + o.x;
      const Y = s.y + o.y + idleY - talk * 9 + lbounce + (this.state === "listening" ? -6 : 0);
      const R = s.r + o.r + (this.state === "speaking" ? Math.sin(t * 3.1) * 1.6 : 0) + (this.state === "thinking" ? Math.sin(t * 1.4) * 3 : 0);
      const SX = s.sx * o.sx * (1 + breathe) * (1 + talk * .02), SY = s.sy * o.sy * (1 - breathe) * (1 + talk * .035);
      E.body.setAttribute("transform", `translate(${X.toFixed(2)} ${Y.toFixed(2)}) translate(0 140) scale(${SX.toFixed(4)} ${SY.toFixed(4)}) translate(0 -140) rotate(${R.toFixed(2)})`);
      const lift = clamp(-(Y) / 160, -0.2, 1);
      E.shadow.setAttribute("rx", (108 * (1 - lift * .35)).toFixed(1));
      E.shadow.setAttribute("opacity", (.38 * (1 - lift * .5)).toFixed(3));
      E.shadow.setAttribute("cx", (X * .6).toFixed(1));
      // cuping bodi (seperti sayap kecil) melambai saat bicara, tertawa, atau senang
      const flap = (talk * 22 + (laughing ? 16 : 0) + p.happy * 5) * Math.sin(t * (laughing ? 20 : 11));
      E.lobeL.setAttribute("transform", `rotate(${(22 + flap).toFixed(2)} -100 40)`);
      E.lobeR.setAttribute("transform", `rotate(${(-18 - flap * .7).toFixed(2)} 112 30)`);

      // wajah sedikit condong ke kanan atas, ikut arah pandang
      E.face.setAttribute("transform", `translate(${(10 + this.gaze.x * 11).toFixed(2)} ${(-16 + this.gaze.y * 9).toFixed(2)})`);
      const happy = p.happy > .5;
      const blinkK = 1 - this.blinkAmt * .93;
      this.eyes.forEach((eye, i) => {
        const left = i === 0;
        const rot = -7 + (left ? -p.tilt : p.tilt);
        eye.g.setAttribute("transform", `translate(${left ? -46 : 46} ${(-6 + p.eyeY).toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${p.eyeW.toFixed(3)} ${(p.eyeH * blinkK).toFixed(3)})`);
        eye.pill.style.display = happy ? "none" : "";
        eye.arc.setAttribute("opacity", happy ? "1" : "0");
      });
      E.blushL.setAttribute("opacity", p.blush.toFixed(3)); E.blushR.setAttribute("opacity", p.blush.toFixed(3));

      // mulut
      let open = p.open, w = p.mw, smile = p.smile, vis = p.mouthA;
      if (laughing) open = .45 + .45 * Math.abs(Math.sin(t * 13));
      if (this.state === "speaking") { open = clamp(open * .3 + talk * 1.15, 0, 1); w = lerp(w, 12 + (1 - talk) * 6, .5); smile *= .5; vis = Math.max(vis, clamp(talk * 4, 0, 1)); }
      const base = 52, cornerY = -smile * 6;
      let d;
      if (open < .07) {
        d = `M${-w} ${(base + cornerY).toFixed(1)}Q0 ${(base + cornerY + smile * 18 + 2).toFixed(1)} ${w} ${(base + cornerY).toFixed(1)}`;
        E.mouth.setAttribute("fill", "none");
      } else {
        const lo = open * 38;
        d = `M${-w} ${(base + cornerY).toFixed(1)}Q0 ${(base + smile * 6 - 2).toFixed(1)} ${w} ${(base + cornerY).toFixed(1)}Q0 ${(base + lo + smile * 6).toFixed(1)} ${-w} ${(base + cornerY).toFixed(1)}Z`;
        E.mouth.setAttribute("fill", NAVY);
      }
      E.mouth.setAttribute("d", d);
      E.mouthG.setAttribute("opacity", vis.toFixed(3));
      E.tongue.setAttribute("cy", (base + open * 30).toFixed(1));
      E.tongue.setAttribute("opacity", open > .35 ? (clamp((open - .35) * 3, 0, 1) * vis).toFixed(3) : "0");
    }
    destroy() { cancelAnimationFrame(this.raf); }
  }

  /* ================= AUDIO ================= */
  let actx = null;
  function audioCtx() {
    if (!actx || actx.state === "closed") actx = new (window.AudioContext || window.webkitAudioContext)();
    return actx;
  }

  async function audioReady() {
    const ctx = audioCtx();
    if (ctx.state !== "running") await ctx.resume();
    if (ctx.state !== "running") throw new Error("Audio browser belum aktif. Akhiri telepon lalu tekan Telepon lagi.");
    return ctx;
  }

  function downsample(data, from, to) {
    if (to >= from) return data;
    const ratio = from / to, len = Math.floor(data.length / ratio), out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const a = Math.floor(i * ratio), b = Math.min(data.length, Math.floor((i + 1) * ratio));
      let sum = 0; for (let j = a; j < b; j++) sum += data[j];
      out[i] = sum / Math.max(1, b - a);
    }
    return out;
  }
  function encodeWav(f32, rate) {
    const buf = new ArrayBuffer(44 + f32.length * 2), v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, 36 + f32.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, f32.length * 2, true);
    for (let i = 0; i < f32.length; i++) { const x = clamp(f32[i], -1, 1); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([buf], { type: "audio/wav" });
  }

  /** Mikrofon: buffer cincin (pra-rekam) + penangkapan ucapan. Semua di memori browser. */
  const Mic = {
    stream: null, node: null, sink: null, src: null, analyser: null, ring: [], ringN: 0, utter: [], utterT: [], utterN: 0, capturing: false,
    muted: false, rate: 48000, level: 0, peak: 0, onChunk: null, onMax: null,
    PRE_ROLL: 1.3, MAX_SEC: 55,
    get active() { return !!this.stream; },
    async start() {
      if (this.stream) return;
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("no-mediadevices"), { name: "InsecureContext" });
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      const ctx = await audioReady();
      this.rate = ctx.sampleRate;
      this.src = ctx.createMediaStreamSource(this.stream);
      this.node = ctx.createScriptProcessor(2048, 1, 1);
      this.sink = ctx.createGain(); this.sink.gain.value = 0;
      this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 256; this.analyser.smoothingTimeConstant = .7;
      this.src.connect(this.analyser);
      this.src.connect(this.node); this.node.connect(this.sink); this.sink.connect(ctx.destination);
      this.node.onaudioprocess = (e) => {
        if (this.muted) { this.level = 0; return; }
        const d = new Float32Array(e.inputBuffer.getChannelData(0));
        let sum = 0; for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
        const rms = Math.sqrt(sum / d.length);
        this.level = rms;
        if (this.capturing) {
          this.utter.push(d); this.utterT.push(Date.now()); this.utterN += d.length; this.peak = Math.max(this.peak, rms);
          if (this.utterN > this.rate * this.MAX_SEC) this.onMax?.();
        } else {
          this.ring.push(d); this.ringN += d.length;
          while (this.ring.length > 1 && this.ringN - this.ring[0].length > this.rate * this.PRE_ROLL) this.ringN -= this.ring.shift().length;
        }
        this.onChunk?.(d, rms);
      };
    },
    stop() {
      this.capturing = false; this.ring = []; this.ringN = 0; this.utter = []; this.utterT = []; this.utterN = 0; this.level = 0;
      try { this.node?.disconnect(); this.src?.disconnect(); this.sink?.disconnect(); this.analyser?.disconnect(); } catch { /* sudah lepas */ }
      this.stream?.getTracks().forEach((t) => t.stop());
      this.stream = this.node = this.src = this.sink = this.analyser = null; this.onChunk = null;
    },
    begin(withPreRoll = true) {
      this.utter = withPreRoll ? [...this.ring] : []; this.utterT = this.utter.map(() => 0); this.utterN = withPreRoll ? this.ringN : 0;
      this.ring = []; this.ringN = 0; this.peak = 0; this.capturing = true;
    },
    cancel() { this.capturing = false; this.utter = []; this.utterT = []; this.utterN = 0; },
    /** Hentikan penangkapan dan hasilkan {blob, seconds, peak}. `until` (ms epoch) memangkas hening di ujung rekaman. */
    finish(until = Infinity) {
      this.capturing = false;
      let keep = this.utter.length;
      while (keep > 1 && this.utterT[keep - 1] > until) keep -= 1;
      const chunks = this.utter.slice(0, keep);
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const all = new Float32Array(total); let o = 0;
      for (const c of chunks) { all.set(c, o); o += c.length; }
      this.utter = []; this.utterT = []; this.utterN = 0;
      const seconds = all.length / this.rate;
      return { blob: encodeWav(downsample(all, this.rate, 16000), Math.min(16000, this.rate)), seconds, peak: this.peak };
    },
  };

  /** Pemutar balasan + level suara untuk lip-sync. */
  const Speaker = {
    src: null, analyser: null, volume: 1, gain: null, playing: false, generation: 0,
    async play(b64) {
      this.stop();
      const generation = this.generation;
      const ctx = await audioReady();
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const buffer = await ctx.decodeAudioData(bytes.buffer);
      if (generation !== this.generation) return;
      if (ctx.state !== "running") await audioReady();
      if (generation !== this.generation) return;
      const src = ctx.createBufferSource(); src.buffer = buffer;
      const an = ctx.createAnalyser(); an.fftSize = 1024;
      const gain = ctx.createGain(); gain.gain.value = this.volume;
      src.connect(an); an.connect(gain); gain.connect(ctx.destination);
      this.src = src; this.analyser = an; this.gain = gain; this.playing = true;
      return new Promise((resolve, reject) => {
        const finish = () => {
          src.disconnect(); an.disconnect(); gain.disconnect();
          if (this.src === src) { this.src = this.analyser = this.gain = null; this.playing = false; }
          resolve();
        };
        src.onended = finish;
        try { src.start(); } catch (error) {
          src.disconnect(); an.disconnect(); gain.disconnect();
          if (this.src === src) { this.src = this.analyser = this.gain = null; this.playing = false; }
          reject(error);
        }
      });
    },
    stop() { this.generation += 1; try { this.src?.stop(); } catch { /* belum mulai */ } this.playing = false; },
    setVolume(v) { this.volume = v; if (this.gain) this.gain.gain.value = v; },
    level() {
      if (!this.analyser || !this.playing) return 0;
      const buf = new Uint8Array(this.analyser.fftSize);
      this.analyser.getByteTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; sum += x * x; }
      return clamp(Math.sqrt(sum / buf.length) * 3.4, 0, 1);
    },
  };

  /* ================= UI ================= */
  const log = $("#log"), input = $("#input"), statusText = $("#statusText"), statusDot = $("#status .dot");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const md = (s) => esc(s).replace(/`([^`\n]+)`/g, "<code>$1</code>").replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\n]+)\*/g, "<em>$1</em>").replace(/\n/g, "<br>");
  const MIC_TAG = '<span class="vtag"><svg class="i"><use href="#i-mic"/></svg>Pesan suara</span><br>';
  const HIDDEN_PREFIX = "(Luxion baru saja menelepon";

  const showText = (s) => String(s || "").replace(/<\s*[a-z][a-z ,'-]{1,24}\s*>/gi, "").replace(/[ \t]{2,}/g, " ").trim();
  function addMsg(kind, html, { raw } = {}) {
    if (kind === "sys") {
      const last = log.lastElementChild;
      if (last && last.classList.contains("sys") && last.dataset.src === html) { last.animate([{ transform: "scale(1.03)" }, { transform: "none" }], { duration: 220 }); return last; }
    }
    const d = document.createElement("div");
    if (kind === "sys") d.dataset.src = html;
    d.className = `msg ${kind}`;
    d.innerHTML = raw ? html : md(html);
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }
  function typingBubble() {
    const d = document.createElement("div");
    d.className = "msg her"; d.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    log.appendChild(d); log.scrollTop = log.scrollHeight;
    return d;
  }
  function setStatus(text, mode = "ok") {
    statusText.textContent = text; statusDot.className = `dot${mode === "busy" ? " busy" : mode === "off" ? " off" : ""}`;
  }

  const avatar = new Avatar($("#esd"));
  const hostChat = $("#avatarHostChat"), hostCall = $("#avatarHostCall"), svgEl = $("#esd");
  // level suara pemutar -> mulut
  (function tick() { avatar.setLevel(Speaker.level()); requestAnimationFrame(tick); })();
  // mata mengikuti kursor (mode chat)
  window.addEventListener("pointermove", (e) => {
    if (callActive) return;
    const r = svgEl.getBoundingClientRect();
    avatar.lookAt((e.clientX - (r.left + r.width / 2)) / Math.max(200, window.innerWidth / 2), (e.clientY - (r.top + r.height / 2)) / Math.max(200, window.innerHeight / 2));
  }, { passive: true });
  window.addEventListener("pointerleave", () => avatar.lookAt(null));

  let resetTimer = null;
  function applyTurn(res, { speaking }) {
    avatar.setEmotion(res.emotion || "neutral");
    if (res.motion && res.motion !== "none") avatar.motion(res.motion);
    clearTimeout(resetTimer);
    if (!speaking) resetTimer = setTimeout(() => avatar.setEmotion("neutral"), 3500);
  }
  async function speak(res, { onEnd } = {}) {
    let notice = "";
    try {
      if (!res.audio?.wav) {
        applyTurn(res, { speaking: false });
        notice = res.voiceError ? `Suara gagal: ${res.voiceError}` : callActive ? "Esdeath tidak mengirim audio. Coba bicara lagi." : "";
      } else {
        applyTurn(res, { speaking: true }); avatar.setState("speaking");
        await Speaker.play(res.audio.wav);
      }
    } catch (e) {
      notice = `Suara gagal diputar: ${e.message || e}`;
      if (!callActive) addMsg("sys", notice);
    } finally {
      avatar.setState(callActive ? "listening" : "idle");
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => avatar.setEmotion("neutral"), 2200);
      onEnd?.();
    }
    return notice;
  }

  /* ---------- chat ---------- */
  let speakerOn = true, busy = false;
  const btnSpeaker = $("#btnSpeaker");
  btnSpeaker.addEventListener("click", () => {
    speakerOn = !speakerOn;
    btnSpeaker.setAttribute("aria-pressed", String(speakerOn));
    btnSpeaker.innerHTML = `<svg class="i"><use href="#i-vol${speakerOn ? "" : "-off"}"/></svg>`;
    if (!speakerOn) Speaker.stop();
  });

  async function sendText(text) {
    if (busy || !text.trim()) return;
    busy = true; setStatus("berpikir…", "busy"); avatar.setState("thinking"); avatar.setEmotion("thinking");
    addMsg("user", text);
    const bubble = typingBubble();
    try {
      const res = await api("/api/esdeath/chat", { method: "POST", json: { text, mode: "chat", voice: speakerOn } });
      bubble.remove();
      addMsg("her", showText(res.text));
      $("#caption").textContent = showText(res.text).replace(/\*/g, "").slice(0, 160);
      if (res.voiceError) addMsg("sys", `Suara gagal: ${res.voiceError}`);
      avatar.setState("idle");
      setStatus("online");
      await speak(res);
    } catch (e) {
      bubble.remove(); handleError(e); avatar.setState("idle"); avatar.setEmotion("sad");
    } finally { busy = false; setStatus("online"); }
  }
  function handleError(e) {
    if (e.status === 401) { $("#lock").hidden = false; return; }
    addMsg("sys", e.message || "Terjadi kesalahan.");
  }

  const composer = $("#composer");
  composer.addEventListener("submit", (e) => { e.preventDefault(); const v = input.value; input.value = ""; autoGrow(); sendText(v); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); composer.requestSubmit(); } });
  const autoGrow = () => { input.style.height = "auto"; input.style.height = `${Math.min(120, input.scrollHeight)}px`; };
  input.addEventListener("input", autoGrow);


  /* ---------- indikator suara masuk ---------- */
  function makeViz(canvas, { bars = 44, gap = 3 } = {}) {
    const g = canvas.getContext("2d");
    const level = new Float32Array(bars);
    let data = null;
    const rr = (x, y, w, h, r) => { if (g.roundRect) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); } else g.fillRect(x, y, w, h); };
    return {
      draw(mode) {
        const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
        const an = Mic.analyser, live = an && !Mic.muted && mode !== "mute";
        if (live) { data ||= new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(data); }
        const bw = (w - gap * (bars - 1)) / bars, mid = (bars - 1) / 2;
        let fill;
        if (mode === "speech" || mode === "countdown") { fill = g.createLinearGradient(0, 0, w, 0); fill.addColorStop(0, "#22d3ee"); fill.addColorStop(.5, "#8b5cf6"); fill.addColorStop(1, "#22d3ee"); }
        else if (mode === "sound") fill = "rgba(96,165,250,.9)";
        else if (mode === "mute") fill = "rgba(239,68,68,.55)";
        else fill = "rgba(148,163,184,.42)";
        g.fillStyle = fill;
        for (let i = 0; i < bars; i++) {
          const k = Math.abs(i - mid) / mid;               // 0 di tengah (nada rendah) sampai 1 di tepi (nada tinggi)
          const idx = 1 + Math.floor(Math.pow(k, 1.15) * 26);
          const raw = live && data ? Math.min(1, Math.pow(data[idx] / 255, .9) * 1.25) : 0;
          level[i] = Math.max(raw, level[i] * .84);
          const hh = Math.max(3, level[i] * h * .96);
          rr(i * (bw + gap), (h - hh) / 2, bw, hh, bw / 2);
        }
      },
    };
  }
  const callViz = makeViz($("#viz")), recViz = makeViz($("#recViz"), { bars: 36, gap: 2 });
  const panel = $("#vpanel"), vLabel = $("#vLabel"), vDb = $("#vDb"), vHint = $("#vHint"), vTimerBar = $("#vTimerBar");
  let panelState = "";
  function panelTick() {
    if (callActive) {
      const now = Date.now();
      let st = "idle", label = "Menunggu suara", hint = "", ratio = 1;
      if (Mic.muted) { st = "mute"; label = "Mikrofon dibisukan"; }
      else if (busy || Speaker.playing) { st = "busy"; label = Speaker.playing ? "Esdeath sedang berbicara" : "Esdeath sedang berpikir"; }
      else if (Mic.capturing) {
        const gapMs = now - lastWordAt, left = endGap() - gapMs;
        if (gapMs > 600) { st = "countdown"; label = "Kata berhenti, akan dikirim"; hint = `kirim dalam ${Math.max(0, left / 1000).toFixed(1)} dtk`; ratio = clamp(left / endGap(), 0, 1); }
        else { st = "speech"; label = "Kata terdeteksi, merekam"; hint = "merekam"; }
      } else if (Mic.level > .012) { st = "sound"; label = "Suara masuk, menunggu kata"; }
      if (st !== panelState) { panel.dataset.state = st; panelState = st; }
      if (vLabel.textContent !== label) vLabel.textContent = label;
      if (vHint.textContent !== hint) vHint.textContent = hint;
      vTimerBar.style.transform = `scaleX(${ratio.toFixed(3)})`;
      const db = Mic.muted || Mic.level <= 0 ? null : clamp(Math.round(20 * Math.log10(Mic.level)), -60, 0);
      vDb.textContent = db === null ? "-- dB" : `${db} dB`;
      callViz.draw(st);
    }
    if (rec.on) recViz.draw(Mic.level > .01 ? "speech" : "idle");
    requestAnimationFrame(panelTick);
  }
  requestAnimationFrame(panelTick);

  /* ---------- pesan suara (chat) ---------- */
  const rec = { on: false, t0: 0, timer: null };
  const recbar = $("#recbar"), recTime = $("#recTime");
  async function startRecording() {
    if (rec.on || busy) return;
    try { await Mic.start(); } catch (e) { addMsg("sys", micError(e)); return; }
    Mic.begin(false); rec.on = true; rec.t0 = Date.now();
    recbar.hidden = false; composer.hidden = true; avatar.setState("listening");
    rec.timer = setInterval(() => {
      const s = Math.floor((Date.now() - rec.t0) / 1000);
      recTime.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }, 100);
    Mic.onMax = () => stopRecording(true);
  }
  function endRecordingUi() {
    clearInterval(rec.timer); rec.on = false; recbar.hidden = true; composer.hidden = false;
    Mic.onMax = null; Mic.stop(); avatar.setState("idle");
  }
  async function stopRecording(send) {
    if (!rec.on) return;
    const out = Mic.finish();
    endRecordingUi();
    if (!send) return;
    if (out.seconds < .5 || out.peak < .004) { addMsg("sys", "Rekaman terlalu pendek atau kosong."); return; }
    await sendVoice(out.blob, { mode: "chat", voice: speakerOn });
  }
  $("#btnMic").addEventListener("click", startRecording);
  $("#recCancel").addEventListener("click", () => stopRecording(false));
  $("#recSend").addEventListener("click", () => stopRecording(true));

  function insecureHelp() {
    return `Mikrofon diblokir browser karena halaman ini dibuka lewat HTTP biasa (${location.origin}). Chrome hanya mengizinkan mikrofon di HTTPS atau localhost.\n\n**Cara cepat (Chrome):** buka \`chrome://flags/#unsafely-treat-insecure-origin-as-secure\`, isi kolomnya dengan \`${location.origin}\`, ubah ke **Enabled**, lalu tekan **Relaunch**.\n\n**Cara permanen:** buka dashboard lewat alamat HTTPS.`;
  }
  function micError(e) {
    if (e?.name === "InsecureContext" || !window.isSecureContext) return insecureHelp();
    if (e?.name === "NotAllowedError") return "Izin mikrofon ditolak. Aktifkan izin mikrofon di browser lalu coba lagi.";
    if (e?.name === "NotFoundError") return "Mikrofon tidak ditemukan.";
    return e?.message || "Mikrofon tidak bisa dipakai.";
  }

  /** Kirim rekaman sebagai LAMPIRAN audio ke Gemini (bukan teks hasil speech-to-text). */
  async function sendVoice(blob, { mode, voice }) {
    busy = true; setStatus("berpikir…", "busy"); avatar.setState("thinking"); avatar.setEmotion("thinking");
    const mine = mode === "chat" ? addMsg("user", `${MIC_TAG}<i>mendengarkan…</i>`, { raw: true }) : null;
    const bubble = mode === "chat" ? typingBubble() : null;
    if (mode === "call") { setCallState("Berpikir…", "busy"); }
    try {
      const res = await api(`/api/esdeath/voice?mode=${mode}&voice=${voice ? 1 : 0}`, { method: "POST", body: blob, headers: { "Content-Type": "audio/wav" } });
      if (mine) mine.innerHTML = `${MIC_TAG}${md(res.heard || "(suara)")}`;
      bubble?.remove();
      if (mode === "chat") addMsg("her", showText(res.text));
      if (mode === "call") { $("#subYou").textContent = res.heard ? `Kamu: ${res.heard}` : ""; $("#subHer").textContent = showText(res.text).replace(/\*[^*]*\*/g, "").trim(); }
      if (res.voiceError) { mode === "chat" ? addMsg("sys", `Suara gagal: ${res.voiceError}`) : $("#sensorText").textContent = `Suara gagal: ${res.voiceError}`; }
      return res;
    } catch (e) {
      bubble?.remove(); mine?.remove();
      if (mode === "chat") handleError(e); else { $("#subHer").textContent = e.message || "Terjadi kesalahan."; }
      avatar.setEmotion("sad");
      return null;
    } finally { busy = false; setStatus("online"); }
  }

  /* ---------- telepon ---------- */
  let callActive = false, callTimerId = null, callT0 = 0, sensorTimer = null, recognizer = null, srOk = false;
  let lastWordAt = 0, ignoreUntil = 0, outputMuted = false, srFails = 0, lastTranscript = "", lastSrEvent = 0, loudMs = 0, prevChunkT = 0;
  const SILENCE_MS = 3200; // STT berhenti selama ini, rekaman dikirim
  const endGap = () => (srOk ? SILENCE_MS : 1600);
  const callEl = $("#call");
  function setCallState(text, mode = "ok") {
    $("#callStateText").textContent = text; $("#callState .dot").className = `dot${mode === "busy" ? " busy" : mode === "off" ? " off" : ""}`;
  }
  function setSensor(text, hot) { $("#sensorText").textContent = text; $("#sensor").classList.toggle("hot", !!hot); }

  async function startCall() {
    if (callActive || busy || rec.on) return;
    try { await audioReady(); await Mic.start(); } catch (e) { Mic.stop(); addMsg("sys", micError(e)); return; }
    callActive = true; busy = false;
    outputMuted = false; Speaker.setVolume(1);
    $("#cSpk").setAttribute("aria-pressed", "false");
    $("#cSpk").innerHTML = '<svg class="i"><use href="#i-vol"/></svg><span>Suara</span>';
    hostCall.appendChild(svgEl); callEl.hidden = false;
    $("#subYou").textContent = ""; $("#subHer").textContent = "";
    setCallState("Menghubungkan…", "busy"); avatar.setState("thinking"); avatar.lookAt(null);
    callT0 = Date.now();
    callTimerId = setInterval(() => { const s = Math.floor((Date.now() - callT0) / 1000); $("#callTimer").textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; }, 500);
    Mic.muted = false; $("#cMute").setAttribute("aria-pressed", "false");
    startSensor();
    // Esdeath menyapa lebih dulu.
    busy = true;
    try {
      const res = await api("/api/esdeath/chat", { method: "POST", json: { text: `${HIDDEN_PREFIX}. Sapa dia singkat dan tsundere.)`, mode: "call", voice: true } });
      if (!callActive) return;
      $("#subHer").textContent = showText(res.text).replace(/\*[^*]*\*/g, "").trim();
      setCallState("Berbicara…", "busy");
      const notice = await speak(res);
      armListening(notice);
    } catch (e) {
      $("#subHer").textContent = e.message || "Gagal menghubungi Esdeath.";
      armListening();
    } finally { busy = false; }
  }
  function armListening(notice = "") {
    if (!callActive) return;
    ignoreUntil = Date.now() + 600;
    avatar.setState("listening"); setCallState(notice ? "Suara tidak tersedia" : "Mendengarkan…", notice ? "off" : "ok"); setSensor(notice || (srOk ? "Sensor kata aktif" : "Sensor suara aktif"), false);
  }

  function beginUtterance() {
    if (Mic.capturing || busy || Speaker.playing || Date.now() < ignoreUntil || Mic.muted) return;
    Mic.begin(true); setSensor(srOk ? "Sensor kata aktif" : "Sensor suara aktif", true); setCallState("Mendengarkan…");
  }
  async function endUtterance() {
    if (!Mic.capturing) return;
    const out = Mic.finish(lastWordAt + 900); // hening di ujung dibuang
    lastTranscript = "";
    setSensor(srOk ? "Sensor kata aktif" : "Sensor suara aktif", false);
    if (out.seconds < .6 || out.peak < .006) return; // pemicu palsu
    setCallState("Berpikir…", "busy");
    const res = await sendVoice(out.blob, { mode: "call", voice: true });
    if (!callActive) return;
    if (!res) { armListening(); return; }
    setCallState("Berbicara…", "busy");
    busy = true;
    const notice = await speak(res);
    busy = false;
    armListening(notice);
  }

  function fallbackToEnergy(msg) {
    if (!srOk && !recognizer) return;
    srOk = false;
    try { const r = recognizer; recognizer = null; r?.abort(); } catch { /* sudah berhenti */ }
    loudMs = 0; setSensor(msg, false);
  }

  function startSensor() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    srOk = false; srFails = 0; lastSrEvent = 0; loudMs = 0; prevChunkT = 0;
    // ?sensor=energy memaksa sensor suara (tanpa speech recognition browser).
    if (SR && new URLSearchParams(location.search).get("sensor") !== "energy") {
      try {
        recognizer = new SR();
        recognizer.continuous = true; recognizer.interimResults = true; recognizer.lang = "id-ID";
        recognizer.onresult = (e) => {
          // Hanya sensor: teks hasil pengenalan TIDAK dikirim, hanya menandakan ada orang berbicara.
          let text = "";
          for (let i = 0; i < e.results.length; i++) text += e.results[i][0]?.transcript || "";
          text = text.trim();
          if (!text) return;
          srFails = 0; lastSrEvent = Date.now(); loudMs = 0;
          // hasil akhir yang sama dengan sebelumnya bukan kata baru, jadi tidak memperpanjang rekaman
          if (text === lastTranscript && Mic.capturing) return;
          lastTranscript = text;
          lastWordAt = Date.now();
          beginUtterance();
        };
        // Browser mendeteksi ada suara bicara (walau teks belum keluar): ikut dihitung sebagai kata.
        recognizer.onspeechstart = () => { lastSrEvent = Date.now(); loudMs = 0; lastWordAt = Date.now(); beginUtterance(); };
        recognizer.onerror = (e) => {
          const fatal = e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "language-not-supported";
          if (e.error !== "no-speech" && e.error !== "aborted") srFails += 1;
          if (fatal || srFails >= 3) fallbackToEnergy(`Sensor kata error (${e.error}), memakai sensor suara`);
        };
        recognizer.onend = () => { setTimeout(() => { if (callActive && recognizer) { try { recognizer.start(); } catch { /* sudah berjalan */ } } }, 400); };
        recognizer.start(); srOk = true;
      } catch { recognizer = null; srOk = false; }
    }
    // Pemicu cadangan: sensor energi suara bila speech recognition tidak ada.
    let loud = 0;
    Mic.onChunk = (_d, rms) => {
      const now = Date.now(), dt = Math.min(now - (prevChunkT || now), 200); prevChunkT = now;
      if (srOk) {
        // Pengawas: suara jelas masuk lama tapi speech recognition diam (umum di Chrome Android saat mic dipakai bersamaan).
        if (busy || Speaker.playing || Mic.muted || now < ignoreUntil) { loudMs = 0; return; }
        loudMs = rms > .035 ? loudMs + dt : Math.max(0, loudMs - dt / 2);
        if (loudMs > 1800 && now - lastSrEvent > 1800) fallbackToEnergy("Sensor kata tidak merespons, memakai sensor suara");
        return;
      }
      if (rms > .035) { loud += 1; lastWordAt = Date.now(); if (loud >= 3) beginUtterance(); } else loud = 0;
    };
    Mic.onMax = () => endUtterance();
    sensorTimer = setInterval(() => { if (Mic.capturing && Date.now() - lastWordAt > endGap()) endUtterance(); }, 100);
    setSensor(srOk ? "Sensor kata aktif" : "Sensor suara aktif", false);
  }

  function hangUp() {
    if (!callActive) return;
    callActive = false; busy = false;
    clearInterval(callTimerId); clearInterval(sensorTimer);
    try { const r = recognizer; recognizer = null; r?.stop(); } catch { /* sudah berhenti */ }
    Speaker.stop(); Mic.onMax = null; Mic.stop(); Mic.muted = false;
    callEl.hidden = true; hostChat.appendChild(svgEl);
    avatar.setState("idle"); avatar.setEmotion("neutral");
    setStatus("online");
  }
  $("#btnCall").addEventListener("click", startCall);
  $("#cHang").addEventListener("click", hangUp);
  $("#cMute").addEventListener("click", (e) => {
    Mic.muted = !Mic.muted; const b = e.currentTarget;
    b.setAttribute("aria-pressed", String(Mic.muted));
    b.innerHTML = `<svg class="i"><use href="#i-mic${Mic.muted ? "-off" : ""}"/></svg><span>${Mic.muted ? "Dibisukan" : "Mikrofon"}</span>`;
    if (Mic.muted) { Mic.cancel(); setSensor("Mikrofon dibisukan", false); } else setSensor(srOk ? "Sensor kata aktif" : "Sensor suara aktif", false);
  });
  $("#cSpk").addEventListener("click", (e) => {
    outputMuted = !outputMuted; Speaker.setVolume(outputMuted ? 0 : 1);
    const b = e.currentTarget; b.setAttribute("aria-pressed", String(outputMuted));
    b.innerHTML = `<svg class="i"><use href="#i-vol${outputMuted ? "-off" : ""}"/></svg><span>${outputMuted ? "Senyap" : "Suara"}</span>`;
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && callActive) hangUp(); });
  window.addEventListener("pagehide", () => { hangUp(); Mic.stop(); });

  /* ---------- ingatan ---------- */
  $("#btnClear").addEventListener("click", async () => {
    if (!confirm("Hapus ingatan percakapan Esdeath? Dia akan lupa semua obrolan sebelumnya.")) return;
    try { await api("/api/esdeath/clear", { method: "POST" }); log.innerHTML = ""; addMsg("her", "*Hmph.* Ingatanku sudah kosong. Mulai dari awal, ya, Luxion."); avatar.setEmotion("shy"); } catch (e) { handleError(e); }
  });

  /* ---------- mulai ---------- */
  (async function init() {
    try {
      const s = await api("/api/session");
      if (!s.authenticated) { $("#lock").hidden = false; setStatus("terkunci", "off"); return; }
      const h = await api("/api/esdeath/history");
      for (const m of h.messages || []) {
        if (m.role === "user" && m.text.startsWith(HIDDEN_PREFIX)) continue;
        if (m.role === "user") addMsg("user", m.voice ? `${MIC_TAG}${md(m.text)}` : m.text, { raw: !!m.voice });
        else addMsg("her", showText(m.text));
      }
      if (!log.children.length) addMsg("her", "*Hmph.* Akhirnya kamu menghubungiku juga, Luxion. Mau ngobrol atau telepon?");
      setStatus("online");
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) addMsg("sys", insecureHelp());
      avatar.setEmotion("smug"); setTimeout(() => avatar.setEmotion("neutral"), 1800); avatar.motion("bounce");
    } catch (e) {
      if (e.status === 401) { $("#lock").hidden = false; setStatus("terkunci", "off"); } else { setStatus("offline", "off"); addMsg("sys", e.message); }
    }
  })();

  window.__esdeath = { avatar, Mic, Speaker, encodeWav, downsample };
})();
