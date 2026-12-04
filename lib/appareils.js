// Les appareils connectés : une ligne par session ouverte (le genre d'appareil et de navigateur, quand elle a commencé, quand
// elle a servi pour la dernière fois), pour que la personne voie où elle est connectée et ferme ce qu'elle ne reconnaît pas : un
// téléphone perdu, un ordinateur prêté. Ni adresse IP ni nom : la personne n'y est qu'un numéro. Le fichier n'est réécrit
// qu'une fois par minute au plus, sauf quand une session commence ou se ferme.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DAY = 86400e3;
const MAX = 60; // sessions retenues par personne : au-delà, les plus anciennes sortent de la liste (sans être fermées)

// « iPhone · Safari », d'après ce que le navigateur dit de lui-même.
export function deviceOf(ua = '') {
  const s = String(ua);
  const dev = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Macintosh/.test(s) ? 'Mac' : /Windows/.test(s) ? 'Windows'
    : /CrOS/.test(s) ? 'Chromebook' : /Linux/.test(s) ? 'Linux' : '';
  const app = /Edg\//.test(s) ? 'Edge' : /Firefox\/|FxiOS/.test(s) ? 'Firefox' : /OPR\//.test(s) ? 'Opera' : /Chrome\/|CriOS/.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : '';
  return [dev, app].filter(Boolean).join(' · ');
}
// Le nom qu'une page donne à son propre appareil (elle sait reconnaître un iPad, qui se dit Mac) : du texte court, sans plus.
export const cleanLabel = (s) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 60);

