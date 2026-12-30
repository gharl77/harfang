// Harfang — mode IMAP/SMTP. L'interface ne parle que JMAP : ce module répond aux mêmes demandes
// en les traduisant pour un serveur IMAP (lecture, classement) et SMTP (envoi).
// Rien n'est écrit sur disque, ou presque (voir lib/outbox.js) : l'index des dossiers vit en mémoire, par compte, et se
// reconstruit seul.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ImapFlow } from 'imapflow';
import { encodePath } from 'imapflow/lib/tools.js';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import net from 'node:net';
import { Readable } from 'node:stream';
import { sieveSession } from './sieve.js';
import { createDav } from './dav.js';
import { checkedAddress } from './voisins.js';
import { Finder } from './search.js';
import { Threads } from './threads.js';
import { createOutbox } from './outbox.js';
import { createMemory } from './memoire.js';
import { decodeTransfer, decodeCharset, previewOf, flatten, uidSets, prepareForSending, garbled, rawHeader, rawLine, rawNames, rawParam } from './mime.js';
import { aloneOf, isAside, unflow } from '../public/parts.js';
import { aclName, fromAcl, isEveryone, shareDiff, toAcl } from '../public/droits.js';

const P = 'urn:ietf:params:jmap:';
const WINDOW = 5000; // messages récents dont on lit les en-têtes d'avance (conversations, tri)
// Plafond de l'index en mémoire, en messages, pour un compte : au-delà, les dossiers consultés le moins
// récemment sont oubliés (ils seront relus à la prochaine visite). Réglable par MAIL_INDEX_LIMIT.
const INDEX_LIMIT = Math.max(20000, Number(process.env.MAIL_INDEX_LIMIT) || 600000);
// Une grosse boîte n'est pas lue d'un coup : les messages récents d'abord, pour afficher vite, puis le
// reste par tranches en arrière-plan, entre deux demandes de la personne.
const FIRST = 1500;      // messages récents décrits avant de répondre
const FIRST_ENV = 400;   // … dont on lit aussi les en-têtes, pour former les conversations
const CHUNK = 4000;      // au plus, par tranche de fond : dates et drapeaux
const CHUNK_ENV = 500;   // au plus, par tranche de fond : en-têtes
const SLICE_MS = 400;    // durée visée d'une tranche : la personne n'attend jamais longtemps derrière
const LIGHT = { uid: true, flags: true, internalDate: true, size: true };
const ENVELOPE = { envelope: true, headers: ['references', 'content-type'] };
const MAX_UPLOAD = 25e6;
const PEEK = 2400; // octets lus pour l'aperçu
const COUNTED = 5 * 60e3; // serveur sans LIST-STATUS : un dossier est recompté au plus tôt après ce temps
const COUNT_NOW = 5;      // … et on en compte au plus autant avant de répondre
const FLAGS_NEAR = 2000;  // serveur sans CONDSTORE : drapeaux relus souvent pour ces messages-là, les plus récents
const FLAGS_FAR = 10 * 60e3; // … et de temps en temps pour tout le dossier
const AWAKE = 20e3;  // la connexion a répondu il y a moins longtemps : on s'y fie. Sinon, une question brève d'abord
const PROBE = 5e3;   // … à laquelle elle doit répondre avant ce délai
// Deux connexions par compte pour lire et classer : le dossier que montre la page garde la sienne, les autres (les envoyés, pour les
// conversations ; ce que relit l'écoute) passent par la seconde. Changer de dossier (SELECT) est lent chez Gmail : plus d'aller-retour.
const POOL = 2;
const SINGLE = 10 * 60e3; // seconde connexion refusée (trop de connexions…) : on s'en passe pendant ce temps
const REST = 3 * 60e3;    // une connexion inutilisée depuis ce temps est rendue au serveur…
const KEEP_FOR = 12 * 3600e3; // … sauf la principale, tant qu'une page ou l'écoute est là et qu'on s'est servi du compte depuis moins longtemps
const KEEP = 4 * 60e3;    // celle-ci reçoit une question brève après ce temps de silence, pour qu'aucun pare-feu ne l'oublie
// Les conversations du haut de la liste sont lues d'avance, comme la page les demande à l'ouverture : les ouvrir ne demande alors plus
// rien au serveur. Un message ne change jamais : ce qui en a été lu est gardé en mémoire, dans une limite.
const AHEAD = 8;          // conversations lues d'avance
const AHEAD_MSGS = 12;    // … leurs messages les plus récents, au plus
const AHEAD_BYTES = 400e3; // … sauf un message plus gros que cela : il sera lu à l'ouverture
const AHEAD_LOT = 600e3;  // lus d'avance d'un coup, au plus : la personne qui demande autre chose n'attend pas davantage
const KEPT_BYTES = 16e6;  // textes gardés, par compte
const LOT_BYTES = 4e6;    // lus d'un coup, au plus (plusieurs messages en un aller-retour)
// Plus rien ne passe depuis ce temps : le serveur ne répond plus. Une lecture est alors refaite, une fois, sur une connexion neuve.
// Un travail de fond cède plus vite la place, surtout si la personne attend derrière.
const HUSH = { read: 20e3, reread: 75e3, act: 150e3, write: 5 * 60e3, back: 30e3, yield: 8e3 };
const MOST = 5 * 60e3; // une opération ne dure pas plus longtemps
// La mémoire gardée sur le disque (voir lib/memoire.js) : réécrite au plus tôt après ce temps quand elle a changé, plus vite quand un
// dossier vient d'être lu en entier ; jamais pendant qu'une personne attend (une écriture bloque un instant).
const SAVE_EVERY = 3 * 60e3, SAVE_SOON = 20e3, SAVE_CALM = 4e3;
const DAV = /^(AddressBook|ContactCard|Calendar|CalendarEvent)\//;
const ASIDE = /^(AddressBook|ContactCard|Calendar|CalendarEvent|SieveScript)\//; // d'autres serveurs que celui du courriel
const READS = new Set(['Mailbox/get', 'Email/query', 'Email/get', 'Thread/get', 'Identity/get', 'Quota/get', 'SieveScript/get']);
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');
// Le dossier d'une liste (« inMailbox », seul ou parmi d'autres conditions), et les mots d'un filtre.
const inMailboxOf = (f) => (f?.inMailbox ? String(f.inMailbox) : f?.operator === 'AND' ? (f.conditions || []).map(inMailboxOf).find(Boolean) || null : null);
const keysOf = (f, out = new Set()) => { if (f?.operator) (f.conditions || []).forEach((c) => keysOf(c, out)); else Object.keys(f || {}).forEach((k) => out.add(k)); return out; };
const TEXTUAL = ['text', 'from', 'to', 'cc', 'bcc', 'subject', 'body'];
// La liste d'un dossier telle que la page la montre (« queryRows » dans public/app.js) : pas une recherche, ni une autre demande.
const listing = (a) => !!a && typeof a.collapseThreads === 'boolean' && a.calculateTotal === true && !!inMailboxOf(a.filter) && !TEXTUAL.some((k) => keysOf(a.filter).has(k));

const SEARCH_KEY = { $seen: 'seen', $flagged: 'flagged', $answered: 'answered', $draft: 'draft' }; // … dans une recherche IMAP
// Les onglets de la boîte de réception de Gmail (« category: » de sa recherche), et combien de temps garder ce qu'il en dit.
const GMAIL_CATS = ['primary', 'social', 'promotions', 'updates', 'forums'], RAW_FRESH = 2 * 60e3;
const SYSTEM = { $seen: '\\Seen', $flagged: '\\Flagged', $answered: '\\Answered', $draft: '\\Draft' };
const FROM_SYSTEM = Object.fromEntries(Object.entries(SYSTEM).map(([k, v]) => [v.toLowerCase(), k]));
const NICE = { $forwarded: '$Forwarded', $junk: '$Junk', $notjunk: '$NotJunk', $mdnsent: '$MDNSent', $phishing: '$Phishing' };
const flagOf = (kw) => SYSTEM[kw] || NICE[kw] || kw;
// Dans une boîte partagée, les dossiers sont rarement marqués : leur nom suffit (au premier niveau).
const NAMED = [['sent', /^(?:sent(?: items| messages| mail)?|envoy[ée]s|(?:[ée]l[ée]ments|messages) envoy[ée]s)$/i], ['drafts', /^(?:drafts?|brouillons?)$/i],
  ['trash', /^(?:trash|bin|deleted(?: items| messages)?|corbeille|[ée]l[ée]ments supprim[ée]s)$/i], ['junk', /^(?:junk(?: e-?mail)?|spam|pourriels?|courrier ind[ée]sirable|ind[ée]sirables?)$/i], ['archive', /^archives?$/i]];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Une adresse d'envoi qu'on ajoute soi-même : rien qui puisse en faire deux, ni sortir de l'en-tête.
const SENDER = /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/;
const MAX_SENDERS = 20; // « Vingt autres adresses au plus »
const ROLES = { '\\inbox': 'inbox', '\\sent': 'sent', '\\drafts': 'drafts', '\\trash': 'trash', '\\junk': 'junk', '\\archive': 'archive', '\\all': 'all', '\\flagged': 'flagged', '\\important': 'important' };

