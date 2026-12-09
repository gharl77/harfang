// Harfang — sert l'interface et relaie ses demandes au serveur de courriel : en JMAP tel quel
// (Stalwart, Fastmail, Cyrus…), ou traduites en IMAP/SMTP pour les autres (voir lib/imap.js).
// Le navigateur ne voit jamais le mot de passe après la connexion : il vit, chiffré,
// dans un témoin HttpOnly que seul ce serveur sait ouvrir.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { applyOps } from './public/merge.js';
import { tidyName } from './public/parts.js';
import { unpackTnef } from './public/tnef.js';
import { createFeeds, privateHost } from './lib/agendas.js';
import { createRelay } from './lib/relais.js';
import { createBimi } from './lib/bimi.js';
import { createTranslator } from './lib/traduction.js';
import { createAssistant } from './lib/assistant.js';
import { CONTACTS, createBook } from './lib/carnet.js';
import { TASKS, createTasks } from './lib/taches.js';
import { createDav } from './lib/dav.js';
import { createHolds } from './lib/holds.js';
import { exportBox } from './lib/passage.js';
import { RULES, createRules } from './lib/regles.js';
import { createSweeps } from './lib/menage.js';
import { createSpellcheck } from './lib/correcteur.js';
import { createOnce, numbered } from './lib/une-fois.js';
import { createKeys, keyFile, keyRoutes } from './lib/cles.js';
import { deviceRoutes, devicesFile } from './lib/appareils.js';
import { clientIp, fromNearby, ipKey, langOf, putInInbox, room, seenIp, signInWords } from './lib/connexions.js';
import { createVersions } from './lib/versions.js';
import { createFileLinks } from './lib/liens.js';
import { createSpeed, measuredKind } from './lib/vitesse.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const JMAP_URL = (process.env.JMAP_URL || process.env.STALWART_URL || '').trim().replace(/\/+$/, '');
// Une adresse sans chemin désigne le serveur (on y cherche /.well-known/jmap) ; avec un chemin, c'est
// directement la ressource de session (https://api.fastmail.com/jmap/session, par exemple).
const IMAP_HOST = (process.env.IMAP_HOST || '').trim();
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
// Une version plus récente publiée ? (Voir lib/versions.js.)
const versions = createVersions({ version: VERSION, log: (...a) => log(...a) });
const COOKIE = 'harfang';
const DAY = 86400e3;

// Les appareils peuvent-ils garder des messages pour s'ouvrir sans réseau (voir public/horsligne.js) ? C'est à chaque personne de le vouloir.
const OFFLINE = !/^(0|non|no|off)$/i.test(String(process.env.OFFLINE || '').trim());
const TLS_INSECURE = process.env.JMAP_TLS_INSECURE === '1' || process.env.MAIL_TLS_INSECURE === '1';
if (TLS_INSECURE && JMAP_URL) process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

// ---------- journal ----------
// Une ligne par événement, lisible avec « docker logs ». LOG_LEVEL : error, warn, info (par défaut) ou debug.
// On n'y écrit jamais de mot de passe ni de contenu de courriel ; les adresses sont abrégées.
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const LOG_LEVEL = LEVELS[String(process.env.LOG_LEVEL || 'info').toLowerCase()] ?? LEVELS.info;
// Les derniers avertissements et erreurs sont aussi gardés en mémoire, pour la page d'état de l'administrateur.
const recentIssues = [], recentPushes = [];
function log(level, event, fields = {}) {
  if (LEVELS[level] <= LEVELS.warn && event !== 'http') { recentIssues.unshift({ at: Date.now(), level, event, detail: String(fields.raison ?? fields.detail ?? '').slice(0, 200), who: String(fields.utilisateur ?? fields.compte ?? '') }); recentIssues.length = Math.min(recentIssues.length, 40); }
  if (event === 'ecoute.notification') { recentPushes.unshift({ at: Date.now(), who: String(fields.compte ?? ''), devices: Number(fields.appareils) || 0 }); recentPushes.length = Math.min(recentPushes.length, 20); }
  if (LEVELS[level] > LOG_LEVEL) return;
  const extra = Object.entries(fields).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${/[\s"=]/.test(String(v)) ? JSON.stringify(String(v)) : v}`).join(' ');
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(`${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${event}${extra ? ' ' + extra : ''}`);
}
const mask = (user) => { const [a, d] = String(user).split('@'); return (a.length > 2 ? a.slice(0, 2) + '…' : a) + (d ? '@' + d : ''); };

// ---------- clé de session ----------
function loadKey() {
  if (process.env.SESSION_SECRET) return crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest();
  const file = path.join(DATA_DIR, 'session.key');
  try {
    const k = fs.readFileSync(file);
    if (k.length === 32) return k;
  } catch {}
  const k = crypto.randomBytes(32);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 }); // (créé ici, hors Docker : à son seul propriétaire)
    fs.writeFileSync(file, k, { mode: 0o600 });
  } catch {
    log('warn', 'session.cle-volatile', { raison: 'le dossier de données n’est pas inscriptible ; les sessions seront perdues au redémarrage' });
  }
  return k;
}
const KEY = loadKey();

function seal(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}
function unseal(s) {
  try {
    const b = Buffer.from(s, 'base64url');
    if (closed.has(markOf(b))) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const o = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    return o.exp > Date.now() && !(o.sid && closed.has('s:' + o.sid)) ? o : null;
  } catch {
    return null;
  }
}
// « Rester connecté » dure trente jours après la dernière visite, et un an en tout. Le témoin est refait au plus une fois par jour,
// à l'ouverture d'une page (le travailleur de service, lui, ne compte pas comme une visite).
const renewable = (req, o) => !!(o.r ?? o.remember) && !!o.sid && !!o.t && req.headers['x-harfang'] === '1' && o.exp - Date.now() < 29 * DAY && Date.now() - o.t < 365 * DAY;

// ---------- sessions fermées ----------
// Un témoin copié (poste partagé, sauvegarde du navigateur) ne doit plus rien ouvrir une fois la session fermée : on
// retient ceux qu'on a fermés, par leur début, qui est propre à chacun, jusqu'à leur échéance.
const CLOSED_FILE = path.join(DATA_DIR, 'sessions-fermees.json');
const closed = new Map(); // début du témoin → échéance
const markOf = (bytes) => bytes.subarray(0, 12).toString('base64url');
try { for (const [k, exp] of Object.entries(JSON.parse(fs.readFileSync(CLOSED_FILE, 'utf8')))) if (exp > Date.now()) closed.set(k, exp); } catch {}
function closeToken(token) {
  const o = unseal(token || '');
  if (!o) return null;
  for (const [k, exp] of closed) if (exp <= Date.now()) closed.delete(k);
  closed.set(markOf(Buffer.from(token, 'base64url')), o.exp);
  // Une session qui dure a eu plusieurs témoins : ils sont tous fermés avec elle.
  if (o.sid) closed.set('s:' + o.sid, Date.now() + 31 * DAY);
  keepClosed();
  return o;
}
// Fermer la session d'un autre appareil, depuis la liste des appareils connectés : aucun de ses témoins n'ouvre plus rien.
function closeSid(sid) {
  if (!sid) return;
  closed.set('s:' + sid, Date.now() + 31 * DAY);
  keepClosed();
}
function keepClosed() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CLOSED_FILE + '.tmp', JSON.stringify(Object.fromEntries(closed)), { mode: 0o600 });
    fs.renameSync(CLOSED_FILE + '.tmp', CLOSED_FILE);
  } catch (e) { log('warn', 'session.fermeture', { raison: e.code || e.message }); }
}
// Les appareils connectés de chacun (voir lib/appareils.js).
const devices = devicesFile(DATA_DIR, { log });

