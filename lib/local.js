// Mode comptes locaux : chaque personne se connecte à Harfang et y rattache ses comptes de courriel.
// Routes de connexion, comptes de courriel, administration ; le courriel lui-même est servi par server.js.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openStore } from './store.js';
import { createBackup } from './backup.js';
import { createPusher } from './webpush.js';
import { createOauth } from './oauth.js';
import { createWatch } from './watch.js';
import { MOST_AT_ONCE, transfer } from './passage.js';
import { base32, totpOk } from './totp.js';
import { createKeys, keyRoutes } from './cles.js';
import { fromNearby, langOf } from './connexions.js';
import { detailOf } from '../public/notice.js';
import { publishedAt } from '../public/ical.js';
import { privateHost } from './agendas.js';
import { guardHost, guardHosts, trustHost } from './voisins.js';

export function createLocal(deps) {
  const { HttpError, log, mask, json, readJson, readBody, cookies, seal, unseal, closeToken, cookieHeader, clientIp, ipKey, takeTry, device, samePerson, devices, deviceApi, versions,
    handleMail, handleFeeds, book, tasks, feeds, relay, bimi, translator, spell = null, assistant, fileLinks, rules, sweeps = null, once, toolsOf, follow, signInAlert, unseen, jmapSession, imapFor, renewable, DATA_DIR, VERSION, BUILD, KEY, COOKIE, DAY, FORGET, recentIssues, recentPushes, speed } = deps;
  const store = openStore(DATA_DIR);
  const backup = createBackup({ dataDir: DATA_DIR, store, log, key: KEY });
  // Noter une visite est un plus : un disque plein n'empêche personne d'entrer.
  const note = (fn) => { try { fn(); } catch (e) { log('error', 'base.ecriture', { raison: e.message }); } };
  const pusher = createPusher({ dataDir: DATA_DIR, contact: process.env.PUSH_CONTACT || 'https://github.com/gharl77/harfang' });
  const { PUBLIC_URL, OAUTH, oauthPending, oauthTokens, oauthRequest, oauthAccess, davOf } = createOauth({ HttpError });
  // Les réglages qu'une personne a enregistrés pour un compte.
  const prefsFile = (userKey) => path.join(DATA_DIR, 'prefs', crypto.createHash('sha256').update(userKey.trim().toLowerCase()).digest('hex') + '.json');
  const prefsOf = (userKey) => { try { return JSON.parse(fs.readFileSync(prefsFile(userKey), 'utf8')) || {}; } catch { return {}; } };
  const dropPrefs = (userKey) => { try { fs.unlinkSync(prefsFile(userKey)); } catch {} };
  // Ce qu'un compte retiré laissait sur le disque : ses signatures et ses dossiers préférés, puis son nom affiché, si
  // personne d'autre n'a la même boîte.
  function cleanUp(uid, acc) {
    dropPrefs(`local:${uid}:${acc.id}`);
    rules.forget(`local:${uid}:${acc.id}`);
    sweeps?.forget(`local:${uid}:${acc.id}`);
    if (acc.kind !== 'imap') return;
    const user = (c) => String(c.username || '').trim().toLowerCase(), box = (c) => String(c.imapHost || '').toLowerCase() + '\0' + user(c), others = store.configs();
    if (!others.some((c) => box(c) === box(acc.config))) { try { imapFor(acc.config).dropIdentity(acc.config.username, !others.some((c) => user(c) === user(acc.config))); } catch {} }
  }
  // openAccount est défini plus bas ; l'écoute s'en sert plus tard, jamais avant.
  const { sealWatch, pushEndpointOk, watchers, syncWatchers, homeOf } = createWatch({ store, pusher, openAccount: (...a) => openAccount(...a), log, mask, HttpError, KEY, prefsOf, rules, sweeps, toolsOf, feeds, tasks, follow });

  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  // Home Assistant (voir /api/maison) : un jeton par personne, qui ne permet que de lire sa journée. Seule son empreinte est gardée ;
  // HOME_ASSISTANT=off ferme la porte.
  const HOME = process.env.HOME_ASSISTANT !== 'off';
  const homeHash = (token) => crypto.createHash('sha256').update(token).digest('hex');
  const claiming = new Set(); // invitations en train de servir
  // Le code du premier lancement, demandé à qui installe depuis Internet (voir /api/setup).
  const setupCode = (process.env.SETUP_CODE || '').trim().toUpperCase() || crypto.randomBytes(5).toString('hex').toUpperCase();
  if (!store.userCount()) log('warn', 'installation.code', { code: setupCode, aide: 'a saisir au premier lancement, depuis Internet seulement' });
  const FRESH = Number(process.env.KEY_FRESH_TEST_MS) || 15 * 60e3; // une session plus jeune que ça vient de donner son mot de passe
  const homeTokens = () => store.getSetting('maison', {});
  const homeOfUser = (uid) => Object.entries(homeTokens()).find(([, v]) => v.uid === uid) || null;
  const homeSet = (uid, entry) => { const all = Object.fromEntries(Object.entries(homeTokens()).filter(([, v]) => v.uid !== uid)); if (entry) all[entry[0]] = entry[1]; store.setSetting('maison', all); };
  const homeUsed = new Map(); // personne → dernière lecture (gardée en mémoire ; notée sur le disque au plus une fois l'heure)
  // Ce qu'un appareil veut qu'on lui annonce (voir public/notice.js), vérifié avant d'être gardé.
  function rulesOf(r) {
    if (!r || typeof r !== 'object') return null;
    const hour = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : ''), from = hour(r.quiet?.from), to = hour(r.quiet?.to);
    let zone = '';
    try { zone = new Intl.DateTimeFormat('en', { timeZone: String(r.zone) }).resolvedOptions().timeZone; } catch { /* celui du serveur */ }
    const boxes = {};
    for (const [acc, list] of Object.entries(r.boxes && typeof r.boxes === 'object' ? r.boxes : {}).slice(0, 12)) if (/^[\w-]{1,40}$/.test(acc) && Array.isArray(list)) boxes[acc] = list.map(String).filter((x) => x.length < 300).slice(0, 40);
    return { zone, quiet: from && to ? { from, to } : null, people: ['known', 'list'].includes(r.people) ? r.people : 'all', list: (Array.isArray(r.list) ? r.list : []).map((x) => String(x).trim().toLowerCase()).filter((x) => /^[^\s@]*@[^\s@]+$/.test(x) && x.length < 200).slice(0, 5000), boxes };
  }
  function localAuth(req) {
    const o = unseal(cookies(req)[COOKIE] || '');
    const st = o?.uid && store.epochOf(o.uid);
    if (!st || st.disabled || st.epoch !== o.ep) throw new HttpError(401, 'Session expirée');
    return { uid: o.uid, dk: Buffer.from(o.dk, 'base64'), exp: o.exp, remember: !!o.r, sid: o.sid, t: o.t || 0, ep: o.ep };
  }
  // « sid » : un nom de session, pour oublier l'appareil quand elle se ferme.
  const localCookie = (req, uid, dk, ep, remember, sid = crypto.randomBytes(9).toString('base64url'), t = Date.now()) => {
    const days = remember ? 30 : 1;
    return cookieHeader(req, seal({ uid, dk: dk.toString('base64'), ep, sid, t, r: remember ? 1 : 0, exp: Date.now() + days * DAY }), remember ? days * 86400 : null);
  };
  // Les clés d'accès (Face ID, Touch ID…) : chacune ouvre la clé de données de la personne, comme son mot de passe. Elle vaut
  // les deux étapes : il y faut l'appareil, et le visage, l'empreinte ou le code de celui-ci.
  const keyStore = { ...store.passkeys, add: (...a) => { try { return store.passkeys.add(...a); } catch (e) { throw e.status ? new HttpError(e.status, e.message) : e; } } };
  const lockers = keyRoutes({ HttpError, json, readJson, log, mask, takeTry, clientIp, ipKey, keys: createKeys({ HttpError }), store: keyStore,
    handle: (uid) => Buffer.from(uid, 'utf8').toString('base64url'),
    async enter(rec, dk, req, res, remember, used) {
      const user = store.getUser(rec.who), st = store.epochOf(rec.who), ip = clientIp(req);
      if (!user || !st || st.disabled || dk.length !== 32) throw new HttpError(401, 'Identifiants refusés');
      used();
      note(() => { store.seen(user.id); store.noteLogin(user.name, ip, true, 'clé d’accès'); });
      log('info', 'connexion.ok', { utilisateur: mask(user.name), ip, duree: remember ? '30j' : 'session', par: 'clé' });
      warnSignIn(req, user, dk);
      return json(res, 200, { ok: true }, { 'Set-Cookie': [localCookie(req, user.id, dk, st.epoch, remember), device.header(req, user.name)] });
    } });
  const pubAccount = ({ config, sealed, ...a }) => ({ ...a, oauth: config.oauth || '', ...(a.kind === 'imap' ? { cardUrl: config.cardUrl || '', calUrl: config.calUrl || '', imapHost: config.imapHost, imapPort: config.imapPort, smtpHost: config.smtpHost, smtpPort: config.smtpPort } : { url: config.url }) });
  const HOST = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;
  const portOf = (v, d) => { const n = Number(v) || d; if (!Number.isInteger(n) || n < 1 || n > 65535) throw new HttpError(400, 'Port invalide'); return n; };
  const secOf = (v) => (['tls', 'starttls', 'none'].includes(v) ? v : '');
  // Un agenda publié (.ics, Google Agenda) n'est pas un serveur CalDAV : il n'y marcherait pas, et le mot de passe du compte lui serait
  // présenté. Il se lit comme un abonnement.
  const PUBLISHED = 'C’est l’adresse d’un agenda publié (.ics) : elle s’ajoute dans l’agenda, « Agendas abonnés », et non dans les réglages du compte.';
  // Une telle adresse laissée là avant que Harfang la reconnaisse devient un agenda abonné, la première fois que la personne revient.
  function movePublished(uid, person) {
    for (const a of store.listAccounts(uid)) {
      const moved = a.kind === 'imap' ? ['calUrl', 'cardUrl'].filter((k) => publishedAt(a.config[k])) : [];
      if (!moved.length) continue;
      try {
        for (const k of moved) feeds.adopt(person, { url: a.config[k] });
        store.updateAccount(uid, a.id, null, { config: Object.fromEntries(moved.map((k) => [k, ''])) });
        log('info', 'agendas.deplace', { utilisateur: mask(person), champs: moved.join(',') });
      } catch (e) { log('warn', 'agendas.deplacement', { raison: e.message }); }
    }
  }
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
      const dav = (v) => { const t = String(v || '').trim(); if (!t) return ''; if (publishedAt(t)) throw new HttpError(422, PUBLISHED); let u; try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : 'https://' + t); } catch { throw new HttpError(400, 'Adresse de contacts ou d’agenda invalide'); } if (!/^https?:$/.test(u.protocol) || u.username) throw new HttpError(400, 'Adresse de contacts ou d’agenda invalide'); return u.href; };
      return { kind: 'imap', config: { imapHost, imapPort: portOf(b.imapPort, 993), imapSecurity: secOf(b.imapSecurity), smtpHost, smtpPort: portOf(b.smtpPort, 587), smtpSecurity: secOf(b.smtpSecurity), username, name, email, cardUrl: dav(b.cardUrl), calUrl: dav(b.calUrl) } };
    }
    throw new HttpError(400, 'Type de compte inconnu');
  }
  // Les serveurs d'un compte : son courriel, ses contacts, son agenda.
  const hostsOf = (kind, c) => (kind === 'jmap' ? [new URL(c.url).hostname] : [c.imapHost, c.smtpHost, ...[c.cardUrl, c.calUrl].filter(Boolean).map((u) => new URL(u).hostname)]);
  // Un compte ne sert pas à frapper chez soi : une personne autre que l'administrateur ne peut donner un serveur du réseau de la maison
  // ou ce serveur lui-même (Home Assistant, le routeur, Docker…), sauf ceux que l'administrateur a permis par leur nom (Administration →
  // serveurs permis), ou si MAIL_PRIVATE=on. Sans cela, les réponses (« refusé », « pas de réponse ») diraient ce qui y écoute.
  async function hostsOk(user, hosts) {
    if (user.role === 'admin') hosts.forEach(trustHost);
    if (user.role === 'admin' || process.env.MAIL_PRIVATE === 'on') return;
    const allowed = store.getSetting('servers', { servers: 'any', allowed: [] }).allowed || [];
    for (const host of hosts) {
      if (allowed.includes(String(host).toLowerCase())) continue;
      if (await privateHost(host)) throw new HttpError(403, 'Ce serveur est sur le réseau local ou sur ce serveur lui-même : seul l’administrateur peut l’ajouter, ou le permettre (Administration).');
      guardHost(host);
    }
  }
  // La même règle à chaque connexion ensuite (voir lib/voisins.js) : un nom peut changer de réponse. Les serveurs de la maison déjà
  // en usage quand cette garde est arrivée le restent (« voisins »).
  const refusedAt = new Map();
  let asking = 0;
  async function guards() {
    if (process.env.MAIL_PRIVATE === 'on') return;
    const theirs = [], ours = [], hosts = (a) => { try { return hostsOf(a.kind, a.config); } catch { return []; } };
    for (const u of store.listUsers()) for (const a of store.listAccounts(u.id)) if (u.role === 'admin') ours.push(...hosts(a)); else if (!a.config.oauth) theirs.push(...hosts(a));
    // « wait » : ceux dont le nom ne répondait pas ce jour-là (Harfang démarré avant le routeur) ; on le redemande.
    const kept = store.getSetting('voisins', null), ask = kept ? kept.wait : [...new Set(theirs)], had = kept ? [...kept.home] : [];
    if (!kept || ask.length) {
      const said = await Promise.all(ask.map((x) => privateHost(x, null))), wait = ask.filter((x, i) => said[i] === null && theirs.includes(x));
      had.push(...ask.filter((x, i) => said[i]));
      if (!kept || wait.length < ask.length) store.setSetting('voisins', { home: had, wait });
      had.push(...wait);
      clearTimeout(asking);
      if (wait.length) asking = setTimeout(guarding, 5 * 60e3).unref();
    }
    guardHosts(theirs, [...ours, ...had, ...(store.getSetting('servers', { allowed: [] }).allowed || [])], (host) => {
      if (Date.now() - (refusedAt.get(host) || 0) < 3600e3) return;
      refusedAt.set(host, Date.now());
      log('warn', 'comptes.adresse-privee', { serveur: host });
    });
  }
  const guarding = () => guards().catch((e) => log('warn', 'comptes.garde', { raison: e.message }));
  guarding();
  // Ouvre le compte de courriel : renvoie de quoi servir ses appels. « probe » force une vraie vérification. « dk » : la clé de la
  // personne ; la mémoire des dossiers d'un compte relié par OAuth en est chiffrée (voir lib/memoire.js), comme son jeton l'est.
  async function openAccount(acc, secret, probe = false, save = null, dk = null) {
    const c = acc.config;
    if (acc.kind === 'imap') {
      let pass = secret;
      if (c.oauth) {
        const token = await oauthAccess(c, secret, save), memo = dk && acc.id ? crypto.createHmac('sha256', dk).update('harfang-memoire\0' + acc.id).digest('base64url') : '';
        pass = { oauth: c.oauth + ':' + c.username, token, ...(OAUTH[c.oauth]?.plain ? { plain: true } : {}), ...(memo ? { memo } : {}) };
      }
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
  // Une connexion depuis un appareil inconnu (voir signInAlert dans server.js) : ses autres appareils sont prévenus, et un message
  // arrive dans la boîte de réception de son premier compte de courriel.
  function warnSignIn(req, user, dk) {
    if (device.known(req, user.name)) return;
    const acc = store.listAccounts(user.id).map((a) => store.getAccount(user.id, a.id)).find((a) => a && store.secretOf(a, dk));
    signInAlert(req, { who: user.id, name: user.name, prefs: prefsOf(`local:${user.id}`), local: true, address: acc ? acc.config.email || acc.config.username : '',
      tools: acc && (async () => {
        const rotate = (next) => { store.updateAccount(user.id, acc.id, dk, { secret: next }); if (acc.watch) store.setWatch(user.id, acc.id, sealWatch(next)); };
        return toolsOf(await openAccount(acc, store.secretOf(acc, dk), false, rotate, dk));
      }),
      push: async (say) => {
        let sent = 0;
        for (const sub of store.subsOf(user.id)) {
          const w = say(sub.lang || 'fr');
          const out = await pusher.send(sub, { harfang: 2, title: w.title, body: w.body, lang: sub.lang || 'fr', open: 'appareils', tag: 'harfang-connexion', at: Date.now() }, {
            still: () => true, note: (level, raison) => log(level, 'connexion.push', { service: new URL(sub.endpoint).host, raison }) });
          if (out === 'gone') store.delSub(sub.endpoint); else if (out === 'ok') sent++; // « late » : pas encore arrivée, le message reste non lu
        }
        return sent;
      } });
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

  // Redemander son mot de passe à une personne déjà connectée : mêmes garde-fous que la connexion.
  async function confirmPassword(user, password) {
    const done = takeTry('pw:' + user.id);
    try {
      const hit = password ? await store.verify(user.name, String(password).slice(0, 256)) : null;
      done(!!hit);
      if (!hit) throw new HttpError(403, 'Mot de passe actuel incorrect');
      return hit;
    } finally { done(); }
  }
  async function handleLocal(req, res, url) {
    const p = url.pathname, ip = clientIp(req);
    if (req.method !== 'GET' && !p.startsWith('/api/a/')) res.once('finish', guarding); // un compte, une personne ou un réglage a pu changer
    const fromStore = async (fn) => { try { return await fn(); } catch (e) { if (e.status && e.name !== 'HttpError' && !(e instanceof HttpError)) throw new HttpError(e.status, e.message); throw e; } };

    // Premier lancement : la première personne crée le compte administrateur.
    if (p === '/api/setup' && req.method === 'POST') {
      if (store.userCount() > 0) throw new HttpError(409, 'Harfang est déjà configuré');
      const b = await readJson(req, 1e4);
      // Depuis Internet, il faut le code d'installation écrit au journal de Harfang (ou SETUP_CODE) : sinon, le premier venu qui
      // trouve un Harfang tout neuf en deviendrait l'administrateur. Du réseau de la maison, il n'est pas demandé.
      if (!fromNearby(req)) {
        const typed = Buffer.from(String(b.code || '').trim().toUpperCase().slice(0, 100)), want = Buffer.from(setupCode);
        const done = takeTry('setup:' + ipKey(ip)), good = typed.length === want.length && crypto.timingSafeEqual(typed, want);
        done(good);
        if (!good) { log('warn', 'installation.code-refuse', { ip }); throw new HttpError(403, 'Code d’installation requis : il est écrit dans le journal de Harfang (docker logs).'); }
      }
      const { user, dk } = await fromStore(() => store.createUser({ name: b.username, display: b.display, password: b.password, role: 'admin', onlyIfEmpty: true }));
      log('info', 'installation', { administrateur: mask(user.name), ip });
      return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, user.id, dk, 1, !!b.remember) });
    }
    if (p === '/api/login' && req.method === 'POST') {
      const b = await readJson(req, 1e4);
      const name = String(b.username || '').trim().slice(0, 64);
      if (!name || !b.password) throw new HttpError(400, 'Nom d’utilisateur et mot de passe requis');
      let done;
      try { done = takeTry(...device.keys(req, name)); } catch (e) { log('warn', 'connexion.bloquee', { utilisateur: mask(name), ip }); throw e; }
      try {
        const hit = await store.verify(name, String(b.password).slice(0, 256));
        if (!hit) { done(false); note(() => store.noteLogin(name, ip, false, 'mot de passe')); log('warn', 'connexion.echec', { utilisateur: mask(name), ip, raison: 'Identifiants refusés' }); throw new HttpError(401, 'Identifiants refusés'); }
        if (hit.user.totp) {
          // Mot de passe bon : il reste le code de l'application, ou un code de secours.
          if (!b.code) return json(res, 401, { error: 'Code de validation requis', totp: true });
          const secret = store.totpSecret(hit.user.id, hit.dk);
          if (!(secret && totpOk(hit.user.id, secret, b.code)) && !store.useRecovery(hit.user.id, b.code)) {
            done(false); note(() => store.noteLogin(name, ip, false, 'code'));
            log('warn', 'connexion.echec', { utilisateur: mask(name), ip, raison: 'Code de validation refusé' });
            return json(res, 401, { error: 'Code de validation refusé', totp: true });
          }
        }
        done(true);
        note(() => { store.seen(hit.user.id); store.noteLogin(hit.user.name, ip, true); });
        log('info', 'connexion.ok', { utilisateur: mask(hit.user.name), ip, duree: b.remember ? '30j' : 'session' });
        warnSignIn(req, hit.user, hit.dk);
        return json(res, 200, { ok: true }, { 'Set-Cookie': [localCookie(req, hit.user.id, hit.dk, hit.epoch, !!b.remember), device.header(req, name)] });
      } finally { done(); }
    }
    if (p === '/api/logout' && req.method === 'POST') {
      log('info', 'deconnexion', { ip });
      const o = closeToken(cookies(req)[COOKIE]);
      if (o?.uid) note(() => store.closeSession(o.uid, o.sid)); // cet appareil ne reçoit plus de notifications
      devices.drop(o?.sid);
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0), ...FORGET });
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
      const done = takeTry(ipKey(ip)), found = store.findInvite(inv[1]);
      done(found ? undefined : false);
      if (!found) throw new HttpError(404, 'Cette invitation n’est plus valable');
      if (req.method === 'GET') return json(res, 200, { ok: true, role: found.role });
      if (req.method === 'POST') {
        // Une invitation ne sert qu'une fois, même envoyée deux fois en même temps : la création du compte prend un moment.
        if (claiming.has(found.id)) throw new HttpError(409, 'Cette invitation est déjà en cours d’utilisation');
        claiming.add(found.id);
        let r;
        try {
          const b = await readJson(req, 1e4);
          r = await fromStore(() => store.createUser({ name: b.username, display: b.display, password: b.password, role: found.role }));
          store.deleteInvite(found.id);
        } finally { claiming.delete(found.id); } note(() => { store.seen(r.user.id); store.noteLogin(r.user.name, ip, true, 'invitation'); });
        log('info', 'invitation.acceptee', { personne: mask(r.user.name), ip });
        return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, r.user.id, r.dk, 1, false) });
      }
    }

    if (p === '/api/maison') {
      if (!HOME) throw new HttpError(404, 'Introuvable');
      if (req.method !== 'GET') throw new HttpError(405, 'Méthode non permise');
      const done = takeTry('maison:' + ipKey(ip)), m = /^Bearer\s+(hf_[\w-]{43})$/.exec(String(req.headers.authorization || '').trim());
      const found = m ? homeTokens()[homeHash(m[1])] : null, st = found && store.epochOf(found.uid);
      // Le jeton suit les sessions de la personne : un nouveau mot de passe, « Déconnecter les autres appareils » ou une
      // réinitialisation par l'administrateur le retirent aussi (« ep » : l'époque de ses sessions quand il a été créé).
      if (!found || !st || st.disabled || (found.ep != null && found.ep !== st.epoch)) { done(false); log('warn', 'maison.refus', { ip }); throw new HttpError(401, 'Jeton refusé'); }
      if (found.ep == null) { const e = homeOfUser(found.uid); if (e) homeSet(found.uid, [e[0], { ...e[1], ep: st.epoch }]); }
      done(true);
      const now = Date.now(), last = homeUsed.get(found.uid) || 0;
      homeUsed.set(found.uid, now);
      if (now - (found.used || 0) > 3600e3 && now - last > 60e3) note(() => { const e = homeOfUser(found.uid); if (e) homeSet(found.uid, [e[0], { ...e[1], used: now }]); });
      return json(res, 200, await homeOf(found.uid, { detail: !!found.detail }), { 'Cache-Control': 'no-store' });
    }

    if (p.startsWith('/api/cles/') && await lockers.guest(req, res, p)) return;

    const me = localAuth(req), user = store.getUser(me.uid);
    samePerson(req, me.uid);
    req.user = mask(user.name);
    const userKey = 'local:' + me.uid;
    if (p === '/api/img') return relay.serve(req, res, url, userKey); // les images des courriels, par le serveur
    if (p === '/api/bimi') return bimi.serve(req, res, url); // les logos des expéditeurs vérifiés
    if (p === '/api/traduire' || p.startsWith('/api/traduire/')) return translator.serve(req, res, p, userKey, { readJson, json });
    if (p === '/api/orthographe' && spell) return spell.serve(req, res, p, userKey, { readJson, json }); // souligner les fautes de ce qu'on écrit
    if (p === '/api/assistant') return assistant.serve(req, res, p, userKey, { readJson }); // résumer, proposer une réponse
    if (p === '/api/liens' || p.startsWith('/api/liens/')) return fileLinks.serve(req, res, url, p, userKey, { readJson, json }); // les gros fichiers envoyés en lien
    // Une nouvelle clé ouvre tout, comme le mot de passe : sur une session ouverte depuis plus d'un quart d'heure, il faut le redonner
    // (quelqu'un qui aurait pris la session ne se fait pas ainsi une entrée à lui).
    if (p === '/api/cles' || p.startsWith('/api/cles/')) return lockers.signed(req, res, p, { who: me.uid, name: user.name, display: user.display, secret: () => me.dk, fresh: Date.now() - me.t < FRESH, confirm: (pw) => confirmPassword(user, pw) });
    devices.seen(me.sid, me.uid, { ua: req.headers['user-agent'], exp: me.exp, t: me.t, ep: me.ep, lang: langOf(req.headers['accept-language']) });
    // Fermer les sessions de tous ses autres appareils (téléphone perdu, ordinateur prêté) ; celle-ci reste ouverte, avec un
    // témoin refait. Un téléphone perdu ne doit plus rien annoncer non plus.
    const othersOut = (b) => {
      const epoch = store.signOutAll(me.uid);
      store.clearSubs(me.uid, b.endpoint);
      devices.others(me.uid, me.sid);
      log('info', 'sessions.fermees', { utilisateur: req.user });
      return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, me.uid, me.dk, epoch, me.remember, me.sid, me.t) });
    };
    if (p === '/api/appareils' || p.startsWith('/api/appareils/')) {
      return deviceApi(req, res, p, url, { who: me.uid, sid: me.sid, alive: (x) => x.ep === me.ep, gone: (x) => store.closeSession(me.uid, x.sid), othersOut });
    }

    if (p === '/api/session') movePublished(me.uid, userKey); // avant de dire les comptes, qu'il peut changer
    if (p === '/api/session') return json(res, 200, { mode: 'local', ...(me.remember ? { lasting: true } : {}), user, accounts: store.listAccounts(me.uid).map((a) => ({ ...pubAccount(a), ...(unseen(`${userKey}:${a.id}`).length ? { unsent: true } : {}) })), pushKey: pusher.publicKey, oauth: Object.entries(OAUTH).map(([id, o]) => ({ id, label: o.label, ...(o.dav ? { dav: true } : {}) })), version: VERSION, build: BUILD, ...(user.role === 'admin' && versions.newer() ? { newer: versions.newer() } : {}) }, device.welcome(req, user.name, renewable(req, me) && localCookie(req, me.uid, me.dk, me.ep, true, me.sid, me.t)));
    if (p === '/api/oauth/start' && req.method === 'POST') {
      const b = await readJson(req, 1e4), prov = typeof b.provider === 'string' && Object.hasOwn(OAUTH, b.provider) ? OAUTH[b.provider] : null;
      if (!prov) throw new HttpError(400, 'Fournisseur de connexion inconnu');
      // Se reconnecter à un compte déjà là : un nouveau jeton (et, au besoin, l'agenda et les contacts), ses réglages gardés.
      const again = b.account ? store.getAccount(me.uid, String(b.account)) : null;
      if (b.account && (!again || again.config.oauth !== b.provider)) throw new HttpError(404, 'Compte de courriel introuvable');
      const state = crypto.randomBytes(24).toString('base64url'), verifier = crypto.randomBytes(48).toString('base64url');
      for (const [k, v] of oauthPending) if (v.exp < Date.now()) oauthPending.delete(k);
      // Quelques connexions en cours par personne : les plus anciennes cèdent la place.
      const theirs = [...oauthPending].filter(([, v]) => v.uid === me.uid);
      for (const [k] of theirs.slice(0, Math.max(0, theirs.length - 4))) oauthPending.delete(k);
      oauthPending.set(state, { uid: me.uid, provider: b.provider, verifier, title: String(b.title || '').slice(0, 60), color: b.color, name: String(b.name || '').slice(0, 200), account: again?.id || '', exp: Date.now() + 15 * 60e3 });
      const q = new URLSearchParams({ client_id: prov.clientId, response_type: 'code', redirect_uri: PUBLIC_URL + '/api/oauth/callback', scope: prov.scope, state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...(prov.extra || {}), ...(again ? { login_hint: again.config.username } : {}) });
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
      const dav = davOf(pend.provider, email, j.scope), again = pend.account ? store.getAccount(me.uid, pend.account) : null;
      if (pend.account && (!again || again.config.oauth !== pend.provider)) throw new HttpError(404, 'Compte de courriel introuvable');
      if (again && String(again.config.username).toLowerCase() !== email.toLowerCase()) throw new HttpError(409, 'Ce n’est pas le même compte : reconnectez-vous avec l’adresse de celui-ci');
      // Reconnecté, un compte n'a que l'agenda et les contacts permis cette fois-ci.
      const config = again ? { ...again.config, ...(again.config.calUrl || again.config.cardUrl ? { calUrl: '', cardUrl: '' } : {}), ...dav } : { imapHost: prov.imapHost, imapPort: prov.imapPort || 993, imapSecurity: prov.imapSecurity || '', smtpHost: prov.smtpHost, smtpPort: prov.smtpPort || 587, smtpSecurity: prov.smtpSecurity || '', username: email, email, name: pend.name || String(claims.name || ''), oauth: pend.provider, ...dav };
      oauthTokens.set(pend.provider + '\0' + config.username, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, refresh: j.refresh_token });
      let opened;
      try { opened = await openAccount({ kind: 'imap', config }, j.refresh_token, true); } catch (e) {
        log('warn', 'compte.refus', { utilisateur: req.user, type: 'oauth:' + pend.provider, raison: e.message });
        throw new HttpError(e.status === 401 ? 422 : e.status || 502, e.status === 401 ? 'Le serveur de courriel a refusé la connexion obtenue du fournisseur.' : e.message);
      }
      if (again) {
        const next = await fromStore(() => store.updateAccount(me.uid, again.id, me.dk, { secret: j.refresh_token, config: { calUrl: config.calUrl || '', cardUrl: config.cardUrl || '' } }));
        if (again.watch) { store.setWatch(me.uid, again.id, sealWatch(j.refresh_token)); syncWatchers(); }
        log('info', 'compte.reconnecte', { utilisateur: req.user, type: 'oauth:' + pend.provider });
        return json(res, 200, { account: pubAccount(next), again: true });
      }
      if (config.name) { try { opened.imap.setIdentity(...opened.creds, { name: config.name, email }); } catch {} }
      const acc = await fromStore(() => store.addAccount(me.uid, me.dk, { title: pend.title || email, color: pend.color, kind: 'imap', config, secret: j.refresh_token }));
      log('info', 'compte.ajoute', { utilisateur: req.user, type: 'oauth:' + pend.provider });
      return json(res, 201, { account: pubAccount(acc) });
    }
    // L'appareil confie son abonnement aux notifications ; Harfang s'en servira pour les comptes à l'écoute.
    if (p === '/api/push/subscribe' && req.method === 'POST') {
      const b = await readJson(req, 500e3); // jusqu'à 5000 adresses, si l'appareil ne veut entendre que des personnes connues
      const sub = { endpoint: String(b.endpoint || ''), p256dh: String(b.keys?.p256dh || ''), auth: String(b.keys?.auth || ''), detail: detailOf(b.detail), lang: b.lang === 'en' ? 'en' : 'fr', rules: rulesOf(b.rules) };
      if (!pushEndpointOk(sub.endpoint) || !/^[\w-]{80,100}$/.test(sub.p256dh) || !/^[\w-]{16,32}$/.test(sub.auth)) throw new HttpError(400, 'Abonnement invalide');
      store.addSub(me.uid, sub, me.remember ? null : me.exp, me.sid);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/maison/jeton') {
      if (!HOME) throw new HttpError(404, 'Introuvable');
      const had = homeOfUser(me.uid);
      // (Un jeton d'une époque passée ne sert plus : il est oublié, pour que la page propose d'en créer un autre.)
      if (req.method === 'GET' && had && had[1].ep != null && had[1].ep !== store.epochOf(me.uid)?.epoch) { homeSet(me.uid, null); return json(res, 200, { on: false }); }
      if (req.method === 'GET') return json(res, 200, had ? { on: true, created: had[1].created, used: Math.max(had[1].used || 0, homeUsed.get(me.uid) || 0) || null, detail: !!had[1].detail } : { on: false });
      if (req.method === 'POST') {
        // Un nouveau jeton remplace l'ancien ; il n'est montré qu'une fois.
        const b = await readJson(req, 1000), token = 'hf_' + crypto.randomBytes(32).toString('base64url');
        homeSet(me.uid, [homeHash(token), { uid: me.uid, created: Date.now(), detail: !!b.detail, ep: store.epochOf(me.uid)?.epoch ?? null }]);
        log('info', 'maison.jeton', { utilisateur: req.user, details: !!b.detail });
        return json(res, 200, { token, detail: !!b.detail });
      }
      if (req.method === 'PATCH') {
        if (!had) throw new HttpError(404, 'Aucun jeton');
        const b = await readJson(req, 1000);
        homeSet(me.uid, [had[0], { ...had[1], detail: !!b.detail }]);
        return json(res, 200, { ok: true, detail: !!b.detail });
      }
      if (req.method === 'DELETE') { homeSet(me.uid, null); log('info', 'maison.jeton-retire', { utilisateur: req.user }); return json(res, 200, { ok: true }); }
      throw new HttpError(405, 'Méthode non permise');
    }
    if (p === '/api/push/unsubscribe' && req.method === 'POST') { const b = await readJson(req, 4000); if (store.hasSub(me.uid, String(b.endpoint || ''))) store.delSub(String(b.endpoint)); return json(res, 200, { ok: true }); }
    if (p === '/api/push/status' && req.method === 'POST') { const b = await readJson(req, 4000); return json(res, 200, { known: store.hasSub(me.uid, String(b.endpoint || '')), watched: store.listAccounts(me.uid).filter((a) => a.watch).length }); }
    if (p === '/api/log' || p === '/api/prefs') return handleMail(req, res, url, p, { auth: { u: user.name, a: '' }, userKey });
    // Agendas abonnés : les serveurs que l'administrateur permet valent pour eux aussi.
    if (p.startsWith('/api/feeds')) {
      const policy = store.getSetting('servers', { servers: 'any', allowed: [] });
      return handleFeeds(req, res, url, p, userKey, user.role !== 'admin' && policy.servers === 'list' ? (host) => policy.allowed.includes(host.toLowerCase()) : null);
    }

    if (p === '/api/me' && req.method === 'PATCH') {
      const b = await readJson(req, 1e4);
      return json(res, 200, { user: store.updateUser(me.uid, { display: b.display }) });
    }
    // L'ancien nom de « fermer-autres » (une page d'avant la mise à jour).
    if (p === '/api/me/signout-all' && req.method === 'POST') return othersOut(await readJson(req, 4000));
    if (p === '/api/me/password' && req.method === 'POST') {
      const b = await readJson(req, 1e4);
      await confirmPassword(user, b.current);
      const r = await fromStore(() => store.changePassword(me.uid, String(b.current || ''), b.next));
      store.clearSubs(me.uid, b.endpoint);
      log('info', 'mot-de-passe.change', { utilisateur: req.user });
      return json(res, 200, { ok: true }, { 'Set-Cookie': localCookie(req, me.uid, r.dk, r.epoch, me.remember, me.sid, me.t) });
    }

    // Validation en deux étapes : préparer (secret à saisir dans l'application), confirmer par un code, retirer.
    if (p === '/api/me/totp' && req.method === 'POST') {
      const b = await readJson(req, 1e4);
      if (b.action === 'start') {
        if (user.totp) throw new HttpError(409, 'La validation en deux étapes est déjà active : retirez-la d’abord');
        // Comme pour la retirer : sans le mot de passe, quelqu'un qui aurait pris la session pourrait enfermer la personne dehors.
        await confirmPassword(user, b.password);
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
        if (!hostsOf(kind, config).every((x) => policy.allowed.includes(x.toLowerCase()))) throw new HttpError(403, 'Ce serveur de courriel n’est pas autorisé par l’administrateur');
      }
      await hostsOk(user, hostsOf(kind, config));
      const draft = { kind, config };
      let opened;
      try { opened = await openAccount(draft, secret, true); } catch (e) {
        log('warn', 'compte.refus', { utilisateur: req.user, type: kind, raison: e.message });
        throw new HttpError(e.status === 401 ? 422 : e.status || 502, e.status === 401 ? 'Le serveur de courriel a refusé ces identifiants.' : e.message);
      }
      if (!config.email && opened.s.username?.includes('@')) config.email = opened.s.username;
      if (kind === 'imap' && (config.name || config.email)) { try { opened.imap.setIdentity(...opened.creds, { name: config.name, ...(config.email.includes('@') ? { email: config.email } : {}) }); } catch {} }
      const acc = await fromStore(() => store.addAccount(me.uid, me.dk, { title: b.title, color: b.color, kind, config, secret }));
      // Le nom d'utilisateur du compte est celui que la personne a tapé, et le serveur peut être le sien : seul l'administrateur (qui
      // a déjà accès à tout ce que garde Harfang) reprend ces réglages, pour que personne ne lise ceux d'un autre en tapant son nom.
      if (user.role === 'admin') importLegacyPrefs(me.uid, acc);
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
        cleanUp(me.uid, acc);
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
          await hostsOk(user, [cfg.cardUrl, cfg.calUrl].filter(Boolean).map((u) => new URL(u).hostname));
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
        return json(res, 200, { version: VERSION, newer: versions.newer(), started: Date.now() - Math.round(process.uptime() * 1000), memory: mem.rss, people: store.userCount(), listening: watchers.size,
          devices: store.listUsers().reduce((n, u) => n + store.subsOf(u.id).length, 0), pushes: recentPushes, issues: recentIssues, oauth: Object.keys(OAUTH), publicUrl: !!PUBLIC_URL, speed: speed?.report() || [] });
      }
      // Restauration : la base est remplacée par la sauvegarde envoyée ; toutes les sessions sont à rouvrir.
      if (p === '/api/admin/restore' && req.method === 'POST') {
        // L'action la plus lourde de toutes : elle exige de redonner son mot de passe.
        const again = Buffer.from(String(req.headers['x-harfang-password'] || ''), 'base64url').toString('utf8');
        await confirmPassword(user, again);
        const data = await readBody(req, 200e6, 30 * 60e3);
        await fromStore(() => store.restore(data));
        for (const w of watchers.values()) w.ac.abort();
        watchers.clear(); setTimeout(syncWatchers, 500);
        log('warn', 'admin.restauration', { par: req.user, octets: data.length });
        return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0) });
      }
      // Sauvegardes quotidiennes : la liste, une nouvelle tout de suite, en télécharger une, ou y revenir.
      if (p === '/api/admin/backups' && req.method === 'GET') return json(res, 200, { list: backup.list(), off: backup.off, error: backup.state.error });
      // La copie des sauvegardes ailleurs (voir lib/backup.js) : où elle va, et comment s'est passée la dernière. La régler — dire où
      // partent les données de tous — redemande le mot de passe, comme revenir à une sauvegarde.
      if (p === '/api/admin/backup-copy' && req.method === 'GET') return json(res, 200, backup.copyInfo());
      if (p === '/api/admin/backup-copy' && req.method === 'PUT') {
        const b = await readJson(req, 2e4);
        await confirmPassword(user, b.confirm);
        let info;
        try { info = await backup.setCopy(b); } catch (e) { if (e.bad) throw new HttpError(400, e.message); throw e; }
        log('info', 'admin.copie-reglee', { par: req.user, vers: info.kind || 'aucune', chiffree: info.encrypted });
        return json(res, 200, info);
      }
      if (p === '/api/admin/backup-copy' && req.method === 'POST') {
        if (!backup.copyInfo().set) throw new HttpError(400, 'Aucune copie ailleurs n’est réglée.');
        try { await backup.copy(); } catch (e) { if (e.bad) throw new HttpError(400, e.message); throw e; }
        return json(res, 200, backup.copyInfo());
      }
      if (p === '/api/admin/backups' && req.method === 'POST') {
        if (!backup.run()) throw new HttpError(507, 'Sauvegarde impossible : ' + backup.state.error);
        return json(res, 200, { list: backup.list(), off: backup.off, error: '' });
      }
      const kept = /^\/api\/admin\/backups\/(harfang-\d{4}-\d{2}-\d{2})(\/restore)?$/.exec(p);
      if (kept && !kept[2] && req.method === 'GET') {
        const data = backup.read(kept[1]);
        if (!data) throw new HttpError(404, 'Sauvegarde introuvable');
        log('info', 'admin.sauvegarde', { par: req.user, octets: data.length });
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${kept[1]}.db"`, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
        return res.end(data);
      }
      if (kept && kept[2] && req.method === 'POST') {
        await confirmPassword(user, (await readJson(req, 1e4)).password);
        const data = backup.read(kept[1]);
        if (!data) throw new HttpError(404, 'Sauvegarde introuvable');
        await fromStore(() => store.restore(data));
        backup.restoreFiles(kept[1]);
        for (const w of watchers.values()) w.ac.abort();
        watchers.clear(); setTimeout(syncWatchers, 500);
        log('warn', 'admin.restauration', { par: req.user, jour: kept[1], octets: data.length });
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
        const gone = store.getUser(m[1]), theirs = store.listAccounts(m[1]);
        await fromStore(() => store.deleteUser(m[1]));
        for (const acc of theirs) cleanUp(m[1], acc);
        dropPrefs('local:' + m[1]); homeSet(m[1], null); book.forget('local:' + m[1]); tasks.forget('local:' + m[1]); feeds.forget('local:' + m[1]); fileLinks.forget('local:' + m[1]);
        syncWatchers();
        log('info', 'admin.personne-supprimee', { par: req.user, personne: mask(gone?.name || '?') });
        return json(res, 200, { ok: true });
      }
      throw new HttpError(404, 'Introuvable');
    }

    // ----- courriel d'un compte : /api/a/<compte>/jmap, /blob/…, /upload, /events, /session -----
    const openMine = async (acc) => {
      const secret = store.secretOf(acc, me.dk);
      if (!secret) throw new HttpError(409, 'Le mot de passe de ce compte de courriel doit être saisi de nouveau.');
      // Un jeton de renouvellement remplacé par le fournisseur est aussitôt enregistré à la place de l'ancien.
      const rotate = (next) => { store.updateAccount(me.uid, acc.id, me.dk, { secret: next }); if (acc.watch) store.setWatch(me.uid, acc.id, sealWatch(next)); };
      return openAccount(acc, secret, false, rotate, me.dk);
    };
    // Des messages passent d'un compte à l'autre (voir lib/passage.js), quelques-uns à la fois.
    if (p === '/api/transfer' && req.method === 'POST') {
      const b = await readJson(req, 1e5), ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => x && x.length < 300), one = (id) => { const acc = store.getAccount(me.uid, String(id || '')); if (!acc) throw new HttpError(404, 'Compte de courriel introuvable'); return acc; };
      if (!ids.length || ids.length > MOST_AT_ONCE || typeof b.mailbox !== 'string' || b.from === b.to) throw new HttpError(400, 'Requête invalide');
      try {
        return json(res, 200, await once(userKey, req.headers['x-harfang-fois'], async () => {
          const [from, to] = await Promise.all([openMine(one(b.from)), openMine(one(b.to))]);
          const out = await transfer({ from: toolsOf(from), to: toolsOf(to), ids, mailbox: b.mailbox, move: !!b.move, check: !!b.check, alive: () => !res.destroyed });
          log('info', 'passage', { utilisateur: req.user, messages: Object.keys(out.done).length, ...(Object.keys(out.failed).length ? { echecs: Object.keys(out.failed).length } : {}) });
          return out;
        }));
      } catch (e) { if (e.status === 401) throw new HttpError(409, REFUSED); throw e; }
    }
    const mail = /^\/api\/a\/([\w-]+)(\/.*)$/.exec(p);
    if (mail) {
      const acc = store.getAccount(me.uid, mail[1]);
      if (!acc) throw new HttpError(404, 'Compte de courriel introuvable');
      if (mail[2] === '/prefs' || mail[2] === '/log') return handleMail(req, res, url, '/api' + mail[2], { auth: { u: user.name, a: '' }, userKey: userKey + ':' + acc.id });
      try {
        const ctx = await openMine(acc);
        return await handleMail(req, res, url, '/api' + mail[2], { ...ctx, userKey: userKey + ':' + acc.id, person: userKey });
      } catch (e) {
        // Un refus du serveur de courriel ne doit pas fermer la session Harfang.
        if (e.status === 401 && !res.headersSent) throw new HttpError(409, REFUSED);
        throw e;
      }
    }
    throw new HttpError(404, 'Introuvable');
  }

  return { store, handleLocal, syncWatchers };
}
