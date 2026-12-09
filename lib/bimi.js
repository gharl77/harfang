// Les logos BIMI : un domaine qui protège son nom (DMARC à « quarantine » ou « reject », pour tout son courrier) peut publier son
// logo dans ses DNS (default._bimi.<domaine>). Harfang le montre à la place des initiales, pour un message dont la signature
// DMARC passe. Le serveur le cherche une fois par jour et par domaine, par le même chemin que le relais d'images (jamais une
// adresse du réseau de la maison). C'est un SVG : il n'est servi qu'en image, sans rien qui puisse s'y exécuter.
import dns from 'node:dns/promises';

const HIT = 86400e3, MISS = 6 * 3600e3, MOST = 32 * 1024, KEEP = 2000, WAIT = 4000;
const DOMAIN = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;

// Un SVG, et rien qui puisse s'y exécuter ou aller chercher ailleurs (SVG Tiny PS, que demande BIMI, n'en a pas).
export function svgOf(b) {
  const s = Buffer.from(b).toString('utf8');
  const start = s.replace(/^﻿/, '').replace(/^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*/i, '');
  if (!/^<svg[\s>]/i.test(start) || /<script|<foreignObject|<!DOCTYPE|<!ENTITY|\bon[a-z]+\s*=|javascript:|(?:xlink:)?href\s*=\s*["']\s*(?!#)/i.test(s)) return '';
  return 'image/svg+xml';
}
// « v=BIMI1; l=https://… » → { v, l }.
export const tagsOf = (record) => Object.fromEntries(String(record).split(';').map((x) => x.split('=')).filter((x) => x.length >= 2)
  .map(([k, ...v]) => [k.trim().toLowerCase(), v.join('=').trim()]));
// « mail.exemple.co.uk » → le domaine, puis ses parents (jusqu'à deux étiquettes).
const parents = (d) => { const l = d.split('.'); return l.slice(0, -1).map((_, i) => l.slice(i).join('.')); };

// « fetchBytes(url, check) » : celui du relais d'images (relais.js). « resolver » : de quoi lire les DNS (pour les essais).
export function createBimi({ fetchBytes, log = () => {}, env = process.env, resolver = dns, now = Date.now } = {}) {
  const off = /^(0|non|no|off|false)$/i.test(String(env.BIMI || '').trim());
  const known = new Map(), pending = new Map();
  async function txt(name) {
    let timer;
    try {
      const list = await Promise.race([resolver.resolveTxt(name), new Promise((_, no) => { timer = setTimeout(() => no(new Error('délai')), WAIT); })]);
      return list.map((x) => [].concat(x).join(''));
    } catch { return []; } finally { clearTimeout(timer); }
  }
  async function first(prefix, domain, version) {
    const wanted = new RegExp(`^\\s*v\\s*=\\s*${version}\\s*(?:;|$)`, 'i');
    for (const d of parents(domain)) {
      const hit = (await txt(prefix + d)).find((x) => wanted.test(x));
      if (hit) return tagsOf(hit);
    }
    return null;
  }
  async function look(domain) {
    const dmarc = await first('_dmarc.', domain, 'DMARC1');
    if (!dmarc || !['quarantine', 'reject'].includes(String(dmarc.p || '').toLowerCase()) || Number(dmarc.pct ?? 100) < 100) return null;
    const bimi = await first('default._bimi.', domain, 'BIMI1');
    let u;
    try { u = new URL(bimi?.l || ''); } catch { return null; }
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    try {
      const got = await fetchBytes(u, svgOf, MOST);
      return got.data.length <= MOST ? got : null;
    } catch (e) { log('debug', 'bimi.logo', { domaine: domain, raison: e.message }); return null; }
  }
  // Le logo d'un domaine ({ type, data }), ou null ; une demande à la fois par domaine.
  function logoOf(domain) {
    const k = String(domain || '').trim().toLowerCase(), had = known.get(k);
    if (off || !DOMAIN.test(k)) return Promise.resolve(null);
    if (had && now() - had.at < (had.logo ? HIT : MISS)) return Promise.resolve(had.logo);
    // Quelques recherches à la fois, pour tout le serveur : des milliers de domaines demandés d'un coup ne font pas de Harfang un
    // outil pour frapper ailleurs. Ce qui ne trouve pas de place se redemandera (rien n'est gardé).
    if (!pending.has(k) && pending.size >= 8) return Promise.resolve(null);
    if (!pending.has(k)) {
      pending.set(k, look(k).then((logo) => {
        known.delete(k);
        known.set(k, { at: now(), logo });
        if (known.size > KEEP) known.delete(known.keys().next().value);
        return logo;
      }).finally(() => pending.delete(k)));
    }
    return pending.get(k);
  }
  async function serve(req, res, url) {
    const logo = await logoOf(url.searchParams.get('d'));
    if (!logo) { res.writeHead(404, { 'Cache-Control': 'private, max-age=21600' }); return res.end(); }
    res.writeHead(200, { 'Content-Type': logo.type, 'Content-Length': logo.data.length, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
    return res.end(req.method === 'HEAD' ? undefined : logo.data);
  }
  return { off, logoOf, serve };
}
