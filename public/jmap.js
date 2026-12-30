// Accès au serveur : appels d'API, JMAP, pièces jointes.
import { missed, netDown, reached } from './net.js';
import { textOf, tidyMail } from './parts.js';

const hooks = { unauthorized: null, other: null };
export const onUnauthorized = (fn) => { hooks.unauthorized = fn; };
// Cette page est à une personne. Chaque appel dit laquelle : si une autre s'est connectée depuis, dans un autre onglet
// du même navigateur, le serveur refuse (412) plutôt que de mêler leurs brouillons et leurs réglages.
let me = '';
export const setWho = (id) => { me = encodeURIComponent(id || ''); };
export const headersOf = () => ({ 'X-Harfang': '1', ...(me ? { 'X-Harfang-Qui': me } : {}) });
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

// Les demandes en route. Après une coupure ou une sortie de veille, celles qui datent d'avant ne recevront sans doute jamais de
// réponse : on laisse tomber les lectures, qui sont alors refaites.
const pending = new Set(); // { ac, at, read }
export function dropStale(ms = 3000) { for (const x of pending) if (x.read && Date.now() - x.at > ms) x.ac.abort(); }
// Les demandes parties avant même que l'interface soit chargée (voir boot.js) : chacune ne sert qu'une fois.
const taken = (name) => { const p = globalThis.harfangTot?.[name]; if (p) delete globalThis.harfangTot[name]; return p || null; };
export const early = (name) => (path, opts = {}) => {
  const p = taken(name), given = opts.signal;
  return p ? Promise.race([p.then((r) => r || fetch(path, opts)), new Promise((_, no) => given?.addEventListener('abort', () => no(new TypeError('Demande abandonnée'))))]) : fetch(path, opts);
};
const PATIENCE = 150e3; // un peu plus que ce que Harfang laisse au serveur de courriel
// Ce que l'appareil garde pour quand Harfang ne répond pas, si la personne l'a voulu (voir horsligne.js) : { has(), get(adresse),
// jmap(compte, appels), note(adresse, réponse), did(compte, appels) }. Seules les demandes qui le disent (« spare ») s'en servent : une vérification,
// elle, veut le serveur ou rien.
let spare = null;
export const setSpare = (x) => { spare = x; };
export const noteKept = (path, data) => { if (spare?.has()) spare.note(path, data); };
// À l'ouverture, on n'attend pas longtemps un réseau à moitié mort quand on a de quoi s'en passer.
export const hurried = (ms) => (spare?.has() ? Math.min(ms, 5e3) : ms);

