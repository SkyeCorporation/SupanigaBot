(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const say = (el, text, err, ok) => { el.textContent = text || ""; el.hidden = !text; el.classList.toggle("err", !!err); el.classList.toggle("ok", !!ok); };
  const errOf = async (res) => { try { return (await res.json()).error || "Terjadi kesalahan."; } catch { return "Terjadi kesalahan."; } };

  /* ---------- Whois ---------- */
  let whoisUrl = null;
  $("whoisForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = $("whoisQ").value.trim();
    const btn = e.submitter || $("whoisForm").querySelector("button");
    btn.disabled = true; say($("whoisMsg"), "Mencari..."); $("whoisOut").hidden = true;
    try {
      const res = await fetch(`/api/public/whois?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error(await errOf(res));
      const blob = await res.blob();
      if (whoisUrl) URL.revokeObjectURL(whoisUrl);
      whoisUrl = URL.createObjectURL(blob);
      $("whoisImg").src = whoisUrl; $("whoisSave").href = whoisUrl; $("whoisSave").download = `whois-${q}.png`;
      $("whoisOut").hidden = false; say($("whoisMsg"), "");
    } catch (err) { say($("whoisMsg"), err.message, true); }
    btn.disabled = false;
  });

  /* ---------- Musik ---------- */
  const list = $("musicList"), audio = $("audio"), player = $("player");
  let tracks = [], current = null;

  function render() {
    list.innerHTML = tracks.map((t) => `
      <li class="track${current === t.id ? " on" : ""}" data-id="${t.id}">
        <img src="${esc(t.thumb)}" alt="" loading="lazy" />
        <div class="meta"><div class="t">${esc(t.title)}</div><div class="a">${esc(t.author)} · ${esc(t.duration)}</div></div>
        <div class="acts">
          <button class="ib" data-act="play" aria-label="Putar ${esc(t.title)}" title="Putar"><svg class="i"><use href="#i-play"/></svg></button>
          <button class="ib" data-act="dl" aria-label="Unduh ${esc(t.title)}" title="Unduh MP3"><svg class="i"><use href="#i-down"/></svg></button>
        </div>
      </li>`).join("");
  }

  async function prepare(id) {
    const res = await fetch(`/api/public/music/prepare/${encodeURIComponent(id)}`, { method: "POST" });
    if (!res.ok) throw new Error(await errOf(res));
    return res.json();
  }

  async function act(id, mode, btn) {
    const t = tracks.find((x) => x.id === id); if (!t) return;
    btn.disabled = true; say($("musicMsg"), `Menyiapkan "${t.title}"... bisa 10-40 detik.`);
    try {
      const meta = await prepare(id);
      say($("musicMsg"), "");
      if (mode === "dl") {
        const a = document.createElement("a");
        a.href = `/api/public/music/file/${id}?dl=1`; a.download = ""; document.body.appendChild(a); a.click(); a.remove();
        return;
      }
      current = id; render();
      player.hidden = false; $("npTitle").textContent = meta.title || t.title; $("npState").textContent = "Memutar";
      audio.src = `/api/public/music/file/${id}`;
      $("npDl").href = `/api/public/music/file/${id}?dl=1`; $("npDl").hidden = false;
      await audio.play().catch(() => { $("npState").textContent = "Tekan play untuk memutar"; });
    } catch (err) { say($("musicMsg"), err.message, true); }
    finally { btn.disabled = false; }
  }

  list.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]"); if (!btn) return;
    act(btn.closest(".track").dataset.id, btn.dataset.act, btn);
  });
  audio.addEventListener("play", () => { player.classList.add("playing"); $("npState").textContent = "Memutar"; });
  audio.addEventListener("pause", () => { player.classList.remove("playing"); $("npState").textContent = "Jeda"; });
  audio.addEventListener("ended", () => { player.classList.remove("playing"); $("npState").textContent = "Selesai"; });
  audio.addEventListener("error", () => { if (audio.src) say($("musicMsg"), "Lagu tidak bisa diputar. Coba putar ulang.", true); });

  $("musicForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.submitter || $("musicForm").querySelector("button");
    btn.disabled = true; say($("musicMsg"), "Mencari..."); list.innerHTML = "";
    try {
      const res = await fetch(`/api/public/music/search?q=${encodeURIComponent($("musicQ").value.trim())}`);
      if (!res.ok) throw new Error(await errOf(res));
      tracks = (await res.json()).results || [];
      say($("musicMsg"), tracks.length ? "" : "Tidak ada hasil (lagu harus berdurasi maksimal 10 menit).", !tracks.length);
      render();
    } catch (err) { say($("musicMsg"), err.message, true); }
    btn.disabled = false;
  });

  /* ---------- Akun: login, tautkan WhatsApp, status live ---------- */
  const gate = $("gate");
  const fmt = (n) => Number(n || 0).toLocaleString("id-ID");
  let me = null, es = null, linkId = null, linkTimer = null;
  const store = { get: () => { try { return sessionStorage.getItem("sp_guest") === "1"; } catch { return false; } }, set: () => { try { sessionStorage.setItem("sp_guest", "1"); } catch { /* abaikan */ } } };
  const post = async (url, body) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body || {}) });
    let data = {}; try { data = await res.json(); } catch { /* kosong */ }
    if (!res.ok) throw new Error(data.error || "Terjadi kesalahan.");
    return data;
  };
  const openGate = () => { gate.hidden = false; document.body.style.overflow = "hidden"; ($("paneLogin").hidden ? $("lkRef") : $("lgRef")).focus(); };
  const closeGate = () => { gate.hidden = true; document.body.style.overflow = ""; };
  function tab(name) {
    document.querySelectorAll(".tabs button").forEach((b) => { const on = b.dataset.tab === name; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    $("paneLogin").hidden = name !== "login"; $("paneLink").hidden = name !== "link";
  }
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => tab(b.dataset.tab)));
  $("openAuth").addEventListener("click", openGate);
  $("gateClose").addEventListener("click", () => { store.set(); closeGate(); });
  gate.addEventListener("click", (e) => { if (e.target === gate) { store.set(); closeGate(); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !gate.hidden) { store.set(); closeGate(); } });
  $("guestBtn").addEventListener("click", () => { store.set(); closeGate(); });

  // Login
  $("paneLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("lgBtn"); btn.disabled = true; say($("lgMsg"), "Memeriksa...");
    try {
      const d = await post("/api/user/login", { ref: $("lgRef").value, password: $("lgPass").value });
      $("lgPass").value = ""; say($("lgMsg"), ""); setMe(d.user); closeGate();
    } catch (err) { say($("lgMsg"), err.message, true); }
    btn.disabled = false;
  });

  // Tautkan WhatsApp
  const lkReset = () => { $("lkDetect").hidden = true; $("lkVerify").hidden = true; $("lkDone").hidden = true; clearInterval(linkTimer); linkId = null; };
  $("lkForm").addEventListener("submit", async (e) => {
    e.preventDefault(); lkReset(); const btn = $("lkCheck"); btn.disabled = true; say($("lkMsg"), "Mencari akun...");
    try {
      const d = await post("/api/user/detect", { ref: $("lkRef").value });
      $("dtName").textContent = d.name; $("dtId").textContent = d.vanity ? `#${d.id} @${d.vanity}` : `#${d.id}`;
      if (d.supported) {
        $("dtInfo").textContent = `Terdeteksi akun WhatsApp (${d.phone}). Kode verifikasi akan dikirim ke chat nomor ini lewat salah satu bot kami.${d.linked ? " Akun ini sudah pernah ditautkan; menautkan ulang membuat password baru dan mengeluarkan sesi lama." : ""}`;
        $("lkSend").hidden = false;
      } else {
        $("dtInfo").textContent = "Terdeteksi akun Facebook. Penautan lewat WhatsApp hanya untuk akun WhatsApp. Kamu tetap bisa masuk sebagai Pengunjung.";
        $("lkSend").hidden = true;
      }
      $("lkDetect").hidden = false; say($("lkMsg"), "");
    } catch (err) { say($("lkMsg"), err.message, true); }
    btn.disabled = false;
  });
  $("lkSend").addEventListener("click", async () => {
    const btn = $("lkSend"); btn.disabled = true; say($("lkMsg"), "Mengirim kode ke WhatsApp...");
    try {
      const d = await post("/api/user/link/start", { ref: $("lkRef").value });
      linkId = d.linkId; $("lkVerify").hidden = false; $("lkCode").value = ""; $("lkCode").focus();
      say($("lkMsg"), `Kode dikirim ke ${d.phone}. Cek chat WhatsApp kamu.`, false, true);
      let left = d.expiresIn; clearInterval(linkTimer);
      const tick = () => { $("lkTimer").textContent = left > 0 ? `Kode berlaku ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}.` : "Kode kedaluwarsa. Kirim ulang kode."; left -= 1; if (left < -1) clearInterval(linkTimer); };
      tick(); linkTimer = setInterval(tick, 1000);
    } catch (err) { say($("lkMsg"), err.message, true); }
    btn.disabled = false;
  });
  $("lkVerify").addEventListener("submit", async (e) => {
    e.preventDefault(); const btn = $("lkVerBtn"); btn.disabled = true; say($("lkMsg"), "Memverifikasi...");
    try {
      await post("/api/user/link/verify", { linkId, code: $("lkCode").value });
      clearInterval(linkTimer); $("lkVerify").hidden = true; $("lkDetect").hidden = true; $("lkDone").hidden = false; say($("lkMsg"), "");
    } catch (err) { say($("lkMsg"), err.message, true); }
    btn.disabled = false;
  });
  $("lkGo").addEventListener("click", () => { $("lgRef").value = $("lkRef").value; lkReset(); tab("login"); $("lgPass").focus(); });

  // Status live
  function bump(el, text) { if (el.textContent !== text) { const had = el.textContent !== "-"; el.textContent = text; if (had) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); } } }
  function renderLive(u) {
    $("lvName").textContent = u.name; $("lvId").textContent = u.vanity ? `#${u.id} @${u.vanity}` : `#${u.id}`; $("lvPlat").textContent = u.platform === "facebook" ? "Facebook" : "WhatsApp";
    bump($("lvLevel"), fmt(u.level)); bump($("lvMoney"), `$${fmt(u.money)}`); bump($("lvChat"), fmt(u.totalChat)); bump($("lvCmd"), fmt(u.totalCommand));
    bump($("lvRace"), String(u.race || "human")); bump($("lvAch"), fmt(u.achievements));
    const pct = u.expToNext > 0 ? Math.min(100, Math.round((u.exp / u.expToNext) * 100)) : 0;
    $("lvBar").style.width = `${pct}%`; $("lvExp").textContent = `EXP ${fmt(u.exp)} / ${fmt(u.expToNext)} (${pct}%)`;
    $("lvBan").hidden = !u.banned; $("lvBan").textContent = u.banned ? `Akun dibanned${u.bannedReason ? `: ${u.bannedReason}` : "."}` : "";
    $("meName").textContent = u.name;
  }
  /* Inventory live */
  let inv = null, invTab = "arkn", invPage = 1, prevKeys = new Set();
  const STAR = { 1: ["#6b7280", "#9aa3ad"], 2: ["#3f7a5c", "#6fb593"], 3: ["#35568f", "#5a8fd1"], 4: ["#6a3f9e", "#a472d6"], 5: ["#a8602f", "#e8a94a"], 6: ["#9e3a3a", "#e06666"] };
  const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z" fill="#ffd27a" stroke="#a8602f" stroke-width="1"/></svg>';
  const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffd27a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';
  const USER_SVG = '<svg class="ph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>';
  const invCols = () => { const w = innerWidth; return w >= 900 ? 5 : w >= 640 ? 4 : w >= 400 ? 3 : 2; };
  function renderInv() {
    if (!inv) return;
    const tabs = [...inv.games.map((g) => ({ key: g.key, label: g.label, n: g.cards })), { key: "stock", label: "Saham", n: inv.stocks.length }];
    if (!tabs.some((t) => t.key === invTab)) invTab = tabs[0].key;
    $("invTabs").innerHTML = tabs.map((t) => `<button type="button" role="tab" data-k="${t.key}" aria-selected="${t.key === invTab}" class="${t.key === invTab ? "on" : ""}">${esc(t.label)} <b>${fmt(t.n)}</b></button>`).join("");
    const grid = $("invGrid"), sum = $("invSummary"), pager = $("invPager"), chip = $("invChip");
    if (invTab === "stock") {
      $("invSub").textContent = `${inv.stocks.length} SAHAM DIMILIKI`; sum.textContent = "Portofolio saham"; chip.hidden = true; pager.hidden = true;
      grid.style.display = "block";
      grid.innerHTML = inv.stocks.length ? `<div class="stwrap"><table class="stocks"><thead><tr><th>KODE</th><th>NAMA</th><th>JUMLAH</th><th>MODAL</th></tr></thead><tbody>${inv.stocks.map((x) => `<tr><td>${esc(x.symbol)}</td><td>${esc(x.name)}</td><td>${fmt(x.qty)}</td><td>$${fmt(x.cost)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="hint">Belum punya saham.</p>`;
      return;
    }
    const g = inv.games.find((x) => x.key === invTab);
    const cols = invCols(), per = cols * 4, pages = Math.max(1, Math.ceil(g.items.length / per));
    invPage = Math.min(pages, Math.max(1, invPage));
    grid.style.display = ""; grid.style.setProperty("--cols", cols);
    $("invSub").textContent = g.cards ? `${fmt(g.cards)} kartu / ${fmt(g.kinds)} unik / nilai $${fmt(g.value)}` : `${g.label}`;
    sum.textContent = g.truncated ? "Menampilkan 400 teratas" : g.label.toUpperCase();
    chip.hidden = pages < 2; chip.textContent = `HALAMAN ${invPage}/${pages}`;
    pager.hidden = pages < 2; $("invPage").textContent = `${invPage} / ${pages}`; $("invPrev").disabled = invPage <= 1; $("invNext").disabled = invPage >= pages;
    const keys = new Set();
    grid.innerHTML = g.items.length ? g.items.slice((invPage - 1) * per, invPage * per).map((it) => {
      const k = `${g.key}:${it.id}:${it.qty}`; keys.add(k);
      const fresh = prevKeys.size && !prevKeys.has(k) ? " flash" : "";
      const n = Math.min(6, Math.max(1, Number(it.star) || 1)), [sa, sb] = STAR[n];
      const art = it.image ? `style="--sa:${sa};--sb:${sb};background-image:url('${esc(it.image)}'),linear-gradient(180deg,${sa},${sb});background-position:center top;background-size:cover" role="img" aria-label="${esc(it.name)}"` : `style="--sa:${sa};--sb:${sb}"`;
      return `<div class="it${fresh}"><div class="art" ${art}>${it.image ? "" : USER_SVG}<div class="band">${STAR_SVG.repeat(n)}</div></div>${it.qty > 1 ? `<span class="qty">x${it.qty}</span>` : ""}${it.locked ? `<span class="lk" title="Terkunci">${LOCK_SVG}</span>` : ""}<div class="info"><div class="nm" title="${esc(it.name)}">${esc(it.name)}</div><div class="mt">ID ${esc(it.id)} / $${fmt(it.price)}</div></div></div>`;
    }).join("") : `<p class="hint">Belum ada kartu ${esc(g.label)}.</p>`;
    prevKeys = keys;
  }
  addEventListener("resize", () => { clearTimeout(renderInv.t); renderInv.t = setTimeout(renderInv, 150); });
  $("invPrev").addEventListener("click", () => { invPage -= 1; prevKeys = new Set(); renderInv(); });
  $("invNext").addEventListener("click", () => { invPage += 1; prevKeys = new Set(); renderInv(); });
  $("invTabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-k]"); if (!b) return; invTab = b.dataset.k; invPage = 1; prevKeys = new Set(); renderInv(); });
  async function loadSessions() {
    try {
      const r = await fetch("/api/user/sessions", { credentials: "same-origin" }); if (!r.ok) return;
      const list = (await r.json()).sessions || [];
      const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "baru saja" : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`; };
      $("sessList").innerHTML = list.map((x) => `<li><span>${esc(x.device)}${x.current ? ` <span class="cur">(perangkat ini)</span>` : ""}</span><small>aktif ${ago(x.lastSeen)}</small></li>`).join("");
    } catch { /* abaikan */ }
  }
  $("sessBox").addEventListener("toggle", (e) => { if (e.target.open) loadSessions(); });
  $("logoutAllBtn").addEventListener("click", async () => { if (!confirm("Keluar dari semua perangkat, termasuk perangkat ini?")) return; try { await post("/api/user/logout-all"); } catch { /* abaikan */ } setMe(null); });
  function loadCard() { $("lvCard").src = `/api/user/card?t=${Date.now()}`; }
  function startStream() {
    stopStream();
    es = new EventSource("/api/user/stream");
    es.addEventListener("user", (ev) => { $("livePill").classList.remove("off"); try { renderLive(JSON.parse(ev.data)); } catch { /* abaikan */ } });
    es.addEventListener("inventory", (ev) => { $("invPill").classList.remove("off"); try { inv = JSON.parse(ev.data); renderInv(); } catch { /* abaikan */ } });
    es.addEventListener("expired", () => { setMe(null); openGate(); say($("lgMsg"), "Sesi berakhir. Masuk lagi.", true); });
    es.onerror = () => { $("livePill").classList.add("off"); $("invPill").classList.add("off"); };
  }
  function stopStream() { if (es) { es.close(); es = null; } }
  function setMe(u) {
    me = u; const on = !!u;
    $("live").hidden = !on; $("inv").hidden = !on; if (!on) { inv = null; prevKeys = new Set(); } $("meChip").hidden = !on; $("openAuth").hidden = on;
    if (on) { renderLive(u); startStream(); }
    else stopStream();
  }
  $("logoutBtn").addEventListener("click", async () => { try { await post("/api/user/logout"); } catch { /* abaikan */ } setMe(null); });
  $("lvCardBtn").addEventListener("click", loadCard);
  $("cardBox").addEventListener("toggle", (e) => { if (e.target.open) loadCard(); });

  (async () => {
    try { const r = await fetch("/api/user/me", { credentials: "same-origin" }); if (r.ok) { setMe((await r.json()).user); return; } } catch { /* tamu */ }
    if (!store.get()) openGate();
  })();
})();
