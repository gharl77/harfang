// Les gros fichiers, envoyés en lien. Au-delà de ce que le serveur de courriel accepte (ou quand la personne le préfère), Harfang
// garde le fichier, et le message porte un lien pour le télécharger, valable 1, 7 ou 30 jours. Le fichier arrive par morceaux :
// une coupure de réseau ne fait reprendre que le dernier. Il est gardé dans DATA_DIR/liens, que les sauvegardes laissent de côté.
// La page du lien est publique : qui a le lien a le fichier, jusqu'à ce qu'il expire ou que la personne le retire. Le lien porte
// 32 caractères tirés au hasard (192 bits) : on ne le devine pas.
// Réglages : FILE_LINKS=off n'en fait rien ; FILE_LINKS_MAX, la taille d'un fichier (2 Go par défaut) ; FILE_LINKS_QUOTA, ce
// qu'une personne garde en tout (10 Go par défaut). Le disque garde toujours 2 Go de libre.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { langOf } from './connexions.js';

export const CHUNK = 8 * 2 ** 20;          // un morceau : 8 Mio, sous les limites des mandataires courants
export const DAYS = [1, 7, 30];            // les durées offertes
const RESERVE = 2e9;                       // la place laissée libre sur le disque, quoi qu'il arrive
const UNFINISHED = 24 * 3600e3;            // un dépôt resté en plan est effacé après ce temps
const MOST = 200;                          // liens gardés par personne
const SWEEP = 3600e3;                      // le ménage, toutes les heures
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

