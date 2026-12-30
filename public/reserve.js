// La réserve : ce que cet appareil garde pour s'ouvrir sans réseau (IndexedDB), et les caches des fichiers. Rien n'y est mis tant qu'on ne
// l'a pas demandé ; elle est à une personne, et s'efface quand une autre se connecte, ou à la déconnexion.
const NAME = 'harfang-reserve';
export const APP_CACHE = 'harfang-app-', PIECES = 'harfang-pieces'; // l'interface, par version ; les images et les pièces jointes
let opening = null;
const done = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error || new Error('réserve')); });
function open() {
  opening ||= new Promise((ok, no) => {
    if (!globalThis.indexedDB) return no(new Error('pas de réserve ici'));
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('meta');                                // « nom » → valeur
      db.createObjectStore('mail', { keyPath: ['base', 'id'] });   // les messages, par compte
      db.createObjectStore('light', { keyPath: ['base', 'id'] });  // … leurs dossiers et leurs marques, qui changent souvent
      db.createObjectStore('todo');                                // ce qui attend d'être fait, par compte
      db.createObjectStore('outbox', { keyPath: 'id' });           // ce qui attend de partir
    };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); opening = null; }; db.onclose = () => { opening = null; }; ok(db); };
    req.onerror = () => no(req.error);
    req.onblocked = () => no(new Error('réserve occupée'));
    return undefined;
  }).catch((e) => { opening = null; throw e; });
  return opening;
}
// Une opération ; une connexion que le système a fermée (téléphone en veille) est rouverte une fois.
async function tx(stores, mode, fn, again = false) {
  const db = await open();
  let t;
  try { t = db.transaction(stores, mode); } catch (e) { if (again) throw e; opening = null; return tx(stores, mode, fn, true); }
  const over = new Promise((ok, no) => { t.oncomplete = () => ok(); t.onabort = () => no(t.error || new Error('réserve')); t.onerror = () => no(t.error || new Error('réserve')); });
  const out = await Promise.all([fn(...[].concat(stores).map((s) => t.objectStore(s))), over]);
  return out[0];
}
export const getMeta = (k) => tx('meta', 'readonly', (s) => done(s.get(k)));
export const putMeta = (k, v) => tx('meta', 'readwrite', (s) => done(s.put(v, k)));

// ----- les messages -----
const rangeOf = (base) => IDBKeyRange.bound([base, ''], [base, '￿']);
const names = (o) => Object.keys(o || {}).sort().join(' ');
const weight = (e) => 600 + Object.values(e.bodyValues || {}).reduce((n, v) => n + (v?.value?.length || 0), 0);
// Comparer ce que le serveur dit d'un message à ce qu'on en a.
export const sameMarks = (light, e) => names(light.keywords) === names(e.keywords) && names(light.mailboxIds) === names(e.mailboxIds);
export const lightsOf = (base) => tx('light', 'readonly', (s) => done(s.getAll(rangeOf(base))));
export const allLights = () => tx('light', 'readonly', (s) => done(s.getAll()));
export const mailsOf = (base) => tx(['mail', 'light'], 'readonly', (m, l) => Promise.all([done(m.getAll(rangeOf(base))), done(l.getAll(rangeOf(base)))])).then(([list, lights]) => {
  const of = new Map(lights.map((x) => [x.id, x]));
  return list.filter((x) => of.has(x.id)).map(({ id, e }) => ({ ...e, keywords: of.get(id).keywords, mailboxIds: of.get(id).mailboxIds }));
});
export const putMails = (base, list) => tx(['mail', 'light'], 'readwrite', (m, l) => Promise.all(list.map(async (e) => {
  const had = await done(l.get([base, e.id]));
  m.put({ base, id: e.id, e });
  l.put({ base, id: e.id, t: e.threadId, keywords: e.keywords || {}, mailboxIds: e.mailboxIds || {}, s: weight(e), p: had?.p || [], q: had?.q || 0 });
})));
// « change(marques, message) » rend ce qu'elles deviennent : { keywords, mailboxIds }. Un message qu'on n'a pas n'est pas créé.
export const patchMarks = (base, ids, change) => tx('light', 'readwrite', (l) => Promise.all(ids.map(async (id) => {
  const had = await done(l.get([base, id])), next = had && change(had, id);
  if (next) l.put({ ...had, keywords: next.keywords, mailboxIds: next.mailboxIds });
})));
export const dropMails = (base, ids) => tx(['mail', 'light'], 'readwrite', (m, l) => { for (const id of ids) { m.delete([base, id]); l.delete([base, id]); } });
export const notePieces = (base, id, p, q) => tx('light', 'readwrite', async (l) => { const had = await done(l.get([base, id])); if (had) l.put({ ...had, p, q }); });

