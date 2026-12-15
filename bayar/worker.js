/*
 * Loadikator HSG: pembayaran PRO otomatis (Midtrans Snap -> Firestore).
 * Berjalan di Cloudflare Workers (gratis), jadi Firebase tetap di paket Spark.
 *
 * Rute:
 *   POST /bayar  {paket:'b1'|'b3'|'b6'|'th', kembali}  + header Authorization: Bearer <Firebase ID token>
 *                -> membuat transaksi Snap, membalas {url, order_id}
 *   POST /cek    {order_id}  + Authorization  -> cek status ke Midtrans, aktifkan PRO bila lunas
 *   POST /notif  (webhook dari Midtrans)      -> cek tanda tangan + status, aktifkan PRO bila lunas
 *
 * Secret (diisi lewat GitHub Actions, tidak pernah ada di repo):
 *   MIDTRANS_SERVER_KEY  kunci server Midtrans (SB-Mid-server-... = sandbox/uji, Mid-server-... = produksi)
 *   FIREBASE_ADMIN_SA    isi berkas JSON kunci service account (firebase-adminsdk) proyek loadicator-hsg
 */

export const PROJECT = 'loadicator-hsg';
// Paket (v79): kode huruf dipakai di order_id. B dan T = paket lama (sebelum v79), tetap dihormati untuk order yang sudah dibuat.
export const PAKET = {
  b1: { kode: 'M', h: 120000, nama: 'Loadikator PRO 30 hari', hari: 30 },
  b3: { kode: 'Q', h: 300000, nama: 'Loadikator PRO 3 bulan', bulan: 3 },
  b6: { kode: 'S', h: 500000, nama: 'Loadikator PRO 6 bulan', bulan: 6 },
  th: { kode: 'Y', h: 900000, nama: 'Loadikator PRO 1 tahun', bulan: 12 },
  bulan: { kode: 'B', h: 150000, nama: 'Loadikator PRO 1 bulan', bulan: 1, lama: true },
  tahun: { kode: 'T', h: 1500000, nama: 'Loadikator PRO 1 tahun', bulan: 12, lama: true }
};
export const HARGA = Object.fromEntries(Object.entries(PAKET).map(([k, v]) => [k, v.h]));
const DARI_KODE = Object.fromEntries(Object.entries(PAKET).map(([k, v]) => [v.kode, k]));
// Aplikasi lama mengirim 'bulan'/'tahun': arahkan ke paket baru yang setara.
const ALIAS = { bulan: 'b1', tahun: 'th' };
// v86: alamat utama loadicatorhsg.com; alamat lama tetap diterima.
const ASAL = ['https://loadicatorhsg.com', 'https://www.loadicatorhsg.com', 'https://loadicator-hsg.web.app', 'https://loadicator-hsg.firebaseapp.com', 'https://tedskaeson.github.io'];

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = s => b64u(enc.encode(s));
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

function json(data, status = 200, origin) {
  const h = { 'content-type': 'application/json; charset=utf-8' };
  if (origin) Object.assign(h, cors(origin));
  return new Response(JSON.stringify(data), { status, headers: h });
}
function cors(origin) {
  return ASAL.includes(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS', vary: 'Origin' } : {};
}

/* ---------- Midtrans ---------- */
export const sandbox = env => /^SB-/.test(env.MIDTRANS_SERVER_KEY || '');
const snapUrl = env => sandbox(env) ? 'https://app.sandbox.midtrans.com/snap/v1/transactions' : 'https://app.midtrans.com/snap/v1/transactions';
const apiUrl = env => sandbox(env) ? 'https://api.sandbox.midtrans.com' : 'https://api.midtrans.com';
const mtAuth = env => 'Basic ' + btoa(env.MIDTRANS_SERVER_KEY + ':');

// order_id: HSG-<kode>-<uid>-<waktu> (M = 30 hari, Q = 3 bulan, S = 6 bulan, Y = 1 tahun; B/T paket lama). UID Firebase tanpa tanda '-'.
export function bacaOrder(id) {
  const m = /^HSG-([BTMQSY])-([A-Za-z0-9]{10,40})-([a-z0-9]+)$/.exec(String(id || ''));
  return m ? { paket: DARI_KODE[m[1]], uid: m[2] } : null;
}

async function statusMidtrans(env, orderId) {
  const r = await fetch(apiUrl(env) + '/v2/' + encodeURIComponent(orderId) + '/status', { headers: { authorization: mtAuth(env), accept: 'application/json' } });
  return r.json();
}
export function lunas(st, paket) {
  if (!st || String(st.status_code) !== '200') return false;
  const t = st.transaction_status;
  const ok = t === 'settlement' || (t === 'capture' && (st.fraud_status || 'accept') === 'accept');
  return ok && Math.round(parseFloat(st.gross_amount)) === HARGA[paket];
}

/* ---------- Firebase ID token (login Google pengguna) ---------- */
let jwks = null, jwksExp = 0;
async function kunciGoogle() {
  if (jwks && Date.now() < jwksExp) return jwks;
  const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  const cc = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  jwks = (await r.json()).keys || []; jwksExp = Date.now() + (cc ? +cc[1] : 3600) * 1000;
  return jwks;
}
export async function cekIdToken(token) {
  const [h, p, s] = String(token || '').split('.');
  if (!s) throw new Error('token');
  const head = JSON.parse(new TextDecoder().decode(unb64u(h))), body = JSON.parse(new TextDecoder().decode(unb64u(p)));
  if (head.alg !== 'RS256') throw new Error('alg');
  const jwk = (await kunciGoogle()).find(k => k.kid === head.kid);
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(s), enc.encode(h + '.' + p))) throw new Error('sig');
  const n = Date.now() / 1000;
  if (body.aud !== PROJECT || body.iss !== 'https://securetoken.google.com/' + PROJECT || !body.sub || body.exp < n || body.iat > n + 300) throw new Error('klaim');
  return { uid: body.sub, email: body.email || '', nama: body.name || '' };
}
async function pengguna(req) {
  const a = req.headers.get('authorization') || '';
  return cekIdToken(a.replace(/^Bearer\s+/i, ''));
}