export function devicesFile(dataDir, { log = () => {} } = {}) {
  const FILE = path.join(dataDir, 'appareils.json');
  const all = new Map(); // session → { sid, who, label, created, seen, exp, t, ep, lang }
  const cuts = new Map(); // personne → { at, keep } : ses sessions ouvertes avant « at » sont fermées, sauf « keep »
  const met = new Map(); // personne → la première fois qu'on l'a vue : une connexion d'ailleurs est alors « nouvelle »
  try {
    const o = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const x of Array.isArray(o.list) ? o.list : []) if (x?.sid && x.who && x.exp > Date.now()) all.set(x.sid, x);
    for (const [k, c] of Object.entries(o.cuts || {})) if (c?.at) cuts.set(k, c);
    for (const [k, at] of Object.entries(o.met || {})) if (Number(at) > 0) met.set(k, Number(at));
    for (const x of all.values()) if (!met.has(x.who)) met.set(x.who, x.created || Date.now());
  } catch { /* premier lancement */ }
  let timer = null, due = Infinity;
  const save = () => {
    clearTimeout(timer); timer = null; due = Infinity;
    const now = Date.now();
    for (const [k, x] of all) if (x.exp <= now) all.delete(k);
    // Une session ne vit pas plus d'un an : une coupure plus vieille ne ferme plus rien.
    for (const [k, c] of cuts) if (now - c.at > 366 * DAY) cuts.delete(k);
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(FILE + '.tmp', JSON.stringify({ v: 1, list: [...all.values()], cuts: Object.fromEntries(cuts), met: Object.fromEntries(met) }), { mode: 0o600 });
      fs.renameSync(FILE + '.tmp', FILE);
    } catch (e) { log('warn', 'appareils.ecriture', { raison: e.code || e.message }); }
  };
  // Écrire dans « ms » au plus tard (une écriture déjà prévue plus tôt suffit).
  const later = (ms = 60e3) => {
    if (timer && due <= Date.now() + ms) return;
    clearTimeout(timer);
    due = Date.now() + ms;
    timer = setTimeout(save, ms);
    timer.unref?.();
  };
  // Le numéro qu'une session montre à la page : on ne fait pas circuler la session elle-même.
  const pub = (x) => crypto.createHash('sha256').update('appareil:' + x.sid).digest('base64url').slice(0, 16);
  const mine = (who) => [...all.values()].filter((x) => x.who === who);
  return {
    // Une demande de cette session : on la note (son appareil, son échéance), une fois par minute au plus.
    seen(sid, who, { ua = '', exp = 0, t = 0, ep = 0, lang = '' } = {}) {
      if (!sid || !who) return;
      const now = Date.now();
      const x = all.get(sid);
      if (!met.has(who)) { met.set(who, now); later(1000); }
      if (!x || x.who !== who) {
        all.set(sid, { sid, who, label: deviceOf(ua), created: t || now, seen: now, exp, t, ep, ...(lang ? { lang } : {}) });
        const old = mine(who).sort((a, b) => a.seen - b.seen);
        for (const y of old.slice(0, Math.max(0, old.length - MAX))) all.delete(y.sid);
        return later(1000);
      }
      if (exp > x.exp) x.exp = exp;
      if (ep !== x.ep) { x.ep = ep; later(1000); }
      if (now - x.seen > 60e3) { x.seen = now; later(); }
    },
    // Les sessions de la personne, la plus récente d'abord. « here » : celle qui demande ; « alive » : celles que le serveur
    // accepte encore.
    list(who, here, alive = () => true) {
      const now = Date.now();
      return mine(who).filter((x) => x.exp > now && alive(x)).sort((a, b) => (b.sid === here) - (a.sid === here) || b.seen - a.seen)
        .map((x) => ({ id: pub(x), label: x.label, created: x.created, seen: x.seen, ...(x.sid === here ? { here: true } : {}) }));
    },
    find(who, id) { return mine(who).find((x) => pub(x) === id) || null; },
    // Cette personne est-elle déjà venue ? (Sinon, sa connexion n'a rien de « nouveau » à signaler.)
    knows: (who) => met.has(who),
    // La langue de ses appareils, celle du plus récent : c'est la sienne, pas celle de qui vient d'entrer.
    langOf: (who) => mine(who).filter((x) => x.lang).sort((a, b) => b.seen - a.seen)[0]?.lang || '',
    label(sid, label) { const x = all.get(sid), l = cleanLabel(label); if (x && l && x.label !== l) { x.label = l; later(1000); } },
    drop(sid) { if (sid && all.delete(sid)) later(1000); },
    // Toutes les autres sessions de la personne, qu'on oublie ; rendues pour qu'on les ferme.
    others(who, keep) {
      const out = mine(who).filter((x) => x.sid !== keep);
      for (const x of out) all.delete(x.sid);
      if (out.length) later(1000);
      return out;
    },
    // Serveur fixe (sans base de personnes) : « déconnecter mes autres appareils » ferme toutes les sessions ouvertes avant
    // maintenant, sauf celle-ci, qu'elles soient dans la liste ou non.
    // Une session ouverte dans la milliseconde même de la coupure est fermée aussi ; celles d'après portent une heure plus tardive
    // (voir « stamp »), même si l'horloge n'a pas encore avancé.
    cut(who, keep) { cuts.set(who, { at: Date.now(), keep }); save(); },
    cutOff(who, o) { const c = cuts.get(who); return !!c && (o.t || 0) <= c.at && o.sid !== c.keep; },
    stamp(who) { return Math.max(Date.now(), (cuts.get(who)?.at || 0) + 1); },
    // À l'arrêt : ce qui attendait d'être écrit l'est maintenant ; rien d'autre.
    flush() { if (timer) save(); },
  };
}

// Les routes de la liste, communes aux deux modes. « gone » : ce qu'il faut faire de plus quand une session se ferme (ses
// notifications, avec les comptes locaux) ; « othersOut » : fermer toutes les autres sessions de la personne.
export function deviceRoutes({ devices, closeSid, json, readJson, HttpError, log }) {
  return async (req, res, p, url, { who, sid, alive, gone = () => {}, othersOut }) => {
    if (p === '/api/appareils' && req.method === 'GET') {
      devices.label(sid, url.searchParams.get('ici'));
      return json(res, 200, { devices: devices.list(who, sid, alive) });
    }
    if (p === '/api/appareils/fermer' && req.method === 'POST') {
      const b = await readJson(req, 2000), x = devices.find(who, String(b.id || ''));
      if (!x) throw new HttpError(404, 'Cet appareil n’est plus connecté');
      if (x.sid === sid) throw new HttpError(400, 'Pour cet appareil-ci, utilisez « Se déconnecter »');
      closeSid(x.sid);
      devices.drop(x.sid);
      await gone(x);
      log('info', 'appareil.deconnecte', { utilisateur: req.user, appareil: x.label });
      return json(res, 200, { ok: true });
    }
    if (p === '/api/appareils/fermer-autres' && req.method === 'POST') return othersOut(await readJson(req, 4000));
    throw new HttpError(404, 'Introuvable');
  };
}
