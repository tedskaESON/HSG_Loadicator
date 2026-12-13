# Panduan: pembayaran PRO otomatis Loadikator (v76)

Alurnya: pengguna memilih paket di menu Akun (**Rp120.000/30 hari**, **Rp300.000/3 bulan**, **Rp500.000/6 bulan**, **Rp1.000.000/1 tahun**), lalu membayar di halaman Midtrans (QRIS bisa dipindai GoPay, OVO, DANA, ShopeePay, LinkAja, dan m-banking). Setelah lunas, Midtrans mengabari server kecil (Cloudflare Worker). Server memeriksa ulang ke Midtrans, lalu menambah masa PRO pengguna di Firestore: +30 hari, +3 bulan, +6 bulan, atau +1 tahun dari tanggal PRO terakhir. Mas Eson tidak perlu mengaktifkan manual.

Firebase tetap di paket gratis Spark, karena server berjalan di Cloudflare Workers (gratis 100.000 permintaan per hari).

Ada empat langkah yang hanya bisa Mas Eson lakukan sendiri, karena butuh identitas dan rekening Mas Eson. Semuanya bisa dari HP lewat Chrome (pakai "Situs desktop" bila tampilan terpotong).

---

## Langkah 1. Daftar Midtrans (perorangan)

1. Buka https://dashboard.midtrans.com/register, daftar dengan email.
2. Pilih jenis usaha **Individu/Perorangan**. Siapkan: **KTP**, **NPWP**, **rekening bank atas nama sendiri** (untuk pencairan dana), nama usaha (misalnya "Loadikator HSG"), dan alamat situs `https://loadicator-hsg.web.app`.
3. Tunggu verifikasi Midtrans (biasanya beberapa hari kerja). Pastikan **QRIS** dan **GoPay** aktif di menu metode pembayaran.
4. Sambil menunggu, akun **Sandbox** (mode uji) sudah bisa dipakai untuk mencoba tanpa uang sungguhan.

Biaya Midtrans: QRIS 0,7% per transaksi berhasil (Rp840 untuk Rp120.000, Rp7.000 untuk Rp1.000.000). Tidak ada biaya bulanan. Biaya dipotong dari dana yang Mas Eson terima, harga ke pengguna tetap.

Ambil kunci: Dashboard Midtrans > **Settings > Access Keys** > salin **Server Key**.
- Server Key sandbox diawali `SB-Mid-server-` (untuk uji coba).
- Server Key produksi diawali `Mid-server-` (pembayaran sungguhan).
Server otomatis mengenali mode dari awalan kunci ini.

## Langkah 2. Kunci service account Firebase

Ini supaya server boleh menulis status PRO (aturan Firestore melarang aplikasi menulisnya sendiri).

1. Buka https://console.firebase.google.com > proyek **loadicator-hsg** > ikon gerigi > **Project settings** > tab **Service accounts**.
2. Ketuk **Generate new private key** > **Generate key**. Berkas JSON terunduh.
3. Buka berkas itu (misalnya dengan aplikasi Files lalu "Buka dengan" Chrome atau editor teks), salin **seluruh isinya**.
4. Jangan kirim berkas ini ke siapa pun, termasuk lewat chat. Hanya tempel di GitHub (langkah 4).

## Langkah 3. Akun Cloudflare (gratis)

1. Daftar di https://dash.cloudflare.com/sign-up (cukup email).
2. Buka **Workers & Pages** sekali, pilih nama subdomain `workers.dev` (misalnya `loadikator`).
3. **Account ID**: di halaman Workers & Pages, kolom kanan "Account ID", salin.
4. **API Token**: ikon profil > **My Profile > API Tokens > Create Token** > template **Edit Cloudflare Workers** > Continue > Create Token. Salin token (hanya tampil sekali).

## Langkah 4. Isi secret di GitHub

Buka https://github.com/tedskaESON/HSG_Loadicator/settings/secrets/actions > **New repository secret**, buat empat secret:

| Nama | Isi |
|---|---|
| `CLOUDFLARE_API_TOKEN` | token dari langkah 3.4 |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID dari langkah 3.3 |
| `MIDTRANS_SERVER_KEY` | Server Key dari langkah 1 (mulai dengan sandbox dulu) |
| `FIREBASE_ADMIN_SA` | seluruh isi berkas JSON dari langkah 2 |

Lalu buka tab **Actions** > **Terbit Worker pembayaran** > **Run workflow**. Bila hijau, server sudah hidup di `https://loadikator-bayar.<subdomain>.workers.dev`.

## Langkah 5. Sambungkan (di aplikasi dan Midtrans)

1. Di Loadikator (akun admin): menu **Admin** > kartu **Pembayaran otomatis (Midtrans)** > isi alamat server `https://loadikator-bayar.<subdomain>.workers.dev` > ketuk **Tes server** (harus muncul "Server tersambung. Kunci lengkap") > centang **Aktif** > **Simpan**.
2. Di dashboard Midtrans > **Settings > Payment > Notification URL** (atau Configuration): isi **Payment Notification URL** dengan alamat server ditambah `/notif`, contoh `https://loadikator-bayar.loadikator.workers.dev/notif`. Kartu admin juga menampilkan alamat ini.
3. Coba bayar dengan mode sandbox memakai simulator QRIS Midtrans. Status PRO harus berubah sendiri.
4. Setelah Midtrans menyetujui akun produksi: ganti secret `MIDTRANS_SERVER_KEY` dengan kunci produksi, jalankan lagi **Run workflow**, isi Notification URL di dashboard produksi, lalu **Tes server** lagi (mode harus "produksi").

---

## Catatan jujur

- "Perpanjang otomatis" di sini artinya: begitu lunas, PRO langsung aktif atau diperpanjang tanpa campur tangan admin. QRIS dan e-wallet **tidak bisa memotong saldo otomatis tiap bulan**. Pengguna membayar lagi sendiri; aplikasi menampilkan pengingat 7 hari sebelum PRO berakhir.
- Google Pay tidak dipakai: di Indonesia Google Pay tidak terhubung ke GoPay/OVO/DANA, dan QRIS sudah mencakup semua dompet digital serta m-banking.
- Tombol admin +30 hari / +3 bulan / +6 bulan / +1 tahun tetap ada untuk pembayaran manual atau koreksi.
- Bila webhook terlambat, aplikasi juga menanyakan status ke server saat pengguna kembali dari halaman bayar (tombol **Cek pembayaran**). Satu pembayaran hanya bisa menambah masa PRO sekali (tercatat di koleksi Firestore `bayar`).
