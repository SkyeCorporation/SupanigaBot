# Supaniga MX's — Penguin 1.0.0 Pro

**Codename:** Michelle · **Platform:** WhatsApp (Baileys) + Facebook Messenger (ws3-fca)  
**Stack:** Node.js ≥ 20 · SQLite · Express Dashboard · Multi-brain AI

Bot multi-platform dengan database user/grup terpadu, command modular, Michelle AI (multi-model), dashboard admin, dan jembatan Facebook Messenger.

---

## Daftar isi

1. [Struktur proyek](#1-struktur-proyek)
2. [Arsitektur](#2-arsitektur)
3. [Instalasi & menjalankan](#3-instalasi--menjalankan)
4. [Konfigurasi](#4-konfigurasi)
5. [Database](#5-database)
6. [Command](#6-command)
7. [Michelle AI](#7-michelle-ai)
8. [Facebook Messenger](#8-facebook-messenger)
9. [Dashboard web](#9-dashboard-web)
10. [Sistem task](#10-sistem-task)
11. [API HTTP](#11-api-http)
12. [Pengembangan](#12-pengembangan)
13. [Contoh penggunaan](#13-contoh-penggunaan)
14. [Changelog / update](#14-changelog--update)

---

## 1. Struktur proyek

```text
SupanigaBot/
├── index.js                 # Launcher self-healing (jalankan ini)
├── app.js                   # Aplikasi utama
├── config.json              # Prefix, admin, dashboard
├── package.json
├── update.json              # Info versi (dibaca command .z)
├── cookieFB.json            # Appstate FCA (opsional, di-gitignore)
├── template.jpg             # Avatar default Facebook (status/whois)
├── historyAI.json           # Riwayat Michelle
├── logError.json            # Antrian error → DM admin (AI summary)
├── database/
│   └── supaniga.db          # SQLite (users + groups)
├── cmds/                    # Command CommonJS (module.exports)
│   ├── ai.js                # Core Michelle (dipakai zz-michelle)
│   ├── zz-michelle.js        # Command publik michelle / ai (alias: elle, miche, michell, chell, michelle)
│   ├── pin.js · pixiv.js · yta.js
│   ├── setav.js · setname.js · status.js · whois.js
│   ├── imgup.js · cancel.js · shell.js · …
│   └── lib/                 # Helper command (render, selection, avatar, …)
├── core/                    # Runtime ESM
│   ├── bot.js               # Baileys WhatsApp
│   ├── facebook.js          # Bridge Messenger + anti-ban
│   ├── handler.js           # Routing command WA
│   ├── database.js          # SQLite users/groups + task
│   ├── commands.js          # Loader cmds/
│   ├── web.js               # Dashboard + API
│   ├── errorLog.js          # logError.json + notifikasi AI
│   ├── shell.js · files.js · imgbb.js · …
├── public/dashboard/        # UI admin
├── assets/                  # Logo, font
└── expressionAI/            # Gambar ekspresi Michelle
```

---

## 2. Arsitektur

| Lapisan | Peran |
|--------|--------|
| **WhatsApp** | `core/bot.js` (Baileys) → `handler.js` → `cmds/*` |
| **Facebook** | `core/facebook.js` (cookie login) → command yang sama |
| **Database** | Satu SQLite: user WA & FB, grup WA & FB (`fb:{threadId}`) |
| **AI** | Gemini / NVIDIA brains via `brain-runtime.cjs` |
| **Web** | Express dashboard + REST API |

**Identitas user**

- WhatsApp: nomor (`628…`)
- Facebook: `fb` + Facebook user id (contoh `fb61596933914431`)
- `userID` INTEGER AUTOINCREMENT — **satu counter** untuk semua platform

**Identitas grup**

- WhatsApp: JID `@g.us`
- Facebook: `fb:{threadID}` (prefix agar tidak bentrok)
- `gid` AUTOINCREMENT — **satu counter**

---

## 3. Instalasi & menjalankan

```bash
git clone https://github.com/SkyeCorporation/SupanigaBot.git
cd SupanigaBot
git checkout FBA
npm install
npm install ws3-fca@3.5.2
```

Isi `config.json` (admin, password dashboard). Opsional: `cookieFB.json` (appstate FCA).

```bash
npm start
```

Dashboard: `http://localhost:<port>/dashboard/`

**Environment penting**

| Env | Fungsi |
|-----|--------|
| `GEMINI_API_KEY` (+ `_2`, `_3`) | Michelle (Gemini / bridge) |
| `NVIDIA_API_KEY` | Brain non-Gemini |
| `openroter` | OpenRouter TTS (pesan suara) |
| `IMGBB_API_KEY` | Upload gambar (opsional) |
| `MONEY_API_KEY` | Auth `/api/addMoney` |
| `DISABLE_SHELL=1` | Matikan shell |

---

## 4. Konfigurasi

```json
{
  "prefix": ".",
  "admin": ["6285243751428", "fb61596933914431", "61596933914431"],
  "moderator": [],
  "botName": "Penguin",
  "dashboard": { "port": 3000, "password": "ubah-ini" },
  "luxionFacebookIds": ["61596933914431"]
}
```

---

## 5. Database

- **users** — `userID`, `nomor`, `nama`, `money`, `level`, `exp`, `banned`, `task`, `avatar`, …
- **wa_groups** — `gid`, `groupID`, `groupName`, `regist`, `banned`, …

Migrasi kolom otomatis saat start.

---

## 6. Command

Prefix default: `.` · AI tanpa prefix: `michelle …`

| Command | Keterangan |
|---------|------------|
| `.michelle` / `michelle` | AI Michelle |
| `.pin` / `.pixiv` / `.yta` | Media + task + pilih nomor |
| `.cancel` | Batalkan task aktif |
| `.setav` | Avatar kustom permanen di ImgBB (memakai `IMGBB_API_KEY`, sama seperti dashboard) · `.setav reset` |
| `.setname` | Ubah nama di DB |
| `.status` / `.whois` | Kartu status (gambar) |
| `.imgup` | Upload ImgBB |
| `.regist` | Daftarkan grup (admin/mod) |
| `.c gi` | Info grup formal |
| `.rhist` | Hapus riwayat Michelle |
| `.brain` | Ganti model AI (Luxion) |
| `.shell` | Shell admin |
| `.z` | Kartu sistem + `update.json` |

---

## 7. Michelle AI

- Multi-brain (Gemini + NVIDIA)
- Luxion: agent shell/file/coding, persona manja
- Ekspresi: stiker WA · gambar FB
- **Pesan suara** jika diminta — env **`openroter`**, voice **noelle**, wajib nurut

---

## 8. Facebook Messenger

1. `cookieFB.json` (appstate)  
2. `npm install ws3-fca@3.5.2`  
3. Restart  

Pribadi + grup (`fb:{threadId}` di DB). Avatar default **template.jpg**. Nama default **Unknown**.

---

## 9. Dashboard web

Login, Alpha Tester, file manager, shell, stream log.

---

## 10. Sistem task

`config.task` → `users.task`. Satu task aktif. `.cancel` untuk batal.

---

## 11. API HTTP

```http
GET /api/addMoney?botid=1&add=5
GET /api/addMoney?botid=1&sub=5
```

Auth: `MONEY_API_KEY` atau sesi dashboard.

---

## 12. Pengembangan

- `core/` = ESM · `cmds/` = CJS  
- Command baru: `cmds/*.js` dengan `{ config, onStart }`  
- Platform: `event.platform` / `api.platform`

---

## 13. Contoh

```text
.michelle halo
.michelle jawab pakai pesan suara
.pin kucing
1, 3, 5
.setav
.setname Demian
.status
.cancel
.regist
```

---

## 14. Changelog

Lihat **`update.json`** (juga via **`.z`**). Branch aktif: **`FBA`**.

**Developer:** Demian (Luxion) · **SkyeCorporation / Supaniga MX's Penguin**