// « again » : second essai, après une reconnexion sur place. « read » : la demande ne fait que lire ; on peut la refaire. Une
// erreur « unsure » veut dire que la réponse s'est perdue : la demande a pu être exécutée quand même.
// « send » : un autre moyen que « fetch » (voir « upload »).
export async function api(path, { again = false, read = null, send = fetch, patience = PATIENCE, ...opts } = {}) {
  const get = !opts.method && !!spare?.has();
  if (get && netDown()) { const kept = await spare.get(path); if (kept) return kept; }
  const headers = { ...headersOf(), ...(typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...opts.headers };
  const started = performance.now(), label = `${opts.method || 'GET'} ${path}`;
  const mine = { ac: new AbortController(), at: Date.now(), read: read ?? !opts.method };
  const late = send.own ? 0 : setTimeout(() => mine.ac.abort(), patience); // un dépôt a sa propre surveillance
  opts.signal?.addEventListener('abort', () => mine.ac.abort());
  pending.add(mine);
  let r, data;
  try {
    r = await send(path, { ...opts, headers, signal: mine.ac.signal });
    data = await r.json().catch((e) => { if (mine.ac.signal.aborted) throw e; return undefined; });
  } catch (e) {
    if (opts.signal?.aborted) throw Object.assign(new Error('Annulé'), { aborted: true });
    trace.warn(`${label} : réseau indisponible`, e.message);
    // Une lecture abandonnée après une coupure : elle repart, une fois.
    if (mine.read && mine.ac.signal.aborted && !again && Date.now() - mine.at < patience - 1000) { clearTimeout(late); pending.delete(mine); return api(path, { ...opts, again, read: false, send, patience }); }
    missed();
    const kept = get && await spare.get(path);
    if (kept) return kept;
    throw lost();
  } finally { clearTimeout(late); pending.delete(mine); }
  trace.debug(`${label} → ${r.status} (${Math.round(performance.now() - started)} ms)`);
  // Une erreur sans explication vient d'un intermédiaire : Harfang, lui, dit toujours pourquoi.
  const away = [502, 503, 504].includes(r.status) && data === undefined;
  if (away) missed(); else reached();
  if (away && get) { const kept = await spare.get(path); if (kept) return kept; }
  if (r.status === 401) {
    // La personne peut se reconnecter sans quitter la page : l'appel repart alors, comme si de rien n'était.
    if (!again && await hooks.unauthorized?.(path)) return api(path, { ...opts, send, read, patience, again: true });
    const e = new Error(data?.error || 'Session expirée');
    e.auth = true; e.data = data;
    throw e;
  }
  if (r.status === 412) { hooks.other?.(); throw Object.assign(new Error(data?.error || 'Session expirée'), { auth: true }); }
  if (!r.ok) { trace.warn(`${label} → ${r.status}`, data?.error || ''); throw Object.assign(new Error(data?.error || data?.detail || 'Erreur ' + r.status), { status: r.status, unsure: r.status >= 500, ...(away ? { net: true } : {}) }); }
  if (data === undefined) { trace.warn(`${label} : réponse incomplète`); throw lost(); }
  if (get) spare.note(path, data);
  return data;
}
const lost = () => Object.assign(new Error('Connexion au serveur impossible'), { unsure: true, net: true });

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
export const CAP = { sieve: P + 'sieve', vacation: P + 'vacationresponse', quota: P + 'quota', contacts: P + 'contacts', calendars: P + 'calendars', tasks: P + 'tasks', share: P + 'mail:share', principals: P + 'principals', rules: 'harfang:rules', calParse: P + 'calendars:parse' };
let serverCaps = new Set();
export const setCaps = (list) => { serverCaps = new Set(list || []); };
export const has = (cap) => serverCaps.has(cap);
// Les refus les plus courants, quand le serveur n'en donne que le code.
const REASONS = { notFound: 'Cet élément n’existe plus sur le serveur', forbidden: 'Opération refusée par le serveur', overQuota: 'L’espace de stockage est plein', tooLarge: 'Trop volumineux pour le serveur', rateLimit: 'Trop de demandes : réessayez dans un instant', requestTooLarge: 'Trop d’éléments à la fois pour le serveur',
  invalidProperties: 'Le serveur n’accepte pas cette modification', invalidPatch: 'Le serveur n’accepte pas cette modification', singleton: 'Le serveur n’accepte pas cette modification', stateMismatch: 'Cet élément a été modifié ailleurs entre-temps : rechargez et recommencez', willDestroy: 'Cet élément n’existe plus sur le serveur',
  mailboxHasChild: 'Ce dossier en contient d’autres : déplacez-les ou supprimez-les d’abord', mailboxHasEmail: 'Ce dossier contient des messages', tooManyKeywords: 'Ce message a déjà trop d’étiquettes', tooManyMailboxes: 'Ce message est déjà dans trop de dossiers', blobNotFound: 'Une pièce jointe n’existe plus sur le serveur : retirez-la, ou joignez-la de nouveau.',
  forbiddenFrom: 'Le serveur ne vous permet pas d’envoyer de cette adresse', forbiddenMailFrom: 'Le serveur ne vous permet pas d’envoyer de cette adresse', forbiddenToSend: 'Le serveur ne vous permet pas d’envoyer de message', invalidRecipients: 'Le serveur d’envoi refuse une adresse', noRecipients: 'Aucun destinataire', tooManyRecipients: 'Trop de destinataires pour le serveur', invalidEmail: 'Le serveur refuse ce message', invalidScript: 'Le serveur refuse cette règle',
  unknownMethod: 'Ce serveur ne sait pas faire cela', invalidArguments: 'Ce serveur ne sait pas faire cela', unsupportedFilter: 'Ce serveur ne sait pas chercher ainsi', unsupportedSort: 'Ce serveur ne sait pas trier ainsi', accountReadOnly: 'Ce compte est en lecture seule', accountNotFound: 'Ce compte n’existe plus sur le serveur', serverFail: 'Le serveur de courriel n’a pas pu répondre', serverUnavailable: 'Le serveur de courriel ne répond pas', serverPartialFail: 'Le serveur de courriel n’a fait qu’une partie du travail' };
// Ce qu'un refus veut dire pour la personne : les mots du serveur s'il en donne, sinon les nôtres. La méthode et les propriétés en
// cause ne lui apprendraient rien : elles vont à la console.
const reasonOf = (x) => { const said = String(x.description || '').trim(); return said && said !== x.type && !/^[\w/:#.-]+$/.test(said) ? said : REASONS[x.type] || said || 'Opération refusée par le serveur'; };
// Renvoie les réponses indexées par identifiant d'appel ; lève une erreur au premier échec.
// « extra » : capacités supplémentaires à déclarer pour cet appel (carnet, agenda, règles…).
// « base » : le compte visé (par défaut, celui qui est ouvert). « soft » : identifiants d'appel dont l'échec
// n'empêche pas le reste (supprimer un ancien brouillon déjà disparu, par exemple). « keep » : l'appel doit
// aboutir même si la page se ferme aussitôt ; les navigateurs ne le permettent qu'à un message assez court. « spare » : ce que
// l'appareil garde peut en tenir lieu ; la réponse le dit (« spared »).
const envelope = (calls, extra, caps) => ({ using: [P + 'core', P + 'mail', ...(caps.size === 0 || caps.has(P + 'submission') ? [P + 'submission'] : []), ...extra], methodCalls: calls });
const READING = /\/(get|query|changes|queryChanges)$/;
// « measure » : la page chronomètre cette demande (voir vitesse.js) ; le serveur mesure alors sa part. « kept » : seulement ce que
// l'appareil garde, sans rien demander au réseau (l'ouverture instantanée, voir « start » dans app.js) ; une erreur s'il n'en garde rien.
export async function jmap(calls, extra = [], { base = mailBase, caps = serverCaps, soft = [], keep = false, spare: may = false, measure = '', kept = false } = {}) {
  trace.debug('JMAP →', calls.map((c) => c[0]).join(', '));
  const body = JSON.stringify(envelope(calls, extra, caps)), read = calls.every(([name]) => READING.test(name));
  const stand = async () => {
    const list = (may || kept) && spare?.has() ? await spare.jmap(base, calls) : null;
    return list && Object.defineProperty(answers({ methodResponses: list }, soft), 'spared', { value: true });
  };
  if (kept) { const out = await stand(); if (out) return out; throw Object.assign(new Error('Rien de gardé sur cet appareil'), { net: true, nothing: true }); }
  if (netDown()) { const kept = await stand(); if (kept) return kept; }
  let out;
  try { out = await api(base + '/jmap', { method: 'POST', body, read, headers: { ...(read ? {} : numbered()), ...(measure ? { 'X-Harfang-Mesure': measure } : {}) }, ...(keep && body.length < 20000 ? { keepalive: true } : {}) }); } catch (e) {
    const kept = e.net ? await stand() : null;
    if (kept) return kept;
    throw e;
  }
  const map = answers(out, soft);
  if (spare?.has()) spare.did(base, calls);
  return map;
}
function answers(out, soft = []) {
  if (!Array.isArray(out?.methodResponses)) throw lost();
  const map = {};
  for (const [name, args, id] of out.methodResponses) {
    if (name === 'Email/get') args.list?.forEach(tidyMail);
    if (soft.includes(id)) { if (name !== 'error' && !(id in map)) map[id] = args; continue; }
    if (name === 'error') { trace.warn(`JMAP : ${id} en erreur`, args.type, args.description || ''); throw Object.assign(new Error(reasonOf(args)), { type: args.type || 'serverFail', unsure: args.type === 'serverPartialFail' || args.type === 'serverUnavailable' }); }
    for (const k of ['notCreated', 'notUpdated', 'notDestroyed']) {
      const bad = args[k] && Object.values(args[k])[0];
      if (!bad) continue;
      const err = new Error(reasonOf(bad));
      err.jmap = { method: name, type: bad.type, properties: bad.properties || [], notFound: bad.notFound || [], done: map };
      trace.warn(`JMAP : ${name} refusé`, bad.type, bad.description || '', bad.properties || '');
      throw err;
    }
    if (!(id in map)) map[id] = args;
  }
  return map;
}
export const ref = (resultOf, name, path) => ({ resultOf, name, path });
// Le numéro d'une demande qui envoie ou qui crée : si le navigateur la refait de lui-même, le serveur ne la fera pas deux fois (voir
// lib/une-fois.js).
const number = () => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
export const numbered = () => ({ 'X-Harfang-Fois': number() });
// Un appel lié au compte ouvert en ce moment : une action en plusieurs temps (annuler, vider un dossier,
// enregistrer un brouillon) vise jusqu'au bout le compte où elle a commencé, même si on en change entre-temps.
export function bind(more = {}) {
  const base = mailBase, caps = serverCaps;
  return Object.assign((calls, extra, opts) => jmap(calls, extra, { base, caps, ...more, ...opts }), { base, caps, hold: (calls, seconds) => holdCall(base, envelope(calls, [], caps), seconds) });
}
// Un envoi que Harfang garde quelques secondes avant de le faire, le temps de pouvoir l'annuler : il partira même si la page se
// ferme entre-temps. Rend de quoi l'annuler, le faire partir tout de suite, ou en attendre le résultat.
async function holdCall(base, request, seconds) {
  const id = number(), at = `${base}/hold/${id}`;
  const ask = (what) => api(at + what, { method: 'POST', body: '{}' });
  try { await api(at, { method: 'POST', body: JSON.stringify({ seconds, ...request }) }); } catch (e) {
    // La réponse s'est perdue : l'envoi est peut-être retenu. On le retire ; s'il est trop tard pour cela, il part ou il est parti.
    if (e.unsure && !e.auth) { const r = await ask('/cancel').catch(() => null); if (!r?.cancelled) throw Object.assign(e, { held: true }); }
    throw e;
  }
  // Une réponse arrivée est une réponse lue : Harfang n'aura pas à la redire.
  const told = async (what) => { let lost = false; try { return await ask(what); } catch (e) { lost = !!e.net || e.status === 404; throw e; } finally { if (!lost) ask('/seen').catch(() => {}); } };
  return {
    cancel: async () => (await ask('/cancel')).cancelled,
    now: async () => { try { return answers(await told('/now')); } catch (e) { throw e.status === 404 ? Object.assign(e, { unsure: true }) : e; } },
    result: async () => {
      for (let n = 0; ; n++) {
        try { return answers(await told('/result')); } catch (e) {
          if (e.status === 404) e.unsure = true; // Harfang a redémarré entre-temps
          if (!e.net || n > 20) throw e;
          await new Promise((r) => setTimeout(r, Math.min(15e3, 1500 * (n + 1)))); // le réseau reviendra
        }
      }
    },
  };
}
// Une recherche IMAP dans plusieurs dossiers se poursuit sur le serveur (« searching ») : on la redemande jusqu'à ce qu'elle
// aboutisse, en disant où elle en est.
export async function settled(run, args, { alive = () => true, tell = () => {}, pause = 400, turns = 80 } = {}) {
  for (let turn = 0; ; turn++) {
    const { q } = await run([['Email/query', args, 'q']]);
    if (!q.searching || turn >= turns || !alive()) return q;
    tell(q.searching);
    await new Promise((r) => setTimeout(r, pause));
  }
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

// Une boîte partagée ouverte à la place de la sienne (serveur JMAP) : ses pièces, et ce qu'on y joint, sont à son compte.
let viewed = '';
export const setViewed = (id) => { viewed = id || ''; };
const accOf = (base) => (viewed && base === mailBase ? 'acc=' + encodeURIComponent(viewed) : '');
export function blobUrl(blobId, name = 'fichier', type = '', download = false, base = mailBase) {
  const acc = accOf(base);
  return `${base}/blob/${encodeURIComponent(blobId)}/${encodeURIComponent(name || 'fichier')}?type=${encodeURIComponent(type || '')}${download ? '&dl=1' : ''}${acc ? '&' + acc : ''}`;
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
// Déposer un fichier : on veut savoir où il en est, et pouvoir y renoncer, ce que « fetch » ne sait pas faire. S'il n'avance plus
// du tout pendant une minute, il est abandonné.
const STUCK = 60e3;
const post = (onProgress) => Object.assign((path, { method, body, headers, signal }) => new Promise((resolve, reject) => {
  const x = new XMLHttpRequest();
  let still = 0;
  const alive = (ms) => { clearTimeout(still); still = setTimeout(() => x.abort(), ms); };
  x.open(method, path);
  for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
  x.upload.onprogress = (e) => { alive(STUCK); onProgress?.(e.loaded, e.total); };
  x.upload.onload = () => { alive(PATIENCE); onProgress?.(1, 1); };
  x.onload = () => { clearTimeout(still); resolve({ status: x.status, ok: x.status >= 200 && x.status < 300, json: async () => JSON.parse(x.responseText) }); };
  x.onerror = x.onabort = () => { clearTimeout(still); reject(new TypeError('Envoi interrompu')); };
  signal.addEventListener('abort', () => x.abort());
  alive(STUCK);
  x.send(body);
}), { own: true });
// Un morceau d'un fichier envoyé en lien (voir gros.js) : comme un dépôt, il dit où il en est, et on peut y renoncer.
export const sendPart = (path, blob, { onProgress = null, signal = null } = {}) =>
  api(path, { method: 'PUT', body: blob, headers: { 'Content-Type': 'application/octet-stream' }, send: post(onProgress), ...(signal ? { signal } : {}) });
// Deux dépôts à la fois : un navigateur n'ouvre que quelques connexions, et le reste de la page en a besoin.
let uploads = 0;
const queued = [];
export async function upload(file, base = mailBase, { onProgress = null, signal = null } = {}) {
  if (uploads >= 2) {
    await new Promise((go, no) => {
      queued.push(go);
      signal?.addEventListener('abort', () => { const i = queued.indexOf(go); if (i >= 0) { queued.splice(i, 1); no(Object.assign(new Error('Annulé'), { aborted: true })); } });
    });
  } else uploads++;
  try { return await api(base + '/upload' + (accOf(base) ? '?' + accOf(base) : ''), { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' }, send: post(onProgress), ...(signal ? { signal } : {}) }); } finally {
    const next = queued.shift();
    if (next) next(); else uploads--;
  }
}
export async function blobText(blobId, base = mailBase, charset = '') {
  const r = await fetch(blobUrl(blobId, 'texte.txt', 'text/plain', false, base), { cache: 'no-store' });
  if (!r.ok) throw new Error('Pièce introuvable');
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (charset && !/^(?:utf-?8|us-ascii)$/i.test(charset)) try { return new TextDecoder(charset).decode(bytes); } catch { /* alphabet inconnu */ }
  return textOf(bytes);
}