/* ---------- Firestore (service account, melewati Rules) ---------- */
let akses = null, aksesExp = 0;
async function tokenSA(env) {
  if (akses && Date.now() < aksesExp) return akses;
  const sa = JSON.parse(env.FIREBASE_ADMIN_SA);
  const n = Math.floor(Date.now() / 1000);
  const isi = b64uStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64uStr(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: n, exp: n + 3600 }));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const jwt = isi + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(isi)));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + jwt });
  const d = await r.json();
  if (!d.access_token) throw new Error('Token service account gagal: ' + JSON.stringify(d));
  akses = d.access_token; aksesExp = Date.now() + 50 * 60e3;
  return akses;
}
const DOC = 'projects/' + PROJECT + '/databases/(default)/documents';
const FS = 'https://firestore.googleapis.com/v1/';
async function fs(env, path, init = {}) {
  const r = await fetch(FS + path, Object.assign({}, init, { headers: { authorization: 'Bearer ' + await tokenSA(env), 'content-type': 'application/json' } }));
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
}

// Tambah masa paket dari tanggal PRO terakhir (bila masih aktif) atau dari sekarang. Sama seperti tombol admin.
export function perpanjang(sekarangMs, proMs, paket) {
  const d = new Date(Math.max(sekarangMs, proMs || 0)), p = PAKET[paket];
  if (p.hari) return d.getTime() + p.hari * 864e5;
  d.setMonth(d.getMonth() + p.bulan);
  return d.getTime();
}

// Aktifkan PRO satu kali per order (dokumen bayar/<order_id> menjadi penanda, ditulis atomik bersama users/<uid>).
export async function aktifkan(env, orderId, st) {
  const o = bacaOrder(orderId);
  if (!o) return { ok: false, alasan: 'order tidak dikenal' };
  if (!lunas(st, o.paket)) return { ok: false, alasan: 'belum lunas', status: st && st.transaction_status };
  for (let coba = 0; coba < 3; coba++) {
    const b = await fs(env, DOC + '/bayar/' + orderId);
    if (b.ok) return { ok: true, sudah: true, sampai: b.data.fields && b.data.fields.sampai && b.data.fields.sampai.timestampValue };
    const u = await fs(env, DOC + '/users/' + o.uid);
    if (!u.ok) return { ok: false, alasan: 'pengguna belum pernah masuk', status: u.status };
    const f = u.data.fields || {}, lama = f.proSampai && f.proSampai.timestampValue ? Date.parse(f.proSampai.timestampValue) : 0;
    const baru = new Date(perpanjang(Date.now(), lama, o.paket)).toISOString();
    const c = await fs(env, DOC + ':commit', {
      method: 'POST', body: JSON.stringify({
        writes: [
          { update: { name: DOC + '/bayar/' + orderId, fields: { uid: { stringValue: o.uid }, paket: { stringValue: o.paket }, jumlah: { integerValue: String(HARGA[o.paket]) }, metode: { stringValue: String(st.payment_type || '') }, waktu: { timestampValue: new Date().toISOString() }, sebelum: lama ? { timestampValue: new Date(lama).toISOString() } : { nullValue: null }, sampai: { timestampValue: baru }, uji: { booleanValue: sandbox(env) } } }, currentDocument: { exists: false } },
          { update: { name: DOC + '/users/' + o.uid, fields: { paket: { stringValue: 'pro' }, proSampai: { timestampValue: baru } } }, updateMask: { fieldPaths: ['paket', 'proSampai'] }, currentDocument: { updateTime: u.data.updateTime } }
        ]
      })
    });
    if (c.ok) return { ok: true, sampai: baru };
    // Gagal karena bersamaan (webhook dan cek datang bareng, atau pengguna baru saja online): ulangi.
  }
  return { ok: false, alasan: 'gagal menulis, Midtrans akan mengulang' };
}

