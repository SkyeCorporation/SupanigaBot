# Supaniga MX's — Penguin (Esdeath)

Bot WhatsApp Node.js (Baileys) + Dashboard admin + Esdeath AI.

## Fitur baru (branch PenguinEsdeath)

### Login dashboard
- Login memakai cookie + token cadangan (localStorage / Bearer / query EventSource).
- Lebih tahan proxy HTTPS (X-Forwarded-Proto / Host).

### Esdeath agentic (khusus Luxion)
- Tools: `jalankan_shell`, `list_path`, `baca_file`, `tulis_file`, `pindah_file`, `hapus_path` (+ status/uang/level).
- Coding loop hingga cek shell/sintaks berhasil (maks. putaran agent dinaikkan).

## Fitur baru (branch PenguinEsdeath)

### Dashboard Admin
- **Alpha Tester**: tombol/halaman di webview admin untuk mencoba berbagai command bot. Akun virtual: ID `0`, nama `Admin-Tester`, Level `999`, uang `0`, role admin. Hasil balasan ditampilkan di dashboard (tidak dikirim ke WhatsApp).
- **Logo**: memakai logo penguin glossy biru yang disediakan (file `assets/penguin-logo.png`).
- **Grafik 3D**: grafik 3D dinamis dan animatif di halaman admin (bersama grafik 2D spark yang tetap ada).
- Emote diganti dengan label teks / icon SVG (`public/dashboard/icon.svg`).

### Command
- **`.status` / `.whois`**: hanya mengirim gambar kartu status, tanpa caption teks.
- **`.c gi [GID]`**: menampilkan informasi grup secara formal dan rapi (tanpa emot).
  - Contoh: `.c gi` (di dalam grup) atau `.c gi 3` (dari mana saja).
- **`.rhist`**: menghapus ingatan / riwayat percakapan Esdeath AI sesuai nomor pengirim.
  - Alias: `.resethist`, `.clearai`

### Cara pakai Alpha Tester
1. Buka dashboard admin (`/dashboard/`).
2. Login.
3. Di kartu **Alpha Tester**, ketik command (dengan atau tanpa prefix), lalu **Jalankan**.
4. Balasan teks / keterangan gambar muncul di kotak hasil.

### Cara pakai `.c gi` dan `.rhist`
```
.c gi          # info grup saat ini
.c gi 12       # info grup dengan GID 12
.rhist         # hapus riwayat Esdeath untuk nomor Anda
```

## Environment
- `GEMINI_API_KEY` (dan opsional `_2`, `_3`) untuk Esdeath AI.
- Sandi dashboard di `config.json`.

## Menjalankan
```bash
npm install
npm start
```
Dashboard: `http://localhost:<port>/dashboard/`
