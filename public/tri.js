// Nouveaux expéditeurs à trier, si on le veut (comme l'« écran » de HEY) : le premier message de quelqu'un qui ne vous a jamais
// écrit, et à qui vous n'avez jamais écrit, attend dans « À trier » qu'on l'accepte ou qu'on le refuse. Partagé par l'interface
// (trier.js) et par le serveur (lib/watch.js), qui le fait aussi Harfang fermé pour les comptes à l'écoute ; rien ici ne dépend
// du navigateur.
import { codeIn } from './notice.js';

export const SCREEN_PROPS = ['from', 'subject', 'preview', 'receivedAt', 'mailboxIds', 'keywords'];
export const SCREEN_NAME = /^(?:à trier|a trier|to screen|screener)$/i;
export const addrOf = (m) => String(m?.from?.[0]?.email || '').trim().toLowerCase();
const listed = (list, a) => Array.isArray(list) && list.includes(a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Parmi des messages arrivés dans la boîte de réception, ceux qui viennent de quelqu'un de nouveau. « call » fait une demande
// JMAP et rend ses réponses par identifiant (une demande en échec n'y est pas). Ne comptent pas : un brouillon, ce qui est
// arrivé avant qu'on choisisse de trier (« since »), quelqu'un d'accepté (« ok »), une de ses propres adresses (« mine »),
// quelqu'un que la page connaît déjà (« known »), un message qui donne un code à usage unique (on l'attend, lui). Pour les
// autres, on demande au serveur : leur a-t-on déjà écrit (« sent ») ? nous ont-ils déjà écrit, ailleurs qu'à trier, aux
// indésirables ou aux éléments supprimés (« skip ») ? Dans le doute (une demande en échec), on ne trie pas.
export async function newSenders(call, accountId, messages, { since = '', ok = [], mine = [], known = () => false, sent = null, skip = [], pause = 400, turns = 40 } = {}) {
  const wait = new Map();
  for (const m of messages || []) {
    const a = addrOf(m);
    if (!a || m.keywords?.$draft || (since && !(String(m.receivedAt || '') >= since)) || listed(ok, a) || listed(mine, a) || known(a)) continue;
    if (codeIn({ subject: m.subject || '', text: m.preview || '' })) continue;
    (wait.get(a) || wait.set(a, []).get(a)).push(m);
  }
  const out = [];
  let todo = [...wait.keys()].slice(0, 25).map((a, i) => [a, i]);
  for (let turn = 0; todo.length && turn < turns; turn++) {
    const first = (a) => wait.get(a).map((m) => m.receivedAt).sort()[0];
    const r = await call(todo.flatMap(([a, i]) => [
      ...(sent ? [['Email/query', { accountId, filter: { inMailbox: sent, to: a }, limit: 1 }, 's' + i]] : []),
      ['Email/query', { accountId, filter: { from: a, before: first(a), ...(skip.length ? { inMailboxOtherThan: skip } : {}) }, limit: 1 }, 'f' + i]]));
    const again = [];
    for (const [a, i] of todo) {
      const s = r['s' + i], f = r['f' + i];
      if (s?.ids?.length || f?.ids?.length || (sent && !s) || !f) continue; // connu, ou dans le doute
      // Une recherche IMAP dans plusieurs dossiers se poursuit sur le serveur : on la redemande.
      if (s?.searching || f.searching) { again.push([a, i]); continue; }
      out.push(...wait.get(a));
    }
    todo = again;
    if (todo.length) await sleep(pause);
  }
  return out;
}
