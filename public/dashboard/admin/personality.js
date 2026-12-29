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
    const btns = p.builtin
      ? ""
      : `<div class="persona-btns">
          <button class="btn btn-ghost sm" data-act="restart" data-id="${esc(p.id)}" type="button">Restart</button>
          ${p.wa ? `<button class="btn btn-ghost sm" data-act="relink" data-id="${esc(p.id)}" type="button">QR baru</button>` : ""}
          <button class="btn btn-danger sm" data-act="delete" data-id="${esc(p.id)}" data-name="${esc(p.name)}" type="button">Hapus</button>
        </div>`;
    return `<div class="persona-item${p.builtin ? " main" : ""}">
      <div class="persona-top"><span class="persona-name">${esc(p.name)}</span><span class="persona-badge ${tone}">${label}</span></div>
      <div class="persona-meta">${p.builtin ? '<span class="persona-badge">bot utama</span>' : ""}${meta.map((m) => `<span>${m}</span>`).join("")}</div>
      ${p.persona ? `<p class="persona-desc">${esc(p.persona)}</p>` : ""}
      ${tabs}${pairBox}${qr}${btns}
    </div>`;
  }

  async function refresh() {
    if ($("#app")?.hidden) return;
    const r = await api("/api/personalities");
    if (!r.ok || !r.data?.items) return;
    const items = r.data.items;
    $("#personaCount").textContent = `${items.length - 1} / ${r.data.max} tambahan`;
    const sig = JSON.stringify(items.map((p) => [p.id, p.status, p.running, p.botNumber, p.facebook?.online, p.qr ? p.qr.length : 0, p.qr ? p.qr.slice(-40) : "", p.pairing?.code || "", pairMode.get(p.id) || ""]));
    if (sig === lastSig) return;
    lastSig = sig;
    list.innerHTML = items.map(card).join("");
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
  list.addEventListener("click", async (e) => {
    const cp = e.target.closest("[data-copy]");
    if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast("Kode disalin"); } catch { /* abaikan */ } return; }
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const id = encodeURIComponent(b.dataset.id);
    const act = b.dataset.act;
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