/* ---------- rute ---------- */
async function bayar(req, env, origin) {
  const u = await pengguna(req);
  const b = await req.json().catch(() => ({}));
  const paket = ALIAS[b.paket] || b.paket;
  if (!PAKET[paket] || PAKET[paket].lama) return json({ error: 'paket' }, 400, origin);
  const kembali = ASAL.some(a => String(b.kembali || '').startsWith(a + '/')) ? String(b.kembali) : 'https://loadicatorhsg.com/#akun';
  const orderId = 'HSG-' + PAKET[paket].kode + '-' + u.uid + '-' + Date.now().toString(36);
  const r = await fetch(snapUrl(env), {
    method: 'POST', headers: { authorization: mtAuth(env), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      transaction_details: { order_id: orderId, gross_amount: HARGA[paket] },
      item_details: [{ id: 'PRO-' + paket, price: HARGA[paket], quantity: 1, name: PAKET[paket].nama }],
      customer_details: { first_name: (u.nama || 'Pengguna').slice(0, 40), email: u.email || undefined },
      callbacks: { finish: kembali },
      expiry: { unit: 'hours', duration: 24 }
    })
  });
  const d = await r.json().catch(() => ({}));
  if (!d.redirect_url) return json({ error: 'midtrans', detail: d.error_messages || d }, 502, origin);
  return json({ url: d.redirect_url, token: d.token, order_id: orderId, uji: sandbox(env) }, 200, origin);
}
async function cek(req, env, origin) {
  const u = await pengguna(req);
  const b = await req.json().catch(() => ({}));
  const o = bacaOrder(b.order_id);
  if (!o || o.uid !== u.uid) return json({ error: 'order' }, 400, origin);
  const st = await statusMidtrans(env, b.order_id);
  const h = await aktifkan(env, b.order_id, st);
  return json(Object.assign({ status: st.transaction_status || null }, h), 200, origin);
}
async function notif(req, env) {
  const n = await req.json().catch(() => null);
  if (!n || !n.order_id) return json({ error: 'kosong' }, 400);
  const sig = hex(await crypto.subtle.digest('SHA-512', enc.encode(n.order_id + n.status_code + n.gross_amount + env.MIDTRANS_SERVER_KEY)));
  if (sig !== n.signature_key) return json({ error: 'tanda tangan' }, 401);
  if (!bacaOrder(n.order_id)) return json({ ok: true, abaikan: 'bukan order Loadikator' });
  // Jangan percaya isi webhook begitu saja: tanyakan status langsung ke Midtrans.
  const st = await statusMidtrans(env, n.order_id);
  const h = await aktifkan(env, n.order_id, st);
  // Belum lunas (pending/expire/deny) dibalas 200 supaya Midtrans tidak mengulang; gagal tulis dibalas 500 supaya diulang.
  return json(h, h.ok || /belum lunas|tidak dikenal|belum pernah/.test(h.alasan || '') ? 200 : 500);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    try {
      if (req.method === 'POST' && url.pathname === '/bayar') return await bayar(req, env, origin);
      if (req.method === 'POST' && url.pathname === '/cek') return await cek(req, env, origin);
      if (req.method === 'POST' && url.pathname === '/notif') return await notif(req, env);
      if (url.pathname === '/') return json({ layanan: 'Loadikator PRO', mode: sandbox(env) ? 'sandbox (uji)' : 'produksi', siap: !!(env.MIDTRANS_SERVER_KEY && env.FIREBASE_ADMIN_SA) }, 200, origin);
      return json({ error: 'tidak ada' }, 404, origin);
    } catch (e) {
      const auth = /token|alg|kid|sig|klaim/.test(e.message);
      return json({ error: auth ? 'login' : 'server', pesan: e.message }, auth ? 401 : 500, origin);
    }
  }
};