// ---------- utilitaires HTTP ----------
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const BUILD = (() => {
  const hsh = crypto.createHash('sha1').update(VERSION);
  for (const f of fs.readdirSync(PUBLIC, { recursive: true }).map(String).sort()) {
    const st = fs.statSync(path.join(PUBLIC, f));
    if (st.isFile()) hsh.update(f + st.size + st.mtimeMs);
  }
  return hsh.digest('hex').slice(0, 10);
})();
// Tous les modules de l'interface, pour que le navigateur les demande ensemble plutôt que l'un après l'autre.
const MODULES = (() => {
  const seen = new Set(['app.js']);
  for (const f of seen) { try { for (const m of fs.readFileSync(path.join(PUBLIC, f), 'utf8').matchAll(/^(?:import|export)\s[^'"]*from '\.\/([\w-]+\.js)'/gm)) seen.add(m[1]); } catch {} }
  return [...seen].map((f) => `<link rel="modulepreload" href="/v/${BUILD}/${f}">`).join('\n');
})();
// Ce qu'il faut pour ouvrir l'interface sans réseau : ce que la page demande, sauf elle-même.
const WHOLE = JSON.stringify(fs.readdirSync(PUBLIC, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(?:js|css|svg|woff2)$/.test(f.name) && f.name !== 'sw.js')
  .map((f) => path.relative(PUBLIC, path.join(f.parentPath || f.path, f.name)).split(path.sep).join('/')).sort());
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:", "font-src 'self' data:", "connect-src 'self'",
  "frame-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

function json(res, status, obj, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(obj));
}
// « ms » : le temps laissé à la demande pour arriver. Un fichier, sur une connexion lente, en demande bien plus qu'un texte.
// Mais une minute sans rien recevoir veut dire que l'appareil est parti.
const SLOW = 30 * 60e3, SILENT = 60e3;
function readBody(req, limit, ms = 120000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0, still = null;
    const late = () => { reject(new HttpError(408, 'La demande a mis trop de temps à arriver')); req.destroy(); };
    const timer = setTimeout(late, ms), heard = () => { clearTimeout(still); still = setTimeout(late, SILENT); };
    const over = (fn) => (v) => { clearTimeout(timer); clearTimeout(still); fn(v); };
    heard();
    req.on('data', (c) => {
      n += c.length;
      heard();
      if (n > limit) { over(reject)(new HttpError(413, 'Requête trop volumineuse')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', over(() => resolve(Buffer.concat(chunks))));
    req.on('error', over(reject));
    req.on('close', () => { clearTimeout(timer); clearTimeout(still); });
  });
}
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
// À la déconnexion, le navigateur oublie les pièces jointes et les images qu'il avait gardées.
const FORGET = { 'Clear-Site-Data': '"cache"' };
const isHttps = (req) => (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
function cookieHeader(req, value, maxAgeSec) {
  let c = `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict`;
  if (isHttps(req)) c += '; Secure';
  if (maxAgeSec != null) c += `; Max-Age=${maxAgeSec}`;
  return c;
}

// ---------- session JMAP ----------
const sessions = new Map(); // empreinte de l'autorisation → { at, s }
// Certains serveurs annoncent leurs adresses avec un nom interne : on ramène à l'adresse configurée
// celles qui partagent l'origine de l'API, et on laisse intactes celles servies ailleurs (téléchargements
// de Fastmail, par exemple).
const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };
const rebaser = (apiUrl, origin) => { const o = originOf(apiUrl); return (u) => (!o || originOf(u) === o || !originOf(u) ? origin + String(u).replace(/^https?:\/\/[^/]+/i, '') : String(u)); };

// Les redirections d'un serveur de courriel, suivies ici plutôt que par fetch : aucune ne mène au réseau de la maison ou à ce serveur
// lui-même, à moins que le serveur de départ y soit déjà (celui que l'administrateur a configuré, par exemple). L'autorisation n'est
// présentée qu'à la même origine. Seules les lectures (GET, HEAD) se suivent : un envoi ne se rejoue pas.
async function follow(url, init) {
  const start = new URL(url);
  let at = start, home = null, r = await fetch(at, { ...init, redirect: 'manual' });
  for (let hop = 0; r.status >= 301 && r.status <= 308 && r.status !== 304 && r.headers.get('location') && hop < 5; hop++) {
    const method = String(init.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') break;
    const next = new URL(r.headers.get('location'), at);
    if (!/^https?:$/.test(next.protocol) || next.username || next.password) break;
    home ??= await privateHost(start.hostname);
    if (!home && await privateHost(next.hostname)) { r.body?.cancel().catch(() => {}); throw new HttpError(502, 'Le serveur de courriel renvoie vers une adresse interne'); }
    const headers = { ...(init.headers || {}) };
    if (next.origin !== start.origin) for (const k of Object.keys(headers)) if (/^(authorization|cookie)$/i.test(k)) delete headers[k];
    r.body?.cancel().catch(() => {});
    at = next; r = await fetch(at, { ...init, headers, redirect: 'manual' });
  }
  return r;
}
async function jmapSession(authz, fresh = false, base = JMAP_URL) {
  const k = crypto.createHash('sha256').update(authz + '\0' + base).digest('hex');
  const sessionUrl = new URL(base).pathname.length > 1 ? base : base + '/.well-known/jmap';
  const hit = sessions.get(k);
  if (hit && !fresh && Date.now() - hit.at < 5 * 60e3) return hit.s;
  let r;
  try {
    r = await follow(sessionUrl, {
      headers: { Authorization: authz, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, 'Serveur de courriel injoignable : ' + (e.cause?.code || e.cause?.message || e.message));
  }
  if (r.status === 401 || r.status === 403) { sessions.delete(k); throw new HttpError(401, 'Identifiants refusés'); }
  if (!r.ok) throw new HttpError(502, 'Le serveur de courriel a répondu ' + r.status);
  const raw = await r.json().catch(() => null);
  const accountId = raw?.primaryAccounts?.['urn:ietf:params:jmap:mail'];
  if (!raw?.apiUrl || !accountId) throw new HttpError(502, 'Réponse JMAP inattendue (pas de compte courriel)');
  const rebase = rebaser(raw.apiUrl, new URL(base).origin);
  // Les adresses annoncées ailleurs (Fastmail sert ainsi ses pièces jointes) sont gardées telles quelles : aucune ne doit mener au
  // réseau de la maison ou à ce serveur, à moins que le serveur de courriel y soit lui-même. Sinon, un serveur choisi par une personne
  // ferait lire à Harfang ce qui s'y trouve.
  const elsewhere = [raw.apiUrl, raw.downloadUrl, raw.uploadUrl, raw.eventSourceUrl].filter((u) => u && rebase(u) === String(u));
  if (elsewhere.length) {
    const hosts = elsewhere.map((u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.hostname : null; } catch { return null; } });
    if (hosts.includes(null)) throw new HttpError(502, 'Réponse JMAP inattendue (adresse invalide)');
    if (!(await privateHost(new URL(base).hostname)) && (await Promise.all(hosts.map(privateHost))).some(Boolean)) throw new HttpError(502, 'Réponse JMAP inattendue (adresse interne)');
  }
  const s = {
    accountId,
    username: raw.username,
    accountName: raw.accounts?.[accountId]?.name || raw.username,
    apiUrl: rebase(raw.apiUrl),
    downloadUrl: rebase(raw.downloadUrl),
    uploadUrl: rebase(raw.uploadUrl),
    eventSourceUrl: raw.eventSourceUrl ? rebase(raw.eventSourceUrl) : '',
    maxSizeUpload: raw.capabilities?.['urn:ietf:params:jmap:core']?.maxSizeUpload || 25e6,
    canSubmit: !!raw.capabilities?.['urn:ietf:params:jmap:submission'],
    // Combien de demandes à la fois (voir « turn »). On en laisse une aux autres logiciels de la personne.
    most: Math.min(10, Math.max(2, (Number(raw.capabilities?.['urn:ietf:params:jmap:core']?.maxConcurrentRequests) || 4) - 1)),
    mostUploads: Math.min(4, Math.max(1, Number(raw.capabilities?.['urn:ietf:params:jmap:core']?.maxConcurrentUpload) || 4)),
    // Durée maximale d'un envoi différé (secondes) : zéro si le serveur ne sait pas retenir un message.
    maxDelayedSend: Number(raw.capabilities?.['urn:ietf:params:jmap:submission']?.maxDelayedSend ?? raw.accounts?.[accountId]?.accountCapabilities?.['urn:ietf:params:jmap:submission']?.maxDelayedSend) || 0,
    caps: Object.keys(raw.capabilities || {}),
    vapidKey: raw.capabilities?.['urn:ietf:params:jmap:webpush-vapid']?.applicationServerKey || '',
    // Partager ses dossiers et ses calendriers (JMAP Sharing, RFC 9670) : le compte qui tient l'annuaire des personnes du
    // serveur, et qui l'on y est.
    principals: raw.primaryAccounts?.['urn:ietf:params:jmap:principals'] || '',
    me: raw.accounts?.[accountId]?.accountCapabilities?.['urn:ietf:params:jmap:principals:owner']?.principalId
      || raw.accounts?.[raw.primaryAccounts?.['urn:ietf:params:jmap:principals']]?.accountCapabilities?.['urn:ietf:params:jmap:principals']?.currentUserPrincipalId || '',
    // Les boîtes partagées avec la personne (« info@… ») : les autres comptes de courriel que le serveur lui ouvre.
    shared: Object.entries(raw.accounts || {}).filter(([id, a]) => id !== accountId && a?.accountCapabilities?.['urn:ietf:params:jmap:mail']).slice(0, 50)
      .map(([id, a]) => ({ id, name: String(a.name || id).slice(0, 200), canSubmit: !!a.accountCapabilities['urn:ietf:params:jmap:submission'], readOnly: !!a.isReadOnly })),
  };
  sessions.set(k, { at: Date.now(), s });
  if (sessions.size > 500) sessions.delete(sessions.keys().next().value);
  return s;
}
// Le carnet d'adresses de qui n'en a pas (voir lib/carnet.js).
const book = createBook({ dataDir: DATA_DIR, log });
// Les tâches de qui n'en a pas sur son serveur de courriel (voir lib/taches.js). Un serveur JMAP qui ne les offre pas peut avoir un
// serveur d'agenda (CALDAV_URL, Stalwart par exemple) qui les garde : on s'y présente comme au serveur JMAP.
const tasks = createTasks({ dataDir: DATA_DIR, log });
const TASKS_DAV = (() => { const u = JMAP_URL ? (process.env.CALDAV_URL || '').trim() : ''; try { return u && /^https?:$/.test(new URL(u).protocol) ? u : ''; } catch { return ''; } })();
const tasksDav = new Map(); // empreinte de l'autorisation → client CalDAV
function davOfJmap(auth) {
  if (!TASKS_DAV || !auth?.a) return null;
  const a = auth.a, k = crypto.createHash('sha256').update(a).digest('base64url');
  if (!tasksDav.has(k)) {
    if (tasksDav.size >= 200) tasksDav.delete(tasksDav.keys().next().value);
    tasksDav.set(k, createDav({ calUrl: TASKS_DAV, authorization: () => a }));
  }
  return tasksDav.get(k);
}
// Les règles de qui n'en a pas (voir lib/regles.js).
const rules = createRules({ dataDir: DATA_DIR, log, mask, HttpError });
// « Faire le ménage », pour tous les comptes (voir lib/menage.js).
const sweeps = createSweeps({ dataDir: DATA_DIR, log, HttpError });
// Les agendas auxquels une personne s'abonne (voir lib/agendas.js).
const feeds = createFeeds({ dataDir: DATA_DIR, log, mask, HttpError, key: KEY });
// Les images des courriels passent par le serveur (voir lib/relais.js) ; IMAGE_PROXY=off les laisse aller directement à l'appareil.
const relay = createRelay({ log, HttpError });
const bimi = createBimi({ fetchBytes: relay.fetchBytes, log });
// Traduire un message par un LibreTranslate (TRANSLATE_URL), à la demande de la personne (voir lib/traduction.js).
const translator = createTranslator({ log, HttpError });
// Souligner les fautes de ce qu'on écrit, par un LanguageTool (SPELLCHECK_URL ; voir lib/correcteur.js).
const spell = createSpellcheck({ log, HttpError });
// Les gros fichiers envoyés en lien (FILE_LINKS, voir lib/liens.js).
const fileLinks = createFileLinks({ dataDir: DATA_DIR, log, HttpError });
// L'assistant (facultatif) : résumer une conversation, proposer une réponse, par le modèle que l'administrateur choisit
// (ASSISTANT_URL, ASSISTANT_MODEL ; voir lib/assistant.js).
const assistant = createAssistant({ log, HttpError });
async function handleFeeds(req, res, url, p, person, allowed = null) {
  if (feeds.off) throw new HttpError(404, 'Introuvable');
  if (p === '/api/feeds' && req.method === 'GET') return json(res, 200, { feeds: feeds.list(person) });
  if (p === '/api/feeds' && req.method === 'POST') return json(res, 201, { feed: await feeds.add(person, await readJson(req, 5000), allowed) });
  if (p === '/api/feeds/events' && req.method === 'GET') return json(res, 200, await feeds.events(person, url.searchParams.get('after'), url.searchParams.get('before'), { remind: url.searchParams.get('remind') === '1' }));
  const one = /^\/api\/feeds\/(f[0-9a-f]{16})(\/refresh)?$/.exec(p);
  if (!one) throw new HttpError(404, 'Introuvable');
  if (one[2] && req.method === 'POST') { await readJson(req, 1000); return json(res, 200, { feed: await feeds.again(person, one[1]) }); }
  if (!one[2] && req.method === 'PATCH') return json(res, 200, { feed: feeds.change(person, one[1], await readJson(req, 5000)) });
  if (!one[2] && req.method === 'DELETE') { feeds.remove(person, one[1]); return json(res, 200, { ok: true }); }
  throw new HttpError(405, 'Méthode non permise');
}
const publicSession = (s, user) => ({
  username: user, accountId: s.accountId, accountName: s.accountName, backend: s.backend || 'jmap',
  maxSizeUpload: s.maxSizeUpload, canSubmit: s.canSubmit, maxDelayedSend: s.maxDelayedSend || 0, caps: [...s.caps, ...(book.serves(s.caps) ? [CONTACTS] : []), ...(rules.serves(s.caps) ? [RULES] : []), ...(tasks.serves(s.caps) ? [TASKS] : [])], ...(book.serves(s.caps) ? { ownBook: true } : {}), ...(feeds.off ? {} : { feeds: true }), ...(OFFLINE ? { offline: true } : {}), ...(relay.off ? {} : { relay: true }), ...(bimi.off ? {} : { bimi: true }), ...(translator.off ? {} : { translate: true }), ...(spell.off ? {} : { spellcheck: true }), ...(LOCAL && process.env.HOME_ASSISTANT !== 'off' ? { home: true } : {}), ...(fileLinks.off ? {} : { fileLinks: fileLinks.info() }), ...(assistant.off ? {} : { assistant: { model: assistant.model, where: assistant.where, max: assistant.most } }), vapidKey: s.vapidKey, push: !!s.eventSourceUrl, version: VERSION, build: BUILD,
  ...(s.shared?.length ? { shared: s.shared } : {}), ...(s.principals ? { principals: s.principals, me: s.me || '' } : {}), ...(versions.newer() ? { newer: versions.newer() } : {}),
  ...(s.gmail ? { gmail: true } : {}),
});

// ---------- mode IMAP/SMTP ----------
// Chargé seulement si IMAP_HOST est défini : le mode JMAP ne dépend d'aucune bibliothèque.
// Trois modes : un serveur JMAP fixé (JMAP_URL), un serveur IMAP fixé (IMAP_HOST), ou — si aucun n'est
// défini — des comptes locaux : chaque personne se connecte à Harfang et y rattache ses comptes de courriel.
const LOCAL = !JMAP_URL && !IMAP_HOST;
const CONFIGURED = true;
const imapLib = IMAP_HOST && !JMAP_URL || LOCAL ? await import('./lib/imap.js') : null;
// Les envois en cours : un arrêt de Harfang attend qu'ils finissent.
const sends = new Set();
const track = (job) => { sends.add(job); job.finally(() => sends.delete(job)).catch(() => {}); };
const holds = createHolds({ HttpError, log, mask, track });
// Ce que les personnes attendent, par serveur de courriel (voir lib/vitesse.js).
const speed = createSpeed({ log, dataDir: DATA_DIR });
// Le serveur de courriel d'une demande, pour la mesure de vitesse : son nom seulement.
const mailHost = (ctx) => { if (ctx.imap) return ctx.imap.host || ''; try { return new URL(ctx.s?.apiUrl || '').host; } catch { return ''; } };
const newImap = (env) => imapLib.createImapBackend({ env, log, mask, HttpError, dataDir: DATA_DIR, version: VERSION, track, key: KEY });
const imap = IMAP_HOST && !JMAP_URL ? newImap(process.env) : null;
// En mode comptes locaux : un traducteur IMAP par serveur distinct, créé à la demande.
const imapPool = new Map();
function imapFor(c) {
  const env = { IMAP_HOST: c.imapHost, IMAP_PORT: String(c.imapPort || ''), IMAP_SECURITY: c.imapSecurity || '', SMTP_HOST: c.smtpHost || c.imapHost, SMTP_PORT: String(c.smtpPort || ''), SMTP_SECURITY: c.smtpSecurity || '', SMTP_AUTH: c.smtpAuth || '', MAIL_TLS_INSECURE: TLS_INSECURE ? '1' : '', CARDDAV_URL: c.cardUrl || '', CALDAV_URL: c.calUrl || '' };
  const k = JSON.stringify(env);
  if (!imapPool.has(k)) imapPool.set(k, newImap(env));
  return imapPool.get(k);
}
// L'autorisation gardée dans le témoin est de la forme « Basic … » : on y retrouve le nom et le mot de passe.
const credsOf = (authz) => { const t = Buffer.from(String(authz).replace(/^Basic /, ''), 'base64').toString('utf8'); const i = t.indexOf(':'); return [t.slice(0, i), t.slice(i + 1)]; };

// ---------- limitation des tentatives ----------
// Huit essais ratés par clé (adresse, compte visé), puis dix minutes d'attente. Un essai compte dès qu'il commence : cent
// demandes lancées ensemble ne font pas cent essais. Rend de quoi dire comment il a fini : réussi (true : le compteur
// repart de zéro), raté (false), ou ni l'un ni l'autre (serveur injoignable…).
const TRIES = 8;
const fails = new Map(); // clé → { n : ratés, busy : en cours, until }
function takeTry(...keys) {
  const now = Date.now();
  for (const k of keys) { const f = fails.get(k); if (f && !f.busy && now >= f.until) fails.delete(k); }
  if (keys.some((k) => { const f = fails.get(k); return f && f.n + f.busy >= TRIES; })) throw new HttpError(429, 'Trop de tentatives. Réessayez dans quelques minutes.');
  for (const k of keys) { const f = fails.get(k) || { n: 0, busy: 0, until: 0 }; f.busy++; fails.set(k, f); }
  let open = true;
  return (won) => {
    if (!open) return;
    open = false;
    for (const k of keys) {
      const f = fails.get(k);
      if (!f) continue;
      f.busy--;
      if (won) f.n = 0; else if (won === false) { f.n++; f.until = Date.now() + 10 * 60e3; }
      if (!f.n && !f.busy) fails.delete(k);
    }
    // Une rafale d'adresses inventées ne fait pas oublier les comptes déjà bloqués.
    if (fails.size > 5000) for (const [k, f] of fails) if (!f.busy && (f.n < TRIES || Date.now() >= f.until)) fails.delete(k);
    if (fails.size > 20000) for (const k of fails.keys()) { if (fails.size <= 10000) break; fails.delete(k); }
  };
}
// Un appareil d'où la personne est déjà entrée a son propre compteur d'essais : les ratés d'un inconnu ne l'empêchent plus
// d'entrer. Son témoin, signé, ne vaut que pour ce nom, et n'ouvre rien d'autre.
const signed = (...parts) => crypto.createHmac('sha256', KEY).update(parts.join('\0')).digest('base64url').slice(0, 27);
const device = {
  cookie: (user) => 'harfang-a-' + signed('appareil', user.toLowerCase()).replace(/[^\w]/g, '').slice(0, 10),
  known(req, user) {
    const [id, exp, mac = ''] = (cookies(req)[this.cookie(user)] || '').split('.'), good = signed('appareil', user.toLowerCase(), id, exp);
    return Number(exp) > Date.now() && mac.length === good.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good)) ? id : '';
  },
  header(req, user) {
    const id = this.known(req, user) || crypto.randomBytes(9).toString('base64url'), exp = Date.now() + 365 * DAY;
    return `${this.cookie(user)}=${id}.${exp}.${signed('appareil', user.toLowerCase(), id, exp)}; Path=/api; HttpOnly; SameSite=Strict${isHttps(req) ? '; Secure' : ''}; Max-Age=${365 * 86400}`;
  },
  // Une personne déjà connectée sur un appareil qui n'a pas encore son témoin le reçoit.
  welcome(req, user, more = '') { const set = [this.known(req, user) ? '' : this.header(req, user), more].filter(Boolean); return set.length ? { 'Set-Cookie': set } : {}; },
  // Les compteurs que touche un essai pour ce nom, depuis cet appareil.
  keys(req, user) { const id = this.known(req, user); return id ? ['d:' + id] : [ipKey(clientIp(req)), 'u:' + user.toLowerCase()]; },
};
// Le corps d'une requête doit être du JSON valide : sinon c'est une erreur du client (400), pas du serveur.
async function readJson(req, limit) {
  const text = (await readBody(req, limit)).toString('utf8');
  try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object') return v; } catch {}
  throw new HttpError(400, 'Requête invalide');
}
const diagCount = new Map(); // garde-fou : nombre de lignes de diagnostic par utilisateur et par heure

// ---------- routes ----------
function authOf(req) {
  const c = cookies(req)[COOKIE];
  const o = c && unseal(c);
  // « Déconnecter mes autres appareils » ferme, sans base de personnes, les sessions ouvertes avant (voir lib/appareils.js).
  if (!o || devices.cutOff(keyNo(o.u), o)) throw new HttpError(401, 'Session expirée');
  return o;
}
// Chaque page dit pour qui elle a été ouverte. Si une autre personne s'est connectée depuis dans le même navigateur, on
// refuse : sans cela, l'onglet de l'une enregistrerait ses brouillons et ses réglages chez l'autre.
function samePerson(req, id) {
  const asked = req.headers['x-harfang-qui'];
  if (!asked) return;
  let who = '';
  try { who = decodeURIComponent(asked); } catch {}
  if (who !== id) throw new HttpError(412, 'Une autre personne est maintenant connectée dans ce navigateur');
}
// Un serveur de courriel qui ne répond pas donne un message clair, pas une « erreur interne ». Et on ne l'attend pas sans fin :
// après « ms » sans que rien ne bouge, on y renonce. « gone » : la page qui a demandé ; si elle s'en va, on n'a plus besoin
// de la réponse. « opts » peut être une fonction : elle reçoit de quoi dire que quelque chose bouge encore.
const CALL_MS = 120e3, READ_MS = 60e3;
async function upstream(url, opts, { ms = CALL_MS, gone = null, why = 'Le serveur de courriel ne répond pas' } = {}) {
  const ac = new AbortController();
  let late = false, timer = null;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => { late = true; ac.abort(); }, ms); };
  alive();
  gone?.on('close', () => ac.abort());
  try { return await follow(url, { ...(typeof opts === 'function' ? opts(alive) : opts), signal: ac.signal }); } catch (e) {
    if (e instanceof HttpError) throw e;
    if (late) throw new HttpError(504, why);
    if (gone?.destroyed) throw new HttpError(499, 'Demande abandonnée');
    throw new HttpError(502, 'Serveur de courriel injoignable : ' + (e.cause?.code || e.cause?.message || e.message));
  } finally { clearTimeout(timer); }
}
function upstreamFailed(r) {
  if (r.status === 401) throw new HttpError(401, 'Session expirée');
}
// Un serveur JMAP n'accepte que quelques demandes à la fois de la même personne (quatre, d'ordinaire) et refuse les autres.
// Elles attendent ici leur tour : d'abord ce que la personne fait, puis les pièces qu'elle regarde, puis celles qu'elle
// dépose, qui ne prennent jamais toute la place. Rend de quoi dire que c'est fini.
// Une place ne se garde pas sans raison : elle est rendue quand la page s'en va, et quand plus rien ne bouge depuis un moment
// (serveur muet, téléphone sorti du réseau). La demande, elle, continue ; mais elle ne retient plus celles des autres.
const gates = new Map(); // serveur et autorisation → { busy, files, wait : [{ kind, go }] }
const CALL = 0, READ = 1, SEND = 2, LEASE = 10e3;
async function turn(s, auth, kind, res) {
  const key = s.apiUrl + '\0' + auth.a;
  let g = gates.get(key);
  if (!g) gates.set(key, g = { busy: 0, files: 0, wait: [] });
  const room = (k) => g.busy < s.most && (k !== SEND || g.files < Math.max(1, Math.min(s.mostUploads, s.most - 1)));
  const take = (k) => { g.busy++; if (k === SEND) g.files++; };
  if (room(kind) && !g.wait.some((w) => w.kind <= kind)) take(kind);
  else {
    await new Promise((resolve, reject) => {
      const w = { kind, go: () => { take(kind); resolve(); } };
      g.wait.push(w);
      res.on('close', () => { const i = g.wait.indexOf(w); if (i >= 0) { g.wait.splice(i, 1); reject(new HttpError(499, 'Demande abandonnée')); } });
    });
  }
  let open = true, timer = null;
  const done = () => {
    if (!open) return;
    open = false;
    clearTimeout(timer);
    g.busy--; if (kind === SEND) g.files--;
    for (const k of [CALL, READ, SEND]) for (const w of g.wait.filter((x) => x.kind === k)) if (room(k)) { g.wait.splice(g.wait.indexOf(w), 1); w.go(); }
    if (!g.busy && !g.wait.length) gates.delete(key);
  };
  const beat = () => { if (open) { clearTimeout(timer); timer = setTimeout(done, LEASE); timer.unref(); } };
  beat();
  if (res.destroyed) done(); else res.on('close', done);
  return Object.assign(done, { beat });
}
// Une demande refusée parce qu'il y en a trop n'a pas été exécutée : on la refait, un peu plus tard.
async function whenRoom(ask) {
  for (let n = 0; ; n++) {
    const r = await ask();
    if (n === 5 || (r.status !== 429 && r.status !== 400)) return r;
    const text = await r.text(), over = r.status === 429 || /:error:limit"/.test(text);
    if (!over) return new Response(text, { status: r.status, headers: r.headers });
    await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** n));
  }
}
function pipeBody(r, res) {
  if (!r.body) return res.end();
  const s = Readable.fromWeb(r.body);
  s.on('error', () => res.destroy());
  s.pipe(res);
}

// Une session ouverte : son témoin, et celui de l'appareil (« typed » : le nom saisi, auquel il se rattache).
function opened(req, res, { s, name, authz, remember, typed, by = '' }) {
  log('info', 'connexion.ok', { utilisateur: mask(name), ip: clientIp(req), duree: remember ? '30j' : 'session', ...(by ? { par: by } : authz.startsWith('Bearer') ? { par: 'jeton' } : {}) });
  if (!device.known(req, typed)) signInAlert(req, { who: keyNo(name), name, prefs: prefsOfKey(name), tools: () => toolsOf({ s, auth: { a: authz, u: name }, creds: imap ? credsOf(authz) : null, imap }), address: String(s.username || name) });
  const days = remember ? 30 : 1;
  const token = seal({ u: name, a: authz, r: remember ? 1 : 0, t: devices.stamp(keyNo(name)), sid: crypto.randomBytes(9).toString('base64url'), exp: Date.now() + days * DAY });
  return json(res, 200, { ...publicSession(s, name), ...(remember ? { lasting: true } : {}) }, { 'Set-Cookie': [cookieHeader(req, token, remember ? days * 86400 : null), device.header(req, typed)] });
}
// Les réglages qu'une personne a enregistrés sur le serveur (voir /api/prefs).
const prefsOfKey = (key) => { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'prefs', crypto.createHash('sha256').update(String(key).trim().toLowerCase()).digest('hex') + '.json'), 'utf8')) || {}; } catch { return {}; } };
// Avis de nouvelle connexion (voir lib/connexions.js) : un appareil, ou un navigateur, où la personne n'était jamais entrée.
// L'entrée n'attend pas l'avis ; un avis qui échoue se note, sans plus. « tools » : de quoi déposer le message dans la boîte de
// réception ; « push(mots) » : les notifications des comptes locaux, qui rendent combien sont parties.
function signInAlert(req, { who, name, prefs, tools, address, push = null, local = false }) {
  const ua = req.headers['user-agent'] || '', ip = seenIp(req), first = !devices.knows(who), label = signInWords({ ua }).label;
  log('info', 'connexion.nouvel-appareil', { utilisateur: mask(name), appareil: label, ...(first ? { premiere: 'oui' } : {}) });
  if (first || prefs.signinAlert === 'off' || !room(who)) return;
  const lang = devices.langOf(who) || langOf(req.headers['accept-language']), link = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  const say = (l) => signInWords({ lang: l, ua, ip, zone: prefs.zone || '', local, link: link && /^https?:\/\//.test(link) ? link + '/?reglages=appareils' : '' });
  (async () => {
    const sent = push ? await push(say).catch((e) => { log('warn', 'connexion.avis', { raison: e.message }); return 0; }) : 0;
    const t = tools && await tools();
    if (t) { const w = say(lang); await putInInbox(t, { address, subject: w.subject, text: w.text, seen: sent > 0 }); }
    log('info', 'connexion.avis', { utilisateur: mask(name), notifications: sent, message: t ? 'oui' : 'non' });
  })().catch((e) => log('warn', 'connexion.avis', { utilisateur: mask(name), raison: e.message }));
}
// Les clés d'accès (Face ID, Touch ID…) du mode à serveur fixe. Chacune ouvre l'adresse et le mot de passe (ou le jeton) de la
// personne, gardés chiffrés par le secret de son appareil ; le serveur de courriel les revérifie à chaque connexion. « keyNo » : le
// numéro de la personne, qu'on ne refait pas sans la clé du serveur.
const keyNo = (name) => crypto.createHmac('sha256', KEY).update('cle:' + String(name).toLowerCase()).digest().subarray(0, 16).toString('base64url');
const STALE = 'Le serveur de courriel refuse l’adresse et le mot de passe gardés avec cette clé d’accès (mot de passe changé ?) : connectez-vous avec votre mot de passe, puis, dans les réglages, « Activer sur cet appareil » la remettra à jour.';
const deviceApi = deviceRoutes({ devices, closeSid, json, readJson, HttpError, log });
const fixedKeys = keyRoutes({ HttpError, json, readJson, log, mask, takeTry, clientIp, ipKey, keys: createKeys({ HttpError }), store: keyFile(DATA_DIR, HttpError), handle: (who) => who,
  async enter(rec, secret, req, res, remember, used) {
    let o = null;
    try { o = JSON.parse(secret.toString('utf8')); } catch { /* refusée plus bas */ }
    if (typeof o?.u !== 'string' || typeof o.a !== 'string' || keyNo(o.u) !== rec.who) throw new HttpError(401, 'Clé d’accès refusée');
    let s;
    try { s = imap ? await imap.login(...credsOf(o.a)) : await jmapSession(o.a, true); } catch (e) { throw e.status === 401 ? new HttpError(409, STALE) : e; }
    used();
    return opened(req, res, { s, name: o.u, authz: o.a, remember, typed: o.u, by: 'clé' });
  } });

async function handleApi(req, res, url) {
  const p = url.pathname;
  if (p === '/api/about') return json(res, 200, { version: VERSION, build: BUILD, configured: CONFIGURED, backend: imap ? 'imap' : 'jmap', ...(LOCAL ? { mode: 'local', setup: store.userCount() === 0, ...(store.userCount() === 0 && !fromNearby(req) ? { setupCode: true } : {}) } : {}) });
  // Protection contre les requêtes forgées depuis un autre site : en-tête maison obligatoire pour toute
  // écriture, et refus de tout appel que le navigateur signale comme venant d'ailleurs.
  if (req.method !== 'GET' && req.headers['x-harfang'] !== '1') throw new HttpError(403, 'Requête refusée');
  // Seule exception : le retour d'un fournisseur OAuth, une simple redirection qui ne lit ni n'écrit rien.
  if (req.headers['sec-fetch-site'] === 'cross-site' && !(p === '/api/oauth/callback' && req.method === 'GET')) throw new HttpError(403, 'Requête refusée');
  if (LOCAL) return local.handleLocal(req, res, url);

  if (p === '/api/login' && req.method === 'POST') {
    const ip = clientIp(req);
    const b = await readJson(req, 1e4);
    const user = String(b.username || '').trim().slice(0, 320);
    const pass = String(b.password || '').slice(0, 1024);
    if (!user || !pass) throw new HttpError(400, 'Nom d’utilisateur et mot de passe requis');
    // Deux compteurs : par adresse IP et par compte visé (l'adresse IP peut être usurpée derrière un proxy).
    let done;
    try { done = takeTry(...device.keys(req, user)); } catch (e) { log('warn', 'connexion.bloquee', { utilisateur: mask(user), ip }); throw e; }
    let authz = 'Basic ' + Buffer.from(user + ':' + pass, 'utf8').toString('base64');
    let s, name = user;
    try {
      if (imap) s = await imap.login(user, pass);
      else {
        try { s = await jmapSession(authz, true); } catch (e) {
          // Certains services (Fastmail…) n'acceptent pas le mot de passe mais un jeton d'accès :
          // ce qui a été saisi comme mot de passe est alors présenté comme jeton.
          if (e.status !== 401 || !/^[\x21-\x7e]+$/.test(pass)) throw e;
          authz = 'Bearer ' + pass;
          s = await jmapSession(authz, true);
          // Un jeton ne prouve rien sur le nom saisi : on retient celui que le serveur annonce, pour que
          // personne n'atteigne les réglages enregistrés d'un autre compte.
          name = String(s.username || '').trim() || 'jeton-' + crypto.createHash('sha256').update(pass).digest('hex').slice(0, 16);
        }
      }
    } catch (e) {
      done(e.status === 401 ? false : undefined);
      log(e.status === 401 ? 'warn' : 'error', 'connexion.echec', { utilisateur: mask(user), ip, raison: e.message });
      throw e;
    }
    done(true);
    return opened(req, res, { s, name, authz, remember: !!b.remember, typed: user });
  }
  if (p.startsWith('/api/cles/') && await fixedKeys.guest(req, res, p)) return;
  if (p === '/api/logout' && req.method === 'POST') {
    log('info', 'deconnexion', { ip: clientIp(req) });
    const old = closeToken(cookies(req)[COOKIE]);
    devices.drop(old?.sid);
    // En mode IMAP, la connexion au serveur de courriel et l'index en mémoire sont rendus tout de suite.
    if (old && imap) imap.forget(...credsOf(old.a));
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0), ...FORGET });
  }

  const auth = authOf(req);
  samePerson(req, auth.u);
  req.user = mask(auth.u);
  if (p === '/api/cles' || p.startsWith('/api/cles/')) return fixedKeys.signed(req, res, p, { who: keyNo(auth.u), name: auth.u, display: auth.u, secret: () => Buffer.from(JSON.stringify({ u: auth.u, a: auth.a })) });
  const who = keyNo(auth.u);
  devices.seen(auth.sid, who, { ua: req.headers['user-agent'], exp: auth.exp, t: auth.t, lang: langOf(req.headers['accept-language']) });
  if (p === '/api/appareils' || p.startsWith('/api/appareils/')) {
    return deviceApi(req, res, p, url, { who, sid: auth.sid, alive: (x) => !devices.cutOff(who, x), othersOut: () => {
      // Une session d'avant les numéros de session en reçoit un : elle reste ouverte, les autres non.
      const keep = auth.sid || crypto.randomBytes(9).toString('base64url'), fresh = auth.sid ? null : { ...auth, sid: keep, t: Date.now() };
      devices.cut(who, keep);
      devices.others(who, keep);
      log('info', 'sessions.fermees', { utilisateur: req.user });
      return json(res, 200, { ok: true }, fresh ? { 'Set-Cookie': cookieHeader(req, seal(fresh), auth.r ? Math.max(60, Math.round((auth.exp - Date.now()) / 1000)) : null) } : {});
    } });
  }
  if (p.startsWith('/api/feeds')) return handleFeeds(req, res, url, p, auth.u);
  if (p === '/api/img') return relay.serve(req, res, url, auth.u);
  if (p === '/api/liens' || p.startsWith('/api/liens/')) return fileLinks.serve(req, res, url, p, auth.u, { readJson, json });
  if (p === '/api/bimi') return bimi.serve(req, res, url);
  if (p === '/api/traduire' || p.startsWith('/api/traduire/')) return translator.serve(req, res, p, auth.u, { readJson, json });
  if (p === '/api/orthographe') return spell.serve(req, res, p, auth.u, { readJson, json });
  if (p === '/api/assistant') return assistant.serve(req, res, p, auth.u, { readJson });
  const creds = imap ? credsOf(auth.a) : null;
  const s = imap ? await imap.session(...creds) : await jmapSession(auth.a);
  return handleMail(req, res, url, p, { auth, creds, s, imap, userKey: auth.u, person: auth.u });
}

