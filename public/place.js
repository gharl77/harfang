// Faire de la place : l'espace utilisé, les messages les plus lourds de tout le compte et ceux qui les envoient, la corbeille
// et les indésirables à vider, les infolettres. Rien ne part sans qu'on le demande, et ce qui va à la corbeille se reprend.
import { S, boxName, emptyBox, fail, openById, refreshBoxes, role, syncSoon } from './app.js';
import { CAP, bind, has, setEmails, settled } from './jmap.js';
import { newslettersDialog } from './newsletters.js';
import { avatar, confirmDialog, dialog, fmtSize, h, icon, shortDate, t, toast, undoLabel, who } from './ui.js';

const MB = 1048576, SIZES = [2, 5, 10, 25], MOST = 60, MANY = 500, LOT = 250;
const LIGHT = ['from', 'to', 'receivedAt', 'size', 'mailboxIds'], PROPS = [...LIGHT, 'subject', 'attachments'];
const bySize = (x, y) => (y.size || 0) - (x.size || 0);

// Les messages d'au moins « min » octets, hors des dossiers « skip », les plus gros d'abord : de tous (jusqu'à 500), la
// taille et l'expéditeur ; des plus gros, aussi la pièce qui pèse. Un serveur qui ne sait pas trier par taille rend les plus
// récents : on trie ici ceux qu'il a donnés.
export async function biggest(run, accountId, min, skip = [], { alive = () => true, tell = () => {} } = {}) {
  const filter = { minSize: min, ...(skip.length ? { inMailboxOtherThan: skip } : {}) };
  const ask = (sorted) => settled(run, { accountId, filter, ...(sorted ? { sort: [{ property: 'size', isAscending: false }] } : {}), limit: MANY, calculateTotal: true }, { alive, tell });
  let q;
  try { q = await ask(true); } catch (e) { if (e.type !== 'unsupportedSort') throw e; q = await ask(false); }
  const all = [];
  for (let n = 0; n < q.ids.length && alive(); n += LOT) all.push(...(await run([['Email/get', { accountId, ids: q.ids.slice(n, n + LOT), properties: LIGHT }, 'l']])).l.list);
  if (!alive()) return { list: [], all: [], total: 0 };
  all.sort(bySize);
  const top = all.slice(0, MOST).map((e) => e.id);
  const list = top.length ? (await run([['Email/get', { accountId, ids: top, properties: PROPS, bodyProperties: ['name', 'size', 'type'] }, 'e']])).e.list.sort(bySize) : [];
  return { list, all, total: Math.max(q.total ?? 0, all.length) };
}

