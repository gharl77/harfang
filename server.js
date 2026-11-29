// Harfang — serveur sans dépendance : sert l'interface et relaie JMAP vers Stalwart.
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
const JMAP_ORIGIN = JMAP_URL ? new URL(JMAP_URL).origin : '';
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const COOKIE = 'harfang';
const DAY = 86400e3;

if (process.env.JMAP_TLS_INSECURE === '1') process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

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
    console.warn('[harfang] /data non inscriptible : les sessions seront perdues au redémarrage.');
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
const rebase = (u) => JMAP_ORIGIN + String(u).replace(/^https?:\/\/[^/]+/i, '');

async function jmapSession(authz, fresh = false) {
  const k = crypto.createHash('sha256').update(authz).digest('hex');
  const hit = sessions.get(k);
  if (hit && !fresh && Date.now() - hit.at < 5 * 60e3) return hit.s;
  let r;
  try {
    r = await fetch(JMAP_URL + '/.well-known/jmap', {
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
    caps: Object.keys(raw.capabilities || {}),
    vapidKey: raw.capabilities?.['urn:ietf:params:jmap:webpush-vapid']?.applicationServerKey || '',
  };
  sessions.set(k, { at: Date.now(), s });
  if (sessions.size > 500) sessions.delete(sessions.keys().next().value);
  return s;
}
const publicSession = (s, user) => ({
  username: user, accountId: s.accountId, accountName: s.accountName,
  maxSizeUpload: s.maxSizeUpload, canSubmit: s.canSubmit, caps: s.caps, vapidKey: s.vapidKey, push: !!s.eventSourceUrl, version: VERSION, build: BUILD,
});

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
  if (p === '/api/about') return json(res, 200, { version: VERSION, build: BUILD, configured: !!JMAP_URL });
  if (req.method !== 'GET' && req.headers['x-harfang'] !== '1') throw new HttpError(403, 'Requête refusée');
  if (!JMAP_URL) throw new HttpError(503, 'JMAP_URL n’est pas configurée');

  if (p === '/api/login' && req.method === 'POST') {
    const ip = clientIp(req);
    checkRate(ip);
    const b = JSON.parse((await readBody(req, 1e4)).toString('utf8') || '{}');
    const user = String(b.username || '').trim();
    const pass = String(b.password || '');
    if (!user || !pass) throw new HttpError(400, 'Nom d’utilisateur et mot de passe requis');
    const authz = 'Basic ' + Buffer.from(user + ':' + pass, 'utf8').toString('base64');
    let s;
    try { s = await jmapSession(authz, true); } catch (e) { if (e.status === 401) noteFail(ip); throw e; }
    fails.delete(ip);
    const days = b.remember ? 30 : 1;
    const token = seal({ u: user, a: authz, exp: Date.now() + days * DAY });
    return json(res, 200, publicSession(s, user), { 'Set-Cookie': cookieHeader(req, token, b.remember ? days * 86400 : null) });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0) });
  }

  const auth = authOf(req);
  const s = await jmapSession(auth.a);

  if (p === '/api/session') return json(res, 200, publicSession(s, auth.u));

  // Journal de diagnostic : l'interface y note l'état des notifications (jamais de contenu de courriel),
  // pour qu'on puisse comprendre un problème en lisant les journaux du conteneur.
  if (p === '/api/log' && req.method === 'POST') {
    const b = JSON.parse((await readBody(req, 4000)).toString('utf8') || '{}');
    const clean = (v, n) => String(v ?? '').replace(/[^\p{L}\p{N} .,:;()\/=+_-]/gu, '?').slice(0, n);
    const who = crypto.createHash('sha256').update(auth.u).digest('hex').slice(0, 6);
    console.log(`[diag] ${new Date().toISOString()} ${who} ${clean(b.event, 40)} | ${clean(b.detail, 400)}`);
    return json(res, 200, { ok: true });
  }

  // Réglages qui suivent l'utilisateur d'un appareil à l'autre (signatures, modèles, favoris…).
  if (p === '/api/prefs') {
    const file = path.join(DATA_DIR, 'prefs', crypto.createHash('sha256').update(auth.u.trim().toLowerCase()).digest('hex') + '.json');
    if (req.method === 'GET') {
      let data = null;
      try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
      return json(res, 200, { prefs: data });
    }
    if (req.method === 'PUT') {
      const body = JSON.parse((await readBody(req, 400e3)).toString('utf8') || '{}');
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Réglages invalides');
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file + '.tmp', JSON.stringify(body), { mode: 0o600 });
        fs.renameSync(file + '.tmp', file);
      } catch { throw new HttpError(507, 'Impossible d’enregistrer les réglages sur le serveur'); }
      return json(res, 200, { ok: true });
    }
  }

  if (p === '/api/jmap' && req.method === 'POST') {
    const body = await readBody(req, 20e6);
    const r = await fetch(s.apiUrl, {
      method: 'POST', body,
      headers: { Authorization: auth.a, 'Content-Type': 'application/json', Accept: 'application/json' },
    });
    upstreamFailed(r);
    res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return pipeBody(r, res);
  }

  if (p === '/api/upload' && req.method === 'POST') {
    const len = Number(req.headers['content-length'] || 0);
    if (len > s.maxSizeUpload) throw new HttpError(413, 'Fichier trop volumineux');
    const r = await fetch(s.uploadUrl.replace('{accountId}', encodeURIComponent(s.accountId)), {
      method: 'POST', body: Readable.toWeb(req), duplex: 'half',
      headers: { Authorization: auth.a, 'Content-Type': req.headers['content-type'] || 'application/octet-stream' },
    });
    upstreamFailed(r);
    res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return pipeBody(r, res);
  }

  if (p.startsWith('/api/blob/')) {
    const [blobId, rawName = 'fichier'] = p.slice('/api/blob/'.length).split('/').map(decodeURIComponent);
    const name = rawName.replace(/[\r\n"\\/]/g, '_') || 'fichier';
    const asked = url.searchParams.get('type') || '';
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(asked) ? asked.toLowerCase() : 'application/octet-stream';
    const target = s.downloadUrl
      .replace('{accountId}', encodeURIComponent(s.accountId)).replace('{blobId}', encodeURIComponent(blobId))
      .replace('{name}', encodeURIComponent(name)).replace('{type}', encodeURIComponent(type));
    const r = await fetch(target, { headers: { Authorization: auth.a } });
    upstreamFailed(r);
    if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, 'Pièce introuvable');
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
    const cl = r.headers.get('content-length');
    if (cl) headers['Content-Length'] = cl;
    res.writeHead(200, headers);
    return pipeBody(r, res);
  }

  if (p === '/api/events') {
    if (!s.eventSourceUrl) throw new HttpError(404, 'Pas de notifications en direct');
    // On répond tout de suite et on envoie un battement régulier : derrière un proxy, une réponse
    // qui tarde ou un flux silencieux est coupé au bout d'une minute (erreurs 504).
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    res.write('retry: 15000\n: ok\n\n');
    const beat = setInterval(() => res.write(': .\n\n'), 20000);
    const ac = new AbortController();
    res.on('close', () => { clearInterval(beat); ac.abort(); });
    const target = s.eventSourceUrl.replace('{types}', '*').replace('{closeafter}', 'no').replace('{ping}', '30');
    try {
      const r = await fetch(target, { headers: { Authorization: auth.a, Accept: 'text/event-stream' }, signal: ac.signal });
      if (!r.ok || !r.body) throw new Error('flux refusé (' + r.status + ')');
      for await (const chunk of r.body) res.write(chunk);
    } catch (e) {
      if (!ac.signal.aborted) console.warn('[harfang] flux en direct interrompu :', e.cause?.code || e.message);
    }
    clearInterval(beat);
    // Le navigateur se reconnectera de lui-même ; on lui demande d'attendre un peu.
    if (!res.writableEnded) res.end('retry: 30000\n\n');
    return undefined;
  }

  throw new HttpError(404, 'Introuvable');
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  const versioned = p.startsWith('/v/');
  if (versioned) p = p.replace(/^\/v\/[^/]+/, '');
  if (p === '/' || !path.extname(p)) p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) throw new HttpError(403, 'Refusé');
  let data;
  try { data = fs.readFileSync(file); } catch { throw new HttpError(404, 'Introuvable'); }
  const headers = {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (p === '/index.html') {
    data = Buffer.from(data.toString('utf8').replaceAll('{{BUILD}}', BUILD));
    headers['Cache-Control'] = 'no-store';
    headers['Content-Security-Policy'] = CSP;
    headers['X-Frame-Options'] = 'DENY';
    headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()';
  }
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : data);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    // Le travailleur de service est servi sans extension : certains proxys gardent les « .js » en cache
    // pendant des heures, ce qui empêcherait ses mises à jour d'arriver.
    if (url.pathname === '/sw') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'Service-Worker-Allowed': '/', 'X-Content-Type-Options': 'nosniff' });
      return res.end(fs.readFileSync(path.join(PUBLIC, 'sw.js')));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Méthode refusée');
    return serveStatic(req, res, url);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    const status = e.status || 500;
    if (status >= 500 && !(e instanceof HttpError)) console.error('[harfang]', e);
    const headers = status === 401 ? { 'Set-Cookie': cookieHeader(req, '', 0) } : {};
    json(res, status, { error: e instanceof HttpError ? e.message : 'Erreur interne' }, headers);
  }
});
server.listen(PORT, () => {
  console.log(`[harfang] ${VERSION} à l'écoute sur :${PORT} → ${JMAP_URL || '(JMAP_URL manquante)'}`);
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { server.close(); process.exit(0); });