// De quoi parler au serveur de courriel d'un compte, et y déposer un message, pour ce que Harfang fait de lui-même.
// « acc » : un autre compte que le serveur ouvre à la personne (une boîte partagée).
function toolsOf({ s, auth, creds, imap }, acc = s.accountId) {
  const ended = { on() {}, destroyed: false };
  const ask = async (url, body, type) => {
    const done = await turn(s, auth, CALL, ended);
    const r = await whenRoom(() => upstream(url, { method: 'POST', body, headers: { Authorization: auth.a, 'Content-Type': type, Accept: 'application/json' } })).finally(done);
    upstreamFailed(r);
    if (!r.ok) throw new HttpError(502, 'Le serveur de courriel a répondu ' + r.status);
    return r.json();
  };
  return {
    accountId: acc,
    call: async (methodCalls, extra = []) => (imap ? await imap.jmap(...creds, { methodCalls }) : await ask(s.apiUrl, JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail', ...extra], methodCalls }), 'application/json')).methodResponses,
    upload: async (data) => (imap ? imap.upload(...creds, data, 'message/rfc822') : ask(s.uploadUrl.replace('{accountId}', encodeURIComponent(acc)), data, 'message/rfc822')),
    // Un message entier, ou une pièce.
    download: async (blobId) => {
      if (imap) return imap.blob(...creds, blobId);
      const target = s.downloadUrl.replace('{accountId}', encodeURIComponent(acc)).replace('{blobId}', encodeURIComponent(blobId)).replace('{name}', 'message.eml').replace('{type}', encodeURIComponent('message/rfc822'));
      const done = await turn(s, auth, READ, ended), r = await upstream(target, { headers: { Authorization: auth.a } }, { ms: READ_MS }).finally(done);
      upstreamFailed(r);
      if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, 'Pièce introuvable');
      return Buffer.from(await r.arrayBuffer());
    },
    most: s.maxSizeUpload,
  };
}
// Les appels qui touchent au courriel, pour un compte donné (ctx) : celui du mode à serveur fixé, ou l'un
// des comptes de la personne en mode comptes locaux.
const once = createOnce();
async function handleMail(req, res, url, p, ctx) {
  const { auth, creds, s, imap, userKey, person } = ctx;
  // Une boîte partagée ouverte à la place de la sienne (serveur JMAP) : ses pièces sont à son compte. Seuls les comptes que le
  // serveur ouvre à la personne sont admis.
  const accOf = () => { const a = url.searchParams.get('acc'); return a && !imap && s.shared?.some((x) => x.id === a) ? a : s.accountId; };
  if (p === '/api/session') {
    const unsent = holds.unseen(userKey);
    return json(res, 200, { ...publicSession(s, auth.u), ...(auth.r ? { lasting: true } : {}), ...(rules.serves(s.caps) ? { rulesActive: rules.active(userKey) } : {}), sweeps: sweeps.count(userKey), ...(unsent.length ? { unsent } : {}) }, LOCAL ? {} : device.welcome(req, auth.u, renewable(req, auth) && cookieHeader(req, seal({ ...auth, exp: Date.now() + 30 * DAY }), 30 * 86400)));
  }

  // Envoi retenu quelques secondes, le temps de pouvoir l'annuler (voir lib/holds.js).
  const held = req.method === 'POST' && /^\/api\/hold\/([0-9a-f]{24})(?:\/(cancel|now|result|seen))?$/.exec(p);
  if (held) {
    const [, id, what] = held, body = await readJson(req, 100e3);
    if (what === 'cancel') return json(res, 200, { cancelled: holds.cancel(userKey, id) });
    if (what) return json(res, 200, await holds[what](userKey, id));
    const { seconds, ...request } = body, [call] = request.methodCalls || [];
    if (request.methodCalls?.length !== 1 || call?.[0] !== 'EmailSubmission/set') throw new HttpError(400, 'Requête invalide');
    const send = async () => {
      if (imap) return imap.jmap(...creds, request);
      const done = await turn(s, auth, CALL, { on() {}, destroyed: false });
      const r = await whenRoom(() => upstream(s.apiUrl, { method: 'POST', body: JSON.stringify(request), headers: { Authorization: auth.a, 'Content-Type': 'application/json', Accept: 'application/json' } })).finally(done);
      upstreamFailed(r);
      if (!r.ok) throw new HttpError(502, 'Le serveur de courriel a répondu ' + r.status);
      return r.json();
    };
    const run = async () => { const t0 = Date.now(), out = await send(); speed.note(mailHost(ctx), 'envoi', Date.now() - t0, { who: userKey }); return out; };
    holds.add(userKey, id, { seconds, run, name: auth.u, emailId: String(Object.values(call[1]?.create || {})[0]?.emailId || '') });
    return json(res, 200, { ok: true });
  }

  // Règles tenues par Harfang : les lire, les enregistrer, les appliquer à ce qui vient d'arriver.
  if (p === '/api/rules' || p === '/api/rules/run') {
    if (!rules.serves(s.caps)) throw new HttpError(404, 'Introuvable');
    if (p === '/api/rules' && req.method === 'GET') return json(res, 200, rules.get(userKey));
    if (p === '/api/rules' && req.method === 'PUT') { const b = await readJson(req, 3e6); return json(res, 200, rules.save(userKey, b.rules, b.rev)); }
    if (p === '/api/rules/run' && req.method === 'POST') { await readJson(req, 1000); return json(res, 200, { changed: await rules.run(userKey, { ...toolsOf(ctx), who: mask(auth.u) }) }); }
    throw new HttpError(405, 'Méthode non permise');
  }
  // « Faire le ménage » : le lire, l'enregistrer, le faire. Après un enregistrement (« force ») ou un ménage fait une fois (« once »),
  // la réponse dit de quoi tout remettre (« Annuler »).
  if (p === '/api/menage' || p === '/api/menage/run') {
    if (p === '/api/menage' && req.method === 'GET') return json(res, 200, sweeps.get(userKey));
    if (p === '/api/menage' && req.method === 'PUT') { const b = await readJson(req, 1e6); return json(res, 200, sweeps.save(userKey, b?.list, b?.rev)); }
    if (p === '/api/menage/run' && req.method === 'POST') {
      const b = await readJson(req, 4000), now = !!b?.force || !!b?.once;
      const out = await sweeps.run(userKey, { ...toolsOf(ctx), who: mask(auth.u) }, { force: !!b?.force, once: b?.once || null });
      return json(res, 200, now ? out : { changed: out.changed });
    }
    throw new HttpError(405, 'Méthode non permise');
  }

  // Journal de diagnostic : l'interface y note l'état des notifications (jamais de contenu de courriel),
  // pour qu'on puisse comprendre un problème en lisant les journaux du conteneur.
  // Ce que la page a mesuré : une sorte de demande et un temps, jamais rien d'autre (voir public/vitesse.js).
  if (p === '/api/vitesse' && req.method === 'POST') {
    const b = await readJson(req, 4000), host = mailHost(ctx);
    for (const x of (Array.isArray(b?.s) ? b.s : []).slice(0, 40)) if (Array.isArray(x)) speed.note(host, String(x[0]), Number(x[1]), { side: 'page' });
    return json(res, 200, { ok: true });
  }

  if (p === '/api/log' && req.method === 'POST') {
    const b = await readJson(req, 4000);
    const clean = (v, n) => String(v ?? '').replace(/[^\p{L}\p{N} .,:;()\/=+_'’-]/gu, '?').slice(0, n);
    const hour = Math.floor(Date.now() / 3600e3), k = userKey + hour;
    diagCount.set(k, (diagCount.get(k) || 0) + 1);
    if (diagCount.size > 2000) diagCount.clear();
    if (diagCount.get(k) <= 200) log(b.level === 'error' ? 'warn' : 'info', 'client.' + (String(b.event ?? '').replace(/[^\w.-]/g, '').slice(0, 40) || 'note'), { utilisateur: mask(auth.u), detail: clean(b.detail, 400) });
    return json(res, 200, { ok: true });
  }

  // Réglages qui suivent l'utilisateur d'un appareil à l'autre (signatures, modèles, favoris…).
  if (p === '/api/prefs') {
    const file = path.join(DATA_DIR, 'prefs', crypto.createHash('sha256').update(userKey.trim().toLowerCase()).digest('hex') + '.json');
    // L'empreinte de ce qui est gardé : qui l'a déjà ne retélécharge pas tout (signatures et modèles ont des images).
    const tagOf = (text) => (text ? crypto.createHash('sha1').update(text).digest('base64url').slice(0, 12) : '');
    const known = url.searchParams.get('tag');
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch {}
    if (req.method === 'GET') {
      let data = null;
      try { data = JSON.parse(text); } catch {}
      return json(res, 200, known && known === tagOf(text) ? { tag: known } : { prefs: data, tag: tagOf(text) });
    }
    const write = (data) => {
      const text = JSON.stringify(data);
      if (text.length > 800e3) throw new HttpError(413, 'Réglages trop volumineux');
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file + '.tmp', text, { mode: 0o600 });
        fs.renameSync(file + '.tmp', file);
      } catch (e) { log('error', 'reglages.ecriture', { raison: e.code || e.message }); throw new HttpError(507, 'Impossible d’enregistrer les réglages sur le serveur'); }
      return tagOf(text);
    };
    if (req.method === 'PUT') {
      const body = await readJson(req, 1e6);
      if (Array.isArray(body)) throw new HttpError(400, 'Réglages invalides');
      return json(res, 200, { ok: true, tag: write(body) });
    }
    // Seulement ce qu'un appareil a changé, ajouté à ce que les autres ont enregistré. La lecture et l'écriture se
    // suivent sans attente : deux appareils ne peuvent pas se croiser.
    if (req.method === 'PATCH') {
      const body = await readJson(req, 1e6);
      if (!Array.isArray(body.ops)) throw new HttpError(400, 'Réglages invalides');
      let data = {}, before = '';
      try { before = fs.readFileSync(file, 'utf8'); data = JSON.parse(before); } catch {}
      const next = applyOps(data, body.ops), tag = write(next);
      return json(res, 200, known != null && known === tagOf(before) ? { tag } : { prefs: next, tag });
    }
  }

  if (p === '/api/jmap' && req.method === 'POST') {
    // Une liste, un courriel, une recherche que la page chronomètre de son côté : la part de Harfang et du serveur de courriel.
    const measured = measuredKind(req.headers['x-harfang-mesure']), t0 = Date.now();
    if (measured) res.on('finish', () => { if (res.statusCode === 200) speed.note(mailHost(ctx), measured, Date.now() - t0, { who: userKey }); });
    if (imap) {
      const b = await readJson(req, 20e6);
      if (LOG_LEVEL >= LEVELS.debug) try { req.detail = b.methodCalls.map((c) => c[0]).join(','); } catch {}
      if (book.serves(s.caps) && book.asked(b.methodCalls)) return json(res, 200, book.answer(person, b.methodCalls, s.accountId));
      if (tasks.serves(s.caps) && tasks.asked(b.methodCalls)) return json(res, 200, await tasks.answer(person, b.methodCalls, s.accountId, imap.davOf(...creds)));
      return json(res, 200, await once(userKey, req.headers['x-harfang-fois'], () => imap.jmap(...creds, b, { page: true })));
    }
    const body = await readBody(req, 20e6);
    if (book.serves(s.caps) && /"(?:ContactCard|AddressBook)\//.test(body.subarray(0, 4000).toString('latin1'))) {
      let b = null;
      try { b = JSON.parse(body.toString('utf8')); } catch { /* le serveur le dira */ }
      if (book.asked(b?.methodCalls)) return json(res, 200, book.answer(person, b.methodCalls, s.accountId));
    }
    if (tasks.serves(s.caps) && /"Task(?:List)?\//.test(body.subarray(0, 4000).toString('latin1'))) {
      let b = null;
      try { b = JSON.parse(body.toString('utf8')); } catch { /* le serveur le dira */ }
      if (tasks.asked(b?.methodCalls)) return json(res, 200, await tasks.answer(person, b.methodCalls, s.accountId, davOfJmap(auth)));
    }
    // Les méthodes JMAP appelées (jamais leurs arguments) : notées en mode débogage. Une simple lecture n'a plus d'objet si la
    // page s'en va ; une écriture, elle, va jusqu'au bout.
    let names = [];
    if (body.length < 300e3) try { names = JSON.parse(body.toString('utf8')).methodCalls.map((c) => c[0]); } catch {}
    if (LOG_LEVEL >= LEVELS.debug) req.detail = names.join(',');
    const reads = names.length > 0 && names.every((n) => /\/(get|query|changes|queryChanges)$/.test(n));
    const ask = async () => {
      const done = await turn(s, auth, CALL, res);
      const r = await whenRoom(() => upstream(s.apiUrl, {
        method: 'POST', body,
        headers: { Authorization: auth.a, 'Content-Type': 'application/json', Accept: 'application/json' },
      }, { gone: reads ? res : null })).finally(done);
      upstreamFailed(r);
      if (!r.ok) log('warn', 'jmap.refus', { utilisateur: req.user, statut: r.status });
      return r;
    };
    const key = req.headers['x-harfang-fois'];
    if (!reads && numbered(key)) {
      const { status, data } = await once(userKey, key, async () => { const r = await ask(); return { status: r.status, data: Buffer.from(await r.arrayBuffer()) }; }, (x) => x.status === 200);
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': data.length });
      return res.end(data);
    }
    const r = await ask();
    res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return pipeBody(r, res);
  }

  if (p === '/api/upload' && req.method === 'POST') {
    const len = Number(req.headers['content-length'] || 0);
    if (len > s.maxSizeUpload) throw new HttpError(413, 'Fichier trop volumineux');
    if (imap) return json(res, 201, imap.upload(...creds, await readBody(req, s.maxSizeUpload, SLOW), String(req.headers['content-type'] || 'application/octet-stream').slice(0, 200)));
    const done = await turn(s, auth, SEND, res);
    const poured = async function* (alive) { for await (const chunk of req) { alive(); done.beat(); yield chunk; } };
    const r = await upstream(s.uploadUrl.replace('{accountId}', encodeURIComponent(accOf())), (alive) => ({
      method: 'POST', body: ReadableStream.from(poured(alive)), duplex: 'half',
      headers: { Authorization: auth.a, 'Content-Type': req.headers['content-type'] || 'application/octet-stream' },
    }), { ms: SILENT, gone: res, why: 'L’envoi du fichier s’est interrompu' }).finally(done).catch((e) => { res.on('finish', () => { if (!req.complete) req.destroy(); }); throw e; });
    if (!req.complete) req.resume(); // refusé avant la fin : la page reçoit quand même la réponse
    upstreamFailed(r);
    res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return pipeBody(r, res);
  }

  // Un dossier entier, en un seul fichier (voir lib/passage.js). S'il s'interrompt, le navigateur le sait : le fichier est coupé.
  if (p === '/api/export' && req.method === 'GET') {
    const box = String(url.searchParams.get('box') || ''), name = (tidyName(url.searchParams.get('name') || '').replace(/["\\/:*?<>|]/g, '_').slice(0, 80) || 'courrier') + '.mbox', tools = toolsOf(ctx, accOf()), alive = () => !res.destroyed;
    const [kind, m] = (await tools.call([['Mailbox/get', { accountId: tools.accountId, ids: [box], properties: ['name'] }, 'm']]))[0];
    if (!box || kind === 'error' || !m.list?.length) throw new HttpError(404, 'Ce dossier n’existe plus');
    res.writeHead(200, { 'Content-Type': 'application/mbox', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Accel-Buffering': 'no' });
    const write = (data) => new Promise((go, no) => { if (res.destroyed) return no(new HttpError(499, 'Demande abandonnée')); if (res.write(data)) return go(); const over = () => { res.off('drain', over); res.off('close', over); go(); }; res.on('drain', over); res.on('close', over); return undefined; });
    try {
      const n = await exportBox(tools, box, write, alive);
      log('info', 'export', { utilisateur: req.user, messages: n });
      return res.end();
    } catch (e) {
      if (alive()) log('warn', 'export.interrompu', { utilisateur: req.user, raison: e.message });
      return res.destroy();
    }
  }

  if (p.startsWith('/api/blob/')) {
    let parts;
    try { parts = p.slice('/api/blob/'.length).split('/').map(decodeURIComponent); } catch { throw new HttpError(400, 'Requête invalide'); }
    const [blobId, rawName = 'fichier'] = parts;
    const name = tidyName(rawName).replace(/["\\/]/g, '_') || 'fichier';
    const asked = url.searchParams.get('type') || '';
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(asked) ? asked.toLowerCase() : 'application/octet-stream';
    // Le navigateur garde la pièce, mais redemande chaque fois s'il peut la montrer : après une déconnexion, ou pour une
    // autre personne, la réponse est non. L'étiquette porte la personne : celle d'une autre ne vaut rien.
    // Un script de règles, lui, change sans changer d'identifiant (serveur IMAP) : il n'est jamais gardé.
    const script = blobId.startsWith('sieve~'), acc = accOf();
    const inner = url.searchParams.get('tnef');
    const etag = `"${crypto.createHmac('sha256', KEY).update(JSON.stringify([userKey, acc, blobId, type, rawName, url.searchParams.has('dl'), inner])).digest('base64url').slice(0, 27)}"`;
    if (!script && req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'private, no-cache' }); return res.end(); }
    let r = null, data = null;
    if (imap) data = await imap.blob(...creds, blobId);
    else {
      const target = s.downloadUrl
        .replace('{accountId}', encodeURIComponent(acc)).replace('{blobId}', encodeURIComponent(blobId))
        .replace('{name}', encodeURIComponent(name)).replace('{type}', encodeURIComponent(type));
      const done = await turn(s, auth, READ, res);
      r = await upstream(target, { headers: { Authorization: auth.a } }, { ms: READ_MS, gone: res }).finally(done);
      upstreamFailed(r);
      if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, 'Pièce introuvable');
    }
    // Une pièce enfermée dans un winmail.dat (Outlook, voir tnef.js) : « tnef=list » rend la liste, « tnef=N » la Nᵉ pièce, servie
    // comme les autres. Le fichier est lu en entier, jusqu'à 50 Mo.
    if (inner !== null) {
      const most = 50 * 1024 * 1024;
      if (!data && Number(r.headers.get('content-length') || 0) > most) throw new HttpError(413, 'Fichier trop gros pour être ouvert ici');
      if (!data) { data = Buffer.from(await r.arrayBuffer()); r = null; }
      if (data.length > most) throw new HttpError(413, 'Fichier trop gros pour être ouvert ici');
      const got = unpackTnef(data);
      if (!got) throw new HttpError(422, 'Ce fichier winmail.dat ne se lit pas');
      if (inner === 'list') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        return res.end(JSON.stringify({ files: got.files.map((f) => ({ name: f.name, type: f.type, size: f.data.length, ...(f.body ? { body: true } : {}) })), skipped: got.skipped }));
      }
      const f = /^\d{1,4}$/.test(inner) ? got.files[Number(inner)] : null;
      if (!f) throw new HttpError(404, 'Pièce introuvable');
      data = Buffer.from(f.data.buffer, f.data.byteOffset, f.data.length);
    }
    // Jamais de HTML ni de script servi depuis notre origine : tout ce qui n'est pas
    // une image ou un PDF est proposé en téléchargement, et isolé par une CSP.
    const inline = !url.searchParams.has('dl') && /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|text\/plain)$/.test(type);
    const headers = {
      'Content-Type': type === 'text/plain' ? 'text/plain; charset=utf-8' : type,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
      'X-Content-Type-Options': 'nosniff',
      ...(script ? { 'Cache-Control': 'no-store' } : { 'Cache-Control': 'private, no-cache', ETag: etag }),
    };
    if (type !== 'application/pdf') headers['Content-Security-Policy'] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
    const cl = data ? String(data.length) : r.headers.get('content-length');
    if (cl) headers['Content-Length'] = cl;
    res.writeHead(200, headers);
    return data ? res.end(data) : pipeBody(r, res);
  }

  if (p === '/api/events') {
    if (!s.eventSourceUrl) throw new HttpError(404, 'Pas de notifications en direct');
    // On répond tout de suite et on envoie un battement régulier : derrière un proxy, une réponse
    // qui tarde ou un flux silencieux est coupé au bout d'une minute (erreurs 504). C'est un événement, que la page voit : s'il
    // manque (appareil sorti de veille, réseau changé), elle sait que son flux n'est plus bon.
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    const pulse = () => res.write('event: harfang\ndata: {}\n\n');
    res.write('retry: 5000\n');
    pulse();
    log('debug', 'direct.ouvert', { utilisateur: req.user });
    const beat = setInterval(pulse, 20000);
    const ac = new AbortController();
    live.add(res);
    res.on('close', () => { clearInterval(beat); live.delete(res); ac.abort(); });
    const target = s.eventSourceUrl.replace('{types}', '*').replace('{closeafter}', 'no').replace('{ping}', '30');
    let quiet = null;
    try {
      if (imap) await imap.events(...creds, res, ac.signal);
      else {
        const r = await upstream(target, { headers: { Authorization: auth.a, Accept: 'text/event-stream' } }, { ms: 100e3, gone: res }); // certains ne répondent qu'à leur premier battement
        if (!r.ok || !r.body) throw new Error('flux refusé (' + r.status + ')');
        // Le serveur de courriel bat aussi, toutes les trente secondes. S'il se tait longtemps après avoir battu, ce flux est mort.
        const reader = r.body.getReader();
        let pings = false;
        const heard = () => { clearTimeout(quiet); quiet = setTimeout(() => { if (pings) reader.cancel().catch(() => {}); else heard(); }, 100e3); };
        heard();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          pings ||= /^event: ?ping/m.test(Buffer.from(value).toString('latin1'));
          heard();
          res.write(value);
        }
      }
    } catch (e) {
      if (!ac.signal.aborted) log('warn', 'direct.interrompu', { utilisateur: req.user, raison: e.cause?.code || e.message });
    }
    clearTimeout(quiet);
    clearInterval(beat);
    // Le navigateur se reconnectera de lui-même ; on lui demande d'attendre un peu.
    if (!res.writableEnded) res.end('retry: 15000\n\n');
    return undefined;
  }

  throw new HttpError(404, 'Introuvable');
}

// ---------- mode comptes locaux ----------
// Connexion à Harfang, comptes de courriel de chaque personne, administration : voir lib/local.js.
const { storeTrouble } = LOCAL ? await import('./lib/store.js') : { storeTrouble: () => '' };
// Sans ses données, Harfang ne peut pas démarrer : il le dit en une ligne, plutôt que par une trace illisible.
function cannotStart(e) {
  const why = storeTrouble(e), hint = /inscriptible/.test(why) ? ` : vérifiez que l’utilisateur du conteneur (uid ${process.getuid?.() ?? '?'}) peut écrire dans ${DATA_DIR}`
    : /abîmée/.test(why) ? ` : remettez une sauvegarde à la place de ${path.join(DATA_DIR, 'harfang.db')} (voir ${path.join(DATA_DIR, 'sauvegardes')})` : /plein/.test(why) ? ' : libérez de la place' : '';
  log('error', 'demarrage.impossible', { raison: why ? why + hint : e.stack || e.message });
  process.exit(1);
}
const localModule = LOCAL ? await import('./lib/local.js') : null;
const makeLocal = (deps) => { try { return localModule.createLocal(deps); } catch (e) { return cannotStart(e); } };
const local = LOCAL ? makeLocal({ HttpError, log, mask, json, readJson, readBody, cookies, seal, unseal, closeToken, cookieHeader, clientIp, ipKey, takeTry, device, samePerson, renewable, devices, deviceApi, versions,
  handleMail, handleFeeds, book, tasks, feeds, relay, bimi, translator, spell, assistant, fileLinks, rules, sweeps, once, toolsOf, signInAlert, unseen: holds.unseen, jmapSession, imapFor, DATA_DIR, VERSION, BUILD, KEY, COOKIE, DAY, FORGET, recentIssues, recentPushes, speed }) : null;
const store = local?.store ?? null;

if (!LOCAL) (await import('./lib/backup.js')).createBackup({ dataDir: DATA_DIR, store: null, log });

// Les textes de l'interface voyagent comprimés : trois fois moins à recevoir après chaque mise à jour. Chacun l'est une fois.
// (Les réponses de l'API ne le sont pas : leur contenu vient en partie d'inconnus.)
const TEXT = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest', '.txt']);
const packed = new Map(); // fichier, date, méthode → octets
function pack(req, file, data, headers) {
  const how = /\bbr\b/.test(req.headers['accept-encoding'] || '') ? 'br' : /\bgzip\b/.test(req.headers['accept-encoding'] || '') ? 'gzip' : '';
  headers.Vary = 'Accept-Encoding';
  if (!how || data.length < 1000) return data;
  const key = [how, file, data.length, fs.statSync(file).mtimeMs].join();
  if (!packed.has(key)) {
    if (packed.size > 400) packed.clear();
    packed.set(key, how === 'br' ? zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 } }) : zlib.gzipSync(data));
  }
  headers['Content-Encoding'] = how;
  return packed.get(key);
}
function serveStatic(req, res, url) {
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'Requête invalide'); }
  const versioned = p.startsWith('/v/');
  if (versioned) p = p.replace(/^\/v\/[^/]+/, '');
  if (versioned && p === '/tout.json') { res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Length': Buffer.byteLength(WHOLE) }); return res.end(req.method === 'HEAD' ? undefined : WHOLE); }
  if (p === '/' || !path.extname(p)) p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) throw new HttpError(403, 'Refusé');
  let data;
  try { data = fs.readFileSync(file); } catch { throw new HttpError(404, 'Introuvable'); }
  const headers = {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (p === '/index.html') {
    data = Buffer.from(data.toString('utf8').replaceAll('{{BUILD}}', BUILD).replace('{{MODULES}}', MODULES));
    headers['Cache-Control'] = 'no-store';
    headers['Content-Security-Policy'] = CSP;
    headers['X-Frame-Options'] = 'DENY';
    headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';
  }
  if (TEXT.has(path.extname(file))) data = pack(req, file, data, headers);
  headers['Content-Length'] = data.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : data);
}

