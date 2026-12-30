// Agendas auxquels une personne s'abonne par leur adresse (« .ics » : jours fériés, école, Google Agenda…). Harfang les relit de temps
// en temps et les garde dans son dossier de données : ils se montrent encore quand leur source ne répond plus. On ne fait que les lire.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { feedToJs, textOf as utf8 } from './dav.js';
import { durationMs, icsLine, icsText, unfold, wall } from '../public/ical.js';
import { rulesOf } from '../public/recur.js';

const MOST = 40, ROOM = 8e6, TAKE = 40e6, NAMES = 80; // agendas par personne ; caractères gardés par agenda ; octets lus au plus ; longueur d'un nom
const WAIT = 30e3, HOPS = 5;                      // une source doit répondre dans ce délai ; redirections suivies
const USUAL = 30 * 60e3, SOONEST = 15 * 60e3, LATEST = 24 * 3600e3, AGAIN = 10 * 60e3; // on relit ; au plus tôt ; au plus tard ; après un échec
const PAST = 2 * 366 * 86400e3;                   // un événement unique fini depuis plus longtemps n'est pas gardé
const READY = 60, HELD = 24e6;                    // agendas gardés lus en mémoire ; leur taille d'origine, au plus, tous ensemble
// Google ne dit rien de plus qu'« introuvable » pour un agenda qui n'est pas public, ou une adresse secrète renouvelée depuis.
const GOOGLE = 'Google ne donne pas cet agenda à cette adresse. S’il n’est pas public, copiez plutôt son adresse secrète : dans Google Agenda, Paramètres → l’agenda → « Intégrer l’agenda » → « Adresse secrète au format iCal ».';

