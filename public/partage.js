// Partager un de ses dossiers, ou un de ses calendriers, avec quelqu'un du même serveur de courriel. Sur un serveur JMAP qui le
// permet (Stalwart, par exemple), la personne se cherche dans l'annuaire du serveur ; en mode IMAP, on donne son adresse telle que
// le serveur la connaît (ses droits d'accès, que traduit lib/imap.js). Trois niveaux, voir droits.js. La personne trouve ensuite le
// dossier parmi ses boîtes partagées, ou le calendrier dans son agenda.
import { S, fail } from './app.js';
import { CAP, has, jmap, ref } from './jmap.js';
import { ORDER, aclName, isEveryone, levelOf, rightsOf, shareMap } from './droits.js';
import { avatar, debounce, dialog, h, ibtn, t, toast, who } from './ui.js';

const NAMES = {
  box: { read: 'Peut lire', edit: 'Peut lire et classer', all: 'Peut tout faire' },
  cal: { read: 'Peut voir', edit: 'Peut modifier', all: 'Peut tout faire' },
};
const HINTS = {
  box: { read: 'Lire les messages, les marquer comme lus.', edit: 'Aussi : en ajouter, en retirer, les déplacer, les marquer d’un indicateur.', all: 'Aussi : créer des sous-dossiers, renommer ou supprimer le dossier, le partager à son tour.' },
  cal: { read: 'Voir les événements.', edit: 'Aussi : en créer, les modifier, les supprimer.', all: 'Aussi : supprimer le calendrier, le partager à son tour.' },
};
const low = (s) => String(s || '').trim().toLowerCase();
// Un annuaire où chercher les personnes (JMAP Sharing) ; sans lui (IMAP), on donne l'adresse.
const directory = () => !!S.session?.principals && has(CAP.principals);

// Un de ses dossiers, sur un serveur qui sait les partager. (Une boîte qu'on regarde parce qu'on la partage avec nous, non.)
export const canShareBox = (b) => !!b && has(CAP.share) && !b.shared && !S.session?.viewing && b.myRights?.mayShare !== false;
// Un de ses calendriers, sur un serveur JMAP qui sait les partager : il dit avec qui il l'est déjà (« shareWith »).
export const canShareCal = (c) => !!c && directory() && !S.session?.viewing && Object.hasOwn(c, 'shareWith') && c.myRights?.mayShare !== false;

// Qui sont ces personnes, d'après l'annuaire ; en IMAP, leur nom est leur adresse.
async function people(ids) {
  const out = new Map(ids.map((id) => [id, { id, name: isEveryone(id) ? t('Tout le monde') : id, email: /@/.test(id) ? id : '' }]));
  if (!directory() || !ids.length) return out;
  const r = await jmap([['Principal/get', { accountId: S.session.principals, ids, properties: ['name', 'email', 'type'] }, 'p']], [CAP.principals]);
  for (const p of r.p.list || []) out.set(p.id, { id: p.id, name: p.name || p.email || p.id, email: p.email || '', group: p.type === 'group' });
  return out;
}
// Les personnes de l'annuaire dont le nom ou l'adresse contient ce texte.
async function search(text) {
  const r = await jmap([['Principal/query', { accountId: S.session.principals, filter: { text }, limit: 8 }, 'q'],
    ['Principal/get', { accountId: S.session.principals, '#ids': ref('q', 'Principal/query', '/ids'), properties: ['name', 'email', 'type'] }, 'p']], [CAP.principals]);
  return (r.p.list || []).filter((p) => p.id !== S.session.me && ['individual', 'group'].includes(p.type || 'individual'))
    .map((p) => ({ id: p.id, name: p.name || p.email || p.id, email: p.email || '', group: p.type === 'group' }));
}

