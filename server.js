// Harfang — sert l'interface et relaie ses demandes au serveur de courriel : en JMAP tel quel
// (Stalwart, Fastmail, Cyrus…), ou traduites en IMAP/SMTP pour les autres (voir lib/imap.js).
// Le navigateur ne voit jamais le mot de passe après la connexion : il vit, chiffré,
// dans un témoin HttpOnly que seul ce serveur sait ouvrir.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const JMAP_URL = (process.env.JMAP_URL || process.env.STALWART_URL || '').trim().replace(/\/+$/, '');
// Une adresse sans chemin désigne le serveur (on y cherche /.well-known/jmap) ; avec un chemin, c'est
// directement la ressource de session (https://api.fastmail.com/jmap/session, par exemple).
const IMAP_HOST = (process.env.IMAP_HOST || '').trim();
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const COOKIE = 'harfang';
const DAY = 86400e3;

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
    fs.mkdirSync(DATA_DIR, { recursive: true });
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
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const o = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    return o.exp > Date.now() ? o : null;
  } catch {
    return null;
  }
}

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
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > limit) { reject(new HttpError(413, 'Requête trop volumineuse')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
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
const isHttps = (req) => (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
function cookieHeader(req, value, maxAgeSec) {
  let c = `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict`;
  if (isHttps(req)) c += '; Secure';
  if (maxAgeSec != null) c += `; Max-Age=${maxAgeSec}`;
  return c;
}
const clientIp = (req) => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';

// ---------- session JMAP ----------
const sessions = new Map(); // empreinte de l'autorisation → { at, s }
// Certains serveurs annoncent leurs adresses avec un nom interne : on ramène à l'adresse configurée
// celles qui partagent l'origine de l'API, et on laisse intactes celles servies ailleurs (téléchargements
// de Fastmail, par exemple).
const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };
const rebaser = (apiUrl, origin) => { const o = originOf(apiUrl); return (u) => (!o || originOf(u) === o || !originOf(u) ? origin + String(u).replace(/^https?:\/\/[^/]+/i, '') : String(u)); };

async function jmapSession(authz, fresh = false, base = JMAP_URL) {
  const k = crypto.createHash('sha256').update(authz + '\0' + base).digest('hex');
  const sessionUrl = new URL(base).pathname.length > 1 ? base : base + '/.well-known/jmap';
  const hit = sessions.get(k);
  if (hit && !fresh && Date.now() - hit.at < 5 * 60e3) return hit.s;
  let r;
  try {
    r = await fetch(sessionUrl, {
      headers: { Authorization: authz, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw new HttpError(502, 'Serveur de courriel injoignable : ' + (e.cause?.code || e.cause?.message || e.message));
  }
  if (r.status === 401 || r.status === 403) { sessions.delete(k); throw new HttpError(401, 'Identifiants refusés'); }
  if (!r.ok) throw new HttpError(502, 'Le serveur de courriel a répondu ' + r.status);
  const raw = await r.json().catch(() => null);
  const accountId = raw?.primaryAccounts?.['urn:ietf:params:jmap:mail'];
  if (!raw?.apiUrl || !accountId) throw new HttpError(502, 'Réponse JMAP inattendue (pas de compte courriel)');
  const rebase = rebaser(raw.apiUrl, new URL(base).origin);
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
    // Durée maximale d'un envoi différé (secondes) : zéro si le serveur ne sait pas retenir un message.
    maxDelayedSend: Number(raw.capabilities?.['urn:ietf:params:jmap:submission']?.maxDelayedSend ?? raw.accounts?.[accountId]?.accountCapabilities?.['urn:ietf:params:jmap:submission']?.maxDelayedSend) || 0,
    caps: Object.keys(raw.capabilities || {}),
    vapidKey: raw.capabilities?.['urn:ietf:params:jmap:webpush-vapid']?.applicationServerKey || '',
  };
  sessions.set(k, { at: Date.now(), s });
  if (sessions.size > 500) sessions.delete(sessions.keys().next().value);
  return s;
}
const publicSession = (s, user) => ({
  username: user, accountId: s.accountId, accountName: s.accountName, backend: s.backend || 'jmap',
  maxSizeUpload: s.maxSizeUpload, canSubmit: s.canSubmit, maxDelayedSend: s.maxDelayedSend || 0, caps: s.caps, vapidKey: s.vapidKey, push: !!s.eventSourceUrl, version: VERSION, build: BUILD,
});

// ---------- mode IMAP/SMTP ----------
// Chargé seulement si IMAP_HOST est défini : le mode JMAP ne dépend d'aucune bibliothèque.
// Trois modes : un serveur JMAP fixé (JMAP_URL), un serveur IMAP fixé (IMAP_HOST), ou — si aucun n'est
// défini — des comptes locaux : chaque personne se connecte à Harfang et y rattache ses comptes de courriel.
const LOCAL = !JMAP_URL && !IMAP_HOST;
const CONFIGURED = true;
const imapLib = IMAP_HOST && !JMAP_URL || LOCAL ? await import('./lib/imap.js') : null;
const newImap = (env) => imapLib.createImapBackend({ env, log, mask, HttpError, dataDir: DATA_DIR, version: VERSION });
const imap = IMAP_HOST && !JMAP_URL ? newImap(process.env) : null;
const store = LOCAL ? (await import('./lib/store.js')).openStore(DATA_DIR) : null;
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
const fails = new Map();
function checkRate(ip) {
  const f = fails.get(ip);
  if (f && f.n >= 8 && Date.now() < f.until) throw new HttpError(429, 'Trop de tentatives. Réessayez dans quelques minutes.');
  if (f && Date.now() >= f.until) fails.delete(ip);
}
function noteFail(ip) {
  const f = fails.get(ip) || { n: 0, until: 0 };
  f.n += 1; f.until = Date.now() + 10 * 60e3;
  fails.set(ip, f);
  if (fails.size > 5000) fails.clear();
}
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
  if (!o) throw new HttpError(401, 'Session expirée');
  return o;
}
function upstreamFailed(r) {
  if (r.status === 401) throw new HttpError(401, 'Session expirée');
}
function pipeBody(r, res) {
  if (!r.body) return res.end();
  const s = Readable.fromWeb(r.body);
  s.on('error', () => res.destroy());
  s.pipe(res);
}

async function handleApi(req, res, url) {
  const p = url.pathname;
  if (p === '/api/about') return json(res, 200, { version: VERSION, build: BUILD, configured: CONFIGURED, backend: imap ? 'imap' : 'jmap', ...(LOCAL ? { mode: 'local', setup: store.userCount() === 0 } : {}) });
  // Protection contre les requêtes forgées depuis un autre site : en-tête maison obligatoire pour toute
  // écriture, et refus de tout appel que le navigateur signale comme venant d'ailleurs.
  if (req.method !== 'GET' && req.headers['x-harfang'] !== '1') throw new HttpError(403, 'Requête refusée');
  // Seule exception : le retour d'un fournisseur OAuth, une simple redirection qui ne lit ni n'écrit rien.
  if (req.headers['sec-fetch-site'] === 'cross-site' && !(p === '/api/oauth/callback' && req.method === 'GET')) throw new HttpError(403, 'Requête refusée');
  if (LOCAL) return handleLocal(req, res, url);

  if (p === '/api/login' && req.method === 'POST') {
    const ip = clientIp(req);
    const b = await readJson(req, 1e4);
    const user = String(b.username || '').trim().slice(0, 320);
    const pass = String(b.password || '').slice(0, 1024);
    if (!user || !pass) throw new HttpError(400, 'Nom d’utilisateur et mot de passe requis');
    // Deux compteurs : par adresse IP et par compte visé (l'adresse IP peut être usurpée derrière un proxy).
    const who = 'u:' + user.toLowerCase();
    try { checkRate(ip); checkRate(who); } catch (e) { log('warn', 'connexion.bloquee', { utilisateur: mask(user), ip }); throw e; }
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
      if (e.status === 401) { noteFail(ip); noteFail(who); }
      log(e.status === 401 ? 'warn' : 'error', 'connexion.echec', { utilisateur: mask(user), ip, raison: e.message });
      throw e;
    }
    fails.delete(ip); fails.delete(who);
    log('info', 'connexion.ok', { utilisateur: mask(name), ip, duree: b.remember ? '30j' : 'session', ...(authz.startsWith('Bearer') ? { par: 'jeton' } : {}) });
    const days = b.remember ? 30 : 1;
    const token = seal({ u: name, a: authz, exp: Date.now() + days * DAY });
    return json(res, 200, publicSession(s, name), { 'Set-Cookie': cookieHeader(req, token, b.remember ? days * 86400 : null) });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    log('info', 'deconnexion', { ip: clientIp(req) });
    // En mode IMAP, la connexion au serveur de courriel et l'index en mémoire sont rendus tout de suite.
    const old = imap && unseal(cookies(req)[COOKIE] || '');
    if (old) imap.forget(...credsOf(old.a));
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0) });
  }

  const auth = authOf(req);
  req.user = mask(auth.u);
  const creds = imap ? credsOf(auth.a) : null;
  const s = imap ? await imap.session(...creds) : await jmapSession(auth.a);
  return handleMail(req, res, url, p, { auth, creds, s, imap, userKey: auth.u });
}

