# NutriTumbuh

**Aplikasi web monitoring gizi anak untuk mendukung pencegahan stunting di posyandu.**

NutriTumbuh membantu kader dan orang tua memantau tumbuh kembang balita, mencatat konsumsi harian, menganalisis kecukupan gizi (AKG), serta mendapatkan rekomendasi menu. Perhitungan status gizi menggunakan Z-score antropometri sesuai standar WHO dan Permenkes No. 2 Tahun 2020.

> Proyek ini dikembangkan sebagai bagian dari Unesatech 11.

---

## Daftar Isi

- [Fitur Utama](#fitur-utama)
- [Teknologi](#teknologi)
- [Arsitektur](#arsitektur)
- [Struktur Proyek](#struktur-proyek)
- [Memulai](#memulai)
- [Akun Demo](#akun-demo)
- [Deployment](#deployment)
- [Testing](#testing)
- [Keterbatasan](#keterbatasan)
- [Referensi](#referensi)
- [Lisensi](#lisensi)

---

## Fitur Utama

| Peran | Fitur |
|---|---|
| **Orang tua** | Daftar anak, input kondisi harian dan konsumsi, riwayat pertumbuhan, grafik Z-score, rekomendasi menu, riwayat pemeriksaan |
| **Kader** | Pengukuran antropometri (BB, TB, posisi ukur), dashboard distribusi kategori pemantauan, logbook, daftar perhatian khusus |
| **Admin** | CRUD bahan makanan dan resep, impor data anak dan pengukuran via CSV, referensi standar WHO dan TKPI |

Fitur lintas peran:

- Perhitungan Z-score BB/U, TB/U, dan BB/TB dengan koreksi posisi ukur
- Analisis AKG dan agregasi konsumsi bulanan
- Rekomendasi menu berbasis filter dan ranking aturan lokal
- Autentikasi berbasis token dengan masa berlaku 24 jam

---

## Teknologi

| Lapisan | Teknologi |
|---|---|
| Bahasa | TypeScript 5.9 |
| Backend | Express 5 |
| Frontend | Vite 8, Tailwind CSS 4, JavaScript, Chart.js 4 |
| Penyimpanan | In-memory store, di-seed dari dataset CSV dan Markdown |
| Runtime | Node.js 24, tsx |
| Deployment | Vercel (serverless function) |

---

## Arsitektur

```
Browser ──► /api/v1/*        Express router (autentikasi Bearer token)
                              └─► src/store.ts (data in-memory)

Browser ──► /<halaman>       Express merender views/*.html
                              └─► menyisipkan aset dari public/build/manifest.json
```

Data referensi (standar WHO, komposisi pangan TKPI, dan resep) dimuat dari berkas di dalam repositori saat server dijalankan. Karena itu, aplikasi tidak memerlukan database eksternal untuk demo dan evaluasi.

---

## Struktur Proyek

```
api/index.ts              Entry point Vercel
server.ts                 Entry point server lokal (dev dan production)
src/
  app.ts                  Inisialisasi aplikasi Express dan rute halaman
  store.ts                Penyimpanan in-memory dan seeder data
  config.ts               Konfigurasi AKG, kategori status gizi, dan ambang Z-score
  routes/api.ts           Endpoint /api/v1
  services/
    zscore.ts             Perhitungan Z-score dan koreksi posisi ukur
    nutrition.ts          Analisis AKG dan agregasi bulanan
    recommendation.ts     Filter dan ranking rekomendasi menu
  data/                   Dataset sumber (standar WHO, TKPI, resep)
views/                    Template HTML halaman
resources/                CSS dan JavaScript sisi klien
public/                   Aset statis dan hasil build
tests/js/                 Test JavaScript
docs/                     Kontrak API, deviasi SKPL, dan dokumentasi operasional
```

---

## Memulai

### Prasyarat

- Node.js 24 atau lebih baru
- npm (atau Bun, karena repositori menyertakan `bun.lock`)

### Instalasi

```sh
git clone https://github.com/zenoxyn/NutriTumbuh.git
cd NutriTumbuh
npm install
```

### Konfigurasi

Salin berkas contoh environment, lalu sesuaikan nilainya:

```sh
cp .env.example .env
```

| Variabel | Default | Keterangan |
|---|---|---|
| `PORT` | `3000` | Port server lokal |
| `NODE_ENV` | `development` | Gunakan `production` untuk mode tanpa Vite dev server |
| `APP_TIMEZONE` | `Asia/Jakarta` | Zona waktu untuk tanggal lokal |
| `DESA_NAMA` | `Desa Melati` | Nama desa pada seeder wilayah |
| `ADMIN_PASSWORD` | *(kosong)* | Jika kosong, password demo `AdminGizi123` dipakai |
| `DISABLE_DEMO_ACCOUNTS` | `false` | Set `true` untuk menonaktifkan akun demo |
| `NUTRITION_DEMO_ALLOW_DATA_LENGKAP` | `true` | Mengizinkan resep berlabel `DATA_LENGKAP` pada mode demo |
| `ML_ENABLED` | `false` | Opsional, saat ini belum digunakan |

### Menjalankan

```sh
# Mode development (Vite HMR + Express)
npm run dev

# Mode production lokal
npm run build
npm start
```

Buka `http://localhost:3000`.

---

## Akun Demo

Akun berikut dibuat otomatis saat server dijalankan:

| Peran | Email | Password |
|---|---|---|
| Admin | `admin@gizi.local` | `AdminGizi123` |
| Kader | `kader@gizi.local` | `KaderGizi123` |
| Orang tua | `ortu@gizi.local` | `OrtuGizi123` |

Akun kader dan orang tua sudah memiliki data anak contoh sehingga dashboard langsung terisi.

> **Catatan keamanan:** untuk lingkungan production, atur `ADMIN_PASSWORD` dan set `DISABLE_DEMO_ACCOUNTS=true`.

---

## Deployment

Proyek ini dikonfigurasi untuk Vercel melalui `vercel.json`.

```sh
vercel login
vercel --prod
```

Atau hubungkan repositori GitHub di dashboard Vercel dengan pengaturan:

- **Framework Preset:** Other
- **Build Command:** `npm run build`
- **Output Directory:** `public`

Pastikan variabel `NODE_ENV=production` dan `APP_TIMEZONE=Asia/Jakarta` sudah diatur di dashboard.

---

## Testing

```sh
npm run test:js    # Test JavaScript (node --test)
npm run lint       # Pemeriksaan tipe dengan tsc --noEmit
npm run build      # Build aset dengan Vite
```

Cakupan pengujian saat ini meliputi format angka dan tanggal lokal Indonesia, label status gizi, logika filter rekomendasi, dan smoke test aplikasi Express.

---

## Keterbatasan

Versi ini dirancang untuk demo, presentasi, dan evaluasi fitur. Beberapa batasan yang perlu diperhatikan:

- **Penyimpanan volatil.** Data transaksi (anak, pengukuran, konsumsi, dan token login) disimpan di memori. Data akan hilang saat server dimulai ulang atau instance serverless di-recycle.
- **Sesi tidak persisten.** Token login disimpan di memori proses, sehingga tidak cocok untuk deployment multi-instance tanpa penyimpanan bersama.
- **Layanan ML belum diintegrasikan.** Rekomendasi menu menggunakan mesin aturan lokal.

**Pengembangan lanjutan:** mengganti lapisan `src/store.ts` dengan adapter PostgreSQL (misalnya `pg` atau Vercel Postgres) atau Redis/KV. Lapisan HTTP dan API tidak perlu diubah.

---

## Referensi

- Permenkes No. 2 Tahun 2020 tentang Standar Antropometri Anak
- TKPI 2020 (Tabel Komposisi Pangan Indonesia)
- Dataset resep gizi terstandarisasi berlabel usia dan TKPI
- SKPL Sistem Monitoring Gizi Anak Stunting v2.0
- Dokumentasi tambahan: [`docs/kontrak-api.md`](docs/kontrak-api.md) dan [`docs/deviasi-skpl.md`](docs/deviasi-skpl.md)

---

## Lisensi

Lisensi belum ditentukan. Tambahkan berkas `LICENSE` sebelum repositori dipublikasikan secara terbuka.

---

## Penulis

**Novanda Ega Arenta**
Mahasiswa Teknik Informatika, Universitas Negeri Surabaya (UNESA)
