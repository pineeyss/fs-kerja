# AkutuStocks Frontend

Antarmuka web AkutuStocks untuk Owner, SPV, dan Staff. Bagian `frontend/akutustocks-frontend` dari [monorepo AkutuStocks](../../README.md), dikerjakan jalur AI Full-Stack. Frontend hanya memanggil [backend](../../backend/README.md); layanan AI tidak pernah dipanggil langsung dari browser.

## Teknologi

React 19, Vite, Tailwind CSS 4, React Router, Axios, TanStack Query, react-hook-form + zod, Recharts, Sonner, lucide-react. Dashboard analisis (Streamlit) ditampilkan di halaman Laporan & Analisis dan dapat dibuka di tab baru.

## Halaman per peran

| Halaman | Owner | SPV | Staff |
|---|:-:|:-:|:-:|
| Dashboard | ya | ya | ya |
| Manajemen Akun (`/akun`) | ya | | |
| Manajemen Data Barang dan Monitoring Selisih (`/barang`, `/barang/selisih`) | ya | ya | |
| Import Kasir Pintar (`/import`) | | ya | |
| Validasi Aktivitas Staff (`/aktivitas-staff`) | | ya | |
| Manajemen Stok, Input Transaksi, Stok Opname, Status Pelaporan | | | ya |
| Laporan & Analisis (`/laporan`) | ya | ya | |
| Riwayat Aktivitas, Notifikasi, Profil | ya | ya | ya |
| Asisten AI (tombol mengambang) | ya | ya | ya |

Halaman publik: `/login` dan `/aktivasi?token=...` (membuat kata sandi dari tautan aktivasi yang dikirim Owner secara manual). Pengguna yang membuka halaman di luar perannya diarahkan ke `/403`. Definisi rute dan menu ada di satu tempat: `src/lib/navigation.js`. Pembatasan ini hanya untuk kenyamanan pengguna; backend tetap memeriksa peran di setiap endpoint.

## Menjalankan

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev
```

| Perintah | Fungsi |
|---|---|
| `npm run dev` | server pengembangan Vite |
| `npm run build` | build produksi ke `dist/` |
| `npm run preview` | pratinjau hasil build |
| `npm run lint` | pemeriksaan kode (oxlint) |

## Konfigurasi (`.env`)

| Variabel | Fungsi |
|---|---|
| `VITE_API_BASE_URL` | URL backend, mis. `http://localhost:3000/api/v1` |
| `VITE_USE_MOCK` | `true` memakai data contoh tanpa backend. **Harus `false` pada produksi** |
| `VITE_STREAMLIT_URL` | URL dashboard analisis Streamlit (kosongkan bila belum ada) |

## Deploy

Vercel dengan Root Directory `frontend/akutustocks-frontend`. `vercel.json` mengarahkan semua rute ke `index.html` agar rute sisi klien (mis. `/aktivasi`) bisa dibuka langsung. Isi variabel di atas pada pengaturan proyek Vercel. Pastikan `FRONTEND_URL` di backend sama dengan URL frontend ini, karena dipakai pada tautan email aktivasi.

## Asisten AI

Tombol mengambang membuka panel tanya jawab (`src/features/ai`). Panel memanggil `POST /api/v1/ai/ask` pada backend, lalu menampilkan jawaban beserta label sumber ("Data database" atau "Panduan AkutuStocks") dan intent. Pertanyaan di luar konteks ditolak sopan. Jika backend atau layanan AI tidak terjangkau, panel menampilkan pesan galat dan aplikasi tetap berjalan.

## Pengujian

Hasil uji pada aplikasi yang sudah deploy ada di [`../../docs/pengujian.md`](../../docs/pengujian.md) (22 skenario: 20 lulus, 2 lulus sebagian: FS-20 dan FS-21). Perbaikan yang masih terbuka:

- Tata letak ponsel: dashboard Streamlit pada menu Analisis sedikit terpotong; tabel, dashboard, dan pop-up yang berpotensi terpotong perlu dirapikan (FS-19, lulus dengan catatan).
- Pesan galat jaringan belum seragam di setiap menu (FS-20).
- Email aktivasi otomatis belum aktif karena domain pengirim belum diverifikasi; aktivasi memakai tautan yang disalin dan dikirim Owner secara manual (FS-21).

## Struktur folder

```text
src/
├── app/            router dan provider
├── components/     layout, UI umum
├── features/       halaman per fitur (auth, dashboard, products, imports, discrepancies, ai, ...)
├── lib/            navigation.js, constants
├── pages/
└── services/api/   klien API per modul dan data contoh (mock)
streamlit_app/      salinan dashboard Streamlit untuk pengembangan
```