// Test du menu complet, avec un faux GitHub : xvfb-run node test/e2e.cjs (Linux)
const { _electron } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), crypto = require('node:crypto');
const { newPair, makeKey, checkKey, ownerKey } = require('../lib/acces.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fayzen-')), shots = process.env.SHOTS || tmp, programs = path.join(tmp, 'Programs'), appdata = path.join(tmp, 'AppData'), pair = newPair();
let version = '1.0.0', broken = false, down = false, catalogue = require('../catalogue/catalogue.json');
const opened = path.join(tmp, 'ouverte');
(async () => {
  const asar = await import('@electron/asar');
  const setup = async (v) => { const d = path.join(tmp, 'v' + v, 'src'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ version: v })); await asar.createPackage(d, path.join(tmp, 'v' + v, 'app.asar')); };
  await setup('1.0.0'); await setup('1.1.0');
  // Faux installeur : pose l'appli là où Windows la mettrait.
  const exe = (v) => `#!/bin/bash\n[ "$1" = /S ] || exit 3\nsleep 0.4\nD="${programs}/platine"; mkdir -p "$D/resources"; cp "${tmp}/v${v}/app.asar" "$D/resources/"; printf '#!/bin/bash\\necho ${v} >> ${opened}\\n' > "$D/Platine.exe"; chmod +x "$D/Platine.exe"\n`;
  const server = http.createServer((q, s) => {
    const no = () => { s.writeHead(404); s.end(); };
    if (down) return q.socket.destroy();
    if (q.url === '/brut/Fayzen78/fayzen/main/catalogue/catalogue.json') return s.end(JSON.stringify(catalogue));
    if (q.url === '/Fayzen78/platine/releases/latest/download/latest.yml') return s.end(`version: ${version}\npath: P-${version}.exe\nsha512: ${crypto.createHash('sha512').update(exe(version)).digest('base64')}\n`);
    if (q.url === `/Fayzen78/platine/releases/download/v${version}/P-${version}.exe`) return s.end(exe(version) + (broken ? 'x' : ''));
    no();
  }).listen(0, '127.0.0.1'); await new Promise((r) => server.on('listening', r));
  const env = (data) => ({ ...process.env, FAYZEN_RESTE: data === 'd' ? '' : '1', PLATINE_CLE: pair.cle, FAYZEN_DATA: path.join(tmp, data), FAYZEN_GITHUB: `http://127.0.0.1:${server.address().port}`, FAYZEN_PROGRAMMES: programs, FAYZEN_APPDATA: appdata });
  const start = async (data) => { const app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', path.join(__dirname, '..')], env: env(data) }), p = await app.firstWindow(), errors = []; p.setDefaultTimeout(10000); p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); return { app, p, errors }; };
  const shot = (p, n) => p.screenshot({ path: path.join(shots, n + '.png') });
  const size = async (app, p, w, h) => { await app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setSize(x, y), [w, h]); await p.waitForFunction((x) => Math.abs(innerWidth - x) < 20, w); await p.waitForTimeout(450); assert.ok(await p.evaluate(() => { const m = document.getElementById('main').getBoundingClientRect(), n = document.getElementById('apps').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && m.top >= 40 && m.right <= innerWidth + 1 && (!n.height || m.bottom <= n.top + 1) && n.bottom <= innerHeight + 1; })); };
  const btn = (p, t) => p.locator('#do button', { hasText: t });

  let { app, p, errors } = await start('a'); await p.waitForSelector('#gate-code');
  const code = await p.locator('#gate-code').innerText();
  assert.ok(await p.evaluate(() => window.fayzen.install('platine').then(() => false, () => true))); assert.equal(await p.evaluate(() => window.fayzen.start().then((s) => 'apps' in s)), false);
  await p.fill('#gate-key', makeKey(newPair().secret, code)); await p.click('.big'); await p.waitForSelector('.problem:not(:empty)'); await shot(p, 'f-cle');
  await size(app, p, 480, 640); await shot(p, 'f-cle-petite'); await size(app, p, 1080, 680);
  await p.fill('#gate-key', makeKey(pair.secret, code)); await p.click('.big'); await btn(p, 'Installer').waitFor(); assert.equal(await p.locator('#keys').isVisible(), false); console.log('ok : clé demandée, vérifiée');
  await p.waitForFunction(() => /1\.0\.0/.test(document.getElementById('note').textContent)); await p.waitForTimeout(400); await shot(p, 'f-installer');
  // Boutons de fenêtre : clairs sur le disque sombre. (Capturé depuis l'appel réel.)
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setTitleBarOverlay = (o) => { globalThis.overlay = o; }; }); await size(app, p, 1100, 680); await p.waitForTimeout(700);
  assert.deepEqual(await app.evaluate(() => globalThis.overlay), { color: '#00000000', symbolColor: '#ffffff', height: 48 }); await size(app, p, 1080, 680);
  broken = true; await btn(p, 'Installer').click(); await p.waitForFunction(() => /pas abouti/.test(document.getElementById('note').textContent)); assert.ok(!fs.existsSync(programs)); broken = false; console.log('ok : fichier abîmé refusé');
  await btn(p, 'Installer').click(); await p.waitForSelector('.track.wait'); await shot(p, 'f-installation'); await btn(p, 'Ouvrir').waitFor();
  await btn(p, 'Ouvrir').click(); await p.waitForTimeout(400); assert.equal(fs.readFileSync(opened, 'utf8'), '1.0.0\n');
  assert.ok(checkKey(pair.cle, code, JSON.parse(fs.readFileSync(path.join(appdata, 'Platine/cle.json'), 'utf8')).key)); assert.ok(!fs.existsSync(path.join(appdata, 'Platine/secret.txt'))); console.log('ok : installer, ouvrir, clé donnée à l’appli');
  // Nouvelle version, et nouvelles applis dans le catalogue.
  version = '1.1.0'; const more = { ...catalogue[0], id: 'jeu', nom: 'Mon jeu', texte: 'Un jeu Roblox.', fond: '#0f5c4a', encre: '#e9ffd9', lien: 'https://www.roblox.com/games/1/x' };
  catalogue = [catalogue[0], more, { ...catalogue[0], id: 'pirate', depot: '../x' }];
  await p.evaluate(() => window.fayzen.refresh()); await btn(p, 'Mettre à jour').waitFor(); assert.equal(await p.locator('#apps button').count(), 2); await p.waitForTimeout(300); await shot(p, 'f-maj');
  await p.keyboard.press('ArrowRight'); await btn(p, 'Jouer').waitFor(); await p.waitForTimeout(450); await shot(p, 'f-jeu'); await p.keyboard.press('ArrowLeft');
  await btn(p, 'Mettre à jour').click(); await p.locator('#do button', { hasText: /^Ouvrir$/ }).waitFor(); assert.match(await p.locator('#note').innerText(), /1\.1\.0/); console.log('ok : mise à jour, nouvelles applis');
  for (const [w, h] of [[480, 460], [760, 560], [1500, 900]]) { await size(app, p, w, h); await shot(p, `f-${w}`); }
  assert.deepEqual(errors, []); await app.close();
  // Sans internet : on ouvre quand même.
  down = true; ({ app, p } = await start('a')); await p.waitForFunction(() => /Pas d’internet/.test(document.getElementById('note').textContent)); assert.equal(await p.locator('#apps button').count(), 2); await btn(p, 'Ouvrir').click(); await p.waitForTimeout(400); assert.equal(fs.readFileSync(opened, 'utf8').split('\n').length, 3); await app.close(); down = false; console.log('ok : sans internet');
  // Une clé déjà donnée à Platine ouvre le menu ; celle du owner aussi, et permet d'en créer.
  ({ app, p } = await start('b')); await btn(p, 'Ouvrir').waitFor(); await app.close();
  fs.rmSync(path.join(appdata, 'Platine'), { recursive: true }); ({ app, p, errors } = await start('c')); await p.fill('#gate-key', ownerKey(pair.secret)); await p.click('.big'); await p.click('#keys');
  await p.fill('#friend-code', 'abcdefghjklm'); await p.click('#dialog .big'); await p.waitForSelector('#new-key code'); assert.ok(checkKey(pair.cle, 'ABCD-EFGH-JKLM', await p.locator('#new-key code').innerText())); await shot(p, 'f-creer'); await p.click('text=Fermer');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('update', { status: 'available', version: '9.0.0' })); await p.waitForSelector('#update-dialog[open] .big'); await p.waitForTimeout(200); await shot(p, 'f-menu-maj');
  assert.deepEqual(errors, []); await app.close(); console.log('ok : clé de Platine reconnue, owner, création de clés');
  // Ouvrir une appli ferme le menu, tout seul.
  fs.mkdirSync(path.join(appdata, 'Platine'), { recursive: true }); fs.writeFileSync(path.join(appdata, 'Platine/secret.txt'), pair.secret);
  ({ app, p } = await start('d')); await btn(p, 'Ouvrir').waitFor(); const gone = new Promise((r) => app.on('close', () => r(true))); await btn(p, 'Ouvrir').click(); assert.ok(await Promise.race([gone, new Promise((r) => setTimeout(r, 8000, false))])); console.log('ok : le menu se ferme après avoir ouvert une appli');
  server.close(); fs.rmSync(tmp, { recursive: true, force: true });
})().catch((e) => { console.error('ÉCHEC', e); process.exit(1); });
