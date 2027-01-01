// Windows seulement : installe le menu, installe et ouvre la vraie Platine depuis GitHub, puis met le menu à jour.
// node test/windows.cjs <dossier version 1> <dossier version 2>
const { _electron } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http'); const { execFileSync } = require('node:child_process');
const { makeKey, checkKey } = require('../lib/acces.js'), { installedVersion } = require('../lib/applis.js'), pair = JSON.parse(fs.readFileSync('essai-secret.json', 'utf8'));
const [one, two] = process.argv.slice(2).map((d) => path.resolve(d)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const programs = path.join(process.env.LOCALAPPDATA, 'Programs'), dir = path.join(programs, 'fayzen'), exe = path.join(dir, 'Fayzen.exe');
const running = (n) => execFileSync('tasklist', ['/FI', `IMAGENAME eq ${n}`], { encoding: 'utf8' }).includes(n), shot = (p, n) => p.screenshot({ path: path.join(process.env.SHOTS || '.', n + '.png') });
const server = http.createServer((q, s) => { const f = path.join(two, path.basename(decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Length': fs.statSync(f).size }); fs.createReadStream(f).pipe(s); }).listen(8765, '127.0.0.1');
const open = async () => { const app = await _electron.launch({ executablePath: exe }), p = await app.firstWindow(); p.on('pageerror', (e) => console.log('ERREUR', e.message)); return { app, p }; };
const later = (p) => p.locator('#update-dialog >> text=Plus tard').click({ timeout: 30000 });
setTimeout(() => { console.error('ÉCHEC : test trop long'); process.exit(1); }, 9 * 60000).unref();
(async () => {
  execFileSync(path.join(one, fs.readdirSync(one).find((f) => f.endsWith('.exe'))), ['/S'], { timeout: 120000 });
  for (let i = 0; i < 60 && !installedVersion(dir, 'Fayzen.exe'); i++) await wait(1000);
  console.log('menu installé :', installedVersion(dir, 'Fayzen.exe'));
  let { app, p } = await open(); await later(p);
  const code = await p.locator('#gate-code').innerText(); await p.fill('#gate-key', makeKey(pair.secret, code)); await p.click('#main .big');
  const button = (t) => p.locator('#do button', { hasText: new RegExp(`^${t}$`) });
  await button('Installer').waitFor({ timeout: 30000 }); await p.waitForFunction(() => /\d\.\d/.test(document.getElementById('note').textContent), null, { timeout: 30000 }); await shot(p, 'installer');
  await button('Installer').click(); await button('Ouvrir').waitFor({ timeout: 240000 }); await shot(p, 'ouvrir');
  console.log('Platine installée depuis le menu :', installedVersion(path.join(programs, 'platine'), 'Platine.exe'));
  assert.equal(running('Platine.exe'), false);
  await button('Ouvrir').click(); for (let i = 0; i < 20 && !running('Platine.exe'); i++) await wait(500); assert.ok(running('Platine.exe')); console.log('ok : Platine ouverte depuis le menu');
  assert.ok(checkKey(pair.cle, code, JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, 'Platine', 'cle.json'), 'utf8')).key)); console.log('ok : clé donnée à Platine');
  // On regarde les processus, pas app.close() : Playwright attendrait aussi la fermeture de Platine.
  for (let i = 0; i < 20 && running('Fayzen.exe'); i++) await wait(500); assert.equal(running('Fayzen.exe'), false); assert.ok(running('Platine.exe')); console.log('ok : le menu se ferme tout seul, Platine reste ouverte');
  execFileSync('taskkill', ['/IM', 'Platine.exe', '/F']); await wait(1500);
  ({ app, p } = await open()); await p.waitForSelector('#update-dialog .big', { timeout: 30000 }); await shot(p, 'mise-a-jour');
  const closed = new Promise((r) => app.on('close', r)); await p.click('#update-dialog .big'); await closed;
  let ok = false; for (let i = 0; i < 120 && !ok; i++) { await wait(1000); ok = installedVersion(dir, 'Fayzen.exe') === '99.0.0' && running('Fayzen.exe'); }
  assert.ok(ok); console.log('ok : menu mis à jour et relancé'); await wait(4000); execFileSync('taskkill', ['/IM', 'Fayzen.exe', '/F']); await wait(1500);
  ({ app, p } = await open()); await button('Ouvrir').waitFor({ timeout: 30000 }); await app.close(); console.log('ok : clé et applis retrouvées'); server.close(); process.exit(0);
})().catch((e) => { console.error('ÉCHEC', e); process.exit(1); });
