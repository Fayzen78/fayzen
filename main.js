'use strict';
const { app, BrowserWindow, clipboard, ipcMain, Menu, net, protocol, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const acces = require('./lib/acces.js');
const applis = require('./lib/applis.js');
const { cleanCatalogue, readLatest, newer } = require('./lib/catalogue.js');
const { readJson, writeJson } = require('./lib/store.js');
const { createUpdater } = require('./lib/updater.js');
const pkg = require('./package.json');

// Réglages des tests, ignorés dans l'appli construite.
const test = app.isPackaged ? {} : process.env;
if (process.env.FAYZEN_DATA) app.setPath('userData', process.env.FAYZEN_DATA);
app.setAppUserModelId('fr.fayzen.menu');
// Chromium garde d'avance un processus vide pour le prochain site visité. Ici, il n'y en a jamais.
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess');
protocol.registerSchemesAsPrivileged([{ scheme: 'fayzen', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const PUBLIC_KEY = test.PLATINE_CLE || pkg.cle;
const GITHUB = test.FAYZEN_GITHUB || 'https://github.com', RAW = test.FAYZEN_GITHUB ? test.FAYZEN_GITHUB + '/brut' : 'https://raw.githubusercontent.com';
const OWNER = pkg.depot.split('/')[0];
const PROGRAMS = test.FAYZEN_PROGRAMMES || path.join(process.env.LOCALAPPDATA || app.getPath('home'), 'Programs');
const APPDATA = test.FAYZEN_APPDATA || app.getPath('appData');
const UI = path.join(__dirname, 'renderer'), BUILTIN = path.join(__dirname, 'catalogue');
const dataFile = (name) => path.join(app.getPath('userData'), name);
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

let win, updater, code = '', unlocked = false, secret = null, key = null, offline = false;
let list = [];                 // applis du catalogue
const state = new Map();       // id -> { installed, latest, status, percent, error }
const send = (channel, data) => { if (win && !win.isDestroyed()) win.webContents.send(channel, data); };

// ---- Clé d'accès, commune à toutes les applis ----
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
/** Cherche une clé dans les données d'une appli : la nôtre, ou une appli déjà ouverte avec la même clé. */
function readAccess(dir) {
  const s = read(path.join(dir, 'secret.txt')), k = readJsonQuiet(path.join(dir, 'cle.json'))?.key;
  if (!secret && s && acces.isOwner(PUBLIC_KEY, s)) secret = s;
  if (!key && k && acces.checkKey(PUBLIC_KEY, code, k)) key = k;
}
function readJsonQuiet(file) { try { return JSON.parse(read(file)); } catch { return null; } }
function saveAccess() {
  if (secret) fs.writeFileSync(dataFile('secret.txt'), secret);
  if (key) writeJson(dataFile('cle.json'), { key });
}
/** Donne la clé à une appli, pour qu'elle ne la redemande pas. Une clé déjà là n'est jamais remplacée. */
function shareAccess(a) {
  if (!a.donnees) return;
  const dir = path.join(APPDATA, a.donnees);
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (secret && !fs.existsSync(path.join(dir, 'secret.txt'))) fs.writeFileSync(path.join(dir, 'secret.txt'), secret);
    if (key && !fs.existsSync(path.join(dir, 'cle.json'))) writeJson(path.join(dir, 'cle.json'), { key });
  } catch (e) { console.error(e); /* l'appli demandera la clé elle-même */ }
}

// ---- Applis ----
const dirOf = (a) => path.join(PROGRAMS, a.dossier);
const publicState = () => ({ offline, apps: list.map((a) => ({ ...a, ...state.get(a.id) })) });
const tell = () => { if (unlocked) send('apps', publicState()); };
const set = (a, s) => { state.set(a.id, { ...state.get(a.id), ...s }); tell(); };
function setList(l) { list = l; for (const a of l) state.set(a.id, { status: 'idle', latest: null, ...state.get(a.id), installed: a.lien ? null : applis.installedVersion(dirOf(a), a.exe) }); }
const get = (url) => net.fetch(url, { signal: AbortSignal.timeout(15000), credentials: 'omit', cache: 'no-store' });

let refreshing = null, lastRefresh = 0;
function refresh() {
  if (refreshing) return refreshing;
  lastRefresh = Date.now();
  refreshing = (async () => {
    try {
      const res = await get(`${RAW}/${pkg.depot}/main/catalogue/catalogue.json`);
      const next = res.ok && cleanCatalogue(await res.json());
      if (next && next.length) { setList(next); writeJson(dataFile('catalogue.json'), next); }
    } catch { /* pas d'internet ou liste illisible : on garde la dernière connue */ }
    let reached = 0;
    const apps = list.filter((a) => !a.lien);
    await Promise.all(apps.map(async (a) => {
      try {
        const res = await get(`${GITHUB}/${OWNER}/${a.depot}/releases/latest/download/latest.yml`);
        reached++;
        const latest = res.ok ? readLatest(await res.text()) : null;
        if (latest) state.set(a.id, { ...state.get(a.id), latest });
      } catch { /* hors ligne */ }
    }));
    offline = apps.length > 0 && !reached;
  })().catch(console.error).finally(() => { refreshing = null; tell(); });
  return refreshing;
}
const find = (id) => list.find((a) => a.id === id);

async function installApp(a) {
  if (['downloading', 'installing'].includes(state.get(a.id).status)) return;
  const { latest } = state.get(a.id);
  if (!latest) return set(a, { status: 'error', error: 'Impossible de joindre internet. Vérifie ta connexion, puis réessaie.' });
  if (await applis.isRunning(a.exe)) return set(a, { status: 'error', error: `${a.nom} est ouverte. Ferme-la, puis réessaie.` });
  const file = path.join(app.getPath('temp'), 'fayzen', `${a.id}-${latest.version}.exe`);
  set(a, { status: 'downloading', percent: 0, error: null });
  try {
    let shown = 0;
    await applis.download((u) => net.fetch(u, { credentials: 'omit' }), `${GITHUB}/${OWNER}/${a.depot}/releases/download/v${latest.version}/${encodeURIComponent(latest.file)}`, file, latest.sha512, (p) => { if (p !== shown) { shown = p; set(a, { percent: p }); } });
    set(a, { status: 'installing' });
    shareAccess(a);
    if (process.platform !== 'win32') fs.chmodSync(file, 0o755);
    await applis.install(file);
    const installed = applis.installedVersion(dirOf(a), a.exe);
    if (!installed || newer(latest.version, installed)) throw new Error(`version trouvée : ${installed}`);
    set(a, { status: 'idle', installed, error: null });
  } catch (e) {
    console.error(e.message);
    set(a, { status: 'error', installed: applis.installedVersion(dirOf(a), a.exe), error: 'L’installation n’a pas abouti. Vérifie ta connexion, puis réessaie.' });
  } finally { fs.rm(file, { force: true }, () => {}); }
}
/** L'appli est ouverte : le menu a fini son travail et se ferme, pour ne rien consommer. Sauf s'il télécharge encore. */
function leave() {
  if (test.FAYZEN_RESTE) return;
  setTimeout(() => { if (!['downloading', 'ready'].includes(updater.state().status) && ![...state.values()].some((s) => ['downloading', 'installing'].includes(s.status))) app.quit(); }, 1200);
}
async function openApp(a) {
  if (a.lien) { await shell.openExternal(a.lien); return leave(); }
  shareAccess(a);
  try { await applis.open(path.join(dirOf(a), a.exe)); set(a, { status: 'idle', error: null }); leave(); }
  catch (e) { console.error(e.message); set(a, { status: 'error', installed: applis.installedVersion(dirOf(a), a.exe), error: `${a.nom} ne s’ouvre pas. Réinstalle-la, puis réessaie.` }); }
}

// ---- Échanges avec l'interface ----
const handle = (channel, fn) => ipcMain.handle(channel, (_e, ...a) => { if (!unlocked) throw new Error('Clé d’accès manquante'); return fn(...a); });
ipcMain.handle('start', () => ({ version: app.getVersion(), update: updater.state(), ...(unlocked ? { owner: !!secret, last: readJson(dataFile('etat.json'), {}).last, ...publicState() } : { locked: true, code }) }));
ipcMain.handle('unlock', (_e, text) => {
  if (!unlocked) {
    const owner = acces.readOwnerKey(PUBLIC_KEY, text);
    if (owner) secret = owner;
    else if (acces.checkKey(PUBLIC_KEY, code, text)) key = text;
    else return { error: 'Cette clé ne marche pas sur ce PC. Vérifie que tu l’as copiée en entier, et qu’elle a été créée avec le code ci-dessus.' };
    try { saveAccess(); } catch (e) { console.error(e); return { error: 'La clé est bonne, mais elle n’a pas pu être enregistrée. Vérifie l’espace disque.' }; }
    unlocked = true;
  }
  setImmediate(() => win.webContents.reload());
  return { ok: true };
});
handle('install', (id) => { const a = find(id); if (a && !a.lien) installApp(a); });
handle('open', (id) => { const a = find(id); if (a) return openApp(a); });
handle('refresh', () => refresh());
handle('last', (id) => { if (find(id)) writeJson(dataFile('etat.json'), { last: id }); });
handle('make-key', (text) => {
  if (!secret) return { error: 'Seul le owner peut créer des clés.' };
  const c = acces.cleanCode(text);
  if (!c) return { error: 'Ce code n’est pas complet. Il ressemble à ABCD-EFGH-JKLM.' };
  const k = acces.makeKey(secret, c);
  clipboard.writeText(k);
  return { code: c, key: k };
});
ipcMain.on('copy', (_e, text) => clipboard.writeText(String(text).slice(0, 1000)));
ipcMain.on('install-update', () => updater.install());
/** Boutons de fenêtre : fond transparent, et signes clairs ou foncés selon ce qui est affiché derrière. */
let buttonsTimer, buttons = null;
function paintButtons() {
  clearTimeout(buttonsTimer);
  buttonsTimer = setTimeout(async () => {
    try {
      const [w] = win.getContentSize(), px = (await win.webContents.capturePage({ x: w - 138, y: 0, width: 138, height: 48 })).toBitmap();
      if (!px.length) return;
      // Le fond du disque et celui de la fenêtre peuvent se croiser ici : on garde la teinte la plus lisible dans le pire cas.
      const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      let sum = 0, n = 0;
      for (let i = 0; i < px.length; i += 4 * 37) { sum += Math.log(0.05 + 0.2126 * lin(px[i + 2]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i])); n++; }
      buttons = Math.exp(sum / n) > 0.229 ? '#000000' : '#ffffff';
      win.setTitleBarOverlay({ color: '#00000000', symbolColor: buttons, height: 48 });
    } catch { /* boutons de fenêtre du système, ou fenêtre fermée */ }
  }, 450);
}
ipcMain.on('frame', paintButtons);

async function handleRequest(request) {
  const [, kind, name] = decodeURIComponent(new URL(request.url).pathname).split('/');
  const reply = (body, type) => new Response(body, { headers: { 'Content-Type': type } });
  if (kind === 'image' && /^[a-z0-9-]+\.(png|jpg|webp)$/.test(name || '')) {
    if (!unlocked) return new Response('Fermé', { status: 403 });
    const type = TYPES[path.extname(name)];
    for (const dir of [BUILTIN, dataFile('images')]) { try { return reply(fs.readFileSync(path.join(dir, name)), type); } catch { /* suivant */ } }
    try {
      const res = await get(`${RAW}/${pkg.depot}/main/catalogue/${name}`);
      if (res.ok) {
        const bytes = Buffer.from(await res.arrayBuffer());
        fs.mkdirSync(dataFile('images'), { recursive: true }); fs.writeFileSync(path.join(dataFile('images'), name), bytes);
        return reply(bytes, type);
      }
    } catch { /* hors ligne */ }
    return new Response('Introuvable', { status: 404 });
  }
  if (name === undefined && /^[\w-]+\.(html|css|js|woff2)$/.test(kind)) { try { return reply(fs.readFileSync(path.join(UI, kind)), TYPES[path.extname(kind)]); } catch { /* introuvable */ } }
  return new Response('Introuvable', { status: 404 });
}

function createWindow() {
  const box = readJson(dataFile('fenetre.json'), {});
  win = new BrowserWindow({
    width: box.width || 1080, height: box.height || 680, minWidth: 480, minHeight: 460, show: false, backgroundColor: '#2447d6', title: 'Fayzen',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 48 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  if (box.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('resize', paintButtons);
  win.on('close', () => { clearTimeout(buttonsTimer); try { writeJson(dataFile('fenetre.json'), { ...win.getNormalBounds(), maximized: win.isMaximized() }); } catch { /* sans gravité */ } });
  // De retour sur le menu : une appli a pu être installée, mise à jour ou retirée entre-temps.
  win.on('focus', () => {
    if (!unlocked || [...state.values()].some((s) => ['downloading', 'installing'].includes(s.status))) return;
    setList(list); tell();
    if (Date.now() - lastRefresh > 5 * 60000) refresh();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.session.setPermissionRequestHandler((_w, _p, done) => done(false));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('did-finish-load', () => { if (unlocked) refresh(); });
  win.loadURL('fayzen://menu/index.html');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    setList(cleanCatalogue(readJson(dataFile('catalogue.json'), null)) || cleanCatalogue(readJson(path.join(BUILTIN, 'catalogue.json'), [])));
    code = acces.deviceCode(app.getPath('userData'));
    readAccess(app.getPath('userData'));
    if (!secret && !key) { for (const a of list) if (a.donnees) readAccess(path.join(APPDATA, a.donnees)); try { saveAccess(); } catch (e) { console.error(e); } }
    unlocked = !!(secret || key);
    updater = createUpdater((s) => send('update', s));
    protocol.handle('fayzen', handleRequest);
    createWindow();
  });
}
