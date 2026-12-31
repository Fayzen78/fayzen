'use strict';
// La liste des applis. Elle vient d'internet : tout est vérifié, et une appli ne peut venir que du compte du launcher.
const HEX = /^#[0-9a-f]{6}$/i, IMAGE = /^[a-z0-9-]+\.(png|jpg|webp)$/, NAME = /^[\w][\w .-]{0,60}$/;
const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

function cleanApp(a) {
  if (!a || typeof a !== 'object' || !/^[a-z0-9-]{1,40}$/.test(a.id)) return null;
  const app = { id: a.id, nom: text(a.nom, 40), texte: text(a.texte, 200) || '', fond: a.fond, encre: a.encre, icone: a.icone, affiche: a.affiche };
  if (!app.nom || !HEX.test(app.fond) || !HEX.test(app.encre) || !IMAGE.test(app.icone) || !IMAGE.test(app.affiche)) return null;
  if (a.lien !== undefined) {
    // Un jeu Roblox : on ouvre seulement sa page.
    return /^https:\/\/www\.roblox\.com\/[\w/?=&.%-]+$/.test(a.lien) ? { ...app, lien: a.lien } : null;
  }
  const safe = [a.depot, a.dossier, a.exe].every((v) => typeof v === 'string' && NAME.test(v) && !v.includes('..'));
  if (!safe || !/\.exe$/i.test(a.exe)) return null;
  const donnees = typeof a.donnees === 'string' && NAME.test(a.donnees) && !a.donnees.includes('..') ? a.donnees : null;
  return { ...app, depot: a.depot, dossier: a.dossier, exe: a.exe, donnees };
}
/** Les applis valables, sans doublon ; null si la liste elle-même est illisible. */
function cleanCatalogue(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  return list.map(cleanApp).filter((a) => a && !seen.has(a.id) && seen.add(a.id));
}
/** Lit le fichier latest.yml que electron-builder publie avec chaque version. */
function readLatest(yml) {
  const get = (k) => new RegExp(`^${k}: *'?([^'\\r\\n]+?)'? *$`, 'm').exec(yml)?.[1];
  const version = get('version'), file = get('path'), sha512 = get('sha512');
  if (!/^\d+\.\d+\.\d+$/.test(version || '') || !/^[\w .-]+\.exe$/i.test(file || '') || !/^[A-Za-z0-9+/]{86}==$/.test(sha512 || '')) return null;
  return { version, file, sha512 };
}
function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
module.exports = { cleanCatalogue, readLatest, newer };