// ----- ce qui attend d'être fait -----
// Pendant qu'on le refait sur le serveur, il est rangé à part (« > ») : ce qui s'ajoute entre-temps n'est pas perdu, ni refait deux fois.
const FLYING = '>';
export const addTodo = (base, changes, merge) => tx('todo', 'readwrite', async (s) => { s.put(merge(await done(s.get(base)), changes), base); });
export const takeTodo = (base, merge) => tx('todo', 'readwrite', async (s) => {
  const [more, flying] = await Promise.all([done(s.get(base)), done(s.get(FLYING + base))]), all = flying && more ? merge(flying, more) : flying || more;
  if (all) { s.put(all, FLYING + base); s.delete(base); }
  return all || null;
});
export const doneTodo = (base) => tx('todo', 'readwrite', (s) => done(s.delete(FLYING + base)));
export const todoBases = () => tx('todo', 'readonly', (s) => done(s.getAllKeys())).then((l) => [...new Set(l.map((k) => k.replace(FLYING, '')))]);
export const todos = () => tx('todo', 'readonly', (s) => done(s.getAll()));

// ----- ce qui attend de partir -----
export const outbox = () => tx('outbox', 'readonly', (s) => done(s.getAll()));
export const outboxCount = () => tx('outbox', 'readonly', (s) => done(s.count()));
export const putOut = (item) => tx('outbox', 'readwrite', (s) => done(s.put(item)));
export const getOut = (id) => tx('outbox', 'readonly', (s) => done(s.get(id)));
// Lire et changer d'un seul trait : rien d'autre ne s'y glisse. « fn(message) » rend le message à garder, false pour l'ôter, ou rien
// pour n'y pas toucher (on rend alors null).
export const changeOut = (id, fn) => tx('outbox', 'readwrite', async (s) => {
  const cur = await done(s.get(id)), next = cur && fn(cur);
  if (next) await done(s.put(next)); else if (next === false) await done(s.delete(id));
  return next || next === false ? cur : null;
});
export const delOut = (id) => tx('outbox', 'readwrite', (s) => done(s.delete(id)));

// ----- effacer -----
const dropCaches = async () => { for (const k of await caches.keys()) if (k === PIECES || k.startsWith(APP_CACHE)) await caches.delete(k); };
// Le courrier ; ce qui attend de partir, ou d'être fait, reste : la personne l'a demandé, et c'est elle qui reviendra.
export async function clearMails() {
  await tx(['mail', 'light', 'meta'], 'readwrite', (m, l, k) => { m.clear(); l.clear(); k.clear(); }).catch(() => {});
  await globalThis.caches?.delete(PIECES).catch(() => {});
}
// Une réserve dont personne ne veut plus (fermée au milieu d'un effacement, réglages perdus) : en reste-t-il une ?
export const leftover = async () => !!(await globalThis.indexedDB?.databases?.())?.some((d) => d.name === NAME);
// Tout, sans laisser de trace.
export async function wipe() {
  try { (await opening)?.close(); } catch { /* jamais ouverte */ }
  opening = null;
  if (globalThis.indexedDB) await new Promise((ok) => { const r = indexedDB.deleteDatabase(NAME); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  if (globalThis.caches) await dropCaches().catch(() => {});
  navigator.serviceWorker?.controller?.postMessage({ reserve: true });
}
