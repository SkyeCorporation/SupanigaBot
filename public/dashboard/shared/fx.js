/*
 * Supaniga FX: objek 3D (kristal es WebGL murni, tanpa library), kartu miring 3D, dan animasi muncul.
 * Pakai: <canvas data-crystal data-size="..."></canvas>, atribut [data-tilt], [data-reveal].
 * Hormati prefers-reduced-motion, berhenti saat tab/elemen tidak terlihat, dan jatuh ke gambar statis bila WebGL tidak ada.
 */
(() => {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- matriks ---------- */
  const mat = {
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
    mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
    rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
    rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
    rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
    trans(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; },
    scale(s) { return [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]; },
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

  /* ---------- geometri ---------- */
  // Revolusi profil 2D (radius, y) menjadi mesh halus.
  function lathe(profile, seg, rev) {
    const P = [], N = [], S = [];
    const nrm = profile.map((p, i) => {
      const a = profile[Math.max(0, i - 1)], c = profile[Math.min(profile.length - 1, i + 1)];
      const tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1;
      return [ty / l, -tx / l];
    });
    const v = (i, j) => { const u = (j / seg) * Math.PI * 2, r = profile[i][0], y = profile[i][1], n = nrm[i]; return { p: [Math.cos(u) * r, y, Math.sin(u) * r], n: [Math.cos(u) * n[0], n[1], Math.sin(u) * n[0]] }; };
    for (let i = 0; i < profile.length - 1; i++) for (let j = 0; j < seg; j++) {
      const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
      for (const t of (rev ? [a, b, c, a, c, d] : [a, c, b, a, d, c])) { P.push(...t.p); N.push(...t.n); S.push(...t.n); }
    }
    return { pos: new Float32Array(P), nor: new Float32Array(N), sm: new Float32Array(S), n: P.length / 3 };
  }
  function pawnMesh() {
    const prof = [[0, -1.5], [0.95, -1.5], [1.0, -1.42], [1.0, -1.25], [0.82, -1.15], [0.62, -0.7], [0.36, -0.15], [0.34, 0.15], [0.62, 0.32], [0.62, 0.42], [0.34, 0.5], [0.52, 0.8], [0.52, 1.1], [0.36, 1.45], [0.0, 1.55]];
    // lengkungkan kepala: tambahkan titik bola
    const head = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 0.5; head.push([Math.cos(a) * 0.5 + 0.0, 0.9 + Math.sin(a) * 0.55]); }
    const body = prof.slice(0, 11).concat([[0.4, 0.55]], head.map((p) => [Math.max(0.0001, p[0]), p[1]]).reverse().reverse());
    return lathe(body, 40, true);
  }
  function coinMesh() {
    const prof = [[0, 0.17], [0.55, 0.17], [0.6, 0.2], [0.78, 0.2], [0.9, 0.12], [0.9, -0.12], [0.78, -0.2], [0.6, -0.2], [0.55, -0.17], [0, -0.17]];
    return lathe(prof, 48);
  }
  function gemMesh() {
    const top = [0, 1.2, 0], bot = [0, -1.2, 0], U = [], L = [];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, b = a + Math.PI / 6; U.push([Math.cos(a) * 0.9, 0.35, Math.sin(a) * 0.9]); L.push([Math.cos(b) * 0.9, -0.35, Math.sin(b) * 0.9]); }
    const tris = [];
    for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; tris.push([top, U[j], U[i]], [U[i], U[j], L[i]], [U[j], L[j], L[i]], [bot, L[i], L[j]]); }
    const pos = [], nor = [], sm = [];
    for (const t of tris) { const n = norm(cross(sub(t[1], t[0]), sub(t[2], t[0]))); for (const v of t) { pos.push(...v); nor.push(...n); sm.push(...norm(v)); } }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), sm: new Float32Array(sm), n: pos.length / 3 };
  }

  // Shading kartun: pita cahaya keras, kilau bulat, rim terang; outline hitam lewat cangkang terbalik.
  const VS = `precision mediump float;attribute vec3 aPos;attribute vec3 aNor;attribute vec3 aSm;
uniform mat4 uMVP;uniform mat4 uModel;uniform float uOutline;varying vec3 vN;varying vec3 vW;
void main(){vec3 p=aPos+aSm*uOutline;vec4 w=uModel*vec4(p,1.0);vW=w.xyz;vN=mat3(uModel)*aNor;gl_Position=uMVP*vec4(p,1.0);}`;
  const FS = `precision mediump float;varying vec3 vN;varying vec3 vW;
uniform vec3 uEye;uniform vec3 uColor;uniform float uOutline;uniform float uTime;
void main(){
 if(uOutline>0.0){gl_FragColor=vec4(0.086,0.067,0.05,1.0);return;}
 vec3 N=normalize(vN);vec3 V=normalize(uEye-vW);if(dot(N,V)<0.0)N=-N;
 vec3 L=normalize(vec3(-0.5+sin(uTime*0.5)*0.35,0.9,0.9));
 float d=dot(N,L);
 float band=d>0.55?1.0:(d>0.05?0.78:(d>-0.4?0.58:0.46));
 vec3 col=uColor*band;
 vec3 H=normalize(L+V);float sp=pow(max(dot(N,H),0.0),60.0);
 col=mix(col,vec3(1.0),step(0.55,sp)*0.9);
 float rim=1.0-max(dot(N,V),0.0);col+=step(0.78,rim)*0.18*(1.0-band*0.4);
 gl_FragColor=vec4(col,1.0);}`;
  const SFS = `precision mediump float;void main(){gl_FragColor=vec4(0.086,0.067,0.05,0.16);}`;
  const SVS = `attribute vec3 aPos;uniform mat4 uMVP;void main(){gl_Position=uMVP*vec4(aPos,1.0);}`;

  function compile(gl, vs, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  const COL = { pink: [1.0, 0.36, 0.66], yellow: [1.0, 0.85, 0.3], mint: [0.21, 0.84, 0.63], blue: [0.3, 0.49, 1.0] };

  function mountCrystal(canvas) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false, powerPreference: "low-power" });
    if (!gl) throw new Error("no webgl");
    const prog = compile(gl, VS, FS), sprog = compile(gl, SVS, SFS);
    const meshes = { pawn: pawnMesh(), coin: coinMesh(), gem: gemMesh() };
    const bufs = {};
    for (const [k, m] of Object.entries(meshes)) {
      bufs[k] = { n: m.n };
      for (const attr of ["pos", "nor", "sm"]) { bufs[k][attr] = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k][attr]); gl.bufferData(gl.ARRAY_BUFFER, m[attr], gl.STATIC_DRAW); }
    }
    const L = { aPos: gl.getAttribLocation(prog, "aPos"), aNor: gl.getAttribLocation(prog, "aNor"), aSm: gl.getAttribLocation(prog, "aSm"),
      uMVP: gl.getUniformLocation(prog, "uMVP"), uModel: gl.getUniformLocation(prog, "uModel"), uEye: gl.getUniformLocation(prog, "uEye"),
      uColor: gl.getUniformLocation(prog, "uColor"), uOutline: gl.getUniformLocation(prog, "uOutline"), uTime: gl.getUniformLocation(prog, "uTime") };
    const SL = { aPos: gl.getAttribLocation(sprog, "aPos"), uMVP: gl.getUniformLocation(sprog, "uMVP") };
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST);

    let w = 0, h = 0, visible = true, raf = 0, mx = 0, my = 0, tx = 0, ty = 0;
    const eye = [0, 0.4, 11.8];
    const resize = () => {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
      w = Math.max(2, Math.round(r.width * dpr)); h = Math.max(2, Math.round(r.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
    };
    new ResizeObserver(resize).observe(canvas); resize();
    addEventListener("pointermove", (e) => { tx = (e.clientX / innerWidth - 0.5) * 2; ty = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });

    const bind = (b) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b.pos); gl.enableVertexAttribArray(L.aPos); gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.nor); gl.enableVertexAttribArray(L.aNor); gl.vertexAttribPointer(L.aNor, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.sm); gl.enableVertexAttribArray(L.aSm); gl.vertexAttribPointer(L.aSm, 3, gl.FLOAT, false, 0, 0);
    };
    const draw = (name, model, vp, color, t) => {
      const b = bufs[name]; bind(b);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(L.uMVP, false, new Float32Array(mat.mul(vp, model)));
      gl.uniformMatrix4fv(L.uModel, false, new Float32Array(model));
      gl.uniform3fv(L.uEye, eye); gl.uniform3fv(L.uColor, color); gl.uniform1f(L.uTime, t);
      gl.uniform1f(L.uOutline, 0.06); gl.cullFace(gl.FRONT); gl.drawArrays(gl.TRIANGLES, 0, b.n);
      gl.uniform1f(L.uOutline, 0.0); gl.cullFace(gl.BACK); gl.drawArrays(gl.TRIANGLES, 0, b.n);
    };
    const shadow = (vp, x, z, s) => {
      gl.useProgram(sprog); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
      const m = mat.mul(mat.trans(x, -2.35, z), mat.scale(s));
      const pts = []; for (let i = 0; i < 32; i++) { const a = (i / 32) * 6.2832; pts.push(0, 0, 0, Math.cos(a), 0, Math.sin(a), Math.cos(a + 0.196), 0, Math.sin(a + 0.196)); }
      if (!shadow.buf) { shadow.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, shadow.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW); }
      gl.bindBuffer(gl.ARRAY_BUFFER, shadow.buf); gl.enableVertexAttribArray(SL.aPos); gl.vertexAttribPointer(SL.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(SL.uMVP, false, new Float32Array(mat.mul(vp, m))); gl.drawArrays(gl.TRIANGLES, 0, 32 * 3);
      gl.enable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.disableVertexAttribArray(SL.aPos);
    };

    const frame = (ms) => {
      raf = 0;
      if (!visible || document.hidden) return;
      const t = ms / 1000;
      mx += (tx - mx) * 0.06; my += (ty - my) * 0.06;
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const proj = mat.persp(0.62, w / h, 0.1, 40);
      const view = mat.mul(mat.trans(0, -0.2, -eye[2]), mat.mul(mat.rotX(my * 0.16 + 0.1), mat.rotY(mx * 0.28)));
      const vp = mat.mul(proj, view);
      // bidak utama (pink), bergoyang kecil
      const pawn = mat.mul(mat.trans(0, Math.sin(t * 1.1) * 0.12, 0), mat.mul(mat.rotY(t * 0.6), mat.rotZ(Math.sin(t * 0.8) * 0.06)));
      // koin (kuning) memantul dan berputar di kanan, permata (mint) melayang di kiri
      const hop = Math.abs(Math.sin(t * 1.6));
      const coin = mat.mul(mat.trans(2.15, -0.9 + hop * 0.9, 0.9), mat.mul(mat.rotZ(0.35), mat.mul(mat.rotX(Math.PI / 2 - 0.7), mat.rotZ(t * 2.2))));
      const gem = mat.mul(mat.trans(-2.1, 0.7 + Math.sin(t * 1.3 + 1) * 0.25, 0.6), mat.mul(mat.rotZ(-0.25), mat.mul(mat.rotY(t * 0.9), mat.scale(0.8))));
      shadow(vp, 0, 0, 1.15 - Math.sin(t * 1.1) * 0.03); shadow(vp, 2.15, 0.9, 0.7 - hop * 0.25); shadow(vp, -2.1, 0.6, 0.62);
      draw("pawn", pawn, vp, COL.pink, t);
      draw("coin", coin, vp, COL.yellow, t);
      draw("gem", gem, vp, COL.mint, t);
      gl.disableVertexAttribArray(L.aNor); gl.disableVertexAttribArray(L.aSm);
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    const start = () => { if (!raf) raf = requestAnimationFrame(frame); };
    new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) start(); }, { threshold: 0.01 }).observe(canvas);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) start(); });
    start();
    if (reduce) setTimeout(() => requestAnimationFrame(frame), 50);
  }

  function initCrystals() {
    for (const c of document.querySelectorAll("canvas[data-crystal]")) {
      try { mountCrystal(c); c.parentElement?.classList.add("gl-on"); }
      catch (e) { console.warn("[fx]", e.message); c.parentElement?.classList.add("gl-off"); c.remove(); }
    }
  }

  /* ---------- kartu miring 3D ---------- */
  function initTilt() {
    if (reduce || !matchMedia("(hover: hover)").matches) return;
    for (const el of document.querySelectorAll("[data-tilt]")) {
      const max = Number(el.dataset.tilt) || 8;
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty("--rx", `${(-y * max).toFixed(2)}deg`); el.style.setProperty("--ry", `${(x * max).toFixed(2)}deg`);
        el.style.setProperty("--gx", `${((x + 0.5) * 100).toFixed(1)}%`); el.style.setProperty("--gy", `${((y + 0.5) * 100).toFixed(1)}%`);
      });
      el.addEventListener("pointerleave", () => { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
    }
  }

  function initReveal() {
    const els = [...document.querySelectorAll("[data-reveal]")];
    if (!els.length) return;
    if (reduce || !("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
    els.forEach((e, i) => { e.style.setProperty("--d", `${Math.min(i, 8) * 70}ms`); io.observe(e); });
  }

  const boot = () => { initCrystals(); initTilt(); initReveal(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
