/*
 * Skye FX: lingkungan luar angkasa 3D (WebGL2 murni, tanpa library).
 *  - Latar fixed: nebula ungu-biru animasi, ribuan bintang berkedip, debu kosmik, parallax kursor.
 *  - Adegan <canvas data-earth="hero|compact|mini">: Bumi prosedural berputar (benua, laut, awan terpisah, atmosfer,
 *    lampu kota malam), asteroid berbatu yang mengorbit dan berputar sendiri, cincin kaca, dan logo S metalik ungu 3D.
 *  - [data-tilt] dan [data-reveal] tetap didukung.
 * Menghormati prefers-reduced-motion (satu frame diam), berhenti saat tab/elemen tidak terlihat,
 * kualitas diturunkan di ponsel/tablet, dan jatuh ke gambar logo 2D bila WebGL2 tidak tersedia.
 */
(() => {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = () => matchMedia("(max-width: 760px)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const lowPower = () => small() || coarse;

  /* ---------- matriks (kolom-utama) ---------- */
  const M = {
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
    mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
    rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
    rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
    rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
    trans(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; },
    scale(x, y = x, z = x) { return [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]; },
    chain(...m) { return m.reduce((a, b) => M.mul(a, b)); },
  };
  const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

  /* ---------- noise CPU (untuk bentuk asteroid) ---------- */
  const hash3 = (x, y, z) => { let n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
  function vnoise(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), u), L(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), u), v),
      L(L(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), u), L(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), u), v), w);
  }
  const fbmCpu = (x, y, z, o = 4) => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x, y, z); x = x * 2.03 + 1.7; y = y * 2.03 + 9.2; z = z * 2.03 + 3.1; a *= 0.5; } return s; };
  let rs = 1337; const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };

  /* ---------- geometri ---------- */
  function sphereGeo(lat, lon) {
    const pos = [], idx = [];
    for (let i = 0; i <= lat; i++) { const v = i / lat * Math.PI; for (let j = 0; j <= lon; j++) { const u = j / lon * Math.PI * 2; pos.push(Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)); } }
    for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) { const a = i * (lon + 1) + j, b = a + lon + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    return { pos: new Float32Array(pos), nor: new Float32Array(pos), idx: new Uint32Array(idx) };
  }
  function icoGeo(level) {
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm3);
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let l = 0; l < level; l++) {
      const cache = new Map(), nf = [];
      const mid = (a, b) => { const k = a < b ? a + "_" + b : b + "_" + a; if (cache.has(k)) return cache.get(k); const m = norm3([(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2]); v.push(m); cache.set(k, v.length - 1); return v.length - 1; };
      for (const [a, b, c] of f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      f = nf;
    }
    return { v, f };
  }
  /** Asteroid: ikosfer dengan relief fbm + kawah, dinormalkan lembut. */
  function asteroidGeo(seed, sx, sy, sz) {
    const { v, f } = icoGeo(4);
    const P = v.map((p) => {
      const k = seed * 7.13;
      const lump = fbmCpu(p[0] * 1.1 + k, p[1] * 1.1, p[2] * 1.1, 3) - 0.5;
      const rough = fbmCpu(p[0] * 3.4 + k, p[1] * 3.4, p[2] * 3.4 + 5, 4) - 0.5;
      const ridge = 1 - Math.abs(fbmCpu(p[0] * 2.2 - k, p[1] * 2.2, p[2] * 2.2, 3) * 2 - 1);
      const crater = Math.pow(Math.max(0, vnoise(p[0] * 2.6 + k, p[1] * 2.6, p[2] * 2.6) - 0.68) * 3.2, 1.2);
      const r = 1 + lump * 0.75 + rough * 0.22 + ridge * 0.07 - crater * 0.12;
      return [p[0] * r * sx, p[1] * r * sy, p[2] * r * sz];
    });
    const N = P.map(() => [0, 0, 0]);
    for (const [a, b, c] of f) {
      const e1 = [P[b][0] - P[a][0], P[b][1] - P[a][1], P[b][2] - P[a][2]], e2 = [P[c][0] - P[a][0], P[c][1] - P[a][1], P[c][2] - P[a][2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      for (const i of [a, b, c]) { N[i][0] += n[0]; N[i][1] += n[1]; N[i][2] += n[2]; }
    }
    const pos = new Float32Array(P.length * 3), nor = new Float32Array(P.length * 3), idx = new Uint32Array(f.length * 3);
    P.forEach((p, i) => { const n = norm3(N[i]); pos.set(p, i * 3); nor.set(n, i * 3); });
    f.forEach((t, i) => idx.set(t, i * 3));
    return { pos, nor, idx };
  }
  function annulusGeo(inner, outer, seg) {
    const pos = [], idx = [];
    for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(c * inner, 0, s * inner, c * outer, 0, s * outer); }
    for (let j = 0; j < seg; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    return { pos: new Float32Array(pos), nor: new Float32Array(pos.length), idx: new Uint32Array(idx) };
  }

  /* Logo S Skye (poligon SVG, y ke bawah) diekstrusi dengan chamfer. */
  const LOGO = [[12, 8], [100, 8], [84, 30], [34, 30], [34, 44], [96, 44], [96, 112], [4, 112], [20, 90], [74, 90], [74, 66], [12, 66]];
  function earClip(poly) {
    const idx = poly.map((_, i) => i), tris = [], A = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 0;
    while (idx.length > 3 && guard++ < 500) {
      let cut = false;
      for (let i = 0; i < idx.length && !cut; i++) {
        const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
        if (A(poly[a], poly[b], poly[c]) <= 1e-9) continue;
        let ok = true;
        for (const k of idx) { if (k === a || k === b || k === c) continue; const p = poly[k]; if (A(poly[a], poly[b], p) >= 0 && A(poly[b], poly[c], p) >= 0 && A(poly[c], poly[a], p) >= 0) { ok = false; break; } }
        if (!ok) continue;
        tris.push([a, b, c]); idx.splice(i, 1); cut = true;
      }
      if (!cut) break;
    }
    if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
    return tris;
  }
  function logoGeo(depth = 0.2, bevel = 0.035) {
    const S = 1.3 / 104;
    let poly = LOGO.map(([x, y]) => [(x - 52) * S, -(y - 60) * S]);
    const area = poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + (p[0] * q[1] - q[0] * p[1]); }, 0);
    if (area < 0) poly = poly.reverse();
    const n = poly.length;
    const edgeN = poly.map((p, i) => { const q = poly[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); return [dy / l, -dx / l]; });
    const inset = poly.map((p, i) => {
      const a = edgeN[(i + n - 1) % n], b = edgeN[i], k = bevel / (1 + a[0] * b[0] + a[1] * b[1]);
      return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k];
    });
    const tris = earClip(inset), pos = [], nor = [];
    const push = (p, nn) => { pos.push(...p); nor.push(...nn); };
    const zf = depth - bevel;
    const tri = (a, b, c, nn, mirror) => { if (mirror) { const m = (v) => [v[0], v[1], -v[2]], mn = [nn[0], nn[1], -nn[2]]; push(m(a), mn); push(m(c), mn); push(m(b), mn); } else { push(a, nn); push(b, nn); push(c, nn); } };
    const quad = (a, b, c, d, nn, mirror) => { tri(a, b, c, nn, mirror); tri(a, c, d, nn, mirror); };
    for (const t of tris) { tri([inset[t[0]][0], inset[t[0]][1], depth], [inset[t[1]][0], inset[t[1]][1], depth], [inset[t[2]][0], inset[t[2]][1], depth], [0, 0, 1], false); tri([inset[t[0]][0], inset[t[0]][1], depth], [inset[t[1]][0], inset[t[1]][1], depth], [inset[t[2]][0], inset[t[2]][1], depth], [0, 0, 1], true); }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, o = edgeN[i], P = poly[i], Q = poly[j], I = inset[i], J = inset[j];
      quad([P[0], P[1], -zf], [Q[0], Q[1], -zf], [Q[0], Q[1], zf], [P[0], P[1], zf], [o[0], o[1], 0], false);
      const c = norm3([o[0], o[1], 1]);
      quad([P[0], P[1], zf], [Q[0], Q[1], zf], [J[0], J[1], depth], [I[0], I[1], depth], c, false);
      quad([P[0], P[1], zf], [Q[0], Q[1], zf], [J[0], J[1], depth], [I[0], I[1], depth], c, true);
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: null, count: pos.length / 3 };
  }

  /* ---------- helper GL ---------- */
  function compile(gl, type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  function program(gl, vs, fs) {
    const p = gl.createProgram(); gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }
  function mesh(gl, g) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const buf = (data, loc) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); };
    buf(g.pos, 0); buf(g.nor, 1);
    let count = g.count;
    if (g.idx) { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW); count = g.idx.length; }
    gl.bindVertexArray(null);
    return { vao, count, indexed: !!g.idx, draw() { gl.bindVertexArray(vao); if (this.indexed) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0); else gl.drawArrays(gl.TRIANGLES, 0, count); } };
  }

  /* ---------- shader ---------- */
  const PRE = "#version 300 es\nprecision highp float;\nprecision highp int;\n";
  const NOISE = `
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p,int o){float a=.5,s=0.;for(int i=0;i<8;i++){if(i>=o)break;s+=a*vn(p);p=p*2.02+vec3(1.7,9.2,3.1);a*=.5;}return s;}
float eShadow(vec3 w,vec3 c,float r,vec3 L){vec3 q=w-c;float b=dot(q,L);float cc=dot(q,q)-r*r;float d=b*b-cc;return b<0.?smoothstep(0.,r*.12,d):0.;}
vec3 grade(vec3 c){c=c/(1.+c*.32);c=mix(c,c*vec3(.9,.85,1.12),.6);return pow(c,vec3(.94));}
`;
  const VS_OBJ = `${PRE}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
uniform mat4 uVP,uM; out vec3 vO,vN,vW;
void main(){vO=aP;vec4 w=uM*vec4(aP,1.);vW=w.xyz;vN=mat3(uM)*aN;gl_Position=uVP*w;}`;

  const FS_EARTH = `${PRE}${NOISE}
uniform vec3 uSun,uCam;uniform int uOct;
in vec3 vO,vN,vW;out vec4 o;
void main(){
 vec3 p=normalize(vO),N=normalize(vN),L=normalize(uSun),V=normalize(uCam-vW);
 float h=fbm(p*2.0+vec3(4.1,1.3,2.2),uOct);
 float coast=smoothstep(.505,.525,h);
 float el=clamp((h-.52)/.26,0.,1.);
 float lat=abs(p.y);
 float m=fbm(p*3.3+vec3(9.,2.,5.),max(uOct-2,2));
 float jag=fbm(p*7.,3)-.5;
 float ice=smoothstep(.80,.9,lat+jag*.2);
 vec3 oc=mix(vec3(.02,.09,.30),vec3(.08,.38,.72),smoothstep(.34,.51,h));
 vec3 ld=mix(vec3(.05,.19,.06),vec3(.20,.33,.11),smoothstep(.35,.7,m));
 ld=mix(ld,vec3(.60,.48,.28),smoothstep(.52,.70,1.-m)*(1.-smoothstep(.28,.55,lat))*smoothstep(.04,.2,lat));
 ld=mix(ld,vec3(.33,.29,.28),smoothstep(.32,.78,el));
 ld*=.8+.4*vn(p*38.);
 vec3 alb=mix(oc,ld,coast);
 alb=mix(alb,vec3(.9,.94,1.),clamp(ice+smoothstep(.72,.95,el)*coast*.7,0.,1.));
 float ndl=dot(N,L),dif=max(ndl,0.),day=smoothstep(-.12,.3,ndl);
 vec3 col=alb*(dif*vec3(1.,.95,.9)*1.9+vec3(.02,.025,.08));
 vec3 H=normalize(L+V);
 float wet=(1.-coast)*(1.-ice);
 col+=vec3(1.,.92,.98)*pow(max(dot(N,H),0.),220.)*wet*step(0.,ndl)*.8;
 float fr=pow(1.-max(dot(N,V),0.),4.);
 col+=vec3(.22,.32,.95)*fr*.55*wet*day;
 float pop=smoothstep(.5,.64,fbm(p*5.+vec3(7.),3))*coast*(1.-ice);
 float city=step(.80,vn(p*85.))*pop+step(.92,vn(p*42.))*pop*.5;
 col+=vec3(1.,.78,.52)*city*(1.-day)*1.5;
 col+=vec3(.55,.2,.8)*exp(-pow(ndl*4.2,2.))*.25;
 float rim=pow(1.-max(dot(N,V),0.),2.7);
 col+=mix(vec3(.24,.4,1.),vec3(.64,.34,1.),.55)*rim*(.12+1.0*day);
 o=vec4(grade(col),1.);
}`;
  const FS_CLOUD = `${PRE}${NOISE}
uniform vec3 uSun;uniform float uT;uniform int uOct;
in vec3 vO,vN,vW;out vec4 o;
void main(){
 vec3 p=normalize(vO),N=normalize(vN),L=normalize(uSun);
 vec3 q=p*2.5+vec3(uT*.012,0.,uT*.006);
 float c=fbm(q+fbm(q*.8,3)*.6,uOct);
 c=smoothstep(.56,.8,c)*(.65+.35*vn(p*16.));
 float ndl=dot(N,L);
 float day=smoothstep(-.18,.25,ndl);
 vec3 col=vec3(1.,.98,1.)*(max(ndl,0.)*2.+.05)+vec3(.55,.25,.8)*exp(-pow(ndl*4.,2.))*.2;
 col=mix(vec3(.02,.025,.07),col,day);
 float a=c*(.28+.62*day);
 o=vec4(grade(col)*a,a);
}`;
  const VS_HALO = `${PRE}
layout(location=0) in vec3 aP;uniform mat4 uVP,uM;out vec3 vW;
void main(){vec4 w=uM*vec4(aP,1.);vW=w.xyz;gl_Position=uVP*w;}`;
  const FS_HALO = `${PRE}${NOISE}
uniform vec3 uCam,uC,uSun;uniform float uR,uT;in vec3 vW;out vec4 o;
void main(){
 vec3 rd=normalize(vW-uCam),oc=uCam-uC;float t=-dot(oc,rd);vec3 q=oc+rd*max(t,0.);float d=length(q)/uR;
 if(d<1.){discard;}
 float g=exp(-(d-1.)*15.)*1.15+exp(-(d-1.)*4.2)*.3;
 float s=smoothstep(-.55,.75,dot(q/(d*uR),normalize(uSun)));
 g*=.12+.88*s;
 vec3 c=mix(vec3(.26,.40,1.),vec3(.68,.36,1.),smoothstep(0.,.35,d-1.));
 c*=g;o=vec4(c,max(c.r,max(c.g,c.b)));
}`;
  const FS_RING = `${PRE}${NOISE}
uniform vec3 uSun,uCam,uC;uniform float uR,uT,uIn,uOut;
in vec3 vO,vN,vW;out vec4 o;
void main(){
 float r=length(vO.xz),mid=(uIn+uOut)*.5,w=(uOut-uIn)*.5;
 float x=(r-mid)/w;
 float core=exp(-x*x*22.),soft=exp(-x*x*3.2)*.22;
 float ang=atan(vO.z,vO.x);
 float sweep=.35+.65*pow(.5+.5*sin(ang-uT*.55),3.);
 float sh=eShadow(vW,uC,uR,normalize(uSun));
 vec3 base=mix(vec3(.42,.28,.95),vec3(.86,.8,1.),core);
 float a=(core*.95+soft)*(.45+.55*sweep)*(1.-sh*.8);
 o=vec4(grade(base*(.6+1.1*sweep))*a,a);
}`;
  const FS_AST = `${PRE}${NOISE}
uniform vec3 uSun,uCam,uC;uniform float uR,uSeed;
in vec3 vO,vN,vW;out vec4 o;
void main(){
 vec3 N=normalize(vN),L=normalize(uSun),V=normalize(uCam-vW);
 float hgt=fbm(vO*2.6+uSeed,4);
 vec3 dpx=dFdx(vW),dpy=dFdy(vW);float hx=dFdx(hgt),hy=dFdy(hgt);
 vec3 r1=cross(dpy,N),r2=cross(N,dpx);float det=dot(dpx,r1);
 vec3 grad=sign(det)*(hx*r1+hy*r2);N=normalize(abs(det)*N-grad*.12);
 float tone=fbm(vO*2.5+uSeed*2.,3);
 vec3 alb=mix(vec3(.17,.15,.19),vec3(.44,.40,.46),smoothstep(.3,.7,tone))*(.7+.5*hgt);
 alb=mix(alb,vec3(.30,.22,.38),.25);
 float ndl=max(dot(N,L),0.);
 float sh=eShadow(vW,uC,uR,L);
 vec3 toE=normalize(uC-vW);
 float fill=max(dot(N,toE),0.);
 vec3 col=alb*(ndl*(1.-sh*.93)*vec3(1.,.93,.88)*2.2+vec3(.022,.02,.05)+fill*vec3(.10,.08,.26));
 float rim=pow(1.-max(dot(N,V),0.),3.);
 col+=vec3(.35,.22,.8)*rim*.22*(.3+ndl);
 col+=vec3(1.,.95,.9)*pow(max(dot(N,normalize(L+V)),0.),40.)*.12*ndl;
 o=vec4(grade(col),1.);
}`;
  const FS_LOGO = `${PRE}${NOISE}
uniform vec3 uSun,uCam;uniform float uBack,uT;
in vec3 vO,vN,vW;out vec4 o;
void main(){
 vec3 N=normalize(vN),L=normalize(uSun),V=normalize(uCam-vW);
 if(uBack>.5)N=-N;
 float nv=max(dot(N,V),0.);
 float f=pow(1.-nv,2.4);
 vec3 R=reflect(-V,N);
 float env=smoothstep(-.4,1.,R.y*.7+R.x*.3);
 vec3 base=mix(vec3(.14,.06,.38),vec3(.70,.55,1.),env);
 float band=pow(max(dot(R,normalize(vec3(-.5,.7,.6))),0.),5.)*.9+pow(max(dot(R,normalize(vec3(.8,.1,.4))),0.),8.)*.5;
 float ndl=max(dot(N,L),0.);
 vec3 col=base*(.75+.7*ndl)+vec3(.8,.7,1.)*band*.55;
 col+=vec3(.55,.32,1.)*f*1.25;
 float spec=pow(max(dot(reflect(-L,N),V),0.),64.);
 col+=vec3(1.)*spec*.9;
 float sweep=pow(.5+.5*sin(vO.x*4.+vO.y*3.-uT*.9),12.)*.35*(1.-abs(N.z)*.5);
 col+=vec3(.75,.65,1.)*sweep;
 float a=clamp(.34+f*.62+spec+band*.18+abs(N.z)*.16,0.,.96);
 if(uBack>.5){a*=.5;col*=.6;}
 o=vec4(grade(col)*a,a);
}`;
  const FS_GLOW = `${PRE}
in vec2 vUv;uniform vec3 uCol;uniform float uA;out vec4 o;
void main(){float d=length(vUv-.5)*2.;float g=pow(max(1.-d,0.),2.4)*uA;o=vec4(uCol*g,g);}`;
  const VS_QUAD = `${PRE}
layout(location=0) in vec3 aP;uniform mat4 uVP,uM;out vec2 vUv;
void main(){vUv=aP.xy*.5+.5;gl_Position=uVP*uM*vec4(aP,1.);}`;

  /* ---------- adegan Bumi ---------- */
  const PH = 4;
  const VARIANTS = {
    hero: { cam: 6.6, er: 1.38, tx: 1.25, ty: -0.12, asteroids: 9, ring: true, logo: true, tilt: 0.36 },
    compact: { cam: 6.2, er: 1.28, tx: 0, ty: 0, asteroids: 5, ring: true, logo: true, tilt: 0.36 },
    mini: { cam: 6.2, er: 1.28, tx: 0, ty: 0, asteroids: 3, ring: true, logo: true, tilt: 0.36 },
  };
  const FOV = 32 * Math.PI / 180;

  function mountEarth(canvas) {
    const kind = canvas.dataset.earth || (canvas.hasAttribute("data-crystal") ? "compact" : "hero");
    const cfg = { ...(VARIANTS[kind] || VARIANTS.compact) };
    const lp = lowPower();
    if (lp) cfg.asteroids = Math.min(cfg.asteroids, kind === "hero" ? 5 : 3);
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: !lp, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 tidak tersedia");

    const oct = lp ? 4 : 6;
    const progEarth = program(gl, VS_OBJ, FS_EARTH), progCloud = program(gl, VS_OBJ, FS_CLOUD), progHalo = program(gl, VS_HALO, FS_HALO);
    const progRing = program(gl, VS_OBJ, FS_RING), progAst = program(gl, VS_OBJ, FS_AST), progLogo = program(gl, VS_OBJ, FS_LOGO), progGlow = program(gl, VS_QUAD, FS_GLOW);
    const sphere = mesh(gl, sphereGeo(lp ? 48 : 96, lp ? 96 : 192));
    const haloSphere = mesh(gl, sphereGeo(32, 64));
    const ring = mesh(gl, annulusGeo(1.4, 1.64, 192));
    const logo = mesh(gl, logoGeo());
    const quad = mesh(gl, { pos: new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), nor: new Float32Array(18), idx: null, count: 6 });

    rs = 4242;
    const ast = [];
    const specs = [
      { r: 2.35, s: 0.17, sp: 0.060, inc: 0.45, node: 0.6, ph: 0.2 },
      { r: 1.95, s: 0.07, sp: 0.095, inc: -0.30, node: 2.2, ph: 2.0 },
      { r: 3.05, s: 0.26, sp: 0.032, inc: 0.20, node: 4.1, ph: 4.4 },
      { r: 2.7, s: 0.05, sp: 0.080, inc: 0.62, node: 5.2, ph: 1.1 },
      { r: 3.6, s: 0.12, sp: 0.045, inc: -0.5, node: 1.2, ph: 3.3 },
      { r: 1.75, s: 0.04, sp: 0.120, inc: 0.15, node: 3.4, ph: 5.2 },
      { r: 2.2, s: 0.09, sp: 0.070, inc: -0.7, node: 0.1, ph: 3.9 },
      { r: 3.3, s: 0.045, sp: 0.055, inc: 0.9, node: 2.9, ph: 0.9 },
      { r: 2.9, s: 0.14, sp: 0.040, inc: -0.15, node: 5.8, ph: 2.7 },
    ];
    for (let i = 0; i < cfg.asteroids; i++) {
      const sp = specs[i % specs.length];
      const g = asteroidGeo(i + 1, 0.8 + rnd() * 0.5, 0.7 + rnd() * 0.5, 0.8 + rnd() * 0.5);
      ast.push({ ...sp, mesh: mesh(gl, g), seed: i * 3.7 + 1, axis: norm3([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), spin: 0.12 + rnd() * 0.35, bob: rnd() * 6 });
    }

    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    const SUN = norm3([-0.8, 0.42, 0.5]);
    const mouse = { x: 0, y: 0 };
    let w = 1, h = 1, dpr = 1, visible = true, firstDone = false;

    const fit = () => {
      dpr = Math.min(window.devicePixelRatio || 1, lp ? 1.25 : 1.75);
      w = Math.max(2, Math.round(canvas.clientWidth * dpr)); h = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    };
    const setU = (pr, u) => {
      for (const k in u) {
        const loc = pr.u[k]; if (loc == null) continue; const v = u[k];
        if (Array.isArray(v) && v.length === 16) gl.uniformMatrix4fv(loc, false, v);
        else if (Array.isArray(v)) { if (v.length === 3) gl.uniform3fv(loc, v); else if (v.length === 2) gl.uniform2fv(loc, v); }
        else if (k === "uOct") gl.uniform1i(loc, v); else gl.uniform1f(loc, v);
      }
    };

    function draw(t, m) {
      fit();
      mouse.x += (m.x - mouse.x) * 0.06; mouse.y += (m.y - mouse.y) * 0.06;
      const aspect = w / h;
      const ex = cfg.er * 1.45 + Math.abs(cfg.tx) * cfg.er * 0.5;
      const camZ = Math.max(cfg.cam, ex / (Math.tan(FOV / 2) * aspect) + 0.6);
      const VP = M.mul(M.persp(FOV, aspect, 0.5, 60), M.trans(0, 0, -camZ));
      const cam = [0, 0, camZ];
      const sway = reduce ? 0 : Math.sin(t * 0.11) * 0.04;
      const R = M.chain(M.trans(cfg.tx * cfg.er * 0.6 * Math.min(1, aspect / 1.2), cfg.ty * cfg.er, 0), M.rotY(mouse.x * 0.1 + sway), M.rotX(-mouse.y * 0.07), M.scale(cfg.er));
      const center = [R[12], R[13], R[14]];

      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);

      const common = { uVP: VP, uSun: SUN, uCam: cam, uC: center, uR: cfg.er, uT: t, uOct: oct };
      const earthM = M.chain(R, M.rotZ(-0.41), M.rotY(t * 0.085 + PH));
      gl.useProgram(progEarth.p); setU(progEarth, { ...common, uM: earthM }); sphere.draw();

      for (const a of ast) {
        const ang = a.ph + t * a.sp, bob = Math.sin(t * 0.4 + a.bob) * 0.04;
        const orbit = M.chain(M.rotY(a.node), M.rotX(a.inc), M.trans(Math.cos(ang) * a.r, bob, Math.sin(ang) * a.r * 0.92));
        const spin = M.chain(rotAxis(a.axis, t * a.spin + a.bob), M.scale(a.s * 1.8));
        gl.useProgram(progAst.p); setU(progAst, { ...common, uM: M.chain(R, orbit, spin), uSeed: a.seed }); a.mesh.draw();
      }

      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const cloudM = M.chain(R, M.rotZ(-0.41), M.rotY(t * 0.11 + 0.7), M.scale(1.012));
      gl.useProgram(progCloud.p); setU(progCloud, { ...common, uM: cloudM }); sphere.draw();

      if (cfg.ring) {
        gl.disable(gl.CULL_FACE);
        const ringM = M.chain(R, M.rotZ(0.5), M.rotX(1.0), M.rotY(t * 0.05));
        gl.useProgram(progRing.p); setU(progRing, { ...common, uM: ringM, uIn: 1.4, uOut: 1.64 }); ring.draw();
        gl.enable(gl.CULL_FACE);
      }

      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(progHalo.p); setU(progHalo, { ...common, uM: M.mul(R, M.scale(1.45)) }); haloSphere.draw();

      if (cfg.logo) {
        const fl = Math.sin(t * 0.7) * 0.05;
        const place = M.chain(R, M.trans(0.1, 0.02 + fl, 1.32), M.rotX(-0.2 + Math.sin(t * 0.4) * 0.04), M.rotY(0.38 + Math.sin(t * 0.33) * 0.5), M.rotZ(0.04 + Math.sin(t * 0.5) * 0.03), M.scale(0.6));
        gl.disable(gl.CULL_FACE);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(progGlow.p);
        setU(progGlow, { uVP: VP, uM: M.chain(R, M.trans(0.12, 0.02 + fl, 1.2), M.scale(1.1)), uCol: [0.42, 0.22, 1.0], uA: 0.45 }); quad.draw();
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.CULL_FACE);
        gl.useProgram(progLogo.p);
        gl.cullFace(gl.FRONT); setU(progLogo, { ...common, uM: place, uBack: 1 }); logo.draw();
        gl.cullFace(gl.BACK); setU(progLogo, { ...common, uM: place, uBack: 0 }); logo.draw();
      }
      firstDone = true;
    }

    const api = { canvas, draw, kind, isVisible: () => visible, set visible(v) { visible = v; }, get visible() { return visible; } };
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); api.lost = true; fallback(canvas); });
    return api;
  }

  function rotAxis(a, ang) {
    const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c, [x, y, z] = a;
    return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1];
  }
  function fallback(canvas) { const p = canvas.parentElement; if (p) { p.classList.remove("gl-on"); p.classList.add("gl-off"); } canvas.remove(); }

  /* ---------- latar angkasa ---------- */
  const VS_FS = `${PRE}
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
  const FS_NEB = `${PRE}
