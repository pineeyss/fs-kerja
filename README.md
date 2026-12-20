# AkutuStocks Backend

REST API untuk AkutuStocks, aplikasi pemantauan stok per gudang dan penanganan selisih barang untuk UMKM AkutuSocks. Bagian `backend/` dari [monorepo AkutuStocks](../README.md), dikerjakan jalur AI Full-Stack.

Semua endpoint berada di bawah `/api/v1`. Akses dibatasi oleh JWT dan peran pengguna: **Owner**, **SPV**, dan **Staff**.

## Teknologi

| Kebutuhan | Teknologi |
|---|---|
| Server | Node.js, Express 5 |
| Database | PostgreSQL (Supabase) |
| Autentikasi | JSON Web Token, bcryptjs |
| Validasi | Joi |
| Impor berkas dan foto produk | multer, xlsx |
| Penyimpanan foto produk | Supabase Storage (bucket `product-images`) |
| Tiket dashboard Streamlit | Upstash Redis |
| Email aktivasi akun (opsional, tidak aktif pada MVP) | Resend |
| Layanan AI | memanggil [`../ai`](../ai/README.md) dengan header `X-API-Key` |

## Fitur

- Autentikasi, aktivasi akun lewat tautan yang disalin Owner, dan manajemen pengguna (Owner)
- Produk (dengan foto JPG, PNG, atau WebP maksimal 2 MB), gudang, dan inventaris per gudang dan rak
- Transaksi stok: masuk, keluar, pindah, dan penyesuaian, dengan penolakan bila stok tidak cukup
- Validasi aktivitas Staff oleh SPV (terima atau tolak dengan catatan)
- Stok opname fisik dan kasus selisih (hitung ulang dan validasi)
- Impor berkas ekspor Kasir Pintar (`.csv`/`.xlsx`): pratinjau, pencocokan, lalu konfirmasi
- Notifikasi dan pengingat pemeriksaan stok, dashboard, dan laporan ringkasan stok
- Asisten AI: meneruskan pertanyaan ke layanan AI dan menjawab dari data database. Pertanyaan tentang produk yang sudah dihapus dijawab bahwa produk tidak tersedia pada inventaris aktif
- Tiket akses ke dashboard analisis Streamlit

## Peran dan akses

| Peran | Akses utama |
|---|---|
| Owner | kelola akun, dashboard, laporan, data barang dan selisih |
| SPV | validasi aktivitas Staff, impor Kasir Pintar, dashboard, laporan, data barang dan selisih |
| Staff | transaksi stok, stok opname, status pelaporan, tanya jawab AI |
| Semua peran | riwayat aktivitas, notifikasi, profil, asisten AI |

Pembatasan peran diperiksa di backend (`middlewares/authorize.js`). Pembatasan di frontend hanya untuk kenyamanan pengguna.

## Endpoint

| Prefix | Fungsi |
|---|---|
| `/auth` | `POST /login`, `GET /activation`, `POST /activate`, `GET /me`, `PATCH /password`, `POST /streamlit-ticket`, `POST /streamlit-ticket/exchange` |
| `/users` | CRUD pengguna dan `POST /:id/resend-activation` (Owner); tautan aktivasi dikembalikan sebagai `activation_url` |
| `/products`, `/warehouses`, `/inventory` | data barang, gudang, dan stok per gudang. `POST` dan `PUT /products` menerima `multipart/form-data` dengan berkas `image`; `remove_image=true` menghapus foto |
| `/stock-transactions` | daftar dan pencatatan transaksi stok |
| `/activity-reviews` | daftar dan keputusan SPV atas aktivitas Staff |
| `/stock-counts` | stok opname, dan `/discrepancies` untuk kasus selisih (hitung ulang, validasi) |
| `/imports` | `POST /preview`, `POST /:id/confirm`, `GET /` riwayat impor |
| `/notifications` | daftar, tandai dibaca, tandai semua dibaca |
| `/dashboard`, `/reports` | ringkasan dashboard dan `GET /reports/stock-summary` |
| `/ai` | `POST /ask`: klasifikasi intent, ambil data, jawab (lewat layanan AI), simpan log |

Alur `/ai/ask`: backend memanggil `/predict-intent`, mengambil data sesuai intent dari database, memanggil `/ask` pada layanan AI, lalu menyimpan log inferensi. Semua intent, termasuk `prosedur_stok` (dijawab lewat RAG), diteruskan ke layanan AI. Kontrak API layanan AI: [`../ai/docs/kontrak-api.md`](../ai/docs/kontrak-api.md).

