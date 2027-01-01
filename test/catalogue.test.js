'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { cleanCatalogue, readLatest, newer } = require('../lib/catalogue.js'), { installedVersion, download } = require('../lib/applis.js');
const list = require('../catalogue/catalogue.json'), ok = list[0];
test('le catalogue fourni est valable et ses images existent', () => {
  assert.equal(cleanCatalogue(list).length, list.length);
  for (const a of list) for (const f of [a.icone, a.affiche]) assert.ok(fs.existsSync(path.join(__dirname, '../catalogue', f)), f);
});
test('entrées dangereuses ou abîmées : écartées, les autres restent', () => {
  const bad = [{ depot: '../autre' }, { dossier: '..' }, { dossier: 'a/../../b' }, { exe: 'cmd' }, { exe: '..\\x.exe' }, { exe: 'C:\\x.exe' }, { fond: 'red;}' }, { affiche: '../x.png' }, { id: 'A B' }, { nom: '' }, { lien: 'https://exemple.com' }, { lien: 'file:///c:/x' }, { lien: 'https://www.roblox.com.pirate.fr/x' }];
  assert.equal(cleanCatalogue([...bad.map((b) => ({ ...ok, ...b })), null, 3, ok, ok]).length, 1);
  assert.equal(cleanCatalogue([{ ...ok, donnees: '../x' }])[0].donnees, null); assert.equal(cleanCatalogue({}), null); assert.equal(cleanCatalogue(null), null);
  assert.equal(cleanCatalogue([{ ...ok, lien: 'https://www.roblox.com/games/123/Mon-jeu' }])[0].lien, 'https://www.roblox.com/games/123/Mon-jeu');
});
const sha = 'NbONBkvCfe3WezE5GcGA8mi6qwbV540ZLG0nctlT815XRnvA8tnNRIVgodXMwy/+q/KHPoTb0y46UDHxgSAIuw==';
test('latest.yml', () => {
  const y = `version: 1.6.0\nfiles:\n  - url: x.exe\n    sha512: AAAA\n    size: 3\npath: Platine-Installation-1.6.0.exe\nsha512: ${sha}\nreleaseDate: '2026-12-31'\n`;
  assert.deepEqual(readLatest(y), { version: '1.6.0', file: 'Platine-Installation-1.6.0.exe', sha512: sha });
  for (const b of ['', 'Not Found', y.replace('path: ', 'path: ../'), y.replace(sha, 'x')]) assert.equal(readLatest(b), null);
});
test('versions', () => { assert.ok(newer('1.10.0', '1.9.9')); assert.ok(!newer('1.6.0', '1.6.0')); assert.ok(!newer('1.6.0', '2.0.0')); });
test('version installée : lue dans app.asar, sinon null', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fz-')), src = path.join(d, 'src'); fs.mkdirSync(src); fs.writeFileSync(path.join(src, 'a.js'), 'é'.repeat(999)); fs.writeFileSync(path.join(src, 'package.json'), '{"version":"3.2.1"}');
  // Des « / » même sous Windows : l'outil prend les « \\ » pour des échappements et ne trouverait aucun fichier.
  const asar = await import('@electron/asar'); await asar.createPackage(src.replaceAll('\\', '/'), path.join(d, 'resources', 'app.asar'));
  assert.equal(installedVersion(d, 'X.exe'), null); fs.writeFileSync(path.join(d, 'X.exe'), '');
  // createPackage rend la main avant que le fichier soit entièrement écrit.
  for (let i = 0; i < 100 && !installedVersion(d, 'X.exe'); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(installedVersion(d, 'X.exe'), '3.2.1', JSON.stringify(fs.readFileSync(path.join(d, 'resources', 'app.asar'), 'latin1')).slice(0, 700));
  fs.writeFileSync(path.join(d, 'resources', 'app.asar'), 'abîmé'); assert.equal(installedVersion(d, 'X.exe'), null); fs.rmSync(d, { recursive: true });
});
test('téléchargement : un fichier différent de l’empreinte est supprimé', async () => {
  const f = path.join(os.tmpdir(), `fz-${process.pid}`, 'x.exe'), get = async () => new Response('bonjour'), h = (t) => crypto.createHash('sha512').update(t).digest('base64');
  await download(get, 'u', f, h('bonjour'), () => {}); assert.equal(fs.readFileSync(f, 'utf8'), 'bonjour');
  await assert.rejects(download(get, 'u', f, h('autre'), () => {})); assert.ok(!fs.existsSync(f));
  await assert.rejects(download(async () => new Response('', { status: 404 }), 'u', f, h(''), () => {})); fs.rmSync(path.dirname(f), { recursive: true, force: true });
});
