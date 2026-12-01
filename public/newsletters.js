// Infolettres et listes : qui en envoie, combien, lesquelles on lit — et de quoi s'en défaire.
import { S, UNSUB, boxName, fail, flatBoxes, refreshBoxes, role, searchFrom, settingsCtx, syncSoon } from './app.js';
import { bind, setEmails } from './jmap.js';
import { senderRule, unsubscribe } from './reader.js';
import { isBlocked, newId, rulesAvailable } from './rules.js';
import { editRule } from './settings.js';
import { avatar, confirmDialog, dialog, h, icon, menu, shortDate, t, toast, undoLabel, who } from './ui.js';

const MOST = 1500, PAGE = 250, LIST_ID = 'header:List-Id:asText';
const props = () => ['from', 'receivedAt', 'keywords', 'subject', 'mailboxIds', UNSUB, LIST_ID];
// Les messages d'un dossier qui disent comment se désabonner, les plus récents d'abord.
async function scan(run, accountId, box, alive, tell) {
  const sort = [{ property: 'receivedAt', isAscending: false }], whole = { inMailbox: box.id };
  const find = async (filter, most) => {
    const ids = [];
    for (let turn = 0; ids.length < most && turn < 200; turn++) {
      const { q } = await run([['Email/query', { accountId, filter, sort, position: ids.length, limit: Math.min(500, most) }, 'q']]);
      ids.push(...q.ids);
      if (!alive()) break;
      // Un gros dossier : la recherche se poursuit sur le serveur, on attend qu'elle aboutisse.
      if (!q.ids.length && q.searching) { await new Promise((r) => setTimeout(r, 300)); continue; }
      if (!q.ids.length || q.ids.length < Math.min(500, most, q.limit || 500)) break;
    }
    return ids.slice(0, most);
  };
  const read = async (ids, said = tell) => {
    const out = [];
    for (let n = 0; n < ids.length; n += PAGE) {
      if (!alive()) return [];
      said(Math.min(ids.length, n + PAGE), ids.length);
      out.push(...(await run([['Email/get', { accountId, ids: ids.slice(n, n + PAGE), properties: props() }, 'e']])).e.list.filter((e) => e[UNSUB]?.length));
    }
    return out;
  };
  let ids = null;
  try { ids = await find({ operator: 'AND', conditions: [whole, { header: ['List-Unsubscribe'] }] }, MOST); } catch (e) { if (e.auth || e.net) throw e; }
  // Un serveur peut ne pas savoir chercher cet en-tête, et même ne pas le dire : quelques messages le montrent. On trie alors ici.
  if (ids && !ids.length && !(await read(await find(whole, 100), () => {})).length) return [];
  return read(ids?.length ? ids : await find(whole, MOST));
}
// Par expéditeur ; une liste de discussion, où plusieurs écrivent, par liste.
const listOf = (e) => (/<([^<>\s]+)>/.exec(e[LIST_ID] || '')?.[1] || '').toLowerCase();
export function grouped(emails) {
  const authors = new Map();
  for (const e of emails) { const l = listOf(e); if (l) (authors.get(l) || authors.set(l, new Set()).get(l)).add((e.from?.[0]?.email || '').toLowerCase()); }
  const out = new Map();
  for (const e of emails) {
    const l = listOf(e), many = l && authors.get(l).size > 2, from = e.from?.[0] || { email: '' }, key = many ? 'liste:' + l : (from.email || '').toLowerCase();
    if (!key) continue;
    const g = out.get(key) || out.set(key, { key, list: many, name: many ? (e[LIST_ID].replace(/<[^>]*>/g, '').replace(/^["\s]+|["\s]+$/g, '') || l) : who(from), email: many ? l : from.email, from: many ? { name: l, email: l } : from, emails: [], read: 0, last: e }).get(key);
    g.emails.push(e);
    if (e.keywords?.$seen) g.read++;
    if (e.receivedAt > g.last.receivedAt) g.last = e;
  }
  return [...out.values()];
}
const ORDERS = { many: (a, b) => b.emails.length - a.emails.length || (a.last.receivedAt < b.last.receivedAt ? 1 : -1), unread: (a, b) => a.read / a.emails.length - b.read / b.emails.length || b.emails.length - a.emails.length, recent: (a, b) => (a.last.receivedAt < b.last.receivedAt ? 1 : -1) };