// Une adresse du réseau de la maison, de ce serveur lui-même, ou qui n'en désigne aucun : un abonnement ne doit pas servir à y frapper.
const INSIDE = new net.BlockList();
for (const [ip, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) INSIDE.addSubnet(ip, n, 'ipv4');
for (const [ip, n] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]]) INSIDE.addSubnet(ip, n, 'ipv6');
export function inside(ip) {
  const kind = net.isIP(ip);
  if (kind === 4) return INSIDE.check(ip, 'ipv4');
  if (kind !== 6) return true;
  // « ::ffff:10.0.0.1 », ou la même écrite autrement : une adresse IPv4 déguisée.
  const m = /^::(?:ffff:(?:0:)?)?(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(ip);
  if (m) return m[1] ? INSIDE.check(m[1], 'ipv4') : INSIDE.check([m[2], m[3]].flatMap((x) => { const n = parseInt(x, 16); return [n >> 8, n & 255]; }).join('.'), 'ipv4');
  return INSIDE.check(ip.replace(/%.*$/, ''), 'ipv6');
}
// Un nom de serveur (ou une adresse) qui mène à l'une de ces adresses. Un nom qui ne se résout pas n'y mène pas : la connexion échouera.
// (« unknown » : ce qu'on en dit alors. Entre cette vérification et la connexion, le nom pourrait changer de réponse : le relais des
// images et les abonnements vérifient à la connexion même, les comptes de courriel aussi ; voir voisins.js.)
export async function privateHost(host, unknown = false) {
  const name = String(host || '').replace(/^\[|\]$/g, '');
  if (!name) return false;
  if (net.isIP(name)) return inside(name);
  try { return (await dns.promises.lookup(name, { all: true, verbatim: true })).some((x) => inside(x.address)); } catch { return unknown; }
}
// Ce qu'on colle d'ordinaire : « webcal:// », ou la page d'un agenda Google, dont on tire l'adresse du fichier.
export function tidyUrl(typed) {
  let text = String(typed || '').trim();
  if (!text || text.length > 2000 || /[\u0000- ]/.test(text)) return null;
  text = text.replace(/^webcals?:/i, 'https:');
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = 'https://' + text;
  let u;
  try { u = new URL(text); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password) return null;
  u.hash = '';
  if (u.hostname === 'calendar.google.com' && /^\/calendar\/(?:u\/\d+\/?)?(?:embed|r|render)?\/?$/.test(u.pathname)) {
    let id = u.searchParams.get('src') || '';
    const cid = u.searchParams.get('cid');
    if (!id && cid) id = cid.includes('@') ? cid : Buffer.from(cid, 'base64').toString('utf8');
    if (/^[^\s\/?]+@[^\s\/?#]+$/.test(id)) return new URL(`https://calendar.google.com/calendar/ical/${encodeURIComponent(id)}/public/basic.ics`);
  }
  return u;
}
// Un agenda de plusieurs années (Google en donne tout l'historique) : ses événements uniques finis depuis longtemps ne servent plus à
// rien ici, et pèsent à chaque lecture. Les séries, les fuseaux et tout le reste restent tels quels ; dans le doute, on garde.
export function trimFeed(text, now = Date.now()) {
  const edge = new Date(now - PAST).toISOString().slice(0, 10).replace(/-/g, ''), lines = text.split(/\r?\n/), out = [];
  let block = null, depth = 0, dropped = 0;
  for (const line of lines) {
    if (block) {
      block.push(line);
      if (/^BEGIN:/i.test(line)) depth++;
      else if (/^END:/i.test(line) && --depth === 0) { if (over(block, edge)) dropped++; else for (const l of block) out.push(l); block = null; }
    } else if (/^BEGIN:VEVENT\s*$/i.test(line)) { block = [line]; depth = 1; } else out.push(line);
  }
  if (block) for (const l of block) out.push(l);
  return dropped ? out.join('\r\n') : text;
}
// Ce que dit un agenda, sans l'heure à laquelle il a été écrit (DTSTAMP), que certains serveurs mettent à jour à chaque lecture.
export const sumOf = (text) => crypto.createHash('sha256').update(text.replace(/^DTSTAMP[;:].*$/gim, '')).digest('base64url').slice(0, 22);
function over(block, edge) {
  const day = {};
  for (const l of block) {
    const m = /^(DTSTART|DTEND|RRULE|RDATE|RECURRENCE-ID)[;:]/i.exec(l);
    if (!m) continue;
    const k = m[1].toUpperCase();
    if (k === 'RRULE' || k === 'RDATE') return false;
    day[k] = /:(\d{8})(?:T\d{4,6}Z?)?\s*$/.exec(l)?.[1] || '?';
  }
  const last = day.DTEND || day.DTSTART;
  return !!last && last !== '?' && last < edge && (!day['RECURRENCE-ID'] || (day['RECURRENCE-ID'] !== '?' && day['RECURRENCE-ID'] < edge));
}

export function createFeeds({ dataDir, log, mask, HttpError, env = process.env, key = null }) {
  const off = /^(0|non|no|off)$/i.test(String(env.FEEDS || '').trim()), open = /^(1|oui|yes|on)$/i.test(String(env.FEEDS_PRIVATE || '').trim());
  const dirOf = (person) => path.join(dataDir, 'agendas', crypto.createHash('sha256').update(String(person).trim().toLowerCase()).digest('hex'));
  const fail = (status, message) => new HttpError(status, message);
  // L'adresse d'un abonnement est parfois un secret : l'« adresse secrète » d'un Google Agenda le donne tout entier à qui la lit. Elle
  // est gardée chiffrée, avec une clé tirée de celle du serveur, qui n'est pas dans les sauvegardes. Sans cette clé (une sauvegarde
  // remise sur un autre serveur), l'abonnement reste dans la liste, à refaire.
  const FEED_KEY = key ? crypto.createHmac('sha256', key).update('harfang/agendas').digest() : null;
  const LOST = 'L’adresse de cet agenda n’a pas pu être relue sur ce serveur : abonnez-vous de nouveau.';
  const hide = (text) => {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', FEED_KEY, iv), ct = Buffer.concat([c.update(text, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
  };
  const reveal = (s) => {
    try { const b = Buffer.from(s, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', FEED_KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch { return ''; }
  };
  // Gardé → en mémoire : l'adresse en clair (ou « lost », et l'adresse chiffrée laissée telle quelle).
  const open1 = (f) => { if (!f.sealed) return f; const url = FEED_KEY ? reveal(f.sealed) : ''; if (!url) return { ...f, url: '', lost: true, error: LOST }; const { sealed, ...g } = f; return { ...g, url }; };
  const close1 = ({ lost, ...f }) => { if (lost || !FEED_KEY) { if (lost) delete f.url; return f; } const { url, ...g } = f; return { ...g, sealed: hide(url) }; };

  // ---------- ce qui est gardé ----------
  function read(person) {
    let text = '';
    try { text = fs.readFileSync(path.join(dirOf(person), 'liste.json'), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw fail(500, 'Les abonnements ne peuvent pas être lus sur le serveur'); }
    // Un fichier abîmé n'est jamais remplacé par une liste vide.
    let d = null;
    try { d = JSON.parse(text); } catch { /* plus bas */ }
    if (Array.isArray(d?.feeds)) {
      const feeds = d.feeds.map(open1);
      // Gardées en clair par une version précédente : chiffrées dès qu'on les relit.
      if (FEED_KEY && d.feeds.some((f) => f.url && !f.sealed)) write(person, feeds);
      return feeds;
    }
    log('error', 'agendas.illisibles', { raison: 'fichier abîmé' });
    throw fail(500, 'Les abonnements ne peuvent pas être lus sur le serveur');
  }
  function put(file, data) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file + '.tmp', data, { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
    } catch (e) { log('error', 'agendas.ecriture', { raison: e.code || e.message }); throw fail(507, 'Les abonnements n’ont pas pu être enregistrés sur le serveur'); }
  }
  const write = (person, feeds) => put(path.join(dirOf(person), 'liste.json'), JSON.stringify({ feeds: feeds.map(close1) }));
  const textOf = (person, id) => { try { return fs.readFileSync(path.join(dirOf(person), id + '.ics'), 'utf8'); } catch { return ''; } };
  // Ce qu'un abonnement devient pendant qu'on l'attend : la personne a pu le renommer, ou l'ôter.
  const note = (person, id, patch) => { const list = read(person), f = list.find((x) => x.id === id); if (!f) return null; Object.assign(f, typeof patch === 'function' ? patch(f) : patch); write(person, list); return f; };

  // ---------- aller chercher ----------
  const lookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!open && list.some((x) => inside(x.address))) return cb(Object.assign(new Error('adresse privée'), { code: 'EPRIVATE' }));
    return opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
  const WHY = { EPRIVATE: 'Cette adresse est celle de votre propre réseau : l’administrateur peut le permettre (FEEDS_PRIVATE)', ENOTFOUND: 'Aucun serveur à cette adresse', EAI_AGAIN: 'Aucun serveur à cette adresse', ECONNREFUSED: 'Ce serveur ne répond pas', ETIMEDOUT: 'Ce serveur ne répond pas', ECONNRESET: 'Ce serveur a coupé la connexion' };
  function ask(url, headers, left) {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!open && net.isIP(host) && inside(host)) throw fail(422, WHY.EPRIVATE);
    return new Promise((resolve, reject) => {
      const no = (e) => { clearTimeout(late); reject(e instanceof HttpError ? e : fail(e.code === 'EPRIVATE' ? 422 : 502, WHY[e.code] || (/CERT|SSL|TLS|self.signed|altname/i.test(e.code + e.message) ? 'Le certificat de ce serveur n’est pas valable' : 'Ce serveur ne répond pas'))); };
      const req = (url.protocol === 'https:' ? https : http).request(url, { lookup, agent: false, headers: { Accept: 'text/calendar, text/plain;q=0.8, */*;q=0.5', 'Accept-Encoding': 'gzip, deflate, br', 'User-Agent': 'Harfang', ...headers } }, (res) => {
        const status = res.statusCode, enc = String(res.headers['content-encoding'] || '').toLowerCase();
        if (status >= 300 && status < 400 && res.headers.location) { clearTimeout(late); res.resume(); return resolve({ status, to: res.headers.location }); }
        if (status !== 200) { clearTimeout(late); res.resume(); return resolve({ status }); }
        const body = /gzip|deflate/.test(enc) ? res.pipe(zlib.createUnzip()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res, parts = [];
        let n = 0;
        body.on('data', (c) => { n += c.length; if (n > TAKE) { req.destroy(); body.destroy(); no(fail(413, 'Cet agenda est trop gros')); } else parts.push(c); });
        body.on('end', () => { clearTimeout(late); resolve({ status, text: utf8(Buffer.concat(parts)), etag: String(res.headers.etag || '').slice(0, 200), modified: String(res.headers['last-modified'] || '').slice(0, 60) }); });
        body.on('error', no); res.on('error', no);
        return undefined;
      });
      const late = setTimeout(() => req.destroy(Object.assign(new Error('trop long'), { code: 'ETIMEDOUT' })), Math.max(1, left));
      req.on('error', no);
      req.end();
    });
  }
  // L'agenda qui se trouve à cette adresse. Rend null s'il n'a pas changé.
  async function fetchFeed(start, headers = {}, allowed = null) {
    const end = Date.now() + WAIT;
    let url = start;
    for (let hop = 0; hop <= HOPS; hop++) {
      if (allowed && !allowed(url.hostname)) throw fail(403, 'Ce serveur n’est pas autorisé par l’administrateur');
      const r = await ask(url, url.href === start.href ? headers : {}, end - Date.now());
      if (r.to) { try { url = new URL(r.to, url); } catch { throw fail(502, 'Ce serveur renvoie vers une adresse illisible'); } if (!/^https?:$/.test(url.protocol)) throw fail(502, 'Ce serveur renvoie vers une adresse illisible'); continue; }
      if (r.status === 304) return null;
      if (/(^|\.)google\.com$/i.test(url.hostname) && [401, 403, 404, 410].includes(r.status)) throw fail(422, GOOGLE);
      if (r.status === 401 || r.status === 403) throw fail(422, 'Cette adresse n’est pas publique : elle demande un mot de passe');
      if (r.status === 404 || r.status === 410) throw fail(422, 'Il n’y a pas d’agenda à cette adresse');
      if (r.status !== 200) throw fail(502, 'Ce serveur a répondu ' + r.status);
      if (!/^﻿?\s*BEGIN:VCALENDAR/i.test(r.text.slice(0, 2000))) throw fail(422, 'Cette adresse ne mène pas à un agenda (.ics)');
      const text = trimFeed(r.text);
      if (text.length > ROOM) throw fail(413, 'Cet agenda est trop gros');
      return { ...r, text };
    }
    throw fail(502, 'Ce serveur renvoie sans fin d’une adresse à l’autre');
  }
  // Ce que le fichier dit de lui-même : son nom, sa couleur, et quand le relire.
  function about(text) {
    const out = { name: '', color: '', every: USUAL };
    for (const line of unfold(text.slice(0, 6000))) {
      if (/^BEGIN:V(?:EVENT|TIMEZONE|TODO)/i.test(line)) break;
      const p = icsLine(line);
      if (!p) continue;
      if ((p.key === 'X-WR-CALNAME' || p.key === 'NAME') && !out.name) out.name = icsText(p.value).replace(/\s+/g, ' ').slice(0, NAMES);
      if ((p.key === 'COLOR' || p.key === 'X-APPLE-CALENDAR-COLOR') && /^#[0-9a-f]{6}/i.test(p.value.trim())) out.color = p.value.trim().slice(0, 7).toLowerCase();
      if (p.key === 'REFRESH-INTERVAL' || p.key === 'X-PUBLISHED-TTL') { const ms = durationMs(p.value); if (ms) out.every = Math.min(LATEST, Math.max(SOONEST, ms)); }
    }
    return out;
  }
  const going = new Map(); // abonnement → lecture en cours
  function refresh(person, feed) {
    const key = dirOf(person) + feed.id;
    if (!going.has(key)) going.set(key, (async () => {
      const url = tidyUrl(feed.url);
      try {
        if (!url) throw fail(422, feed.lost ? LOST : 'Cette adresse ne mène pas à un agenda (.ics)');
        const have = fs.existsSync(path.join(dirOf(person), feed.id + '.ics'));
        const r = await fetchFeed(url, have ? { ...(feed.etag ? { 'If-None-Match': feed.etag } : {}), ...(feed.modified ? { 'If-Modified-Since': feed.modified } : {}) } : {});
        // Google ne dit jamais si son fichier a changé, et y récrit l'heure de chaque événement : le même contenu n'est ni réécrit ni relu.
        const sum = r && sumOf(r.text);
        if (r) { if (!read(person).some((x) => x.id === feed.id)) return null; if (!have || sum !== feed.sum) { put(path.join(dirOf(person), feed.id + '.ics'), r.text); drop(key); } }
        const said = r && about(r.text);
        // Un abonnement venu d'ailleurs (voir adopt) prend le nom et la couleur que le fichier se donne, à moins d'avoir été renommé.
        return note(person, feed.id, (f) => ({ at: Date.now(), tried: Date.now(), error: '', ...(said ? { etag: r.etag, modified: r.modified, every: said.every, sum } : {}),
          ...(said && f.auto ? { name: said.name || f.name, color: said.color || f.color, auto: false } : {}) }));
      } catch (e) {
        log('info', 'agendas.echec', { utilisateur: mask(person), serveur: url?.hostname, raison: e.message });
        return note(person, feed.id, { tried: Date.now(), error: e instanceof HttpError ? e.message : 'Ce serveur ne répond pas' });
      }
    })().finally(() => going.delete(key)));
    return going.get(key);
  }
  const stale = (f) => Date.now() - Math.max(f.at || 0, f.error ? (f.tried || 0) - (f.every || USUAL) + AGAIN : 0) > (f.every || USUAL);

  // ---------- les événements ----------
  // Les agendas déjà lus, du moins au plus récemment servi : en nombre et en taille limités, un très gros n'en chasse pas cent petits.
  const ready = new Map(); // abonnement → { list, size }
  let held = 0;
  const drop = (key) => { const v = ready.get(key); if (v) { held -= v.size; ready.delete(key); } };
  function eventsOf(person, f) {
    const key = dirOf(person) + f.id;
    let got = ready.get(key);
    if (got) { ready.delete(key); ready.set(key, got); return got.list; }
    const text = textOf(person, f.id);
    let list = [];
    try { list = feedToJs(text, f.id).map(slim); } catch (e) { log('warn', 'agendas.lecture', { raison: e.message }); }
    got = { list, size: text.length };
    ready.set(key, got); held += got.size;
    for (const k of ready.keys()) { if (k === key || (ready.size <= READY && held <= HELD)) break; drop(k); }
    return list;
  }
  // Les rappels d'un agenda abonné ne sonnent pas ici : ils sont à qui le tient.
  // Les rappels d'un agenda abonné sont gardés, mais ne sont donnés que pour ceux dont la personne veut les rappels (« remind »).
  const slim = (e) => ({ ...e, ...(e.description?.length > 8000 ? { description: e.description.slice(0, 8000) + '…' } : {}), ...(e.participants && Object.keys(e.participants).length > 60 ? { participants: Object.fromEntries(Object.entries(e.participants).slice(0, 60)) } : {}) });
  const DAY = 86400e3;
  const about2 = (e) => { const a = e.utcStart ? Date.parse(e.utcStart) : wall(e.start); return [a - DAY, a + (durationMs(e.duration) || 0) + DAY]; };
  const within = (e, from, to) => {
    const [a, b] = about2(e);
    if (a > to) return Object.values(e.recurrenceOverrides || {}).some((x) => x?.start && wall(x.start) - DAY < to);
    if (!rulesOf(e).length && !e.recurrenceOverrides) return b >= from;
    const until = rulesOf(e)[0]?.until;
    return !until || wall(until) + (durationMs(e.duration) || 0) + DAY >= from || Object.keys(e.recurrenceOverrides || {}).some((k) => wall(k) + 40 * DAY >= from);
  };
  const shown = ({ etag, modified, auto, sum, sealed, lost, ...f }) => f;
  const quiet = (e) => { if (!e.alerts) return e; const { alerts, ...x } = e; return x; };
  return {
    off,
    list: (person) => read(person).map(shown),
    // « refreshing » : des agendas sont en train d'être relus ; la page redemandera.
    // « remind » : seulement les agendas dont la personne veut les rappels (voir public/reminders.js et lib/watch.js).
    async events(person, after, before, { remind = false } = {}) {
      const from = Date.parse(after), to = Date.parse(before);
      if (!(to > from) || to - from > 1500 * DAY) throw fail(400, 'Dates invalides');
      // (Une sauvegarde remise en place a la liste des abonnements, pas leur contenu.)
      const feeds = read(person).filter((f) => !remind || f.remind), empty = (f) => !f.at || !fs.existsSync(path.join(dirOf(person), f.id + '.ics')), never = feeds.filter((f) => empty(f) && (stale(f) || !f.error));
      for (const f of feeds) if (!empty(f) && stale(f)) refresh(person, f);
      // Le tout premier contenu vaut la peine d'être attendu un peu.
      if (never.length) await Promise.race([Promise.all(never.map((f) => refresh(person, f))), new Promise((r) => setTimeout(r, 6000))]);
      const now = read(person).filter((f) => !remind || f.remind), events = now.flatMap((f) => { const l = eventsOf(person, f).filter((e) => within(e, from, to)); return f.remind ? l : l.map(quiet); }).slice(0, 20000);
      return { feeds: now.map(shown), events, refreshing: now.some((f) => going.has(dirOf(person) + f.id)) };
    },
    async add(person, { url: typed, name = '', color = '' }, allowed = null) {
      const url = tidyUrl(typed), list = read(person);
      if (!url) throw fail(422, 'Adresse d’agenda invalide');
      if (list.length >= MOST) throw fail(409, 'Vous avez déjà beaucoup d’abonnements : retirez-en un');
      if (list.some((f) => f.url === url.href)) throw fail(409, 'Vous êtes déjà abonné à cet agenda');
      let r;
      try { r = await fetchFeed(url, {}, allowed); } catch (e) { log('info', 'agendas.refus', { utilisateur: mask(person), serveur: url.hostname, raison: e.message }); throw e; }
      const said = about(r.text), id = 'f' + crypto.randomBytes(8).toString('hex');
      const feed = { id, url: url.href, name: String(name).trim().slice(0, NAMES) || said.name || url.hostname, color: /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : said.color || '#2f9e8f', at: Date.now(), tried: Date.now(), error: '', etag: r.etag, modified: r.modified, every: said.every, sum: sumOf(r.text) };
      put(path.join(dirOf(person), id + '.ics'), r.text);
      const now = read(person);
      if (now.some((f) => f.url === url.href)) throw fail(409, 'Vous êtes déjà abonné à cet agenda');
      write(person, [...now, feed]);
      log('info', 'agendas.abonne', { utilisateur: mask(person), serveur: url.hostname });
      return { ...shown(feed), count: eventsOf(person, feed).length };
    },
    // Une adresse venue d'ailleurs (le champ CalDAV d'un compte, où elle ne pouvait pas marcher) : notée sans être lue, elle le sera à la
    // prochaine visite de l'agenda, comme un abonnement remis en place par une sauvegarde.
    adopt(person, { url: typed }) {
      const url = tidyUrl(typed), list = read(person);
      if (!url || list.length >= MOST || list.some((f) => f.url === url.href)) return null;
      const feed = { id: 'f' + crypto.randomBytes(8).toString('hex'), url: url.href, name: url.hostname, color: '#2f9e8f', at: 0, tried: 0, error: '', every: USUAL, auto: true };
      write(person, [...list, feed]);
      log('info', 'agendas.abonne', { utilisateur: mask(person), serveur: url.hostname });
      return shown(feed);
    },
    change(person, id, b) {
      const f = note(person, id, { ...(typeof b.name === 'string' && b.name.trim() ? { name: b.name.trim().slice(0, NAMES), auto: false } : {}), ...(/^#[0-9a-f]{6}$/i.test(b.color || '') ? { color: b.color.toLowerCase(), auto: false } : {}), ...(typeof b.remind === 'boolean' ? { remind: b.remind } : {}) });
      if (!f) throw fail(404, 'Cet abonnement n’existe plus');
      return shown(f);
    },
    async again(person, id) {
      const f = read(person).find((x) => x.id === id);
      if (!f) throw fail(404, 'Cet abonnement n’existe plus');
      const r = await refresh(person, f);
      if (!r) throw fail(404, 'Cet abonnement n’existe plus');
      return shown(r);
    },
    remove(person, id) {
      const list = read(person);
      if (!list.some((f) => f.id === id)) return;
      write(person, list.filter((f) => f.id !== id));
      drop(dirOf(person) + id);
      try { fs.unlinkSync(path.join(dirOf(person), id + '.ics')); } catch { /* il n'y en avait pas */ }
    },
    // Une personne supprimée : rien n'en reste.
    forget(person) { const dir = dirOf(person); for (const k of [...ready.keys()]) if (k.startsWith(dir)) drop(k); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}
