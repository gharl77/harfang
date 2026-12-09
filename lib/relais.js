// Relais d'images : quand on affiche les images d'un courriel, c'est le serveur Harfang qui va les chercher, pas l'appareil.
// L'expéditeur voit le serveur : ni l'appareil, ni son navigateur, ni son adresse quand on est ailleurs qu'à la maison. Il peut
// encore savoir que le message a été ouvert.
// Ne passent que des images, reconnues à leurs premiers octets (pas à ce qu'en dit l'autre serveur), d'une taille raisonnable,
// et jamais d'une adresse du réseau de la maison ou du serveur lui-même (comme pour les agendas abonnés, voir agendas.js) :
// un courriel ne doit pas pouvoir s'en servir pour frapper à une porte de l'intérieur.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import { inside } from './agendas.js';

const ROOM = 10e6, WAIT = 15e3, HOPS = 5, LONG = 4000; // octets par image ; délai pour l'avoir ; redirections suivies ; longueur d'une adresse
const EACH = 8, ALL = 32, QUEUE = 400;                 // images cherchées à la fois, par personne et en tout ; en attente
const MANY = 3000, SPAN = 10 * 60e3;                    // images par personne, par dix minutes
const KEEP = 'private, max-age=604800';                 // le navigateur garde l'image une semaine : la rouvrir ne redemande rien

// Ce que sont ces octets, d'après leur début. Un SVG (qui peut contenir du code), ou tout ce qu'on ne reconnaît pas, ne passe pas.
export function sniff(b) {
  if (!b || b.length < 4) return '';
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (/^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return 'image/gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 4, 8) === 'ftyp') {
    // Les marques d'un fichier ISO (AVIF, mais aussi vidéos et HEIC) : AVIF seulement.
    const size = Math.min(b.readUInt32BE(0), b.length, 64), brands = [];
    for (let i = 8; i + 4 <= size; i += 4) if (i !== 12) brands.push(b.toString('latin1', i, i + 4));
    if (brands.some((x) => x === 'avif' || x === 'avis')) return 'image/avif';
    return '';
  }
  if (b[0] === 0x42 && b[1] === 0x4d && b.length >= 26 && b.readUInt32LE(6) === 0) return 'image/bmp';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
  return '';
}