export async function newslettersDialog() {
  const run = bind(), acc = S.acc, done = new Set();
  let order = 'many', groups = [], turn = 0, dlg = null;
  const places = flatBoxes().map((x) => x.box || x).filter((b) => b && !['sent', 'drafts', 'trash', 'junk', 'all', 'flagged', 'important'].includes(b.role));
  const status = h('p.muted', { role: 'status' }), list = h('div.nl-list');
  const where = h('select.field', { 'aria-label': t('Où chercher'), onchange: () => load() }, h('option', { value: role('inbox')?.id || '' }, boxName(role('inbox'))), places.filter((b) => b.role !== 'inbox').map((b) => h('option', { value: b.id }, boxName(b))), places.length > 1 && h('option', { value: '*' }, t('Tous les dossiers')));
  const sort = h('select.field', { 'aria-label': t('Trier'), onchange: () => { order = sort.value; paint(); } }, [['many', t('Les plus nombreuses')], ['unread', t('Les moins lues')], ['recent', t('Les plus récentes')]].map(([v, l]) => h('option', { value: v }, l)));
  const trashAll = async (g) => {
    const trash = role('trash'), ids = g.emails;
    if (!trash) return;
    if (!(await confirmDialog(t('Supprimer les {0} messages de {1} ?', ids.length, g.name), t('Ils iront dans les éléments supprimés.'), t('Supprimer')))) return;
    try {
      await setEmails(run, acc, { update: Object.fromEntries(ids.map((e) => [e.id, { mailboxIds: { [trash.id]: true } }])) });
      groups = groups.filter((x) => x !== g); paint(); refreshBoxes(); syncSoon();
      toast(t('{0} messages supprimés', ids.length), { timeout: 10000, action: { label: undoLabel(), fn: async () => { try { await setEmails(run, acc, { update: Object.fromEntries(ids.map((e) => [e.id, { mailboxIds: { ...e.mailboxIds } }])) }); } catch (err) { fail(err); } syncSoon(); } } });
    } catch (err) { fail(err); }
  };
  const row = (g) => {
    const pct = Math.round((g.read / g.emails.length) * 100), gone = done.has(g.key) || (!g.list && isBlocked(g.email));
    const more = (ev) => menu(ev.currentTarget, [
      !g.list && { label: t('Voir ses messages'), icon: 'search', fn: () => { dlg.close(); searchFrom(g.email); } },
      !g.list && rulesAvailable() && { label: t('Ranger dans un dossier…'), icon: 'move', fn: () => editRule(settingsCtx(), { id: newId(), name: g.name, enabled: true, match: 'all', conds: [{ field: 'from', op: 'is', value: g.email }], stop: true }, true) },
      !g.list && rulesAvailable() && !isBlocked(g.email) && { label: t('Bloquer {0}', g.email), icon: 'junk', fn: async () => { if (await senderRule('blocked', g.email)) paint(); } },
      role('trash') && { label: t('Supprimer ses {0} messages…', g.emails.length), icon: 'trash', danger: true, fn: () => trashAll(g) },
    ].filter(Boolean));
    return h('div.nl-row', { class: gone ? 'is-off' : '' }, avatar(g.from),
      h('div.nl-main', h('b', g.name), h('small', g.email), h('small', `${g.emails.length > 1 ? t('{0} messages', g.emails.length) : t('1 message')} · ${pct ? t('lus : {0} %', pct) : t('jamais lus')} · ${t('dernier : {0}', shortDate(g.last.receivedAt))}`)),
      h('div.nl-acts', gone ? h('span.muted', isBlocked(g.email) ? t('Bloqué') : t('Désabonnement demandé')) : h('button.btn', { type: 'button', onclick: async () => { if (await unsubscribe(g.last, () => dlg.close())) { done.add(g.key); paint(); } } }, t('Se désabonner')),
        h('button.ibtn', { type: 'button', title: t('Autres actions'), 'aria-label': t('Autres actions : {0}', g.name), onclick: more }, icon('more'))));
  };
  function paint() {
    groups.sort(ORDERS[order]);
    const total = groups.reduce((n, g) => n + g.emails.length, 0);
    status.textContent = groups.length ? [groups.length > 1 ? t('{0} expéditeurs', groups.length) : t('1 expéditeur'), total > 1 ? t('{0} messages', total) : t('1 message')].join(', ') : t('Aucune infolettre trouvée ici.');
    list.replaceChildren(...groups.map(row));
  }
  async function load() {
    const mine = ++turn, alive = () => mine === turn && !!dlg?.open, boxes = where.value === '*' ? places : [{ id: where.value }];
    list.replaceChildren(); status.textContent = t('Recherche…');
    const all = new Map();
    try {
      for (const [i, box] of boxes.entries()) {
        for (const e of await scan(run, acc, box, alive, (n, of) => { if (alive()) status.textContent = boxes.length > 1 ? t('Recherche : dossier {0} sur {1}', i + 1, boxes.length) : t('Recherche : {0} messages sur {1}', n, of); })) all.set(e.id, e);
        if (!alive()) return;
      }
      groups = grouped([...all.values()]);
      paint();
    } catch (e) { if (alive()) status.textContent = t(e.message); }
  }
  await dialog({ title: t('Infolettres'), ok: t('Fermer'), cancel: null, wide: true, onOpen: (d) => { dlg = d; load(); },
    body: h('div.nl', h('p.muted', t('Les listes et les infolettres que vous recevez, reconnues à leur lien de désabonnement.')), h('div.two', where, sort), status, list) });
  turn++;
}
