# NutriTumbuh — Monitoring Gizi Anak (Pencegahan Stunting)

Aplikasi web pendampingan posyandu untuk memantau tumbuh kembang balita,
mencatat konsumsi harian, menganalisis kecukupan gizi (AKG), memberi
rekomendasi menu, dan menyajikan dashboard agregat kader — dengan kalkulasi
Z-score antropometri mengacu standar WHO/Kemenkes (Permenkes No. 2/2020).

> **Ringkasan:** versi ini adalah aplikasi **TypeScript + Express + Vite** dengan
> **in-memory store** (tanpa database eksternal). Data di-seed otomatis dari
> file CSV/MD di dalam repo. Cocok untuk demo, presentasi, dan evaluasi fitur.

Acuan kontrak: SKPL v2.0 (`SKPL_Sistem_Monitoring_Gizi_Anak_Stunting_v2.0_revisi.md`).
Detail kontrak API: [`docs/kontrak-api.md`](docs/kontrak-api.md).
Catatan deviasi: [`docs/deviasi-skpl.md`](docs/deviasi-skpl.md).

---

## 1. Stack

| Lapisan | Teknologi |
|---|---|
| Bahasa | **TypeScript** `5.9.3` |
| Backend | **Express** `^5.3.0` (API + render halaman HTML) |
| Frontend | **Vite** `^8.0.0` + **Tailwind CSS** `^4.3.5` + vanilla JS + **Chart.js** `^4.6.1` |
| Penyimpanan | **In-memory store** (`src/store.ts`) — di-seed dari `src/data/*.csv` & `*.md` |
| Runtime | Node.js 24 (`tsx` `^4.23.15` untuk dev/prod lokal) |
| Deploy | **Vercel** (serverless Node function, `api/index.ts`) |

> **Database PostgreSQL tidak diperlukan.** Semua data referensi (standar
> WHO, komposisi pangan TKPI, resep) sudah "ditempel" sebagai file di dalam
> repo dan dibaca server saat start.

---

## 2. Setup lokal

### 2.1 Install dependensi

```sh
npm install
```

Alternatif dengan Bun (ada `bun.lock`): `bun install`.

### 2.2 Environment

Salin `.env.example` menjadi `.env` (file `.env` sudah masuk `.gitignore`):

```sh
cp .env.example .env    # Windows PowerShell: copy .env.example .env
```

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `PORT` | `3000` | Port server lokal |
| `NODE_ENV` | `development` | `production` untuk mode tanpa Vite dev server |
| `APP_NAME` | `NutriTumbuh` | Nama aplikasi |
| `APP_TIMEZONE` | `Asia/Jakarta` | Zona waktu (dipakai untuk tanggal lokal) |
| `DESA_NAMA` | `Desa Melati` | Nama desa pada seeder wilayah |
| `ADMIN_PASSWORD` | *(kosong)* | Kosongkan → pakai password demo `AdminGizi123` |
| `NUTRITION_DEMO_ALLOW_DATA_LENGKAP` | `true` | `true` = demo boleh memakai resep `DATA_LENGKAP` |
| `ML_ENABLED` | `false` | Nonaktif secara default (fallback lokal) |
| `ML1_BASE_URL` / `ML2_BASE_URL` | *(kosong)* | Base URL layanan ML (opsional, lihat §6) |

Tambahan: `DISABLE_DEMO_ACCOUNTS=true` akan **mematikan** pembuatan akun demo.

### 2.3 Jalanin aplikasi

```sh
# Development — Vite dev server (HMR) + Express, satu proses
npm run dev

# Production lokal — pakai hasil build
npm run build
npm start
```

Buka `http://localhost:3000`.

### 2.4 Akun demo