// « 2G », « 500M », « 2000000000 » : en octets (puissances de mille, comme les disques).
export function bytesOf(s, fallback) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*([kmgt]?)(?:i?[bo])?\s*$/i.exec(String(s ?? ''));
  if (!m) return fallback;
  const n = Number(m[1].replace(',', '.')) * 1000 ** ' kmgt'.indexOf((m[2] || ' ').toLowerCase());
  return n > 0 && Number.isFinite(n) ? Math.floor(n) : fallback;
}
// Le nom gardé : sans caractère de contrôle ni séparateur de dossier, ni ceux qui changent le sens d'écriture (« photo‮gpj.exe »
// s'afficherait « photoexe.jpg »).
export const cleanName = (s) => String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f/\\\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/^\.+/, '').trim().slice(0, 200) || 'fichier';
const cleanType = (s) => (/^[\w.+-]{1,60}\/[\w.+-]{1,100}$/.test(String(s || '')) ? String(s).toLowerCase() : 'application/octet-stream');
const goodZone = (z) => { try { return typeof z === 'string' && z.length < 64 && !!new Intl.DateTimeFormat('en', { timeZone: z }); } catch { return false; } };
// « attachment » avec le nom tel quel (RFC 6266), et une version simple pour les vieux logiciels.
export const disposition = (name) => `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function sizeText(n, lang = 'fr') {
  const [b, kb, mb, gb] = lang === 'fr' ? ['o', 'ko', 'Mo', 'Go'] : ['B', 'KB', 'MB', 'GB'];
  const dec = (v) => v.toFixed(1).replace('.', lang === 'fr' ? ',' : '.');
  return n < 1024 ? n + ' ' + b : n < 1048576 ? Math.round(n / 1024) + ' ' + kb : n < 1073741824 ? dec(n / 1048576) + ' ' + mb : dec(n / 1073741824) + ' ' + gb;
}

const WORDS = {
  fr: { title: 'Fichier à télécharger', sent: 'Un fichier vous a été envoyé avec Harfang.', until: 'Disponible jusqu’au {0}.', get: 'Télécharger',
    gone: 'Ce lien n’existe pas, ou il a expiré.', ask: 'Demandez à la personne qui vous l’a envoyé de vous le renvoyer.' },
  en: { title: 'File to download', sent: 'A file was sent to you with Harfang.', until: 'Available until {0}.', get: 'Download',
    gone: 'This link does not exist, or it has expired.', ask: 'Ask the person who sent it to send it again.' },
};

export function createFileLinks({ dataDir, log = () => {}, HttpError, env = process.env, now = Date.now } = {}) {
  const off = /^(0|non|no|off|false)$/i.test(String(env.FILE_LINKS || '').trim());
  const max = bytesOf(env.FILE_LINKS_MAX, 2e9), quota = Math.max(max, bytesOf(env.FILE_LINKS_QUOTA, 10e9));
  const base = String(env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const dir = path.join(dataDir, 'liens');
  const all = new Map();  // jeton → fiche
  const busy = new Set(); // jetons dont un morceau arrive
  const ownerOf = (person) => crypto.createHash('sha256').update('liens:' + String(person).trim().toLowerCase()).digest('hex');
  const metaFile = (token) => path.join(dir, token + '.json'), dataFile = (token) => path.join(dir, token + '.bin');
  const counting = new Map(); // fichier → écriture prochaine de son compte de téléchargements
  const save = (f) => { const tmp = metaFile(f.token) + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(f), { mode: 0o600 }); fs.renameSync(tmp, metaFile(f.token)); };
  const drop = (token) => { all.delete(token); for (const file of [dataFile(token), metaFile(token)]) try { fs.unlinkSync(file); } catch { /* déjà parti */ } };
  const free = () => { try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch { return Infinity; } };
  const mine = (person) => { const o = ownerOf(person); return [...all.values()].filter((f) => f.owner === o); };
  const view = (f) => ({ token: f.token, name: f.name, type: f.type, size: f.size, got: f.got, done: f.done, made: new Date(f.made).toISOString(),
    until: new Date(f.until).toISOString(), days: f.days, downloads: f.downloads || 0 });
  const own = (person, token) => {
    const f = TOKEN.test(token || '') ? all.get(token) : null;
    if (!f || f.owner !== ownerOf(person)) throw new HttpError(404, 'Ce lien n’existe plus');
    return f;
  };
  const live = (f) => f && f.done && f.until > now();

  // Le ménage : les liens expirés, les dépôts restés en plan, et les fichiers sans fiche.
  function sweep() {
    const t = now();
    for (const f of [...all.values()]) {
      if (f.until > t && (f.done || t - f.made < UNFINISHED)) continue;
      if (busy.has(f.token)) continue;
      drop(f.token);
      log('info', 'lien.efface', { raison: f.done ? 'expire' : 'inacheve' });
    }
    try {
      for (const name of fs.readdirSync(dir)) {
        const m = /^([A-Za-z0-9_-]{32})\.bin$/.exec(name);
        if ((m && !all.has(m[1])) || name.endsWith('.tmp')) try { fs.unlinkSync(path.join(dir, name)); } catch { /* déjà parti */ }
      }
    } catch { /* dossier illisible : la prochaine fois */ }
  }
  // Un dossier qu'on ne peut pas créer n'empêche pas Harfang de démarrer (c'est la base qui le dira, s'il le faut) : il sera
  // créé au premier lien.
  if (!off) {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.json')) continue;
        try {
          const f = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
          if (TOKEN.test(f?.token || '') && name === f.token + '.json') all.set(f.token, f);
        } catch { /* fiche illisible : le fichier part au ménage */ }
      }
    } catch (e) { log('warn', 'lien.dossier', { raison: e.code || e.message }); }
    sweep();
    setInterval(sweep, SWEEP).unref();
  }

  // Un nouveau lien : la place est réservée avant que le fichier arrive.
  function create(person, b) {
    const size = Number(b?.size), days = Number(b?.days);
    if (!Number.isSafeInteger(size) || size < 1) throw new HttpError(400, 'Taille de fichier invalide');
    if (size > max) throw new HttpError(413, 'Ce fichier dépasse la taille permise pour un lien');
    if (!DAYS.includes(days)) throw new HttpError(400, 'Durée invalide');
    const list = mine(person);
    if (list.length >= MOST) throw new HttpError(409, 'Vous avez déjà beaucoup de fichiers en lien : retirez-en quelques-uns (Paramètres → Rédaction)');
    if (list.reduce((n, f) => n + f.size, 0) + size > quota) throw new HttpError(507, 'Vos fichiers en lien prennent déjà toute la place permise : retirez-en quelques-uns (Paramètres → Rédaction)');
    if (free() - size < RESERVE) throw new HttpError(507, 'Le serveur Harfang manque de place pour ce fichier');
    const token = crypto.randomBytes(24).toString('base64url'), t = now();
    const f = { token, owner: ownerOf(person), name: cleanName(b.name), type: cleanType(b.type), size, got: 0, done: false, made: t, until: t + days * 86400e3, days,
      zone: goodZone(b.zone) ? b.zone : '', downloads: 0 };
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(dataFile(token), '', { mode: 0o600 });
    save(f);
    all.set(token, f);
    return view(f);
  }
  // Un morceau, à sa place (« at ») : renvoyé après une coupure, il remplace ce qui en était arrivé.
  async function put(person, token, at, req) {
    const f = own(person, token);
    if (f.done) throw new HttpError(409, 'Ce fichier est déjà arrivé en entier');
    const len = Number(req.headers['content-length']);
    if (!Number.isSafeInteger(at) || at < 0 || at > f.got) throw new HttpError(409, 'Ce morceau n’est pas à sa place');
    if (!Number.isSafeInteger(len) || len < 1 || len > CHUNK || at + len > f.size) throw new HttpError(400, 'Morceau invalide');
    if (busy.has(token)) throw new HttpError(409, 'Un morceau de ce fichier arrive déjà');
    busy.add(token);
    try {
      let n = 0;
      const count = new Transform({ transform(part, _, done) { n += part.length; done(n > len ? new HttpError(400, 'Morceau trop long') : null, part); } });
      try { await pipeline(req, count, fs.createWriteStream(dataFile(token), { flags: 'r+', start: at })); } catch (e) {
        if (e instanceof HttpError) throw e;
        if (req.destroyed || /PREMATURE|ECONNRESET|aborted/i.test(`${e.code} ${e.message}`)) throw new HttpError(400, 'Envoi interrompu');
        throw e;
      }
      if (n !== len) throw new HttpError(400, 'Morceau incomplet');
      if (!all.has(token)) throw new HttpError(404, 'Ce lien n’existe plus'); // retiré pendant ce temps
      fs.truncateSync(dataFile(token), at + len);
      f.got = at + len;
      if (f.got === f.size) {
        f.done = true;
        f.until = now() + f.days * 86400e3; // la durée compte depuis que le fichier est là
        log('info', 'lien.cree', { taille: f.size, jours: f.days });
      }
      save(f);
      return view(f);
    } finally { busy.delete(token); }
  }

  // Les demandes de la personne : /api/liens (liste, création), /api/liens/<jeton> (où en est-il, un morceau, retrait).
  async function serve(req, res, url, p, person, { readJson, json }) {
    if (off) throw new HttpError(404, 'Introuvable');
    if (p === '/api/liens' && req.method === 'GET') {
      const list = mine(person).filter(live);
      return json(res, 200, { max, quota, used: list.reduce((n, f) => n + f.size, 0), days: DAYS, chunk: CHUNK, base, links: list.sort((a, b) => b.made - a.made).map(view) });
    }
    if (p === '/api/liens' && req.method === 'POST') return json(res, 201, create(person, await readJson(req, 4000)));
    const m = /^\/api\/liens\/([A-Za-z0-9_-]{32})$/.exec(p);
    if (!m) throw new HttpError(404, 'Introuvable');
    if (req.method === 'GET') return json(res, 200, view(own(person, m[1])));
    if (req.method === 'PUT') return json(res, 200, await put(person, m[1], Number(url.searchParams.get('at')), req));
    if (req.method === 'DELETE') { own(person, m[1]); drop(m[1]); log('info', 'lien.retire'); return json(res, 200, { ok: true }); }
    throw new HttpError(405, 'Méthode non permise');
  }

  // La page publique du lien (/f/<jeton>), et le fichier (/f/<jeton>/fichier).
  function page(res, status, lang, { title, main }) {
    const nonce = crypto.randomBytes(12).toString('base64');
    const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta name="color-scheme" content="light dark"><title>${esc(title)}</title>
<style nonce="${nonce}">
:root { color-scheme: light dark; --bg: #f4f6f8; --card: #fff; --ink: #17202a; --muted: #5b6673; --accent: #1d5fd1; --on: #fff; }
@media (prefers-color-scheme: dark) { :root { --bg: #111418; --card: #1b2026; --ink: #e8ecf1; --muted: #9aa6b2; --accent: #7aa7ff; --on: #0d1117; } }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px 16px; background: var(--bg); color: var(--ink);
  font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { width: 100%; max-width: 440px; background: var(--card); border-radius: 14px; padding: 28px 24px; box-shadow: 0 1px 3px rgb(0 0 0 / .12); }
img { display: block; margin-bottom: 16px; }
h1 { font-size: 1.2rem; margin: 0 0 4px; overflow-wrap: anywhere; }
p { margin: 0 0 6px; color: var(--muted); }
a.get { display: inline-block; margin-top: 18px; padding: 10px 20px; border-radius: 8px; background: var(--accent); color: var(--on); font-weight: 600; text-decoration: none; }
a.get:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
</style></head><body><main><img src="/logo.svg" alt="" width="40" height="40">${main}</main></body></html>`;
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
    res.end(html);
  }
  function servePublic(req, res, url) {
    const lang = langOf(req.headers['accept-language']), w = WORDS[lang];
    const m = /^\/f\/([A-Za-z0-9_-]{32})(\/fichier)?\/?$/.exec(url.pathname), f = m && !off ? all.get(m[1]) : null;
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Méthode refusée');
    if (!live(f)) return page(res, 404, lang, { title: w.gone, main: `<h1>${esc(w.gone)}</h1><p>${esc(w.ask)}</p>` });
    if (!m[2]) {
      const when = new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long', timeStyle: 'short', ...(f.zone ? { timeZone: f.zone } : {}) }).format(f.until);
      return page(res, 200, lang, { title: `${f.name} — ${w.title}`, main: `<p>${esc(w.sent)}</p><h1>${esc(f.name)}</h1><p>${esc(sizeText(f.size, lang))} · ${esc(w.until.replace('{0}', when))}</p>`
        + `<a class="get" href="/f/${f.token}/fichier" download>${esc(w.get)}</a>` });
    }
    // Le fichier : toujours à enregistrer, jamais à ouvrir dans la page ; une partie seulement, pour reprendre un téléchargement coupé.
    const etag = `"${f.token.slice(0, 12)}-${f.size}"`, size = f.size;
    let start = 0, end = size - 1, part = false;
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim()), ifRange = req.headers['if-range'];
    if (range && (range[1] || range[2]) && (!ifRange || ifRange === etag)) {
      if (range[1] === '') start = Math.max(0, size - Number(range[2]));
      else { start = Number(range[1]); if (range[2] !== '') end = Math.min(size - 1, Number(range[2])); }
      if (!(start <= end) || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      part = true;
    }
    res.writeHead(part ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': disposition(f.name), 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
      ETag: etag, 'Last-Modified': new Date(f.made).toUTCString(), 'Cache-Control': 'private, no-cache', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'", ...(part ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
    if (req.method === 'HEAD') return res.end();
    // Le compte s'écrit au plus une fois par minute et par fichier : des téléchargements à la chaîne ne font pas tourner le disque.
    if (start === 0) {
      f.downloads = (f.downloads || 0) + 1;
      if (!counting.has(f.token)) counting.set(f.token, setTimeout(() => { counting.delete(f.token); try { if (all.get(f.token) === f) save(f); } catch { /* le compte n'est qu'indicatif */ } }, 60e3).unref());
    }
    const stream = fs.createReadStream(dataFile(f.token), { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    return stream.pipe(res);
  }
  // Une personne retirée de Harfang (comptes locaux) : ses fichiers partent avec elle.
  const forget = (person) => { for (const f of mine(person)) drop(f.token); };

  return { off, max, base, serve, servePublic, forget, sweep, info: () => (off ? null : { max, days: DAYS, chunk: CHUNK, base }) };
}
