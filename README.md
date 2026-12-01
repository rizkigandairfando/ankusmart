# FINSIGHT Business Analytics

Aplikasi web analisis keuangan multi-pengguna. Setiap akun memiliki data usaha sendiri.

## Fitur
- Daftar akun, login, dan logout.
- Profil usaha dan data keuangan per bulan.
- Dashboard, grafik, rasio keuangan, insight, dan laporan.
- Impor dan ekspor CSV.
- Database SQLite dengan pemisahan data berdasarkan akun.

## Cara menjalankan
1. Instal Node.js 20 atau lebih baru.
2. Ekstrak ZIP, lalu buka terminal pada folder proyek.
3. Jalankan `npm install`.
4. Jalankan `npm start`.
5. Buka `http://localhost:3000`.

Aplikasi lokal memakai secret bawaan untuk pengembangan agar langsung bisa dicoba. Sebelum dipublikasikan, atur `NODE_ENV=production` dan `JWT_SECRET` acak minimal 32 karakter. Simpan database pada penyimpanan permanen.

Grafik menggunakan Chart.js dari CDN; bila internet tidak tersedia, bagian lain tetap dapat digunakan tetapi grafik tidak tampil.