// La fenêtre : avec qui c'est partagé, à quel niveau ; ajouter quelqu'un, retirer quelqu'un. « save(map) » enregistre le
// partage complet (null : avec personne).
async function shareDialog({ kind, name, shareWith, mine, save }) {
  const ids = Object.keys(shareWith || {});
  const known = await people(ids);
  const rows = ids.map((id) => ({ ...known.get(id), rights: shareWith[id], level: levelOf(kind, shareWith[id]) }));
  const me = new Set([S.session?.me, S.session?.username, ...(mine || [])].filter(Boolean).map(low));
  const list = h('div.share-list', { role: 'list' }), err = h('p.form-error', { role: 'alert' }), found = h('div.share-found', { role: 'listbox', 'aria-label': t('Personnes trouvées') });
  const levelPick = (value, onchange, label) => h('select.field.share-level', { 'aria-label': label, onchange: (e) => onchange(e.target.value) },
    value === 'custom' && h('option', { value: 'custom', selected: true }, t('Droits particuliers')),
    ORDER.map((l) => h('option', { value: l, selected: l === value, title: t(HINTS[kind][l]) }, t(NAMES[kind][l]))));
  const paint = () => list.replaceChildren(...(rows.length ? rows.map((r) => h('div.share-row', { role: 'listitem' },
    avatar({ name: r.name, email: r.email || r.id }),
    h('div.share-who', h('b', h('bdi', r.name)), r.email && r.email !== r.name && h('span.muted', h('bdi', r.email)), r.group && h('span.muted', t('Groupe'))),
    levelPick(r.level, (l) => { r.level = l; if (l !== 'custom') r.rights = rightsOf(kind, l); }, t('Ce que peut faire {0}', r.name)),
    ibtn('x', t('Ne plus partager avec {0}', r.name), () => { rows.splice(rows.indexOf(r), 1); paint(); })))
    : [h('p.share-none.muted', kind === 'box' ? t('Ce dossier n’est partagé avec personne.') : t('Ce calendrier n’est partagé avec personne.'))]));
  paint();

  let level = 'read';
  const input = h('input.field', { type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '200',
    placeholder: directory() ? t('Nom ou adresse de la personne') : t('Adresse de la personne sur ce serveur'), 'aria-label': t('Avec qui partager') });
  const add = (p) => {
    err.textContent = '';
    if (me.has(low(p.id)) || me.has(low(p.email))) { err.textContent = t('C’est vous : vous avez déjà tous les droits.'); return; }
    const had = rows.find((r) => r.id === p.id);
    if (had) { had.level = level; had.rights = rightsOf(kind, level); } else rows.push({ ...p, rights: rightsOf(kind, level), level });
    input.value = ''; found.replaceChildren(); paint();
  };
  const show = (list) => found.replaceChildren(...list.map((p) => h('button.share-pick', { type: 'button', role: 'option', onclick: () => add(p) },
    avatar({ name: p.name, email: p.email || p.id }), h('span', h('bdi', p.name)), p.email && p.email !== p.name && h('span.muted', h('bdi', p.email)))));
  let asked = 0;
  const look = debounce(async () => {
    const q = input.value.trim(), mineNow = ++asked;
    if (!directory() || q.length < 2) return void found.replaceChildren();
    try { const list = await search(q); if (mineNow === asked) show(list); } catch (e) { if (mineNow === asked) err.textContent = e.message; }
  }, 250);
  // Entrée : la seule personne trouvée, ou celle dont c'est l'adresse ; en IMAP, l'adresse donnée.
  const take = async () => {
    const q = input.value.trim();
    if (!q) return;
    if (me.has(low(q))) { err.textContent = t('C’est vous : vous avez déjà tous les droits.'); return; }
    if (!directory()) {
      const id = aclName(q);
      if (!id) { err.textContent = t('Donnez l’adresse de la personne, sans espace.'); return; }
      return add({ id, name: id, email: /@/.test(id) ? id : '' });
    }
    try {
      const list = await search(q), exact = list.filter((p) => low(p.email) === low(q));
      const one = exact.length === 1 ? exact[0] : list.length === 1 ? list[0] : null;
      if (one) return add(one);
      show(list);
      err.textContent = list.length ? t('Choisissez la personne dans la liste.') : t('Personne de ce nom ou de cette adresse sur votre serveur de courriel.');
    } catch (e) { err.textContent = e.message; }
  };
  input.addEventListener('input', look);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); take(); } });

  const before = JSON.stringify(shareMap(rows));
  return dialog({
    title: kind === 'box' ? t('Partager le dossier « {0} »', name) : t('Partager le calendrier « {0} »', name), wide: true, ok: t('Enregistrer'),
    body: [
      h('p.muted', kind === 'box' ? t('Les personnes de votre serveur de courriel à qui vous ouvrez ce dossier le retrouvent parmi leurs boîtes partagées.')
        : t('Les personnes de votre serveur de courriel à qui vous ouvrez ce calendrier le retrouvent dans leur agenda.')),
      list,
      h('div.share-add', input, levelPick(level, (l) => { level = l; }, t('Niveau pour la personne ajoutée')), h('button.btn', { type: 'button', onclick: take }, t('Ajouter'))),
      found, err,
      kind === 'box' && h('p.muted.share-note', t('Selon le serveur, un message qu’une autre personne a lu peut paraître lu chez vous aussi.')),
    ],
    onOpen: () => input.focus(),
    save: async () => {
      const map = shareMap(rows);
      if (JSON.stringify(map) === before) return true;
      try { await save(map); } catch (e) { fail(e); return false; }
      toast(map ? t('Partage enregistré') : t('Ce n’est plus partagé avec personne'));
      return true;
    },
  });
}

// Partager un dossier. Ce qui est partagé se relit au serveur, à jour, à chaque ouverture.
export async function shareBox(b) {
  try {
    const r = await jmap([['Mailbox/get', { accountId: S.acc, ids: [b.id], properties: ['name', 'shareWith', 'myRights'] }, 'm']], [CAP.share]);
    const box = r.m.list?.find((x) => x.id === b.id);
    if (!box) return toast(t('Ce dossier n’existe plus sur le serveur'), { error: true });
    if (box.myRights?.mayShare === false) return toast(t('Le serveur ne vous permet pas de partager ce dossier.'), { error: true });
    await shareDialog({ kind: 'box', name: box.name || b.name, shareWith: box.shareWith, mine: (S.identities || []).map((i) => i.email),
      save: (map) => jmap([['Mailbox/set', { accountId: S.acc, update: { [b.id]: { shareWith: map } } }, 's']], [CAP.share]) });
  } catch (e) { fail(e); }
}
// Partager un calendrier du compte ouvert (« accountId »).
export async function shareCal(c, accountId) {
  try {
    const r = await jmap([['Calendar/get', { accountId, ids: [c.id], properties: ['name', 'shareWith', 'myRights'] }, 'c']], [CAP.calendars, CAP.principals]);
    const cal = r.c.list?.find((x) => x.id === c.id);
    if (!cal) return toast(t('Ce calendrier n’existe plus sur le serveur'), { error: true });
    await shareDialog({ kind: 'cal', name: cal.name || c.name, shareWith: cal.shareWith, mine: (S.identities || []).map((i) => i.email),
      save: (map) => jmap([['Calendar/set', { accountId, update: { [c.id]: { shareWith: map } } }, 's']], [CAP.calendars, CAP.principals]) });
  } catch (e) { fail(e); }
}
