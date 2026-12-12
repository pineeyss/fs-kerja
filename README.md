# AkutuStocks Backend

Backend API untuk aplikasi AkutuStocks, sistem monitoring dan manajemen persediaan barang pada beberapa gudang.

## Teknologi
- Node.js
- Express.js
- PostgreSQL
- Upstash Redis
- JSON Web Token (JWT)
- Joi
- Multer
- XLSX

## Fitur
- Autentikasi dan manajemen pengguna
- Manajemen produk dan gudang
- Monitoring persediaan barang
- Transaksi stok masuk, keluar, pindah, dan penyesuaian
- Stock opname dan validasi hasil pemeriksaan
- Import data persediaan
- Notifikasi dan pengingat pemeriksaan stok
- Dashboard dan laporan
- Integrasi layanan AI
- Autentikasi akses dashboard Streamlit

## Persyaratan
- Node.js dan npm
- Database PostgreSQL
- Akun Upstash Redis
- Konfigurasi layanan AI AkutuStocks

## Instalasi
Install dependency dengan perintah:

```bash
npm install
```

Salin `.env.example` menjadi `.env`, lalu isi konfigurasi sesuai environment masing-masing.

## Konfigurasi Environment

| Variabel | Keterangan |
|---|---|
| PORT | Port server backend |
| DATABASE_URL | Connection string PostgreSQL |
| JWT_SECRET | Secret untuk JWT |
| JWT_EXPIRES_IN | Masa berlaku JWT |
| AI_SERVICE_URL | Base URL layanan AI |
| AI_SERVICE_KEY | API key layanan AI |
| UPSTASH_REDIS_REST_URL | URL Upstash Redis |
| UPSTASH_REDIS_REST_TOKEN | Token Upstash Redis |

Base URL layanan AI: `https://akutustocks-ai.vercel.app`

## Menjalankan Backend

Mode development:

```bash
npm run dev
```

Mode production:

```bash
npm start
```

## Struktur Folder

```text
src/
├── config/
├── controllers/
├── middlewares/
├── routes/
├── services/
├── validations/
├── app.js
└── server.js
```

## Catatan
- Jangan mengunggah file `.env` atau kredensial ke repository.
- Gunakan `.env.example` sebagai referensi konfigurasi.
- Pastikan seluruh environment variable sudah diatur sebelum menjalankan backend.