const addrs = (list) => (list || []).filter((a) => a?.address).map((a) => ({ name: a.name || null, email: a.address }));
const ids = (s) => [...String(s || '').matchAll(/<([^<>\s]+)>/g)].map((m) => m[1]);
const baseSubject = (s) => String(s || '').replace(/^(\s*(re|fwd?|tr|rép|ref)\s*(\[\d+\])?:\s*)+/i, '').trim().toLowerCase();
// Une date illisible dans un message (cela arrive) ne doit jamais faire échouer une liste entière.
const iso = (d) => { const t = d ? new Date(d).getTime() : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const rfcDate = (d) => d.toUTCString().replace('GMT', '+0000');

// Les jeux de mots-clés identiques sont partagés entre messages : des dizaines de milliers de messages
// n'ont en pratique qu'une poignée de combinaisons. Ils ne sont donc jamais modifiés sur place.
const KW = new Map();
function kwSet(list) {
  const arr = [...new Set(list)].sort(), k = arr.join(' ');
  let s = KW.get(k);
  if (!s) { if (KW.size > 20000) KW.clear(); s = new Set(arr); KW.set(k, s); }
  return s;
}

class JmapError extends Error {
  constructor(type, description) { super(description || type); this.type = type; }
}
// La bibliothèque IMAP ne lève pas d'erreur quand le serveur refuse, ou quand la connexion se perd en route : elle rend « false » (ou
// rien, sans dossier ouvert).
const must = async (job) => { const r = await job; if (!r) throw new JmapError('serverFail', 'Le serveur de courriel n’a pas fait ce qui était demandé'); return r; };

export function createImapBackend({ env, log, mask, HttpError, dataDir, version, track = () => {}, key = null }) {
  const port = (v, d) => Number(v) || d;
  const sec = (v, p, tlsPort) => { const s = String(v || '').toLowerCase(); return ['tls', 'starttls', 'none'].includes(s) ? s : p === tlsPort ? 'tls' : 'starttls'; };
  const insecure = env.MAIL_TLS_INSECURE === '1' || env.JMAP_TLS_INSECURE === '1';
  const imapPort = port(env.IMAP_PORT, 993);
  const smtpPort = port(env.SMTP_PORT, 587);
  const cfg = {
    imap: { host: env.IMAP_HOST.trim(), port: imapPort, security: sec(env.IMAP_SECURITY, imapPort, 993) },
    smtp: { host: (env.SMTP_HOST || env.IMAP_HOST).trim(), port: smtpPort, security: sec(env.SMTP_SECURITY, smtpPort, 465), auth: String(env.SMTP_AUTH || 'login').toLowerCase() !== 'none' },
    domain: (env.MAIL_DOMAIN || '').trim().replace(/^@/, ''),
  };
  const tls = insecure ? { rejectUnauthorized: false } : undefined;
  const outbox = createOutbox(dataDir, log);
  // Ce que Harfang sait des dossiers de chaque compte, gardé chiffré d'un démarrage à l'autre (voir lib/memoire.js).
  const memory = key && !/^(0|non|no|off|false)$/i.test(String(env.MAIL_MEMORY || '').trim()) ? createMemory({ dataDir, key, log }) : null;
  const server = `${cfg.imap.host}:${cfg.imap.port}`;
  memory?.sweep();
  // Règles de classement : par ManageSieve, quand le serveur l'offre (port 4190 par défaut).
  cfg.sieve = { host: (env.SIEVE_HOST || env.IMAP_HOST).trim(), port: port(env.SIEVE_PORT, 4190), security: ['tls', 'starttls', 'none'].includes(env.SIEVE_SECURITY) ? env.SIEVE_SECURITY : cfg.imap.security === 'none' ? 'none' : 'starttls' };
  // Contacts et agenda : par CardDAV et CalDAV, quand leurs adresses sont indiquées.
  cfg.dav = { cardUrl: (env.CARDDAV_URL || '').trim(), calUrl: (env.CALDAV_URL || '').trim() };
  let sieveState = { at: 0, ok: false, probing: null };
  // On ne propose les règles que si un service ManageSieve répond ; la question est reposée de temps en temps.
  function sieveAvailable() {
    if (env.SIEVE_HOST === 'off') return Promise.resolve(false);
    if (Date.now() - sieveState.at < (sieveState.ok ? 6 * 3600e3 : 10 * 60e3)) return Promise.resolve(sieveState.ok);
    sieveState.probing ||= new Promise((resolve) => {
      const s = net.connect({ host: cfg.sieve.host, port: cfg.sieve.port, timeout: 3000 });
      const done = (ok) => { s.destroy(); sieveState = { at: Date.now(), ok, probing: null }; resolve(ok); };
      s.once('data', (d) => done(/IMPLEMENTATION|SIEVE/i.test(d.toString())));
      s.once('error', () => done(false)); s.once('timeout', () => done(false));
    });
    return sieveState.probing;
  }

  // « pass » est un mot de passe, ou { oauth, token } : un jeton d'accès OAuth, renouvelé d'heure en heure.
  // Un jeton OAuth se présente comme tel ; celui du fournisseur d'essai (« plain »), comme un mot de passe.
  const authOf = (user, pass) => (pass && typeof pass === 'object' ? (pass.plain ? { user, pass: pass.token } : { user, accessToken: pass.token }) : { user, pass });
  function newClient(user, pass) {
    const c = new ImapFlow({
      host: cfg.imap.host, port: cfg.imap.port, secure: cfg.imap.security === 'tls',
      ...(cfg.imap.security === 'starttls' ? { doSTARTTLS: true } : cfg.imap.security === 'none' ? { doSTARTTLS: false } : {}),
      auth: authOf(user, pass), tls, logger: false, disableAutoIdle: true, maxIdleTime: 9 * 60e3,
      clientInfo: { name: 'Harfang', version }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 10 * 60e3, // au-delà de l'écoute IDLE, relancée toutes les 9 minutes
    });
    c.on('error', () => {});
    // Un serveur annonce aussi, au milieu d'une réponse, ce qu'un autre logiciel vient de changer, parfois sans le numéro
    // du message : ces lignes-là ne répondent pas à la question.
    const all = c.fetchAll.bind(c);
    c.fetchAll = async (...a) => (await all(...a)).filter((m) => m.uid);
    return c;
  }
  async function connect(c) {
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('délai dépassé')), 45e3); });
    try { await Promise.race([c.connect(), late]).finally(() => clearTimeout(timer)); } catch (e) {
      try { c.close(); } catch {}
      if (e.authenticationFailed) throw new HttpError(401, 'Identifiants refusés');
      throw new HttpError(502, 'Serveur de courriel injoignable : ' + (e.code || e.responseText || e.message));
    }
    return c;
  }

  // ---------- un compte ----------
  class Account {
    constructor(user, pass) {
      this.user = user; this.pass = pass;
      this.id = 'a' + sha(user.toLowerCase()).slice(0, 12);
      this.queue = Promise.resolve(); this.used = Date.now(); this.asked = 0;
      this.conns = []; this.cur = null; this.single = 0; this.gen = 0; this.home = 'INBOX'; // voir « conn »
      this.kept = new Map(); this.keptBytes = 0; this.huge = new Set(); this.coming = []; // voir « bodiesOf » et « ahead »
      this.boxes = new Map(); this.boxesAt = 0; this.index = new Map(); this.threads = new Threads();
      this.counts = new Map(); this.dirty = new Set(); this.tells = new Set(); this.davQueue = Promise.resolve();
      this.blobs = new Map(); this.moved = new Map(); this.streams = new Set(); this.pace = 0.25; this.isGmail = false;
      this.sending = new Map(); // message → promesse : il est en train de partir
      this.due = 0; // demandes de la personne qui attendent leur tour
      this.changes = 0; this.savedChanges = 0; this.savedAt = Date.now(); // voir « remember »
      this.finder = new Finder(this, { open: () => this.sideConn(), log, mask, JmapError });
    }
    // De quoi s'identifier au serveur : le jeton OAuth du moment, ou le mot de passe.
    cred() { return this.token ? { token: this.token, plain: this.plain } : this.pass; }
    // Une seule opération IMAP à la fois par compte : la connexion ne sait en mener qu'une.
    // Travail de fond : passe par la même file, sans compter comme une activité de la personne.
    quietly(fn) { const job = () => { this.asked = 0; return this.within(fn, { quiet: () => (this.due ? HUSH.yield : HUSH.back), most: 2 * MOST }); }, p = this.queue.then(job, job); this.queue = p.then(() => this.sign(), () => this.sign()); return p; }
    // « asked » : quand la demande est arrivée. Un dossier vérifié auprès du serveur depuis ne l'est pas de nouveau (voir « sync »).
    run(fn) {
      const at = Date.now(), job = () => { this.due--; this.asked = at; return fn(); };
      this.due++;
      const p = this.queue.then(job, job);
      this.queue = p.then(() => this.sign(), () => this.sign());
      this.used = Date.now();
      return p;
    }
    // Les connexions ont-elles reçu quelque chose depuis la dernière fois ?
    sign() { for (const c of this.conns) { const h = c.harfang, n = c.stats().received || 0; if (n !== h.bytes) { h.bytes = n; h.heard = Date.now(); } } }
    // Ce qui est passé par les connexions, en tout : ce qui bouge montre qu'un travail avance.
    traffic() { let n = 0; for (const c of new Set([...this.conns, this.cur])) if (c) { const x = c.stats(); n += x.sent + x.received; } return n; }
    // Un serveur qui ne répond plus ne doit pas bloquer la personne indéfiniment : si plus rien ne passe depuis un moment, ou si
    // l'opération n'en finit pas, on coupe la connexion, ce qui la fait échouer ; la suivante en ouvrira une neuve.
    within(fn, { cut = true, quiet = HUSH.act, most = MOST } = {}) {
      // Une erreur levée d'emblée (une référence introuvable…) ne laisse derrière elle aucune minuterie : oubliée, celle-ci couperait
      // plus tard la connexion chaque seconde et se plaindrait sans que personne l'écoute.
      let work;
      try { work = fn(); } catch (e) { return Promise.reject(e); }
      let timer, was = -1, moved = Date.now();
      const t0 = moved;
      const late = new Promise((_, reject) => {
        timer = setInterval(() => {
          const now = Date.now(), n = this.traffic();
          if (n !== was) { was = n; moved = now; }
          if (now - moved < (typeof quiet === 'function' ? quiet() : quiet) && now - t0 < most) return;
          if (cut) { try { this.client?.close(); } catch {} this.suspect(); }
          reject(Object.assign(new JmapError('serverUnavailable', 'Le serveur de courriel ne répond pas'), { silent: cut }));
        }, 1000);
      });
      return Promise.race([work, late]).finally(() => clearInterval(timer));
    }
    // La connexion a lâché au milieu d'une lecture (serveur redémarré, inactivité), ou s'est tue : la même demande, sur une neuve.
    again(fn, what) {
      return fn(HUSH.read).catch((e) => {
        if (!e.silent && (e instanceof JmapError || e instanceof HttpError || this.client?.usable)) throw e;
        log('debug', 'imap.reprise', { utilisateur: mask(this.user), methode: what, raison: e.message });
        return fn(HUSH.reread);
      });
    }
    // Contacts, agenda et règles viennent d'un autre serveur : ni eux ni le courriel ne s'attendent.
    apart(fn) { const p = this.davQueue.then(fn, fn); this.davQueue = p.then(() => {}, () => {}); this.used = Date.now(); return p; }
    // La connexion de l'opération en cours (voir « conn »).
    get client() { return this.cur; }
    // Une connexion prête, de préférence celle qui a déjà sous la main le dossier voulu (« want »). Le dossier que montre la page
    // (« home ») garde la sienne : un autre prend la seconde, ouverte d'avance ; sans elle (pas encore prête, ou refusée), la moins
    // récemment servie change de dossier, comme avec une seule connexion. On n'attend jamais la seconde.
    async conn(want = null) {
      const oldest = (x, y) => x.harfang.used - y.harfang.used;
      for (;;) {
        const live = this.conns.filter((x) => x.usable);
        let c = want ? live.find((x) => x.mailbox?.path === want) : live.includes(this.cur) ? this.cur : live.sort(oldest).at(-1);
        if (!c && want && live.length) {
          c = live.find((x) => !x.mailbox);
          if (!c) {
            if (live.length < POOL) this.spare(); // pour la prochaine fois
            const others = want === this.home ? live : live.filter((x) => x.mailbox?.path !== this.home);
            c = (others.length ? others : live).sort(oldest)[0];
          }
        }
        if (c && !(await this.awake(c))) continue; // perdue en silence : une autre, ou une neuve
        c ||= await this.fresh();
        c.harfang.used = Date.now();
        this.cur = c;
        return c;
      }
    }
    // Restée un moment sans servir, une connexion a pu se perdre sans que personne le dise (pare-feu, routeur redémarré, veille) : une
    // question brève d'abord (« force » : de toute façon). Sans réponse, celles qui se taisent aussi sont tenues pour perdues.
    async awake(c, force = false) {
      this.sign();
      if (!force && Date.now() - c.harfang.heard < AWAKE) return true;
      let timer;
      const fine = await Promise.race([c.noop().then(() => c.usable, () => false), new Promise((r) => { timer = setTimeout(r, PROBE, false); })]);
      clearTimeout(timer);
      if (fine) { c.harfang.heard = c.harfang.probed = Date.now(); return true; }
      log('debug', 'imap.perdue', { utilisateur: mask(this.user) });
      try { c.close(); } catch {}
      this.suspect();
      return false;
    }
    suspect() {
      this.sign();
      for (const c of this.conns) if (Date.now() - c.harfang.heard >= AWAKE) { try { c.close(); } catch {} }
      this.conns = this.conns.filter((x) => x.usable);
    }
    // Ouvre la seconde connexion en arrière-plan, si elle manque et n'a pas été refusée récemment.
    spare() {
      if (this.sparing || Date.now() - this.single < SINGLE || this.conns.filter((x) => x.usable).length >= POOL) return;
      this.sparing = this.fresh(true).catch(() => null).finally(() => { this.sparing = null; });
    }
    // Une connexion neuve. Pour la première, une erreur se dit (identifiants refusés, serveur injoignable) ; la seconde n'en dit aucune :
    // on s'en passe un moment (« single »). La première fait ouvrir la seconde en arrière-plan.
    async fresh(second = false) {
      const gen = this.gen, c = newClient(this.user, this.cred());
      c.harfang = { heard: 0, bytes: 0, used: 0, probed: 0 };
      c.on('close', () => { this.conns = this.conns.filter((x) => x !== c); });
      try { await connect(c); } catch (e) {
        if (!second) throw e;
        this.single = Date.now();
        log('debug', 'imap.seconde-refusee', { utilisateur: mask(this.user), raison: e.message });
        return null;
      }
      // Compte refermé entre-temps, ou déjà assez de connexions : celle-ci ne sert pas.
      if (second && (gen !== this.gen || this.conns.filter((x) => x.usable).length >= POOL)) { c.logout().catch(() => { try { c.close(); } catch {} }); return null; }
      for (const [k, v] of this.known || []) if (!c.folders.has(k)) c.folders.set(k, v);
      c.harfang.heard = c.harfang.used = Date.now();
      this.conns.push(c);
      this.isGmail = c.capabilities.has('X-GM-EXT-1');
      this.verified = true;
      log('debug', 'imap.connecte', { utilisateur: mask(this.user), ...(second ? { seconde: true } : {}) });
      if (!second) this.spare();
      return c;
    }
    // Une connexion à part, pour chercher sans occuper les autres. Elle hérite de la liste des dossiers déjà connue, ce qui évite d'en
    // redemander un à chaque ouverture.
    async sideConn() {
      const c = await connect(newClient(this.user, this.cred()));
      for (const [k, v] of this.known || []) c.folders?.set(k, v);
      return c;
    }
    // L'écoute de la boîte de réception (IDLE) : une seule connexion, pour toutes les pages ouvertes sur ce compte. Coupée,
    // elle est refaite, de plus en plus tard ; les pages, elles, gardent leur flux.
    async listen() {
      if (this.listening) return;
      this.listening = true;
      let wait = 2000, before = false, since = 0; // « since » : depuis quand l'écoute ne se refait plus
      const news = () => { for (const f of this.tells) f(); };
      while (this.streams.size) {
        const c = newClient(this.user, this.cred()), t0 = Date.now();
        this.ear = c;
        try {
          const closed = new Promise((resolve) => c.on('close', resolve));
          await connect(c);
          await c.mailboxOpen('INBOX', { readOnly: true });
          for (const ev of ['exists', 'expunge', 'flags']) c.on(ev, news);
          c.on('exists', () => { this.finder.touch(['INBOX']); this.wroteAt = Date.now(); this.dirty.add('INBOX'); });
          if (before) news(); // ce qui est arrivé pendant la coupure
          before = true; since = 0;
          // IDLE est relancé de temps en temps : certains serveurs coupent une écoute trop longue.
          let over = false;
          closed.then(() => { over = true; });
          while (!over && c.usable && this.streams.size) if (await Promise.race([c.idle().then(() => 'ok', () => 'rompu'), closed]) === 'rompu') break;
          since ||= Date.now(); // coupée : la suivante dira si ce n'était qu'un instant
        } catch (e) {
          if (e.status === 401) for (const s of [...this.streams]) { this.streams.delete(s); s.end(e); } // ces identifiants ne valent plus
          else {
            log('debug', 'imap.ecoute', { utilisateur: mask(this.user), raison: e.message });
            // Une page attend le retour ; l'écoute de Harfang (« most »), elle, veut le savoir : c'est peut-être une panne à annoncer.
            since ||= t0;
            for (const s of [...this.streams]) if (s.most && Date.now() - Math.max(since, s.at) >= s.most) { this.streams.delete(s); s.end(Object.assign(e, { since: Math.max(since, s.at) })); }
          }
        }
        try { c.close(); } catch {}
        if (!this.streams.size) break;
        wait = Date.now() - t0 > 60e3 ? 2000 : Math.min(60e3, wait * 2);
        await new Promise((resolve) => { this.earlier = resolve; setTimeout(resolve, wait).unref?.(); });
      }
      this.listening = false; this.ear = null;
    }
    // Plus aucune page : l'écoute est rendue au serveur, un peu plus tard (une page qu'on recharge revient aussitôt).
    hush() { setTimeout(() => { if (!this.streams.size) { this.earlier?.(); try { this.ear?.close(); } catch {} } }, 15e3).unref?.(); }
    close() { this.gen++; const all = this.conns; this.conns = []; this.cur = null; this.finder.close(); for (const c of all) c.logout().catch(() => { try { c.close(); } catch {} }); }
    // Chaque minute : une connexion inutilisée depuis un moment est rendue au serveur. La principale (celle du dossier que montre la
    // page) reste ouverte tant qu'une page ou l'écoute est là et que le compte a servi récemment : revenir sur la page ne demande ni
    // nouvelle connexion ni identification. Une question brève de temps en temps la garde en vie.
    rest() {
      const now = Date.now(), keep = this.streams.size > 0 && now - this.used < KEEP_FOR;
      this.sign();
      const live = this.conns.filter((x) => x.usable);
      const main = live.find((x) => x.mailbox?.path === this.home) || [...live].sort((x, y) => y.harfang.used - x.harfang.used)[0];
      for (const c of live) {
        if (keep && c === main) { if (now - c.harfang.heard > KEEP) this.quietly(() => this.awake(c, true)).catch(() => {}); continue; }
        if (now - Math.max(c.harfang.used, c.harfang.heard) > REST) { this.conns = this.conns.filter((x) => x !== c); c.logout().catch(() => { try { c.close(); } catch {} }); }
      }
    }
    async open(p) {
      const c = await this.conn(p);
      if (c.mailbox && c.mailbox.path === p) return c.mailbox;
      try {
        const mb = await c.mailboxOpen(p);
        // Certains services (Outlook.com, Exchange) ne gardent que les marques d'origine : ni épingles, ni catégories, ni reports.
        if (p.toUpperCase() === 'INBOX' && mb.permanentFlags) this.noKeywords = mb.permanentFlags.size > 0 && !mb.permanentFlags.has('\\*');
        return mb;
      } catch (e) {
        if (!c.usable) throw e; // connexion coupée : le dossier n'y est pour rien
        throw new JmapError('notFound', 'Dossier inaccessible : ' + (e.responseText || e.message));
      }
    }
    get gmail() { return this.isGmail; }

    // ----- mémoire gardée sur le disque (voir lib/memoire.js) -----
    // Ce qu'on garde d'un dossier : seulement s'il est suivi en entier (pas un reste de recherche) et que le serveur sait dire ce qui
    // y a changé depuis (CONDSTORE) : sans quoi on ne pourrait pas se fier à ce qu'on relit. Des messages récents : en-têtes,
    // structure, aperçu ; des autres : numéro, date, taille, drapeaux. Jamais leur texte.
    snapshot() {
      const kws = [], kwAt = new Map(), boxes = [];
      const kwOf = (s) => { let i = kwAt.get(s); if (i === undefined) { i = kws.length; kws.push([...s]); kwAt.set(s, i); } return i; };
      let n = 0;
      for (const ix of this.index.values()) {
        if (ix.partial || !(ix.modseq > 0n) || !ix.uv) continue;
        const msgs = [], rich = [];
        for (const e of ix.msgs.values()) {
          if (!e.loaded) { msgs.push([e.uid]); continue; }
          const row = [e.uid, Math.round(e.date / 1000), e.size, kwOf(e.kw), e.deleted ? 1 : 0];
          if (e.gm || e.labels) row.push(e.gm || 0, e.labels ? [...e.labels] : 0);
          msgs.push(row);
          if (e.env) rich.push([e.uid, e.env, e.struct || 0, e.preview === undefined ? null : e.preview]);
        }
        n += msgs.length;
        boxes.push({ path: ix.path, uv: ix.uv, maxUid: ix.maxUid, modseq: String(ix.modseq), next: ix.next || 0, count: ix.count ?? null, complete: !!ix.complete, wantEnv: !!ix.wantEnv, msgs, rich });
      }
      return { user: this.user.toLowerCase(), gmail: !!this.isGmail, at: Date.now(), kws, boxes, n };
    }
    // Le détail gardé des messages qu'un dossier déjà lu connaît sans l'avoir encore lu (voir « restore »).
    fill(ix, b, kws, modseq) {
      let n = 0;
      // Le repère d'abord : quoi qu'il arrive ensuite, la prochaine lecture redemande ce qui a changé depuis la mémoire.
      if (modseq < ix.modseq) ix.modseq = modseq;
      ix.sorted = null; ix.at = 0; ix.checked = 0;
      for (const row of b.msgs) {
        const e = Array.isArray(row) && row.length > 1 ? ix.msgs.get(row[0]) : null;
        if (!e || e.loaded) continue;
        Object.assign(e, { loaded: true, date: (Number(row[1]) || 0) * 1000, size: Number(row[2]) || 0, kw: kws[row[3]] || kwSet([]), deleted: !!row[4] });
        if (row[5]) e.gm = String(row[5]);
        if (Array.isArray(row[6])) e.labels = new Set(row[6]);
        n++;
      }
      for (const [uid, env, struct, preview] of Array.isArray(b.rich) ? b.rich : []) {
        const e = ix.msgs.get(uid);
        if (!e || e.env || !env || !Array.isArray(env.messageId)) continue;
        e.env = env;
        if (struct) e.struct = struct;
        if (typeof preview === 'string') e.preview = preview;
        this.threads.link(e.id, env);
      }
      return n;
    }
    // Ce qui a été gardé redevient l'index. Chaque dossier sera vérifié auprès du serveur à sa prochaine lecture (voir « sync ») :
    // inchangé, il sert tel quel ; sinon, on ne lit que les nouveaux messages, les drapeaux changés et ceux qui sont partis.
    restore(data) {
      if (!data || String(data.user) !== this.user.toLowerCase() || !Array.isArray(data.boxes)) return 0;
      const kws = (data.kws || []).map((l) => kwSet(Array.isArray(l) ? l : []));
      let n = 0;
      for (const b of data.boxes) {
        if (!b?.path || !Array.isArray(b.msgs)) continue;
        let modseq = 0n;
        try { modseq = BigInt(b.modseq || 0); } catch { continue; }
        // Déjà là : l'écoute, qui n'a pas la clé de cette mémoire (compte relié par OAuth), a pu lire ce dossier avant que la personne
        // revienne. Ce qu'elle en sait est plus frais ; la mémoire comble ce qui lui manque (le détail des messages), et le dossier sera
        // revérifié depuis le repère de la mémoire, plus ancien, pour que rien de ce qui a changé entre-temps ne passe inaperçu.
        const had = this.index.get(b.path);
        if (had) { if (!had.partial && had.uv === String(b.uv) && modseq > 0n && had.modseq > 0n) n += this.fill(had, b, kws, modseq); continue; }
        const ix = this.blank(b.path, String(b.uv));
        Object.assign(ix, { partial: false, complete: !!b.complete, wantEnv: !!b.wantEnv, maxUid: Number(b.maxUid) || 0, modseq, next: Number(b.next) || 0, at: 0, checked: 0 });
        if (b.count != null) ix.count = Number(b.count);
        for (const row of b.msgs) {
          if (!Array.isArray(row) || !(row[0] > 0)) continue;
          const e = this.entry(ix, row[0]);
          if (row.length > 1) {
            Object.assign(e, { loaded: true, date: (Number(row[1]) || 0) * 1000, size: Number(row[2]) || 0, kw: kws[row[3]] || kwSet([]), deleted: !!row[4] });
            if (row[5]) e.gm = String(row[5]);
            if (Array.isArray(row[6])) e.labels = new Set(row[6]);
          }
          ix.msgs.set(e.uid, e);
        }
        for (const [uid, env, struct, preview] of Array.isArray(b.rich) ? b.rich : []) {
          const e = ix.msgs.get(uid);
          if (!e || !env || !Array.isArray(env.messageId)) continue;
          e.env = env;
          if (struct) e.struct = struct;
          if (typeof preview === 'string') e.preview = preview;
          this.threads.link(e.id, env);
        }
        this.index.set(b.path, ix);
        n += ix.msgs.size;
      }
      if (data.gmail) this.isGmail = true;
      return n;
    }
    // À l'ouverture du compte, avant toute demande (elles attendent leur tour derrière).
    async recall() {
      if (!this.memo) return;
      const t0 = Date.now(), empty = !this.index.size, data = await memory.read(this.memo.file, this.memo.key);
      const n = data ? this.restore(data) : 0;
      if (empty) { this.savedChanges = this.changes; this.savedAt = Date.now(); } // sinon, ce qu'il savait déjà sera gardé avec
      if (n) log('debug', 'imap.memoire-lue', { utilisateur: mask(this.user), messages: n, ms: Date.now() - t0 });
    }
    // Gardée de temps en temps, quand elle a changé et que la personne n'attend rien ; « now » : sans attendre (arrêt, compte refermé).
    // Seulement pour des identifiants que le serveur a acceptés : un mauvais mot de passe n'écrase rien.
    remember(now = false) {
      if (!this.memo || !this.verified || this.saving || this.changes === this.savedChanges) return null;
      if (!now && (Date.now() - this.savedAt < (this.soon ? SAVE_SOON : SAVE_EVERY) || Date.now() - this.used < SAVE_CALM || this.due)) return null;
      const changes = this.changes, t0 = Date.now(), data = this.snapshot();
      if (!data.boxes.length) return null;
      this.saving = true;
      const writing = memory.write(this.memo.file, this.memo.key, data), took = Date.now() - t0; // ce qui bloque : le relevé, puis sa mise en texte
      return writing.then((bytes) => {
        this.savedChanges = changes; this.savedAt = Date.now(); this.soon = false;
        log('debug', 'imap.memoire-gardee', { utilisateur: mask(this.user), messages: data.n, octets: bytes, ms: took });
      }, (e) => log('warn', 'imap.memoire-ecriture', { utilisateur: mask(this.user), raison: e.code || e.message })).finally(() => { this.saving = false; });
    }

    // ----- identité (le nom affiché et l'adresse ne sont pas connus d'un serveur IMAP) -----
    // Rangée par serveur et par compte : deux comptes de même nom sur deux serveurs restent distincts.
    identityFile(legacy = false) { return path.join(dataDir, 'identities', crypto.createHash('sha256').update((legacy ? '' : cfg.imap.host.toLowerCase() + '\0') + this.user.trim().toLowerCase()).digest('hex') + '.json'); }
    // L'ancien emplacement (par nom seul) reste lu, pour les identités enregistrées avant ce changement.
    savedIdentity() {
      for (const file of [this.identityFile(), this.identityFile(true)]) {
        try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); return s && typeof s === 'object' ? s : {}; } catch {}
      }
      return {};
    }
    identity(saved = this.savedIdentity()) {
      const email = saved.email || (this.user.includes('@') ? this.user : cfg.domain ? `${this.user}@${cfg.domain}` : this.user);
      return { id: 'principale', name: saved.name || '', email, replyTo: null, bcc: null, textSignature: '', htmlSignature: '', mayDelete: false };
    }
    // Les autres adresses de la personne (un alias, « Envoyer en tant que » de Gmail) : le serveur d'envoi dit s'il les accepte.
    otherIdentities(saved = this.savedIdentity()) {
      return (Array.isArray(saved.others) ? saved.others : []).filter((o) => typeof o?.id === 'string' && typeof o.email === 'string')
        .map((o) => ({ id: o.id, name: String(o.name || ''), email: o.email, replyTo: null, bcc: null, textSignature: '', htmlSignature: '', mayDelete: true }));
    }
    // Écrire au nom d'une boîte partagée dont le nom est une adresse (« info@… ») : le serveur d'envoi dira s'il le permet.
    async sharedIdentities() {
      if (!this.boxes) await this.loadBoxes('').catch(() => null);
      const seen = new Set([this.identity(), ...this.otherIdentities()].map((i) => i.email.toLowerCase())), out = [];
      for (const b of this.boxes?.values() || []) {
        const email = String(b.shared || '').trim();
        if (!EMAIL.test(email) || seen.has(email.toLowerCase())) continue;
        seen.add(email.toLowerCase());
        out.push({ id: 'partage-' + b64(email.toLowerCase()), name: '', email, replyTo: null, bcc: null, textSignature: '', htmlSignature: '', mayDelete: false, shared: true });
      }
      return out;
    }
    saveIdentity(patch) {
      const saved = this.savedIdentity(), cur = this.identity(saved);
      const next = { name: String(patch.name ?? cur.name).slice(0, 200), email: String(patch.email ?? cur.email).trim().slice(0, 320) };
      if (!/^[^\s@<>]+@[^\s@<>]+$/.test(next.email)) throw new JmapError('invalidProperties', 'Adresse invalide');
      // L'adresse principale devient celle d'une autre : celle-ci s'efface, pour ne pas l'avoir deux fois.
      const others = this.otherIdentities(saved).filter((o) => o.email.toLowerCase() !== next.email.toLowerCase());
      this.writeIdentity({ ...next, ...(others.length ? { others: others.map(({ id, name, email }) => ({ id, name, email })) } : {}) });
    }
    writeIdentity(next) {
      const file = this.identityFile();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
    }
    // Ajouter, changer ou retirer une autre adresse d'envoi. « taken » : les adresses des boîtes partagées, déjà proposées.
    // Rien d'attendu entre la lecture et l'écriture : deux appareils à la fois ne s'écrasent pas.
    editOthers(fn, taken = new Set()) {
      const saved = this.savedIdentity(), me = this.identity(saved), others = this.otherIdentities(saved).map(({ id, name, email }) => ({ id, name, email }));
      const check = (o, self) => {
        const name = String(o.name ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200), email = String(o.email ?? '').trim();
        if (email.length > 320 || !SENDER.test(email)) throw new JmapError('invalidProperties', 'Adresse invalide');
        const k = email.toLowerCase();
        if (k === me.email.toLowerCase() || others.some((x) => x !== self && x.email.toLowerCase() === k)) throw new JmapError('invalidProperties', 'Cette adresse est déjà la vôtre');
        if (taken.has(k)) throw new JmapError('invalidProperties', 'Cette adresse est déjà proposée : c’est celle d’une boîte partagée');
        return { name, email };
      };
      const out = fn(others, check);
      this.writeIdentity({ ...(saved.name != null ? { name: saved.name } : {}), ...(saved.email ? { email: saved.email } : {}), ...(others.length ? { others } : {}) });
      return out;
    }

    // ----- dossiers -----
    // « counts » : ce qu'il faut compter — tout, la seule boîte de réception (« inbox »), ou rien, si l'on veut seulement savoir
    // quels dossiers existent.
    async loadBoxes(counts = 'all') {
      const c = await this.conn();
      // Le nombre de messages de chaque dossier arrive d'ordinaire avec la liste. Certains services (Outlook,
      // Microsoft 365…) ne savent pas : il faut leur demander chaque dossier à part. On n'attend alors que ceux qui
      // viennent de bouger ; les autres sont comptés peu à peu, entre deux demandes de la personne.
      const quick = c.capabilities.has('LIST-STATUS') && !c.skipListStatusArgs;
      const ask = () => c.list(quick ? { statusQuery: { messages: true, unseen: true, uidNext: true } } : {});
      let list = await ask();
      const listedAt = Date.now(); // voir « listed »
      const usable = (b) => !b.flags.has('\\Noselect') && !b.flags.has('\\NonExistent');
      // Les boîtes partagées (« info@… ») : celles d'autres personnes (« Other Users », « shared/… ») et les dossiers publics.
      // Chacune a sa boîte de réception, ses envoyés, sa corbeille ; aucune ne prend les rôles de la vôtre.
      const roots = [...(c.namespaces?.other || []).map((n) => ({ ...n, owned: true })), ...(c.namespaces?.shared || []).map((n) => ({ ...n, owned: false }))]
        .filter((n) => n?.prefix).sort((x, y) => y.prefix.length - x.prefix.length);
      const sharing = (p) => {
        const n = roots.find((r) => p.startsWith(r.prefix));
        if (!n) return null;
        const d = n.delimiter || '/', rest = p.slice(n.prefix.length);
        if (!n.owned) return { owner: n.prefix.endsWith(d) ? n.prefix.slice(0, -d.length) : n.prefix, within: rest, top: n.prefix.endsWith(d) ? n.prefix.slice(0, -d.length) : n.prefix, d };
        const owner = rest.split(d)[0];
        return owner ? { owner, within: rest.slice(owner.length + d.length), top: n.prefix + owner, d } : null;
      };
      // Brouillons, envoyés et corbeille sont indispensables : on les crée s'ils manquent.
      if (!this.ensured) {
        this.ensured = true;
        const have = new Set(list.filter((b) => usable(b) && !sharing(b.path)).map((b) => String(b.specialUse || '').toLowerCase()));
        const prefix = c.namespace?.prefix || '';
        let made = false;
        for (const [use, name] of [['\\drafts', 'Drafts'], ['\\sent', 'Sent'], ['\\trash', 'Trash']]) {
          if (have.has(use) || list.some((b) => b.path.toLowerCase() === (prefix + name).toLowerCase())) continue;
          try { await c.mailboxCreate(prefix + name); made = true; } catch {}
        }
        if (made) list = await ask();
      }
      this.known = new Map(c.folders); // pour les connexions suivantes : elles n'ont pas à redemander chaque dossier (voir « fresh »)
      const byPath = new Map(list.filter(usable).map((b) => [b.path, b]));
      if (quick) this.dirty.clear();
      else {
        const inbox = (p) => p.toUpperCase() === 'INBOX', fresh = (p) => Date.now() - (this.index.get(p)?.at || 0) < 60e3;
        for (const p of [...this.counts.keys(), ...this.dirty]) if (!byPath.has(p)) { this.counts.delete(p); this.dirty.delete(p); }
        const now = !counts ? [] : [...byPath.keys()].filter((p) => inbox(p) || (counts === 'all' && (this.dirty.has(p) || fresh(p)))).sort((x, y) => inbox(y) - inbox(x) || this.dirty.has(y) - this.dirty.has(x));
        for (const p of now.slice(0, COUNT_NOW)) await this.count(p);
      }
      const boxes = new Map(), taken = new Set(), theirs = new Set();
      // Bien des serveurs (cPanel, Courier…) rangent tout sous la boîte de réception (« INBOX.Envoyés ») : ce n'est que leur façon
      // de nommer, et ces dossiers-là sont au premier niveau.
      const ns = c.namespace, home = ns?.prefix && ns.delimiter && ns.prefix.endsWith(ns.delimiter) ? ns.prefix.slice(0, -ns.delimiter.length).toUpperCase() : '';
      for (const b of byPath.values()) {
        const sh = sharing(b.path);
        let role = sh ? null : b.path.toUpperCase() === 'INBOX' ? 'inbox' : ROLES[String(b.specialUse || '').toLowerCase()] || null;
        if (role && taken.has(role)) role = null;
        if (role) taken.add(role);
        // Le rôle d'un dossier dans sa boîte partagée : sa boîte de réception (« INBOX », ou la boîte elle-même chez Cyrus), puis
        // ses dossiers marqués ou nommés comme tels.
        let mine = null;
        if (sh) {
          const top = sh.within.split(sh.d), name = top.length === 1 ? top[0] : top.length === 2 && /^inbox$/i.test(top[0]) ? top[1] : '';
          mine = !sh.within || /^inbox$/i.test(sh.within) ? 'inbox' : ROLES[String(b.specialUse || '').toLowerCase()] || NAMED.find(([, re]) => re.test(name))?.[0] || null;
          if (mine && !['inbox', 'sent', 'drafts', 'trash', 'junk', 'archive'].includes(mine)) mine = null;
          if (mine && theirs.has(sh.owner + '\n' + mine)) mine = null;
          if (mine) theirs.add(sh.owner + '\n' + mine);
        }
        const id = b64(b.path), n = this.unghost(b.path, quick ? { total: b.status?.messages || 0, unread: b.status?.unseen || 0, next: Number(b.status?.uidNext) || 0 } : this.counts.get(b.path));
        const parent = b.parentPath && byPath.has(b.parentPath) && (sh ? b.parentPath !== sh.top : b.parentPath.toUpperCase() !== home) ? b64(b.parentPath) : null;
        boxes.set(id, {
          id, path: b.path, delimiter: b.delimiter || '/', name: b.name || b.path, role, parentId: parent,
          ...(sh ? { shared: sh.owner, sharedRole: mine } : {}),
          total: n?.total || 0, unread: n?.unread || 0, counted: !!n, subscribed: !!b.subscribed,
        });
      }
      this.boxes = boxes; this.boxesAt = Date.now();
      // Quand le serveur a donné cette liste, et avec quels nombres : une demande arrivée avant s'en contente (voir « mailboxGet »).
      this.listed = { at: listedAt, quick, counts };
      if (!quick && counts === 'all') this.tally();
      return boxes;
    }
    // Un message marqué « supprimé » (\\Deleted) par un autre logiciel, mais pas encore effacé, compte encore pour le serveur
    // (STATUS UNSEEN) ; la liste, elle, ne le montre pas. Le titre disait alors « (3) » sans un seul message non lu. Pour la
    // boîte de réception, on retire ceux que l'index connaît, tant que rien n'a été effacé depuis qu'il a été lu : sinon le serveur
    // ne les compte déjà plus, et ils seraient ôtés deux fois.
    unghost(p, n) {
      const ix = n && p.toUpperCase() === 'INBOX' ? this.index.get(p) : null;
      if (!ix || ix.partial) return n;
      const arrived = n.next ? Math.max(0, n.next - Math.max(ix.next || 0, ix.maxUid + 1)) : 0;
      if (n.total < ix.msgs.size + arrived) return n;
      let gone = 0, unseen = 0;
      for (const e of ix.msgs.values()) if (e.deleted) { gone++; if (!e.kw.has('$seen')) unseen++; }
      return gone ? { ...n, total: Math.max(0, n.total - gone), unread: Math.max(0, n.unread - unseen) } : n;
    }
    // Une écriture (lu, déplacé, effacé…) : la liste des dossiers lue avant ne peut plus servir telle quelle (voir « mailboxGet »).
    // Si c'est la boîte de réception, les autres pages et appareils l'apprennent par leur flux, sans attendre que le serveur de
    // courriel le dise à l'écoute (bien des serveurs ne signalent pas un message lu ailleurs).
    touched(p) {
      this.wroteAt = Date.now(); this.dirty.add(p);
      if (p.toUpperCase() !== 'INBOX' || !this.tells.size) return;
      clearTimeout(this.toldSoon);
      this.toldSoon = setTimeout(() => { for (const f of this.tells) f(); }, 2000);
      this.toldSoon.unref?.();
    }
    async count(p) {
      this.dirty.delete(p);
      const s = await this.client.status(p, { messages: true, unseen: true, uidNext: true }).catch((e) => { if (!this.client?.usable) throw e; return {}; });
      if (!s) throw new Error('connexion fermée');
      const n = { total: s.messages || 0, unread: s.unseen || 0, next: Number(s.uidNext) || 0, at: Date.now() };
      this.counts.set(p, n);
      return n;
    }
    // Les dossiers pas encore comptés, ou depuis longtemps : un à la fois, en arrière-plan. L'interface l'apprend par le
    // flux en direct.
    tally() {
      if (this.tallying) return;
      this.tallying = true;
      // « Mailbox » : des nombres qu'on n'avait pas encore, la page n'a que ses dossiers à relire ; « Email » : un dossier a changé.
      let news = '', told = Date.now();
      const tell = () => { if (news) for (const f of this.tells) f(news); news = ''; told = Date.now(); };
      const step = () => this.quietly(async () => {
        const now = Date.now(), b = now - this.used > 2 * 60e3 ? null : [...this.boxes.values()].find((x) => this.dirty.has(x.path) || now - (this.counts.get(x.path)?.at || 0) > COUNTED);
        if (!b) { this.tallying = false; tell(); return; }
        await this.conn();
        const { total, unread } = await this.count(b.path);
        if (!b.counted || b.total !== total || b.unread !== unread) { if (news !== 'Email') news = b.counted ? 'Email' : 'Mailbox'; Object.assign(b, { total, unread, counted: true }); }
        if (Date.now() - told > 4000) tell();
        setTimeout(step, 30);
      }).catch(() => { this.tallying = false; });
      setTimeout(step, 30);
    }
    async box(id) {
      if (!this.boxes.has(id)) await this.loadBoxes();
      const b = this.boxes.get(id);
      if (!b) throw new JmapError('notFound', 'Dossier introuvable');
      return b;
    }
    role(name) { return [...this.boxes.values()].find((b) => b.role === name) || null; }

    // ----- recherche -----
    // Un serveur qui ne lit que l'ASCII (Exchange) refuse les lettres accentuées : on lui demande alors le plus long morceau
    // qui n'en a pas (« union », pour « réunion »). Il en trouve un peu trop, plutôt que rien. Rend faux s'il refuse tout.
    // Les messages d'un dossier qu'une recherche de Gmail (X-GM-RAW) retient. Gardés deux minutes tant qu'aucun message n'y
    // arrive : une catégorie change rarement, et jamais depuis Harfang ; les messages partis sont écartés par la liste.
    async rawHits(b, ix, raw) {
      const sig = `${ix.uv}:${ix.maxUid}`, old = ix.raws?.get(raw);
      if (old && old.sig === sig && Date.now() - old.at < RAW_FRESH) return old.hits;
      await this.open(b.path);
      const c = this.client, got = await c.search({ gmailRaw: raw }, { uid: true });
      if (!got) { if (!c.usable) throw new Error('connexion fermée'); throw new JmapError('serverFail', 'Le serveur de courriel a refusé cette recherche'); }
      const hits = new Set(got);
      (ix.raws ||= new Map()).set(raw, { sig, at: Date.now(), hits });
      return hits;
    }
    async seek(c, q) {
      const hits = await c.search(q, { uid: true });
      if (hits || !c.usable) return hits;
      const bare = (s) => s.split(/[^\x20-\x7e]+/).map((x) => x.trim()).filter((x) => x.length > 2).sort((x, y) => y.length - x.length)[0] || s.normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim();
      const plain = Object.fromEntries(Object.entries(q).map(([k, v]) => [k, typeof v === 'string' && /[^\x20-\x7e]/.test(v) ? bare(v) : v]));
      if (JSON.stringify(plain) === JSON.stringify(q) || Object.values(plain).some((v) => v === '')) return false;
      log('debug', 'recherche.sans-accents', { utilisateur: mask(this.user) });
      return c.search(plain, { uid: true });
    }

    // ----- index d'un dossier -----
    entry(ix, uid) { return { uid, id: `${ix.boxId}.${ix.uv}.${uid}`, ix, loaded: false, date: 0, size: 0, kw: kwSet([]), deleted: false, env: null, struct: null, preview: undefined }; }
    setFlags(e, flags) {
      const kw = [];
      let deleted = false;
      for (const f of flags || []) {
        const low = f.toLowerCase();
        if (low === '\\deleted') deleted = true;
        else if (FROM_SYSTEM[low]) kw.push(FROM_SYSTEM[low]);
        else if (!low.startsWith('\\')) kw.push(low);
      }
      e.kw = kwSet(kw); e.deleted = deleted;
    }
    drop(ix, uid) { const e = ix.msgs.get(uid); if (!e) return; ix.msgs.delete(uid); this.threads.unlink(e.id); this.changes++; }
    stub(ix, uid) { let e = ix.msgs.get(uid); if (!e) { e = this.entry(ix, uid); ix.msgs.set(uid, e); ix.sorted = null; } return e; }
    // « aside » : lu par une connexion de recherche, à partir de cet instant. L'index suit la connexion principale :
    // ce qu'elle (ou la personne) a changé depuis est plus récent, et ses repères de synchronisation n'avancent pas.
    put(ix, m, aside = 0) {
      const e = this.stub(ix, m.uid), known = e.loaded;
      this.changes++;
      if (m.internalDate) { e.date = new Date(m.internalDate).getTime() || 0; e.loaded = true; }
      if (m.size != null) e.size = m.size;
      if (m.flags && !(aside && ((known && !ix.partial) || e.touched >= aside))) this.setFlags(e, m.flags);
      if (aside) return e;
      if (m.uid > ix.maxUid) ix.maxUid = m.uid;
      // (Pas son MODSEQ : le repère du dossier n'avance qu'une fois lus tous les changements jusque-là ; voir « sync ».)
      return e;
    }
    // Un index vierge. « partial » : le dossier n'a pas été parcouru ; on n'en connaît que ce qu'une recherche y a trouvé.
    blank(boxPath, uv) { return { path: boxPath, boxId: b64(boxPath), uv, msgs: new Map(), maxUid: 0, modseq: 0n, at: 0, flagsAt: Date.now(), complete: false, wantEnv: false, partial: true }; }
    // L'index d'un dossier tel qu'il est, pour y ranger des résultats de recherche ; sans y toucher s'il est déjà suivi.
    hold(boxPath, uv) {
      let ix = this.index.get(boxPath);
      if (ix && ix.uv !== uv) { for (const uid of [...ix.msgs.keys()]) this.drop(ix, uid); ix = null; }
      if (!ix) { ix = this.blank(boxPath, uv); this.index.set(boxPath, ix); }
      return ix;
    }
    // Date, taille et drapeaux des messages dont on ne connaît encore que le numéro. « lane » : par une connexion de
    // recherche, déjà placée dans le dossier, plutôt que par la principale.
    async ensureLight(ix, entries, lane = null) {
      const need = entries.filter((e) => !e.loaded);
      if (!need.length) return;
      if (!lane) await this.open(ix.path);
      for (const set of uidSets(need.map((e) => e.uid))) for (const m of await (lane?.client || this.client).fetchAll(set, LIGHT, { uid: true })) this.put(ix, m, lane?.at);
      for (const e of need) if (!e.loaded && ix.msgs.get(e.uid) === e) this.drop(ix, e.uid); // disparu entre-temps
      ix.sorted = null;
    }
    // Les mêmes, relus pour des résultats de recherche. Chez Gmail : l'identifiant commun aux copies d'un message, et ses étiquettes.
    async light(ix, entries, lane, labels = false) {
      for (const set of uidSets(entries.map((e) => e.uid))) {
        for (const m of await lane.client.fetchAll(set, { ...LIGHT, ...(labels ? { labels: true } : {}) }, { uid: true })) {
          const e = this.put(ix, m, lane.at);
          if (lane.gmail && m.emailId) e.gm = m.emailId;
          if (m.labels) e.labels = m.labels;
        }
      }
      for (const e of entries) if (!e.loaded && ix.msgs.get(e.uid) === e) this.drop(ix, e.uid);
    }
    // « maxAge » : un index plus récent que cela sert tel quel. « since » : l'heure de la demande ; un dossier vérifié auprès du serveur
    // depuis ne l'est pas de nouveau (la page en demande plusieurs à la fois : la liste, les épinglés, les messages de retour).
    async sync(boxPath, maxAge = 0, since = 0) {
      let ix = this.index.get(boxPath);
      if (ix && ((maxAge && Date.now() - ix.at < maxAge) || (since && ix.checked >= since))) return ix;
      // Un dossier déjà lu qu'aucune connexion n'a sous la main : sa signature (STATUS) dit s'il a changé, sans l'ouvrir.
      if (ix && (maxAge || since) && !ix.partial && ix.modseq > 0n && ix.next && ix.msgs.size === ix.count && !this.conns.some((x) => x.usable && x.mailbox?.path === boxPath)) {
        const s = await (await this.conn()).status(boxPath, { messages: true, uidNext: true, uidValidity: true, highestModseq: true }).catch(() => null);
        if (s && String(s.uidValidity) === ix.uv && s.highestModseq === ix.modseq && s.uidNext === ix.next && s.messages === ix.count) { ix.at = ix.checked = Date.now(); return ix; }
      }
      const was = this.conns.find((x) => x.usable && x.mailbox?.path === boxPath);
      const mb = await this.open(boxPath), c = this.client;
      // Déjà ouvert : une question brève fait dire au serveur ce qui a changé, sauf s'il vient de répondre à celle qui vérifiait la
      // connexion (voir « awake ») depuis l'arrivée de la demande.
      const probed = was === c && c.harfang.probed >= (since || Date.now() - 1000);
      if (was === c && !probed) await c.noop();
      // L'heure où le serveur a dit où en est le dossier : une demande arrivée avant n'a pas à le vérifier de nouveau (voir « since »).
      const t0 = probed ? c.harfang.probed : Date.now();
      const uv = String(mb.uidValidity);
      const condstore = !mb.noModseq && mb.highestModseq != null;
      ix = this.hold(boxPath, uv);
      if (ix.partial) {
        // D'abord la simple liste des numéros (rapide même pour cent mille messages), puis le détail des
        // plus récents ; le reste suivra en arrière-plan. Ce qu'une recherche a déjà lu ici est vérifié.
        const all = mb.exists ? (await c.search({ all: true }, { uid: true })) || [] : [];
        const live = new Set(all), found = [...ix.msgs.values()].filter((e) => e.loaded && live.has(e.uid));
        for (const uid of [...ix.msgs.keys()]) if (!live.has(uid)) this.drop(ix, uid);
        for (const uid of all) { this.stub(ix, uid); if (uid > ix.maxUid) ix.maxUid = uid; }
        if (condstore) ix.modseq = mb.highestModseq;
        ix.partial = false;
        for (const set of uidSets(found.map((e) => e.uid))) for (const m of await c.fetchAll(set, LIGHT, { uid: true })) this.put(ix, m);
        await this.ensureLight(ix, all.sort((x, y) => y - x).slice(0, FIRST).map((u) => this.stub(ix, u)));
        log('debug', 'imap.index', { utilisateur: mask(this.user), messages: all.length });
      } else {
        // Ce qui a changé depuis le repère d'avant : les messages arrivés entre-temps ne le font pas avancer, sans quoi une marque posée
        // ailleurs avant leur arrivée (un message lu sur le téléphone) passerait inaperçue.
        const old = ix.modseq;
        if (mb.exists && (mb.exists !== ix.msgs.size || mb.uidNext > ix.maxUid + 1)) {
          const from = ix.maxUid + 1;
          for (const m of await c.fetchAll(`${from}:*`, LIGHT, { uid: true })) if (m.uid >= from) this.put(ix, m);
        }
        if (mb.exists && condstore) {
          // Le nouveau repère : ce que le serveur avait dit avant la question (tout y est), ou le plus haut de ses réponses.
          const fresh = [];
          let top = mb.highestModseq > old ? mb.highestModseq : old;
          for (const m of await c.fetchAll('1:*', { uid: true, flags: true }, { changedSince: old })) { if (m.modseq > top) top = m.modseq; if (ix.msgs.has(m.uid)) this.put(ix, m); else fresh.push(m.uid); }
          for (const set of uidSets(fresh)) for (const m of await c.fetchAll(set, LIGHT, { uid: true })) this.put(ix, m);
          ix.modseq = top;
        } else if (mb.exists && ix.complete && Date.now() - ix.flagsAt > 20000) {
          // Sans CONDSTORE, on relit les drapeaux de temps en temps pour voir ce qu'un autre logiciel a changé : ceux des
          // messages récents surtout, car un gros dossier demanderait chaque fois des dizaines de milliers de lignes.
          const all = mb.exists <= FLAGS_NEAR || Date.now() - (ix.farAt || 0) > FLAGS_FAR, seen = new Set();
          for (const m of await c.fetchAll(all ? '1:*' : `${mb.exists - FLAGS_NEAR + 1}:*`, { uid: true, flags: true })) { seen.add(m.uid); if (ix.msgs.has(m.uid)) this.put(ix, m); }
          const low = all ? 0 : Math.min(...seen);
          for (const uid of [...ix.msgs.keys()]) if (uid >= low && !seen.has(uid)) this.drop(ix, uid);
          ix.flagsAt = Date.now();
          if (all) ix.farAt = ix.flagsAt;
        }
        if (mb.exists !== ix.msgs.size) {
          const live = new Set(mb.exists ? (await c.search({ all: true }, { uid: true })) || [] : []);
          for (const uid of [...ix.msgs.keys()]) if (!live.has(uid)) this.drop(ix, uid);
          const missing = [...live].filter((u) => !ix.msgs.has(u));
          for (const set of uidSets(missing)) for (const m of await c.fetchAll(set, LIGHT, { uid: true })) this.put(ix, m);
        }
      }
      ix.at = Date.now(); ix.checked = t0; ix.sorted = null;
      // Sa signature, pour la prochaine fois (voir plus haut).
      ix.next = Math.max(Number(mb.uidNext) || 0, ix.maxUid + 1); ix.count = mb.exists;
      this.trim(ix);
      this.background();
      return ix;
    }
    // Garde l'index du compte sous son plafond : on oublie d'abord les dossiers visités il y a le plus longtemps.
    trim(keep) {
      let total = 0;
      for (const x of this.index.values()) total += x.msgs.size;
      if (total <= INDEX_LIMIT) return;
      for (const x of [...this.index.values()].sort((a, b) => a.at - b.at)) {
        if (x === keep || total <= INDEX_LIMIT) continue;
        const n = x.msgs.size;
        total -= n;
        for (const uid of [...x.msgs.keys()]) this.drop(x, uid);
        this.index.delete(x.path);
        log('debug', 'imap.index-oublie', { utilisateur: mask(this.user), messages: n });
      }
    }
    // Les messages décrits passent d'abord, du plus récent au plus ancien ; ceux dont on ne connaît que le
    // numéro suivent dans l'ordre d'arrivée, qui est presque toujours celui des dates.
    byDate(ix) {
      if (!ix.sorted) ix.sorted = [...ix.msgs.values()].filter((e) => !e.deleted).sort((a, b) => (b.loaded - a.loaded) || b.date - a.date || b.uid - a.uid);
      return ix.sorted;
    }
    // Complète les index en arrière-plan, une tranche à la fois, tant que la personne est là.
    background() {
      if (this.bg) return;
      this.bg = true;
      const step = () => this.quietly(async () => {
        if (Date.now() - this.used > 2 * 60e3) { this.bg = false; return; }
        const todo = [...this.index.values()].filter((x) => !x.partial).sort((x, y) => y.at - x.at);
        let ix = todo.find((x) => !x.complete), work = null;
        if (ix) {
          const stubs = this.byDate(ix).filter((e) => !e.loaded).slice(0, Math.round(CHUNK * this.pace));
          if (stubs.length) work = () => this.ensureLight(ix, stubs);
          else { ix.complete = true; this.changes++; this.soon = true; log('debug', 'imap.index-complet', { utilisateur: mask(this.user), messages: ix.msgs.size }); work = async () => {}; }
        } else {
          for (ix of todo.filter((x) => x.wantEnv)) {
            const lack = this.byDate(ix).slice(0, WINDOW).filter((e) => !e.env).slice(0, Math.round(CHUNK_ENV * this.pace));
            if (lack.length) { work = () => this.ensureEnv(ix, lack); break; }
          }
        }
        if (!work) { this.bg = false; return; }
        // La taille des tranches suit la vitesse du serveur : petites s'il est lent, pleines s'il est rapide.
        const t0 = Date.now();
        await work();
        this.pace = Math.min(1, Math.max(0.05, this.pace * SLICE_MS / Math.max(50, Date.now() - t0)));
        setTimeout(step, 30);
      }).catch(() => { this.bg = false; });
      setTimeout(step, 30);
    }
    // En-têtes (et, si « rich », structure) des messages demandés qui ne sont pas encore connus.
    async ensureEnv(ix, entries, rich = false, lane = null) {
      const need = entries.filter((e) => !e.env || (rich && !e.struct));
      if (!need.length) return;
      if (!lane) await this.open(ix.path);
      const q = { ...(lane ? LIGHT : { uid: true }), ...ENVELOPE, ...(rich ? { bodyStructure: true } : {}) };
      for (const set of uidSets(need.map((e) => e.uid))) {
        for (const m of await (lane?.client || this.client).fetchAll(set, q, { uid: true })) {
          const e = ix.msgs.get(m.uid);
          if (!e) continue;
          if (lane) this.put(ix, m, lane.at);
          this.setEnv(e, m);
          if (m.bodyStructure && !e.struct) this.setStruct(e, m.bodyStructure);
        }
      }
      // Un message disparu entre-temps ne doit pas être redemandé sans fin.
      for (const e of need) {
        if (!e.env) e.env = { subject: '', from: [], to: [], cc: [], bcc: [], replyTo: [], sender: [], sentAt: null, messageId: [], inReplyTo: [], refs: [], mixed: false };
        if (lane && !e.loaded && ix.msgs.get(e.uid) === e) this.drop(ix, e.uid);
      }
      await this.mend(ix, need, lane);
    }
    // Objet, noms ou pièces écrits en octets bruts, sans dire leur alphabet : on relit ces octets, et on devine.
    async mend(ix, entries, lane) {
      for (const e of entries.filter((x) => x.env?.odd || x.struct?.odd).slice(0, 100)) {
        const { env, struct } = e, parts = struct?.odd ? struct.attachments.filter((a) => garbled(a.name)).slice(0, 20) : [], heads = !!env?.odd;
        if (env) env.odd = false;
        if (struct) struct.odd = false;
        if (ix.msgs.get(e.uid) !== e) continue;
        const c = lane?.client || this.client;
        const m = await c.fetchOne(String(e.uid), { uid: true, ...(heads ? { headers: ['subject', 'from', 'sender', 'reply-to', 'to', 'cc', 'bcc'] } : {}), bodyParts: parts.map((p) => p.partId + '.MIME') }, { uid: true }).catch((err) => { if (!c.usable) throw err; return null; });
        const flat = (buf) => (buf ? buf.toString('latin1') : '').replace(/\r?\n[ \t]+/g, ' ');
        const head = flat(m?.headers), got = new Map([...(m?.bodyParts || [])].map(([k, b]) => [String(k).toLowerCase(), flat(b)]));
        if (heads) {
          if (garbled(env.subject)) env.subject = rawHeader(rawLine(head, 'subject')) || env.subject;
          for (const [k, name] of [['from', 'from'], ['sender', 'sender'], ['replyTo', 'reply-to'], ['to', 'to'], ['cc', 'cc'], ['bcc', 'bcc']]) {
            if (!env[k].some((a) => garbled(a.name))) continue;
            const names = rawNames(rawLine(head, name));
            for (const a of env[k]) if (garbled(a.name)) a.name = names.get(a.email.toLowerCase()) || a.name;
          }
        }
        for (const p of parts) { const h = got.get(`${p.partId}.mime`) || ''; p.name = rawParam(h, 'filename') || rawParam(h, 'name') || p.name; }
      }
    }
    setEnv(e, m) {
      if (e.env || !m.envelope) return;
      const v = m.envelope;
      const head = (m.headers ? m.headers.toString('latin1') : '').replace(/\r?\n[ \t]+/g, ' ');
      // Ce qu'un expéditeur écrit dans ses en-têtes est borné : l'index garde des milliers de messages, et des en-têtes démesurés
      // (des milliers de références) le feraient grossir sans fin.
      const few = (list, n) => list.slice(0, n), id = (list, n) => list.filter((x) => x.length <= 250).slice(-n);
      e.env = {
        subject: String(v.subject || '').slice(0, 2000), from: few(addrs(v.from), 50), to: few(addrs(v.to), 500), cc: few(addrs(v.cc), 500), bcc: few(addrs(v.bcc), 500), replyTo: few(addrs(v.replyTo), 50), sender: few(addrs(v.sender), 10),
        sentAt: iso(v.date),
        messageId: ids(v.messageId).filter((x) => x.length <= 250).slice(0, 1), inReplyTo: id(ids(v.inReplyTo), 5), refs: id(ids((/^references:(.*)$/im.exec(head) || [])[1]), 40),
        mixed: /^content-type:\s*multipart\/mixed/im.test(head),
      };
      if (garbled(v.subject) || ['from', 'sender', 'replyTo', 'to', 'cc', 'bcc'].some((k) => e.env[k].some((a) => garbled(a.name)))) e.env.odd = true;
      this.threads.link(e.id, e.env);
      this.changes++;
    }
    // Un résultat de recherche, dans un dossier jamais parcouru : on lit les messages voisins, parmi lesquels se trouve
    // le plus souvent le reste de sa conversation. (Pas dans « Tous les messages » de Gmail, où tout est en double.)
    async neighbours(e) {
      if (!e.ix.partial || e.near || (this.isGmail && this.role('all')?.path === e.ix.path)) return;
      e.near = true;
      await this.open(e.ix.path);
      for (const m of await this.client.fetchAll(`${Math.max(1, e.uid - 60)}:${e.uid + 60}`, { ...LIGHT, ...ENVELOPE }, { uid: true })) this.setEnv(this.put(e.ix, m, Date.now()), m);
    }
    setStruct(e, bs) {
      const s = flatten(bs, (part) => `${e.id}~${part}`);
      const alone = aloneOf(s);
      s.hasAttachment = s.attachments.some((a) => !isAside(a) && (a !== alone || a.name) && !(a.cid && a.type.startsWith('image/') && a.disposition !== 'attachment')) || s.htmlBody.some((p) => /^(?:audio|video)\//.test(p.type));
      if (s.attachments.some((a) => garbled(a.name))) s.odd = true;
      e.struct = s;
      this.changes++;
    }
    async ensurePreview(ix, entries, lane = null) {
      const groups = new Map();
      for (const e of entries) {
        if (e.preview !== undefined || !e.struct) continue;
        const part = [...e.struct.textBody, ...e.struct.htmlBody].find((p) => p.type.startsWith('text/')) || aloneOf(e.struct);
        if (!part) { e.preview = ''; continue; }
        if (!groups.has(part.partId)) groups.set(part.partId, []);
        groups.get(part.partId).push([e, part]);
      }
      if (!groups.size) return;
      if (!lane) await this.open(ix.path);
      for (const [partId, list] of groups) {
        const by = new Map(list.map(([e, part]) => [e.uid, part]));
        for (const set of uidSets([...by.keys()])) {
          for (const m of await (lane?.client || this.client).fetchAll(set, { uid: true, bodyParts: [{ key: partId, start: 0, maxLength: PEEK }] }, { uid: true })) {
            const e = ix.msgs.get(m.uid), part = by.get(m.uid);
            const raw = m.bodyParts && [...m.bodyParts.values()][0];
            if (!e || !part) continue;
            e.preview = raw ? this.previewFrom(raw, part) : '';
            this.changes++;
          }
        }
        for (const [e] of list) if (e.preview === undefined) e.preview = '';
      }
    }
    // L'aperçu : le début d'une partie de texte (« raw », ses PEEK premiers octets tels que le serveur les garde).
    previewFrom(raw, part) {
      const html = part.type === 'text/html';
      return previewOf(decodeCharset(decodeTransfer(raw, part.encoding), part.charset, { html, cut: raw.length >= PEEK }).replace(/�+$/, ''), html);
    }

    // ----- identifiants -----
    resolve(id) { let n = 0; while (this.moved.has(id) && n++ < 8) id = this.moved.get(id); return id; }
    parseId(id) {
      const m = /^([A-Za-z0-9_-]+)\.(\d+)\.(\d+)$/.exec(this.resolve(String(id)));
      return m ? { boxId: m[1], path: unb64(m[1]), uv: m[2], uid: Number(m[3]) } : null;
    }
    // Retrouve les messages désignés, groupés par dossier. Les identifiants inconnus vont dans « missing ».
    async locate(idList, missing = []) {
      const groups = new Map();
      for (const id of idList) {
        const p = this.parseId(id);
        if (!p) { missing.push(id); continue; }
        if (!groups.has(p.path)) groups.set(p.path, []);
        groups.get(p.path).push([id, p]);
      }
      const out = [];
      for (const [boxPath, list] of groups) {
        let ix = this.index.get(boxPath);
        try {
          if (!ix || list.some(([, p]) => !ix.msgs.has(p.uid))) ix = await this.sync(boxPath);
        } catch (e) {
          // Un dossier disparu emporte ses messages ; une panne, non : ils sont toujours là.
          if (!(e instanceof JmapError)) throw e;
          for (const [id] of list) missing.push(id);
          continue;
        }
        const found = [];
        for (const [id, p] of list) {
          const e = p.uv === ix.uv ? ix.msgs.get(p.uid) : null;
          if (e) found.push([id, e]); else missing.push(id);
        }
        if (found.length) out.push({ ix, found });
      }
      return out;
    }

    // ----- JMAP : dossiers -----
    async mailboxGet(a) {
      const asked = (re) => !Array.isArray(a?.properties) || a.properties.some((k) => re.test(k));
      // La liste vient d'être relue pour une demande arrivée en même temps (la page en fait plusieurs à l'ouverture) : elle sert
      // telle quelle, si elle a les nombres voulus.
      const counts = asked(/^total/) ? 'all' : asked(/^unread/) ? 'inbox' : '', l = this.listed, level = { '': 0, inbox: 1, all: 2 };
      const boxes = l && this.asked && l.at >= this.asked && l.at > (this.wroteAt || 0) && (l.quick || level[l.counts] >= level[counts]) ? this.boxes : await this.loadBoxes(counts);
      if (this.noKeywords === undefined && asked(/^total/)) await this.open('INBOX').catch(() => {});
      const rank = { inbox: 1, drafts: 2, sent: 3, archive: 4, junk: 5, trash: 6 };
      // Ceux qu'on demande, s'il y en a ; avec qui ils sont partagés, seulement si on le demande pour quelques-uns (une demande au
      // serveur par dossier).
      const want = Array.isArray(a?.ids) ? new Set(a.ids) : null, picked = [...boxes.values()].filter((b) => !want || want.has(b.id));
      const acl = want && Array.isArray(a?.properties) && a.properties.includes('shareWith') && picked.length <= 20 ? await this.shares(picked) : null;
      return {
        accountId: this.id, state: String(this.boxesAt), notFound: want ? [...want].filter((id) => !picked.some((b) => b.id === id)) : [], ...(this.noKeywords ? { noKeywords: true } : {}),
        list: picked.map((b) => ({
          id: b.id, name: b.name, parentId: b.parentId, role: b.role, sortOrder: rank[b.role || b.sharedRole] || 10,
          ...(b.shared ? { shared: b.shared, sharedRole: b.sharedRole } : {}),
          // Le nom complet du dossier tel que le serveur l'écrit, avec son propre séparateur : les règles en ont besoin.
          serverPath: b.path,
          totalEmails: b.total, unreadEmails: b.unread, totalThreads: b.total, unreadThreads: b.unread, isSubscribed: true,
          myRights: { mayReadItems: true, mayAddItems: true, mayRemoveItems: true, maySetSeen: true, maySetKeywords: true, mayCreateChild: true, mayRename: b.role !== 'inbox' && b.sharedRole !== 'inbox', mayDelete: b.role !== 'inbox' && b.sharedRole !== 'inbox', maySubmit: true,
            ...(acl ? { mayShare: !!acl.get(b.id)?.mayShare } : {}) },
          ...(acl ? { shareWith: acl.get(b.id)?.shareWith ?? null } : {}),
        })),
      };
    }
    // Une commande des droits d'accès (RFC 4314) : ce que le serveur répond, ligne par ligne.
    async aclCall(c, cmd, args, tag) {
      const seen = [];
      const r = await c.exec(cmd, args.map((value) => ({ type: 'STRING', value })), { untagged: { [tag]: async (u) => { seen.push((u.attributes || []).map((x) => String(x?.value ?? ''))); } } });
      r.next();
      return seen;
    }
    // Avec qui ces dossiers sont partagés (« shareWith », comme JMAP), et si l'on peut les partager : le droit « a ». Le
    // propriétaire, qui a tout, n'est pas de la liste ; un droit retiré (« -nom ») non plus.
    async shares(list) {
      const c = await this.conn(), out = new Map(), me = String(this.user || '').toLowerCase();
      if (!c.capabilities.has('ACL')) return out;
      for (const b of list) {
        if (b.shared) { out.set(b.id, { shareWith: null, mayShare: false }); continue; }
        const path = encodePath(c, b.path), who = {};
        let mine = '';
        try {
          mine = (await this.aclCall(c, 'MYRIGHTS', [path], 'MYRIGHTS'))[0]?.[1] || '';
          if (mine.includes('a')) {
            for (const at of await this.aclCall(c, 'GETACL', [path], 'ACL')) {
              for (let i = 1; i + 1 < at.length; i += 2) if (at[i] && at[i].toLowerCase() !== me && at[i] !== 'owner' && !at[i].startsWith('-')) who[at[i]] = fromAcl(at[i + 1]);
            }
          }
        } catch (e) { log('debug', 'imap.droits', { utilisateur: mask(this.user), raison: e.responseText || e.message }); }
        out.set(b.id, { shareWith: Object.keys(who).length ? who : null, mayShare: mine.includes('a') });
      }
      return out;
    }
    // Partager un dossier : ce qui change, et rien d'autre. « patch » : tout « shareWith », ou « shareWith/<personne> ».
    async setShares(c, b, patch) {
      if (!c.capabilities.has('ACL')) throw new JmapError('forbidden', 'Ce serveur ne sait pas partager un dossier');
      const cur = (await this.shares([b])).get(b.id);
      if (!cur?.mayShare) throw new JmapError('forbidden', 'Le serveur ne vous permet pas de partager ce dossier');
      let next = { ...(cur.shareWith || {}) };
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'shareWith') next = { ...(v || {}) };
        else if (k.startsWith('shareWith/')) { const who = k.slice(10).replace(/~1/g, '/').replace(/~0/g, '~'); if (v) next[who] = v; else delete next[who]; }
      }
      const me = String(this.user || '').toLowerCase(), path = encodePath(c, b.path), { set, drop } = shareDiff(cur.shareWith, next);
      for (const id of set) {
        // Un nom que le serveur comprend ; « tout le monde » seulement s'il y était déjà.
        const who = aclName(id) || (isEveryone(id) && cur.shareWith?.[id] ? id : '');
        if (!who || who.toLowerCase() === me) throw new JmapError('invalidProperties', 'Nom de personne invalide : ' + String(id).slice(0, 80));
      }
      for (const id of drop) await this.aclCall(c, 'DELETEACL', [path, id], 'X');
      for (const id of set) {
        const letters = toAcl(next[id]);
        if (letters) await this.aclCall(c, 'SETACL', [path, id, letters], 'X'); else await this.aclCall(c, 'DELETEACL', [path, id], 'X');
      }
    }
    async mailboxSet(a) {
      const c = await this.conn();
      const out = { accountId: this.id, created: {}, updated: {}, destroyed: [], notCreated: {}, notUpdated: {}, notDestroyed: {} };
      const fail = (e) => ({ type: e.type || 'serverFail', description: e.responseText || e.message });
      // Un dossier et ses sous-dossiers, pas son voisin au nom plus long (« Projets » et « Projets2 »).
      const under = (k, p, d) => k === p || k.startsWith(p + (d || '/'));
      const leave = async (p, d) => { for (const x of this.conns) if (x.usable && x.mailbox && under(x.mailbox.path, p, d)) await x.mailboxClose().catch(() => {}); };
      const forget = (p, d) => { for (const k of [...this.index.keys()]) if (under(k, p, d)) { const ix = this.index.get(k); for (const uid of [...ix.msgs.keys()]) this.drop(ix, uid); this.index.delete(k); } };
      const clean = (name, delim) => {
        const n = String(name || '').trim();
        if (!n || n.includes(delim) || /[\r\n\0]/.test(n) || n.length > 200) throw new JmapError('invalidProperties', 'Nom de dossier invalide');
        return n;
      };
      for (const [cid, o] of Object.entries(a.create || {})) {
        try {
          const parent = o.parentId ? await this.box(o.parentId) : null;
          const delim = parent?.delimiter || c.namespace?.delimiter || '/';
          const p = (parent ? parent.path + delim : c.namespace?.prefix || '') + clean(o.name, delim);
          const r = await c.mailboxCreate(p);
          out.created[cid] = { id: b64(r.path || p) };
        } catch (e) { out.notCreated[cid] = fail(e); }
      }
      for (const [id, patch] of Object.entries(a.update || {})) {
        try {
          const b = await this.box(id);
          // Le partage d'abord (voir « setShares ») ; le reste, s'il y a de quoi le renommer ou le déplacer.
          if (Object.keys(patch).some((k) => k === 'shareWith' || k.startsWith('shareWith/'))) await this.setShares(c, b, patch);
          if (!('name' in patch) && !('parentId' in patch)) { out.updated[id] = null; continue; }
          if (b.role === 'inbox') throw new JmapError('forbidden', 'La boîte de réception ne peut pas être renommée');
          const parent = 'parentId' in patch ? (patch.parentId ? await this.box(patch.parentId) : null) : (b.parentId ? await this.box(b.parentId) : null);
          const p = (parent ? parent.path + b.delimiter : c.namespace?.prefix || '') + clean(patch.name ?? b.name, b.delimiter);
          if (p !== b.path) {
            await leave(b.path, b.delimiter); await c.mailboxRename(b.path, p); forget(b.path, b.delimiter);
            // L'identifiant d'un dossier vient de son nom : l'interface apprend les nouveaux. Les abonnements, que le
            // serveur ne renomme pas, suivent aussi : sans quoi le dossier disparaîtrait d'autres logiciels.
            for (const x of [...this.boxes.values()].filter((y) => under(y.path, b.path, b.delimiter))) {
              const to = p + x.path.slice(b.path.length);
              (out.moved ||= {})[x.id] = b64(to);
              if (x.subscribed) { await c.mailboxSubscribe(to).catch(() => {}); await c.mailboxUnsubscribe(x.path).catch(() => {}); }
            }
          }
          out.updated[id] = null;
        } catch (e) { out.notUpdated[id] = fail(e); }
      }
      for (const id of a.destroy || []) {
        try {
          const b = await this.box(id);
          if (b.role === 'inbox') throw new JmapError('forbidden', 'La boîte de réception ne peut pas être supprimée');
          if (!a.onDestroyRemoveEmails && (await this.count(b.path)).total) throw new JmapError('mailboxHasEmail', 'Le dossier contient des messages');
          if ([...this.boxes.values()].some((x) => x.parentId === id)) throw new JmapError('mailboxHasChild', 'Le dossier contient des sous-dossiers');
          await leave(b.path, b.delimiter); await c.mailboxDelete(b.path); forget(b.path, b.delimiter);
          out.destroyed.push(id);
        } catch (e) { out.notDestroyed[id] = fail(e); }
      }
      await this.loadBoxes();
      return out;
    }

    // ----- JMAP : recherche et liste -----
    // Ce que demande une « Email/query » : où chercher, et quoi.
    async plan(a) {
      const conds = [];
      // Venu ou non d'une liste de diffusion (« OR » ou « NOT » de ces seuls en-têtes) : le serveur sait le chercher.
      const LISTED = ['list-id', 'list-unsubscribe'];
      let lists = '';
      const listGroup = (f) => (f.operator === 'OR' || f.operator === 'NOT') && (f.conditions || []).length > 0
        && f.conditions.every((c) => Object.keys(c).length === 1 && Array.isArray(c.header) && c.header.length === 1 && LISTED.includes(String(c.header[0]).toLowerCase()));
      const flat = (f) => {
        if (!f) return;
        if (f.operator && listGroup(f) && !lists) { lists = f.operator === 'OR' ? 'in' : 'out'; return; }
        if (f.operator) { if (f.operator !== 'AND') throw new JmapError('unsupportedFilter', 'Filtre non pris en charge'); (f.conditions || []).forEach(flat); } else conds.push(f);
      };
      flat(a.filter);
      const one = (k) => conds.find((c) => k in c)?.[k];
      // Un dossier déjà connu se passe de relire la liste des dossiers : la page la redemande elle-même de temps en temps.
      if (!(one('inMailbox') && this.boxes.has(one('inMailbox')))) await this.loadBoxesIfOld();
      let targets;
      const wide = !one('inMailbox');
      if (!wide) targets = [await this.box(one('inMailbox'))];
      else {
        const skip = new Set(one('inMailboxOtherThan') || []);
        targets = [...this.boxes.values()].filter((b) => !skip.has(b.id) && b.role !== 'all' && b.role !== 'flagged' && b.role !== 'important');
      }
      const has = conds.filter((c) => c.hasKeyword).map((c) => c.hasKeyword.toLowerCase());
      const not = conds.filter((c) => c.notKeyword).map((c) => c.notKeyword.toLowerCase());
      const when = (k) => { const t = one(k) ? Date.parse(one(k)) : NaN; return Number.isFinite(t) ? t : null; };
      const before = when('before'), after = when('after');
      // Plus gros, ou plus petit, qu'un nombre d'octets (« Faire de la place »).
      const bytes = (k) => { const n = Number(one(k)); return Number.isSafeInteger(n) && n > 0 ? n : null; };
      const minSize = bytes('minSize'), maxSize = bytes('maxSize');
      const search = {};
      for (const k of ['text', 'from', 'to', 'cc', 'bcc', 'subject', 'body']) if (one(k)) search[k] = String(one(k));
      const wantAtt = conds.some((c) => c.hasAttachment === true);
      // Une catégorie de Gmail (Principale, Promotions…) : Gmail seul sait la chercher (X-GM-RAW). Les dossiers sont lus à ce
      // point : on sait si c'est Gmail.
      const cat = one('gmailCategory');
      if (cat !== undefined && (!this.isGmail || !GMAIL_CATS.includes(cat))) throw new JmapError('unsupportedFilter', 'Filtre non pris en charge');
      const gmailRaw = cat ? 'category:' + cat : null;
      // Un en-tête précis (« In-Reply-To ») : le serveur sait le chercher.
      const hd = one('header'), header = Array.isArray(hd) && /^[\w-]{1,60}$/.test(hd[0] || '') ? { [hd[0].toLowerCase()]: hd[1] ? String(hd[1]) : true } : null;
      const any = { or: [{ header: { 'list-id': true } }, { header: { 'list-unsubscribe': true } }] }, listed = lists === 'in' ? any : lists === 'out' ? { not: any } : null;
      const sort = (a.sort?.length ? a.sort : [{ property: 'receivedAt', isAscending: false }]);
      const needEnv = sort.some((s) => s.property === 'from' || s.property === 'subject' || s.property === 'to');
      return { targets, wide, has, not, before, after, minSize, maxSize, search, textual: Object.keys(search).length > 0, header: header || (listed ? {} : null), listed, wantAtt, gmailRaw, sort, needEnv, deep: needEnv, sys: SEARCH_KEY, flagOf };
    }
    comparer(sort) {
      const key = {
        receivedAt: (e) => e.date, size: (e) => e.size,
        from: (e) => (e.env?.from[0]?.name || e.env?.from[0]?.email || '').toLowerCase(),
        to: (e) => (e.env?.to[0]?.name || e.env?.to[0]?.email || '').toLowerCase(),
        subject: (e) => baseSubject(e.env?.subject),
      };
      return (x, y) => {
        for (const s of sort) {
          const f = key[s.property] || key.receivedAt, va = f(x), vb = f(y);
          const d = typeof va === 'number' ? va - vb : va.localeCompare(vb);
          if (d) return s.isAscending === false ? -d : d;
        }
        return y.uid - x.uid;
      };
    }
    // « ready » : la recherche, préparée hors de la file (voir lib/search.js).
    async emailQuery(a, ready = null) {
      const plan = ready?.plan || await this.plan(a);
      const { targets, has, not, before, after, minSize, maxSize, search, wantAtt, sort, needEnv } = plan;
      if (this.finder.needed(plan)) {
        const found = await this.finder.results(a, ready?.job || await this.finder.find(a, plan), { sort, compare: this.comparer(sort) });
        const { total, ...rest } = found;
        return { accountId: this.id, queryState: String(Date.now()), canCalculateChanges: false, ...rest, ...(a.calculateTotal ? { total } : {}) };
      }

      let all = [];
      for (const b of targets) {
        let ix;
        try { ix = await this.sync(b.path, 0, this.asked); } catch (e) { if (targets.length === 1) throw e; continue; }
        let set = this.byDate(ix);
        const q = { ...search, ...(plan.header && Object.keys(plan.header).length ? { header: plan.header } : {}), ...(plan.listed || {}) };
        if (ix.complete) {
          if (has.length || not.length) set = set.filter((e) => has.every((k) => e.kw.has(k)) && !not.some((k) => e.kw.has(k)));
          if (before != null) set = set.filter((e) => e.date < before);
          if (after != null) set = set.filter((e) => e.date >= after);
          if (minSize != null) set = set.filter((e) => e.size >= minSize);
          if (maxSize != null) set = set.filter((e) => e.size < maxSize);
        } else {
          // Tant que l'index n'est pas complet, c'est le serveur qui répond à ce qu'on ne sait pas encore.
          for (const k of has) { if (SEARCH_KEY[k]) q[SEARCH_KEY[k]] = true; else q.keyword = flagOf(k); }
          for (const k of not) { if (SEARCH_KEY[k]) q[SEARCH_KEY[k]] = false; else q.unKeyword = flagOf(k); }
          // Le serveur ne connaît que des jours, dans son fuseau : on lui demande large, puis on affine.
          if (before != null) q.before = new Date(before + 86400e3);
          if (after != null) q.since = new Date(after - 86400e3);
          if (minSize != null) q.larger = minSize - 1;
          if (maxSize != null) q.smaller = maxSize;
        }
        // Une catégorie de Gmail : demandée au serveur, puis gardée un moment (voir « rawHits »).
        const raw = plan.gmailRaw && set.length ? await this.rawHits(b, ix, plan.gmailRaw) : null;
        if ((Object.keys(q).length || raw) && set.length) {
          let hit = raw;
          if (Object.keys(q).length) {
            await this.open(b.path);
            const c = this.client, got = await this.seek(c, q);
            if (!got && !c.usable) throw new Error('connexion fermée');
            if (!got && (plan.textual || plan.header)) throw new JmapError('serverFail', 'Le serveur de courriel a refusé cette recherche');
            hit = new Set((got || []).filter((u) => !raw || raw.has(u)));
          }
          set = set.filter((e) => hit.has(e.uid));
          if (set.some((e) => !e.loaded)) { await this.ensureLight(ix, set.slice(0, CHUNK)); set = this.byDate(ix).filter((e) => hit.has(e.uid)); }
          if (before != null) set = set.filter((e) => !e.loaded || e.date < before);
          if (after != null) set = set.filter((e) => !e.loaded || e.date >= after);
        }
        const win = ix.complete ? WINDOW : FIRST;
        if (wantAtt) {
          await this.ensureEnv(ix, set.slice(0, win));
          set = set.filter((e) => (e.struct ? e.struct.hasAttachment : e.env?.mixed));
        }
        if (needEnv) await this.ensureEnv(ix, set.slice(0, win));
        if (a.collapseThreads) {
          // Les conversations ont besoin des en-têtes des messages récents du dossier et des envoyés :
          // les premiers tout de suite, les suivants en arrière-plan.
          ix.wantEnv = true;
          await this.ensureEnv(ix, this.byDate(ix).slice(0, FIRST_ENV));
          const sent = this.role('sent');
          if (sent && sent.path !== b.path && targets.length === 1) {
            try { const sx = await this.sync(sent.path, 60000); sx.wantEnv = true; await this.ensureEnv(sx, this.byDate(sx).slice(0, FIRST_ENV)); } catch {}
          }
        }
        all = all.concat(set);
      }
      if (targets.length > 1 || sort.length !== 1 || sort[0].property !== 'receivedAt' || sort[0].isAscending !== false) all = [...all].sort(this.comparer(sort));
      const position = Math.max(0, Number(a.position) || 0), limit = Math.max(1, Math.min(Number(a.limit) || 100, 1000));
      if (a.collapseThreads) {
        const collapse = () => { const seen = new Set(); return all.filter((e) => { const t = this.threads.tidOf(e.id); if (seen.has(t)) return false; seen.add(t); return true; }); };
        let out = collapse();
        // Quand on fait défiler au-delà des messages déjà reliés en conversations, on lit les en-têtes de la page demandée et des
        // suivantes (elles remontent quand des conversations se referment) ; pas les mille plus récents du dossier : une liste
        // filtrée (les épinglés…) n'en compte souvent que quelques-uns, épars.
        for (let i = 0; i < 6 && targets.length === 1; i++) {
          if (!out.slice(position, position + limit).some((e) => !e.env)) break;
          const ix = this.index.get(targets[0].path);
          await this.ensureEnv(ix, out.slice(position, position + 4 * limit).filter((e) => !e.env).slice(0, 1000));
          out = collapse();
        }
        all = out;
      }
      // La page demandée peut tomber sur des messages dont on ne connaît encore que le numéro.
      const page = all.slice(position, position + limit);
      for (const ix of new Set(page.filter((e) => !e.loaded).map((e) => e.ix))) await this.ensureLight(ix, page.filter((e) => e.ix === ix));
      return { accountId: this.id, queryState: String(Date.now()), canCalculateChanges: false, position, ids: page.filter((e) => e.ix.msgs.has(e.uid)).map((e) => e.id), ...(a.calculateTotal ? { total: all.length } : {}) };
    }
    async prepare([name, a] = []) {
      if (name !== 'Email/query' || !a) return null;
      const keys = new Set();
      (function walk(f) { if (f?.operator) (f.conditions || []).forEach(walk); else Object.keys(f || {}).forEach((k) => keys.add(k)); })(a.filter);
      // Un dossier, sans rien à y chercher : c'est l'affaire de la file.
      if (keys.has('inMailbox') && !['text', 'from', 'to', 'cc', 'bcc', 'subject', 'body'].some((k) => keys.has(k))) return null;
      try {
        this.finder.keep(a);
        const plan = await this.run(() => this.within(() => this.plan(a), { quiet: HUSH.read }));
        return { plan, job: this.finder.needed(plan) ? await this.finder.find(a, plan) : null };
      } catch { return null; } // la demande elle-même dira pourquoi
    }
    async loadBoxesIfOld() { if (!this.boxes.size || Date.now() - this.boxesAt > 60000) await this.loadBoxes(''); }

    async threadGet(a) {
      const list = [], notFound = [];
      for (const raw of a.ids || []) {
        const tid = String(raw);
        if (a.ids.length === 1) for (const id of this.threads.emailsOf(tid) || []) { const p = this.parseId(id), e = p && this.index.get(p.path)?.msgs.get(p.uid); if (e) await this.neighbours(e).catch(() => {}); }
        const all = this.threads.emailsOf(String(tid));
        const live = [];
        for (const id of all || []) {
          const p = this.parseId(id), e = p && this.index.get(p.path)?.msgs.get(p.uid);
          if (e && !e.deleted) live.push(e);
        }
        if (!live.length) {
          // Conversation réduite à un message qu'on n'a pas encore indexé : on la tient pour valide.
          if (tid.startsWith('S') && this.parseId(tid.slice(1))) list.push({ id: tid, emailIds: [this.resolve(tid.slice(1))] }); else notFound.push(tid);
          continue;
        }
        live.sort((x, y) => x.date - y.date);
        list.push({ id: tid, emailIds: live.map((e) => e.id) });
      }
      return { accountId: this.id, state: '0', list, notFound };
    }

    // ----- JMAP : lecture -----
    // « ahead » : lecture d'avance (voir « ahead ») ; un très gros message attendra qu'on l'ouvre.
    async emailGet(a, { ahead = false } = {}) {
      const props = new Set(a.properties || ['id', 'blobId', 'threadId', 'mailboxIds', 'keywords', 'size', 'receivedAt', 'messageId', 'inReplyTo', 'references', 'sender', 'from', 'to', 'cc', 'bcc', 'replyTo', 'subject', 'sentAt', 'hasAttachment', 'preview', 'bodyValues', 'textBody', 'htmlBody', 'attachments']);
      const wants = (...k) => k.some((x) => props.has(x));
      const needEnv = wants('threadId', 'from', 'to', 'cc', 'bcc', 'replyTo', 'sender', 'subject', 'sentAt', 'messageId', 'inReplyTo', 'references');
      const needStruct = wants('preview', 'hasAttachment', 'textBody', 'htmlBody', 'attachments', 'bodyValues');
      const needBody = wants('bodyValues') && (a.fetchHTMLBodyValues || a.fetchTextBodyValues || a.fetchAllBodyValues);
      const headers = [...props].filter((p) => p.startsWith('header:')), names = headers.map((hp) => hp.split(':')[1].toLowerCase());
      // Des bornes : pas plus de mille messages par demande, et, pour plus d'une poignée d'entre eux, des textes d'au plus un million
      // d'octets chacun (un seul message se lit en entier). Sinon une demande pourrait faire tenir en mémoire toute une boîte.
      if (Array.isArray(a.ids) && a.ids.length > 1000) throw new this.JmapError('requestTooLarge', 'Trop de messages demandés à la fois');
      const max = Math.max(0, Number(a.maxBodyValueBytes) || 0) || (needBody && (a.ids?.length || 0) > 20 ? 1e6 : 0), most = Math.ceil(max * 1.4);
      const notFound = [], byId = new Map();
      for (const { ix, found } of await this.locate(a.ids || [], notFound)) {
        const entries = found.map(([, e]) => e);
        await this.ensureLight(ix, entries);
        if (needEnv || needStruct) await this.ensureEnv(ix, entries, needStruct);
        // Les parties de texte voulues et les en-têtes demandés : lus d'un coup pour tous ces messages (voir « bodiesOf »).
        const partsOf = new Map();
        for (const e of entries) {
          const parts = new Map(), s = e.struct;
          if (needBody && s) {
            if (a.fetchTextBodyValues || a.fetchAllBodyValues) for (const p of s.textBody) if (p.type.startsWith('text/')) parts.set(p.partId, p);
            if (a.fetchHTMLBodyValues || a.fetchAllBodyValues) for (const p of s.htmlBody) if (p.type.startsWith('text/')) parts.set(p.partId, p);
          }
          partsOf.set(e, parts);
        }
        const got = await this.bodiesOf(ix, entries.filter((e) => (needBody && e.struct) || names.length), partsOf, names, max, ahead);
        if (props.has('preview')) {
          // L'aperçu se tire du texte qu'on vient de lire, s'il en est : c'est le début de la même partie (voir « ensurePreview »).
          for (const e of entries) {
            if (e.preview !== undefined || !e.struct) continue;
            const part = [...e.struct.textBody, ...e.struct.htmlBody].find((p) => p.type.startsWith('text/'));
            const raw = part && partsOf.get(e).has(part.partId) && got.get(e.uid)?.bodyParts.get(part.partId.toLowerCase());
            if (raw) e.preview = this.previewFrom(raw.subarray(0, PEEK), part);
          }
          await this.ensurePreview(ix, entries);
        }
        for (const [asked, e] of found) {
          const o = { id: e.id };
          const set = (k, v) => { if (props.has(k)) o[k] = v; };
          set('blobId', `${e.id}~`); set('threadId', this.threads.tidOf(e.id)); set('mailboxIds', { [ix.boxId]: true });
          set('keywords', Object.fromEntries([...e.kw].map((k) => [k, true]))); set('size', e.size); set('receivedAt', iso(e.date) || e.env?.sentAt || new Date(0).toISOString());
          const v = e.env;
          if (v) {
            const orNull = (l) => (l.length ? l : null);
            set('from', orNull(v.from)); set('to', orNull(v.to)); set('cc', orNull(v.cc)); set('bcc', orNull(v.bcc)); set('replyTo', orNull(v.replyTo)); set('sender', orNull(v.sender));
            set('subject', v.subject); set('sentAt', v.sentAt); set('messageId', orNull(v.messageId)); set('inReplyTo', orNull(v.inReplyTo)); set('references', orNull(v.refs));
          }
          const s = e.struct;
          set('hasAttachment', s ? s.hasAttachment : !!v?.mixed); set('preview', e.preview || '');
          if (s) {
            const pub = ({ encoding, flowed, ...p }) => p;
            set('textBody', s.textBody.map(pub)); set('htmlBody', s.htmlBody.map(pub)); set('attachments', s.attachments.map(pub));
          }
          if (props.has('bodyValues')) o.bodyValues = {};
          for (const hp of headers) o[hp] = null;
          if ((needBody && s) || headers.length) {
            const parts = partsOf.get(e), m = got.get(e.uid);
            if (!m) { notFound.push(asked); continue; }
            for (const [k, p] of parts) {
              const raw = m.bodyParts.get(k.toLowerCase());
              let value = raw ? decodeCharset(decodeTransfer(raw, p.encoding), p.charset, { html: p.type === 'text/html', cut: !!max && raw.length >= most }) : '';
              if (p.flowed && p.type === 'text/plain') value = unflow(value, p.flowed.delsp);
              const cut = !!max && value.length > max;
              if (cut) value = value.slice(0, max);
              o.bodyValues[k] = { value, isEncodingProblem: false, isTruncated: cut };
            }
            if (names.length) {
              const head = (m.headers ? m.headers.toString('latin1') : '').replace(/\r?\n[ \t]+/g, ' ');
              for (const hp of headers) {
                const [, name, form] = hp.split(':'), re = `^${name.replace(/[^\w-]/g, '')}:(.*)$`;
                if (hp.endsWith(':all')) { o[hp] = [...head.matchAll(new RegExp(re, 'gim'))].map((x) => x[1].trim()); continue; }
                const line = new RegExp(re, 'im').exec(head);
                if (!line) continue;
                o[hp] = form === 'asURLs' ? ids(line[1]) : line[1].trim();
              }
            }
          }
          byId.set(asked, o);
        }
      }
      return { accountId: this.id, state: '0', list: (a.ids || []).map((id) => byId.get(id)).filter(Boolean), notFound };
    }
    // Les parties « partsOf » de ces messages et les en-têtes « names », d'un coup pour tous ceux dont on lit les mêmes parties : un
    // aller-retour au lieu d'un par message, par lots de taille raisonnable. Un message ne change jamais : ce qui en a été lu est gardé
    // (« kept »), et ne se relit pas. « ahead » : lecture d'avance ; un très gros message attendra qu'on l'ouvre.
    async bodiesOf(ix, entries, partsOf, names, max, ahead = false) {
      const most = Math.ceil(max * 1.4), out = new Map(), groups = new Map();
      for (const e of entries) {
        const parts = partsOf.get(e), key = this.keptKey(e.id, most, names), hit = this.kept.get(key);
        if (hit && [...parts.keys()].every((k) => hit.bodyParts.has(k.toLowerCase()))) { this.kept.delete(key); this.kept.set(key, hit); out.set(e.uid, hit); continue; }
        let size = 2000;
        for (const p of parts.values()) size += most ? Math.min(p.size || 0, most) : p.size || 0;
        if (ahead && size > AHEAD_BYTES) { if (this.huge.size > 2000) this.huge.clear(); this.huge.add(e.id); continue; }
        const k = [...parts.keys()].join(' ');
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push([e, size]);
      }
      // Lecture d'avance : par petits lots, et rien de plus dès que la personne demande autre chose (ce sera lu à l'ouverture).
      const lot = ahead ? AHEAD_LOT : LOT_BYTES, waited = () => ahead && this.due > 0;
      if (!groups.size || waited()) return out;
      await this.open(ix.path);
      for (const [k, list] of groups) {
        const keys = k ? k.split(' ') : [];
        const q = { uid: true, ...(names.length ? { headers: names } : {}), ...(keys.length ? { bodyParts: keys.map((p) => (max ? { key: p, start: 0, maxLength: most } : p)) } : {}) };
        for (let i = 0; i < list.length;) {
          if (waited()) return out;
          let n = 0, bytes = 0;
          while (i + n < list.length && (!n || bytes + list[i + n][1] <= lot)) bytes += list[i + n++][1];
          for (const set of uidSets(list.slice(i, i += n).map(([e]) => e.uid))) {
            for (const m of await this.client.fetchAll(set, q, { uid: true })) {
              const got = { headers: m.headers || null, bodyParts: new Map([...(m.bodyParts || [])].map(([key, b]) => [String(key).toLowerCase(), b])) };
              out.set(m.uid, got);
              const e = ix.msgs.get(m.uid);
              if (e) this.keep(this.keptKey(e.id, most, names), got);
            }
          }
        }
      }
      return out;
    }
    keptKey(id, most, names) { return `${id}|${most}|${names.join(',')}`; }
    // Garde un texte lu, dans la limite permise : les moins récemment servis s'en vont d'abord.
    keep(key, got) {
      let size = got.headers?.length || 0;
      for (const b of got.bodyParts.values()) size += b.length;
      if (size > KEPT_BYTES / 4) return;
      const old = this.kept.get(key);
      if (old) { this.kept.delete(key); this.keptBytes -= old.size; }
      got.size = size; this.kept.set(key, got); this.keptBytes += size;
      for (const [k, v] of this.kept) { if (this.keptBytes <= KEPT_BYTES) break; this.kept.delete(k); this.keptBytes -= v.size; }
    }

    // ----- pièces -----
    putBlob(data, type) {
      const id = 'u' + crypto.randomBytes(12).toString('hex');
      this.blobs.set(id, { data, type, at: Date.now() });
      let total = 0;
      for (const b of this.blobs.values()) total += b.data.length;
      for (const [k, b] of this.blobs) { if (total <= 150e6 && Date.now() - b.at < 24 * 3600e3) break; total -= b.data.length; this.blobs.delete(k); }
      return { accountId: this.id, blobId: id, type, size: data.length };
    }
    async blob(blobId) {
      const up = this.blobs.get(blobId);
      if (up) { up.at = Date.now(); return up.data; }
      if (blobId.startsWith('sieve~')) return Buffer.from(await this.sieve((s) => s.get(unb64(blobId.slice(6)))), 'utf8');
      const cut = blobId.lastIndexOf('~');
      const p = cut > 0 ? this.parseId(blobId.slice(0, cut)) : null;
      if (!p) throw new HttpError(404, 'Pièce introuvable');
      const part = blobId.slice(cut + 1);
      const [{ ix, found } = {}] = await this.locate([blobId.slice(0, cut)]);
      const e = found?.[0]?.[1];
      if (!e) throw new HttpError(404, 'Pièce introuvable');
      await this.open(ix.path);
      if (!part) {
        const m = await this.client.fetchOne(String(e.uid), { uid: true, source: true }, { uid: true });
        if (!m?.source) throw new HttpError(404, 'Pièce introuvable');
        return m.source;
      }
      if (!/^\d+(\.\d+)*$/.test(part)) throw new HttpError(400, 'Requête invalide');
      await this.ensureEnv(ix, [e], true);
      const def = e.struct && [...e.struct.textBody, ...e.struct.htmlBody, ...e.struct.attachments].find((x) => x.partId === part);
      const m = await this.client.fetchOne(String(e.uid), { uid: true, bodyParts: [part] }, { uid: true });
      const raw = m?.bodyParts && [...m.bodyParts.values()][0];
      if (!raw) throw new HttpError(404, 'Pièce introuvable');
      return decodeTransfer(raw, def?.encoding);
    }

    // ----- JMAP : modification -----
    async compose(o) {
      const bv = o.bodyValues || {};
      const val = (parts) => (parts || []).map((p) => bv[p.partId]?.value ?? '').join('');
      const fmt = (l) => (l || []).filter((x) => x?.email).map((x) => ({ name: x.name || '', address: x.email }));
      const br = (l) => (l || []).map((x) => `<${x}>`);
      const own = o.messageId?.[0]; // choisi par la page, quand elle veut pouvoir reconnaître ce message
      const attachments = [], lost = [];
      for (const f of o.attachments || []) {
        if (!f.blobId) continue;
        let content;
        try { content = await this.blob(f.blobId); } catch (e) { if (e.status !== 404) throw e; lost.push(f.blobId); continue; }
        attachments.push({
          filename: f.name || 'fichier', content, contentType: f.type || 'application/octet-stream',
          ...(f.cid ? { cid: f.cid } : {}), contentDisposition: f.disposition === 'inline' ? 'inline' : 'attachment',
        });
      }
      if (lost.length) throw Object.assign(new JmapError('blobNotFound', 'Pièce introuvable'), { notFound: lost });
      const html = val(o.htmlBody), text = val(o.textBody);
      // Ce que la page peut ajouter aux en-têtes, et rien d'autre : l'importance, et la demande d'accusé de lecture.
      const headers = { 'X-Mailer': 'Harfang' };
      const imp = String(o['header:Importance:asText'] ?? '').trim().toLowerCase(), pri = String(o['header:X-Priority:asText'] ?? '').trim();
      if (/^(?:high|normal|low)$/.test(imp)) headers.Importance = imp;
      if (/^[1-5](?: \([A-Za-z]+\))?$/.test(pri)) headers['X-Priority'] = pri;
      const dnt = fmt(o['header:Disposition-Notification-To:asAddresses'])[0]?.address || (/<([^<>\s]+)>|^\s*(\S+@\S+)\s*$/.exec(String(o['header:Disposition-Notification-To:asText'] ?? '')) || []).slice(1).find(Boolean);
      if (dnt && /^[\w.+'=!#$%&*/?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+$/.test(dnt)) headers['Disposition-Notification-To'] = `<${dnt}>`;
      const mail = new MailComposer({
        from: fmt(o.from)[0], to: fmt(o.to), cc: fmt(o.cc), bcc: fmt(o.bcc), replyTo: fmt(o.replyTo),
        subject: o.subject || '', ...(text || !html ? { text } : {}), ...(html ? { html } : {}),
        ...(typeof own === 'string' && /^[\w.+=~-]{8,200}@[\w.-]{1,200}$/.test(own) ? { messageId: `<${own}>` } : {}),
        ...(o.inReplyTo?.length ? { inReplyTo: br(o.inReplyTo).join(' ') } : {}), ...(o.references?.length ? { references: br(o.references) } : {}),
        attachments, date: new Date(), headers,
      }).compile();
      mail.keepBcc = true;
      return mail.build();
    }
    async emailSet(a) {
      const out = { accountId: this.id, created: {}, updated: {}, destroyed: [], notCreated: {}, notUpdated: {}, notDestroyed: {} };
      const fail = (e) => ({ type: e.type || 'serverFail', description: e.responseText || e.message, ...(e.notFound ? { notFound: e.notFound } : {}) });
      await this.loadBoxesIfOld();
      for (const [cid, o] of Object.entries(a.create || {})) {
        try {
          const box = await this.box(Object.keys(o.mailboxIds || {})[0]);
          const raw = await this.compose(o);
          const id = await this.append(box.path, raw, Object.keys(o.keywords || {}));
          out.created[cid] = { id, blobId: `${id}~`, threadId: this.threads.tidOf(id), size: raw.length };
        } catch (e) { out.notCreated[cid] = fail(e); }
      }
      // Les retouches sont regroupées par dossier : un seul aller-retour par drapeau et par destination.
      const updates = Object.entries(a.update || {});
      if (updates.length) {
        const missing = [];
        const groups = await this.locate(updates.map(([id]) => id), missing);
        for (const id of missing) out.notUpdated[id] = { type: 'notFound', description: 'Message introuvable' };
        const patchOf = new Map(updates);
        for (const { ix, found } of groups) {
          const add = new Map(), del = new Map(), moves = new Map();
          const push = (map, k, e) => { if (!map.has(k)) map.set(k, []); map.get(k).push(e); };
          for (const [asked, e] of found) {
            const patch = patchOf.get(asked) || {};
            let dest = null;
            for (const [k, v] of Object.entries(patch)) {
              if (k === 'keywords') {
                const want = new Set(Object.keys(v || {}).map((x) => x.toLowerCase()));
                for (const kw of want) if (!e.kw.has(kw)) push(add, kw, e);
                for (const kw of e.kw) if (!want.has(kw)) push(del, kw, e);
              } else if (k.startsWith('keywords/')) {
                const kw = k.slice(9).toLowerCase();
                if (v && !e.kw.has(kw)) push(add, kw, e); else if (!v && e.kw.has(kw)) push(del, kw, e);
              } else if (k === 'mailboxIds') dest = Object.keys(v || {}).find((b) => b !== ix.boxId) || (v?.[ix.boxId] ? null : undefined);
              else if (k.startsWith('mailboxIds/') && v && k.slice(11) !== ix.boxId) dest = k.slice(11);
            }
            if (dest) push(moves, dest, [asked, e]);
            out.updated[asked] = null;
          }
          const went = new Set(); // déplacés pour de bon, même si un lot suivant échoue
          try {
            if (add.size || del.size || moves.size) await this.open(ix.path);
            const c = this.client;
            // Certains serveurs n'acceptent que les drapeaux standard : on le dit plutôt que de laisser
            // une catégorie ou une épingle disparaître à la prochaine actualisation.
            const allowed = c?.mailbox?.permanentFlags;
            if (allowed?.size && !allowed.has('\\*')) {
              const low = new Set([...allowed].map((f) => f.toLowerCase()));
              for (const kw of add.keys()) if (!low.has(flagOf(kw).toLowerCase())) throw new JmapError('forbidden', 'Ce serveur de courriel n’accepte pas les étiquettes personnalisées (catégories, épingles) dans ce dossier');
            }
            if (add.size || del.size || moves.size) this.touched(ix.path);
            for (const [kw, list] of add) {
              for (const set of uidSets(list.map((e) => e.uid))) await must(c.messageFlagsAdd(set, [flagOf(kw)], { uid: true }));
              for (const e of list) { e.kw = kwSet([...e.kw, kw]); e.touched = Date.now(); }
            }
            for (const [kw, list] of del) {
              for (const set of uidSets(list.map((e) => e.uid))) await must(c.messageFlagsRemove(set, [flagOf(kw)], { uid: true }));
              for (const e of list) { e.kw = kwSet([...e.kw].filter((x) => x !== kw)); e.touched = Date.now(); }
            }
            for (const [destId, list] of moves) {
              // Un dossier qui refuse n'empêche pas les autres de recevoir les leurs.
              try {
                const dest = await this.box(destId);
                this.finder.touch([ix.path, dest.path]);
                this.touched(dest.path);
                // Par lots : si l'un est refusé, on sait lesquels sont partis.
                for (let i = 0; i < list.length; i += 250) {
                  const part = list.slice(i, i + 250), [set] = uidSets(part.map(([, e]) => e.uid));
                  // Le dossier d'origine, sur sa connexion : chercher dans la destination (plus bas) a pu en choisir une autre.
                  await this.open(ix.path);
                  const r = await must(this.client.messageMove(set, dest.path, { uid: true }));
                  const dx = this.index.get(dest.path);
                  for (const [asked, e] of part) {
                    const nu = r?.uidMap?.get(e.uid);
                    if (nu && r.uidValidity != null) {
                      const nid = `${dest.id}.${r.uidValidity}.${nu}`;
                      this.moved.set(e.id, nid); if (asked !== e.id) this.moved.set(asked, nid);
                      if (this.moved.size > 5000) this.moved.delete(this.moved.keys().next().value);
                    }
                    this.drop(ix, e.uid); went.add(asked);
                  }
                  if (dx) dx.at = 0;
                  // Serveur sans UIDPLUS : on retrouve les messages déplacés par leur identifiant, pour que
                  // « Annuler » sache encore de quoi on parle.
                  if (!r?.uidMap && part.length <= 30) {
                    try {
                      const mb = await this.open(dest.path);
                      for (const [asked, e] of part) {
                        const mid = e.env?.messageId[0];
                        const hits = mid ? (await this.client.search({ header: { 'message-id': `<${mid}>` } }, { uid: true })) || [] : [];
                        if (hits.length) { const nid = `${dest.id}.${mb.uidValidity}.${Math.max(...hits)}`; this.moved.set(e.id, nid); if (asked !== e.id) this.moved.set(asked, nid); }
                      }
                      await this.open(ix.path);
                    } catch {}
                  }
                }
              } catch (e) {
                if (!this.client?.usable) throw e;
                ix.at = 0;
                for (const [asked] of list) if (!went.has(asked)) { delete out.updated[asked]; out.notUpdated[asked] = fail(e); }
              }
            }
            ix.sorted = null;
          } catch (e) {
            ix.at = 0; // ce qui s'est fait quand même se verra en relisant
            for (const [asked] of found) if (!went.has(asked)) { delete out.updated[asked]; out.notUpdated[asked] = fail(e); }
          }
        }
      }
      if (a.destroy?.length) {
        const missing = [];
        for (const { ix, found } of await this.locate(a.destroy, missing)) {
          try {
            await this.open(ix.path);
            for (const set of uidSets(found.map(([, e]) => e.uid))) await must(this.client.messageDelete(set, { uid: true }));
            for (const [asked, e] of found) { this.drop(ix, e.uid); out.destroyed.push(asked); }
            ix.sorted = null;
            this.finder.touch([ix.path]);
            this.touched(ix.path);
          } catch (e) { ix.at = 0; for (const [asked] of found) out.notDestroyed[asked] = fail(e); }
        }
        // Un message déjà disparu est tenu pour supprimé : c'est le résultat voulu.
        for (const id of missing) out.destroyed.push(id);
      }
      return out;
    }
    // Un message tout fait (déposé en entier) rejoint un dossier.
    async emailImport(a) {
      const out = { accountId: this.id, created: {}, notCreated: {} };
      await this.loadBoxesIfOld();
      for (const [cid, o] of Object.entries(a.emails || {})) {
        try {
          const data = this.blobs.get(o.blobId)?.data;
          if (!data) throw Object.assign(new JmapError('blobNotFound', 'Pièce introuvable'), { notFound: [o.blobId] });
          const box = await this.box(Object.keys(o.mailboxIds || {})[0]);
          const at = o.receivedAt ? new Date(o.receivedAt) : null, id = await this.append(box.path, data, Object.keys(o.keywords || {}), at && !Number.isNaN(at.getTime()) ? at : undefined);
          this.blobs.delete(o.blobId); // rangé : le dépôt ne servira plus
          out.created[cid] = { id, blobId: `${id}~`, threadId: this.threads.tidOf(id), size: data.length };
        } catch (e) { out.notCreated[cid] = { type: e.type || 'serverFail', description: e.responseText || e.message, ...(e.notFound ? { notFound: e.notFound } : {}) }; }
      }
      return out;
    }
    async append(boxPath, raw, keywords, date) {
      const c = await this.conn();
      const flags = keywords.map((k) => flagOf(k.toLowerCase()));
      let r;
      // « refused » : le serveur a dit non. Une connexion perdue, elle, ne dit pas si le message a été gardé.
      try { r = await c.append(boxPath, raw, flags, date); } catch (e) { throw Object.assign(new JmapError('serverFail', 'Enregistrement refusé : ' + (e.responseText || e.message)), { refused: c.usable }); }
      this.finder.touch([boxPath]);
      this.touched(boxPath);
      const ix = await this.sync(boxPath);
      let uid = r?.uid;
      if (!uid) {
        // Serveur sans UIDPLUS : on retrouve le message par son identifiant.
        const mid = (/^message-id:\s*(<[^>]+>)/im.exec(raw.subarray(0, 8000).toString('latin1')) || [])[1];
        const hits = mid ? (await this.client.search({ header: { 'message-id': mid } }, { uid: true })) || [] : [];
        uid = hits.length ? Math.max(...hits) : ix.maxUid;
      }
      const e = ix.msgs.get(uid);
      if (!e) throw new JmapError('serverFail', 'Message enregistré mais introuvable');
      return e.id;
    }

    // ----- JMAP : envoi -----
    // Trois temps : lire le message, le transmettre, le ranger. Le premier et le dernier prennent leur tour dans la file du
    // compte ; pendant que le serveur d'envoi travaille, parfois longtemps, la personne continue de lire.
    async submissionSet(a) {
      const out = { accountId: this.id, created: {}, notCreated: {} };
      const follow = { accountId: this.id, updated: {}, destroyed: [] };
      for (const [cid, o] of Object.entries(a.create || {})) {
        const id = this.resolve(String(o.emailId));
        while (this.sending.has(id)) await this.sending.get(id); // déjà en train de partir, d'un autre appareil
        let over;
        const job = new Promise((resolve) => { over = resolve; });
        this.sending.set(id, job); track(job);
        try {
          const { ix, e, m, patch, destId, dest } = await this.again((quiet) => this.run(() => this.within(async () => {
            const [{ ix, found } = {}] = await this.locate([o.emailId]);
            const e = found?.[0]?.[1];
            if (!e) throw new JmapError('invalidProperties', 'Message à envoyer introuvable');
            await this.open(ix.path);
            const m = await this.client.fetchOne(String(e.uid), { uid: true, source: true, envelope: true }, { uid: true });
            if (!m?.source) throw new JmapError('invalidProperties', 'Message à envoyer introuvable');
            const patch = a.onSuccessUpdateEmail?.['#' + cid], destId = patch && Object.keys(patch.mailboxIds || {})[0];
            return { ix, e, m, patch, destId, dest: destId && destId !== ix.boxId ? await this.box(destId).catch(() => null) : null };
          }, { quiet })), 'EmailSubmission/set');
          const v = m.envelope || {};
          const rcpt = [...new Set([...addrs(v.to), ...addrs(v.cc), ...addrs(v.bcc)].map((x) => x.email))];
          if (!rcpt.length) throw new JmapError('noRecipients', 'Aucun destinataire');
          const from = o.envelope?.mailFrom?.email || addrs(v.from)[0]?.email || this.identity().email;
          const now = new Date();
          const { stored, wire } = prepareForSending(m.source, rfcDate(now));
          const sent = await this.smtp(from, rcpt, wire);
          const refused = sent.rejected || [], why = new Map((sent.rejectedErrors || []).map((x) => [x.recipient, x.response || x.message]));
          log(refused.length ? 'warn' : 'info', refused.length ? 'envoi.partiel' : 'envoi.ok', { utilisateur: mask(this.user), destinataires: rcpt.length, ...(refused.length ? { refuses: refused.length } : {}), octets: wire.length });
          out.created[cid] = { id: 's' + crypto.randomBytes(8).toString('hex'), sendAt: now.toISOString(), undoStatus: 'final',
            ...(refused.length ? { deliveryStatus: Object.fromEntries(refused.map((x) => [x, { smtpReply: why.get(x) || '', delivered: 'no', displayed: 'unknown' }])) } : {}) };
          // Après l'envoi : la copie définitive rejoint les messages envoyés, le brouillon disparaît.
          const destroy = (a.onSuccessDestroyEmail || []).includes('#' + cid);
          this.touched(ix.path);
          const mark = dest ? outbox.add({ who: this.who(), path: ix.path, uv: ix.uv, uid: e.uid, dest: dest.path }) : null;
          try {
            await this.run(() => this.within(async () => {
              if (destId && destId !== ix.boxId) {
                await this.file(ix, e, dest || await this.box(destId), stored, Object.keys(patch.keywords || { $seen: true }).filter((k) => k !== '$draft'), now);
                follow.updated[o.emailId] = null;
              } else if (destroy) {
                await this.open(ix.path);
                await must(this.client.messageDelete(String(e.uid), { uid: true }));
                this.drop(ix, e.uid); ix.sorted = null;
                follow.destroyed.push(o.emailId);
              }
            }));
            if (mark) outbox.drop(mark);
          } catch (err) {
            log('warn', 'envoi.classement', { utilisateur: mask(this.user), raison: err.responseText || err.message });
            if (mark) { outbox.leave(mark); this.checked = false; } // à la prochaine demande
            (follow.notUpdated ||= {})[o.emailId] = { type: 'serverFail', description: err.responseText || err.message };
          }
        } catch (e) {
          if (!(e instanceof JmapError)) log('warn', e.unsure ? 'envoi.incertain' : 'envoi.echec', { utilisateur: mask(this.user), raison: e.response || e.message });
          out.notCreated[cid] = e.unsure ? { type: 'sendUnknown', description: 'Le serveur d’envoi a reçu tout le message, puis la connexion a été coupée avant sa réponse : il est peut-être parti.' }
            : { type: e.type || 'forbiddenToSend', description: e instanceof JmapError ? e.message : 'Envoi refusé par le serveur : ' + (e.response || e.message) };
        } finally {
          this.sending.delete(id); over();
        }
      }
      return [out, follow];
    }
    // Le message envoyé rejoint son dossier ; le brouillon disparaît.
    async file(ix, e, dest, stored, flags, date) {
      // Gmail range lui-même une copie de ce qu'on lui fait envoyer.
      const copied = this.gmail || await this.append(dest.path, stored, flags, date).catch((err) => { if (!err.refused) throw err; return false; });
      if (this.gmail) this.markCopy(dest.path, (/^message-id:\s*(<[^>\s]+>)/im.exec(stored.subarray(0, 8000).toString('latin1')) || [])[1], flags.filter((k) => !k.startsWith('$')));
      if (String((await this.open(ix.path)).uidValidity) !== ix.uv) return; // le dossier a été refait : ce numéro n'est plus le sien
      if (copied) await must(this.client.messageDelete(String(e.uid), { uid: true }));
      else {
        // Pas de place pour une copie de plus : le brouillon lui-même devient le message envoyé.
        log('warn', 'envoi.sans-copie', { utilisateur: mask(this.user) });
        await this.client.messageFlagsRemove(String(e.uid), ['\\Draft'], { uid: true });
        await this.client.messageFlagsAdd(String(e.uid), flags.map((k) => flagOf(k.toLowerCase())), { uid: true });
        if (!(await this.client.messageMove(String(e.uid), dest.path, { uid: true }))) throw new Error('déplacement refusé');
        const dx = this.index.get(dest.path);
        if (dx) dx.at = 0;
        this.finder.touch([ix.path, dest.path]);
        this.touched(dest.path);
      }
      this.drop(ix, e.uid); ix.sorted = null;
    }
    // La copie que Gmail range lui-même n'a pas nos mots-clés (« me rappeler si personne ne répond ») : on les y met quand elle paraît.
    markCopy(path, mid, words, waits = [1500, 3000, 8000, 20000, 60000]) {
      if (!mid || !words.length || !waits.length) return;
      setTimeout(() => {
        this.run(() => this.within(async () => {
          await this.conn(); await this.open(path);
          const hits = (await this.client.search({ header: { 'message-id': mid } }, { uid: true })) || [];
          if (!hits.length) return false;
          await this.client.messageFlagsAdd(hits.join(','), words.map((k) => flagOf(k.toLowerCase())), { uid: true });
          this.touched(path);
          return true;
        })).catch(() => false).then((ok) => { if (!ok) this.markCopy(path, mid, words, waits.slice(1)); });
      }, waits[0]).unref?.();
    }
    // Ce compte, d'un démarrage à l'autre : le serveur et le nom, sans rien de secret.
    who() { return crypto.createHash('sha256').update(cfg.imap.host.toLowerCase() + '\0' + this.user.trim().toLowerCase()).digest('hex'); }
    // Des envois acceptés juste avant un arrêt de Harfang : on finit de les ranger (voir lib/outbox.js).
    async finishSends() {
      for (const x of outbox.left(this.who())) {
        if (!outbox.again(x.id)) continue; // trop d'essais : on n'insiste pas
        const mb = await this.open(x.path).catch((e) => { if (!this.client?.usable) throw e; return null; });
        const m = mb && String(mb.uidValidity) === String(x.uv) ? await this.client.fetchOne(String(x.uid), { uid: true, source: true }, { uid: true }) : null;
        if (m?.source) {
          const { stored } = prepareForSending(m.source, rfcDate(new Date(x.at)));
          const mid = (/^message-id:\s*(<[^>]+>)/im.exec(m.source.subarray(0, 8000).toString('latin1')) || [])[1];
          await this.open(x.dest);
          const there = this.gmail || (mid && ((await this.client.search({ header: { 'message-id': mid } }, { uid: true })) || []).length > 0);
          if (!there) await this.append(x.dest, stored, ['$seen'], new Date(x.at));
          await this.open(x.path);
          await must(this.client.messageDelete(String(x.uid), { uid: true }));
          const ix = this.index.get(x.path);
          if (ix) { this.drop(ix, x.uid); ix.sorted = null; }
          this.finder.touch([x.path, x.dest]);
          this.touched(x.path); this.touched(x.dest);
          log('info', 'envoi.range-apres-coup', { utilisateur: mask(this.user) });
        }
        outbox.drop(x.id);
      }
    }
    async smtp(from, to, raw) {
      const s = cfg.smtp;
      const at = await checkedAddress(s.host);
      const t = nodemailer.createTransport({
        host: at || s.host, port: s.port, secure: s.security === 'tls', requireTLS: s.security === 'starttls', ignoreTLS: s.security === 'none',
        ...(s.auth ? { auth: this.token && !this.plain ? { type: 'OAuth2', user: this.user, accessToken: this.token } : { user: this.user, pass: this.token || this.pass } } : {}), tls: at && !net.isIP(s.host) ? { ...tls, servername: s.host } : tls, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 120000,
      });
      // Une fois le message entier remis, une coupure ne dit pas s'il est parti : le serveur a pu l'accepter, et sa réponse se
      // perdre. Un refus, lui, a un numéro.
      let all = false;
      const body = Readable.from((function* () { for (let i = 0; i < raw.length; i += 65536) yield raw.subarray(i, i + 65536); })());
      body.on('end', () => { all = true; });
      try { return await t.sendMail({ envelope: { from, to }, raw: body }); } catch (e) { if (all && !e.responseCode) e.unsure = true; throw e; } finally { t.close(); }
    }

    // ----- règles (ManageSieve) -----
    sieve(fn) {
      return sieveSession({ ...cfg.sieve, user: this.user, pass: this.pass, tlsOptions: tls }, fn).catch((e) => {
        if (e.clear) {
          log('warn', 'regles.sans-chiffrement', { compte: mask(this.user), raison: 'le service de règles n’offre pas STARTTLS ; SIEVE_SECURITY=none l’accepte, sur un réseau sûr' });
          throw new JmapError('serverFail', 'Le service de règles n’offre pas de connexion chiffrée : votre mot de passe ne lui a pas été envoyé.');
        }
        throw new JmapError(e.authFailed ? 'forbidden' : 'serverFail', 'Le service de règles a refusé l’opération : ' + e.message);
      });
    }
    async sieveGet() {
      const list = await this.sieve((s) => s.list());
      return { accountId: this.id, state: '0', notFound: [], list: list.map((x) => ({ id: b64(x.name), name: x.name, isActive: x.active, blobId: 'sieve~' + b64(x.name) })) };
    }
    async sieveSet(a) {
      const out = { accountId: this.id, created: {}, updated: {}, notCreated: {}, notUpdated: {} };
      const text = (blobId) => { const b = this.blobs.get(blobId); if (!b) throw new JmapError('invalidProperties', 'Script introuvable'); return b.data.toString('utf8'); };
      await this.sieve(async (s) => {
        const names = {};
        for (const [cid, o] of Object.entries(a.create || {})) {
          try { const name = String(o.name || 'harfang').replace(/[^\w.-]/g, '_').slice(0, 64); await s.put(name, text(o.blobId)); names['#' + cid] = name; out.created[cid] = { id: b64(name), isActive: false }; } catch (e) { out.notCreated[cid] = { type: e.type || 'invalidScript', description: e.message }; }
        }
        for (const [id, o] of Object.entries(a.update || {})) {
          try { if (o.blobId) await s.put(unb64(id), text(o.blobId)); out.updated[id] = null; } catch (e) { out.notUpdated[id] = { type: e.type || 'invalidScript', description: e.message }; }
        }
        const act = a.onSuccessActivateScript;
        if (act && !Object.keys(out.notCreated).length && !Object.keys(out.notUpdated).length) await s.activate(names[act] || unb64(act));
      });
      return out;
    }

    // Ce que fait la page : le dossier qu'elle montre garde sa connexion (voir « conn »), et la façon dont elle ouvre un message
    // (« shape ») sert à lire d'avance le haut de sa liste (voir « ahead »).
    noted(calls) {
      const q = calls.find((x) => Array.isArray(x) && x[0] === 'Email/query' && listing(x[1]));
      const p = q && this.boxes.get(inMailboxOf(q[1].filter))?.path;
      if (p) this.home = p;
      if (this.conns.some((x) => x.usable)) this.spare(); // la seconde connexion, prête pour la suite
      for (const x of calls) {
        const [name, a] = Array.isArray(x) ? x : [];
        // L'ouverture d'un message : tout son texte, en HTML et en texte simple (pas un extrait, ni la copie hors ligne).
        if (name !== 'Email/get' || !a || !Array.isArray(a.properties) || !a.properties.includes('bodyValues') || !a.fetchHTMLBodyValues || !a.fetchTextBodyValues) continue;
        const max = Number(a.maxBodyValueBytes) || 0;
        if (max < 1e6) continue;
        if (!this.shape) this.shapeNew = true; // la première : le haut de la liste déjà montrée se lit d'avance (voir « after »)
        this.shape = { properties: a.properties.filter((k) => typeof k === 'string' && k.length <= 100).slice(0, 80), fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: max };
      }
    }
    // Après la liste d'un dossier (le haut, sans recherche) : ses premières conversations seront lues d'avance, dès qu'on sait comment
    // la page ouvre un message (voir « noted »). Les plus récemment montrées d'abord.
    after(calls, done) {
      let more = false;
      for (const x of calls) {
        const [name, a, tag] = Array.isArray(x) ? x : [];
        if (name !== 'Email/query' || !listing(a) || Number(a.position) > 0) continue;
        const ids = done.find((d) => d[0] === name && d[2] === tag)?.[1]?.ids?.slice(0, AHEAD);
        if (!ids?.length) continue;
        const shown = new Set(ids), mine = ids.map((id) => ({ id, threads: a.collapseThreads })), rest = this.coming.filter((y) => !shown.has(y.id));
        // La liste du dossier passe devant ; les épinglés et ceux qui reviennent d'un report (des listes filtrées) après elle.
        this.coming = (a.filter?.operator ? [...rest, ...mine] : [...mine, ...rest]).slice(0, 3 * AHEAD);
        more = true;
      }
      if (this.shape && (more || this.shapeNew)) { this.shapeNew = false; this.ahead(); }
    }
    // Les conversations du haut de la liste, lues d'avance en arrière-plan comme la page les demande à l'ouverture : une à la fois,
    // et seulement quand la personne n'attend rien.
    ahead() {
      if (this.aheading) return;
      this.aheading = true;
      const step = () => {
        if (this.due) { setTimeout(step, 250); return; }
        const x = this.coming.shift(), shape = this.shape;
        if (!x || !shape || Date.now() - this.used > 2 * 60e3) { this.aheading = false; return; }
        this.quietly(async () => {
          const p = this.parseId(x.id), e = p && this.index.get(p.path)?.msgs.get(p.uid);
          if (!e) return;
          let ids = [e.id];
          if (x.threads) ids = (await this.threadGet({ ids: [this.threads.tidOf(e.id)] })).list[0]?.emailIds || ids;
          ids = ids.slice(-AHEAD_MSGS);
          const most = Math.ceil((shape.maxBodyValueBytes || 0) * 1.4), names = [...new Set(shape.properties)].filter((k) => k.startsWith('header:')).map((k) => k.split(':')[1].toLowerCase());
          if (ids.every((id) => this.kept.has(this.keptKey(id, most, names)) || this.huge.has(id))) return; // déjà lue
          await this.emailGet({ ids, ...shape }, { ahead: true });
        }).catch(() => {}).finally(() => setTimeout(step, 30));
      };
      setTimeout(step, 30);
    }

    // Les messages que visent ces demandes sont-ils en train de partir ?
    async settled(calls) {
      for (const [name, a] of calls) {
        const ids = name === 'Email/get' ? a?.ids : name === 'Email/set' ? [...Object.keys(a?.update || {}), ...(Array.isArray(a?.destroy) ? a.destroy : [])] : null;
        for (const id of this.sending.size && Array.isArray(ids) ? ids : []) await this.sending.get(this.resolve(String(id)));
      }
    }

    // ----- JMAP : aiguillage -----
    async call(name, a, ready) {
      switch (name) {
        case 'Mailbox/get': return this.mailboxGet(a);
        case 'Mailbox/set': return this.mailboxSet(a);
        case 'Email/query': return this.emailQuery(a, ready);
        case 'Email/get': return this.emailGet(a);
        case 'Email/set': return this.emailSet(a);
        case 'Email/import': return this.emailImport(a);
        case 'Thread/get': return this.threadGet(a);
        case 'SieveScript/get': return this.sieveGet();
        case 'SieveScript/set': return this.sieveSet(a);
        case 'Identity/get': {
          const saved = this.savedIdentity(), list = [this.identity(saved), ...this.otherIdentities(saved), ...(await this.sharedIdentities())];
          return { accountId: this.id, state: '0', list: Array.isArray(a.ids) ? list.filter((i) => a.ids.includes(i.id)) : list, notFound: (Array.isArray(a.ids) ? a.ids : []).filter((id) => !list.some((i) => i.id === id)) };
        }
        case 'Identity/set': {
          const out = { accountId: this.id, created: {}, updated: {}, destroyed: [], notCreated: {}, notUpdated: {}, notDestroyed: {} };
          const shared = await this.sharedIdentities(), taken = new Set(shared.map((i) => i.email.toLowerCase())), isShared = (id) => shared.some((i) => i.id === id);
          const why = (e, what) => ({ type: e.type || 'serverFail', description: e.type ? e.message : what });
          for (const [cid, o] of Object.entries(a.create || {})) {
            // Sans adresse, ou avec la sienne : c'est l'identité principale, qui existe toujours (comme avant).
            const email = String(o?.email ?? '').trim();
            if (!email || email.toLowerCase() === this.identity().email.toLowerCase()) { out.created[cid] = { id: this.identity().id, mayDelete: false }; continue; }
            try {
              out.created[cid] = this.editOthers((others, check) => {
                if (others.length >= MAX_SENDERS) throw new JmapError('overQuota', 'Vingt autres adresses au plus');
                const x = { id: 'autre-' + crypto.randomBytes(6).toString('hex'), ...check(o) };
                others.push(x);
                return { id: x.id, mayDelete: true };
              }, taken);
            } catch (e) { out.notCreated[cid] = why(e, 'Impossible d’ajouter cette adresse'); }
          }
          for (const [id, patch] of Object.entries(a.update || {})) {
            // Celle d'une boîte partagée vient du serveur : elle ne se modifie pas.
            if (isShared(id)) { out.notUpdated[id] = { type: 'forbidden', description: 'Cette identité vient d’une boîte partagée : elle ne se modifie pas' }; continue; }
            try {
              if (id === this.identity().id) this.saveIdentity(patch || {});
              else {
                this.editOthers((others, check) => {
                  const x = others.find((o) => o.id === id);
                  if (!x) throw new JmapError('notFound', 'Adresse introuvable');
                  Object.assign(x, check({ name: patch?.name ?? x.name, email: patch?.email ?? x.email }, x));
                }, taken);
              }
              out.updated[id] = null;
            } catch (e) { out.notUpdated[id] = why(e, 'Impossible d’enregistrer l’identité'); }
          }
          for (const id of a.destroy || []) {
            if (id === this.identity().id || isShared(id)) { out.notDestroyed[id] = { type: 'forbidden', description: id === this.identity().id ? 'L’adresse principale ne se retire pas' : 'Cette identité vient d’une boîte partagée : elle ne se retire pas' }; continue; }
            try {
              this.editOthers((others) => {
                const i = others.findIndex((o) => o.id === id);
                if (i < 0) throw new JmapError('notFound', 'Adresse introuvable');
                others.splice(i, 1);
              });
              out.destroyed.push(id);
            } catch (e) { out.notDestroyed[id] = why(e, 'Impossible de retirer cette adresse'); }
          }
          return out;
        }
        case 'Quota/get': {
          const q = await (await this.conn()).getQuota('INBOX').catch(() => null);
          const st = q?.storage;
          return { accountId: this.id, state: '0', notFound: [], list: st?.limit ? [{ id: 'stockage', resourceType: 'octets', scope: 'account', name: 'Stockage', used: st.usage || 0, hardLimit: st.limit, types: ['Mail'] }] : [] };
        }
        default: {
          // Un compte relié par OAuth présente son jeton, renouvelé d'heure en heure, au lieu d'un mot de passe.
          if (DAV.test(name) && (cfg.dav.cardUrl || cfg.dav.calUrl)) {
            this.davClient ||= createDav({ ...cfg.dav, user: this.user, pass: this.pass, token: this.oauth ? () => this.token : null });
            const wanted = name.startsWith('Calendar') ? cfg.dav.calUrl : cfg.dav.cardUrl;
            const r = wanted && await this.davClient.call(name, a, this.id).catch((e) => { throw new JmapError(e.status === 401 ? 'forbidden' : 'serverFail', e.message); });
            if (r) return r;
          }
          throw new JmapError('unknownMethod', `Non pris en charge en mode IMAP : ${name}`);
        }
      }
    }
  }

  // ---------- comptes ouverts ----------
  const accounts = new Map();
  function account(user, pass) {
    // Avec OAuth, le compte est reconnu par une clé stable : son jeton change, pas son index en mémoire.
    const tok = pass && typeof pass === 'object';
    const k = crypto.createHash('sha256').update(user + '\0' + (tok ? '\u0001oauth:' + pass.oauth : pass)).digest('hex');
    let acc = accounts.get(k);
    if (!acc) { acc = new Account(user, tok ? '' : pass); acc.oauth = tok ? pass.oauth : ''; accounts.set(k, acc); }
    // Sa mémoire gardée sur le disque (voir lib/memoire.js), relue avant toute demande : elles attendent leur tour derrière. Celle d'un
    // compte relié par OAuth est chiffrée d'une clé de la personne (« memo ») : l'écoute seule, qui ne l'a pas, n'en lit ni n'en écrit.
    if (memory && acc.memo === undefined && (!tok || pass.memo)) {
      acc.memo = { file: memory.fileOf(server, user), key: memory.keyOf(server, user, tok ? `oauth:${pass.oauth}:${pass.memo}` : pass) };
      acc.queue = acc.queue.then(() => acc.recall()).catch((e) => log('debug', 'imap.memoire-illisible', { utilisateur: mask(user), raison: e.message }));
    }
    if (tok) { acc.token = pass.token; acc.plain = !!pass.plain; }
    acc.used = Date.now();
    return acc;
  }
  // Les connexions inutilisées sont rendues au serveur (voir « rest ») ; un compte inactif libère sa mémoire.
  // Leur mémoire est gardée sur le disque de temps en temps, et avant qu'ils ne s'en aillent.
  setInterval(() => {
    for (const [k, acc] of accounts) {
      if (Date.now() - acc.used > 45 * 60e3 && !acc.streams.size) { acc.remember(true); acc.close(); accounts.delete(k); } else { acc.rest(); acc.remember(); }
    }
  }, 60e3).unref();
  setInterval(() => memory?.sweep(), 24 * 3600e3).unref();

  function resolveRefs(args, done) {
    const out = {};
    for (const [k, v] of Object.entries(args || {})) {
      if (!k.startsWith('#')) { out[k] = v; continue; }
      const src = done.find((d) => d[2] === v.resultOf && d[0] === v.name);
      if (!src) throw new JmapError('invalidResultReference', 'Référence introuvable');
      let cur = [src[1]];
      for (const part of String(v.path).split('/').slice(1)) cur = cur.flatMap((c) => (c == null ? [] : part === '*' ? c : [c[part]]));
      out[k.slice(1)] = cur.flat().filter((x) => x != null);
    }
    return out;
  }

  return {
    name: 'imap',
    host: cfg.imap.host,
    testAccount: account, // pour les essais (scripts/tenue-test.mjs) : un compte ouvert, sans connexion

    describe: () => `imap=${cfg.imap.host}:${cfg.imap.port}(${cfg.imap.security}) smtp=${cfg.smtp.host}:${cfg.smtp.port}(${cfg.smtp.security})`,
    // Vérifie les identifiants en ouvrant une vraie connexion.
    async login(user, pass) {
      const acc = account(user, pass);
      try {
        return await acc.run(async () => { acc.close(); acc.info = this.sessionOf(acc, await acc.conn(), await sieveAvailable()); return acc.info; });
      } catch (e) {
        for (const [k, v] of accounts) if (v === acc) accounts.delete(k);
        throw e;
      }
    },
    // Le serveur d'agenda du compte (CalDAV), pour ses tâches (voir lib/taches.js) ; rien s'il n'en a pas.
    davOf(user, pass) {
      if (!cfg.dav.calUrl) return null;
      const acc = account(user, pass);
      return (acc.davClient ||= createDav({ ...cfg.dav, user: acc.user, pass: acc.pass, token: acc.oauth ? () => acc.token : null }));
    },
    sessionOf(acc, c, sieve = false) {
      return {
        accountId: acc.id, username: acc.user, accountName: acc.identity().name || acc.user, maxSizeUpload: MAX_UPLOAD, canSubmit: true, backend: 'imap',
        ...(acc.isGmail ? { gmail: true } : {}),
        caps: [P + 'core', P + 'mail', P + 'submission', ...(c?.capabilities?.has('QUOTA') ? [P + 'quota'] : []), ...(sieve ? [P + 'sieve'] : []),
          ...(c?.capabilities?.has('ACL') ? [P + 'mail:share'] : []),
          ...(cfg.dav.cardUrl ? [P + 'contacts'] : []), ...(cfg.dav.calUrl ? [P + 'calendars'] : [])], vapidKey: '', eventSourceUrl: 'imap',
      };
    },
    async session(user, pass) {
      const acc = account(user, pass);
      // Les identifiants ont déjà été vérifiés par ce processus : inutile de rouvrir une connexion pour
      // un appel qui ne touche pas au courriel (réglages, journal).
      if (acc.info) return acc.info;
      return acc.run(async () => { acc.info = this.sessionOf(acc, await acc.conn(), await sieveAvailable()); return acc.info; });
    },
    // « page » : la demande vient de la page (voir « noted »), pas de l'écoute ni d'un outil.
    async jmap(user, pass, body, { page = false } = {}) {
      const acc = account(user, pass);
      const calls = Array.isArray(body?.methodCalls) ? body.methodCalls : null;
      if (!calls) throw new HttpError(400, 'Requête invalide');
      if (page) acc.noted(calls);
      // Une recherche se prépare hors de la file : pendant qu'un serveur fouille ses dossiers, la personne continue
      // de lire et de classer.
      const ready = await acc.prepare(calls[0]);
      const done = [];
      const one = async ([name, args, tag], aside) => {
        try {
          const limits = (quiet) => (aside ? { cut: false, quiet: MOST } : { quiet: quiet || (name === 'Email/set' && args?.create ? HUSH.write : HUSH.act) });
          // Les références d'abord : un appel précédent qui a échoué rend celui-ci impossible, sans rien demander au serveur.
          const input = name === 'EmailSubmission/set' ? null : resolveRefs(args, done), first = done.length ? null : ready;
          const attempt = (quiet) => acc.within(() => acc.call(name, input, first), limits(quiet));
          if (name === 'EmailSubmission/set') {
            const r = await acc.submissionSet(resolveRefs(args, done)); // il prend lui-même sa place dans la file
            done.push([name, r[0], tag], ['Email/set', r[1], tag]);
          } else done.push([name, await (READS.has(name) ? acc.again(attempt, name) : attempt()), tag]);
        } catch (e) {
          if (e instanceof HttpError) throw e;
          if (!(e instanceof JmapError)) log('warn', 'imap.erreur', { utilisateur: mask(user), methode: name, raison: e.responseText || e.message });
          done.push(['error', { type: e.type || 'serverFail', description: e instanceof JmapError ? e.message : 'Le serveur de courriel a refusé l’opération : ' + (e.responseText || e.message) }, tag]);
        }
      };
      if (calls.length && calls.every((c) => ASIDE.test(c?.[0]))) await acc.apart(async () => { for (const c of calls) await one(c, true); });
      else {
        for (let i = 0; i < calls.length;) {
          if (calls[i]?.[0] === 'EmailSubmission/set') { await one(calls[i++]); continue; }
          let n = i;
          while (n < calls.length && calls[n]?.[0] !== 'EmailSubmission/set') n++;
          const lot = calls.slice(i, n);
          i = n;
          // Un message en train de partir : ce qui le concerne attend de savoir ce qu'il devient.
          await acc.settled(lot);
          await acc.run(async () => {
            if (!acc.checked) { acc.checked = true; await acc.within(() => acc.finishSends()).catch((e) => { acc.checked = false; log('warn', 'envoi.classement', { utilisateur: mask(user), raison: e.responseText || e.message }); }); }
            for (const c of lot) await one(c);
          });
        }
      }
      if (page) acc.after(calls, done);
      return { methodResponses: done, sessionState: '0' };
    },
    setIdentity(user, pass, patch) { account(user, pass).saveIdentity(patch); },
    // « everywhere » : personne n'a plus de compte de ce nom, sur aucun serveur ; l'ancien emplacement s'en va aussi.
    dropIdentity(user, everywhere) {
      const a = new Account(user, ''); for (const f of [a.identityFile(), ...(everywhere ? [a.identityFile(true)] : [])]) { try { fs.unlinkSync(f); } catch {} }
      // Sa mémoire s'en va avec (voir lib/memoire.js), et celle qu'il a en ce moment ne sera plus écrite.
      for (const acc of accounts.values()) if (acc.user.toLowerCase() === user.toLowerCase()) acc.memo = false;
      memory?.drop(memory.fileOf(server, user));
    },
    // Avant un arrêt : la mémoire de chaque compte, écrite tout de suite si elle a changé.
    flush() { return Promise.all([...accounts.values()].map((acc) => acc.remember(true))); },
    forget(user, pass) {
      for (const [k, acc] of accounts) if (acc.user === user && (pass && typeof pass === 'object' ? acc.oauth === pass.oauth : acc.pass === pass && !acc.oauth)) { for (const s of [...acc.streams]) s.end(); acc.close(); try { acc.ear?.close(); } catch {} accounts.delete(k); }
    },
    upload(user, pass, data, type) { return account(user, pass).putBlob(data, type); },
    blob(user, pass, blobId) { const acc = account(user, pass); return blobId.startsWith('sieve~') ? acc.apart(() => acc.blob(blobId)) : acc.run(() => acc.again((quiet) => acc.within(() => acc.blob(blobId), { quiet, most: 3 * MOST }), 'blob')); },
    // Flux en direct : une page, ou une écoute de Harfang lui-même, veut savoir quand il y a du nouveau. « most » : échouer si le serveur
    // ne répond plus depuis ce temps.
    async events(user, pass, res, signal, most = 0) {
      if (signal.aborted) return; // déjà arrêtée : l'événement, lui, ne reviendra pas
      const acc = account(user, pass);
      let timer = null, end;
      const over = new Promise((resolve, reject) => { end = (e) => (e ? reject(e) : resolve()); });
      signal.addEventListener('abort', () => end());
      // Ce qui a changé, à la manière de JMAP : « Mailbox » seul quand il n'y a que des nombres de dossiers à relire (voir « tally »).
      let mail = false;
      const tell = (kind = 'Email') => {
        if (kind === 'Email') mail = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          const at = String(Date.now()), changed = mail ? { Email: at, Mailbox: at } : { Mailbox: at };
          mail = false;
          if (!res.writableEnded) res.write(`event: state\ndata: ${JSON.stringify({ changed: { [acc.id]: changed } })}\n\n`);
        }, 400);
      };
      const stream = { end, most, at: Date.now() };
      acc.streams.add(stream); acc.tells.add(tell);
      acc.earlier?.(); acc.listen().catch(() => {});
      try { await over; } finally { clearTimeout(timer); acc.streams.delete(stream); acc.tells.delete(tell); acc.hush(); }
    },
  };
}
