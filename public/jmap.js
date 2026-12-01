// Accès au serveur : appels d'API, JMAP, pièces jointes.
import { textOf, tidyMail } from './parts.js';

const hooks = { unauthorized: null, other: null };
export const onUnauthorized = (fn) => { hooks.unauthorized = fn; };
// Cette page est à une personne. Chaque appel dit laquelle : si une autre s'est connectée depuis, dans un autre onglet
// du même navigateur, le serveur refuse (412) plutôt que de mêler leurs brouillons et leurs réglages.
let me = '';
export const setWho = (id) => { me = encodeURIComponent(id || ''); };
export const onOther = (fn) => { hooks.other = fn; };

// ---------- traces ----------
// Console du navigateur : les erreurs y sont toujours écrites ; le détail de chaque appel n'apparaît
// qu'en mode débogage (Réglages → Apparence, ou localStorage « harfang.debug » = 1).
export const debugOn = () => { try { return localStorage.getItem('harfang.debug') === '1'; } catch { return false; } };
export const setDebug = (on) => { try { if (on) localStorage.setItem('harfang.debug', '1'); else localStorage.removeItem('harfang.debug'); } catch {} };
export const trace = {
  debug: (...a) => { if (debugOn()) console.debug('%c[harfang]', 'color:#2f5a9e;font-weight:bold', ...a); },
  info: (...a) => console.info('[harfang]', ...a),
  warn: (...a) => console.warn('[harfang]', ...a),
  error: (...a) => console.error('[harfang]', ...a),
};

// « again » : second essai, après une reconnexion sur place. Une erreur « unsure » veut dire que la réponse s'est
// perdue : la demande a pu être exécutée quand même.
export async function api(path, { again = false, ...opts } = {}) {
  const headers = { 'X-Harfang': '1', ...(me ? { 'X-Harfang-Qui': me } : {}), ...(typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...opts.headers };
  const started = performance.now();
  let r;
  try { r = await fetch(path, { ...opts, headers }); } catch (e) { trace.warn(`${opts.method || 'GET'} ${path} : réseau indisponible`, e.message); throw lost(); }
  const data = await r.json().catch(() => undefined);
  trace.debug(`${opts.method || 'GET'} ${path} → ${r.status} (${Math.round(performance.now() - started)} ms)`);
  if (r.status === 401) {
    // La personne peut se reconnecter sans quitter la page : l'appel repart alors, comme si de rien n'était.
    if (!again && await hooks.unauthorized?.(path)) return api(path, { ...opts, again: true });
    const e = new Error(data?.error || 'Session expirée');
    e.auth = true; e.data = data;
    throw e;
  }
  if (r.status === 412) { hooks.other?.(); throw Object.assign(new Error(data?.error || 'Session expirée'), { auth: true }); }
  if (!r.ok) { trace.warn(`${opts.method || 'GET'} ${path} → ${r.status}`, data?.error || ''); throw Object.assign(new Error(data?.error || data?.detail || 'Erreur ' + r.status), { status: r.status, unsure: r.status >= 500 }); }
  if (data === undefined) { trace.warn(`${opts.method || 'GET'} ${path} : réponse incomplète`); throw lost(); }
  return data;
}
const lost = () => Object.assign(new Error('Connexion au serveur impossible'), { unsure: true });

// Note envoyée au journal du serveur (état technique seulement, jamais de contenu de courriel).
export const diag = (event, detail = '', level = 'info') => {
  trace.debug(`journal du serveur : ${event}`, detail);
  fetch('/api/log', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ event, detail: String(detail), level }) }).catch(() => {});
};
// En mode comptes locaux, les appels de courriel visent le compte ouvert : /api/a/<compte>/…
let mailBase = '/api';
export const setAccount = (id) => { mailBase = id ? `/api/a/${encodeURIComponent(id)}` : '/api'; };
export const mailPath = (sub) => mailBase + sub;
export const BLOB_PATH = /^\/api\/(?:a\/[\w-]+\/)?blob\//;
const P = 'urn:ietf:params:jmap:';
export const CAP = { sieve: P + 'sieve', vacation: P + 'vacationresponse', quota: P + 'quota', contacts: P + 'contacts', calendars: P + 'calendars', calParse: P + 'calendars:parse' };
let serverCaps = new Set();
export const setCaps = (list) => { serverCaps = new Set(list || []); };
export const has = (cap) => serverCaps.has(cap);
// Les refus les plus courants, quand le serveur n'en donne que le code.
const REASONS = { notFound: 'Cet élément n’existe plus sur le serveur', forbidden: 'Opération refusée par le serveur', overQuota: 'L’espace de stockage est plein', tooLarge: 'Trop volumineux pour le serveur', rateLimit: 'Trop de demandes : réessayez dans un instant', requestTooLarge: 'Trop d’éléments à la fois pour le serveur' };
// Renvoie les réponses indexées par identifiant d'appel ; lève une erreur au premier échec.
// « extra » : capacités supplémentaires à déclarer pour cet appel (carnet, agenda, règles…).
// « base » : le compte visé (par défaut, celui qui est ouvert). « soft » : identifiants d'appel dont l'échec
// n'empêche pas le reste (supprimer un ancien brouillon déjà disparu, par exemple). « keep » : l'appel doit
// aboutir même si la page se ferme aussitôt ; les navigateurs ne le permettent qu'à un message assez court.
export async function jmap(calls, extra = [], { base = mailBase, caps = serverCaps, soft = [], keep = false } = {}) {
  const using = [P + 'core', P + 'mail', ...(caps.size === 0 || caps.has(P + 'submission') ? [P + 'submission'] : []), ...extra];
  trace.debug('JMAP →', calls.map((c) => c[0]).join(', '));
  const body = JSON.stringify({ using, methodCalls: calls });
  const out = await api(base + '/jmap', { method: 'POST', body, ...(keep && body.length < 20000 ? { keepalive: true } : {}) });
  if (!Array.isArray(out?.methodResponses)) throw lost();
  const map = {};
  for (const [name, args, id] of out.methodResponses) {
    if (name === 'Email/get') args.list?.forEach(tidyMail);
    if (soft.includes(id)) { if (name !== 'error' && !(id in map)) map[id] = args; continue; }
    if (name === 'error') { trace.warn('JMAP : erreur', args.type, args.description || ''); throw Object.assign(new Error(args.description || REASONS[args.type] || args.type || 'Erreur JMAP'), { type: args.type || 'serverFail', unsure: args.type === 'serverPartialFail' || args.type === 'serverUnavailable' }); }
    for (const k of ['notCreated', 'notUpdated', 'notDestroyed']) {
      const bad = args[k] && Object.values(args[k])[0];
      if (!bad) continue;
      // Le serveur nomme souvent la propriété fautive : on la montre, avec la méthode concernée.
      const props = Array.isArray(bad.properties) && bad.properties.length ? ` (${bad.properties.join(', ')})` : '';
      const err = new Error(!bad.description && REASONS[bad.type] ? REASONS[bad.type] : `${bad.description || bad.type || 'Opération refusée'}${props} — ${name}`);
      err.jmap = { method: name, type: bad.type, properties: bad.properties || [], notFound: bad.notFound || [], done: map };
      trace.warn(`JMAP : ${name} refusé`, bad.type, bad.description || '', bad.properties || '');
      throw err;
    }
    if (!(id in map)) map[id] = args;
  }
  return map;
}
export const ref = (resultOf, name, path) => ({ resultOf, name, path });
// Un appel lié au compte ouvert en ce moment : une action en plusieurs temps (annuler, vider un dossier,
// enregistrer un brouillon) vise jusqu'au bout le compte où elle a commencé, même si on en change entre-temps.
export function bind() {
  const base = mailBase, caps = serverCaps;
  return Object.assign((calls, extra, opts) => jmap(calls, extra, { base, caps, ...opts }), { base });
}
// Modifie ou supprime autant de messages qu'il faut, par lots : bien des serveurs refusent plus de 500
// messages par demande.
const LOT = 250;
export async function setEmails(run, accountId, { update = {}, destroy = [] }) {
  const calls = [], ids = Object.keys(update);
  for (let i = 0; i < ids.length; i += LOT) calls.push(['Email/set', { accountId, update: Object.fromEntries(ids.slice(i, i + LOT).map((id) => [id, update[id]])) }, 'u' + i]);
  for (let i = 0; i < destroy.length; i += LOT) calls.push(['Email/set', { accountId, destroy: destroy.slice(i, i + LOT) }, 'd' + i]);
  for (let i = 0; i < calls.length; i += 4) await run(calls.slice(i, i + 4));
}