uniform vec2 uRes,uM;uniform float uT;out vec4 o;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float f2(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=p*2.03+vec2(17.1,3.7);a*=.5;}return s;}
void main(){
 vec2 uv=gl_FragCoord.xy/uRes;vec2 p=(uv-.5)*vec2(uRes.x/uRes.y,1.)*1.7+uM*vec2(.05,-.035);
 float t=uT*.010;
 vec2 q=vec2(f2(p+vec2(0.,t)),f2(p+vec2(5.2,1.3)-t));
 vec2 r=vec2(f2(p+3.*q+vec2(1.7,9.2)+t*.7),f2(p+3.*q+vec2(8.3,2.8)-t*.5));
 float n=f2(p+3.*r);
 float a=smoothstep(.36,.86,n);
 vec3 col=vec3(.012,.008,.03);
 col+=mix(vec3(.10,.03,.26),vec3(.40,.17,.84),clamp(r.x*1.5,0.,1.))*a*.9;
 col+=vec3(.03,.11,.36)*smoothstep(.45,.92,f2(p*1.3-q*2.+4.))*.8*(1.-a*.4);
 float mask=smoothstep(.12,.7,f2(p*.55+vec2(2.,7.)));
 col*=.28+1.0*mask;
 float vg=1.-.6*dot(uv-.5,uv-.5)*2.2;
 col*=clamp(vg,0.,1.);
 o=vec4(col,1.);
}`;
  const VS_PT = `${PRE}
