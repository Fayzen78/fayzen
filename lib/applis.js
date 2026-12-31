'use strict';
// Trouve, installe et ouvre les applis sur ce PC.
const crypto = require('node:crypto');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
// Le fs d'Electron garde les .asar ouverts, ce qui empêcherait l'appli de se mettre à jour.
let fs; try { fs = require('original-fs'); } catch { fs = require('node:fs'); }

/** Version d'une appli Electron installée, lue dans son app.asar ; null si elle n'est pas là. */
function installedVersion(dir, exe) {
  let fd;
  try {
    if (!fs.existsSync(path.join(dir, exe))) return null;
    fd = fs.openSync(path.join(dir, 'resources', 'app.asar'), 'r');
    const read = (n, at) => { const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, at); return b; };
    const head = read(16, 0), size = head.readUInt32LE(12);
    if (size > 50e6) return null;
    const { files } = JSON.parse(read(size, 16).toString('utf8')), f = files['package.json'];
    const { version } = JSON.parse(read(f.size, 8 + head.readUInt32LE(4) + Number(f.offset)).toString('utf8'));
    return /^\d+\.\d+\.\d+$/.test(version) ? version : null;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
/** Télécharge en vérifiant l'empreinte : un fichier abîmé ou remplacé n'est jamais lancé. */
async function download(fetch, url, file, sha512, onProgress) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`téléchargement : ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0, hash = crypto.createHash('sha512');
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const out = await fs.promises.open(file, 'w');
  let done = 0;
  try {
    for await (const part of res.body) { hash.update(part); await out.write(part); done += part.length; if (total) onProgress(Math.min(100, Math.round((done / total) * 100))); }
  } finally { await out.close(); }
  if (hash.digest('base64') !== sha512) { await fs.promises.rm(file, { force: true }); throw new Error('fichier abîmé'); }
}
const install = (file) => new Promise((ok, fail) => {
  const p = spawn(file, ['/S'], { windowsHide: true, stdio: 'ignore' });
  const timer = setTimeout(() => fail(new Error('installation trop longue')), 5 * 60000);
  p.on('error', (e) => { clearTimeout(timer); fail(e); });
  p.on('exit', (code) => { clearTimeout(timer); if (code) fail(new Error(`installeur : ${code}`)); else ok(); });
});
const isRunning = (exe) => new Promise((done) => {
  if (process.platform !== 'win32') return done(false);
  execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tasklist.exe'), ['/FI', `IMAGENAME eq ${exe}`, '/NH', '/FO', 'CSV'], { windowsHide: true }, (e, out) => done(!e && out.toLowerCase().includes(`"${exe.toLowerCase()}"`)));
});
const open = (file) => new Promise((ok, fail) => {
  const p = spawn(file, [], { detached: true, stdio: 'ignore', cwd: path.dirname(file) });
  p.on('error', fail); p.on('spawn', () => { p.unref(); ok(); });
});
module.exports = { installedVersion, download, install, isRunning, open };
