// Ignorer une conversation, comme dans Outlook : ses messages vont aux éléments supprimés, et ceux qui la continuent aussi, dès
// que Harfang les voit arriver. Ce qu'on a soi-même envoyé reste où il est. Depuis les éléments supprimés, « Ne plus ignorer »
// la ramène dans la boîte de réception. La liste suit la personne d'un appareil à l'autre ; Harfang fermé, le serveur
// l'applique aussi aux comptes à l'écoute (voir lib/watch.js).
import { S, role, syncSoon } from './app.js';
import { bind, mailPath, ref } from './jmap.js';
import { prefs, savePrefs, t, toast } from './ui.js';
import { IGNORE_PROPS as PROPS, matchOf, topicOf } from './ignorees.js';

const MOST = 100, IDS = 20, THREADS = 6;
// Les numéros de conversation ne valent que dans leur compte.
const here = () => mailPath('') + '|' + S.acc;
const mine = () => (prefs.ignored || []).filter((x) => x?.a === here());
export const ignoredHere = mine;
export const isIgnored = (e) => !!matchOf(mine(), e);
// Ce qui ne bouge pas : ce qu'on a envoyé, les brouillons, et ce qui est déjà aux éléments supprimés.
const stays = (m, trash) => !!m.mailboxIds?.[trash.id] || !!m.keywords?.$draft || Object.keys(m.mailboxIds || {}).every((id) => id === role('sent')?.id || id === role('drafts')?.id);
async function threadOf(run, acc, threadId) {
  const r = await run([['Thread/get', { accountId: acc, ids: [threadId] }, 't'], ['Email/get', { accountId: acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: PROPS }, 'e']]);
  return r.e.list;
}

export async function ignoreThread(e) {
  const run = bind(), acc = S.acc, trash = role('trash');
  if (!trash) return toast(t('Ce compte n’a pas de dossier des éléments supprimés.'), { error: true });
  const all = await threadOf(run, acc, e.threadId);
  const entry = { a: here(), t: [e.threadId], m: [...new Set(all.flatMap((m) => m.messageId || []))].slice(-IDS), s: topicOf(e.subject).slice(0, 120), at: Date.now() };
  prefs.ignored = [...(prefs.ignored || []).filter((x) => !(x.a === entry.a && x.t?.includes(e.threadId))), entry].slice(-MOST);
  savePrefs();
  const moved = all.filter((m) => !stays(m, trash));
  if (moved.length) await run([['Email/set', { accountId: acc, update: Object.fromEntries(moved.map((m) => [m.id, { mailboxIds: { [trash.id]: true } }])) }, 's']]);
  syncSoon();
  toast(t('Conversation ignorée : ses messages, et ceux qui la continueront, vont aux éléments supprimés.'), { timeout: 12000, action: { label: t('Annuler'), fn: async () => {
    forget(e);
    if (moved.length) await run([['Email/set', { accountId: acc, update: Object.fromEntries(moved.map((m) => [m.id, { mailboxIds: { ...m.mailboxIds } }])) }, 's']]).catch(() => {});
    syncSoon();
  } } });
}
const forget = (e) => forgetIgnored(matchOf(mine(), e));
// Depuis les réglages : ce qui est déjà aux éléments supprimés y reste.
export function forgetIgnored(x) { prefs.ignored = (prefs.ignored || []).filter((y) => y !== x); savePrefs(); }
// Ne plus ignorer : la conversation revient dans la boîte de réception.
export async function unignoreThread(e) {
  const run = bind(), acc = S.acc, trash = role('trash'), inbox = role('inbox');
  forget(e);
  if (trash && inbox) {
    const back = (await threadOf(run, acc, e.threadId)).filter((m) => m.mailboxIds?.[trash.id] && !m.keywords?.$draft);
    if (back.length) await run([['Email/set', { accountId: acc, update: Object.fromEntries(back.map((m) => [m.id, { mailboxIds: { [inbox.id]: true } }])) }, 's']]);
  }
  syncSoon();
  toast(t('Cette conversation n’est plus ignorée.'));
}
// Les messages arrivés qui continuent une conversation ignorée vont la rejoindre. Appelé à chaque actualisation, au plus deux
// fois par minute (« now » : tout de suite) ; ce qu'ils apprennent (leur numéro) sert à reconnaître la suite.
let sweptAt = 0;
export async function sweepIgnored(now = false) {
  const list = mine(), inbox = role('inbox'), trash = role('trash');
  if (!list.length || !inbox || !trash || (!now && Date.now() - sweptAt < 30000)) return;
  sweptAt = Date.now();
  const run = bind(), acc = S.acc;
  try {
    const r = await run([['Email/query', { accountId: acc, filter: { inMailbox: inbox.id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 60 }, 'q'],
      ['Email/get', { accountId: acc, '#ids': ref('q', 'Email/query', '/ids'), properties: PROPS }, 'e']]);
    const hit = r.e.list.map((m) => [m, matchOf(list, m)]).filter(([m, x]) => x && !m.keywords?.$draft);
    if (!hit.length) return;
    for (const [m, x] of hit) {
      if (!x.t.includes(m.threadId)) x.t = [...x.t, m.threadId].slice(-THREADS);
      x.m = [...new Set([...(x.m || []), ...(m.messageId || [])])].slice(-IDS);
    }
    savePrefs();
    await run([['Email/set', { accountId: acc, update: Object.fromEntries(hit.map(([m]) => [m.id, { mailboxIds: { [trash.id]: true } }])) }, 's']]);
    syncSoon();
  } catch { /* à la prochaine actualisation */ }
}