## Persyaratan

- Node.js dan npm
- Database PostgreSQL (Supabase)
- Akun Upstash Redis
- Bucket Supabase Storage bernama `product-images` (publik, agar foto bisa ditampilkan lewat URL)
- Akun Resend dengan domain pengirim terverifikasi (opsional; hanya bila ingin mengirim email aktivasi otomatis)
- Kunci layanan AI (`AI_SERVICE_KEY`) dari tim AI

## Instalasi

```bash
npm install
cp .env.example .env     # Windows: copy .env.example .env
```

Isi `.env` sesuai tabel di bawah.

## Konfigurasi environment

| Variabel | Keterangan |
|---|---|
| `PORT` | port server |
| `DATABASE_URL` | connection string PostgreSQL |
| `JWT_SECRET` | secret untuk JWT |
| `JWT_EXPIRES_IN` | masa berlaku JWT |
| `AI_SERVICE_URL` | base URL layanan AI, tanpa garis miring di akhir dan tanpa `/ask` |
| `AI_SERVICE_KEY` | sama dengan `SERVICE_API_KEY` di layanan AI |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Redis untuk tiket Streamlit |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase Storage untuk foto produk. Kunci service role hanya untuk backend, jangan dimasukkan ke frontend atau repositori |
| `RESEND_API_KEY` | (opsional) kunci API Resend |
| `EMAIL_FROM` | (opsional) alamat pengirim email aktivasi |
| `FRONTEND_URL` | URL frontend, dipakai membentuk tautan aktivasi (`/aktivasi?token=...`) |

Jika `AI_SERVICE_URL` atau `AI_SERVICE_KEY` salah, pengguna melihat pesan layanan AI tidak tersedia, dan log layanan AI di Vercel menampilkan 401.

## Menjalankan

```bash
npm run dev      # pengembangan
npm start        # produksi
```

Skrip bantu di `scripts/`: `create-owner.js` (membuat akun Owner pertama), `test-db.js` (cek koneksi database), `backfill-rack-location.js`.

## Deploy

Backend dihosting di Vercel (https://akutustocks-backend.vercel.app/, base URL `/api/v1`). Semua variabel pada tabel konfigurasi diisi di pengaturan proyek Vercel, bukan di repositori. Pastikan `FRONTEND_URL` sama dengan URL frontend dan `AI_SERVICE_URL` mengarah ke https://akutustocks-ai.vercel.app.

## Struktur folder

```text
src/
├── config/
├── controllers/
├── middlewares/
├── routes/
├── services/       termasuk ai-client, ai-data, email, streamlit-auth
├── validations/
├── app.js
└── server.js
scripts/
```

## Aktivasi akun

Saat Owner membuat akun atau meminta kirim ulang aktivasi, backend mengembalikan tautan aktivasi (`activation_url`). Frontend menampilkannya di pop-up dengan tombol "Salin link", lalu Owner mengirimkannya secara manual ke pengguna. Pengiriman email otomatis lewat Resend sudah dikodekan (`src/services/email.service.js`) tetapi belum aktif: Resend hanya mengizinkan kirim ke alamat terdaftar sampai domain pengirim diverifikasi, dan MVP belum memiliki domain khusus. Bila domain sudah ada, isi `RESEND_API_KEY` dan `EMAIL_FROM` untuk mengaktifkannya.

## Pengujian

Hasil uji Full-Stack dan Gen AI pada aplikasi yang sudah deploy ada di [`../docs/pengujian.md`](../docs/pengujian.md): 22 skenario FS (20 lulus, 2 lulus sebagian) dan 16 skenario AE.

Masalah yang masih terbuka dari pengujian:

- Email aktivasi otomatis belum aktif karena domain pengirim belum diverifikasi; aktivasi memakai tautan yang disalin dan dikirim Owner secara manual (FS-21).
- Log inferensi tersimpan di `ai_inference_logs` (AE-16, lulus), tetapi kolom `source` dan `notice_code` belum disimpan sehingga log tidak membedakan jawaban database, RAG, atau fallback.

## Catatan

- Seluruh data adalah data contoh, bukan data operasional AkutuSocks.
- Pastikan semua variabel environment terisi sebelum menjalankan backend.