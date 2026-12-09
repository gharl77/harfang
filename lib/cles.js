// Harfang — clés d'accès (WebAuthn) : Face ID, Touch ID, Windows Hello, une clé de sécurité.
//
// Harfang ne garde d'une clé que sa partie publique, et ce qu'elle ouvre — les identifiants du serveur de courriel, ou la clé de
// données d'une personne en mode comptes locaux — chiffré par un secret que seul l'appareil sait refaire (l'extension « PRF » de
// WebAuthn), et qui ne fait que passer. Une copie du dossier de données ne suffit donc pas à s'en servir, pas plus qu'avec un mot de
// passe ; un appareil qui ne sait pas faire ce secret n'est pas accepté. Ni le visage ni l'empreinte ne quittent l'appareil. Le mot
// de passe reste toujours possible.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
// Le même sel pour toutes les clés : le secret qu'en tire l'appareil est propre à chacune.
export const PRF_SALT = sha256('Harfang · clé d’accès · v1').toString('base64url');
const KINDS = { [-7]: 'ec', [-8]: 'ed25519', [-257]: 'rsa' };
const ASK_MS = 3 * 60e3; // le temps de passer son doigt ou son visage
export const PENDING_MS = 15 * 60e3; // une clé créée dont l'appareil n'a pas encore donné son secret
export const MAX_KEYS = 20; // par personne
const NO_PRF = 'Cet appareil ne donne pas le secret qu’il faut à Harfang';

