// Loadikator HSG untuk komputer (Windows/Linux): jendela yang membuka aplikasi web.
// Isi aplikasi tetap dari internet, jadi pembaruan index.html langsung ikut tanpa memasang ulang.
// Setelah sekali dibuka saat online, service worker menyimpan salinan agar bisa dipakai tanpa sinyal.
const { app, BrowserWindow, shell, Menu, session } = require('electron');

const AWAL = 'https://loadicator-hsg.web.app/'; // aplikasi sendiri mengalihkan ke loadicatorhsg.com bila sudah hidup
const DALAM = /^https:\/\/((www\.)?loadicatorhsg\.com|loadicator-hsg\.(web\.app|firebaseapp\.com))(\/|$)/;
const LOGIN = /^https:\/\/(accounts\.google\.com|loadicator-hsg\.firebaseapp\.com|[a-z0-9-]+\.firebaseapp\.com)(\/|$)/;

if (!app.requestSingleInstanceLock()) app.quit();

function bukaLuar(url) {
  if (/^(https?|mailto|tel|whatsapp):/i.test(url)) shell.openExternal(url);
}

function buatJendela() {
  const win = new BrowserWindow({
    width: 1366, height: 860, minWidth: 360, minHeight: 480,
    title: 'Loadikator HSG', backgroundColor: '#ffffff', autoHideMenuBar: true,
    icon: require('path').join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });

  // Popup login Google tetap di dalam aplikasi; tautan lain (WhatsApp, email, bayar) dibuka di browser biasa.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (LOGIN.test(url) || url === 'about:blank') {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, parent: win } };
    }
    if (DALAM.test(url)) { win.loadURL(url); return { action: 'deny' }; }
    bukaLuar(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (DALAM.test(url) || LOGIN.test(url)) return;
    e.preventDefault(); bukaLuar(url);
  });
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return;
    win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
      '<body style="font:16px system-ui,sans-serif;padding:32px;color:#0E6B62"><h2>Loadikator HSG</h2>' +
      '<p>Belum bisa membuka aplikasi (' + desc + '). Sambungkan internet untuk pembukaan pertama, lalu tekan F5.</p></body>'));
  });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F5' || (i.control && i.key.toLowerCase() === 'r')) { e.preventDefault(); /^data:/.test(win.webContents.getURL()) ? win.loadURL(AWAL) : win.webContents.reload(); }
    else if (i.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); }
    else if (i.control && (i.key === '=' || i.key === '+')) { e.preventDefault(); win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5); }
    else if (i.control && i.key === '-') { e.preventDefault(); win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5); }
    else if (i.control && i.key === '0') { e.preventDefault(); win.webContents.setZoomLevel(0); }
  });
  win.loadURL(AWAL);
  return win;
}

app.whenReady().then(() => {
  // Google menolak login dari "browser tertanam"; pakai identitas Chrome biasa tanpa kata Electron.
  const ua = session.defaultSession.getUserAgent().replace(/\s(?!Chrome\/|Safari\/|AppleWebKit\/)[A-Za-z][\w.-]*\/\S+/g, '');
  session.defaultSession.setUserAgent(ua);
  app.userAgentFallback = ua;
  Menu.setApplicationMenu(null);
  const win = buatJendela();
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
});
app.on('window-all-closed', () => app.quit());
