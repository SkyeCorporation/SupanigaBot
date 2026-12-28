(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const say = (el, text, err) => { el.textContent = text || ""; el.hidden = !text; el.classList.toggle("err", !!err); };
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
})();
