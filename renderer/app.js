'use strict';
{
const api = window.fayzen, $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v !== false && v != null || k.startsWith('aria-')) e.setAttribute(k, v === true && !k.startsWith('aria-') ? '' : String(v));
  }
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return e;
}
const quiet = (label, run) => el('button', { class: 'quiet', type: 'button', onclick: run }, label);
const big = (label, run) => el('button', { class: 'big', onclick: run }, label);
let apps = [], current = null, offline = false, update = { status: 'off' }, version = '';

function paint(fond, encre) {
  document.documentElement.style.setProperty('--fond', fond); document.documentElement.style.setProperty('--encre', encre);
  api.setFrame();
}
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((v, n) => v !== y[n]); return i >= 0 && x[i] > y[i]; };

// ---- Le menu ----
function actions(a) {
  if (a.status === 'downloading' || a.status === 'installing') {
    const wait = a.status === 'installing';
    return [el('div', { class: 'progress', role: 'status' }, el('b', {}, wait ? 'Installation...' : `Téléchargement ${a.percent} %`), el('div', { class: `track${wait ? ' wait' : ''}` }, el('i', { style: `width:${a.percent}%` })))];
  }
  if (a.lien) return [big('Jouer', () => api.open(a.id))];
  if (!a.installed) return [big(`Installer`, () => api.install(a.id))];
  if (a.latest && newer(a.latest.version, a.installed)) return [big('Mettre à jour', () => api.install(a.id)), quiet('Ouvrir quand même', () => api.open(a.id))];
  return [big('Ouvrir', () => api.open(a.id))];
}
function note(a) {
  if (a.status === 'error') return a.error;
  if (a.status === 'installing' || a.status === 'downloading') return '';
  if (a.lien) return 'S’ouvre sur Roblox.';
  if (offline) return a.installed ? `Version ${a.installed}. Pas d’internet : impossible de chercher les mises à jour.` : 'Pas d’internet. Connecte-toi pour l’installer.';
  if (!a.installed) return a.latest ? `Version ${a.latest.version}` : '';
  return a.latest && newer(a.latest.version, a.installed) ? `La version ${a.latest.version} est sortie. Tu as la ${a.installed}.` : `Version ${a.installed}`;
}
let shown = '';
function render() {
  const a = apps.find((x) => x.id === current) || apps[0];
  if (!a) return;
  current = a.id;
  if (shown !== a.id) {
    shown = a.id; paint(a.fond, a.encre);
    $('poster').src = `/image/${a.affiche}`; $('poster').hidden = false; $('poster').onload = () => api.setFrame();
    $('main').replaceChildren(el('h1', {}, a.nom), el('p', {}, a.texte), el('div', { class: 'do', id: 'do' }), el('p', { class: 'note', id: 'note', role: 'status' }));
  }
  // On ne remplace les boutons que s'ils changent, pour garder la sélection au clavier.
  const next = actions(a), focused = $('do').contains(document.activeElement);
  if ($('do').innerHTML !== next.map((n) => n.outerHTML).join('')) { $('do').replaceChildren(...next); if (focused) $('do').querySelector('button')?.focus(); }
  if ($('note').textContent !== note(a)) $('note').textContent = note(a);
  const nav = $('apps');
  if (nav.dataset.ids !== apps.map((x) => x.id).join()) {
    nav.dataset.ids = apps.map((x) => x.id).join();
    nav.replaceChildren(...apps.map((x) => el('button', { 'data-id': x.id, title: x.nom, 'aria-label': x.nom, onclick: () => choose(x.id) }, el('img', { src: `/image/${x.icone}`, alt: '' }))));
  }
  for (const b of nav.children) b.setAttribute('aria-pressed', String(b.dataset.id === a.id));
}
function choose(id) { current = id; api.last(id); render(); $('apps').querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
function setApps(s) { apps = s.apps; offline = s.offline; render(); }
addEventListener('keydown', (e) => {
  if (!apps.length || document.querySelector('dialog[open]') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.preventDefault();
  const i = apps.findIndex((a) => a.id === current) + (e.key === 'ArrowRight' ? 1 : -1);
  if (apps[i]) choose(apps[i].id);
});

// ---- Clés ----
function gate(code) {
  const problem = el('p', { class: 'problem', role: 'alert' });
  const input = el('input', { id: 'gate-key', 'aria-label': 'Clé d’accès', placeholder: 'PLATINE-...', autocomplete: 'off', oninput: () => problem.replaceChildren() });
  const copy = quiet('Copier le code', () => { api.copy(code); copy.textContent = 'Code copié'; setTimeout(() => { copy.textContent = 'Copier le code'; }, 2000); });
  $('main').className = 'gate';
  $('main').replaceChildren(el('h1', {}, 'Entre ta clé d’accès'), el('ol', {},
    el('li', {}, el('b', {}, 'Envoie ce code à Fayzen'), el('div', { class: 'code' }, el('output', { id: 'gate-code' }, code), copy)),
    el('li', {}, el('b', {}, 'Colle la clé qu’on te renvoie'), el('form', { onsubmit: async (e) => {
      e.preventDefault(); if (!input.value.trim()) return input.focus();
      const r = await api.unlock(input.value); if (r.error) { problem.replaceChildren(r.error); input.select(); }
    } }, input, el('button', { class: 'big' }, 'Ouvrir')), problem)));
  input.focus();
}
function keyDialog() {
  const d = $('dialog'), out = el('div', { id: 'new-key', role: 'status' });
  const input = el('input', { id: 'friend-code', 'aria-label': 'Code du PC de ton pote', placeholder: 'ABCD-EFGH-JKLM', autocomplete: 'off' });
  d.replaceChildren(el('h2', {}, 'Créer une clé'), el('p', {}, 'Colle le code que ton pote t’a envoyé. Sa clé ouvrira toutes tes applis, seulement sur son PC.'),
    el('form', { onsubmit: async (e) => {
      e.preventDefault(); if (!input.value.trim()) return input.focus();
      const r = await api.makeKey(input.value);
      out.replaceChildren(...(r.error ? [el('p', { class: 'problem' }, r.error)] : [el('p', {}, `Clé pour ${r.code}, déjà copiée. Envoie-la à ton pote.`), el('code', {}, r.key)]));
    } }, input, el('button', { class: 'big' }, 'Créer la clé')), out,
    el('div', { class: 'do' }, el('span', { style: 'margin-right:auto' }, `Fayzen ${version}`), quiet('Fermer', () => d.close())));
  d.showModal(); input.focus();
}
$('keys').onclick = keyDialog;

// ---- Mise à jour du menu lui-même ----
let asked = false;
function showUpdate() {
  const d = $('update-dialog'), { status, version: v, percent } = update;
  if (!d.open) {
    if (status !== 'available' || asked || $('dialog').open || sessionStorage.getItem('plus-tard') === v) return;
    asked = true;
  } else if (status === 'none') return d.close();
  const later = quiet('Plus tard', () => d.close()), go = (l) => big(l, () => api.installUpdate());
  const [title, text, ...buttons] = {
    available: ['Nouvelle mise à jour', `Fayzen ${v} est là. Tes applis ne bougent pas.`, later, go('Mettre à jour')],
    downloading: ['Téléchargement', `Fayzen redémarre tout seul à la fin. ${percent || 0} %`],
    ready: ['Installation', 'Fayzen se ferme et revient dans un instant.'],
    failed: ['La mise à jour a échoué', 'Vérifie ta connexion, puis réessaie.', later, go('Réessayer')],
  }[status];
  d.replaceChildren(el('h2', { id: 'update-title' }, title), el('p', {}, text), buttons.length ? el('div', { class: 'do' }, ...buttons) : el('div', { class: 'track' }, el('i', { style: `width:${status === 'ready' ? 100 : percent || 0}%` })));
  if (!d.open) d.showModal();
  d.querySelector('.big')?.focus();
}
$('update-dialog').addEventListener('close', () => sessionStorage.setItem('plus-tard', update.version || ''));

(async () => {
  const s = await api.start();
  version = s.version; update = s.update; api.onUpdate((u) => { update = u; showUpdate(); });
  if (s.locked) { paint('#2447d6', '#ffffff'); gate(s.code); }
  else { $('keys').hidden = !s.owner; current = s.last; api.onApps(setApps); setApps(s); }
  showUpdate();
})();
}
