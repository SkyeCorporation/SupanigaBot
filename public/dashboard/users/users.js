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
  function loadCard() { $("lvCard").src = `/api/user/card?t=${Date.now()}`; }
  function startStream() {
    stopStream();
    es = new EventSource("/api/user/stream");
    es.addEventListener("user", (ev) => { $("livePill").classList.remove("off"); try { renderLive(JSON.parse(ev.data)); } catch { /* abaikan */ } });
    es.addEventListener("expired", () => { setMe(null); openGate(); say($("lgMsg"), "Sesi berakhir. Masuk lagi.", true); });
    es.onerror = () => { $("livePill").classList.add("off"); };
  }
  function stopStream() { if (es) { es.close(); es = null; } }
  function setMe(u) {
    me = u; const on = !!u;
    $("live").hidden = !on; $("meChip").hidden = !on; $("openAuth").hidden = on;
    if (on) { renderLive(u); startStream(); }
    else stopStream();
  }
  $("logoutBtn").addEventListener("click", async () => { try { await post("/api/user/logout"); } catch { /* abaikan */ } setMe(null); });
  $("lvCardBtn").addEventListener("click", loadCard);
  document.querySelector(".cardbox").addEventListener("toggle", (e) => { if (e.target.open) loadCard(); });

  (async () => {
    try { const r = await fetch("/api/user/me", { credentials: "same-origin" }); if (r.ok) { setMe((await r.json()).user); return; } } catch { /* tamu */ }
    if (!store.get()) openGate();
  })();
})();