layout(location=0) in vec4 a;
uniform vec2 uM;uniform float uT,uDpr,uMode;out vec3 vC;out float vB;
void main(){
 vec2 p=a.xy+uM*(.008+a.z*.03)*vec2(1.,-1.);
 float tw=.62+.38*sin(uT*(.7+a.w*2.4)+a.w*57.);
 if(uMode>.5){p.y=mod(p.y+1.+uT*(.003+a.z*.009),2.)-1.;p.x+=sin(uT*.07+a.w*6.28)*.012;vB=.10+.16*a.z;gl_PointSize=uDpr*(8.+26.*a.z);vC=mix(vec3(.45,.25,1.),vec3(.25,.45,1.),a.w);}
 else{vB=(.3+.7*a.z)*tw;gl_PointSize=uDpr*(.9+2.1*a.z*a.z);vC=mix(vec3(.72,.8,1.),vec3(1.,.9,.86),step(.82,a.w))*(1.-.0);if(a.w>.55&&a.w<.7)vC=vec3(.7,.55,1.);}
 gl_Position=vec4(p,0.,1.);
}`;
  const FS_PT = `${PRE}
in vec3 vC;in float vB;uniform float uMode;out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*2.;float s=max(1.-d,0.);s=uMode>.5?s*s:pow(s,1.8);o=vec4(vC*vB*s*(uMode>.5?1.:1.6),s*vB);}`;

  function mountSpace() {
    if (document.querySelector(".space-nebula")) return null;
    const mk = (cls) => { const c = document.createElement("canvas"); c.className = cls; c.setAttribute("aria-hidden", "true"); document.body.prepend(c); return c; };
    const cn = mk("space-nebula"), cs = mk("space-stars");
    const gn = cn.getContext("webgl2", { alpha: false, antialias: false }), gs = cs.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gn || !gs) { cn.remove(); cs.remove(); return null; }
    const neb = program(gn, VS_FS, FS_NEB), pts = program(gs, VS_PT, FS_PT);
    const lp = lowPower();
    const build = (n) => { const a = new Float32Array(n * 4); rs = 99 + n; for (let i = 0; i < n; i++) { a[i * 4] = rnd() * 2 - 1; a[i * 4 + 1] = rnd() * 2 - 1; a[i * 4 + 2] = Math.pow(rnd(), 1.6); a[i * 4 + 3] = rnd(); } return a; };
    const mkBuf = (data) => { const vao = gs.createVertexArray(); gs.bindVertexArray(vao); const b = gs.createBuffer(); gs.bindBuffer(gs.ARRAY_BUFFER, b); gs.bufferData(gs.ARRAY_BUFFER, data, gs.STATIC_DRAW); gs.enableVertexAttribArray(0); gs.vertexAttribPointer(0, 4, gs.FLOAT, false, 0, 0); gs.bindVertexArray(null); return { vao, n: data.length / 4 }; };
    const stars = mkBuf(build(lp ? 1500 : 3600)), dust = mkBuf(build(lp ? 36 : 90));
    const vaoN = gn.createVertexArray();
    let nebScale = lp ? 0.4 : 0.5;
    const size = () => {
      const W = innerWidth, H = innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nw = Math.max(2, Math.round(W * nebScale)), nh = Math.max(2, Math.round(H * nebScale));
      if (cn.width !== nw || cn.height !== nh) { cn.width = nw; cn.height = nh; }
      const sw = Math.round(W * dpr), sh = Math.round(H * dpr);
      if (cs.width !== sw || cs.height !== sh) { cs.width = sw; cs.height = sh; }
      return dpr;
    };
    let last = 0;
    function draw(t, m) {
      const dpr = size();
      if (t - last >= (lp ? 1 / 24 : 1 / 40) || reduce) {
        last = t;
        gn.viewport(0, 0, cn.width, cn.height); gn.useProgram(neb.p); gn.bindVertexArray(vaoN);
        gn.uniform2f(neb.u.uRes, cn.width, cn.height); gn.uniform2f(neb.u.uM, m.x, m.y); gn.uniform1f(neb.u.uT, t); gn.drawArrays(gl3(gn), 0, 3);
      }
      gs.viewport(0, 0, cs.width, cs.height); gs.clearColor(0, 0, 0, 0); gs.clear(gs.COLOR_BUFFER_BIT);
      gs.enable(gs.BLEND); gs.blendFunc(gs.ONE, gs.ONE); gs.useProgram(pts.p);
      gs.uniform2f(pts.u.uM, m.x, m.y); gs.uniform1f(pts.u.uT, t); gs.uniform1f(pts.u.uDpr, dpr);
      gs.uniform1f(pts.u.uMode, 1); gs.bindVertexArray(dust.vao); gs.drawArrays(gs.POINTS, 0, dust.n);
      gs.uniform1f(pts.u.uMode, 0); gs.bindVertexArray(stars.vao); gs.drawArrays(gs.POINTS, 0, stars.n);
    }
    const gl3 = (g) => g.TRIANGLES;
    document.documentElement.classList.add("space-on");
    return { draw, always: true, canvas: cs };
  }

  /* ---------- loop bersama ---------- */
  const scenes = [], mouse = { x: 0, y: 0 }, target = { x: 0, y: 0 };
  let raf = 0, t0 = performance.now(), frame = 0;
  addEventListener("pointermove", (e) => { target.x = (e.clientX / innerWidth) * 2 - 1; target.y = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  function tick(now) {
    raf = 0;
    if (document.hidden) return;
    frame++;
    const t = reduce ? 9 : (now - t0) / 1000;
    mouse.x += (target.x - mouse.x) * 0.05; mouse.y += (target.y - mouse.y) * 0.05;
    const skip = lowPower() && frame % 2;
    if (!skip) for (const s of scenes) { if (s.lost) continue; if (s.always || s.visible) { try { s.draw(t, mouse); } catch (e) { s.lost = true; console.warn("[fx]", e.message); } } }
    if (!reduce) raf = requestAnimationFrame(tick);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });
  addEventListener("resize", () => { if (reduce) kick(); });

  function initScenes() {
    try { const sp = mountSpace(); if (sp) scenes.push(sp); } catch (e) { console.warn("[fx] latar:", e.message); document.querySelectorAll(".space-nebula,.space-stars").forEach((n) => n.remove()); }
    for (const c of document.querySelectorAll("canvas[data-earth], canvas[data-crystal]")) {
      try {
        const s = mountEarth(c); s.visible = true; scenes.push(s); c.parentElement?.classList.add("gl-on");
        new IntersectionObserver((es) => { s.visible = es[0].isIntersecting; if (s.visible) kick(); }, { threshold: 0.01 }).observe(c);
      } catch (e) { console.warn("[fx]", e.message); fallback(c); }
    }
    kick();
    if (reduce) setTimeout(kick, 120);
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

  const boot = () => { initScenes(); initTilt(); initReveal(); window.__skyeFx = { scenes }; };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