// Les appels qui touchent au courriel, pour un compte donné (ctx) : celui du mode à serveur fixé, ou l'un
// des comptes de la personne en mode comptes locaux.
async function handleMail(req, res, url, p, ctx) {
  const { auth, creds, s, imap, userKey } = ctx;
  if (p === '/api/session') return json(res, 200, publicSession(s, auth.u));

  // Journal de diagnostic : l'interface y note l'état des notifications (jamais de contenu de courriel),
  // pour qu'on puisse comprendre un problème en lisant les journaux du conteneur.
  if (p === '/api/log' && req.method === 'POST') {
    const b = await readJson(req, 4000);
    const clean = (v, n) => String(v ?? '').replace(/[^\p{L}\p{N} .,:;()\/=+_'’-]/gu, '?').slice(0, n);
    const hour = Math.floor(Date.now() / 3600e3), k = userKey + hour;
    diagCount.set(k, (diagCount.get(k) || 0) + 1);
    if (diagCount.size > 2000) diagCount.clear();
    if (diagCount.get(k) <= 200) log(b.level === 'error' ? 'warn' : 'info', 'client.' + (clean(b.event, 40) || 'note'), { utilisateur: mask(auth.u), detail: clean(b.detail, 400) });
    return json(res, 200, { ok: true });
  }

  // Réglages qui suivent l'utilisateur d'un appareil à l'autre (signatures, modèles, favoris…).
  if (p === '/api/prefs') {
    const file = path.join(DATA_DIR, 'prefs', crypto.createHash('sha256').update(userKey.trim().toLowerCase()).digest('hex') + '.json');
    if (req.method === 'GET') {
      let data = null;
      try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
      return json(res, 200, { prefs: data });
    }
    if (req.method === 'PUT') {
      const body = await readJson(req, 400e3);
      if (Array.isArray(body)) throw new HttpError(400, 'Réglages invalides');
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file + '.tmp', JSON.stringify(body), { mode: 0o600 });
        fs.renameSync(file + '.tmp', file);
      } catch (e) { log('error', 'reglages.ecriture', { raison: e.code || e.message }); throw new HttpError(507, 'Impossible d’enregistrer les réglages sur le serveur'); }
      return json(res, 200, { ok: true });
    }
  }

  if (p === '/api/jmap' && req.method === 'POST') {
    if (imap) {
      const b = await readJson(req, 20e6);
      if (LOG_LEVEL >= LEVELS.debug) try { req.detail = b.methodCalls.map((c) => c[0]).join(','); } catch {}
      return json(res, 200, await imap.jmap(...creds, b));
    }
    const body = await readBody(req, 20e6);
    // En mode débogage, on note le nom des méthodes JMAP appelées (jamais leurs arguments).
    if (LOG_LEVEL >= LEVELS.debug && body.length < 300e3) {
      try { req.detail = JSON.parse(body.toString('utf8')).methodCalls.map((c) => c[0]).join(','); } catch {}
    }
    const r = await fetch(s.apiUrl, {
      method: 'POST', body,
      headers: { Authorization: auth.a, 'Content-Type': 'application/json', Accept: 'application/json' },
    });
    upstreamFailed(r);
    if (!r.ok) log('warn', 'jmap.refus', { utilisateur: req.user, statut: r.status });
    res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return pipeBody(r, res);
  }

  if (p === '/api/upload' && req.method === 'POST') {
    const len = Number(req.headers['content-length'] || 0);
    if (len > s.maxSizeUpload) throw new HttpError(413, 'Fichier trop volumineux');
    if (imap) return json(res, 201, imap.upload(...creds, await readBody(req, s.maxSizeUpload), String(req.headers['content-type'] || 'application/octet-stream').slice(0, 200)));
    const r = await fetch(s.uploadUrl.replace('{accountId}', encodeURIComponent(s.accountId)), {
      method: 'POST', body: Readable.toWeb(req), duplex: 'half',
      headers: { Authorization: auth.a, 'Content-Type': req.headers['content-type'] || 'application/octet-stream' },
    });
    upstreamFailed(r);
    res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return pipeBody(r, res);
  }

  if (p.startsWith('/api/blob/')) {
    let parts;
    try { parts = p.slice('/api/blob/'.length).split('/').map(decodeURIComponent); } catch { throw new HttpError(400, 'Requête invalide'); }
    const [blobId, rawName = 'fichier'] = parts;
    const name = rawName.replace(/[\r\n"\\/]/g, '_') || 'fichier';
    const asked = url.searchParams.get('type') || '';
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(asked) ? asked.toLowerCase() : 'application/octet-stream';
    let r = null, data = null;
    if (imap) data = await imap.blob(...creds, blobId);
    else {
      const target = s.downloadUrl
        .replace('{accountId}', encodeURIComponent(s.accountId)).replace('{blobId}', encodeURIComponent(blobId))
        .replace('{name}', encodeURIComponent(name)).replace('{type}', encodeURIComponent(type));
      r = await fetch(target, { headers: { Authorization: auth.a } });
      upstreamFailed(r);
      if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, 'Pièce introuvable');
    }
    // Jamais de HTML ni de script servi depuis notre origine : tout ce qui n'est pas
    // une image ou un PDF est proposé en téléchargement, et isolé par une CSP.
    const inline = !url.searchParams.has('dl') && /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|text\/plain)$/.test(type);
    const headers = {
      'Content-Type': type === 'text/plain' ? 'text/plain; charset=utf-8' : type,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=86400, immutable',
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
    // qui tarde ou un flux silencieux est coupé au bout d'une minute (erreurs 504).
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    res.write('retry: 15000\n: ok\n\n');
    log('debug', 'direct.ouvert', { utilisateur: req.user });
    const beat = setInterval(() => res.write(': .\n\n'), 20000);
    const ac = new AbortController();
    res.on('close', () => { clearInterval(beat); ac.abort(); });
    const target = s.eventSourceUrl.replace('{types}', '*').replace('{closeafter}', 'no').replace('{ping}', '30');
    try {
      if (imap) await imap.events(...creds, res, ac.signal);
      else {
        const r = await fetch(target, { headers: { Authorization: auth.a, Accept: 'text/event-stream' }, signal: ac.signal });
        if (!r.ok || !r.body) throw new Error('flux refusé (' + r.status + ')');
        for await (const chunk of r.body) res.write(chunk);
      }
    } catch (e) {
      if (!ac.signal.aborted) log('warn', 'direct.interrompu', { utilisateur: req.user, raison: e.cause?.code || e.message });
    }
    clearInterval(beat);
    // Le navigateur se reconnectera de lui-même ; on lui demande d'attendre un peu.
    if (!res.writableEnded) res.end('retry: 30000\n\n');
    return undefined;
  }

  throw new HttpError(404, 'Introuvable');
}

// ---------- mode comptes locaux ----------
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
function localAuth(req) {
  const o = unseal(cookies(req)[COOKIE] || '');
  const st = o?.uid && store.epochOf(o.uid);
  if (!st || st.disabled || st.epoch !== o.ep) throw new HttpError(401, 'Session expirée');
  return { uid: o.uid, dk: Buffer.from(o.dk, 'base64'), exp: o.exp, remember: !!o.r };
}
const localCookie = (req, uid, dk, ep, remember) => {
  const days = remember ? 30 : 1;
  return cookieHeader(req, seal({ uid, dk: dk.toString('base64'), ep, r: remember ? 1 : 0, exp: Date.now() + days * DAY }), remember ? days * 86400 : null);
};
const pubAccount = ({ config, sealed, ...a }) => ({ ...a, oauth: config.oauth || '', ...(a.kind === 'imap' ? { cardUrl: config.cardUrl || '', calUrl: config.calUrl || '', imapHost: config.imapHost, imapPort: config.imapPort, smtpHost: config.smtpHost, smtpPort: config.smtpPort } : { url: config.url }) });
const HOST = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;
const portOf = (v, d) => { const n = Number(v) || d; if (!Number.isInteger(n) || n < 1 || n > 65535) throw new HttpError(400, 'Port invalide'); return n; };
const secOf = (v) => (['tls', 'starttls', 'none'].includes(v) ? v : '');
// Vérifie la saisie d'un compte de courriel et en tire la configuration à garder (sans le mot de passe).
function accountConfig(b) {
  const username = String(b.username || '').trim().slice(0, 320);
  if (!username) throw new HttpError(400, 'Nom d’utilisateur du compte de courriel requis');
  const name = String(b.name || '').trim().slice(0, 200), email = String(b.email || (username.includes('@') ? username : '')).trim().slice(0, 320);
  if (b.kind === 'jmap') {
    let u;
    // Un simple nom de serveur suffit : on suppose une adresse sécurisée.
    const typed = String(b.url || '').trim();
    try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : 'https://' + typed); } catch { throw new HttpError(400, 'Adresse du serveur JMAP invalide'); }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new HttpError(400, 'Adresse du serveur JMAP invalide');
    return { kind: 'jmap', config: { url: u.href.replace(/[?#].*$/, '').replace(/\/+$/, ''), username, name, email } };
  }
  if (b.kind === 'imap') {
    const imapHost = String(b.imapHost || '').trim(), smtpHost = String(b.smtpHost || '').trim() || imapHost;
    if (!HOST.test(imapHost) || !HOST.test(smtpHost)) throw new HttpError(400, 'Nom de serveur invalide');
    // Adresses facultatives des contacts (CardDAV) et de l'agenda (CalDAV) du même fournisseur.
    const dav = (v) => { const t = String(v || '').trim(); if (!t) return ''; let u; try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : 'https://' + t); } catch { throw new HttpError(400, 'Adresse de contacts ou d’agenda invalide'); } if (!/^https?:$/.test(u.protocol) || u.username) throw new HttpError(400, 'Adresse de contacts ou d’agenda invalide'); return u.href; };
    return { kind: 'imap', config: { imapHost, imapPort: portOf(b.imapPort, 993), imapSecurity: secOf(b.imapSecurity), smtpHost, smtpPort: portOf(b.smtpPort, 587), smtpSecurity: secOf(b.smtpSecurity), username, name, email, cardUrl: dav(b.cardUrl), calUrl: dav(b.calUrl) } };
  }
  throw new HttpError(400, 'Type de compte inconnu');
}
// Ouvre le compte de courriel : renvoie de quoi servir ses appels. « probe » force une vraie vérification.
async function openAccount(acc, secret, probe = false, save = null) {
  const c = acc.config;
  if (acc.kind === 'imap') {
    let pass = secret;
    if (c.oauth) { const token = await oauthAccess(c, secret, save); pass = OAUTH[c.oauth]?.plain ? token : { oauth: c.oauth + ':' + c.username, token }; }
    const backend = imapFor(c), creds = [c.username, pass];
    const s = probe ? await backend.login(...creds) : await backend.session(...creds);
    return { auth: { a: '', u: c.email || c.username }, creds, s, imap: backend };
  }
  const basic = 'Basic ' + b64(c.username + ':' + secret);
  let authz = c.scheme === 'bearer' ? 'Bearer ' + secret : basic, s;
  const attempt = async () => {
    try { return await jmapSession(authz, probe, c.url); } catch (e) {
      if (!probe || e.status !== 401 || c.scheme === 'bearer' || !/^[\x21-\x7e]+$/.test(secret)) throw e;
      authz = 'Bearer ' + secret; const out = await jmapSession(authz, true, c.url); c.scheme = 'bearer'; return out;
    }
  };
  try { s = await attempt(); } catch (e) {
    // Adresse saisie en « http:// » alors que le serveur n'écoute qu'en HTTPS : il redirige, et le mot de
    // passe n'est pas retransmis lors d'une redirection. On réessaie directement en HTTPS.
    if (!probe || !/^http:/i.test(c.url) || e.status === 401) throw e;
    const plain = c.url;
    c.url = c.url.replace(/^http:/i, 'https:'); authz = basic;
    try { s = await attempt(); } catch { c.url = plain; throw e; }
  }
  return { auth: { a: authz, u: c.email || s.username || c.username }, creds: null, s, imap: null };
}
const REFUSED = 'Ce compte de courriel refuse la connexion : vérifiez son mot de passe.';
// ---------- connexion OAuth (Microsoft, Google) ----------
// Ces fournisseurs n'acceptent plus de mot de passe : la personne s'identifie chez eux, qui remettent à
// Harfang un jeton. Il faut pour cela enregistrer Harfang comme application chez le fournisseur
// (identifiant dans les variables d'environnement) et indiquer l'adresse publique de Harfang.
const PUBLIC_URL = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
const OAUTH = {};
if (LOCAL && PUBLIC_URL) {
  const e = process.env;
  if (e.OAUTH_MICROSOFT_CLIENT_ID) OAUTH.microsoft = { label: 'Outlook.com, Hotmail, Microsoft 365', clientId: e.OAUTH_MICROSOFT_CLIENT_ID, secret: e.OAUTH_MICROSOFT_CLIENT_SECRET || '',
    auth: `https://login.microsoftonline.com/${e.OAUTH_MICROSOFT_TENANT || 'common'}/oauth2/v2.0/authorize`, token: `https://login.microsoftonline.com/${e.OAUTH_MICROSOFT_TENANT || 'common'}/oauth2/v2.0/token`,
    scope: 'offline_access openid email https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send', imapHost: 'outlook.office365.com', smtpHost: 'smtp.office365.com' };
  if (e.OAUTH_GOOGLE_CLIENT_ID) OAUTH.google = { label: 'Gmail (connexion Google)', clientId: e.OAUTH_GOOGLE_CLIENT_ID, secret: e.OAUTH_GOOGLE_CLIENT_SECRET || '',
    auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'https://mail.google.com/ openid email', extra: { access_type: 'offline', prompt: 'consent' }, imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com' };
  // Fournisseur d'essai, pour les contrôles automatiques seulement.
  if (e.OAUTH_TEST_AUTH) OAUTH.essai = { label: 'Fournisseur d’essai', clientId: 'harfang-essai', secret: '', auth: e.OAUTH_TEST_AUTH, token: e.OAUTH_TEST_TOKEN, scope: 'openid email', imapHost: '127.0.0.1', imapPort: Number(e.OAUTH_TEST_IMAP_PORT), imapSecurity: 'none', smtpHost: '127.0.0.1', smtpPort: Number(e.OAUTH_TEST_SMTP_PORT) || 587, smtpSecurity: 'none', plain: true };
}
const oauthPending = new Map(); // état → { uid, provider, verifier, title, color, exp }
const oauthTokens = new Map();  // fournisseur + compte → { token, exp }
async function oauthRequest(p, params) {
  let r;
  try { r = await fetch(p.token, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ client_id: p.clientId, ...(p.secret ? { client_secret: p.secret } : {}), ...params }) }); }
  catch (e) { throw new HttpError(502, 'Fournisseur de connexion injoignable : ' + (e.cause?.code || e.message)); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new HttpError(r.status === 400 || r.status === 401 ? 401 : 502, 'Le fournisseur a refusé la connexion' + (j.error_description || j.error ? ' : ' + String(j.error_description || j.error).split('\n')[0].slice(0, 200) : ''));
  return j;
}
// Jeton d'accès valable pour ce compte ; renouvelé au besoin. « save » reçoit un jeton de renouvellement remplacé.
async function oauthAccess(config, refresh, save) {
  const p = OAUTH[config.oauth];
  if (!p) throw new HttpError(503, 'Ce fournisseur de connexion n’est plus configuré sur ce Harfang');
  const k = config.oauth + '\0' + config.username, hit = oauthTokens.get(k);
  if (hit && hit.exp - Date.now() > 120e3 && hit.refresh === refresh) return hit.token;
  const j = await oauthRequest(p, { grant_type: 'refresh_token', refresh_token: refresh });
  if (j.refresh_token && j.refresh_token !== refresh) { try { await save?.(j.refresh_token); refresh = j.refresh_token; } catch {} }
  oauthTokens.set(k, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, refresh });
  return j.access_token;
}
// Validation en deux étapes : codes à 6 chiffres qui changent toutes les 30 secondes (RFC 6238).
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32 = (buf) => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
function totpAt(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', secret).update(msg).digest(), o = mac[19] & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const usedCodes = new Map(); // un code accepté ne peut pas resservir pendant sa fenêtre
function totpOk(uid, secret, code) {
  const c = String(code || '').replace(/\s/g, ''), now = Math.floor(Date.now() / 30000);
  if (!/^\d{6}$/.test(c) || usedCodes.get(uid + c) >= now - 1) return false;
  for (const d of [0, -1, 1]) if (crypto.timingSafeEqual(Buffer.from(totpAt(secret, now + d)), Buffer.from(c))) { usedCodes.set(uid + c, now + d); if (usedCodes.size > 5000) usedCodes.clear(); return true; }
  return false;
}
// Reprise des réglages gardés par l'ancien mode (un seul serveur) quand on y rattache le même compte.
function importLegacyPrefs(uid, acc) {
  try {
    const dir = path.join(DATA_DIR, 'prefs'), key = (k) => path.join(dir, crypto.createHash('sha256').update(k.trim().toLowerCase()).digest('hex') + '.json');
    const old = JSON.parse(fs.readFileSync(key(acc.username), 'utf8'));
    const mine = key(`local:${uid}:${acc.id}`), shared = key(`local:${uid}`);
    const write = (file, data) => { if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(data), { mode: 0o600 }); };
    const { signatures = {}, favs = [], ...rest } = old;
    write(mine, { signatures, favs }); write(shared, rest);
    log('info', 'reprise.reglages', { compte: mask(acc.username) });
  } catch {}
}

