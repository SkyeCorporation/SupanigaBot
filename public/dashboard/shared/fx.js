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
  // Kristal: bipiramida heksagonal memanjang dengan sabuk (flat shading).
  function crystalMesh() {
    const top = [0, 1.55, 0], bot = [0, -1.55, 0], U = [], L = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, b = a + Math.PI / 6;
      U.push([Math.cos(a) * 0.92, 0.5, Math.sin(a) * 0.92]);
      L.push([Math.cos(b) * 0.92, -0.5, Math.sin(b) * 0.92]);
    }
    const tris = [];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      tris.push([top, U[j], U[i]]);
      tris.push([U[i], U[j], L[i]]);
      tris.push([U[j], L[j], L[i]]);
      tris.push([bot, L[i], L[j]]);
    }
    return flat(tris);
  }
  function flat(tris) {
    const pos = [], nor = [], id = [];
    tris.forEach((t, k) => {
      const n = norm(cross(sub(t[1], t[0]), sub(t[2], t[0])));
      for (const v of t) { pos.push(...v); nor.push(...n); id.push(k); }
    });
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), id: new Float32Array(id), n: pos.length / 3 };
  }
  function torusMesh(R, r, seg, side) {
    const P = [], N = [];
    const v = (i, j) => {
      const u = (i / seg) * Math.PI * 2, w = (j / side) * Math.PI * 2;
      const cx = Math.cos(u) * R, cz = Math.sin(u) * R;
      return { p: [cx + Math.cos(u) * r * Math.cos(w), r * Math.sin(w), cz + Math.sin(u) * r * Math.cos(w)], n: [Math.cos(u) * Math.cos(w), Math.sin(w), Math.sin(u) * Math.cos(w)] };
    };
    const id = [];
    for (let i = 0; i < seg; i++) for (let j = 0; j < side; j++) {
      const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
      for (const t of [a, b, c, a, c, d]) { P.push(...t.p); N.push(...t.n); id.push((i + j) % 7); }
    }
    return { pos: new Float32Array(P), nor: new Float32Array(N), id: new Float32Array(id), n: P.length / 3 };
  }

  const VS = `attribute vec3 aPos;attribute vec3 aNor;attribute float aId;
uniform mat4 uMVP;uniform mat4 uModel;varying vec3 vN;varying vec3 vW;varying float vId;
void main(){vec4 w=uModel*vec4(aPos,1.0);vW=w.xyz;vN=mat3(uModel)*aNor;vId=aId;gl_Position=uMVP*vec4(aPos,1.0);}`;
  const FS = `precision mediump float;varying vec3 vN;varying vec3 vW;varying float vId;
uniform vec3 uEye;uniform vec3 uTint;uniform float uAlpha;uniform float uTime;uniform float uMode;
vec3 pal(float t){vec3 a=vec3(0.36,0.88,1.0),b=vec3(0.56,0.48,1.0),c=vec3(0.30,0.95,0.75);
 return t<0.5?mix(a,b,t*2.0):mix(b,c,(t-0.5)*2.0);}
void main(){
 vec3 N=normalize(vN);vec3 V=normalize(uEye-vW);if(dot(N,V)<0.0)N=-N;
 float fres=pow(1.0-max(dot(N,V),0.0),2.4);
 vec3 L1=normalize(vec3(sin(uTime*0.6)*1.4,1.2,1.6));vec3 L2=normalize(vec3(-1.2,-0.4,0.8));
 float d1=max(dot(N,L1),0.0),d2=max(dot(N,L2),0.0);
 vec3 H=normalize(L1+V);float sp=pow(max(dot(N,H),0.0),48.0);
 float band=fract(vId*0.173+dot(N,vec3(0.3,0.7,0.2))*0.5+uTime*0.03);
 vec3 base=pal(band)*(0.55+0.75*d1+0.45*d2);
 vec3 col=mix(base,uTint*1.25,uMode*0.7)+vec3(0.85,0.95,1.0)*sp*0.9+pal(fract(band+0.35))*fres*1.25;
 float a=clamp(uAlpha+fres*0.45+sp*0.5,0.0,1.0);
 gl_FragColor=vec4(col,a);}`;
  const PVS = `attribute vec3 aPos;uniform mat4 uMVP;uniform float uSize;uniform float uTime;varying float vA;
void main(){vec3 p=aPos;p.y+=sin(uTime*0.5+aPos.x*3.0)*0.08;gl_Position=uMVP*vec4(p,1.0);gl_PointSize=uSize*(1.0+0.5*sin(uTime+aPos.z*5.0));vA=0.35+0.4*sin(uTime*0.8+aPos.x*7.0);}`;
  const PFS = `precision mediump float;varying float vA;void main(){vec2 c=gl_PointCoord-0.5;float d=length(c);if(d>0.5)discard;gl_FragColor=vec4(0.75,0.95,1.0,(1.0-d*2.0)*vA*1.6);}`;

  function compile(gl, vs, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  function mountCrystal(canvas) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false, powerPreference: "low-power" });
    if (!gl) throw new Error("no webgl");
    const prog = compile(gl, VS, FS);
    const pprog = compile(gl, PVS, PFS);
    const meshes = { crystal: crystalMesh(), ring: torusMesh(1.75, 0.03, 96, 8), ring2: torusMesh(2.15, 0.02, 96, 6) };
    const bufs = {};
    for (const [k, m] of Object.entries(meshes)) {
      bufs[k] = { pos: gl.createBuffer(), nor: gl.createBuffer(), id: gl.createBuffer(), n: m.n };
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k].pos); gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k].nor); gl.bufferData(gl.ARRAY_BUFFER, m.nor, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k].id); gl.bufferData(gl.ARRAY_BUFFER, m.id, gl.STATIC_DRAW);
    }
    const pts = new Float32Array(160 * 3);
    for (let i = 0; i < 160; i++) { const r = 2.2 + Math.random() * 2.6, a = Math.random() * 6.283, y = (Math.random() - 0.5) * 4.6; pts[i * 3] = Math.cos(a) * r; pts[i * 3 + 1] = y; pts[i * 3 + 2] = Math.sin(a) * r; }
    const pbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
    const L = {
      aPos: gl.getAttribLocation(prog, "aPos"), aNor: gl.getAttribLocation(prog, "aNor"), aId: gl.getAttribLocation(prog, "aId"),
      uMVP: gl.getUniformLocation(prog, "uMVP"), uModel: gl.getUniformLocation(prog, "uModel"), uEye: gl.getUniformLocation(prog, "uEye"),
      uTint: gl.getUniformLocation(prog, "uTint"), uAlpha: gl.getUniformLocation(prog, "uAlpha"), uTime: gl.getUniformLocation(prog, "uTime"), uMode: gl.getUniformLocation(prog, "uMode"),
    };
    const PL = { aPos: gl.getAttribLocation(pprog, "aPos"), uMVP: gl.getUniformLocation(pprog, "uMVP"), uSize: gl.getUniformLocation(pprog, "uSize"), uTime: gl.getUniformLocation(pprog, "uTime") };
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE);

    let w = 0, h = 0, visible = true, raf = 0, mx = 0, my = 0, tx = 0, ty = 0;
    const eye = [0, 0.2, 8.4];
    const resize = () => {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
      w = Math.max(2, Math.round(r.width * dpr)); h = Math.max(2, Math.round(r.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
    };
    new ResizeObserver(resize).observe(canvas); resize();
    addEventListener("pointermove", (e) => { tx = (e.clientX / innerWidth - 0.5) * 2; ty = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });

    const draw = (name, model, vp, tint, alpha, mode, cullFront) => {
      const b = bufs[name];
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.pos); gl.enableVertexAttribArray(L.aPos); gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.nor); gl.enableVertexAttribArray(L.aNor); gl.vertexAttribPointer(L.aNor, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.id); gl.enableVertexAttribArray(L.aId); gl.vertexAttribPointer(L.aId, 1, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(L.uMVP, false, new Float32Array(mat.mul(vp, model)));
      gl.uniformMatrix4fv(L.uModel, false, new Float32Array(model));
      gl.uniform3fv(L.uEye, eye); gl.uniform3fv(L.uTint, tint); gl.uniform1f(L.uAlpha, alpha); gl.uniform1f(L.uMode, mode);
      gl.cullFace(cullFront ? gl.FRONT : gl.BACK);
      gl.drawArrays(gl.TRIANGLES, 0, b.n);
    };

    const frame = (ms) => {
      raf = 0;
      if (!visible || document.hidden) return;
      const t = ms / 1000;
      mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const proj = mat.persp(0.62, w / h, 0.1, 40);
      const view = mat.mul(mat.trans(0, -0.1, -eye[2]), mat.mul(mat.rotX(my * 0.18), mat.rotY(mx * 0.3)));
      const vp = mat.mul(proj, view);
      const bob = Math.sin(t * 0.9) * 0.12;
      const model = mat.mul(mat.trans(0, bob, 0), mat.mul(mat.rotY(t * 0.45), mat.mul(mat.rotZ(Math.sin(t * 0.5) * 0.08), mat.scale(1))));
      gl.useProgram(prog); gl.uniform1f(L.uTime, t);
      // cincin di belakang, kristal (sisi belakang lalu depan), cincin di depan
      const r1 = mat.mul(mat.rotX(1.25), mat.rotZ(t * 0.35)), r2 = mat.mul(mat.rotX(-0.9), mat.rotY(t * -0.22));
      draw("ring", r1, vp, [0.36, 0.88, 1], 0.95, 1, false);
      draw("ring2", r2, vp, [0.62, 0.52, 1], 0.8, 1, false);
      draw("crystal", model, vp, [0, 0, 0], 0.5, 0, true);
      draw("crystal", model, vp, [0, 0, 0], 0.72, 0, false);
      // partikel
      gl.useProgram(pprog); gl.uniformMatrix4fv(PL.uMVP, false, new Float32Array(mat.mul(vp, mat.rotY(t * 0.08))));
      gl.uniform1f(PL.uSize, 3.2 * Math.min(devicePixelRatio || 1, 2)); gl.uniform1f(PL.uTime, t);
      gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.enableVertexAttribArray(PL.aPos); gl.vertexAttribPointer(PL.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, 160);
      gl.disableVertexAttribArray(L.aNor); gl.disableVertexAttribArray(L.aId);
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    const start = () => { if (!raf) raf = requestAnimationFrame(frame); };
    new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) start(); }, { threshold: 0.01 }).observe(canvas);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) start(); });
    start();
    if (reduce) { setTimeout(() => requestAnimationFrame(frame), 50); }
  }

  function initCrystals() {
    for (const c of document.querySelectorAll("canvas[data-crystal]")) {
      try { mountCrystal(c); c.parentElement?.classList.add("gl-on"); }
      catch { c.parentElement?.classList.add("gl-off"); c.remove(); }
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
