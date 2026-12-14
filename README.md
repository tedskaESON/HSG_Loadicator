# Loadikator KM. Hijau Segar (SPIL)

Aplikasi loadicator (stabilitas, bayplan, alarm, dan laporan) untuk KM. Hijau Segar dalam satu berkas `index.html`.

- Versi: v82 (14 Des 2026), PWA: bisa dipasang di HP/PC dan jalan offline
- Buka langsung: https://loadicatorhsg.com/ (Firebase Hosting, domain sendiri). Alamat lama (github.io, loadicator-hsg.web.app) otomatis dialihkan ke sana beserta isian di perangkat, setelah domain baru hidup dengan SSL.
- Isian pengguna tersimpan di browser masing-masing perangkat. Untuk pindah perangkat, gunakan menu Berkas (Simpan/Buka `.cld`).
- Tampilan 3D memuat three.js dari CDN. Di GitHub Pages, `sw.js` (service worker) menyimpannya bersama aplikasi saat pertama dibuka dengan internet, sesudah itu jalan tanpa sinyal.
- Pasang di HP: buka alamat di atas lewat Chrome (Android) lalu tombol "Pasang aplikasi" atau menu ⋮ > Instal aplikasi; di iPhone lewat Safari > Bagikan > Tambah ke Layar Utama. Bila tautan terbuka di dalam WhatsApp, ketuk "Buka di Chrome" atau "Salin tautan" pada bilah bawah. Di HP, tombol ☰ membuka lembar menu (cari menu, kategori, ikon) termasuk Berkas, Salin tautan, dan Bagikan (tetap ada setelah terpasang).
- Berkas PWA: `manifest.json`, `sw.js`, `icons/`. Saat menerbitkan versi baru, cukup ganti `index.html`; aplikasi terpasang memperbarui sendiri saat ada sinyal.

Repositori ini adalah cadangan dan tempat terbit GitHub Pages. Untuk memperbarui, ganti `index.html` dengan versi terbaru.


Terbit otomatis: setiap push ke `main`, GitHub Action `.github/workflows/firebase-hosting.yml` menerbitkan ke Firebase Hosting (secret repo `FIREBASE_SERVICE_ACCOUNT` sudah dipasang). Setelan hosting ada di `firebase.json`.

Pembayaran PRO otomatis (v76): folder `bayar/` berisi server kecil (Cloudflare Worker, gratis) yang membuat tagihan Midtrans (QRIS, GoPay, ShopeePay, dll.) dan, setelah Midtrans mengabarkan lunas, menambah `proSampai` pengguna di Firestore (+1 bulan Rp150.000 / +1 tahun Rp1.500.000). Diterbitkan oleh `.github/workflows/bayar-worker.yml`, butuh secret `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `MIDTRANS_SERVER_KEY`, `FIREBASE_ADMIN_SA`. Panduan lengkap: `bayar/PANDUAN.md`.

Pemberitahuan pembaruan (v76): sebelum memperbarui, ubah `pembaruan.json` menjadi `{"aktif": true, "menit": 10, "pesan": "", "mulai": <waktu sekarang dalam milidetik>}` lalu push; pengguna melihat kotak "Aplikasi sedang dalam pembaruan". Setelah selesai, kembalikan `"aktif": false`. Admin juga bisa menyalakannya dari halaman Admin aplikasi (disimpan di Firestore `config/pemeliharaan`).


Beranda, panduan, dan galeri (v77): aplikasi dibuka di halaman Beranda (Ship Particular, ikon menu cepat, galeri, panduan unduh). Video kampanye ada di folder `galeri/` (Firebase Hosting) dan didaftarkan di `KAMPANYE` dalam `index.html`. Postingan pengguna disimpan di Firestore `galeri/{id}` dan potongannya di `galeri/{id}/isi/{n}` (gratis, tanpa Firebase Storage). Aturan server ada di `firestore.rules` (bagian galeri wajib dipasang di Firebase Console > Firestore > Rules).

## APK Android (TWA)
- Folder `android/`: pembungkus Trusted Web Activity yang membuka https://loadicatorhsg.com (paket `com.loadicatorhsg.app`, Android 7.0+).
- GitHub Action "Bangun APK Android" membangun APK/AAB **tanpa tanda tangan** ke rilis `apk-terbaru`; tanda tangan dibuat di luar repo (kunci tidak boleh masuk repo publik).
- `.well-known/assetlinks.json` (sidik jari SHA-256 kunci rilis) terbit lewat Firebase Hosting agar bilah alamat hilang. Bila nanti lewat Play Store (Play App Signing), tambahkan sidik jari kunci Play ke berkas itu.