export function createKeys({ HttpError }) {
  const refused = (msg = 'Clé d’accès refusée', status = 400) => new HttpError(status, msg);
  // Une valeur base64url venue de la page, d'une taille raisonnable.
  const bytes = (s, max) => {
    const t = String(s ?? '');
    if (!t || t.length > Math.ceil((max * 4) / 3) + 2 || !/^[A-Za-z0-9_-]+$/.test(t)) throw refused();
    return Buffer.from(t, 'base64url');
  };
  const pending = new Map(); // défi → { exp, kind, rpId, who, from }
  const take = (c, kind, site, who) => {
    const x = typeof c === 'string' ? pending.get(c) : null;
    if (x) pending.delete(c); // un défi ne sert qu'une fois
    if (!x || x.exp < Date.now() || x.kind !== kind || x.rpId !== site.rpId || x.who !== who) throw refused('Demande expirée : recommencez');
  };
  // Ce que le navigateur a signé : le défi, pour cette page-ci.
  const client = (raw, type, site) => {
    let c;
    try { c = JSON.parse(raw.toString('utf8')); } catch { throw refused(); }
    if (c?.type !== type || c.origin !== site.origin || c.crossOrigin === true || typeof c.challenge !== 'string') throw refused();
    return c.challenge;
  };
  // Ce que l'appareil a signé : pour ce site, la personne présente et reconnue (visage, empreinte ou code de l'appareil).
  const device = (data, site) => {
    if (data.length < 37 || !crypto.timingSafeEqual(data.subarray(0, 32), sha256(site.rpId))) throw refused();
    if (!(data[32] & 0x01)) throw refused();
    if (!(data[32] & 0x04)) throw refused('L’appareil n’a pas vérifié qui vous êtes (visage, empreinte ou code)', 403);
    return { flags: data[32], count: data.readUInt32BE(33) };
  };
  // La clé de chiffrement tirée du secret de l'appareil : 32 octets, jamais gardés.
  const keyOf = (prf, id) => {
    if (!prf) throw refused(NO_PRF);
    const p = bytes(prf, 64);
    if (p.length !== 32) throw refused(NO_PRF);
    return Buffer.from(crypto.hkdfSync('sha256', p, Buffer.from(id), 'harfang:cle-acces', 32));
  };

  return {
    salt: PRF_SALT,
    // Le site, tel que le navigateur le nomme : la clé lui est attachée. Il faut un nom (une adresse IP n'en est pas un) et HTTPS
    // (sauf « localhost », pour les essais) ; la demande doit venir de la page même.
    site(req) {
      const o = String(req.headers.origin || ''), from = req.headers['sec-fetch-site'];
      if (from && from !== 'same-origin') throw refused();
      let u;
      try { u = new URL(o); } catch { throw refused('Les clés d’accès demandent une adresse par nom, en HTTPS'); }
      const local = u.hostname === 'localhost' || u.hostname.endsWith('.localhost');
      if (u.origin !== o || /^[\d.]+$|^\[/.test(u.hostname) || !(u.protocol === 'https:' || (u.protocol === 'http:' && local))) {
        throw refused('Les clés d’accès demandent une adresse par nom (pas une adresse IP), en HTTPS');
      }
      return { origin: o, rpId: u.hostname };
    },
    // Un défi à signer : « create » (nouvelle clé), « finish » (son secret, ensuite), « login ». « who » : à qui il est promis.
    // « from » : d'où vient la demande, quand personne n'est connecté ; une seule source n'en obtient pas des milliers.
    ask(kind, site, who = '', from = '') {
      const now = Date.now();
      let mine = 0;
      for (const [k, v] of pending) { if (v.exp < now) pending.delete(k); else if (from && v.from === from) mine++; }
      if (pending.size >= 5000 || mine >= 30) throw refused('Trop de demandes : réessayez dans un instant', 429);
      const c = crypto.randomBytes(32).toString('base64url');
      pending.set(c, { exp: now + ASK_MS, kind, rpId: site.rpId, who, from });
      return c;
    },
    // Une clé que l'appareil vient de créer : sa partie publique (donnée par le navigateur), son numéro, vérifiés.
    created(b, site, who) {
      const raw = bytes(b.clientDataJSON, 4096), data = bytes(b.authenticatorData, 4096), id = bytes(b.id, 1023), pk = bytes(b.publicKey, 2048), alg = Number(b.publicKeyAlgorithm);
      take(client(raw, 'webauthn.create', site), 'create', site, who);
      const { flags, count } = device(data, site);
      if (!(flags & 0x40) || data.length < 55 + id.length || data.readUInt16BE(53) !== id.length || !data.subarray(55, 55 + id.length).equals(id)) throw refused();
      let key;
      try { key = crypto.createPublicKey({ key: pk, format: 'der', type: 'spki' }); } catch { throw refused(); }
      if (!KINDS[alg] || key.asymmetricKeyType !== KINDS[alg] || (alg === -7 && key.asymmetricKeyDetails?.namedCurve !== 'prime256v1')) throw refused('Ce genre de clé n’est pas pris en charge');
      return { id: id.toString('base64url'), pk: pk.toString('base64url'), alg, count };
    },
    // Une signature de la clé : le bon site, le bon défi, la personne reconnue. Rend le compteur de l'appareil.
    signed(b, site, rec, kind, who = '') {
      const raw = bytes(b.clientDataJSON, 4096), data = bytes(b.authenticatorData, 4096), sig = bytes(b.signature, 1024);
      take(client(raw, 'webauthn.get', site), kind, site, who);
      const { count } = device(data, site);
      let good = false;
      try {
        const key = crypto.createPublicKey({ key: Buffer.from(rec.pk, 'base64url'), format: 'der', type: 'spki' }), what = Buffer.concat([data, sha256(raw)]);
        good = rec.alg === -8 ? crypto.verify(null, what, key, sig) : crypto.verify('sha256', what, rec.alg === -7 ? { key, dsaEncoding: 'der' } : key, sig);
      } catch { good = false; }
      if (!good) throw refused('Clé d’accès refusée', 401);
      // Un compteur qui ne monte plus trahit une copie de la clé (bien des appareils, ceux d'Apple compris, n'en tiennent pas : zéro).
      if ((count || rec.count) && count <= rec.count) throw refused('Cette clé d’accès semble avoir été copiée : elle est refusée', 401);
      return count;
    },
    // Ce que la clé ouvre, chiffré par le secret de l'appareil.
    lock(prf, id, secret) {
      const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', keyOf(prf, id), iv);
      c.setAAD(Buffer.from(id));
      const ct = Buffer.concat([c.update(secret), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
    },
    unlock(prf, id, wrapped) {
      const k = keyOf(prf, id);
      try {
        const b = Buffer.from(wrapped, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
        d.setAAD(Buffer.from(id));
        d.setAuthTag(b.subarray(12, 28));
        return Buffer.concat([d.update(b.subarray(28)), d.final()]);
      } catch { throw refused('Clé d’accès refusée', 401); }
    },
    // Le nom que la page donne à l'appareil (« iPhone · Safari »).
    label: (s) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 60) || 'Appareil',
  };
}

// Les clés du mode à serveur fixe : un petit fichier, lisible de Harfang seul. On n'y lit le nom de personne : chacune y est
// désignée par un numéro qu'on ne peut refaire sans la clé du serveur.
export function keyFile(dataDir, HttpError) {
  const file = path.join(dataDir, 'cles-acces.json');
  let list = null;
  const load = () => {
    if (!list) try { list = JSON.parse(fs.readFileSync(file, 'utf8')).keys || []; } catch { list = []; }
    return list;
  };
  const save = () => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ v: 1, keys: list }), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  const fresh = (k) => k.wrapped || Date.now() - k.created < PENDING_MS;
  return {
    get: (id) => load().find((k) => k.id === id) || null,
    // Celles qui ouvrent quelque chose ; « all » : avec celles qui attendent encore leur secret.
    list: (who, all = false) => load().filter((k) => k.who === who && (all ? fresh(k) : k.wrapped)),
    add(who, rec) {
      list = load().filter(fresh);
      const same = list.find((k) => k.id === rec.id);
      if (same && same.who !== who) throw new HttpError(409, 'Clé d’accès refusée');
      if (!same && list.filter((k) => k.who === who).length >= MAX_KEYS) throw new HttpError(409, 'Vous avez déjà ' + MAX_KEYS + ' clés d’accès : retirez-en une d’abord');
      list = list.filter((k) => k.id !== rec.id);
      list.push({ ...rec, who, created: Date.now(), used: null, wrapped: null });
      save();
    },
    lock(who, id, wrapped) { const k = load().find((x) => x.id === id && x.who === who); if (!k) return false; k.wrapped = wrapped; save(); return true; },
    // « at » : null pour le compteur seul.
    used(id, count, at = Date.now()) { const k = load().find((x) => x.id === id); if (k) { k.count = count; if (at) k.used = at; save(); } },
    remove(who, id) { const n = load().length; list = list.filter((k) => !(k.id === id && k.who === who)); if (n === list.length) return false; save(); return true; },
  };
}
// Ce que la page voit d'une clé.
export const pubKey = (k) => ({ id: k.id, label: k.label, created: k.created, used: k.used || null, site: k.rp || '', ...(k.wrapped ? {} : { pending: true }) });

// Les parcours, les mêmes dans les deux modes. Chaque mode donne :
// - store : son registre (keyFile, ou la table de la base des comptes locaux) ;
// - handle(who) : le numéro de la personne remis à l'appareil (« user.id »), qu'il rend à la connexion ;
// - enter(rec, secret, req, res, remember, used) : ouvre la session de la personne dont la clé vient d'ouvrir le secret, et
//   appelle « used » une fois entrée.
export function keyRoutes({ HttpError, json, readJson, log, mask, takeTry, clientIp, ipKey, keys, store, handle, enter }) {
  const UNKNOWN = 'Cette clé d’accès n’est pas connue de Harfang : connectez-vous avec votre mot de passe.';
  const mine = (who, id) => { const k = typeof id === 'string' ? store.get(id) : null; if (!k || k.who !== who) throw new HttpError(404, 'Clé d’accès introuvable'); return k; };
  return {
    // Sans session : un défi, puis la connexion. Rend faux pour une autre adresse.
    async guest(req, res, p) {
      if (req.method !== 'POST') return false;
      if (p === '/api/cles/defi') {
        const site = keys.site(req);
        json(res, 200, { challenge: keys.ask('login', site, '', 'ip:' + ipKey(clientIp(req))), rpId: site.rpId, salt: keys.salt });
        return true;
      }
      if (p !== '/api/cles/connexion') return false;
      const ip = clientIp(req), done = takeTry('k:' + ipKey(ip));
      try {
        const b = await readJson(req, 3e4), site = keys.site(req);
        const rec = typeof b.id === 'string' ? store.get(b.id) : null;
        if (!rec?.wrapped || rec.rp !== site.rpId || b.userHandle !== handle(rec.who)) throw new HttpError(401, UNKNOWN);
        const count = keys.signed(b, site, rec, 'login'), secret = keys.unlock(b.prf, rec.id, rec.wrapped);
        store.used(rec.id, count, null); // le compteur monte, même si le serveur de courriel refuse ensuite
        await enter(rec, secret, req, res, !!b.remember, () => store.used(rec.id, count));
        done(true);
        return true;
      } catch (e) {
        done(e.status === 401 || e.status === 403 ? false : undefined);
        log('warn', 'connexion.echec', { ip, par: 'clé', raison: e.message });
        throw e;
      } finally { done(); }
    },
    // Avec une session : « who », la personne ; « name » et « display », ce que l'appareil montrera ; « secret() », ce que ses clés
    // ouvrent.
    // « fresh » : la session vient de s'ouvrir ; sinon « confirm(motDePasse) » vérifie le mot de passe avant qu'une clé soit gardée.
    async signed(req, res, p, { who, name, display, secret, fresh = true, confirm = null }) {
      const ask = !fresh && !!confirm;
      if (p === '/api/cles' && req.method === 'GET') { json(res, 200, { keys: store.list(who, true).map(pubKey), user: handle(who), ...(ask ? { password: true } : {}) }); return true; }
      if (req.method !== 'POST') throw new HttpError(404, 'Introuvable');
      const b = await readJson(req, 3e4);
      if (p === '/api/cles/retirer') {
        if (!store.remove(who, String(b.id || ''))) throw new HttpError(404, 'Clé d’accès introuvable');
        log('info', 'cle.retiree', { utilisateur: mask(name) });
        json(res, 200, { ok: true });
        return true;
      }
      const site = keys.site(req);
      if (p === '/api/cles/creer') {
        // Celles que cet appareil a peut-être déjà : il le dira, plutôt que d'en faire une deuxième.
        const all = store.list(who, true).filter((k) => k.rp === site.rpId);
        json(res, 200, { challenge: keys.ask('create', site, who), rp: { id: site.rpId, name: 'Harfang' }, user: { id: handle(who), name, displayName: display || name }, exclude: all.map((k) => k.id), salt: keys.salt });
        return true;
      }
      if (p === '/api/cles/enregistrer') {
        if (ask) await confirm(b.password);
        const rec = keys.created(b, site, who);
        // Le secret, s'il est déjà là, est vérifié avant que la clé soit gardée.
        const wrapped = b.prf ? keys.lock(b.prf, rec.id, secret()) : null;
        store.add(who, { ...rec, label: keys.label(b.label), rp: site.rpId });
        if (wrapped) store.lock(who, rec.id, wrapped);
        log('info', 'cle.ajoutee', { utilisateur: mask(name), ...(wrapped ? {} : { secret: 'a-suivre' }) });
        json(res, 200, wrapped ? { key: pubKey(store.get(rec.id)) } : { needPrf: true, id: rec.id });
        return true;
      }
      // Le secret d'une clé : celle qu'on vient de créer, ou l'une des siennes que cet appareil a déjà (pour la remettre à jour).
      if (p === '/api/cles/suite') {
        const ids = (b.id ? [mine(who, b.id)] : store.list(who, true)).filter((k) => k.rp === site.rpId).map((k) => k.id);
        if (!ids.length) throw new HttpError(404, 'Clé d’accès introuvable');
        json(res, 200, { challenge: keys.ask('finish', site, who), allow: ids, salt: keys.salt });
        return true;
      }
      if (p === '/api/cles/terminer') {
        const rec = mine(who, b.id);
        if (rec.rp !== site.rpId || (b.userHandle && b.userHandle !== handle(who))) throw new HttpError(400, 'Clé d’accès refusée');
        // Un refus ici ne ferme pas la session de la personne (401 la fermerait).
        let count;
        try { count = keys.signed(b, site, rec, 'finish', who); } catch (e) { throw e.status === 401 ? new HttpError(403, e.message) : e; }
        store.lock(who, rec.id, keys.lock(b.prf, rec.id, secret()));
        store.used(rec.id, count, null);
        log('info', 'cle.prete', { utilisateur: mask(name) });
        json(res, 200, { key: pubKey(store.get(rec.id)) });
        return true;
      }
      throw new HttpError(404, 'Introuvable');
    },
  };
}