// « wait » : le délai pour avoir une image (plus court pour les essais).
export function createRelay({ log = () => {}, HttpError, env = process.env, wait = WAIT } = {}) {
  const off = /^(0|non|no|off|false)$/i.test(String(env.IMAGE_PROXY || '').trim());
  // Pour des images du réseau de la maison (rare), ou pour les essais : l'administrateur peut le permettre.
  const open = /^(1|oui|yes|on|true)$/i.test(String(env.IMAGE_PROXY_PRIVATE || '').trim());
  const fail = (status, why) => Object.assign(new Error(why), { status, relay: true });

  // ---------- aller chercher ----------
  // L'adresse est vérifiée au moment même de s'y connecter : un nom qui changerait d'adresse entre-temps n'y gagne rien.
  const lookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!open && list.some((x) => inside(x.address))) return cb(Object.assign(new Error('adresse privée'), { code: 'EPRIVATE' }));
    return opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
  function ask(url, left, room = ROOM) {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!open && net.isIP(host) && inside(host)) return Promise.reject(fail(403, 'adresse privée'));
    return new Promise((resolve, reject) => {
      let done = false;
      const end = (fn, v) => { if (done) return; done = true; clearTimeout(late); fn(v); };
      // Ni témoin, ni « Referer », ni rien de la personne : ce que demanderait n'importe quel logiciel de courriel.
      const req = (url.protocol === 'https:' ? https : http).request(url, { lookup, agent: false, headers: {
        Accept: 'image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8,*/*;q=0.5', 'Accept-Encoding': 'gzip, deflate, br', 'User-Agent': 'Mozilla/5.0 (compatible; Harfang)' } }, (res) => {
        const status = res.statusCode, enc = String(res.headers['content-encoding'] || '').toLowerCase();
        if (status >= 300 && status < 400 && res.headers.location) { res.resume(); return end(resolve, { to: String(res.headers.location) }); }
        if (status !== 200) { res.resume(); return end(reject, fail(404, 'réponse ' + status)); }
        if (Number(res.headers['content-length']) > room) { res.destroy(); req.destroy(); return end(reject, fail(413, 'trop grosse')); }
        const body = /gzip|deflate/.test(enc) ? res.pipe(zlib.createUnzip()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res, parts = [];
        let n = 0;
        body.on('data', (c) => { n += c.length; if (n > room) { req.destroy(); body.destroy(); end(reject, fail(413, 'trop grosse')); } else parts.push(c); });
        body.on('end', () => end(resolve, { data: Buffer.concat(parts) }));
        body.on('error', (e) => end(reject, fail(404, e.code || e.message)));
        res.on('error', (e) => end(reject, fail(404, e.code || e.message)));
        return undefined;
      });
      const late = setTimeout(() => { req.destroy(); end(reject, fail(404, 'trop long')); }, Math.max(1, left));
      req.on('error', (e) => end(reject, e.code === 'EPRIVATE' ? fail(403, 'adresse privée') : fail(404, e.code || e.message)));
      req.end();
    });
  }
  // L'image qui se trouve à cette adresse, en suivant quelques redirections, chacune vérifiée. « check » dit ce que sont les
  // octets reçus (une image, par défaut ; un logo SVG pour bimi.js), ou rien s'ils ne conviennent pas.
  // « room » : la taille permise (un logo est bien plus petit qu'une image).
  async function fetchBytes(start, check = sniff, room = ROOM) {
    const until = Date.now() + wait;
    let url = start;
    for (let hop = 0; hop <= HOPS; hop++) {
      const r = await ask(url, until - Date.now(), room);
      if (r.to) {
        try { url = new URL(r.to, url); } catch { throw fail(404, 'redirection illisible'); }
        if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw fail(404, 'redirection refusée');
        url.hash = '';
        continue;
      }
      const type = check(r.data);
      if (!type) throw fail(415, 'pas une image');
      return { type, data: r.data };
    }
    throw fail(404, 'trop de redirections');
  }

  // ---------- partager ----------
  // Une lettre d'information compte des dizaines d'images : elles attendent leur tour, et personne ne prend toute la place.
  const busy = new Map(), recent = new Map(), waiting = [];
  let running = 0;
  const free = (who) => running < ALL && (busy.get(who) || 0) < EACH;
  const take = (who) => { running++; busy.set(who, (busy.get(who) || 0) + 1); };
  function slot(who) {
    if (free(who)) { take(who); return Promise.resolve(); }
    if (waiting.length >= QUEUE) return Promise.reject(fail(429, 'trop d’images à la fois'));
    return new Promise((ok, no) => {
      const w = { who, ok, timer: setTimeout(() => { const i = waiting.indexOf(w); if (i >= 0) waiting.splice(i, 1); no(fail(429, 'attente trop longue')); }, wait) };
      waiting.push(w);
    });
  }
  function release(who) {
    running--;
    const n = (busy.get(who) || 1) - 1;
    if (n) busy.set(who, n); else busy.delete(who);
    for (let i = 0; i < waiting.length && running < ALL; i++) {
      const w = waiting[i];
      if (!free(w.who)) continue;
      waiting.splice(i--, 1);
      clearTimeout(w.timer);
      take(w.who);
      w.ok();
    }
  }
  function counted(who) {
    const now = Date.now();
    let r = recent.get(who);
    if (!r || now - r.since > SPAN) {
      r = { since: now, n: 0 };
      recent.set(who, r);
      if (recent.size > 2000) for (const [k, v] of recent) if (now - v.since > SPAN) recent.delete(k);
    }
    if (++r.n > MANY) throw fail(429, 'trop d’images');
  }

  // ---------- répondre ----------
  // « who » : la personne connectée. Une réponse d'erreur n'a pas de corps : l'image ne s'affiche simplement pas.
  const refuse = (res, status) => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': status === 429 ? 'no-store' : 'private, max-age=300' }); res.end(); };
  async function serve(req, res, url, who) {
    if (off) throw new HttpError(404, 'Introuvable');
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Méthode non permise');
    const raw = url.searchParams.get('u') || '';
    let target = null;
    try { target = raw.length <= LONG ? new URL(raw) : null; } catch { /* illisible */ }
    if (!target || !/^https?:$/.test(target.protocol) || !target.hostname || target.username || target.password) return refuse(res, 400);
    target.hash = '';
    try {
      counted(who);
      await slot(who);
      let r;
      try { r = await fetchBytes(target); } finally { release(who); }
      // Rien de ce qui vient d'ailleurs ne doit pouvoir s'exécuter ici, même ouvert seul dans un onglet.
      res.writeHead(200, { 'Content-Type': r.type, 'Content-Length': r.data.length, 'Cache-Control': KEEP, 'Content-Security-Policy': "default-src 'none'; sandbox" });
      return res.end(req.method === 'HEAD' ? undefined : r.data);
    } catch (e) {
      if (!e.relay) throw e;
      log('debug', 'relais.refus', { statut: e.status, raison: e.message });
      return refuse(res, e.status);
    }
  }
  return { off, open, serve, fetchImage: (start) => fetchBytes(start), fetchBytes: (start, check, room) => fetchBytes(start, check, room) };
}