Dibuat otomatis setiap kali store di-seed (yaitu setiap start):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@gizi.local` | `AdminGizi123` |
| Kader | `kader@gizi.local` | `KaderGizi123` |
| Orang tua | `ortu@gizi.local` | `OrtuGizi123` |

Kader & orang tua demo sudah punya data anak contoh sehingga dashboard langsung
terisi. Untuk production, isi `ADMIN_PASSWORD` dan set
`DISABLE_DEMO_ACCOUNTS=true`.

---

## 3. Yang bisa dicoba (semua tanpa database)

- **Landing & kebijakan** — halaman publik (`/`, `/kebijakan`)
- **Daftar akun** — `/daftar`, role `orang_tua` / `kader` / `admin`
- **Login** — `/login`, token disimpan di `localStorage` (kedaluwarsa 24 jam)
- **Orang tua** — daftar anak, input kondisi harian, input konsumsi, riwayat
  pertumbuhan, grafik Z-score, rekomendasi menu, riwayat pemeriksaan review
- **Kader** — daftar anak (Posyandu), ukur antropometri (BB/TB/posisi ukur),
  dashboard distribusi kategori pemantauan, riwayat & logbook, perhatian khusus
- **Admin** — CRUD bahan makanan & resep, import CSV anak/ukur, referensi
  standar WHO & TKPI

Halaman yang tersedia (19 route, dirender server-side dari `views/*.html`):

```
/  /daftar  /login  /kebijakan  /admin-referensi
/data-kader  /review-kader  /db-kader  /perhatian-kader  /riwayat-kader  /ukur-kader
/data-ortu  /data-dirianak  /data-pertumbuhan  /review-ortu  /db-ortu
/input-ortu  /history-ortu  /resep-detail
```

---

## 4. Struktur proyek

```
api/index.ts              Entry point Vercel (export default app Express)
server.ts                 Entry point server panjang (npm run dev / npm start)
vercel.json               Config Vercel (build, output, includeFiles, rewrites)
vite.config.js            Vite: base '/build/', outDir public/build, manifest

src/app.ts                createApp(): mount /api/v1, static public, 19 PAGE_ROUTES
src/views.ts              renderView(): baca views/*.html + inject tag @vite()
src/store.ts              In-memory store + seeder (parseWhoStandards, parseTkpiBahans, parseReseps)
src/config.ts             Konfigurasi AKG, cutoff status gizi, ambang Z-score, config kader
src/routes/api.ts         38 endpoint /api/v1 (auth, anak, pertumbuhan, konsumsi, admin, ...)
src/services/zscore.ts    Hitung Z-score (BB/U, TB/U, BB/TB) + koreksi posisi ukur
src/services/nutrition.ts Analisis AKG, agregasi bulanan
src/services/recommendation.ts  Filter & ranking rekomendasi menu
src/support/takaran.ts    Helper takaran, normalisasi nama bahan, parse CSV
src/data/                 Sumber data seed (CSV/MD)
  ├─ Permenkes_2_Tahun_2020_Standar_Antropometri_Anak.md   (standar WHO, 729 baris)
  ├─ TKPI_2020_komposisi_pangan.csv                          (1146 bahan)
  └─ dataset_resep_gizi_terstandarisasi_berlabelusia_tkpi.csv (93 resep)
src/assets/images/        Gambar hero & growth care

views/                    19 template HTML (dibaca server-side, bukan build Vite)
resources/css/            CSS per halaman (entry point Vite)
resources/js/             JS per halaman + api.js (wrapper fetch window.NutriApi)
public/                   Output statis: build/ (assets + manifest), img/, robots.txt, favicon.ico
tests/js/                 Test JS (node --test)
docs/                     Kontrak API, panduan operasional, deviasi SKPL, audit gizi
```

### Alur request

```
Browser → /api/v1/* (Express router, token dicek di header Bearer)
        → src/store.ts (data in-memory, di-seed dari src/data/)
Browser → /<halaman>  (Express merender views/*.html + menyuntik tag aset dari public/build/manifest.json)
```

---

## 5. Deploy ke Vercel

Repo ini sudah punya konfigurasi Vercel (`vercel.json`):

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "public",
  "functions": { "api/index.ts": { "includeFiles": "{src/**,views/**,public/build/manifest.json}" } },
  "rewrites": [ { "source": "/(.*)", "destination": "/api/index" } ]
}
```

Langkah deploy:

```sh
# 1. Login (kalau belum)
vercel login

# 2. Deploy dari root repo
vercel            # preview
vercel --prod     # production
```

Atau connect repo GitHub di dashboard Vercel (**Framework Preset: Other**,
**Build Command: `npm run build`**, **Output Directory: `public`**).

Environment variables di dashboard Vercel (Settings → Environment Variables):

| Key | Value | Catatan |
|---|---|---|
| `NODE_ENV` | `production` | Wajib |
| `APP_TIMEZONE` | `Asia/Jakarta` | Wajib |
| `DESA_NAMA` | `Desa Melati` | Sesuaikan |
| `ADMIN_PASSWORD` | *(password kuat)* | Ganti password admin demo |
| `NUTRITION_DEMO_ALLOW_DATA_LENGKAP` | `true` (demo) / `false` (production) | |
| `DISABLE_DEMO_ACCOUNTS` | `true` | Matikan akun kader/ortu demo |
| `ML_ENABLED` | `false` | Default |
| `JWT_SECRET` | *fallback lokal* | Secret HMAC untuk tanda tangan token login stateless |

### Catatan penting soal serverless (cold start / data hilang)

- **Data hilang saat cold start.** Semua state (`store.anaks`, `store.tokens`,
  `store.konsumsis`, ...) hidup di memori instance. Saat instance di-recycle,
  store di-seed ulang dari `src/data/` → data **referensi** kembali, tetapi
  data **transaksi** (anak, pengukuran, konsumsi, token login) hilang.
- **Token login fragile.** Token disimpan di `Map` in-memory, jadi request
  berikutnya bisa mendarat di instance berbeda dan dianggap `UNAUTHENTICATED`.
  Untuk demo satu user di satu sesi biasanya masih aman, tapi tidak dijamin.
- **Solusi production:** ganti `src/store.ts` dengan adapter PostgreSQL
  (mis. `pg` / Vercel Postgres) atau Vercel KV/Upstash. Tidak ada perubahan
  di layer HTTP/API — hanya lapisan storage.

### Troubleshooting: `500 FUNCTION INVOCATION FAILED`

Gejala: halaman menampilkan *"This page is unavailable / A function needed by
this page temporarily failed / 500 FUNCTION INVOCATION FAILED"*.

**Penyebab (sudah diperbaiki di commit `3d7a27c`):** path file runtime
dihitung dengan `process.cwd()`. Di Vercel, `process.cwd()` = `/var/task`,
sedangkan `views/`, `src/data/`, dan `public/build/manifest.json` ikut
ter-bundle dengan struktur berbeda → `fs.readFileSync()` tidak menemukan file
→ function crash → 500.

**Fix yang sudah diterapkan:**

| File | Sebelum | Sesudah |
|---|---|---|
| `src/store.ts` | `path.join(process.cwd(), 'src', 'data', ...)` | `path.join(MODULE_DIR, 'data', ...)` |
| `src/views.ts` | `path.join(process.cwd(), 'views', ...)` | `path.join(MODULE_DIR, '..', 'views', ...)` |
| `src/app.ts` | `path.join(process.cwd(), 'public')` | `path.join(MODULE_DIR, '..', 'public')` |

`MODULE_DIR = path.dirname(fileURLToPath(import.meta.url))` → path relatif
terhadap lokasi file modul, valid baik di lokal maupun di `/var/task`.
`src/views.ts` juga kini memberi pesan error jelas bila view tidak ditemukan
(bukan 500 generik).

**Kalau masih 500 setelah redeploy:**

1. Buka **Vercel Dashboard → Project → Logs** (atau `vercel logs <url>`),
   cari stack trace error-nya.
2. Pastikan `vercel.json` `functions.api/index.ts.includeFiles` masih berisi
   `{src/**,views/**,public/build/manifest.json}`.
3. Redeploy tanpa cache build: `vercel --prod --force`, atau
   Settings → Deployments → ⋯ → Redeploy.
4. Pastikan tidak ada env yang mengarahkan Vite dev server —
   di Vercel `NODE_ENV` harus `production`.

---

## 6. Layanan ML (opsional, nonaktif default)

Env `ML_ENABLED`, `ML1_BASE_URL`, `ML2_BASE_URL` sudah disiapkan di `.env.example`,
tapi implementasi TypeScript saat ini **tidak memanggil** layanan ML eksternal —
rekomendasi menu memakai mesin regras lokal di `src/services/recommendation.ts`
dengan data resep hasil seed. `ML_ENABLED=false` adalah perilaku normal.

---

## 7. Testing & quality

```sh
npm run test:js      # 14 test JS (node --test tests/js/*.test.js)
npm run lint         # tsc --noEmit
npm run build        # vite build → public/build
```

Test yang ada:
- `tests/js/gizi-format.test.js` — format angka/tanggal lokal Indonesia,
  label status gizi, daftar bulan analisis
- `src/services/recommendation.test.ts` — logika filter rekomendasi
- `src/app.test.ts` — smoke test aplikasi Express

---

## 8. Deploy Vercel — checklist cepat

1. ✅ `package.json` → `typescript: "5.9.3"` (WAJIB — TS 7 crash di `@vercel/node`)
2. ✅ `vercel.json` → `includeFiles: {src/**,views/**,public/build/manifest.json}` & `rewrites`
3. ✅ `npm run build` sukses → `public/build/assets/*` + `public/build/manifest.json`
4. ✅ Path runtime modul-relatif (`MODULE_DIR`) — sudah tidak pakai `process.cwd()` (lihat §5)
5. ✅ `npm install` + `npm start` untuk cek lokal sebelum deploy
6. ⬜ `vercel login` → `vercel --prod`
7. ⬜ Set env di dashboard Vercel (lihat §5)
8. ⬜ Smoke test: buka `/`, login `admin@gizi.local`, cek `/api/v1/ping`

---

## 9. Lisensi & sumber data

- Repo: `https://github.com/zenoxyn/NutriTumbuh`
- Data standar: Permenkes No. 2 Tahun 2020 (standar antropometri anak)
- Data pangan: TKPI 2020 (komposisi pangan)
- Data resep: dataset resep gizi terstandarisasi berlabel usia & TKPI

> README ini pernah masih mendeskripsikan versi Laravel/PostgreSQL (arsip).
> Kode yang aktif di repo ini adalah versi TypeScript/Express.