// Le travailleur de service, précédé des deux modules dont il se sert : bien des navigateurs ne savent pas lui en faire charger.
const bare = (file) => fs.readFileSync(path.join(PUBLIC, file), 'utf8').replace(/^import .*$/gm, '').replace(/^export (?=const |let |function |async )/gm, '');
const worker = () => `// ${BUILD}\n` + ['parts.js', 'notice.js', 'sw.js'].map(bare).join('\n'); // chaque version refait sa copie de la page hors ligne
// Le chemin tel que le journal le montre : sans le jeton d'un lien de fichier, ni le numéro d'une pièce.
const shownPath = (p) => String(p ?? '').replace(/^\/api\/blob\/.*/, '/api/blob/…').replace(/^\/(f|api\/liens)\/[A-Za-z0-9_-]{32}/, '/$1/…');
const asked = new Set(); // demandes en cours
const live = new Set();  // … dont les flux en direct, qui ne finissent jamais d'eux-mêmes
const server = http.createServer(async (req, res) => {
  const started = Date.now();
  let url;
  asked.add(res);
  res.on('close', () => asked.delete(res));
  if (stopping) res.setHeader('Connection', 'close');
  // En-têtes de sécurité communs à toutes les réponses.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-DNS-Prefetch-Control', 'off'); // les liens d'un courriel ne font rien demander d'avance
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.on('finish', () => {
    if (!url || url.pathname === '/healthz') return;
    const api = url.pathname.startsWith('/api/'), chemin = shownPath(url.pathname);
    // Chaque appel d'API en mode débogage ; les erreurs du serveur à tous les niveaux.
    if (res.statusCode >= 500) log('error', 'http', { methode: req.method, chemin, statut: res.statusCode, ms: Date.now() - started, utilisateur: req.user });
    else if (api || res.statusCode >= 400) log('debug', 'http', { methode: req.method, chemin, statut: res.statusCode, ms: Date.now() - started, utilisateur: req.user, jmap: req.detail });
  });
  try {
    url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    // La page d'un fichier envoyé en lien, ouverte par qui l'a reçu : publique.
    if (url.pathname.startsWith('/f/')) return fileLinks.servePublic(req, res, url);
    // Le travailleur de service est servi sans extension : certains proxys gardent les « .js » en cache
    // pendant des heures, ce qui empêcherait ses mises à jour d'arriver.
    if (url.pathname === '/sw') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'Service-Worker-Allowed': '/' });
      return res.end(worker());
    }
    // Un partage (Android) arrivé avant que le travailleur de service soit en place : il n'est pas gardé ; la page le dit.
    if (url.pathname === '/partage') { req.resume(); res.writeHead(303, { Location: req.method === 'POST' ? '/?partage=0' : '/' }); return res.end(); }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Méthode refusée');
    return serveStatic(req, res, url);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    // Une panne de la base ou du disque se dit clairement : la personne peut alors prévenir qui s'en occupe.
    const trouble = e instanceof HttpError ? '' : storeTrouble(e);
    if (trouble) { log('error', 'base', { chemin: shownPath(url?.pathname), raison: e.message }); return json(res, 507, { error: trouble }); }
    // Trop de mots de passe à vérifier à la fois (voir lib/store.js) : une réponse claire, rien au journal.
    if (e.busy) return json(res, 503, { error: e.message }, { 'Retry-After': '5' });
    const status = e.status || 500;
    if (!(e instanceof HttpError)) log('error', 'erreur-interne', { chemin: shownPath(url?.pathname), raison: e.stack || e.message });
    else if (status >= 500) log('warn', 'amont', { chemin: shownPath(url?.pathname), statut: status, raison: e.message });
    const headers = status === 401 ? { 'Set-Cookie': cookieHeader(req, '', 0) } : {};
    json(res, status, { error: e instanceof HttpError ? e.message : 'Erreur interne' }, headers);
  }
});
server.requestTimeout = SLOW;
server.headersTimeout = 30000;
server.listen(PORT, () => {
  log('info', 'demarrage', { version: VERSION, port: PORT, mode: LOCAL ? 'comptes-locaux' : imap ? 'imap' : 'jmap', serveur: LOCAL ? `${store.userCount()} personne(s)` : imap ? imap.describe() : JMAP_URL, donnees: DATA_DIR, journal: Object.keys(LEVELS)[LOG_LEVEL] });
  if (LOCAL && store.userCount() === 0) log('info', 'configuration', { raison: 'aucun compte : la première personne à ouvrir Harfang créera le compte administrateur' });
  if (JMAP_URL && IMAP_HOST) log('warn', 'configuration', { raison: 'JMAP_URL et IMAP_HOST sont définis tous les deux : JMAP est utilisé' });
  if (TLS_INSECURE) log('warn', 'configuration', { raison: 'le certificat du serveur de courriel n’est pas vérifié (MAIL_TLS_INSECURE)' });
  versions.start();
});
// Une erreur imprévue est notée ; elle ne doit pas faire tomber le service.
process.on('unhandledRejection', (e) => log('error', 'rejet-non-gere', { raison: e?.stack || String(e) }));
process.on('uncaughtException', (e) => log('error', 'exception', { raison: e?.stack || String(e) }));
// Arrêt (mise à jour du conteneur) : les envois en cours vont jusqu'au bout, et les autres demandes ont quelques secondes.
// Docker laisse dix secondes, ou « stop_grace_period » ; un second signal n'attend pas.
let stopping = false;
async function stop(signal) {
  if (stopping) process.exit(1);
  stopping = true;
  log('info', 'arret', { signal, ...(sends.size ? { envois: sends.size } : {}) });
  server.close();
  holds.flush(); // ceux qu'on pouvait encore annuler partent maintenant
  devices.flush();
  speed.save();
  for (const res of live) res.end('retry: 5000\n\n');
  // La mémoire des comptes IMAP (voir lib/memoire.js) : écrite avant de partir, quelques secondes au plus.
  await Promise.race([Promise.all([imap, ...imapPool.values()].filter(Boolean).map((b) => b.flush())).catch(() => {}), new Promise((resolve) => setTimeout(resolve, 8000))]);
  const t0 = Date.now(), left = () => [...asked].filter((res) => !live.has(res)).length;
  while ((sends.size && Date.now() - t0 < 25e3) || (left() && Date.now() - t0 < 5e3)) await new Promise((resolve) => setTimeout(resolve, 40));
  process.exit(0);
}
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { stop(sig); });
