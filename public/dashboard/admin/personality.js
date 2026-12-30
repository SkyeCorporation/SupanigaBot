(() => {
  const $ = (s) => document.querySelector(s);
  const TOKEN_KEY = "penguin_dashboard_token";
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toast = (m) => { const t = $("#toast"); if (!t) return alert(m); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3200); };

  async function api(url, opts = {}) {
    const headers = { "Content-Type": "application/json" };
    let token = "";
    try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch { /* ignore */ }
    if (token) { headers.Authorization = `Bearer ${token}`; headers["X-Dashboard-Token"] = token; }
    const res = await fetch(url, { credentials: "same-origin", ...opts, headers });
    let data = null;
    try { data = await res.json(); } catch { /* bukan JSON */ }
    return { ok: res.ok, data };
  }

  const list = $("#personaList");
  const form = $("#personaForm");
  if (!list || !form) return;
  let lastSig = "";
  const pairMode = new Map();
  const panel = new Map(); // id -> 'cookie' | 'sticker'
  const draft = new Map(); // id -> teks cookie yang sedang diedit

  function badge(p) {
    if (!p.running) return ["berhenti", "bad"];
    if (p.status === "connected") return ["online", "ok"];
    if (p.status === "qr") return ["scan QR", "warn"];
    if (!p.wa && p.facebook?.online) return ["online", "ok"];
    if (!p.wa) return ["menyambung FB", "warn"];
    return ["menyambung", "warn"];
  }

  function card(p) {
    const [label, tone] = badge(p);
    const meta = [];
    if (p.wa) meta.push(`WA: ${esc(p.botNumber || (p.status === "qr" ? "menunggu scan" : "belum tertaut"))}`);
    if (p.fb) meta.push(`FB: ${p.facebook?.online ? "online" : "menyambung"}`);
    const pm = pairMode.get(p.id) === "pair";
    const pr = p.pairing;
    const tabs = p.wa && p.status === "qr" && !p.builtin ? `<div class="persona-tabs"><button type="button" class="${pm ? "" : "on"}" data-act="mode" data-mode="qr" data-id="${esc(p.id)}">QR</button><button type="button" class="${pm ? "on" : ""}" data-act="mode" data-mode="pair" data-id="${esc(p.id)}">Pairing Code</button></div>` : "";
    const pairBox = pm && p.status === "qr" && !p.builtin ? (pr
      ? `<div class="persona-code"><div class="persona-codeval" data-copy="${esc(pr.code)}">${esc(pr.code)}</div><p class="persona-desc" style="text-align:center">Nomor ${esc(pr.phone)}. Buka WhatsApp > Perangkat tertaut > Tautkan dengan nomor telepon, lalu masukkan kode ini. Berlaku sampai ${new Date(pr.expiresAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}.</p><button class="btn btn-ghost sm" data-act="pairCancel" data-id="${esc(p.id)}" type="button">Batalkan kode</button></div>`
      : `<div class="persona-pair"><input type="tel" inputmode="numeric" autocomplete="off" placeholder="Nomor WhatsApp, contoh 628123456789" aria-label="Nomor WhatsApp ${esc(p.name)}" data-phone="${esc(p.id)}"/><button class="btn btn-primary sm" data-act="pair" data-id="${esc(p.id)}" type="button">Buat kode</button></div><p class="persona-desc">Nomor dengan kode negara, tanpa tanda plus.</p>`) : "";
    const qr = !pm && p.status === "qr" && p.qr ? `<div class="persona-qr"><img alt="QR ${esc(p.name)}" src="${esc(p.qr)}"/></div><p class="persona-desc" style="text-align:center">Buka WhatsApp > Perangkat tertaut > Tautkan perangkat, lalu scan QR ini.</p>` : "";
    const assetBtns = `<button class="btn btn-ghost sm${panel.get(p.id) === "cookie" ? " on" : ""}" data-act="panel" data-panel="cookie" data-id="${esc(p.id)}" type="button">Cookie</button><button class="btn btn-ghost sm${panel.get(p.id) === "sticker" ? " on" : ""}" data-act="panel" data-panel="sticker" data-id="${esc(p.id)}" type="button">Stiker</button>`;
    const btns = p.builtin
      ? `<div class="persona-btns">${assetBtns}</div>`
      : `<div class="persona-btns">
          ${assetBtns}
          <button class="btn btn-ghost sm" data-act="restart" data-id="${esc(p.id)}" type="button">Restart</button>
          ${p.wa ? `<button class="btn btn-ghost sm" data-act="relink" data-id="${esc(p.id)}" type="button">QR baru</button>` : ""}
          <button class="btn btn-danger sm" data-act="delete" data-id="${esc(p.id)}" data-name="${esc(p.name)}" type="button">Hapus</button>
        </div>`;
    return `<div class="persona-item${p.builtin ? " main" : ""}">
      <div class="persona-top"><span class="persona-name">${esc(p.name)}</span><span class="persona-badge ${tone}">${label}</span></div>
      <div class="persona-meta">${p.builtin ? '<span class="persona-badge">bot utama</span>' : ""}${meta.map((m) => `<span>${m}</span>`).join("")}</div>
      ${p.persona ? `<p class="persona-desc">${esc(p.persona)}</p>` : ""}
      ${tabs}${pairBox}${qr}${btns}
      ${panel.get(p.id) ? `<div class="asset-panel" data-panel-of="${esc(p.id)}"><p class="persona-desc">Memuat…</p></div>` : ""}
    </div>`;
  }

  async function refresh() {
    if ($("#app")?.hidden) return;
    const r = await api("/api/personalities");
    if (!r.ok || !r.data?.items) return;
    const items = r.data.items;
    $("#personaCount").textContent = `${items.length - 1} / ${r.data.max} tambahan`;
    const sig = JSON.stringify(items.map((p) => [p.id, p.status, p.running, p.botNumber, p.facebook?.online, p.qr ? p.qr.length : 0, p.qr ? p.qr.slice(-40) : "", p.pairing?.code || "", pairMode.get(p.id) || "", panel.get(p.id) || ""]));
    if (sig === lastSig) return;
    lastSig = sig;
    list.innerHTML = items.map(card).join("");
    for (const id of panel.keys()) hydrate(id);
  }

  /* ---------- panel cookie dan stiker ---------- */
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "belum pernah");

  async function hydrate(id) {
    const box = list.querySelector(`[data-panel-of="${CSS.escape(id)}"]`);
    const kind = panel.get(id);
    if (!box || !kind) return;
    const eid = encodeURIComponent(id);
    if (kind === "cookie") {
      const r = await api(`/api/bots/${eid}/cookie`);
      if (!r.ok) { box.innerHTML = `<p class="persona-desc">${esc(r.data?.error || "Gagal memuat cookie")}</p>`; return; }
      const info = r.data.info || {};
      const text = draft.has(id) ? draft.get(id) : r.data.cookie || "";
      box.innerHTML = `<p class="persona-desc">cookieFB.json: ${info.exists ? `${info.count} entri, ${info.valid ? "lengkap (c_user dan xs ada)" : "tidak lengkap"}, diubah ${esc(fmtTime(info.updatedAt))}` : "belum ada"}. Isi file hanya tampil di panel ini; jangan dibagikan.</p>
        <textarea class="asset-text" rows="8" spellcheck="false" data-cookie="${esc(id)}" placeholder='[{"key":"c_user","value":"..."}, ...]'>${esc(text)}</textarea>
        <label class="persona-check"><input type="checkbox" data-restart="${esc(id)}" checked /> Restart Messenger bot ini setelah disimpan</label>
        <div class="persona-btns"><button class="btn btn-primary sm" data-act="cookieSave" data-id="${esc(id)}" type="button">Simpan cookie</button></div>`;
    } else {
      const r = await api(`/api/bots/${eid}/stickers`);
      if (!r.ok) { box.innerHTML = `<p class="persona-desc">${esc(r.data?.error || "Gagal memuat stiker")}</p>`; return; }
      const items = r.data.items || [];
      box.innerHTML = `<p class="persona-desc">Nama file menjadi nama ekspresi (contoh marah, senang, sedih). PNG atau JPG, maksimal 4 MB. Gambar baru langsung terpakai tanpa restart.</p>
        <div class="sticker-grid">${items.map((it) => `<figure class="sticker-item"><img loading="lazy" alt="${esc(it.name)}" data-sticker="${esc(id)}|${esc(it.file)}"/><figcaption>${esc(it.name)}</figcaption><button class="btn btn-danger sm" data-act="stickerDel" data-id="${esc(id)}" data-file="${esc(it.file)}" type="button">Hapus</button></figure>`).join("") || '<p class="persona-desc">Belum ada stiker.</p>'}</div>
        <div class="sticker-add"><input type="text" maxlength="32" placeholder="Nama ekspresi (kosong = nama file)" data-sname="${esc(id)}"/><input type="file" accept="image/png,image/jpeg" multiple data-sfile="${esc(id)}"/><button class="btn btn-primary sm" data-act="stickerUp" data-id="${esc(id)}" type="button">Unggah</button></div>`;
      for (const img of box.querySelectorAll("img[data-sticker]")) {
        const [bid, file] = img.dataset.sticker.split("|");
        loadSticker(img, bid, file);
      }
    }
  }

  async function loadSticker(img, id, file) {
    try {
      let token = "";
      try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch { /* ignore */ }
      const res = await fetch(`/api/bots/${encodeURIComponent(id)}/stickers/${encodeURIComponent(file)}`, { credentials: "same-origin", headers: token ? { Authorization: `Bearer ${token}`, "X-Dashboard-Token": token } : {} });
      if (!res.ok) return;
      img.src = URL.createObjectURL(await res.blob());
    } catch { /* abaikan */ }
  }

  async function uploadStickers(id) {
    const fileInput = list.querySelector(`input[data-sfile="${CSS.escape(id)}"]`);
    const nameInput = list.querySelector(`input[data-sname="${CSS.escape(id)}"]`);
    const files = [...(fileInput?.files || [])];
    if (!files.length) return toast("Pilih gambar dulu");
    let token = "";
    try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch { /* ignore */ }
    let okCount = 0;
    for (const f of files) {
      const name = files.length === 1 && nameInput?.value.trim() ? nameInput.value.trim() : f.name;
      const res = await fetch(`/api/bots/${encodeURIComponent(id)}/stickers?name=${encodeURIComponent(name)}`, {
        method: "POST", credentials: "same-origin", body: f,
        headers: { "Content-Type": f.type || "application/octet-stream", ...(token ? { Authorization: `Bearer ${token}`, "X-Dashboard-Token": token } : {}) },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) okCount++; else toast(`${f.name}: ${data.error || "gagal"}`);
    }
    if (okCount) toast(`${okCount} stiker tersimpan`);
    hydrate(id);
  }

  $("#personaAddBtn").addEventListener("click", () => { form.hidden = !form.hidden; if (!form.hidden) $("#pName").focus(); });
  $("#personaCancel").addEventListener("click", () => { form.hidden = true; form.reset(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#personaSave");
    btn.disabled = true;
    try {
      const r = await api("/api/personalities", {
        method: "POST",
        body: JSON.stringify({ name: $("#pName").value, wa: $("#pWa").checked, cookie: $("#pCookie").value, persona: $("#pPersona").value }),
      });
      if (r.ok && r.data?.ok) {
        toast(`${r.data.name} dibuat${$("#pWa").checked ? ", scan QR-nya di kartu bot" : ""}`);
        form.reset(); form.hidden = true; lastSig = ""; refresh();
      } else toast(r.data?.error || "Gagal membuat Personality");
    } finally { btn.disabled = false; }
  });
  list.addEventListener("input", (e) => {
    const ta = e.target.closest("textarea[data-cookie]");
    if (ta) draft.set(ta.dataset.cookie, ta.value);
  });
  list.addEventListener("click", async (e) => {
    const cp = e.target.closest("[data-copy]");
    if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast("Kode disalin"); } catch { /* abaikan */ } return; }
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const id = encodeURIComponent(b.dataset.id);
    const act = b.dataset.act;
    if (act === "panel") {
      const cur = panel.get(b.dataset.id);
      if (cur === b.dataset.panel) panel.delete(b.dataset.id); else panel.set(b.dataset.id, b.dataset.panel);
      lastSig = ""; refresh(); return;
    }
    if (act === "cookieSave") {
      const ta = list.querySelector(`textarea[data-cookie="${CSS.escape(b.dataset.id)}"]`);
      const restart = list.querySelector(`input[data-restart="${CSS.escape(b.dataset.id)}"]`)?.checked;
      b.disabled = true;
      const r = await api(`/api/bots/${id}/cookie`, { method: "PUT", body: JSON.stringify({ cookie: ta?.value || "", restart: !!restart }) });
      b.disabled = false;
      if (r.ok && r.data?.ok) { draft.delete(b.dataset.id); toast(r.data.restarted ? "Cookie disimpan, bot dimulai ulang" : "Cookie disimpan"); hydrate(b.dataset.id); }
      else toast(r.data?.error || "Gagal menyimpan cookie");
      return;
    }
    if (act === "stickerUp") { b.disabled = true; await uploadStickers(b.dataset.id); b.disabled = false; return; }
    if (act === "stickerDel") {
      if (!confirm("Hapus stiker ini?")) return;
      const r = await api(`/api/bots/${id}/stickers/${encodeURIComponent(b.dataset.file)}`, { method: "DELETE" });
      toast(r.data?.ok ? "Stiker dihapus" : r.data?.error || "Gagal");
      hydrate(b.dataset.id); return;
    }
    if (act === "mode") { pairMode.set(b.dataset.id, b.dataset.mode); lastSig = ""; refresh(); return; }
    if (act === "pair") {
      const input = list.querySelector(`input[data-phone="${CSS.escape(b.dataset.id)}"]`);
      b.disabled = true;
      const r = await api(`/api/personalities/${id}/pairing`, { method: "POST", body: JSON.stringify({ phone: input?.value || "" }) });
      toast(r.data?.ok ? "Kode pairing dibuat" : r.data?.error || "Gagal membuat kode");
      b.disabled = false; lastSig = ""; refresh(); return;
    }
    if (act === "pairCancel") { await api(`/api/personalities/${id}/pairing`, { method: "DELETE" }); lastSig = ""; refresh(); return; }
    if (act === "delete") {
      if (!confirm(`Hapus Personality "${b.dataset.name}"? Sesi WhatsApp, cookie, dan registrasi grupnya ikut dihapus.`)) return;
      const r = await api(`/api/personalities/${id}`, { method: "DELETE" });
      toast(r.data?.ok ? "Personality dihapus" : r.data?.error || "Gagal menghapus");
    } else if (act === "restart") {
      const r = await api(`/api/personalities/${id}/restart`, { method: "POST" });
      toast(r.data?.ok ? "Bot dimulai ulang" : r.data?.error || "Gagal");
    } else if (act === "relink") {
      if (!confirm("Logout sesi WhatsApp bot ini dan buat QR baru?")) return;
      const r = await api(`/api/personalities/${id}/relink`, { method: "POST" });
      toast(r.data?.ok ? "Menunggu QR baru…" : r.data?.error || "Gagal");
    }
    lastSig = ""; refresh();
  });

  refresh();
  setInterval(refresh, 4000);
})();