export async function makeRoom() {
  if (!S.started) return;
  const run = bind(), acc = S.acc, chosen = new Set(), trash = role('trash'), junk = role('junk'), me = new Set(S.identities.map((i) => String(i.email || '').toLowerCase()));
  let dlg = null, min = 5 * MB, rows = [], all = [], total = 0, turn = 0;

  // L'espace utilisé, si le serveur le dit : on le relit après chaque geste, pour voir ce qu'on a gagné.
  const gauge = h('div.room-gauge');
  async function measure() {
    if (!has(CAP.quota)) return;
    try {
      const { q } = await run([['Quota/get', { accountId: acc, ids: null }, 'q']], [CAP.quota]);
      const x = q.list.find((y) => y.resourceType === 'octets'), max = x ? x.hardLimit || x.limit || x.softLimit || 0 : 0;
      gauge.replaceChildren(...(x ? [max ? h('progress.quota', { value: x.used, max, 'aria-label': t('Espace utilisé') }) : '', h('p.muted', max ? t('{0} utilisés sur {1}', fmtSize(x.used), fmtSize(max)) : t('{0} utilisés', fmtSize(x.used)))] : []));
    } catch { gauge.replaceChildren(); }
  }

  // ----- les gros messages -----
  const status = h('p.muted', { role: 'status' }), list = h('div.room-list');
  const sizes = h('div.chips.room-sizes', { role: 'group', 'aria-label': t('Taille des messages') }, SIZES.map((n) => h('button.chipbtn', { type: 'button', 'data-mb': String(n), 'aria-pressed': String(n * MB === min),
    onclick: () => { min = n * MB; for (const b of sizes.children) b.setAttribute('aria-pressed', String(b.dataset.mb === String(n))); load(); } }, t('Plus de {0} Mo', n))));
  const every = h('button.btn', { type: 'button', hidden: true, onclick: () => { const all = rows.every((e) => chosen.has(e.id)); for (const e of rows) if (all) chosen.delete(e.id); else chosen.add(e.id); paint(); } });
  const away = h('button.btn.danger', { type: 'button', disabled: true, onclick: () => throwAway(rows.filter((e) => chosen.has(e.id))) });
  const sum = (list2) => list2.reduce((n, e) => n + (e.size || 0), 0);
  function actions() {
    const picked = rows.filter((e) => chosen.has(e.id));
    away.disabled = !picked.length;
    away.replaceChildren(icon('trash', 16), h('span', picked.length ? (trash ? t('Mettre à la corbeille : {0}', fmtSize(sum(picked))) : t('Supprimer : {0}', fmtSize(sum(picked)))) : trash ? t('Mettre à la corbeille') : t('Supprimer')));
    every.hidden = !rows.length;
    every.textContent = rows.length && rows.every((e) => chosen.has(e.id)) ? t('Tout décocher') : t('Tout cocher');
  }
  const row = (e) => {
    const box = Object.keys(e.mailboxIds || {}).map((id) => S.boxes.get(id)).find(Boolean), mine = box?.role === 'sent' || box?.role === 'drafts';
    const att = [...(e.attachments || [])].sort((x, y) => (y.size || 0) - (x.size || 0))[0], subject = e.subject || t('(sans objet)');
    const pick = h('input', { type: 'checkbox', checked: chosen.has(e.id), 'aria-label': t('Choisir « {0} »', subject), onchange: () => { if (pick.checked) chosen.add(e.id); else chosen.delete(e.id); actions(); } });
    return h('div.room-row', { 'data-id': e.id }, pick,
      h('div.room-main',
        h('button.linkbtn.room-subj', { type: 'button', title: t('Ouvrir ce message'), onclick: () => { dlg?.close(); openById(e.id); } }, h('bdi', subject)),
        h('small.muted', [mine ? t('À {0}', who(e.to?.[0]) || '') : who(e.from?.[0]), shortDate(e.receivedAt), box && boxName(box)].filter(Boolean).join(' · ')),
        att?.name && h('small.muted.room-att', icon('clip', 12), h('bdi', att.name), h('span', fmtSize(att.size || 0)))),
      h('b.room-size', fmtSize(e.size || 0)));
  };
  function paint() {
    const mb = min / MB;
    status.textContent = !rows.length ? t('Aucun message de plus de {0} Mo.', mb)
      : total > rows.length ? t('Les {0} plus gros des {1} messages de plus de {2} Mo : {3}.', rows.length, total, mb, fmtSize(sum(rows)))
        : rows.length > 1 ? t('{0} messages de plus de {1} Mo : {2}.', rows.length, mb, fmtSize(sum(rows))) : t('Un message de plus de {0} Mo : {1}.', mb, fmtSize(sum(rows)));
    list.replaceChildren(...rows.map(row));
    actions(); paintWho();
  }
  async function load() {
    const mine = ++turn, alive = () => mine === turn && !!dlg?.open;
    chosen.clear(); rows = []; all = []; total = 0; list.replaceChildren(); actions(); paintWho();
    status.textContent = t('Recherche…');
    try {
      const got = await biggest(run, acc, min, [trash?.id, junk?.id].filter(Boolean), { alive, tell: (s) => { if (alive()) status.textContent = t('Recherche en cours : {0} sur {1} dossiers', s.done, s.total); } });
      if (!alive()) return;
      ({ list: rows, all, total } = got);
      paint();
    } catch (e) { if (alive()) status.textContent = t(e.message); }
  }
  async function throwAway(picked) {
    if (!picked.length) return;
    const n = picked.length;
    try {
      if (trash) {
        await setEmails(run, acc, { update: Object.fromEntries(picked.map((e) => [e.id, { mailboxIds: { [trash.id]: true } }])) });
        toast(n > 1 ? t('{0} messages mis à la corbeille', n) : t('Message mis à la corbeille'), { timeout: 10000, action: { label: undoLabel(), fn: async () => {
          try { await setEmails(run, acc, { update: Object.fromEntries(picked.map((e) => [e.id, { mailboxIds: { ...e.mailboxIds } }])) }); } catch (err) { fail(err); }
          refreshBoxes(); syncSoon();
          if (dlg?.open) { load(); counts(); measure(); }
        } } });
      } else {
        if (!(await confirmDialog(n > 1 ? t('Supprimer définitivement {0} messages ?', n) : t('Supprimer définitivement ?'), t('Cette action est irréversible.'), t('Supprimer')))) return;
        await setEmails(run, acc, { destroy: picked.map((e) => e.id) });
        toast(n > 1 ? t('{0} messages supprimés', n) : t('Message supprimé'));
      }
      const gone = new Set(picked.map((e) => e.id));
      for (const id of gone) chosen.delete(id);
      rows = rows.filter((e) => !gone.has(e.id)); all = all.filter((e) => !gone.has(e.id)); total = Math.max(rows.length, total - n);
      paint(); refreshBoxes(); syncSoon(); counts(); measure();
    } catch (err) { fail(err); }
  }

  // ----- qui prend le plus de place : les expéditeurs de ces gros messages -----
  const senders = h('div.room-who'), note = h('p.muted'), whoPart = h('section.room-part', { hidden: true }, h('h3', t('Qui prend le plus de place')), note, senders);
  function paintWho() {
    const groups = new Map();
    for (const e of all) {
      const a = e.from?.[0], k = String(a?.email || '').toLowerCase();
      if (!k || me.has(k)) continue;
      const g = groups.get(k) || groups.set(k, { from: a, emails: [], size: 0 }).get(k);
      g.emails.push(e); g.size += e.size || 0;
    }
    const top = [...groups.values()].filter((g) => g.emails.length > 1).sort((x, y) => y.size - x.size).slice(0, 5);
    whoPart.hidden = !top.length;
    note.textContent = t('Parmi les messages de plus de {0} Mo.', min / MB);
    senders.replaceChildren(...top.map((g) => h('div.room-sender', avatar(g.from),
      h('span.room-bin-name', h('b', h('bdi', who(g.from))), h('small.muted', t('{0} messages, {1}', g.emails.length, fmtSize(g.size)))),
      h('button.btn', { type: 'button', onclick: async () => {
        if (trash && !(await confirmDialog(t('Supprimer les {0} messages de {1} ?', g.emails.length, who(g.from)), t('Ils iront dans les éléments supprimés.'), t('Supprimer')))) return;
        throwAway(g.emails);
      } }, icon('trash', 16), h('span', t('Supprimer…'))))));
  }

  // ----- corbeille et indésirables -----
  const bins = h('div.room-bins');
  async function counts() {
    const boxes = [trash, junk].filter(Boolean);
    if (!boxes.length) return;
    let got = [];
    try { got = (await run([['Mailbox/get', { accountId: acc, ids: boxes.map((b) => b.id), properties: ['totalEmails'] }, 'm']])).m.list; } catch {}
    bins.replaceChildren(...boxes.map((b) => {
      const n = got.find((x) => x.id === b.id)?.totalEmails ?? b.totalEmails ?? 0;
      return h('div.room-bin', { 'data-role': b.role }, icon(b.role === 'trash' ? 'trash' : 'junk', 18),
        h('span.room-bin-name', h('b', boxName(b)), h('small.muted', n > 1 ? t('{0} messages', n) : n ? t('1 message') : t('Vide'))),
        h('button.btn', { type: 'button', disabled: !n, onclick: async () => { await emptyBox(S.boxes.get(b.id) || b); if (dlg?.open) { counts(); measure(); } } }, t('Vider')));
    }));
  }

  await dialog({ title: t('Faire de la place'), ok: t('Fermer'), cancel: null, wide: true, onOpen: (d) => { dlg = d; measure(); counts(); load(); },
    body: h('div.room', gauge,
      h('section.room-part', h('h3', t('Gros messages')),
        h('p.muted', t('Les plus lourds de tous vos dossiers. Ce qui va à la corbeille ne libère l’espace qu’une fois la corbeille vidée.')),
        sizes, status, list, h('div.room-acts', every, away)),
      whoPart,
      (trash || junk) && h('section.room-part', h('h3', t('Corbeille et indésirables')), bins),
      role('inbox') && h('section.room-part', h('h3', t('Infolettres')),
        h('p.muted', t('Ce qui arrive en nombre et ne se lit plus : désabonnez-vous, ou supprimez d’un coup tout ce qu’un expéditeur a envoyé.')),
        h('div', h('button.btn', { type: 'button', onclick: () => { dlg?.close(); newslettersDialog(); } }, icon('list', 16), h('span', t('Voir les infolettres')))))) });
  turn++;
}

// Une boîte presque pleine le dit, une fois par jour au plus, avec de quoi y remédier.
export async function roomWarning(run, accountId, { now = Date.now(), store = localStorage } = {}) {
  if (!has(CAP.quota)) return null;
  const day = new Date(now).toISOString().slice(0, 10), key = 'harfang.place.' + accountId;
  try { if (store.getItem(key) === day) return null; } catch {}
  const { q } = await run([['Quota/get', { accountId, ids: null }, 'q']], [CAP.quota]);
  const x = q.list.find((y) => y.resourceType === 'octets'), max = x ? x.hardLimit || x.limit || 0 : 0;
  if (!max || x.used / max < 0.9) return null;
  try { store.setItem(key, day); } catch {}
  return Math.min(100, Math.round((x.used / max) * 100));
}
