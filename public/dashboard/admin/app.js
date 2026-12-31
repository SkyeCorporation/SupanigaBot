(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const state = { online: false, paused: false, filter: "all", logs: [], cpuHistory: [], es: null, overview: null };

  function ensureDashboardNotice() {
    let notice = $("#dashboardNotice");
    const app = $("#app");
    if (!notice && app) {
      notice = document.createElement("div");
      notice.id = "dashboardNotice";
      notice.className = "dashboard-notice";
      notice.setAttribute("role", "status");
      notice.hidden = true;
      app.prepend(notice);
    }
    return notice;
  }
  ensureDashboardNotice();

  function showDashboardError(message) {
    const notice = ensureDashboardNotice();
    if (!notice) return;
    notice.hidden = false;
    notice.textContent = message;
  }

  window.addEventListener("error", (event) => {
    if (!$("#app")?.hidden) showDashboardError(`Dashboard mengalami error: ${event.message || "JavaScript error"}. Coba refresh; jika tetap terjadi, kirim pesan ini ke admin.`);
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (!$("#app")?.hidden) showDashboardError(`Dashboard gagal memuat data: ${event.reason?.message || event.reason || "permintaan gagal"}. Periksa koneksi server lalu refresh.`);
  });

  (function particles() {
    const c = $("#particles");
    if (!c) return;
    const ctx = c.getContext("2d");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w, h, dpr, pts = [];
    const mouse = { x: -9999, y: -9999 };
    function resize() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      w = c.width = innerWidth * dpr;
      h = c.height = innerHeight * dpr;
      const n = Math.round(Math.min(90, (innerWidth * innerHeight) / 16000));
      pts = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - .5) * .35 * dpr, vy: (Math.random() - .5) * .35 * dpr, r: (Math.random() * 1.6 + .6) * dpr }));
    }
    addEventListener("resize", resize);
    addEventListener("pointermove", (e) => { mouse.x = e.clientX * dpr; mouse.y = e.clientY * dpr; });
    resize();
    function frame() {
      ctx.clearRect(0, 0, w, h);
      const max = 130 * dpr;
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
        const dx = p.x - mouse.x, dy = p.y - mouse.y, dm = Math.hypot(dx, dy);
        if (dm > 0 && dm < 120 * dpr) { p.x += (dx / dm) * .8; p.y += (dy / dm) * .8; }
      }
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i], b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < max) {
            ctx.strokeStyle = `rgba(34,211,238,${.16 * (1 - d / max)})`;
            ctx.lineWidth = dpr * .8;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      for (const p of pts) {
        ctx.fillStyle = "rgba(143,123,255,.7)";
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      if (!reduce) requestAnimationFrame(frame);
    }
    frame();
  })();

  const fmtBytes = (b) => {
    if (!b && b !== 0) return "—";
    const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0;
    while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
    return `${b.toFixed(b >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
  };
  const fmtDur = (sec) => {
    sec = Math.floor(sec || 0);
    const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (d ? `${d}d ` : "") + `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ROLE_NAMES = ["Semua User", "Admin Grup", "Moderator Bot", "Admin Bot"];

  function toast(msg) {
    const t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function animateNumber(el, to) {
    if (!el) return;
    const from = Number(el.dataset.v || 0); el.dataset.v = to;
    if (from === to) { el.textContent = to.toLocaleString("id-ID"); return; }
    const start = performance.now(), dur = 700;
    const step = (t) => {
      const k = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(from + (to - from) * e).toLocaleString("id-ID");
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const TOKEN_KEY = "penguin_dashboard_token";
  function getStoredToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
  }
  function setStoredToken(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch { /* ignore */ }
  }

  async function api(url, opts = {}) {
    const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      headers["X-Dashboard-Token"] = token;
    }
    const res = await fetch(url, { credentials: "same-origin", ...opts, headers });
    const type = res.headers.get("content-type") || "";
    const data = type.includes("application/json") ? await res.json() : null;
    if (res.status === 401) setStoredToken("");
    return { ok: res.ok, status: res.status, data };
  }

  const clock = $("#clock");
  if (clock) setInterval(() => { clock.textContent = new Date().toLocaleTimeString("id-ID", { hour12: false }); }, 1000);

  function renderStatus(s) {
    if (!s) return;
    const pill = $("#statusPill"), label = pill?.querySelector("span");
    const card = document.querySelector(".qr-card");
    const img = $("#qrImg"), ok = $("#qrConnected"), loading = $("#qrLoading");
    if (!pill || !card || !img || !ok || !loading) return;
    pill.className = "pill"; img.hidden = true; ok.hidden = true; loading.hidden = true; card.classList.remove("is-connected");
    const frame = $("#qrFrame"); if (frame) frame.hidden = false;
    if (s.status === "connected") {
      pill.classList.add("ok"); if (label) label.textContent = "online"; card.classList.add("is-connected"); ok.hidden = false; if (frame) frame.hidden = true;
      $("#qrConnectedNumber").textContent = s.botNumber ? `+${s.botNumber}` : "terhubung";
      $("#qrTag").textContent = "connected"; $("#qrHelp").textContent = "Bot sudah tertaut ke WhatsApp. Logout sesi untuk menautkan nomor lain.";
      if (s.stats) { $("#waMsgs").textContent = (s.stats.messages || 0).toLocaleString("id-ID"); $("#waCmds").textContent = (s.stats.commands || 0).toLocaleString("id-ID"); }
      const up = $("#procUptime")?.textContent; if (up && up !== "—") $("#waUptime").textContent = up;
    } else if (s.status === "qr" && s.qr) {
      pill.classList.add("wait"); if (label) label.textContent = "menunggu scan"; img.src = s.qr; img.hidden = false;
      $("#qrTag").textContent = "scan me"; $("#qrHelp").textContent = "Buka WhatsApp → Perangkat tertaut → Tautkan perangkat, lalu scan QR ini.";
    } else {
      pill.classList.add(s.status === "disconnected" ? "bad" : "wait"); if (label) label.textContent = s.status === "disconnected" ? "terputus" : "menghubungkan"; loading.hidden = false;
      $("#qrTag").textContent = s.status || "connecting"; $("#qrHelp").textContent = "Menyiapkan koneksi WhatsApp…";
    }
    renderPairing(s);
    $("#botNumber").textContent = s.status === "connected" && s.botNumber ? `+${s.botNumber}` : "belum terhubung";
    if (s.stats) { animateNumber($("#sMessages"), s.stats.messages || 0); animateNumber($("#sCommands"), s.stats.commands || 0); }
  }
  /* ---------- WhatsApp: QR / Pairing Code ---------- */
  let waMethod = "qr", pairBusy = false, pairCancelled = false, lastPairing = null, pairNote = null, pairExpiry = 0;
  const pairText = { expired: "Kode kedaluwarsa. Buat kode baru.", closed: "Koneksi terputus sebelum kode dimasukkan. Buat kode baru.", cancelled: "Permintaan dibatalkan." };
  function setPairStatus(text, kind) { const el = $("#pairStatus"); if (!el) return; el.textContent = text || ""; el.className = `pair-status${kind ? ` ${kind}` : ""}`; }
  function applyMethod(connected) {
    const pair = waMethod === "pair" && !connected;
    document.querySelectorAll("#waMethod button").forEach((b) => { const on = b.dataset.method === waMethod; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    $("#pairPanel").hidden = !pair; $("#qrSteps").hidden = pair; $("#qrStage").hidden = pair;
    if (pair) { $("#qrFrame").hidden = true; $("#qrHelp").textContent = ""; }
  }
  function renderPairing(s) {
    if (!$("#pairPanel")) return;
    const connected = s.status === "connected";
    applyMethod(connected);
    const p = s.pairing, box = $("#pairCodeBox"), form = $("#pairForm");
    if (connected) { if (lastPairing) setPairStatus("Status: Connected", "ok"); lastPairing = null; pairNote = null; box.hidden = true; form.hidden = false; return; }
    if (p) {
      lastPairing = p; pairNote = null; pairExpiry = p.expiresAt;
      box.hidden = false; form.hidden = true;
      $("#pairCode").textContent = p.code.length === 8 ? `${p.code.slice(0, 4)}-${p.code.slice(4)}` : p.code;
      tickPairing();
    } else {
      box.hidden = true; form.hidden = false; pairExpiry = 0;
      if (lastPairing) {
        const ev = s.pairingEvent?.type;
        if (ev) pairNote = { text: pairText[ev] || pairText.closed, kind: ev === "cancelled" ? "" : "err" };
        else pairNote = { text: "Kode diterima. Menyambungkan ke WhatsApp...", kind: "ok" };
        lastPairing = null;
      }
      if (pairNote) setPairStatus(pairNote.text, pairNote.kind);
      else if (!pairBusy) setPairStatus(s.status === "qr" ? "Status: Siap. Masukkan nomor lalu buat kode." : s.status === "disconnected" ? "Status: Terputus. Menunggu sambung ulang..." : "Status: Menyiapkan koneksi...");
    }
    $("#pairBtn").disabled = pairBusy || s.status !== "qr";
  }
  function tickPairing() {
    if (!pairExpiry) return;
    const left = Math.max(0, Math.round((pairExpiry - Date.now()) / 1000));
    setPairStatus(`Status: Menunggu autentikasi... (${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")})`);
  }
  setInterval(tickPairing, 1000);
  document.querySelectorAll("#waMethod button").forEach((b) => b.addEventListener("click", () => { waMethod = b.dataset.method; renderStatus(state.overview?.status); }));
  $("#pairForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const phone = $("#pairPhone").value.trim();
    if (!phone) { setPairStatus("Masukkan nomor WhatsApp.", "err"); $("#pairPhone").focus(); return; }
    pairBusy = true; pairNote = null; $("#pairBtn").disabled = true; setPairStatus("Membuat kode pairing...");
    const r = await api("/api/wa/pairing", { method: "POST", body: JSON.stringify({ phone }) });
    pairBusy = false;
    if (!r.ok) { $("#pairBtn").disabled = false; setPairStatus(r.data?.error || `Gagal membuat kode (HTTP ${r.status}).`, "err"); return; }
    $("#pairPhone").value = "";
    const s = state.overview?.status || {}; renderStatus({ ...s, pairing: r.data.pairing });
  });
  $("#pairCancel")?.addEventListener("click", async () => { await api("/api/wa/pairing", { method: "DELETE" }); });
  $("#pairCopy")?.addEventListener("click", async () => {
    const code = ($("#pairCode").textContent || "").trim(); if (!/\w/.test(code) || code === "----") return;
    try { await navigator.clipboard.writeText(code); } catch { const t = document.createElement("textarea"); t.value = code; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch {} t.remove(); }
    toast("Kode pairing disalin");
  });
  setInterval(() => { const up = $("#procUptime")?.textContent; const t = $("#waUptime"); if (t && up && up !== "—") t.textContent = up; }, 5000);

  function setGauge(key, pct) {
    const g = document.querySelector(`.gauge[data-key="${key}"]`); if (!g) return;
    const v = Math.max(0, Math.min(100, pct || 0));
    const bar = g.querySelector(".g-bar"), label = g.querySelector("b");
    if (bar) bar.style.strokeDashoffset = String(314.16 * (1 - v / 100));
    if (label) label.textContent = `${v.toFixed(0)}%`;
    g.classList.toggle("hot", v >= 85);
  }

  function renderSystem(sys) {
    if (!sys) return;
    setGauge("cpu", sys.cpuUsage); setGauge("ram", (sys.memory.used / sys.memory.total) * 100); setGauge("disk", sys.disk ? sys.disk.used / sys.disk.total * 100 : 0);
    $("#hostName").textContent = sys.hostname || "—"; $("#procUptime").textContent = fmtDur(sys.uptime.process);
    const rows = [["OS", sys.os], ["Platform", `${sys.platform} / ${sys.arch}`], ["CPU", sys.cpuModel], ["Core", `${sys.cpuCores} core${sys.cpuSpeed ? ` @ ${(sys.cpuSpeed / 1000).toFixed(2)} GHz` : ""}`], ["RAM", `${fmtBytes(sys.memory.used)} / ${fmtBytes(sys.memory.total)}`], ["Disk", sys.disk ? `${fmtBytes(sys.disk.used)} / ${fmtBytes(sys.disk.total)}` : "—"], ["Proses (RSS)", fmtBytes(sys.process.rss)], ["Heap", `${fmtBytes(sys.process.heapUsed)} / ${fmtBytes(sys.process.heapTotal)}`], ["Load avg", (sys.loadavg || []).join("  ")], ["PID", sys.process.pid], ["Node.js", sys.node], ["Baileys", `v${sys.baileys}`], ["Uptime server", fmtDur(sys.uptime.system)], ["Uptime bot", fmtDur(sys.uptime.process)]];
    $("#specs").innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd title="${esc(v)}">${esc(v)}</dd></div>`).join("");
    state.cpuHistory.push(sys.cpuUsage); if (state.cpuHistory.length > 60) state.cpuHistory.shift(); drawSpark(); renderTicker(sys);
  }

  function drawSpark() {
    const c = $("#spark"); if (!c) return;
    const ctx = c.getContext("2d"), dpr = Math.min(devicePixelRatio || 1, 2), w = c.width = c.clientWidth * dpr, h = c.height = 60 * dpr, data = state.cpuHistory;
    if (data.length < 2) return;
    ctx.clearRect(0, 0, w, h); const step = w / 59;
    const pts = data.map((v, i) => [w - (data.length - 1 - i) * step, h - v / 100 * (h - 6 * dpr) - 3 * dpr]);
    const grad = ctx.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, "rgba(34,211,238,.35)"); grad.addColorStop(1, "rgba(34,211,238,0)");
    ctx.beginPath(); ctx.moveTo(pts[0][0], h); pts.forEach(([x,y]) => ctx.lineTo(x,y)); ctx.lineTo(pts.at(-1)[0],h); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath(); pts.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 2*dpr; ctx.stroke();
    ctx.fillStyle = "rgba(125,138,163,.8)"; ctx.font = `${10*dpr}px JetBrains Mono, monospace`; ctx.fillText("CPU · 2 menit terakhir",4*dpr,12*dpr);
  }

  function renderTicker(sys) {
    const s = state.overview?.status, items = [["SYSTEM", s?.status === "connected" ? "ONLINE" : "STANDBY"], ["NODE", sys.node], ["BAILEYS", `v${sys.baileys}`], ["CPU", `${sys.cpuUsage}%`], ["RAM", fmtBytes(sys.memory.used)], ["CORES", sys.cpuCores], ["ARCH", sys.arch], ["DB", "SQLITE"], ["EDITION", "PENGUIN 1.0.0 PRO"], ["DEV", "DEMIAN (LUXION)"]];
    const html = items.map(([k,v]) => `<span>${esc(k)} <b>${esc(v)}</b></span>`).join(""); $("#ticker").innerHTML = html + html;
  }

  function renderDatabase(db) {
    if (!db) return;
    animateNumber($("#sUsers"), db.users.total); animateNumber($("#sGroups"), db.groups.total);
    $("#dbUsers").textContent = db.users.total; $("#dbBanned").textContent = db.users.banned; $("#dbRegist").textContent = db.groups.regist; $("#dbGBanned").textContent = db.groups.banned;
    const rows = db.groupList || [];
    $("#groupRows").innerHTML = rows.length ? rows.map((g) => {
      const st = g.status.banned ? '<span class="st ban">banned</span>' : g.status.regist ? '<span class="st on">aktif</span>' : '<span class="st off">belum regist</span>';
      return `<tr><td>#${g.gid}</td><td title="${esc(g.groupName)}">${esc(g.groupName)}</td><td>${st}</td></tr>`;
    }).join("") : '<tr><td colspan="3" class="muted">Belum ada grup</td></tr>';
  }

  function renderCommands(list, prefix) {
    $("#cmdCount").textContent = `(${list.length})`;
    $("#cmdGrid").innerHTML = list.map((c) => `<div class="cmd"><div class="cmd-top"><span class="cmd-name">${esc(prefix)}${esc(c.name)}</span><span class="role role-${c.role}">R${c.role} · ${ROLE_NAMES[c.role] || "User"}</span></div><div class="cmd-desc">${esc(c.description || "—")}</div><div class="cmd-meta"><span class="meta-ico">CD ${c.cooldown}s</span><span class="meta-ico">${c.price ? Number(c.price).toLocaleString("id-ID") : "gratis"}</span>${c.aliases?.length ? `<span class="meta-ico">alias: ${esc(c.aliases.join(", "))}</span>` : ""}</div></div>`).join("");
  }

  function lineHtml(e) {
    const t = new Date(e.time).toLocaleTimeString("id-ID", { hour12: false });
    return `<div class="line" data-lv="${esc(e.level)}"><span class="t">${t}</span><span class="lv lv-${esc(e.level)}">${esc(e.level).toUpperCase()}</span><span>${esc(e.text)}</span></div>`;
  }

  function renderConsole() {
    const list = state.filter === "all" ? state.logs : state.logs.filter((l) => l.level === state.filter);
    $("#console").innerHTML = list.slice(-300).map(lineHtml).join("") + '<div class="line"><span class="caret"></span></div>';
    scrollConsole();
  }

  function pushLog(e) {
    state.logs.push(e); if (state.logs.length > 600) state.logs.shift(); if (state.paused || (state.filter !== "all" && state.filter !== e.level)) return;
    const box = $("#console"), caret = box.lastElementChild; if (caret) caret.insertAdjacentHTML("beforebegin", lineHtml(e)); while (box.children.length > 301) box.firstElementChild.remove(); scrollConsole();
  }

  function scrollConsole() { const b = $("#console"); if (b) b.scrollTop = b.scrollHeight; }
  $("#logFilter")?.addEventListener("change", (e) => { state.filter = e.target.value; renderConsole(); });
  $("#pauseBtn")?.addEventListener("click", (e) => { state.paused = !state.paused; e.target.textContent = state.paused ? "Lanjut" : "Jeda"; if (!state.paused) renderConsole(); });
  $("#clearBtn")?.addEventListener("click", () => { state.logs = []; renderConsole(); });

  async function loadOverview() {
    const r = await api("/api/overview");
    if (r.status === 401) { showLogin(); return false; }
    if (!r.ok || !r.data) throw new Error(`API /api/overview gagal (HTTP ${r.status || "tidak diketahui"})`);
    const o = state.overview = r.data; ensureDashboardNotice().hidden = true;
    $("#prefix").textContent = o.prefix; renderStatus(o.status); renderSystem(o.system); renderDatabase(o.database); renderCommands(o.commands, o.prefix); state.logs = o.logs || []; renderConsole();
    return true;
  }

  function connectStream() {
    state.es?.close(); const tok = getStoredToken(); const es = state.es = new EventSource(tok ? `/api/stream?token=${encodeURIComponent(tok)}` : "/api/stream");
    es.addEventListener("log", (ev) => pushLog(JSON.parse(ev.data)));
    es.addEventListener("status", (ev) => { const s = JSON.parse(ev.data); if (state.overview) state.overview.status = s; renderStatus(s); });
    es.addEventListener("system", (ev) => renderSystem(JSON.parse(ev.data)));
  }

  setInterval(async () => { if (!state.online || $("#app").hidden) return; try { const r = await api("/api/overview"); if (r.ok && r.data) { state.overview = r.data; renderDatabase(r.data.database); } } catch (error) { showDashboardError(`Gagal memperbarui dashboard: ${error.message}`); } }, 15000);

  function showLogin() { state.es?.close(); $("#app").hidden = true; $("#login").hidden = false; setTimeout(() => $("#password")?.focus(), 50); }
  function showApp() { $("#login").hidden = true; $("#app").hidden = false; const notice = ensureDashboardNotice(); notice.hidden = true; notice.textContent = "Memuat dashboard…"; window.dispatchEvent(new CustomEvent("penguin:ready")); loadOverview().then((loaded) => { if (loaded) { connectStream(); loadShellInfo(); } }).catch((error) => showDashboardError(`${error.message}. Dashboard tetap terbuka; periksa log server dan endpoint /api/overview.`)); }

  $("#loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault(); const btn = $("#loginBtn"), err = $("#loginError"); err.textContent = ""; btn.disabled = true;
    try {
      const r = await api("/api/login", { method: "POST", body: JSON.stringify({ password: $("#password").value }) });
      if (!r.data) { setOffline(true); err.textContent = "Server bot tidak terhubung. Pastikan bot berjalan (npm start)."; return; }
      setOffline(false);
      if (r.ok && r.data.ok) {
        if (r.data.token) setStoredToken(r.data.token);
        $("#password").value = "";
        showApp();
      } else {
        setStoredToken("");
        err.textContent = r.data?.error || "Sandi salah.";
        const card = document.querySelector(".login-card");
        card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
      }
    } catch { err.textContent = "Tidak bisa menghubungi server."; } finally { btn.disabled = false; }
  });

  window.addEventListener("penguin:unauthorized", () => showLogin());
  window.PenguinToast = toast;
  $("#logoutBtn")?.addEventListener("click", async () => { await api("/api/logout", { method: "POST" }); setStoredToken(""); showLogin(); });
  $("#waHealBtn")?.addEventListener("click", async () => { const b = (await api("/api/wa/backup")).data?.backup; const when = b?.at ? new Date(b.at).toLocaleString("id-ID") : null; if (!confirm(b ? `Pulihkan session dari cadangan sehat terakhir${when ? ` (${when})` : ""}? Bot menyambung ulang, nomor tetap tertaut, tidak perlu scan QR.` : "Belum ada cadangan sesi. Pulihkan dengan membersihkan file sesi enkripsi? Nomor tetap tertaut, tidak perlu scan QR.")) return; const r = await api("/api/wa/heal", { method: "POST" }); const d = r.data || {}; toast(r.ok ? (d.mode === "backup" ? "Session dikembalikan dari cadangan, menyambung ulang…" : `Session dipulihkan (${d.removed ?? 0} file dibersihkan), menyambung ulang…`) : "Gagal memulihkan session"); });
  $("#waLogoutBtn")?.addEventListener("click", async () => { if (!confirm("Logout sesi WhatsApp? Bot akan membuat QR Code baru.")) return; const r = await api("/api/wa/logout", { method: "POST" }); toast(r.ok ? "Sesi dihapus, menunggu QR baru…" : "Gagal logout sesi"); });
  $("#reloadBtn")?.addEventListener("click", async () => { const r = await api("/api/cmds/reload", { method: "POST" }); if (r.ok) { renderCommands(r.data.commands, state.overview?.prefix || "."); toast(`${r.data.total} command dimuat ulang`); } else toast("Gagal reload command"); });

  // ---------- Shell ----------
  const shellState = { history: [], index: -1, busy: false };
  function shellLine(html, cls = "") { const box = $("#shellOutput"); if (!box) return; box.insertAdjacentHTML("beforeend", `<div class="line ${cls}">${html}</div>`); while (box.children.length > 400) box.firstElementChild.remove(); box.scrollTop = box.scrollHeight; }

  /* ---- Pengaturan Git ---- */
  const upd = { busy: false, checked: false };
  const updDate = (iso) => { try { return new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }); } catch { return iso || ""; } };
  const svgUse = (n) => `<svg class="i"><use href="#i-${n}"/></svg>`;
  function setBanner(state, icon, title, sub, count) {
    const b = $("#updBanner"); if (!b) return;
    b.dataset.state = state; b.querySelector(".upd-bico").innerHTML = svgUse(icon);
    $("#updTitle").textContent = title; $("#updSub").textContent = sub || "";
    const c = $("#updCount"); c.hidden = !count; c.textContent = count ? String(count) : "";
  }
  function setHead(prefix, c) {
    $(`#upd${prefix}Hash`).textContent = c ? c.short : "—";
    $(`#upd${prefix}Msg`).textContent = c ? c.subject : "—";
    $(`#upd${prefix}Date`).textContent = c ? `${c.author} · ${updDate(c.date)}` : "";
  }
  function renderBranchChips(list, active) {
    const box = $("#updBranchChips"); if (!box) return;
    box.innerHTML = (list || []).map((n) => `<button type="button" data-b="${esc(n)}" class="${n === active ? "on" : ""}">${svgUse("branch")}${esc(n)}</button>`).join("");
  }
  async function checkUpdate() {
    if (upd.busy) return; upd.busy = true;
    const input = $("#updBranch");
    $("#updCheck").disabled = true; $("#updPull").disabled = true;
    setBanner("busy", "refresh", "Memeriksa GitHub…", "Mengambil commit terbaru dari remote");
    try {
      const r = await api(`/api/update/status${input.value.trim() ? `?branch=${encodeURIComponent(input.value.trim())}` : ""}`);
      const d = r.data;
      if (!r.ok || !d) { setBanner("err", "warn", "Gagal memeriksa", d?.error || `HTTP ${r.status}`); return; }
      $("#updRemote").textContent = (d.remote || "").replace(/^https?:\/\//, "").replace(/\.git$/, "");
      $("#updBranches").innerHTML = (d.branches || []).map((b) => `<option value="${esc(b)}"></option>`).join("");
      if (!input.value.trim()) input.value = d.branch;
      renderBranchChips(d.branches, d.branch);
      setHead("Local", d.local); setHead("Remote", d.remoteHead);
      $("#updCommits").innerHTML = (d.commits || []).map((c) => `<li><span class="h">${esc(c.short)}</span><span class="s">${esc(c.subject)}</span><span class="m">${esc(c.author)} · ${esc(updDate(c.date))}</span></li>`).join("");
      if (d.ok === false) { setBanner("err", "warn", "Branch tidak bisa diambil", d.error); return; }
      const extra = d.dirty ? ` · ${d.dirty} file lokal berubah (akan ditimpa)` : "";
      if (d.upToDate && d.sameBranch) setBanner("ok", "check", "Sudah terbaru", `Branch ${d.branch} sama dengan remote${extra}`);
      else if (!d.sameBranch) setBanner("new", "branch", `Pindah ke ${d.branch}`, `Branch aktif "${d.currentBranch || "?"}" — pull akan berpindah dan menimpa semua file${extra}`, d.behind || 0);
      else setBanner("new", "down", `${d.behind} commit baru tersedia`, `Branch ${d.branch}${d.ahead ? ` · ${d.ahead} commit lokal akan ditimpa` : ""}${extra}`, d.behind);
      $("#updPull").disabled = false;
      $("#updPull span").textContent = d.upToDate && d.sameBranch ? "Pull ulang & timpa" : "Pull & timpa";
      upd.checked = true;
    } catch (error) { setBanner("err", "warn", "Gagal memeriksa", error.message); }
    finally { upd.busy = false; $("#updCheck").disabled = false; }
  }
  async function pullNow() {
    if (upd.busy) return;
    const branch = $("#updBranch").value.trim(); if (!branch) return toast("Isi nama branch dulu");
    if (!confirm(`Timpa SEMUA file dengan versi origin/${branch}? Database dan session tetap aman, tetapi perubahan lokal pada file kode (termasuk config.json) akan hilang.`)) return;
    upd.busy = true; $("#updPull").disabled = true; $("#updCheck").disabled = true;
    setBanner("busy", "refresh", "Menarik pembaruan…", "Bisa beberapa menit bila modul ikut dipasang");
    const log = $("#updSummary"); log.hidden = false; log.textContent = "";
    try {
      const r = await api("/api/update/pull", { method: "POST", body: JSON.stringify({ branch, restart: $("#updRestart").checked }) });
      const d = r.data || {};
      const steps = (d.steps || []).map((x) => `• ${esc(x)}`).join("<br>");
      if (!r.ok || !d.ok) { setBanner("err", "warn", "Pull gagal", d.error || `HTTP ${r.status}`); log.innerHTML = steps || `<span class="bad">${esc(d.error || "")}</span>`; return; }
      setBanner("ok", "check", d.changed ? `Berhasil: ${d.before || "-"} → ${d.after}` : "Berhasil (tidak ada perubahan commit)", d.restarting ? "Bot memulai ulang… dashboard akan tersambung kembali" : "Mulai ulang bot agar perubahan aktif");
      log.innerHTML = `<span class="ok">Selesai</span><br>${steps}`;
      toast(d.restarting ? "Update selesai, bot restart…" : "Update selesai");
    } catch (error) { setBanner("err", "warn", "Pull gagal", error.message); }
    finally { upd.busy = false; $("#updCheck").disabled = false; }
  }

  /* ---------- Import / Export database ---------- */
  (() => {
    const msg = (text, cls = "") => { const m = $("#dbxMsg"); if (!m) return; m.hidden = !text; m.className = `dbx-msg mono ${cls}`; m.textContent = text || ""; };
    const sync = async () => {
      const r = await api("/api/database/import");
      const pending = !!r.data?.pending;
      $("#dbxApply").hidden = !pending; $("#dbxCancel").hidden = !pending;
      $("#dbxState").textContent = pending ? "import menunggu restart" : "siap";
      if (pending) msg("Ada import yang sudah diperiksa dan menunggu restart.", "ok");
    };
    $("#dbxExport")?.addEventListener("click", async () => {
      const token = getStoredToken();
      msg("Menyiapkan snapshot database…");
      const res = await fetch("/api/database/export", { credentials: "same-origin", headers: token ? { Authorization: `Bearer ${token}`, "X-Dashboard-Token": token } : {} });
      if (!res.ok) { const d = await res.json().catch(() => ({})); return msg(d.error || `Export gagal (HTTP ${res.status})`, "bad"); }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (res.headers.get("content-disposition") || "").match(/filename="?([^";]+)/)?.[1] || "supaniga.db";
      document.body.appendChild(a); a.click(); a.remove();
      msg(`Export selesai (${(blob.size / 1048576).toFixed(1)} MB).`, "ok");
    });
    $("#dbxUpload")?.addEventListener("click", async () => {
      const f = $("#dbxFile").files?.[0];
      if (!f) return msg("Pilih berkas .db dulu.", "bad");
      if (!confirm("Database saat ini akan diganti dengan berkas ini setelah restart. Database lama dicadangkan otomatis. Lanjut?")) return;
      msg("Mengunggah dan memeriksa…");
      const token = getStoredToken();
      const res = await fetch("/api/database/import", { method: "POST", credentials: "same-origin", body: f, headers: { "Content-Type": "application/octet-stream", ...(token ? { Authorization: `Bearer ${token}`, "X-Dashboard-Token": token } : {}) } });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) return msg(d.error || `Import gagal (HTTP ${res.status})`, "bad");
      msg(`Berkas valid (${d.users} user). Tekan "Restart dan terapkan" untuk memakainya.`, "ok");
      sync();
    });
    $("#dbxApply")?.addEventListener("click", async () => {
      if (!confirm("Bot akan restart sekarang dan memakai database hasil import. Lanjut?")) return;
      const r = await api("/api/restart", { method: "POST", body: "{}" });
      msg(r.ok ? "Bot memulai ulang… dashboard akan tersambung kembali." : "Gagal memulai ulang.", r.ok ? "ok" : "bad");
    });
    $("#dbxCancel")?.addEventListener("click", async () => { await api("/api/database/import", { method: "DELETE" }); msg("Import dibatalkan.", "ok"); sync(); });
    sync();
  })();
  $("#updCheck")?.addEventListener("click", checkUpdate);
  $("#updPull")?.addEventListener("click", pullNow);
  $("#updBranch")?.addEventListener("keydown", (e) => { if (e.key === "Enter") checkUpdate(); });
  $("#updBranchChips")?.addEventListener("click", (e) => { const b = e.target.closest("button[data-b]"); if (!b) return; $("#updBranch").value = b.dataset.b; checkUpdate(); });
  window.addEventListener("penguin:ready", () => { setTimeout(() => { if (!upd.checked && !upd.busy) checkUpdate(); }, 1500); });

  async function loadShellInfo() { try { const r = await api("/api/shell"); if (r.ok && r.data) { $("#shellCwd").textContent = r.data.enabled ? r.data.cwd : "nonaktif"; $("#shellInput").disabled = !r.data.enabled; $("#shellRun").disabled = !r.data.enabled; } } catch { /* opsional */ } }
  $("#shellForm")?.addEventListener("submit", async (e) => {
    e.preventDefault(); if (shellState.busy) return;
    const input = $("#shellInput"), command = input.value.trim(); if (!command) return;
    shellState.history.push(command); if (shellState.history.length > 50) shellState.history.shift(); shellState.index = shellState.history.length; input.value = "";
    shellLine(`<span class="lv lv-cmd">$</span><span>${esc(command)}</span>`);
    shellState.busy = true; $("#shellRun").disabled = true;
    try {
      const r = await api("/api/shell", { method: "POST", body: JSON.stringify({ command }) });
      if (r.status === 401) { showLogin(); return; }
      if (!r.ok || !r.data) { shellLine(esc(r.data?.error || `Gagal (HTTP ${r.status})`), "shell-err"); return; }
      const d = r.data;
      if (d.stdout) shellLine(`<pre>${esc(d.stdout)}</pre>`);
      if (d.stderr) shellLine(`<pre>${esc(d.stderr)}</pre>`, "shell-err");
      shellLine(`${d.timedOut ? "dihentikan: melewati batas waktu" : `kode keluar ${d.code ?? d.signal ?? "-"}`} · ${d.durationMs} ms${d.truncated ? " · output dipotong" : ""}`, "muted");
    } catch (error) { shellLine(esc(`Tidak bisa menghubungi server: ${error.message}`), "shell-err"); }
    finally { shellState.busy = false; $("#shellRun").disabled = false; input.focus(); }
  });
  $("#shellInput")?.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault();
    const h = shellState.history; if (!h.length) return;
    shellState.index = Math.max(0, Math.min(h.length, shellState.index + (e.key === "ArrowUp" ? -1 : 1)));
    e.target.value = h[shellState.index] || "";
  });
  $("#shellClear")?.addEventListener("click", () => { $("#shellOutput").innerHTML = ""; });
  // Salin seluruh hasil shell ke clipboard (teks polos, tanpa HTML).
  $("#shellCopy")?.addEventListener("click", async () => {
    const btn = $("#shellCopy"), text = ($("#shellOutput")?.innerText || "").replace(/\u00a0/g, " ").trim();
    if (!text) return toast("Belum ada hasil shell untuk disalin");
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      try { // cadangan untuk koneksi non-HTTPS / browser lama
        const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
        document.body.appendChild(ta); ta.select(); ok = document.execCommand("copy"); ta.remove();
      } catch { ok = false; }
    }
    toast(ok ? "Hasil shell disalin" : "Gagal menyalin, blok teks lalu salin manual");
    if (ok) {
      const use = btn.querySelector("use"), label = btn.querySelector("span");
      use.setAttribute("href", "#i-check"); label.textContent = "Tersalin";
      clearTimeout(btn._t); btn._t = setTimeout(() => { use.setAttribute("href", "#i-copy"); label.textContent = "Salin"; }, 1800);
    }
  });

  // Alpha Lab — WhatsApp-style command tester
  function alphaTime() {
    return new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  function alphaAppend(node) {
    const stream = $("#alphaStream");
    if (!stream) return;
    if (typeof node === "string") stream.insertAdjacentHTML("beforeend", node);
    else stream.appendChild(node);
    stream.scrollTop = stream.scrollHeight;
  }
  function alphaBubble(side, name, bodyNode) {
    const wrap = document.createElement("div");
    wrap.className = `wa-row ${side}`;
    const bubble = document.createElement("div");
    bubble.className = `wa-bubble ${side}`;
    const nm = document.createElement("div");
    nm.className = "wa-name";
    nm.textContent = name;
    bubble.appendChild(nm);
    if (typeof bodyNode === "string") {
      const t = document.createElement("div");
      t.className = "wa-text";
      t.textContent = bodyNode;
      bubble.appendChild(t);
    } else if (bodyNode) {
      bubble.appendChild(bodyNode);
    }
    const tm = document.createElement("span");
    tm.className = "wa-time";
    tm.textContent = alphaTime();
    bubble.appendChild(tm);
    wrap.appendChild(bubble);
    return wrap;
  }
  function alphaSys(text) {
    const el = document.createElement("div");
    el.className = "wa-sys";
    el.textContent = text;
    return el;
  }
  async function runAlphaCommand(cmd) {
    const token = getStoredToken();
    alphaAppend(alphaBubble("me", "Admin-Tester", cmd));
    alphaAppend(alphaSys(`Menjalankan ${cmd}`));
    try {
      const r = await api("/api/alpha-test", { method: "POST", body: JSON.stringify({ command: cmd }) });
      if (!r.ok) {
        alphaAppend(alphaBubble("bot", "Penguin", r.data?.error || `HTTP ${r.status}`));
        return;
      }
      const replies = r.data.replies || [];
      if (!replies.length) {
        alphaAppend(alphaBubble("bot", "Penguin", "(tidak ada balasan)"));
        return;
      }
      for (const x of replies) {
        if (x.type === "text") {
          alphaAppend(alphaBubble("bot", "Penguin", String(x.text || "")));
        } else if (x.type === "image") {
          const body = document.createElement("div");
          body.className = "wa-media";
          if (x.url) {
            const img = document.createElement("img");
            img.className = "wa-preview";
            img.alt = "Kartu status";
            // Token via query agar <img> terautentikasi
            const src = x.url.includes("?") ? `${x.url}&token=${encodeURIComponent(token || "")}` : `${x.url}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
            img.src = src;
            img.loading = "lazy";
            img.onerror = () => {
              img.replaceWith(Object.assign(document.createElement("div"), {
                className: "wa-err",
                textContent: x.error || "Gagal memuat gambar preview",
              }));
            };
            body.appendChild(img);
          } else {
            const err = document.createElement("div");
            err.className = "wa-err";
            err.textContent = x.error || "Gambar tidak tersedia";
            body.appendChild(err);
          }
          if (x.caption) {
            const cap = document.createElement("div");
            cap.className = "wa-cap";
            cap.textContent = x.caption;
            body.appendChild(cap);
          }
          alphaAppend(alphaBubble("bot", "Penguin", body));
        } else if (x.type === "sticker") {
          alphaAppend(alphaBubble("bot", "Penguin", "[sticker]"));
        } else {
          alphaAppend(alphaBubble("bot", "Penguin", String(x.data || JSON.stringify(x))));
        }
      }
    } catch (e) {
      alphaAppend(alphaBubble("bot", "Penguin", e.message || String(e)));
    }
  }
  $("#alphaForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#alphaInput");
    const cmd = (input?.value || "").trim();
    if (!cmd) return toast("Isi command dulu");
    input.value = "";
    runAlphaCommand(cmd);
  });
  // fallback jika form belum ada
  $("#alphaRun")?.addEventListener("click", (e) => {
    if (e.target?.closest("form")) return;
    const input = $("#alphaInput");
    const cmd = (input?.value || "").trim();
    if (!cmd) return toast("Isi command dulu");
    input.value = "";
    runAlphaCommand(cmd);
  });

  // Grafik 3D (tetap tampil bersama spark 2D, tanpa tombol mode)
  (function chart3d() {
    const c = $("#chart3d");
    if (!c) return;
    let t = 0;
    function draw() {
      const ctx = c.getContext("2d");
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const cssW = c.clientWidth || 320;
      const cssH = 180;
      if (c.width !== Math.floor(cssW * dpr) || c.height !== Math.floor(cssH * dpr)) {
        c.width = Math.floor(cssW * dpr);
        c.height = Math.floor(cssH * dpr);
      }
      const w = c.width, h = c.height;
      ctx.clearRect(0, 0, w, h);
      const hist = state.cpuHistory || [];
      const bars = 10;
      const gap = w / (bars + 2);
      for (let i = 0; i < bars; i++) {
        const v = hist[hist.length - bars + i] ?? (28 + 22 * Math.sin(t / 18 + i * 0.7));
        const depth = 12 * dpr;
        const bw = gap * 0.5;
        const bh = Math.max(10 * dpr, (v / 100) * (h * 0.52));
        const x = gap * (i + 1);
        const y = h * 0.78 - bh;
        const hue = 195 + i * 7;
        ctx.fillStyle = `hsla(${hue}, 75%, 28%, 0.95)`;
        ctx.beginPath();
        ctx.moveTo(x + bw, y);
        ctx.lineTo(x + bw + depth, y - depth * 0.55);
        ctx.lineTo(x + bw + depth, y - depth * 0.55 + bh);
        ctx.lineTo(x + bw, y + bh);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = `hsla(${hue}, 85%, 62%, 0.95)`;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + depth, y - depth * 0.55);
        ctx.lineTo(x + bw + depth, y - depth * 0.55);
        ctx.lineTo(x + bw, y);
        ctx.closePath();
        ctx.fill();
        const grd = ctx.createLinearGradient(x, y, x, y + bh);
        grd.addColorStop(0, `hsla(${hue}, 90%, 55%, 0.98)`);
        grd.addColorStop(1, `hsla(${hue}, 80%, 32%, 0.98)`);
        ctx.fillStyle = grd;
        ctx.fillRect(x, y, bw, bh);
      }
      t++;
      requestAnimationFrame(draw);
    }
    draw();
  })();


  function setOffline(off) { state.online = !off; $("#offlineNote").hidden = !off; }

  async function checkServer() {
    try { const h = await api("/api/health"); const ok = h.ok && h.data?.app === "supaniga-penguin"; setOffline(!ok); return ok; } catch { setOffline(true); return false; }
  }
  $("#retryBtn")?.addEventListener("click", async () => { const btn = $("#retryBtn"); btn.disabled = true; const ok = await checkServer(); btn.disabled = false; toast(ok ? "Server bot terhubung" : "Server bot masih belum terhubung"); if (ok) $("#password").focus(); });

  (async function boot() {
    const ok = await checkServer();
    if (!ok) { showLogin(); const t = setInterval(async () => { if (await checkServer()) clearInterval(t); }, 5000); return; }
    try { const s = await api("/api/session"); if (s.data?.authenticated) showApp(); else showLogin(); } catch { showLogin(); }
  })();
})();
