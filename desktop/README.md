# Loadikator HSG untuk komputer (Windows dan Linux)

Pembungkus Electron yang membuka https://loadicator-hsg.web.app (otomatis pindah ke https://loadicatorhsg.com bila domain itu sudah hidup).
Isi aplikasi tetap dari internet: pembaruan `index.html` langsung ikut, tidak perlu memasang ulang.

- Dibangun lewat GitHub Actions "Bangun aplikasi desktop" (hanya manual) ke rilis `desktop-terbaru`.
- Windows: `Loadikator-HSG-Setup-…-windows-x64.exe` (pemasang) atau `…-portable.exe` (langsung jalan).
  Belum bertanda tangan digital, jadi SmartScreen menampilkan peringatan: klik "Info selengkapnya" > "Tetap jalankan".
- Linux: `….AppImage` (beri izin jalan: `chmod +x`) atau `….deb` (`sudo apt install ./berkas.deb`).
- Naikkan `version` di package.json hanya bila pembungkusnya berubah.