// Toutes les fiches du carnet, page après page : bien des serveurs n'en rendent que quelques centaines à la fois.
const PAGE = 400;
export async function allCards(run, accountId, properties = null) {
  const list = [], seen = new Set();
  for (let position = 0; position < 50000;) {
    const { q, c } = await run([['ContactCard/query', { accountId, position, limit: PAGE }, 'q'],
      ['ContactCard/get', { accountId, '#ids': ref('q', 'ContactCard/query', '/ids'), ...(properties ? { properties } : {}) }, 'c']], [CAP.contacts]);
    const fresh = c.list.filter((x) => !seen.has(x.id));
    for (const x of fresh) seen.add(x.id);
    list.push(...fresh);
    position += q.ids.length;
    if (!fresh.length || q.ids.length < (q.limit || PAGE)) break;
  }
  return list;
}

export function blobUrl(blobId, name = 'fichier', type = '', download = false, base = mailBase) {
  return `${base}/blob/${encodeURIComponent(blobId)}/${encodeURIComponent(name || 'fichier')}?type=${encodeURIComponent(type || '')}${download ? '&dl=1' : ''}`;
}
// La pièce que désigne une adresse, si c'en est une. Couper et coller une image rend son adresse complète.
export function blobOf(src) {
  try {
    const u = new URL(src, location.origin);
    if (u.origin !== location.origin || !BLOB_PATH.test(u.pathname)) return null;
    const [blobId, name = 'image'] = u.pathname.replace(BLOB_PATH, '').split('/').map(decodeURIComponent);
    return blobId ? { blobId, name, type: u.searchParams.get('type') || 'image/png', base: u.pathname.slice(0, u.pathname.indexOf('/blob/')) } : null;
  } catch { return null; }
}
// Deux dépôts à la fois : un navigateur n'ouvre que quelques connexions, et le reste de la page en a besoin.
let uploads = 0;
const queued = [];
export async function upload(file, base = mailBase) {
  if (uploads >= 2) await new Promise((go) => queued.push(go)); else uploads++;
  try { return await api(base + '/upload', { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } }); } finally {
    const next = queued.shift();
    if (next) next(); else uploads--;
  }
}
export async function blobText(blobId, base = mailBase) {
  const r = await fetch(blobUrl(blobId, 'texte.txt', 'text/plain', false, base), { cache: 'no-store' });
  if (!r.ok) throw new Error('Pièce introuvable');
  return textOf(new Uint8Array(await r.arrayBuffer()));
}