// ---------- notifications application fermée (comptes locaux) ----------
// Harfang prévient lui-même les appareils : pour chaque compte où la personne l'a demandé, il reste à
// l'écoute du serveur de courriel. Il lui faut pour cela une copie du mot de passe du compte, chiffrée
// avec une clé du serveur (et non celle de la personne) : c'est un choix fait compte par compte.
const pusher = LOCAL ? (await import('./lib/webpush.js')).createPusher({ dataDir: DATA_DIR, contact: process.env.PUSH_CONTACT || 'https://github.com/gharl77/harfang' }) : null;
const WATCH_KEY = crypto.createHmac('sha256', KEY).update('harfang/ecoute').digest();
function sealWatch(secret) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', WATCH_KEY, iv);
  const ct = Buffer.concat([c.update(secret, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}
function unsealWatch(blob) {
  try { const b = Buffer.from(blob), d = crypto.createDecipheriv('aes-256-gcm', WATCH_KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch { return null; }
}
// Seuls les services de notifications des navigateurs sont acceptés comme destination.
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/i;
const pushEndpointOk = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' && PUSH_HOSTS.test(x.hostname)) || (!!process.env.PUSH_TEST_ENDPOINT && u.startsWith(process.env.PUSH_TEST_ENDPOINT)); } catch { return false; } };
const mailCall = async (ctx, methodCalls) => {
  if (ctx.imap) return (await ctx.imap.jmap(...ctx.creds, { methodCalls })).methodResponses;
  const r = await fetch(ctx.s.apiUrl, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { Authorization: ctx.auth.a, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls }) });
  if (r.status === 401) throw new HttpError(401, 'Identifiants refusés');
  return (await r.json()).methodResponses;
};
const watchers = new Map(); // compte → { ac, sig }
async function runWatch(row, ac) {
  const secret = unsealWatch(row.watch), who = mask(row.config.username);
  if (!secret) return log('warn', 'ecoute.illisible', { compte: who });
  let lastAt = '', started = false, timer = null, wait = 5000, refusals = 0;
  const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); ac.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
  // Le plus récent message non lu de la boîte de réception : s'il a changé, on prévient les appareils.
  const check = async (ctx) => {
    const id = ctx.s.accountId;
    const boxes = await mailCall(ctx, [['Mailbox/get', { accountId: id, properties: ['role'] }, 'm']]);
    const inbox = boxes[0][1].list.find((b) => b.role === 'inbox');
    if (!inbox) return;
    const r = await mailCall(ctx, [
      ['Email/query', { accountId: id, filter: { operator: 'AND', conditions: [{ inMailbox: inbox.id }, { notKeyword: '$seen' }] }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 1 }, 'q'],
      ['Email/get', { accountId: id, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['from', 'subject', 'receivedAt'] }, 'e']]);
    const e = r[1]?.[1]?.list?.[0];
    // Nouveau seulement s'il est arrivé après le dernier vu : quand on lit le plus récent, celui d'avant
    // redevient « le plus récent non lu » sans être nouveau pour autant.
    const fresh = started && e && e.receivedAt > lastAt;
    if (!started) lastAt = e?.receivedAt || new Date().toISOString();
    started = true;
    if (!fresh) return;
    lastAt = e.receivedAt;
    const data = { harfang: 1, title: e.from?.[0]?.name || e.from?.[0]?.email || '', body: e.subject || '', tag: 'harfang-' + row.id, account: row.id, label: row.title };
    let sent = 0;
    for (const sub of store.subsOf(row.user_id)) { const out = await pusher.send(sub, data); if (out === 'gone') store.delSub(sub.endpoint); else if (out === 'ok') sent++; }
    log('info', 'ecoute.notification', { compte: who, appareils: sent });
  };
  // Messages reportés : ceux dont l'heure est arrivée reviennent dans la boîte de réception, non lus, et
  // l'appareil en est prévenu. Même convention que l'interface (dossier « Reportés », mot-clé daté).
  const wake = async (ctx) => {
    const id = ctx.s.accountId;
    const boxes = (await mailCall(ctx, [['Mailbox/get', { accountId: id, properties: ['name', 'role', 'parentId', 'totalEmails'] }, 'm']]))[0][1].list;
    const inbox = boxes.find((b) => b.role === 'inbox'), box = boxes.find((b) => !b.role && !b.parentId && /^(reportés|snoozed)$/i.test(b.name));
    // Rien à surveiller : on espace les vérifications (dix minutes) jusqu'à ce qu'un message soit reporté.
    idleTicks = box && box.totalEmails ? 0 : 9;
    if (!inbox || !box || !box.totalEmails) return;
    const r = await mailCall(ctx, [['Email/query', { accountId: id, filter: { inMailbox: box.id }, limit: 200 }, 'q'],
      ['Email/get', { accountId: id, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['keywords', 'subject', 'from'] }, 'e']]);
    const due = (r[1]?.[1]?.list || []).map((e) => ({ e, kw: Object.keys(e.keywords || {}).find((k) => k.startsWith('harfang-snooze-')) })).filter((x) => x.kw && Number(x.kw.slice(15)) * 1000 <= Date.now());
    if (!due.length) return;
    await mailCall(ctx, [['Email/set', { accountId: id, update: Object.fromEntries(due.map(({ e, kw }) => [e.id, { mailboxIds: { [inbox.id]: true }, 'keywords/$seen': null, ['keywords/' + kw]: null }])) }, 's']]);
    for (const { e } of due.slice(0, 3)) {
      const data = { harfang: 1, title: 'Rappel · Reminder', body: e.subject || '', tag: 'harfang-rappel-' + row.id, account: row.id, label: row.title };
      for (const sub of store.subsOf(row.user_id)) { const out = await pusher.send(sub, data); if (out === 'gone') store.delSub(sub.endpoint); }
    }
    log('info', 'ecoute.rappel', { compte: who, messages: due.length });
  };
  let waker = null, idleTicks = 0;
  while (!ac.signal.aborted) {
    try {
      const ctx = await openAccount({ kind: row.kind, config: row.config }, secret, !started, (next) => store.setWatch(row.user_id, row.id, sealWatch(next)));
      await check(ctx);
      // On rouvre le compte à chaque vérification : un jeton OAuth a pu être renouvelé entre-temps.
      const reopen = () => openAccount({ kind: row.kind, config: row.config }, unsealWatch(store.watched().find((x) => x.id === row.id)?.watch || row.watch) || secret);
      const changed = () => { clearTimeout(timer); timer = setTimeout(async () => { try { await check(await reopen()); } catch {} }, 1500); };
      wake(ctx).catch(() => {});
      clearInterval(waker);
      waker = setInterval(async () => { if (idleTicks > 0) { idleTicks--; return; } try { await wake(await reopen()); } catch {} }, 60000);
      log('debug', 'ecoute.ouverte', { compte: who });
      wait = 5000; refusals = 0;
      if (ctx.imap) await ctx.imap.events(...ctx.creds, { writableEnded: false, write: (x) => { if (String(x).includes('event: state')) changed(); } }, ac.signal);
      else {
        const r = await fetch(ctx.s.eventSourceUrl.replace('{types}', '*').replace('{closeafter}', 'no').replace('{ping}', '60'), { headers: { Authorization: ctx.auth.a, Accept: 'text/event-stream' }, signal: ac.signal });
        if (!r.ok || !r.body) throw new Error('flux refusé (' + r.status + ')');
        for await (const chunk of r.body) if (Buffer.from(chunk).toString().includes('event: state')) changed();
      }
    } catch (e) {
      if (ac.signal.aborted) break;
      // Certains serveurs refusent passagèrement (trop de connexions) : on ne renonce qu'au troisième refus de suite.
      if (e.status === 401 && ++refusals >= 3) { log('warn', 'ecoute.refusee', { compte: who }); store.setWatch(row.user_id, row.id, null); watchers.delete(row.id); break; }
      log('debug', 'ecoute.coupee', { compte: who, raison: e.message });
    }
    await sleep(wait); wait = Math.min(wait * 2, 5 * 60e3);
  }
  clearTimeout(timer); clearInterval(waker);
}
function syncWatchers() {
  if (!LOCAL) return;
  const rows = new Map(store.watched().map((r) => [r.id, r]));
  for (const [id, w] of watchers) { const r = rows.get(id); if (!r || Buffer.from(r.watch).toString('hex') !== w.sig) { w.ac.abort(); watchers.delete(id); } }
  for (const [id, r] of rows) if (!watchers.has(id)) { const ac = new AbortController(); watchers.set(id, { ac, sig: Buffer.from(r.watch).toString('hex') }); runWatch(r, ac).catch((e) => log('warn', 'ecoute.erreur', { raison: e.message })); }
}
if (LOCAL) setTimeout(syncWatchers, 2000);

// Redemander son mot de passe à une personne déjà connectée : mêmes garde-fous que la connexion.
async function confirmPassword(user, password) {
  const who = 'pw:' + user.id;
  checkRate(who);
  const hit = password ? await store.verify(user.name, String(password).slice(0, 256)) : null;
  if (!hit) { noteFail(who); throw new HttpError(403, 'Mot de passe actuel incorrect'); }
  fails.delete(who);
  return hit;
}
async function handleLocal(req, res, url) {
  const p = url.pathname, ip = clientIp(req);
  const fromStore = async (fn) => { try { return await fn(); } catch (e) { if (e.status && e.name !== 'HttpError' && !(e instanceof HttpError)) throw new HttpError(e.status, e.message); throw e; } };

  // Premier lancement : la première personne crée le compte administrateur.
  if (p === '/api/setup' && req.method === 'POST') {
    if (store.userCount() > 0) throw new HttpError(409, 'Harfang est déjà configuré');
    const b = await readJson(req, 1e4);
    const { user, dk } = await fromStore(() => store.createUser({ name: b.username, display: b.display, password: b.password, role: 'admin', onlyIfEmpty: true }));
    log('info', 'installation', { administrateur: mask(user.name), ip });
    return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, user.id, dk, 1, !!b.remember) });
  }
  if (p === '/api/login' && req.method === 'POST') {
    const b = await readJson(req, 1e4);
    const name = String(b.username || '').trim().slice(0, 64), who = 'u:' + name.toLowerCase();
    if (!name || !b.password) throw new HttpError(400, 'Nom d’utilisateur et mot de passe requis');
    try { checkRate(ip); checkRate(who); } catch (e) { log('warn', 'connexion.bloquee', { utilisateur: mask(name), ip }); throw e; }
    const hit = await store.verify(name, String(b.password).slice(0, 256));
    if (!hit) { noteFail(ip); noteFail(who); store.noteLogin(name, ip, false, 'mot de passe'); log('warn', 'connexion.echec', { utilisateur: mask(name), ip, raison: 'Identifiants refusés' }); throw new HttpError(401, 'Identifiants refusés'); }
    if (hit.user.totp) {
      // Mot de passe bon : il reste le code de l'application, ou un code de secours.
      if (!b.code) return json(res, 401, { error: 'Code de validation requis', totp: true });
      const secret = store.totpSecret(hit.user.id, hit.dk);
      if (!(secret && totpOk(hit.user.id, secret, b.code)) && !store.useRecovery(hit.user.id, b.code)) {
        noteFail(ip); noteFail(who); store.noteLogin(name, ip, false, 'code');
        log('warn', 'connexion.echec', { utilisateur: mask(name), ip, raison: 'Code de validation refusé' });
        return json(res, 401, { error: 'Code de validation refusé', totp: true });
      }
    }
    fails.delete(ip); fails.delete(who);
    store.seen(hit.user.id); store.noteLogin(hit.user.name, ip, true);
    log('info', 'connexion.ok', { utilisateur: mask(hit.user.name), ip, duree: b.remember ? '30j' : 'session' });
    return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, hit.user.id, hit.dk, hit.epoch, !!b.remember) });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    log('info', 'deconnexion', { ip });
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0) });
  }
  // Retour du fournisseur OAuth. Le témoin de session n'accompagne pas cette arrivée venue d'un autre site :
  // on renvoie donc vers l'interface, qui terminera elle-même l'opération, témoin en main.
  if (p === '/api/oauth/callback' && req.method === 'GET') {
    const q = new URLSearchParams();
    for (const k of ['state', 'code', 'error', 'error_description']) if (url.searchParams.get(k)) q.set('oauth_' + k, url.searchParams.get(k).slice(0, 4000));
    res.writeHead(302, { Location: '/?' + q, 'Cache-Control': 'no-store' });
    return res.end();
  }
  // Invitation : la personne invitée choisit elle-même son nom et son mot de passe.
  const inv = /^\/api\/invite\/([\w-]{20,80})$/.exec(p);
  if (inv) {
    checkRate(ip);
    const found = store.findInvite(inv[1]);
    if (!found) { noteFail(ip); throw new HttpError(404, 'Cette invitation n’est plus valable'); }
    if (req.method === 'GET') return json(res, 200, { ok: true, role: found.role });
    if (req.method === 'POST') {
      const b = await readJson(req, 1e4);
      const r = await fromStore(() => store.createUser({ name: b.username, display: b.display, password: b.password, role: found.role }));
      store.deleteInvite(found.id); store.seen(r.user.id); store.noteLogin(r.user.name, ip, true, 'invitation');
      log('info', 'invitation.acceptee', { personne: mask(r.user.name), ip });
      return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, r.user.id, r.dk, 1, false) });
    }
  }

  const me = localAuth(req), user = store.getUser(me.uid);
  req.user = mask(user.name);
  const userKey = 'local:' + me.uid;

  if (p === '/api/session') return json(res, 200, { mode: 'local', user, accounts: store.listAccounts(me.uid).map(pubAccount), pushKey: pusher.publicKey, oauth: Object.entries(OAUTH).map(([id, o]) => ({ id, label: o.label })), version: VERSION, build: BUILD });
  if (p === '/api/oauth/start' && req.method === 'POST') {
    const b = await readJson(req, 1e4), prov = OAUTH[b.provider];
    if (!prov) throw new HttpError(400, 'Fournisseur de connexion inconnu');
    const state = crypto.randomBytes(24).toString('base64url'), verifier = crypto.randomBytes(48).toString('base64url');
    for (const [k, v] of oauthPending) if (v.exp < Date.now()) oauthPending.delete(k);
    oauthPending.set(state, { uid: me.uid, provider: b.provider, verifier, title: String(b.title || '').slice(0, 60), color: b.color, name: String(b.name || '').slice(0, 200), exp: Date.now() + 15 * 60e3 });
    const q = new URLSearchParams({ client_id: prov.clientId, response_type: 'code', redirect_uri: PUBLIC_URL + '/api/oauth/callback', scope: prov.scope, state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...(prov.extra || {}) });
    return json(res, 200, { url: prov.auth + (prov.auth.includes('?') ? '&' : '?') + q });
  }
  if (p === '/api/oauth/finish' && req.method === 'POST') {
    const b = await readJson(req, 1e4), pend = oauthPending.get(String(b.state || ''));
    oauthPending.delete(String(b.state || ''));
    if (!pend || pend.uid !== me.uid || pend.exp < Date.now()) throw new HttpError(400, 'Cette demande de connexion a expiré : recommencez');
    const prov = OAUTH[pend.provider];
    const j = await oauthRequest(prov, { grant_type: 'authorization_code', code: String(b.code || ''), redirect_uri: PUBLIC_URL + '/api/oauth/callback', code_verifier: pend.verifier });
    if (!j.refresh_token) throw new HttpError(502, 'Le fournisseur n’a pas remis de quoi rester connecté (jeton de renouvellement absent)');
    let claims = {};
    try { claims = JSON.parse(Buffer.from(String(j.id_token || '').split('.')[1] || '', 'base64url').toString('utf8')); } catch {}
    const email = String(claims.email || claims.preferred_username || '').trim();
    if (!email.includes('@')) throw new HttpError(502, 'Le fournisseur n’a pas indiqué l’adresse du compte');
    const config = { imapHost: prov.imapHost, imapPort: prov.imapPort || 993, imapSecurity: prov.imapSecurity || '', smtpHost: prov.smtpHost, smtpPort: prov.smtpPort || 587, smtpSecurity: prov.smtpSecurity || '', username: email, email, name: pend.name || String(claims.name || ''), oauth: pend.provider };
    oauthTokens.set(pend.provider + '\0' + email, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, refresh: j.refresh_token });
    let opened;
    try { opened = await openAccount({ kind: 'imap', config }, j.refresh_token, true); } catch (e) {
      log('warn', 'compte.refus', { utilisateur: req.user, type: 'oauth:' + pend.provider, raison: e.message });
      throw new HttpError(e.status === 401 ? 422 : e.status || 502, e.status === 401 ? 'Le serveur de courriel a refusé la connexion obtenue du fournisseur.' : e.message);
    }
    if (config.name) { try { opened.imap.setIdentity(...opened.creds, { name: config.name, email }); } catch {} }
    const acc = await fromStore(() => store.addAccount(me.uid, me.dk, { title: pend.title || email, color: pend.color, kind: 'imap', config, secret: j.refresh_token }));
    log('info', 'compte.ajoute', { utilisateur: req.user, type: 'oauth:' + pend.provider });
    return json(res, 201, { account: pubAccount(acc) });
  }
  // L'appareil confie son abonnement aux notifications ; Harfang s'en servira pour les comptes à l'écoute.
  if (p === '/api/push/subscribe' && req.method === 'POST') {
    const b = await readJson(req, 4000);
    const sub = { endpoint: String(b.endpoint || ''), p256dh: String(b.keys?.p256dh || ''), auth: String(b.keys?.auth || '') };
    if (!pushEndpointOk(sub.endpoint) || !/^[\w-]{80,100}$/.test(sub.p256dh) || !/^[\w-]{16,32}$/.test(sub.auth)) throw new HttpError(400, 'Abonnement invalide');
    store.addSub(me.uid, sub);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/push/unsubscribe' && req.method === 'POST') { const b = await readJson(req, 4000); if (store.hasSub(me.uid, String(b.endpoint || ''))) store.delSub(String(b.endpoint)); return json(res, 200, { ok: true }); }
  if (p === '/api/push/status' && req.method === 'POST') { const b = await readJson(req, 4000); return json(res, 200, { known: store.hasSub(me.uid, String(b.endpoint || '')), watched: store.listAccounts(me.uid).filter((a) => a.watch).length }); }
  if (p === '/api/log' || p === '/api/prefs') return handleMail(req, res, url, p, { auth: { u: user.name, a: '' }, userKey });

  if (p === '/api/me' && req.method === 'PATCH') {
    const b = await readJson(req, 1e4);
    return json(res, 200, { user: store.updateUser(me.uid, { display: b.display }) });
  }
  // Fermer les sessions de tous ses appareils (téléphone perdu, ordinateur prêté) ; celle-ci reste ouverte.
  if (p === '/api/me/signout-all' && req.method === 'POST') {
    const epoch = store.signOutAll(me.uid);
    log('info', 'sessions.fermees', { utilisateur: req.user });
    return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, me.uid, me.dk, epoch, me.remember) });
  }
  if (p === '/api/me/password' && req.method === 'POST') {
    const b = await readJson(req, 1e4);
    await confirmPassword(user, b.current);
    const r = await fromStore(() => store.changePassword(me.uid, String(b.current || ''), b.next));
    log('info', 'mot-de-passe.change', { utilisateur: req.user });
    return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, me.uid, r.dk, r.epoch, me.remember) });
  }

  // Validation en deux étapes : préparer (secret à saisir dans l'application), confirmer par un code, retirer.
  if (p === '/api/me/totp' && req.method === 'POST') {
    const b = await readJson(req, 1e4);
    if (b.action === 'start') {
      if (user.totp) throw new HttpError(409, 'La validation en deux étapes est déjà active : retirez-la d’abord');
      const secret = base32(store.totpStart(me.uid, me.dk));
      return json(res, 200, { secret, uri: `otpauth://totp/Harfang:${encodeURIComponent(user.name)}?secret=${secret}&issuer=Harfang` });
    }
    if (b.action === 'confirm') {
      const secret = store.totpSecret(me.uid, me.dk);
      if (!secret || !totpOk(me.uid, secret, b.code)) throw new HttpError(422, 'Code de validation refusé');
      log('info', 'deux-etapes.activee', { utilisateur: req.user });
      return json(res, 200, { ok: true, recovery: store.totpEnable(me.uid) });
    }
    if (b.action === 'disable') {
      await confirmPassword(user, b.password);
      store.totpDisable(me.uid);
      log('info', 'deux-etapes.retiree', { utilisateur: req.user });
      return json(res, 200, { ok: true });
    }
    throw new HttpError(400, 'Requête invalide');
  }

  // ----- comptes de courriel de la personne -----
  if (p === '/api/accounts' && req.method === 'POST') {
    const b = await readJson(req, 2e4);
    const secret = String(b.password || '').slice(0, 2048);
    if (!secret) throw new HttpError(400, 'Mot de passe du compte de courriel requis');
    const { kind, config } = accountConfig(b);
    // L'administrateur peut limiter les serveurs que les autres personnes ont le droit d'ajouter.
    const policy = store.getSetting('servers', { servers: 'any', allowed: [] });
    if (user.role !== 'admin' && policy.servers === 'list') {
      const wanted = kind === 'jmap' ? [new URL(config.url).hostname] : [config.imapHost, config.smtpHost, ...[config.cardUrl, config.calUrl].filter(Boolean).map((u) => new URL(u).hostname)];
      if (!wanted.every((x) => policy.allowed.includes(x.toLowerCase()))) throw new HttpError(403, 'Ce serveur de courriel n’est pas autorisé par l’administrateur');
    }
    const draft = { kind, config };
    let opened;
    try { opened = await openAccount(draft, secret, true); } catch (e) {
      log('warn', 'compte.refus', { utilisateur: req.user, type: kind, raison: e.message });
      throw new HttpError(e.status === 401 ? 422 : e.status || 502, e.status === 401 ? 'Le serveur de courriel a refusé ces identifiants.' : e.message);
    }
    if (!config.email && opened.s.username?.includes('@')) config.email = opened.s.username;
    if (kind === 'imap' && (config.name || config.email)) { try { opened.imap.setIdentity(...opened.creds, { name: config.name, ...(config.email.includes('@') ? { email: config.email } : {}) }); } catch {} }
    const acc = await fromStore(() => store.addAccount(me.uid, me.dk, { title: b.title, color: b.color, kind, config, secret }));
    importLegacyPrefs(me.uid, acc);
    log('info', 'compte.ajoute', { utilisateur: req.user, type: kind });
    return json(res, 201, { account: pubAccount(acc) });
  }
  const one = /^\/api\/accounts\/([\w-]+)$/.exec(p);
  if (one) {
    const acc = store.getAccount(me.uid, one[1]);
    if (!acc) throw new HttpError(404, 'Compte de courriel introuvable');
    if (req.method === 'DELETE') {
      const secret = store.secretOf(acc, me.dk);
      if (acc.kind === 'imap' && secret) { try { imapFor(acc.config).forget(acc.config.username, secret); } catch {} }
      store.deleteAccount(me.uid, acc.id);
      syncWatchers();
      log('info', 'compte.retire', { utilisateur: req.user });
      return json(res, 200, { ok: true });
    }
    if (req.method === 'PATCH') {
      const b = await readJson(req, 2e4);
      const patch = { ...('title' in b ? { title: b.title } : {}), ...(b.color ? { color: b.color } : {}), ...(Number.isInteger(b.position) ? { position: b.position } : {}) };
      const cfg = {};
      if ('name' in b) cfg.name = String(b.name || '').trim().slice(0, 200);
      if ('email' in b) cfg.email = String(b.email || '').trim().slice(0, 320);
      // Adresses des contacts et de l'agenda : modifiables après coup, pour un compte à mot de passe.
      if (acc.kind === 'imap' && !acc.config.oauth && ('cardUrl' in b || 'calUrl' in b)) {
        const fresh = accountConfig({ kind: 'imap', imapHost: acc.config.imapHost, username: acc.config.username, cardUrl: b.cardUrl ?? acc.config.cardUrl, calUrl: b.calUrl ?? acc.config.calUrl }).config;
        cfg.cardUrl = fresh.cardUrl; cfg.calUrl = fresh.calUrl;
        const policy = store.getSetting('servers', { servers: 'any', allowed: [] });
        if (user.role !== 'admin' && policy.servers === 'list' && ![cfg.cardUrl, cfg.calUrl].filter(Boolean).every((u) => policy.allowed.includes(new URL(u).hostname.toLowerCase()))) throw new HttpError(403, 'Ce serveur de courriel n’est pas autorisé par l’administrateur');
      }
      let secret = store.secretOf(acc, me.dk);
      if (typeof b.password === 'string' && b.password) {
        secret = b.password.slice(0, 2048);
        try { await openAccount(acc, secret, true); } catch (e) { throw new HttpError(e.status === 401 ? 422 : e.status || 502, e.status === 401 ? 'Le serveur de courriel a refusé ces identifiants.' : e.message); }
        patch.secret = secret; cfg.scheme = acc.config.scheme || '';
      }
      if (Object.keys(cfg).length) patch.config = cfg;
      let next = await fromStore(() => store.updateAccount(me.uid, acc.id, me.dk, patch));
      // Écoute en l'absence de la personne : activée, retirée, ou mise à jour après un changement de mot de passe.
      if ('watch' in b || (patch.secret && acc.watch)) {
        const on = 'watch' in b ? !!b.watch : true;
        if (on && !secret) throw new HttpError(409, 'Le mot de passe de ce compte de courriel doit être saisi de nouveau.');
        store.setWatch(me.uid, acc.id, on ? sealWatch(secret) : null);
        log('info', on ? 'ecoute.activee' : 'ecoute.retiree', { utilisateur: req.user });
        syncWatchers();
        next = store.getAccount(me.uid, acc.id);
      }
      if (next.kind === 'imap' && secret && ('name' in cfg || 'email' in cfg)) { try { imapFor(next.config).setIdentity(next.config.username, secret, { name: next.config.name, ...(next.config.email.includes('@') ? { email: next.config.email } : {}) }); } catch {} }
      return json(res, 200, { account: pubAccount(next) });
    }
  }

  // ----- administration -----
  if (p.startsWith('/api/admin/')) {
    if (user.role !== 'admin') throw new HttpError(403, 'Réservé à l’administrateur');
    if (p === '/api/admin/users' && req.method === 'GET') return json(res, 200, { users: store.listUsers() });
    // État du service : de quoi voir d'un coup d'œil si tout va bien, sans lire les journaux du conteneur.
    if (p === '/api/admin/status' && req.method === 'GET') {
      const mem = process.memoryUsage();
      return json(res, 200, { version: VERSION, started: Date.now() - Math.round(process.uptime() * 1000), memory: mem.rss, people: store.userCount(), listening: watchers.size,
        devices: store.listUsers().reduce((n, u) => n + store.subsOf(u.id).length, 0), pushes: recentPushes, issues: recentIssues, oauth: Object.keys(OAUTH), publicUrl: !!PUBLIC_URL });
    }
    // Restauration : la base est remplacée par la sauvegarde envoyée ; toutes les sessions sont à rouvrir.
    if (p === '/api/admin/restore' && req.method === 'POST') {
      // L'action la plus lourde de toutes : elle exige de redonner son mot de passe.
      const again = Buffer.from(String(req.headers['x-harfang-password'] || ''), 'base64url').toString('utf8');
      await confirmPassword(user, again);
      const data = await readBody(req, 200e6);
      await fromStore(() => store.restore(data));
      for (const w of watchers.values()) w.ac.abort();
      watchers.clear(); setTimeout(syncWatchers, 500);
      log('warn', 'admin.restauration', { par: req.user, octets: data.length });
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0) });
    }
    if (p === '/api/admin/logins' && req.method === 'GET') return json(res, 200, { logins: store.listLogins() });
    if (p === '/api/admin/invites' && req.method === 'GET') return json(res, 200, { invites: store.listInvites() });
    if (p === '/api/admin/invites' && req.method === 'POST') {
      const b = await readJson(req, 1e4);
      const r = store.createInvite(b.role, b.note);
      log('info', 'admin.invitation-creee', { par: req.user });
      return json(res, 201, { id: r.id, path: '/?invitation=' + r.token });
    }
    const iv = /^\/api\/admin\/invites\/([\w-]+)$/.exec(p);
    if (iv && req.method === 'DELETE') { store.deleteInvite(iv[1]); return json(res, 200, { ok: true }); }
    // Sauvegarde : une copie cohérente de la base. Les mots de passe y restent chiffrés.
    if (p === '/api/admin/backup' && req.method === 'GET') {
      const tmp = path.join(DATA_DIR, `sauvegarde-${crypto.randomBytes(6).toString('hex')}.tmp`);
      store.backupTo(tmp);
      const data = fs.readFileSync(tmp);
      fs.unlinkSync(tmp);
      log('info', 'admin.sauvegarde', { par: req.user, octets: data.length });
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="harfang-${new Date().toISOString().slice(0, 10)}.db"`, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
      return res.end(data);
    }
    if (p === '/api/admin/settings' && req.method === 'GET') return json(res, 200, store.getSetting('servers', { servers: 'any', allowed: [] }));
    if (p === '/api/admin/settings' && req.method === 'PUT') {
      const b = await readJson(req, 2e4);
      const next = { servers: b.servers === 'list' ? 'list' : 'any', allowed: [...new Set((Array.isArray(b.allowed) ? b.allowed : []).map((x) => String(x).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '')).filter((x) => HOST.test(x)))].slice(0, 100) };
      store.setSetting('servers', next);
      log('info', 'admin.serveurs-permis', { par: req.user, mode: next.servers, nombre: next.allowed.length });
      return json(res, 200, next);
    }
    if (p === '/api/admin/users' && req.method === 'POST') {
      const b = await readJson(req, 1e4);
      const r = await fromStore(() => store.createUser({ name: b.username, display: b.display, password: b.password, role: b.role }));
      log('info', 'admin.personne-creee', { par: req.user, personne: mask(r.user.name), role: r.user.role });
      return json(res, 201, { user: r.user });
    }
    const m = /^\/api\/admin\/users\/([\w-]+)$/.exec(p);
    if (m && req.method === 'PATCH') {
      const b = await readJson(req, 1e4);
      if (m[1] === me.uid && (b.disabled || (b.role && b.role !== 'admin'))) throw new HttpError(409, 'Vous ne pouvez pas retirer vos propres droits');
      const out = await fromStore(() => store.updateUser(m[1], b));
      setTimeout(syncWatchers, 50);
      if (b.totp === false) { store.totpDisable(m[1]); log('info', 'admin.deux-etapes-retiree', { par: req.user, personne: mask(out.name) }); }
      if (typeof b.password === 'string' && b.password) { await fromStore(() => store.resetPassword(m[1], b.password)); syncWatchers(); log('info', 'admin.mot-de-passe-reinitialise', { par: req.user, personne: mask(out.name) }); }
      log('info', 'admin.personne-modifiee', { par: req.user, personne: mask(out.name), role: out.role, desactivee: out.disabled });
      return json(res, 200, { user: store.getUser(m[1]) });
    }
    if (m && req.method === 'DELETE') {
      if (m[1] === me.uid) throw new HttpError(409, 'Vous ne pouvez pas supprimer votre propre compte');
      const gone = store.getUser(m[1]);
      await fromStore(() => store.deleteUser(m[1]));
      syncWatchers();
      log('info', 'admin.personne-supprimee', { par: req.user, personne: mask(gone?.name || '?') });
      return json(res, 200, { ok: true });
    }
    throw new HttpError(404, 'Introuvable');
  }

  // ----- courriel d'un compte : /api/a/<compte>/jmap, /blob/…, /upload, /events, /session -----
  const mail = /^\/api\/a\/([\w-]+)(\/.*)$/.exec(p);
  if (mail) {
    const acc = store.getAccount(me.uid, mail[1]);
    if (!acc) throw new HttpError(404, 'Compte de courriel introuvable');
    if (mail[2] === '/prefs' || mail[2] === '/log') return handleMail(req, res, url, '/api' + mail[2], { auth: { u: user.name, a: '' }, userKey: userKey + ':' + acc.id });
    const secret = store.secretOf(acc, me.dk);
    if (!secret) throw new HttpError(409, 'Le mot de passe de ce compte de courriel doit être saisi de nouveau.');
    try {
      // Un jeton de renouvellement remplacé par le fournisseur est aussitôt enregistré à la place de l'ancien.
      const rotate = (next) => { store.updateAccount(me.uid, acc.id, me.dk, { secret: next }); if (acc.watch) store.setWatch(me.uid, acc.id, sealWatch(next)); };
      const ctx = await openAccount(acc, secret, false, rotate);
      return await handleMail(req, res, url, '/api' + mail[2], { ...ctx, userKey: userKey + ':' + acc.id });
    } catch (e) {
      // Un refus du serveur de courriel ne doit pas fermer la session Harfang.
      if (e.status === 401 && !res.headersSent) throw new HttpError(409, REFUSED);
      throw e;
    }
  }
  throw new HttpError(404, 'Introuvable');
}

function serveStatic(req, res, url) {
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'Requête invalide'); }
  const versioned = p.startsWith('/v/');
  if (versioned) p = p.replace(/^\/v\/[^/]+/, '');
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
    data = Buffer.from(data.toString('utf8').replaceAll('{{BUILD}}', BUILD));
    headers['Cache-Control'] = 'no-store';
    headers['Content-Security-Policy'] = CSP;
    headers['X-Frame-Options'] = 'DENY';
    headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';
  }
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : data);
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  let url;
  // En-têtes de sécurité communs à toutes les réponses.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.on('finish', () => {
    if (!url || url.pathname === '/healthz') return;
    const api = url.pathname.startsWith('/api/');
    // Chaque appel d'API en mode débogage ; les erreurs du serveur à tous les niveaux.
    if (res.statusCode >= 500) log('error', 'http', { methode: req.method, chemin: url.pathname, statut: res.statusCode, ms: Date.now() - started, utilisateur: req.user });
    else if (api || res.statusCode >= 400) log('debug', 'http', { methode: req.method, chemin: url.pathname.replace(/^\/api\/blob\/.*/, '/api/blob/…'), statut: res.statusCode, ms: Date.now() - started, utilisateur: req.user, jmap: req.detail });
  });
  try {
    url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    // Le travailleur de service est servi sans extension : certains proxys gardent les « .js » en cache
    // pendant des heures, ce qui empêcherait ses mises à jour d'arriver.
    if (url.pathname === '/sw') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'Service-Worker-Allowed': '/' });
      return res.end(fs.readFileSync(path.join(PUBLIC, 'sw.js')));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Méthode refusée');
    return serveStatic(req, res, url);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    const status = e.status || 500;
    if (!(e instanceof HttpError)) log('error', 'erreur-interne', { chemin: url?.pathname, raison: e.stack || e.message });
    else if (status >= 500) log('warn', 'amont', { chemin: url?.pathname, statut: status, raison: e.message });
    const headers = status === 401 ? { 'Set-Cookie': cookieHeader(req, '', 0) } : {};
    json(res, status, { error: e instanceof HttpError ? e.message : 'Erreur interne' }, headers);
  }
});
server.requestTimeout = 120000;
server.headersTimeout = 30000;
server.listen(PORT, () => {
  log('info', 'demarrage', { version: VERSION, port: PORT, mode: LOCAL ? 'comptes-locaux' : imap ? 'imap' : 'jmap', serveur: LOCAL ? `${store.userCount()} personne(s)` : imap ? imap.describe() : JMAP_URL, donnees: DATA_DIR, journal: Object.keys(LEVELS)[LOG_LEVEL] });
  if (LOCAL && store.userCount() === 0) log('info', 'configuration', { raison: 'aucun compte : la première personne à ouvrir Harfang créera le compte administrateur' });
  if (JMAP_URL && IMAP_HOST) log('warn', 'configuration', { raison: 'JMAP_URL et IMAP_HOST sont définis tous les deux : JMAP est utilisé' });
  if (TLS_INSECURE) log('warn', 'configuration', { raison: 'le certificat du serveur de courriel n’est pas vérifié (MAIL_TLS_INSECURE)' });
});
// Une erreur imprévue est notée ; elle ne doit pas faire tomber le service.
process.on('unhandledRejection', (e) => log('error', 'rejet-non-gere', { raison: e?.stack || String(e) }));
process.on('uncaughtException', (e) => log('error', 'exception', { raison: e?.stack || String(e) }));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { log('info', 'arret', { signal: sig }); server.close(); process.exit(0); });
