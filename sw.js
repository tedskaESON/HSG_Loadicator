/* Service worker Loadikator HSG: simpan aplikasi untuk offline, perbarui sendiri saat ada sinyal. */
const VER = 'hsg-v89';
const APP = ['./', './index.html', './manifest.json', './topik-kru.json', './game_database.json', './rpg_model.json', './perompak_model.json', './masuk/latar.jpg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];
// Peta kapal 3D (v349): gagal satu tidak menggagalkan pemasangan.
const PETA = ['./peta/a1_Lm2.webp', './peta/a2_Lm1b.webp', './peta/a3_Lm1a.webp', './peta/a4_L0Ba.webp', './peta/a4_L0Bb.webp', './peta/a5_L0a.webp', './peta/a6_L0b.webp', './peta/b_L3.webp', './peta/b_L4.webp', './peta/b_L5.webp', './peta/b_L6.webp', './peta/b_L7.webp', './peta/b_L8.webp', './peta/c_L1a.webp', './peta/c_L1b.webp', './peta/c_L1c.webp', './peta/d_L2a.webp', './peta/d_L2b.webp', './peta/d_L2c.webp', './peta/peta.js', './peta/peta.json'];
const LIB = [
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
];
const LIB_HOSTS = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VER);
    await c.addAll(APP);
    await Promise.all(PETA.map(u => c.add(u).catch(() => {})));
    // Pustaka CDN: gagal satu tidak menggagalkan pemasangan.
    await Promise.all(LIB.map(u => c.add(new Request(u, { mode: 'cors' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = await caches.keys();
    const cur = await caches.open(VER);
    for (const k of old) if (k !== VER && k.startsWith('hsg-')) {
      // Pindahkan pustaka CDN dari cache lama agar tidak perlu unduh ulang.
      const oc = await caches.open(k);
      for (const r of await oc.keys()) if (LIB_HOSTS.includes(new URL(r.url).host) && !(await cur.match(r))) await cur.put(r, await oc.match(r));
      await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

function timeout(ms) { return new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms)); }

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  // Pemberitahuan pembaruan selalu dari jaringan, tidak dari cache.
  if (u.origin === location.origin && u.pathname.endsWith('/pembaruan.json')) return;
  // Video/foto galeri: langsung dari jaringan (berkas besar, permintaan Range), tidak disimpan di cache.
  if (u.origin === location.origin && (u.pathname.includes('/galeri/') || u.pathname.endsWith('/masuk/latar.mp4') || u.pathname.includes('/panduan/') || u.pathname.includes('/edukasi/') || u.pathname.includes('/privasi/') || u.pathname.includes('/hapus-akun/'))) return;
  // Halaman aplikasi: jaringan dulu (versi terbaru), cadangan dari cache bila tanpa sinyal.
  if (u.origin === location.origin) {
    const page = r.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('/index.html');
    if (page) {
      e.respondWith((async () => {
        const c = await caches.open(VER);
        try {
          const res = await Promise.race([fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' }), timeout(8000)]);
          if (res && res.ok) { c.put('./index.html', res.clone()); return res; }
          throw new Error('bad');
        } catch (_) {
          return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
        }
      })());
      return;
    }
    // Topik kru dan database RPG: jaringan dulu supaya isi baru langsung dipakai, cadangan dari cache saat luring.
    const data = ['topik-kru.json', 'game_database.json'].find(n => u.pathname.endsWith('/' + n));
    if (data) {
      e.respondWith((async () => {
        const c = await caches.open(VER);
        try { const res = await Promise.race([fetch(r.url, { cache: 'no-cache' }), timeout(8000)]); if (res && res.ok) { c.put('./' + data, res.clone()); return res; } throw new Error('bad'); }
        catch (_) { return (await c.match('./' + data)) || Response.error(); }
      })());
      return;
    }
    e.respondWith(caches.match(r, { ignoreSearch: true }).then(m => m || fetch(r).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(VER).then(c => c.put(r, cp)); }
      return res;
    })));
    return;
  }
  // Pustaka CDN dan huruf: cache dulu (berkas berversi, tidak berubah).
  if (LIB_HOSTS.includes(u.host)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => {
      if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(VER).then(c => c.put(r, cp)); }
      return res;
    })));
  }
});
