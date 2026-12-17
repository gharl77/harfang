// Essais de la tenue : un serveur d'envoi lent ou qui coupe, un arrêt de Harfang en plein envoi, un serveur qui limite les
// demandes, une écoute rompue, une recherche refusée pour ses accents, des courriels piégés, des essais de mot de passe
// d'un inconnu, des clés d'accès (Face ID, Touch ID) imitées. Les serveurs sont factices : on en règle la lenteur, les coupures
// et les refus.
// Usage : npm run test:tenue   (VERBOSE=1 pour le détail)
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fauxImap } from './dev/faux-imap.mjs';
import { decodeTransfer, rawNames } from '../lib/mime.js';
import { sieveSession } from '../lib/sieve.js';
import { alarmsOf, alarmText, startOf, taskAlarms, taskText } from '../public/alarms.js';
import { authOf, imageHouse, listedFor, OPEN_MAIL } from '../public/alerts.js';
import { pieces } from '../public/find.js';
import { inviteOf } from '../public/rsvp.js';
import { boxWanted, buttons, codeIn, excerpt, fromHtml, fromWanted, notice, quietNow } from '../public/notice.js';
import { cleanLink } from '../public/liens.js';
import { clientIp, fromNearby, ipKey, seenIp } from '../lib/connexions.js';
import { createHolds } from '../lib/holds.js';
import { fieldOf, fillFields, firstName } from '../public/champs.js';
import { rtfOf, unpackTnef } from '../public/tnef.js';
import { makeSub, subIn, subOf, subRule, tagOf } from '../public/sousadresse.js';
import { cardsOf, jsonLdIn } from '../public/resa.js';
import { createBimi, svgOf } from '../lib/bimi.js';
import { createTranslator } from '../lib/traduction.js';
import { createAssistant, promptOf, unthink } from '../lib/assistant.js';
import { guessLang, plainBack, plainPieces } from '../public/langue.js';
import { isFile, kindOf } from '../public/genres.js';
import { newSenders } from '../public/tri.js';
import { REACTION, audience, gather, oneEmoji, parseReaction, reactable, reactionPart, reactsTo } from '../public/reaction.js';
import { reactionMime } from '../public/rsvp.js';
import { ORDER, aclName, fromAcl, levelOf, rightsOf, shareDiff, shareMap, toAcl } from '../public/droits.js';
import { scaleCss, zoomOf } from '../public/acces.js';
import { createSpeed, measuredKind, statsOf } from '../lib/vitesse.js';
import { createMemory } from '../lib/memoire.js';
import { UNSURE, isState, listen as listenFlux } from '../lib/flux.js';
import { createBackup, decrypt } from '../lib/backup.js';
import { createSweeps } from '../lib/menage.js';
import { createSpellcheck } from '../lib/correcteur.js';
import { FLIGHT, PARCEL, PARCEL_HTML, TRIP_HTML, ld } from './dev/resa.mjs';
import { tnef as makeTnef, RTF_PLAIN, RTF_SAMPLE } from './dev/tnef.mjs';
import { icsToJs, jsToIcs } from '../lib/dav.js';
import { createBook } from '../lib/carnet.js';
import { createTasks } from '../lib/taches.js';
import { meetingIn, meetingOf } from '../public/meet.js';
import { choiceOf, occurrences, ruleFrom, ruleText, spread, zoneLines } from '../public/recur.js';
import { publishedAt, ruleOf, wallToUtc, zonesIn } from '../public/ical.js';
import { messageIdOf, originalPart, parseDsn, reasonOf, statusPart } from '../public/dsn.js';
import { inviteIcs, mdnMime, replyMime } from '../public/rsvp.js';
import { importanceOf, importanceProps, mdnPart, parseMdn, receiptTo, wantsReceipt } from '../public/mdn.js';
import { ignoredIn, matchOf, topicOf } from '../public/ignorees.js';
import { isAnswer, nudgeAt, nudgeWords, reviewNudges } from '../public/relance.js';
import { decide, ruleHolds } from '../public/ruleset.js';
import { createPusher } from '../lib/webpush.js';
import crypto from 'node:crypto';
import { getEventListeners } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { aloneOf, isAside, shapeOf, tidyMail } from '../public/parts.js';
import { offersFile } from '../public/offers.js';
import { addChanges, answer, fits, joined } from '../public/sansreseau.js';
import { createOnce } from '../lib/une-fois.js';
import { createFeeds, inside, tidyUrl, trimFeed } from '../lib/agendas.js';
import { createImapBackend } from '../lib/imap.js';
import { createRelay, sniff } from '../lib/relais.js';
import { cardToJs, jsToCard, jsToTodo, todoToJs } from '../lib/dav.js';
import { cardKey, photoMedia, readCards, writeCards } from '../public/vcard.js';
import { duplicates, holds, keeperOf, membersOf, mergeCards, newUid, peopleOf, photoOf, regroup, withPhoto } from '../public/fiches.js';
import { findMoment } from '../public/moment.js';
import { readLine } from '../public/enmots.js';
import { mboxEntry, splitter, tidyMessage } from '../public/mbox.js';
import { dueGroup, dueNow, dueOf, todoWords } from '../public/afaire.js';
import { dueHere, isDone, nextTime, priorityName, sortTasks } from '../public/tache.js';
import { transfer } from '../lib/passage.js';
import { createKeys, keyFile } from '../lib/cles.js';
import { openStore } from '../lib/store.js';
import { fakeDevice } from './dev/fausse-cle.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];
process.on('exit', () => kids.forEach((k) => k.kill('SIGKILL')));
let passed = 0, failed = 0;
const ok = (cond, label, extra = '') => { if (cond) { passed++; if (process.env.VERBOSE) console.log('  ok  ' + label); } else { failed++; console.error('ÉCHEC ' + label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };
const took = async (fn) => { const t = performance.now(); await fn(); return Math.round(performance.now() - t); };
const until = async (fn, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(40)) { const v = await fn(); if (v) return v; } return null; };

// Harfang, lancé dans son dossier de données ; « again » le relance dans le même.
function launch(port, env, data = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-tenue-'))) {
  const kid = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data, JMAP_URL: '', IMAP_HOST: '', LOG_LEVEL: 'off', ...env }, stdio: ['ignore', 'ignore', process.env.VERBOSE ? 'inherit' : 'ignore'] });
  kids.push(kid);
  const base = `http://127.0.0.1:${port}`, jar = new Map();
  const ready = until(() => fetch(base + '/healthz').then(() => true, () => false));
  const call = async (p, { method = 'POST', body, headers = {}, cookie = true } = {}) => {
    const r = await fetch(base + p, { method, headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', ...(cookie && jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...headers }, ...(body != null ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
    if (cookie) for (const set of r.headers.getSetCookie()) { const [pair] = set.split(';'), at = pair.indexOf('='); jar.set(pair.slice(0, at), pair.slice(at + 1)); }
    return r;
  };
  const jmap = async (...calls) => {
    const out = {}, r = await (await call('/api/jmap', { body: { methodCalls: calls } })).json();
    for (const [name, args, tag] of r.methodResponses) if (!(tag in out)) out[tag] = name === 'error' ? { error: args } : args;
    return out;
  };
  const gone = new Promise((r) => kid.once('exit', (code, signal) => r({ code, signal })));
  return { kid, data, base, jar, ready, call, jmap, gone, again: () => launch(port, env, data) };
}
const login = async (h, username = 'demo@exemple.test', password = 'demo') => { await h.ready; return h.call('/api/login', { body: { username, password, remember: true } }); };

// Un serveur d'envoi (SMTP) dont on règle l'humeur : « ok », « lent », « coupe » (après le message), « refus ».
async function fauxSmtp() {
  const state = { mood: 'ok', wait: 0, sent: [], port: 0 };
  const server = net.createServer((s) => {
    let data = false, buf = '';
    s.on('error', () => {}); s.write('220 essai\r\n');
    s.on('data', async (d) => {
      buf += d.toString('latin1');
      for (;;) {
        if (data) {
          const i = buf.indexOf('\r\n.\r\n');
          if (i < 0) return;
          const text = buf.slice(0, i); buf = buf.slice(i + 5); data = false;
          if (state.mood === 'lent') await sleep(state.wait);
          if (state.mood === 'refus') { s.write('552 5.3.4 Trop volumineux\r\n'); continue; }
          state.sent.push(text);
          if (state.mood === 'coupe') { s.destroy(); return; }
          s.write('250 parti\r\n'); continue;
        }
        const n = buf.indexOf('\r\n');
        if (n < 0) return;
        const l = buf.slice(0, n).toUpperCase(); buf = buf.slice(n + 2);
        if (l.startsWith('EHLO')) s.write('250 essai\r\n'); else if (l === 'DATA') { data = true; s.write('354 ok\r\n'); } else if (l === 'QUIT') { s.end('221 ok\r\n'); return; } else s.write('250 ok\r\n');
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  state.port = server.address().port;
  return state;
}

// Un passage vers un autre port, qu'on peut faire taire : les connexions déjà là restent ouvertes, mais plus rien n'y passe ;
// celles qu'on ouvre ensuite vont bien. C'est ce que fait un pare-feu, ou un routeur redémarré.
function passage(to, port) {
  const pipes = new Set(), state = { mute: false, opened: 0 };
  net.createServer((a) => {
    const b = net.connect(to, '127.0.0.1'), p = { mute: state.mute };
    state.opened++;
    pipes.add(p);
    a.on('data', (d) => { if (!p.mute) b.write(d); }); b.on('data', (d) => { if (!p.mute) a.write(d); });
    const end = () => { if (!p.mute) { a.destroy(); b.destroy(); } pipes.delete(p); };
    for (const s of [a, b]) { s.on('close', end); s.on('error', () => {}); }
  }).listen(port, '127.0.0.1');
  return Object.assign(state, { hush(on) { state.mute = on; if (on) for (const p of pipes) p.mute = true; } });
}

try {
  // ===================================================================================================
  // Vitesse : ce que les personnes attendent, par serveur de courriel (lib/vitesse.js)
  // ===================================================================================================
  {
    let clock = 1e12;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-vitesse-')), said = [];
    const sp = createSpeed({ dataDir: dir, now: () => clock, timers: false, log: (level, event, fields) => said.push({ event, ...fields }) });
    for (const ms of [100, 200, 300, 400, 500, 600, 700, 800, 900, 5000]) sp.note('IMAP.Gmail.com', 'liste', ms, { side: 'page' });
    sp.note('imap.gmail.com', 'liste', 2500, { who: 'p1:a1' }); sp.note('imap.gmail.com', 'liste', 300, { who: 'p1:a1' }); sp.note('imap.gmail.com', 'envoi', 1200);
    for (const [kind, ms, side] of [['inconnue', 10, 'page'], ['liste', -1, 'page'], ['liste', NaN, 'page'], ['liste', 11 * 60e3, 'page'], ['liste', 10, 'ailleurs']]) sp.note('imap.gmail.com', kind, ms, { side });
    let rep = sp.report(), g = rep[0], k = (name) => g.kinds.find((x) => x.kind === name);
    ok(rep.length === 1 && g.host === 'imap.gmail.com' && k('liste').page.n === 10 && k('liste').page.med === 500 && k('liste').page.p90 === 900 && k('liste').server.n === 2 && k('envoi').server.med === 1200 && !k('envoi').page && g.cold?.ms === 2500,
      'vitesse : le temps habituel et celui des mauvais jours, la part du serveur, la première liste depuis le démarrage ; le reste ignoré', rep);
    ok(JSON.stringify(statsOf([[1, 30], [2, 10], [3, 20]])) === JSON.stringify({ n: 3, med: 20, p90: 30 }) && statsOf([]) === null && statsOf([[1, 5]], 2) === null, 'vitesse : médiane et neuf fois sur dix');
    sp.tell();
    ok(said.length === 1 && said[0].event === 'vitesse.jour' && said[0].serveur === 'imap.gmail.com' && said[0].liste === '500/900(300/2500) n=10' && said[0].envoi === '(1200/1200) n=1' && said[0].froid === 2500, 'vitesse : une ligne au journal par serveur', said);
    sp.save(); clock += 3600e3;
    const again = createSpeed({ dataDir: dir, now: () => clock, timers: false });
    again.note('imap.gmail.com', 'liste', 50, { who: 'p1:a1' });
    rep = again.report(); g = rep[0];
    ok(k('liste').page.n === 10 && k('liste').server.n === 3 && g.cold.ms === 50 && (fs.statSync(path.join(dir, 'vitesse.json')).mode & 0o777) === 0o600,
      'vitesse : gardée d’un démarrage à l’autre (lisible du seul service) ; la première liste du nouveau démarrage est la nouvelle « à froid »', rep);
    clock += 25 * 3600e3;
    ok(again.report().length === 0, 'vitesse : seules les dernières 24 heures comptent');
    const many = createSpeed({ timers: false });
    for (let i = 0; i < 60; i++) many.note('serveur' + i + '.example', 'liste', 10, { side: 'page' });
    fs.writeFileSync(path.join(dir, 'vitesse.json'), '{ pas du json');
    ok(many.report().length === 50 && createSpeed({ dataDir: dir, timers: false }).report().length === 0, 'vitesse : cinquante serveurs au plus ; un fichier abîmé est oublié');
    ok(measuredKind('liste') === 'liste' && measuredKind('ouverture') === 'ouverture' && measuredKind('envoi') === '' && measuredKind('<script>') === '' && measuredKind(undefined) === '', 'vitesse : la page ne dit que des sortes connues');
  }

  // ===================================================================================================
  // Mémoire des comptes IMAP gardée sur le disque (lib/memoire.js)
  // ===================================================================================================
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-memoire-')), said = [];
    const key = Buffer.alloc(32, 7), mem = createMemory({ dataDir: dir, key, log: (level, event, fields) => said.push({ event, ...fields }) });
    const SRV = 'imap.exemple.test:993', file = mem.fileOf(SRV, 'Lea@Exemple.test'), k1 = mem.keyOf(SRV, 'lea@exemple.test', 'secret');
    const data = { user: 'lea@exemple.test', kws: [[]], boxes: [{ path: 'INBOX', msgs: [[1, 1700000000, 1234, 0, 0]], rich: [[1, { subject: 'Rendez-vous chez le dentiste' }, 0, 'Bonjour Léa']] }] };
    const bytes = await mem.write(file, k1, data), raw = fs.readFileSync(file);
    ok(path.dirname(file) === path.join(dir, 'memoire') && /^[0-9a-f]{40}\.bin$/.test(path.basename(file)) && file === mem.fileOf('IMAP.exemple.test:993', ' lea@exemple.test ')
      && (fs.statSync(file).mode & 0o777) === 0o600 && (fs.statSync(path.dirname(file)).mode & 0o777) === 0o700 && bytes === raw.length && raw.subarray(0, 4).toString() === 'HFM1'
      && !raw.includes('dentiste') && !raw.includes('lea') && !raw.includes('INBOX'), 'mémoire : chiffrée, dans un fichier à soi (0600), dont le nom ne dit pas l’adresse');
    const again = await mem.read(file, k1);
    ok(again?.boxes?.[0]?.rich?.[0]?.[1]?.subject === 'Rendez-vous chez le dentiste' && again.v === 1, 'mémoire : relue telle quelle avec la bonne clé', again);
    ok(await mem.read(file, mem.keyOf(SRV, 'lea@exemple.test', 'autre')) === null && await mem.read(file, createMemory({ dataDir: dir, key: Buffer.alloc(32, 8) }).keyOf(SRV, 'lea@exemple.test', 'secret')) === null
      && said.some((x) => x.event === 'imap.memoire-illisible' && x.raison === 'autre clé'), 'mémoire : illisible avec un autre mot de passe, ou la clé d’un autre serveur', said);
    const bad = Buffer.from(raw); bad[bad.length - 3] ^= 1; fs.writeFileSync(file, bad);
    ok(await mem.read(file, k1) === null, 'mémoire : un fichier abîmé est ignoré');
    fs.writeFileSync(file, 'HFM1court');
    ok(await mem.read(file, k1) === null && await mem.read(path.join(dir, 'memoire', 'absent.bin'), k1) === null, 'mémoire : un fichier trop court, ou absent, ne dit rien');
    // Les restes : la mémoire d'un compte qu'on n'ouvre plus depuis trente jours, une écriture interrompue.
    await mem.write(file, k1, data);
    const old = path.join(dir, 'memoire', 'a'.repeat(40) + '.bin'), tmp = file + '.1.abcd.tmp', young = path.join(dir, 'memoire', 'b'.repeat(40) + '.bin'), now = Date.now();
    const age = (p, ms) => { fs.writeFileSync(p, 'x'); fs.utimesSync(p, new Date(now - ms), new Date(now - ms)); };
    age(old, 31 * 86400e3); age(tmp, 2 * 3600e3); age(young, 29 * 86400e3);
    mem.sweep(now);
    ok(!fs.existsSync(old) && !fs.existsSync(tmp) && fs.existsSync(young) && fs.existsSync(file), 'mémoire : celle d’un compte qu’on n’ouvre plus depuis trente jours s’en va, et les restes d’une écriture');
    fs.utimesSync(file, new Date(now - 20 * 86400e3), new Date(now - 20 * 86400e3));
    await mem.read(file, k1); await new Promise((go) => setTimeout(go, 50));
    ok(Date.now() - fs.statSync(file).mtimeMs < 60e3, 'mémoire : relue, elle compte comme servie (sa date avance)');
    // Le compte retiré : sa mémoire s'en va avec lui, et rien d'autre.
    class Refus extends Error { constructor(s, m) { super(m); this.status = s; } }
    const back = createImapBackend({ env: { IMAP_HOST: 'imap.exemple.test', IMAP_PORT: '993', SMTP_HOST: 'smtp.exemple.test' }, log: () => {}, mask: (v) => v, HttpError: Refus, dataDir: dir, version: 'essai', track: () => {}, key });
    back.dropIdentity('Lea@exemple.test', false);
    ok(!fs.existsSync(file) && fs.existsSync(young), 'mémoire : le compte retiré, elle s’en va avec lui (et rien d’autre)');
    // Un compte relié par OAuth : l'écoute (sans la clé de sa mémoire) a lu la boîte de réception avant que la personne revienne.
    // La mémoire relue ensuite en comble le détail, et le dossier sera revérifié depuis le repère, plus ancien, de la mémoire.
    const who = 'sam@exemple.test', early = back.testAccount(who, { oauth: 'google', token: 'jeton' });
    const ix = early.blank('INBOX', '7');
    Object.assign(ix, { partial: false, modseq: 900n, maxUid: 3, next: 4 }); early.index.set('INBOX', ix);
    for (const u of [1, 2, 3]) early.stub(ix, u);
    await mem.write(mem.fileOf(SRV, who), mem.keyOf(SRV, who, 'oauth:google:clef'), { user: who, kws: [['\\Seen']], boxes: [{ path: 'INBOX', uv: '7', maxUid: 2, modseq: '500', next: 3, count: 2, complete: true, msgs: [[1, 1700000000, 1234, 0, 0], [2, 1700000100, 99, 0, 0], [9, 1690000000, 5, 0, 0]], rich: [[1, { messageId: ['<a@exemple.test>'], inReplyTo: [], refs: [], subject: 'Rendez-vous' }, 0, 'Bonjour']] }] });
    const back2 = back.testAccount(who, { oauth: 'google', token: 'jeton', memo: 'clef' });
    await back2.queue;
    const m1 = ix.msgs.get(1);
    ok(back2 === early && early.index.get('INBOX') === ix && m1.loaded && m1.env?.subject === 'Rendez-vous' && m1.preview === 'Bonjour' && ix.msgs.get(2).loaded && !ix.msgs.get(3).loaded && !ix.msgs.has(9) && ix.modseq === 500n,
      'mémoire relue après l’écoute : elle comble le détail des messages déjà connus, sans rien ajouter, et le dossier sera revérifié', [back2 === early, early.index.get('INBOX') === ix, m1.loaded, m1.env?.subject, m1.preview, ix.msgs.get(2).loaded, ix.msgs.get(3).loaded, ix.msgs.has(9), String(ix.modseq)]);
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // ===================================================================================================
  // Le correcteur (lib/correcteur.js) : LanguageTool, ses variantes de langue, ses refus ; une demande à la fois par personne
  // ===================================================================================================
  {
    class Refus extends Error { constructor(s, m) { super(m); this.status = s; } }
    const asked = [], logged = [], TEXT = 'Bonjuor le le , merci.';
    // Le faux LanguageTool : « known » : les variantes qu'il connaît (« blind » : il ne les dit pas) ; « status » : son refus ;
    // « down », « slow », « gate » ; « user », « key » : le compte qu'il exige ; « picky » : une variante le fait refuser.
    const fake = ({ known = ['fr', 'fr-CA', 'en-US', 'en-CA', 'de-DE'], blind = false, status = 0, down = false, slow = false, gate = null, user = '', key = '', picky = false } = {}) => async (url, opts) => {
      const where = new URL(url).pathname, b = opts.body ? Object.fromEntries(new URLSearchParams(opts.body)) : null;
      asked.push({ where, b, type: opts.headers?.['Content-Type'] || '' });
      const r = (s, o) => ({ ok: s < 300, status: s, json: async () => o });
      if (down) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
      if (where === '/gr/v2/languages') return blind ? r(500, null) : r(200, known.map((c) => ({ name: c, code: c.slice(0, 2), longCode: c })));
      if (slow) return new Promise((res, no) => opts.signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
      if (gate) await gate;
      if (user && (b.username !== user || b.apiKey !== key)) return r(403, null);
      if (status) return r(status, null);
      if (picky && (b.preferredVariants || b.motherTongue)) return r(400, null);
      return r(200, { language: { code: 'fr', detectedLanguage: { code: 'fr-CA' } }, matches: [
        { offset: 0, length: 7, message: 'Faute de frappe possible.', shortMessage: 'Faute de frappe', replacements: ['Bonjour', 'Bonsoir', 'Bon jour', 'Bonjours', 'Bonheur', 'Donjon', 'Bourbon'].map((value) => ({ value })), rule: { id: 'X_SPELL', issueType: 'misspelling' } },
        { offset: 8, length: 5, message: 'Mot répété.', replacements: [{ value: 'le' }], rule: { id: 'X_REPEAT', issueType: 'grammar' } },
        { offset: 13, length: 2, message: 'Espace en trop.', replacements: [{ value: ',' }], rule: { id: 'X_SPACE', issueType: 'whitespace' } },
        { offset: 90, length: 4, message: 'Au-delà du texte' }, { offset: -1, length: 2, message: 'Avant le texte' }, { offset: 3, length: 0, message: 'Vide' },
      ] });
    };
    const make = (env, o) => createSpellcheck({ env: { SPELLCHECK_URL: 'http://lt.test/gr/v2/check', ...env }, HttpError: Refus, get: fake(o), wait: 80, log: (level, ev, x) => logged.push([ev, x]) });
    const checks = () => asked.filter((a) => a.where === '/gr/v2/check');
    const warned = [], offs = [createSpellcheck({ env: {}, HttpError: Refus }), ...['ftp://lt.test', 'pas une adresse'].map((u) => createSpellcheck({ env: { SPELLCHECK_URL: u }, HttpError: Refus, log: (...a) => warned.push(a) }))];
    ok(offs.every((s) => s.off) && warned.length === 2 && warned.every((w) => w[1] === 'correcteur.adresse'), 'correcteur : fermé sans SPELLCHECK_URL, ou avec une adresse qui n’est pas http(s) (et c’est dit)', warned);

    // Ce qu'il trouve, réduit à ce que la page montre ; la langue de la personne et ses variantes, celles que LanguageTool connaît.
    let sp = make({}, {});
    let got = await sp.check({ text: TEXT, mother: 'fr', variant: 'fr-CA,en-CA,de-DE,xx-YY,en-US' });
    const first = checks()[0];
    ok(got.found.length === 3 && got.found.map((f) => f.kind).join() === 'spell,grammar,style' && got.found[0].fix.length === 6 && got.found[0].fix[0] === 'Bonjour'
      && got.found[0].short === 'Faute de frappe' && got.found[1].at === 8 && got.found[1].n === 5 && got.lang === 'fr-CA',
      'correcteur : ses fautes en trois sortes (orthographe, grammaire, style), six remplacements au plus, rien hors du texte ; la langue reconnue', got);
    ok(first?.b.text === TEXT && first.b.language === 'auto' && first.b.motherTongue === 'fr' && first.b.preferredVariants === 'fr-CA,en-CA,de-DE' && !first.b.username
      && /x-www-form-urlencoded/.test(first.type) && new URL('http://lt.test/gr/v2/check').pathname === first.where,
      '… la demande : le texte, la langue reconnue d’elle-même, la langue de la personne, une variante par langue et seulement celles qu’il connaît', first);
    await sp.check({ text: TEXT, variant: 'fr-CA' });
    ok(asked.filter((a) => a.where === '/gr/v2/languages').length === 1 && !checks()[1].b.motherTongue, '… ses langues ne sont demandées qu’une fois', asked.map((a) => a.where));
    asked.length = 0;
    await make({}, { blind: true }).check({ text: TEXT, variant: 'fr-CA,xx-YY' });
    await make({}, {}).check({ text: TEXT, lang: 'en-CA', variant: 'fr-CA' });
    ok(checks()[0].b.preferredVariants === 'fr-CA,xx-YY' && checks()[1].b.language === 'en-CA' && !checks()[1].b.preferredVariants && asked.filter((a) => a.where === '/gr/v2/languages').length === 1,
      '… sans la liste de ses langues, les variantes passent telles quelles ; une langue choisie n’en a pas besoin', asked);

    // Son compte ; une variante qu'il refuse ; ses refus, en phrases qu'on peut montrer.
    asked.length = 0;
    got = await make({ SPELLCHECK_USER: 'moi', SPELLCHECK_KEY: 'k1' }, { user: 'moi', key: 'k1' }).check({ text: TEXT });
    const half = await make({ SPELLCHECK_USER: 'moi' }, {}).check({ text: TEXT });
    ok(got.found.length === 3 && checks()[0].b.username === 'moi' && checks()[0].b.apiKey === 'k1' && half.found.length === 3 && !checks()[1].b.username,
      'correcteur : son compte (SPELLCHECK_USER et SPELLCHECK_KEY) accompagne chaque demande ; l’un sans l’autre, rien', checks().map((c) => c.b));
    asked.length = 0;
    got = await make({}, { picky: true }).check({ text: TEXT, mother: 'fr', variant: 'fr-CA' });
    ok(got.found.length === 3 && checks().length === 2 && !checks()[1].b.preferredVariants && !checks()[1].b.motherTongue, '… une variante ou une langue qu’il refuse : on redemande sans elles', checks().map((c) => c.b));
    const refusal = async (o) => { try { await make({}, o).check({ text: TEXT }); return 'rien'; } catch (e) { return `${e.status} ${e.message}`; } };
    const said = [await refusal({ status: 401 }), await refusal({ status: 413 }), await refusal({ status: 429 }), await refusal({ status: 500 }), await refusal({ slow: true }), await refusal({ down: true }), await refusal({ user: 'x', key: 'y' })];
    ok(said[0] === '502 Le correcteur refuse le compte de Harfang (SPELLCHECK_USER, SPELLCHECK_KEY)' && said[1] === '413 Ce texte est trop long pour le correcteur' && said[2] === '503 Le correcteur est occupé : réessayez dans un moment'
      && said[3] === '502 Le correcteur a répondu 500' && said[4] === '504 Le correcteur ne répond pas' && said[5] === '502 Le correcteur est injoignable' && said[6].startsWith('502 Le correcteur refuse')
      && logged.some(([ev, x]) => ev === 'correcteur.injoignable' && x.raison === 'ECONNREFUSED') && logged.some(([ev, x]) => ev === 'correcteur.refus' && x.statut === 429),
      'correcteur : ses refus se disent (compte refusé, trop long, occupé, une autre erreur, trop lent, injoignable)', said);

    // L'adresse de la page : ce qu'elle accepte ; deux vérifications à la fois par personne, six en tout ; rien du texte au journal.
    const readJson = async (req) => req.body, json = (res, s, o) => Object.assign(res, { s, o });
    const ask = (s, who, body, p = '/api/orthographe', method = 'POST') => s.serve({ method, body }, {}, p, who, { readJson, json }).then((r) => `${r.s}`, (e) => `${e.status} ${e.message}`);
    const shut = await ask(offs[0], 'a', { text: TEXT });
    sp = make({}, {});
    const wrong = [await ask(sp, 'a', { text: TEXT }, '/api/orthographe/x'), await ask(sp, 'a', { text: TEXT }, '/api/orthographe', 'GET'), await ask(sp, 'a', {}), await ask(sp, 'a', { text: '   ' }), await ask(sp, 'a', { text: 'x'.repeat(20001) })];
    ok(shut === '404 Aucun correcteur n’est configuré' && wrong.join('|') === '404 Introuvable|404 Introuvable|400 Requête invalide|400 Requête invalide|413 Ce texte est trop long pour le correcteur',
      '… sans correcteur, 404 ; seulement POST /api/orthographe, avec un texte, de 20 000 caractères au plus', { shut, wrong });
    let open;
    const gate = new Promise((r) => { open = r; });
    logged.length = 0;
    sp = make({}, { gate });
    const runs = [ask(sp, 'a', { text: TEXT }), ask(sp, 'a', { text: TEXT })];
    const third = await ask(sp, 'a', { text: TEXT });
    runs.push(ask(sp, 'b', { text: TEXT }), ask(sp, 'b', { text: TEXT }), ask(sp, 'c', { text: TEXT }), ask(sp, 'd', { text: TEXT }));
    const seventh = await ask(sp, 'e', { text: TEXT });
    open();
    const done = await Promise.all(runs), after = await ask(sp, 'a', { text: TEXT });
    ok(third === '429 Une vérification est déjà en cours' && seventh === '503 Le correcteur est occupé : réessayez dans un moment' && done.every((x) => x === '200') && after === '200',
      '… deux vérifications à la fois par personne, six en tout ; ensuite, la place se libère', { third, seventh, done, after });
    const notes = logged.filter(([ev]) => ev === 'correcteur');
    ok(notes.length === 7 && notes.every(([, x]) => x.caracteres === TEXT.length && x.trouvees === 3 && x.langue === 'fr-CA' && Number.isFinite(x.ms)) && !JSON.stringify(logged).includes('Bonjuor'),
      '… le journal dit combien de caractères, de fautes, la langue et le temps ; jamais le texte', notes);
  }

  // ===================================================================================================
  // Faire le ménage (lib/menage.js) : garder le plus récent, ou les derniers jours ; tout ranger ; une fois ; Annuler
  // ===================================================================================================
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-menage-')), said = [], log = (level, event, fields) => said.push({ level, event, ...fields });
    class Refus extends Error { constructor(s, m) { super(m); this.status = s; } }
    const sw = createSweeps({ dataDir: dir, log, HttpError: Refus }), K = 'local:1:a';
    const DAY = 86400e3, now = Date.now(), at = (d) => new Date(now - d * DAY).toISOString();
    // Un petit serveur JMAP : des dossiers, des messages, et ce qu'on lui demande.
    const boxes = [{ id: 'in', role: 'inbox' }, { id: 'tr', role: 'trash' }, { id: 'ar', role: 'archive' }, { id: 'pr', role: null }];
    let mail = [], asked = [];
    const msg = (id, from, d, box = 'in', kw = {}) => ({ id, from: [{ email: from }], receivedAt: at(d), keywords: kw, mailboxIds: { [box]: true } });
    const call = async (calls) => {
      asked.push(calls.map((c) => c[0]).join());
      const out = [], found = {};
      for (const [name, a, tag] of calls) {
        if (name === 'Mailbox/get') out.push([name, { list: boxes }, tag]);
        else if (name === 'Email/query') {
          const [inBox, from] = a.filter.conditions;
          found[tag] = mail.filter((m) => m.mailboxIds[inBox.inMailbox] && m.from[0].email.toLowerCase().includes(from.from.toLowerCase())).sort((x, y) => (x.receivedAt < y.receivedAt ? 1 : -1)).map((m) => m.id);
          out.push([name, { ids: found[tag] }, tag]);
        } else if (name === 'Email/get') out.push([name, { list: found[a['#ids'].resultOf].map((id) => structuredClone(mail.find((m) => m.id === id))) }, tag]);
        else if (name === 'Email/set') {
          for (const [id, p] of Object.entries(a.update)) Object.assign(mail.find((m) => m.id === id), p);
          out.push([name, { updated: Object.fromEntries(Object.keys(a.update).map((id) => [id, null])) }, tag]);
        }
      }
      return out;
    };
    const tools = { call, accountId: 'a1', who: 'essai' };
    const where = () => Object.fromEntries(mail.map((m) => [m.id, Object.keys(m.mailboxIds).join()]));
    // Ce que la page envoie est vérifié : une adresse, un dossier, une destination ailleurs, une façon de faire connue.
    let r = sw.save(K, [
      { from: 'Promo@Boutique.test', name: 'Boutique', box: 'in', keep: 'latest', to: 'trash' },
      { from: 'promo@boutique.test', box: 'in', keep: 'all', to: 'ar' }, // en double : le premier l'emporte
      { from: 'pas une adresse', box: 'in', keep: 'latest', to: 'trash' }, { from: 'a@b.test', box: 'in', keep: 'latest', to: 'in' },
      { from: 'a@b.test', box: 'in', keep: 'tout', to: 'trash' }, { from: 'journal@nouvelles.test', box: 'in', keep: 'days', days: 12, to: 'archive' },
    ], 0);
    ok(r.rev === 1 && r.list.length === 2 && r.list[0].from === 'promo@boutique.test' && r.list[0].keep === 'latest' && r.list[1].days === 10 && sw.count(K) === 2,
      'ménage : seul ce qui a du sens est gardé (une adresse, un dossier, une destination ailleurs) ; en double, le premier ; un nombre de jours inconnu devient 10', r);
    let refused = null;
    try { sw.save(K, [], 0); } catch (e) { refused = e.status; }
    ok(refused === 409 && sw.count(K) === 2, '… enregistré ailleurs entre-temps : refusé, rien n’est perdu', refused);
    // Le plus récent reste ; le reste va à la corbeille, sauf ce qui est marqué d'un indicateur ; seule l'adresse exacte compte.
    mail = [msg('p1', 'promo@boutique.test', 0.1), msg('p2', 'promo@boutique.test', 2), msg('p3', 'promo@boutique.test', 5, 'in', { $flagged: true }), msg('p4', 'PROMO@boutique.test', 9),
      msg('x1', 'nopromo@boutique.test', 3), msg('j1', 'journal@nouvelles.test', 1), msg('j2', 'journal@nouvelles.test', 9), msg('j3', 'journal@nouvelles.test', 30)];
    let out = await sw.run(K, tools, { force: true });
    const w = where();
    ok(out.changed === 3 && w.p1 === 'in' && w.p2 === 'tr' && w.p3 === 'in' && w.p4 === 'tr' && w.x1 === 'in' && w.j1 === 'in' && w.j2 === 'in' && w.j3 === 'ar' && out.undo.p2?.mailboxIds?.in === true,
      'ménage : le plus récent reste, le reste à la corbeille (un message marqué reste, une autre adresse aussi) ; plus vieux que dix jours, aux archives', { out, w });
    // Pas plus d'une fois par minute, sans qu'on le demande.
    asked = [];
    mail.push(msg('p5', 'promo@boutique.test', 0));
    out = await sw.run(K, tools);
    ok(out.changed === 0 && asked.length === 0 && where().p1 === 'in', '… pas plus d’une fois par minute, sauf demandé', { out, asked });
    out = await sw.run(K, tools, { force: true });
    ok(out.changed === 1 && where().p1 === 'tr' && where().p5 === 'in', '… le plus récent change : l’ancien part à son tour', out);
    // Annuler : chaque message retourne dans ses dossiers d'avant.
    const back = out.undo;
    for (const [id, p] of Object.entries(back)) Object.assign(mail.find((m) => m.id === id), p);
    ok(where().p1 === 'in', '… « Annuler » remet chaque message où il était', where());
    // Une fois, sans rien garder : tout ce que l'expéditeur a dans ce dossier, vers un dossier de la personne.
    out = await sw.run(K, tools, { once: { from: 'nopromo@boutique.test', box: 'in', to: 'pr' } });
    ok(out.changed === 1 && where().x1 === 'pr' && sw.count(K) === 2, 'ménage fait une fois : tout ce que l’expéditeur a dans ce dossier, sans rien garder', out);
    let bad = null;
    try { await sw.run(K, tools, { once: { from: 'nopromo@boutique.test', box: 'in', to: 'in' } }); } catch (e) { bad = e.status; }
    ok(bad === 400, '… vers le même dossier : refusé', bad);
    // Un dossier disparu : ce ménage attend, sans rien toucher.
    sw.save(K, [{ from: 'promo@boutique.test', box: 'disparu', keep: 'all', to: 'trash' }], 1);
    asked = [];
    out = await sw.run(K, tools, { force: true });
    ok(out.changed === 0 && asked.join('|') === 'Mailbox/get', '… un dossier disparu : rien n’est touché', asked);
    // Abîmé : dit, et rien ne se fait ; retiré avec le compte.
    const file = path.join(dir, 'menage', fs.readdirSync(path.join(dir, 'menage'))[0]);
    fs.writeFileSync(file, '{abîmé');
    let broken = null;
    try { await sw.run(K, tools, { force: true }); } catch (e) { broken = e.status; }
    ok(broken === 500 && sw.count(K) === 0 && said.some((x) => x.event === 'menage.illisible'), 'ménage : un fichier abîmé se dit, et rien ne se fait', broken);
    sw.forget(K);
    ok(!fs.existsSync(file) && sw.get(K).list.length === 0, '… retiré avec le compte');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // ===================================================================================================
  // Copie des sauvegardes ailleurs (lib/backup.js) : un dossier ou un serveur WebDAV, chiffrée ou non
  // ===================================================================================================
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-copie-')), said = [], log = (level, event, fields) => said.push({ level, event, ...fields });
    const PHRASE = 'une phrase de passe assez longue', DAY = '2026-12-05', NAME = 'harfang-' + DAY, PREF = 'a'.repeat(64) + '.json', AG = path.join('agendas', 'c'.repeat(64), 'liste-des-agendas.json');
    const dataDir = (n) => { const d = path.join(root, n); fs.mkdirSync(path.join(d, 'prefs'), { recursive: true }); fs.mkdirSync(path.join(d, path.dirname(AG)), { recursive: true }); fs.writeFileSync(path.join(d, 'prefs', PREF), JSON.stringify({ signature: 'Léa Tremblay' })); fs.writeFileSync(path.join(d, AG), '[]'); return d; };
    const spot = (n) => { const d = path.join(root, n); fs.mkdirSync(d); return d; };
    // Ce que contient une copie : ouverte avec « tar », comme le ferait l'administrateur.
    const opened = (file) => { const out = fs.mkdtempSync(path.join(root, 'ouverte-')); fs.writeFileSync(path.join(out, 'c.tar.gz'), file); execFileSync('tar', ['-xzf', path.join(out, 'c.tar.gz'), '-C', out]); const at = (rel) => { try { return fs.readFileSync(path.join(out, NAME, rel), 'utf8'); } catch { return null; } }; return { pref: at(path.join('prefs', PREF)), ag: at(AG) }; };
    const days = (dir) => fs.readdirSync(dir).filter((f) => /^harfang-\d{4}-\d{2}-\d{2}\.tar\.gz(\.enc)?$/.test(f)).sort();
    // 1. Un dossier, réglé dans l'environnement : l'archive s'ouvre avec tar ; ailleurs, on garde quatorze jours et huit dimanches.
    let there = spot('ailleurs');
    const ago = (n) => { const d = new Date(DAY + 'T12:00:00'); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    for (let n = 1; n <= 60; n++) fs.writeFileSync(path.join(there, `harfang-${ago(n)}.tar.gz`), 'vieille');
    fs.writeFileSync(path.join(there, 'notes.txt'), 'à moi'); fs.writeFileSync(path.join(there, 'harfang-2026-01-01.tar.gz.bak'), 'à moi');
    let b = createBackup({ dataDir: dataDir('d1'), store: null, log, env: { BACKUP_COPY: there } });
    b.run(DAY);
    let st = await b.copy();
    const left = days(there), olds = left.filter((f) => f !== NAME + '.tar.gz').map((f) => f.slice(8, 18)), sunday = (d) => new Date(d + 'T12:00:00').getDay() === 0;
    const got = opened(fs.readFileSync(path.join(there, NAME + '.tar.gz')));
    ok(st.day === DAY && !st.error && st.kind === 'dossier' && st.where === there && !st.encrypted && got.pref?.includes('Léa Tremblay') && got.ag === '[]'
      && (fs.statSync(path.join(there, NAME + '.tar.gz')).mode & 0o777) === 0o600 && said.some((x) => x.event === 'sauvegarde.copiee' && x.vers === 'dossier'),
    'copie ailleurs : dans un dossier, une archive .tar.gz que « tar » ouvre (les chemins longs compris)', { st, got });
    const recentSundays = [DAY, ...Array.from({ length: 13 }, (_, i) => ago(i + 1))].filter(sunday).length, older = olds.filter((d) => d < ago(13));
    ok(olds.length === 13 + older.length && older.every(sunday) && older.length === 8 - recentSundays
      && [1, 2, 13].every((n) => left.includes(`harfang-${ago(n)}.tar.gz`)) && fs.existsSync(path.join(there, 'notes.txt')) && fs.existsSync(path.join(there, 'harfang-2026-01-01.tar.gz.bak'))
      && !fs.readdirSync(there).some((f) => f.endsWith('.tmp') || f.startsWith('.harfang')),
    'copie ailleurs : quatorze jours et huit dimanches y restent ; ce qui n’est pas à Harfang n’est pas touché', left);
    // 2. Chiffrée d'une phrase de passe : « openssl enc -d » l'ouvre ; la même journée en clair est remplacée.
    there = spot('chiffree');
    fs.writeFileSync(path.join(there, NAME + '.tar.gz'), 'en clair');
    b = createBackup({ dataDir: dataDir('d2'), store: null, log, env: { BACKUP_COPY: there, BACKUP_PASSPHRASE: PHRASE } });
    b.run(DAY);
    st = await b.copy();
    const enc = fs.readFileSync(path.join(there, NAME + '.tar.gz.enc'));
    let viaSsl = 'absent';
    if (spawnSync('openssl', ['version']).status === 0) {
      fs.writeFileSync(path.join(root, 'c.enc'), enc);
      const r = spawnSync('openssl', ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '600000', '-md', 'sha256', '-in', path.join(root, 'c.enc'), '-out', path.join(root, 'c.tar.gz'), '-pass', 'pass:' + PHRASE]);
      viaSsl = r.status === 0 && opened(fs.readFileSync(path.join(root, 'c.tar.gz'))).pref?.includes('Léa Tremblay');
    }
    ok(st.encrypted && enc.subarray(0, 8).toString() === 'Salted__' && opened(await decrypt(enc, PHRASE)).pref?.includes('Léa Tremblay') && viaSsl !== false
      && !fs.existsSync(path.join(there, NAME + '.tar.gz')) && await decrypt(enc, 'une autre phrase de passe').then(() => false, () => true),
    'copie ailleurs : chiffrée, elle s’ouvre avec la phrase de passe (et « openssl enc -d ») ; la même journée en clair est remplacée', { st, viaSsl });
    // 3. Ce qui ne va pas : un dossier absent (le montage manque), un chemin relatif, le dossier de données lui-même.
    said.length = 0;
    b = createBackup({ dataDir: dataDir('d3'), store: null, log, env: { BACKUP_COPY: path.join(root, 'pas-monte') } });
    b.run(DAY);
    st = await b.copy();
    ok(st.error === 'dossier introuvable dans le conteneur' && st.failed === DAY && !fs.existsSync(path.join(root, 'pas-monte')) && said.some((x) => x.event === 'sauvegarde.copie-echec' && x.level === 'warn'),
      'copie ailleurs : un dossier absent n’est pas créé ; l’échec est dit (avertissement)', { st, said });
    b = createBackup({ dataDir: dataDir('d4'), store: null, log, env: { BACKUP_COPY: 'copies/relatif' } }); b.run(DAY);
    const relative = (await b.copy()).error;
    b = createBackup({ dataDir: dataDir('d5'), store: null, log, env: { BACKUP_COPY: path.join(root, 'd5', 'sauvegardes', 'copies') } }); b.run(DAY);
    ok(relative === 'Donnez le chemin en entier : il commence par /.' && (await b.copy()).error === 'Choisissez un dossier hors du dossier de données : la copie disparaîtrait avec lui.',
      'copie ailleurs : un chemin relatif, ou dans le dossier de données, est refusé');
    // 4. Réglée par l'administrateur : le mot de passe et la phrase sont chiffrés dans la base et ne reviennent jamais à la page ;
    // la clé du serveur changée, on ne copie pas en clair à la place.
    const settings = new Map(), store = { getSetting: (k, d) => (settings.has(k) ? JSON.parse(settings.get(k)) : d), setSetting: (k, v) => settings.set(k, JSON.stringify(v)), userCount: () => 1, backupTo: (p) => fs.writeFileSync(p, 'la base') };
    there = spot('admin');
    b = createBackup({ dataDir: dataDir('d6'), store, log, key: Buffer.alloc(32, 3), env: {} });
    b.run(DAY);
    const short = await b.setCopy({ to: there, passphrase: 'trop court' }).then(() => '', (e) => e.message);
    const info = await b.setCopy({ to: there, passphrase: PHRASE });
    st = await b.copy();
    ok(short === 'La phrase de passe doit avoir au moins 12 caractères.' && info.set && info.editable && info.encrypted && !settings.get('backupCopy').includes(PHRASE)
      && !JSON.stringify(info).includes(PHRASE) && st.encrypted && fs.existsSync(path.join(there, NAME + '.tar.gz.enc')),
    'copie ailleurs : réglée par l’administrateur, la phrase de passe est chiffrée dans la base et ne revient pas à la page', { short, info, st });
    const kept = await b.setCopy({ to: there, user: '' });
    await b.copy();
    const other = createBackup({ dataDir: path.join(root, 'd6'), store, log, key: Buffer.alloc(32, 4), env: {} });
    fs.rmSync(path.join(there, NAME + '.tar.gz.enc'));
    st = await other.copy();
    ok(kept.encrypted && other.copyInfo().broken && st.error === 'réglage à refaire (clé du serveur changée)' && days(there).length === 0,
      'copie ailleurs : un champ secret laissé vide garde sa valeur ; la clé du serveur changée, rien ne part en clair', { kept, st });
    const none = await b.setCopy({ to: '' });
    ok(!none.set && settings.get('backupCopy') === 'null' && await b.setCopy({ to: 'https://moi:secret@nas.exemple.test/dav' }).then(() => '', (e) => e.message) === 'Le nom et le mot de passe vont dans leurs propres champs, pas dans l’adresse.'
      && await createBackup({ dataDir: path.join(root, 'd6'), store, log, key: Buffer.alloc(32, 3), env: { BACKUP_COPY: there } }).setCopy({ to: '/ailleurs' }).then(() => '', (e) => e.message) === 'La copie est réglée par l’environnement (BACKUP_COPY).',
    'copie ailleurs : « Ne plus copier » ; pas d’identifiants dans l’adresse ; réglée par l’environnement, on n’y touche pas d’ici');
    // 5. Un serveur WebDAV : déposée sous un nom provisoire puis renommée ; un fichier d'essai qui ne reste pas ; mauvais mot de passe.
    const files = new Map(), asked = [], OK = 'Basic ' + Buffer.from('moi:secret').toString('base64');
    const dav = http.createServer((q, r) => {
      const body = []; q.on('data', (d) => body.push(d)); q.on('end', () => {
        const u = new URL(q.url, 'http://x'), name = decodeURIComponent(u.pathname.replace(/^\/dav\/Harfang\/?/, ''));
        asked.push(`${q.method} ${name}`);
        if (q.headers.authorization !== OK) { r.writeHead(401); return r.end(); }
        if (!u.pathname.startsWith('/dav/Harfang/')) { r.writeHead(404); return r.end(); }
        if (q.method === 'PROPFIND') { r.writeHead(207, { 'Content-Type': 'application/xml' }); return r.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/Harfang/</d:href></d:response>${(q.headers.depth === '1' ? [...files.keys()] : []).map((f) => `<d:response><d:href>/dav/Harfang/${encodeURIComponent(f)}</d:href></d:response>`).join('')}</d:multistatus>`); }
        if (q.method === 'PUT') { files.set(name, Buffer.concat(body)); r.writeHead(201); return r.end(); }
        if (q.method === 'MOVE') { const to = decodeURIComponent(new URL(q.headers.destination).pathname.replace(/^\/dav\/Harfang\//, '')); files.set(to, files.get(name)); files.delete(name); r.writeHead(201); return r.end(); }
        if (q.method === 'DELETE') { r.writeHead(files.delete(name) ? 204 : 404); return r.end(); }
        r.writeHead(405); r.end();
      });
    });
    await new Promise((go) => dav.listen(0, '127.0.0.1', go));
    const URL_DAV = `http://127.0.0.1:${dav.address().port}/dav/Harfang`;
    files.set(NAME + '.tar.gz.enc', Buffer.from('la même journée, chiffrée'));
    b = createBackup({ dataDir: dataDir('d7'), store: null, log, env: { BACKUP_COPY: URL_DAV, BACKUP_COPY_USER: 'moi', BACKUP_COPY_PASSWORD: 'secret' } });
    b.run(DAY);
    st = await b.copy();
    ok(!st.error && st.kind === 'webdav' && st.where === `127.0.0.1:${dav.address().port}/dav/Harfang` && opened(files.get(NAME + '.tar.gz')).pref?.includes('Léa Tremblay')
      && [...files.keys()].join() === NAME + '.tar.gz' && asked.includes(`PUT .${NAME}.tar.gz.tmp`) && asked.includes(`MOVE .${NAME}.tar.gz.tmp`) && asked.includes('DELETE .harfang-essai'),
    'copie ailleurs : sur un serveur WebDAV, déposée puis renommée ; l’essai et l’autre forme du jour ne restent pas', { st, files: [...files.keys()], asked });
    b = createBackup({ dataDir: dataDir('d8'), store: null, log, env: { BACKUP_COPY: URL_DAV, BACKUP_COPY_USER: 'moi', BACKUP_COPY_PASSWORD: 'pas-le-bon' } });
    b.run(DAY);
    st = await b.copy();
    ok(st.error === 'identifiants refusés' && b.copyInfo().hasPassword && !JSON.stringify(b.copyInfo()).includes('pas-le-bon'), 'copie ailleurs : un mot de passe WebDAV refusé est dit, et ne revient jamais à la page', st);
    dav.close();
    fs.rmSync(root, { recursive: true, force: true });
  }

  // ===================================================================================================
  // Courriels piégés : aucune lecture de texte ne s'emballe
  // ===================================================================================================
  const L = (s) => Buffer.from(s, 'latin1');
  ok(decodeTransfer(L('Bonjour =C3=A0 tous=20\r\nla suite  \t\r\nsur une =\r\nseule ligne = \t\r\n, voil=C3=A0.'), 'quoted-printable').toString('utf8') === 'Bonjour à tous \r\nla suite\r\nsur une seule ligne , voilà.', 'texte « quoted-printable » : coupures, espaces de fin, accents');
  for (const [label, text] of [['espaces', ' '.repeat(2e6) + 'x'], ['signes égal', '='.repeat(2e6)], ['égal et espaces', ('=' + ' '.repeat(60)).repeat(30000)]]) {
    const ms = await took(() => decodeTransfer(L(text), 'quoted-printable'));
    ok(ms < 600, `… deux millions d'octets fabriqués (${label}) se lisent vite`, ms + ' ms');
  }
  const names = (line) => Object.fromEntries(rawNames(line));
  ok(JSON.stringify(names('"Doe, John" <j@d.e>, Été <e@t.e>, "nom <pas@la.sienne>" <vraie@x.y>, "A \\"B\\"" <a@b>, c@d.e')) === JSON.stringify({ 'j@d.e': 'Doe, John', 'e@t.e': 'Été', 'vraie@x.y': 'nom <pas@la.sienne>', 'a@b': 'A "B"' }), 'noms d’un en-tête : guillemets, virgules, adresse dans un nom', names('"Doe, John" <j@d.e>, "nom <pas@la.sienne>" <vraie@x.y>'));
  for (const [label, line] of [['espaces', '\xe9' + ' '.repeat(2e5)], ['guillemets', '"'.repeat(2e5)], ['barres', '"' + '\\"'.repeat(1e5)], ['chevrons', '<'.repeat(2e5)], ['adresses', 'x <a@b>,'.repeat(25000)]]) {
    const ms = await took(() => rawNames(line));
    ok(ms < 400, `… un en-tête fabriqué (${label}) se lit vite`, ms + ' ms');
  }
  ok(await took(() => { for (const s of ['<', '<!--', '<style ', '&#', ' ']) fromHtml(s.repeat(2e5)); excerpt(' '.repeat(1e6), 600); }) < 400, '… le début d’un message, pour une notification, aussi');
  ok(await took(() => { icsToJs('BEGIN:VEVENT\r\nDTSTART:20261210T000000Z\r\n' + 'BEGIN:VALARM\r\nTRIGGER:-PT5M\r\nEND:VALARM\r\n'.repeat(20000) + 'END:VEVENT', 'i', 'c'); for (const s of ['(', '()', ';', 'dmarc=']) authOf([s.repeat(2e5)]); inviteOf('BEGIN:VEVENT\r\n'.repeat(5e4)); pieces('a'.repeat(2e5), ['aa', 'aaa']); }) < 900, '… un agenda, une invitation, un en-tête d’authentification ou un texte fabriqués aussi');
  // ---------- l'agenda : répétitions, exceptions, invitations ----------
  {
    const D = (x) => Date.parse(x + (x.length > 10 ? '' : 'T00:00:00') + 'Z'), ev = (o) => ({ id: 'e', start: '2026-12-01T09:00:00', timeZone: 'America/Toronto', duration: 'PT1H', ...o });
    const dates = (o, a, b) => occurrences(ev(o), D(a), D(b)).map((x) => x.start.slice(0, 10)).join(), rule = (r) => ({ recurrenceRules: [r] });
    const cases = [
      ['chaque jour', rule({ frequency: 'daily' }), '2026-12-03', '2026-12-06', '2026-12-03,2026-12-04,2026-12-05'],
      ['tous les trois jours, trois fois', rule({ frequency: 'daily', interval: 3, count: 3 }), '2026-11-01', '2027-02-01', '2026-12-01,2026-12-04,2026-12-07'],
      ['mardi et jeudi', rule({ frequency: 'weekly', byDay: [{ day: 'tu' }, { day: 'th' }] }), '2026-12-01', '2026-12-12', '2026-12-01,2026-12-03,2026-12-08,2026-12-10'],
      ['une semaine sur deux, celle du lundi', rule({ frequency: 'weekly', interval: 2, byDay: [{ day: 'su' }, { day: 'tu' }], firstDayOfWeek: 'mo' }), '2026-12-01', '2026-12-31', '2026-12-01,2026-12-06,2026-12-15,2026-12-20,2026-12-29'],
      ['le 31 : les mois qui en ont un', { start: '2026-01-31T09:00:00', ...rule({ frequency: 'monthly', byMonthDay: [31] }) }, '2026-01-01', '2026-08-01', '2026-01-31,2026-03-31,2026-05-31,2026-07-31'],
      ['le deuxième mardi', { start: '2026-12-08T09:00:00', ...rule({ frequency: 'monthly', byDay: [{ day: 'tu', nthOfPeriod: 2 }] }) }, '2026-12-01', '2027-04-01', '2026-12-08,2027-01-12,2027-02-09,2027-03-09'],
      ['le dernier jour ouvrable', rule({ frequency: 'monthly', byDay: ['mo', 'tu', 'we', 'th', 'fr'].map((day) => ({ day })), bySetPosition: [-1] }), '2026-12-01', '2027-03-01', '2026-12-01,2026-12-31,2027-01-29,2027-02-26'],
      ['le 29 février', { start: '2024-02-29T09:00:00', ...rule({ frequency: 'yearly' }) }, '2024-01-01', '2033-01-01', '2024-02-29,2028-02-29,2032-02-29'],
      ['jusqu’au 15', rule({ frequency: 'weekly', until: '2026-12-15T23:59:59' }), '2026-11-01', '2027-02-01', '2026-12-01,2026-12-08,2026-12-15'],
      ['journées entières, à cheval', { showWithoutTime: true, timeZone: null, start: '2026-12-01T00:00:00', duration: 'P2D', ...rule({ frequency: 'weekly' }) }, '2026-12-09', '2026-12-10', '2026-12-08'],
    ];
    const wrong = cases.filter(([, o, a, b, want]) => dates(o, a, b) !== want).map(([label, o, a, b]) => [label, dates(o, a, b)]);
    ok(!wrong.length, 'répétitions : chaque jour, certains jours, le énième, le dernier, jusqu’à', JSON.stringify(wrong));
    const over = occurrences(ev({ ...rule({ frequency: 'weekly' }), recurrenceOverrides: { '2026-12-08T09:00:00': { excluded: true }, '2026-12-15T09:00:00': { start: '2026-12-16T14:00:00', title: 'Déplacé', 'locations/l1/name': 'Ailleurs' }, '2026-12-19T10:00:00': {} } }), D('2026-12-01'), D('2026-12-23'));
    ok(over.map((x) => x.start).join() === '2026-12-01T09:00:00,2026-12-16T14:00:00,2026-12-19T10:00:00,2026-12-22T09:00:00' && over[1].locations.l1.name === 'Ailleurs' && over[1].recurrenceId === '2026-12-15T09:00:00' && over[1].baseEventId === 'e', '… une date retirée, une déplacée, une ajoutée', JSON.stringify(over));
    const old = occurrences(ev({ start: '2001-01-01T09:00:00', ...rule({ frequency: 'daily' }) }), D('2027-03-12'), D('2027-03-17'));
    ok(old.length === 5 && old.every((x) => x.start.endsWith('T09:00:00')) && await took(() => { occurrences(ev({ start: '1990-01-01T09:00:00', ...rule({ frequency: 'daily' }) }), D('2027-03-12'), D('2027-03-17')); occurrences(ev(rule({ frequency: 'yearly', byMonth: ['2'], byMonthDay: [30] })), D('2026-01-01'), D('2030-01-01')); occurrences(ev(rule({ frequency: 'daily', byMonth: ['13'] })), D('2026-01-01'), D('2030-01-01')); }) < 600, '… une vieille série reste à la même heure, et une règle impossible ne coûte rien');
    ok(spread([ev({}), { ...ev(rule({ frequency: 'daily' })), recurrenceId: 'x' }], 0, 1).length === 2, '… ce que le serveur a déjà déplié ne l’est pas deux fois');
    const round = [['daily', '2026-12-01'], ['weekly', '2026-12-01', { days: ['mo', 'we'] }], ['biweekly', '2026-12-01'], ['monthly', '2026-12-12'], ['nth', '2026-12-08'], ['nth', '2026-12-29'], ['yearly', '2026-12-12']].filter(([c, day, o]) => { const r = ruleFrom(c, day + 'T09:00:00', o); return choiceOf(r) !== c || choiceOf(ruleOf(ruleText(r))) !== c; });
    ok(!round.length && choiceOf({ frequency: 'weekly', interval: 3 }) === 'keep' && choiceOf(null) === 'never', '… le choix du formulaire s’écrit et se relit', JSON.stringify(round));
    const until = ruleFrom('weekly', '2026-12-01T09:00:00', { end: { until: '2027-01-15' } });
    ok(ruleText(until, (l) => wallToUtc(l, { name: 'America/Toronto' })) === 'FREQ=WEEKLY;UNTIL=20270116T045959Z;BYDAY=TU' && ruleText(until, null, true) === 'FREQ=WEEKLY;UNTIL=20270115;BYDAY=TU', '… sa fin, en temps universel ou en simple date');
    const told = (name, list) => { const parts = { parts: zonesIn(zoneLines(name, D('2026-12-01'))).get(name).parts }; return list.filter((l) => wallToUtc(l, parts) !== wallToUtc(l, { name })); };
    ok(!told('America/Toronto', ['2026-01-15T12:00:00', '2026-07-15T12:00:00', '2027-03-14T12:00:00', '2028-11-05T12:00:00']).length && !told('Australia/Sydney', ['2026-01-15T12:00:00', '2026-07-15T12:00:00']).length && !zoneLines('Etc/UTC', 0).length, '… un fuseau décrit pour les autres dit la même heure');
    // Une série, en iCalendar : elle se relit telle qu'elle a été écrite, et ce qu'on ne gère pas reste.
    const series = { title: 'Cours', start: '2026-12-01T18:00:00', timeZone: 'America/Toronto', duration: 'PT1H', recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'weekly', byDay: [{ '@type': 'NDay', day: 'tu' }] }], recurrenceOverrides: { '2026-12-08T18:00:00': { excluded: true }, '2026-12-15T18:00:00': { title: 'Récital', start: '2026-12-15T19:30:00' } }, participants: { p1: { name: 'Léa', email: 'lea@x.test', roles: { attendee: true }, participationStatus: 'accepted' }, p2: { email: 'moi@x.test', roles: { owner: true, attendee: true }, participationStatus: 'accepted' } } };
    const one = jsToIcs(series).text, back = icsToJs(one, 'i', 'c')[0], flat = one.replace(/\r\n[ \t]/g, '');
    ok(/DTSTART;TZID=America\/Toronto:20261201T180000/.test(flat) && /EXDATE;TZID=America\/Toronto:20261208T180000/.test(flat) && /RECURRENCE-ID;TZID=America\/Toronto:20261215T180000/.test(flat) && (flat.match(/SCHEDULE-AGENT=CLIENT/g) || []).length === 6 && back.start === series.start && back.recurrenceRules[0].byDay[0].day === 'tu' && back.recurrenceOverrides['2026-12-08T18:00:00'].excluded && back.recurrenceOverrides['2026-12-15T18:00:00'].title === 'Récital', 'une série CalDAV s’écrit et se relit : fuseau, dates retirées, dates changées, invités', flat);
    const kept = one.replace('SUMMARY:Cours', 'SUMMARY:Cours\r\nCATEGORIES:École\r\nSEQUENCE:4'), noted = jsToIcs({ ...icsToJs(kept, 'i', 'c')[0], participants: { ...back.participants, p1: { ...back.participants.p1, participationStatus: 'declined' } } }, kept).text, moved = jsToIcs({ ...icsToJs(kept, 'i', 'c')[0], title: 'Cours de chant' }, kept).text;
    ok(/SEQUENCE:4/.test(noted) && /PARTSTAT=DECLINED/.test(noted) && /CATEGORIES:École/.test(noted) && /SEQUENCE:5/.test(moved) && /SUMMARY:Cours de chant/.test(moved) && /SUMMARY:Récital/.test(moved), '… noter une réponse n’en fait pas une nouvelle version ; changer le titre, oui, et l’exception garde le sien', moved);
    const strange = jsToIcs({ ...icsToJs(kept.replace(/RRULE:.*\r\n/, 'RRULE:FREQ=HOURLY;BYHOUR=9\r\n'), 'i', 'c')[0], title: 'X' }, kept.replace(/RRULE:.*\r\n/, 'RRULE:FREQ=HOURLY;BYHOUR=9\r\n')).text;
    ok(/RRULE:FREQ=HOURLY;BYHOUR=9/.test(strange), '… une répétition que Harfang ne lit pas est gardée telle quelle', strange.slice(0, 600));
    const days = jsToIcs({ title: 'Congé', start: '2026-12-24T00:00:00', showWithoutTime: true, timeZone: null, duration: 'P2D', recurrenceRules: [ruleFrom('yearly', '2026-12-24T00:00:00', { end: { until: '2030-01-01' } })], recurrenceOverrides: { '2027-12-24T00:00:00': { excluded: true } } }).text;
    ok(/DTSTART;VALUE=DATE:20261224/.test(days) && /UNTIL=20300101\r/.test(days) && /EXDATE;VALUE=DATE:20271224/.test(days), '… des journées entières aussi', days);
    // L'invitation elle-même : à plusieurs, sans nos rappels, avec la réunion.
    const ics = inviteIcs({ ...series, uid: 'u1', alerts: { a: { trigger: { offset: '-PT15M' } } }, virtualLocations: { v: { uri: 'https://meet.jit.si/salle' } } }, { people: { p0: { name: 'Moi', email: 'moi@x.test', roles: { owner: true, attendee: true }, participationStatus: 'accepted' }, p1: { name: 'Léa', email: 'lea@x.test', roles: { attendee: true }, participationStatus: 'needs-action' } } }).replace(/\r\n[ \t]/g, '');
    ok(/METHOD:REQUEST/.test(ics) && /ORGANIZER;CN="Moi":mailto:moi@x\.test/.test(ics) && /ATTENDEE;CN="Léa";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:lea@x\.test/.test(ics) && !/VALARM|SCHEDULE-AGENT/.test(ics) && /meet\.jit\.si/.test(ics) && /STATUS:CONFIRMED/.test(ics), 'une invitation : organisateur, invités, lien de réunion, aucun rappel', ics);
    const mime = replyMime({ from: { name: 'Moi', email: 'moi@x.test' }, to: [{ name: 'Léa', email: 'lea@x.test' }, { email: 'max@x.test' }], subject: 'Invitation : Été', text: 'Bonjour', ics, method: 'REQUEST' });
    ok(/^To: =\?UTF-8\?B\?[^?]+\?= <lea@x\.test>,\r\n max@x\.test\r$/m.test(mime) && /text\/calendar; charset=utf-8; method=REQUEST/.test(mime), '… un seul courriel, à tous', mime.slice(0, 400));
    ok(meetingIn('Voir <https://teams.microsoft.com/l/meetup-join/19%3a/0?x=1>.')?.name === 'Teams' && meetingIn('https://can01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fus02web.zoom.us%2Fj%2F1&data=x')?.host === 'us02web.zoom.us' && meetingIn('https://zoom.us.mechant.test/j/1 https://zoom.us@mechant.test/j/1 http://zoom.us/j/1 https://exemple.test/') === null && meetingOf({ virtualLocations: { v: { uri: 'https://conf.x.test/a' } } })?.url === 'https://conf.x.test/a' && await took(() => meetingIn('https://'.repeat(1e5))) < 400, 'le lien d’une réunion se reconnaît, ses imitations non');
  }
  // ---------- relances ----------
  {
    const me = new Set(['moi@x.test']), sent = { id: 's', threadId: 't', keywords: { 'harfang-relance': true, ...nudgeWords(Date.parse('2026-12-01T09:00:00Z')) }, messageId: ['a@x'], sentAt: '2026-11-28T10:00:00Z', receivedAt: '2026-11-28T10:00:00Z', from: [{ email: 'moi@x.test' }], to: [{ email: 'lea@x.test' }] };
    const msg = (o) => ({ id: 'r', threadId: 't', keywords: {}, messageId: ['b@x'], receivedAt: '2026-11-29T10:00:00Z', from: [{ email: 'lea@x.test' }], ...o });
    ok(nudgeAt(sent) === Date.parse('2026-12-01T09:00:00Z') && isAnswer(msg({}), sent, me) && !isAnswer(msg({ 'header:Auto-Submitted:asText': 'auto-replied' }), sent, me) && !isAnswer(msg({ from: [{ email: 'MAILER-DAEMON@x.test' }] }), sent, me) && !isAnswer(msg({ keywords: { $draft: true } }), sent, me) && !isAnswer(msg({ receivedAt: '2026-11-20T10:00:00Z' }), sent, me) && !isAnswer(msg({ messageId: ['a@x'] }), sent, me) && !isAnswer(msg({ messageId: ['q@x'], receivedAt: '2026-11-28T09:59:30Z' }), { ...sent, inReplyTo: ['q@x'] }, me) && isAnswer(msg({ from: [{ email: 'moi@x.test' }], sentAt: '2026-11-30T10:00:00Z' }), sent, me), 'relance : une vraie réponse, ou la nôtre ; ni absence, ni avis d’échec, ni brouillon, ni copie');
    const play = async (thread, found, now, slow = 0) => {
      const sets = [];
      const call = async (calls) => Object.fromEntries(calls.map(([m, a, tag]) => [tag, m === 'Email/query' ? { ids: [], ...(slow-- > 0 ? { searching: { done: 0, total: 1 } } : {}) } : m === 'Email/get' ? { list: a.properties?.includes('subject') ? [sent] : calls[0][0] === 'Thread/get' ? thread : slow > 0 ? [] : found } : m === 'Email/set' ? (sets.push(a.update), {}) : { list: [] }]));
      return { r: await reviewNudges({ call, accountId: 'a', sentId: 'b', places: ['inbox'], mine: me, now }), sets };
    };
    const late = Date.parse('2026-12-01T10:00:00Z'), none = await play([sent], [], late), yes = await play([sent, msg({})], [], late), far = await play([sent], [msg({ threadId: 'autre' })], late), long = await play([sent], [msg({ threadId: 'autre' })], late, 4), early = await play([sent], [], Date.parse('2026-11-30T10:00:00Z'));
    ok(none.r.fresh.length === 1 && none.sets[0].s['keywords/harfang-relance-due'] === true && none.sets[0].s['keywords/harfang-relance-1796115600'] === null, '… sans réponse, l’heure venue : c’est dit', JSON.stringify(none.sets));
    ok(!yes.r.due.length && yes.sets[0].s['keywords/harfang-relance'] === null && !far.r.due.length && far.sets[0].s['keywords/harfang-relance'] === null && !long.r.due.length && long.sets[0].s['keywords/harfang-relance'] === null, '… une réponse, dans la conversation ou retrouvée à part (même lentement) : plus rien à rappeler', JSON.stringify([yes.sets, far.sets, long.sets]));
    ok(early.r.waiting.length === 1 && !early.sets.length, '… avant l’heure, rien');
  }
  // ---------- règles et carnet tenus par Harfang ----------
  {
    const m = { from: [{ name: 'Hydro Service', email: 'factures@hydro.test' }], to: [{ name: 'Camille', email: 'moi@x.test' }], subject: 'Réunion de l’École', body: 'Voici votre facture' };
    const cond = (field, op, value) => ({ id: 'r', enabled: true, match: 'all', conds: [{ field, op, value }] });
    ok([cond('from', 'contains', 'hydro service'), cond('from', 'is', '@hydro.test'), cond('to', 'contains', 'camille'), cond('subject', 'contains', "l'école"), cond('body', 'contains', 'FACTURE'), cond('subject', 'notcontains', 'solde')].every((r) => ruleHolds(r, m)) && ![cond('from', 'is', 'hydro'), cond('subject', 'contains', 'ecole'), cond('body', 'contains', '')].some((r) => ruleHolds(r, m)), 'une règle : nom, adresse, domaine, objet, texte, « ne contient pas »');
    const set = { blocked: ['@pub.test'], safe: ['ami@pub.test'], rules: [{ ...cond('from', 'contains', 'hydro'), move: 'a', flag: true, stop: false }, { ...cond('subject', 'contains', 'école'), move: 'b', stop: true }, { ...cond('subject', 'contains', 'école'), read: true }] };
    const got = decide(set, m);
    ok(got.dest === 'b' && got.flag && !got.read && decide(set, { from: [{ email: 'x@pub.test' }] }).junk && !decide(set, { from: [{ email: 'ami@pub.test' }] }).junk, '… la dernière qui déplace l’emporte, l’arrêt arrête, un approuvé n’est jamais bloqué', JSON.stringify(got));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-carnet-')), book = createBook({ dataDir: dir, log: () => {}, env: {} }), ask = (calls, who = 'a@x.test') => book.answer(who, calls, 'acc').methodResponses;
    const made = ask([['ContactCard/set', { create: { n: { name: { full: 'Zoé Élie' }, emails: { e1: { address: 'zoe@x.test' } } } } }, 's']])[0][1].created.n.id;
    ask([['ContactCard/set', { update: { [made]: { 'phones/p1': { number: '1' }, '__proto__/x': 1, uid: 'autre' } } }, 's']]);
    const found = ask([['ContactCard/query', { filter: { text: 'elie' } }, 'q'], ['ContactCard/get', { '#ids': { resultOf: 'q', name: 'ContactCard/query', path: '/ids' } }, 'g']])[1][1].list[0], file = path.join(dir, 'carnets', fs.readdirSync(path.join(dir, 'carnets'))[0]);
    ok(found?.phones?.p1.number === '1' && found.uid !== 'autre' && {}.x === undefined && (fs.statSync(file).mode & 0o777) === 0o600 && !ask([['ContactCard/get', { ids: null }, 'g']], 'b@x.test')[0][1].list.length, 'carnet de Harfang : à chacun le sien, lisible de lui seul, sans piège dans une retouche', JSON.stringify(found));
    fs.writeFileSync(file, '{"cards":');
    const hurt = ask([['ContactCard/set', { create: { n: { name: { full: 'X' } } } }, 's']])[0];
    ok(hurt[0] === 'error' && fs.readFileSync(file, 'utf8') === '{"cards":', '… un fichier abîmé n’est pas remplacé par un carnet vide', JSON.stringify(hurt));
    const off = createBook({ dataDir: dir, log: () => {}, env: { ADDRESS_BOOK: 'off' } });
    ok(book.serves([]) && !book.serves(['urn:ietf:params:jmap:contacts']) && !off.serves([]) && book.asked([['ContactCard/get', {}, 'x']]) && !book.asked([['ContactCard/get', {}, 'x'], ['Email/get', {}, 'y']]), '… seulement pour qui n’en a pas, et si on le veut');
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // ---------- tâches : VTODO ↔ tâche (JMAP Tasks), la liste tenue par Harfang, et qui les garde ----------
  {
    const cal = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Essai//FR', ...lines, 'END:VCALENDAR'].join('\r\n');
    const full = cal('BEGIN:VTODO', 'UID:t-1', 'RECURRENCE-ID;VALUE=DATE:20261217', 'SUMMARY:Une fois autrement', 'DUE;VALUE=DATE:20261218', 'END:VTODO',
      'BEGIN:VTODO', 'UID:t-1', 'DTSTAMP:20261201T120000Z', 'SUMMARY:Payer la facture\\, vite', 'DESCRIPTION:Ligne 1\\nLigne 2', 'DUE;VALUE=DATE:20261210', 'STATUS:IN-PROCESS', 'PERCENT-COMPLETE:40', 'PRIORITY:1',
      'RRULE:FREQ=WEEKLY', 'CATEGORIES:Maison', 'RELATED-TO:parent-1', 'X-APPLE-SORT-ORDER:12', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER;RELATED=END:-PT15M', 'DESCRIPTION:Rappel', 'END:VALARM', 'END:VTODO');
    const a = todoToJs(full, 'i1', 'l1');
    ok(a.title === 'Payer la facture, vite' && a.description === 'Ligne 1\nLigne 2' && a.due === '2026-12-10T00:00:00' && a.showWithoutTime && a.timeZone === null && a.progress === 'in-process' && a.percentComplete === 40 && a.priority === 1
      && a.recurrenceRules?.[0]?.frequency === 'weekly' && a.relatedTo?.['parent-1']?.relation?.parent && a.alerts?.a1?.trigger?.relativeTo === 'end' && a.taskListIds.l1, 'tâche lue d’un VTODO : titre, notes, jour, état, avancement, priorité, répétition, rappel, parent ; pas son exception', a);
    const timed = (...lines) => todoToJs(cal('BEGIN:VTODO', 'UID:x', ...lines, 'END:VTODO'), 'i', 'l');
    const tz = timed('DTSTART;TZID=America/Toronto:20261210T150000', 'DUE;TZID=America/Toronto:20261210T160000'), utc = timed('DUE:20261210T210000Z', 'COMPLETED:20261209T100000Z'), span = timed('DTSTART:20261210T090000', 'DURATION:PT2H');
    ok(tz.due === '2026-12-10T16:00:00' && tz.start === '2026-12-10T15:00:00' && tz.timeZone === 'America/Toronto' && !tz.showWithoutTime && utc.timeZone === 'Etc/UTC' && utc.due === '2026-12-10T21:00:00' && utc.progress === 'completed'
      && utc.progressUpdated === '2026-12-09T10:00:00.000Z' && span.due === '2026-12-10T11:00:00' && span.timeZone === null, '… à une heure : dans son fuseau, en heure universelle, flottante ; un début et une durée font l’échéance ; faite sans « STATUS »', [tz, utc, span]);
    const done = jsToTodo({ ...a, title: 'Payer la facture', progress: 'completed', progressUpdated: '2026-12-02T15:00:00Z' }, full).text, lines = done.split('\r\n');
    const kept = ['DUE;VALUE=DATE:20261210', 'PRIORITY:1', 'RRULE:FREQ=WEEKLY', 'CATEGORIES:Maison', 'RELATED-TO:parent-1', 'X-APPLE-SORT-ORDER:12', 'TRIGGER;RELATED=END:-PT15M', 'RECURRENCE-ID;VALUE=DATE:20261217', 'SUMMARY:Une fois autrement'];
    ok(lines.includes('SUMMARY:Payer la facture') && lines.includes('STATUS:COMPLETED') && lines.includes('COMPLETED:20261202T150000Z') && lines.includes('PERCENT-COMPLETE:100') && kept.every((l) => lines.includes(l)) && !lines.includes('DTSTAMP:20261201T120000Z')
      && lines.filter((l) => l === 'BEGIN:VTODO').length === 2, 'faite : son état et quand ; tout le reste gardé (rappel, répétition, catégorie, exception, ce qu’une autre application y a mis)', lines);
    const reopened = jsToTodo({ ...todoToJs(done, 'i1', 'l1'), progress: 'needs-action' }, done).text;
    ok(/STATUS:NEEDS-ACTION/.test(reopened) && !/^COMPLETED:|PERCENT-COMPLETE/m.test(reopened) && /UID:t-1/.test(reopened), '… rouverte : ni moment ni avancement', reopened);
    const fresh = jsToTodo({ title: 'Neuve', due: '2026-07-10T09:30:00', timeZone: 'Europe/Paris', showWithoutTime: false, priority: 5, recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'weekly', byDay: [{ '@type': 'NDay', day: 'fr' }] }] }).text, again = todoToJs(fresh, 'n', 'l');
    const still = jsToTodo({ ...again, recurrenceRules: null }, fresh).text;
    ok(/DUE;TZID=Europe\/Paris:20260710T093000/.test(fresh) && /BEGIN:VTIMEZONE\r\nTZID:Europe\/Paris/.test(fresh) && /PRIORITY:5/.test(fresh) && /STATUS:NEEDS-ACTION/.test(fresh) && /CREATED:/.test(fresh) && /\r\nRRULE:FREQ=WEEKLY;BYDAY=FR\r\n/.test(fresh)
      && again.due === '2026-07-10T09:30:00' && again.recurrenceRules?.[0]?.byDay?.[0]?.day === 'fr' && !/RRULE/.test(still), 'tâche nouvelle : à son heure, son fuseau décrit, sa répétition ; elle se relit pareil ; sans répétition, la règle s’en va', [fresh, still]);
    const plumber = cal('BEGIN:VTODO', 'UID:t-2', 'SUMMARY:Plombier', 'DTSTART;TZID=America/Toronto:20261210T150000', 'DUE;TZID=America/Toronto:20261210T160000', 'END:VTODO');
    const moved = jsToTodo({ ...todoToJs(plumber, 'i2', 'l1'), due: '2026-12-11T16:00:00', start: '2026-12-12T09:00:00' }, plumber).text, renamed = jsToTodo({ ...todoToJs(plumber, 'i2', 'l1'), title: 'Plombier !' }, plumber).text;
    ok(/DUE;TZID=America\/Toronto:20261211T160000/.test(moved) && !/DTSTART/.test(moved.split('BEGIN:VTODO')[1]) && /DTSTART;TZID=America\/Toronto:20261210T150000/.test(renamed) && !/VTIMEZONE/.test(renamed) && /SUMMARY:Plombier !/.test(renamed),
      '… déplacée : un début après l’échéance tombe ; un titre changé laisse les heures telles quelles', [moved, renamed]);
    // Les rappels d'une tâche : inchangés, leurs lignes restent (vu plus haut) ; changés, ils s'écrivent à neuf, sauf ceux qui
    // partent par courriel, qu'une autre application a mis et que Harfang ne montre pas.
    const ring = (offset) => ({ a1: { '@type': 'Alert', action: 'display', trigger: { '@type': 'OffsetTrigger', offset, relativeTo: 'end' } } });
    const mailed = cal('BEGIN:VTODO', 'UID:t-3', 'SUMMARY:Impôts', 'DUE;VALUE=DATE:20261215', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER;RELATED=END:-PT15M', 'DESCRIPTION:Rappel', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:EMAIL', 'TRIGGER;RELATED=END:-P1D', 'SUMMARY:Impôts', 'DESCRIPTION:Impôts', 'ATTENDEE:mailto:moi@exemple.test', 'END:VALARM', 'END:VTODO');
    const m0 = todoToJs(mailed, 'i3', 'l1'), rang = jsToTodo({ ...m0, alerts: ring('PT9H') }, mailed).text, quiet = jsToTodo({ ...m0, alerts: null }, mailed).text;
    const newRing = jsToTodo({ title: 'Arroser', due: '2026-12-12T00:00:00', showWithoutTime: true, alerts: ring('-PT6H') }).text;
    ok(/TRIGGER;RELATED=END:PT9H/.test(rang) && !/-PT15M/.test(rang) && /ACTION:EMAIL\r\nTRIGGER;RELATED=END:-P1D/.test(rang) && (rang.match(/BEGIN:VALARM/g) || []).length === 2
      && !/ACTION:DISPLAY/.test(quiet) && /ACTION:EMAIL/.test(quiet) && /BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Arroser\r\nTRIGGER;RELATED=END:-PT6H\r\nEND:VALARM/.test(newRing),
      'rappel d’une tâche changé : il s’écrit à neuf ; retiré, il s’en va ; celui qui part par courriel reste ; une tâche nouvelle a le sien', [rang, quiet, newRing]);
    // Quand ils sonnent : comptés de l'échéance (« end ») ou du début ; ni pour une tâche faite, ni sans échéance, ni rappels coupés.
    const iso = (l) => l.map((x) => new Date(x).toISOString()).join();
    const T = { id: 't1', uid: 'u-1', title: 'Payer la facture', due: '2026-12-10T16:00:00', timeZone: 'America/Toronto', progress: 'needs-action',
      alerts: { a: { trigger: { offset: '-PT15M', relativeTo: 'end' } }, b: { trigger: { offset: 'PT0S', relativeTo: 'end' } }, c: { action: 'email', trigger: { offset: '-P1D', relativeTo: 'end' } },
        d: { acknowledged: '2026-12-01T00:00:00Z', trigger: { offset: '-PT1H', relativeTo: 'end' } } } };
    const rings = iso(taskAlarms(T, 'own', 'Europe/Paris')), dayRing = iso(taskAlarms({ id: 't2', title: 'Arroser', due: '2026-12-10T00:00:00', showWithoutTime: true, alerts: ring('PT9H') }, 'own', 'America/Toronto'));
    const fromStart = iso(taskAlarms({ id: 't3', due: '2026-12-10T16:00:00', start: '2026-12-10T09:00:00', timeZone: 'America/Toronto', alerts: { a: { trigger: { offset: '-PT30M' } } } }, 'own', 'Etc/UTC'));
    const never = [taskAlarms({ ...T, progress: 'completed' }), taskAlarms({ ...T, due: null }), taskAlarms(T, 'off'), taskAlarms({ ...T, alerts: null })];
    ok(rings === '2026-12-10T20:45:00.000Z,2026-12-10T21:00:00.000Z' && dayRing === '2026-12-10T14:00:00.000Z' && fromStart === '2026-12-10T13:30:00.000Z' && never.every((x) => !x.length),
      'rappels d’une tâche : comptés de son échéance, où qu’on soit ; d’une journée, à l’heure d’ici ; du début, s’il le dit ; rien pour une tâche faite, sans échéance, ou les rappels coupés', { rings, dayRing, fromStart, never });
    const now = Date.parse('2026-12-09T15:00:00Z'), say = (x, lang, zone = 'America/Toronto') => taskText(x, { lang, zone, now });
    const said = [say(T, 'fr'), say(T, 'en'), say({ title: '  Arroser   les plantes ', due: '2026-12-09T00:00:00', showWithoutTime: true }, 'fr'), say({ title: '', due: '2026-12-15T09:00:00', timeZone: 'America/Toronto' }, 'fr', 'Europe/Paris')];
    ok(JSON.stringify([said[0], said[2], said[3]]) === JSON.stringify([{ title: 'Payer la facture', body: 'Échéance : demain, 16 h 00' },
      { title: 'Arroser les plantes', body: 'Échéance : aujourd’hui' }, { title: '(sans titre)', body: 'Échéance : mardi 15 décembre, 15 h 00' }]) && /^Due tomorrow, 0?4:00\s?p\.?m\.?$/i.test(said[1].body),
      '… ce qu’ils disent : la tâche, et son échéance, à l’heure d’ici, dans la langue de la personne', said);
    const weekly = { '@type': 'RecurrenceRule', frequency: 'weekly' };
    ok(nextTime({ due: '2026-12-04T00:00:00', showWithoutTime: true, recurrenceRules: [weekly] })?.due === '2026-12-11T00:00:00'
      && JSON.stringify(nextTime({ due: '2026-12-10T16:00:00', start: '2026-12-10T15:00:00', timeZone: 'America/Toronto', recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'monthly' }] })) === '{"due":"2027-01-10T16:00:00","start":"2027-01-10T15:00:00"}'
      && nextTime({ due: '2026-03-07T10:00:00', timeZone: 'America/Toronto', recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'daily' }] })?.due === '2026-03-08T10:00:00'
      && nextTime({ due: '2026-12-04T00:00:00', recurrenceRules: [{ ...weekly, unreadable: true }] }) === null && nextTime({ due: '2026-12-04T00:00:00' }) === null && nextTime({ due: '2026-12-04T00:00:00', showWithoutTime: true, recurrenceRules: [{ ...weekly, count: 1 }] }) === null,
      'faite, une tâche qui se répète revient à sa prochaine date (même heure au changement d’heure) ; sans prochaine fois, ou d’une règle illisible : rien');
    ok(dueHere({ due: '2026-12-10T16:00:00', timeZone: 'America/Toronto' }, 'Europe/Paris') === '2026-12-10T22:00' && dueHere({ due: '2026-12-10T00:00:00', showWithoutTime: true, timeZone: 'America/Toronto' }, 'Europe/Paris') === '2026-12-10'
      && sortTasks([{ id: 'a', title: 'B' }, { id: 'b', title: 'A', due: '2026-12-10T00:00:00', showWithoutTime: true, priority: 9 }, { id: 'c', title: 'C', due: '2026-12-10T00:00:00', showWithoutTime: true, priority: 1 }, { id: 'd', title: 'D', due: '2026-12-09T23:00:00' }], 'America/Toronto').map((x) => x.id).join() === 'd,c,b,a'
      && [1, 4, 5, 6, 9, 0].map(priorityName).join() === 'high,high,medium,low,low,' && isDone({ progress: 'cancelled' }) && !isDone({}), '… l’échéance à l’heure d’ici ; le plus pressé d’abord, puis le plus important ; la priorité en trois mots');
    // La liste tenue par Harfang.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-taches-')), tasks = createTasks({ dataDir: dir, log: () => {}, env: {} });
    const ask = async (calls, who = 'a@x.test', dav = null) => (await tasks.answer(who, calls, 'acc', dav)).methodResponses;
    let r = await ask([['Task/set', { create: { a: { title: 'Payer l’électricité', due: '2026-12-10T00:00:00', showWithoutTime: true, priority: 1 }, b: { title: 'Sans date' }, c: { title: 'Mauvaise date', due: '2026-12-10' }, d: { title: 'Faite', progress: 'completed' } } }, 's'],
      ['TaskList/get', {}, 'l'], ['Task/query', { filter: { progress: ['needs-action', 'in-process'] } }, 'q'], ['Task/get', { '#ids': { resultOf: 'q', name: 'Task/query', path: '/ids' } }, 'g']]);
    const [s, l, , g] = r.map((x) => x[1]);
    ok(Object.keys(s.created).join() === 'a,b,d' && s.notCreated?.c?.type === 'invalidProperties' && s.notCreated.c.description === 'Date invalide' && l.list[0].keptBy === 'harfang' && l.list[0].isDefault
      && g.list.map((x) => x.title).join() === 'Payer l’électricité,Sans date' && g.list.every((x) => x.taskListIds.harfang && x.uid && x.created), 'liste de Harfang : créées, ou refusée avec sa raison ; les ouvertes par échéance, sans échéance à la fin', r);
    const [ida, idd] = [s.created.a.id, s.created.d.id];
    r = await ask([['Task/set', { update: { [ida]: { progress: 'completed', percentComplete: 100, '__proto__/x': 1, 'relatedTo/p1': { '@type': 'Relation', relation: { parent: true } } }, [idd]: { progress: 'needs-action' }, nope: { title: 'x' } } }, 's'],
      ['Task/get', { ids: [ida, idd] }, 'g'], ['Task/query', { filter: { text: 'electricite' } }, 't']]);
    const [s2, g2, t2] = r.map((x) => x[1]), [ta, td] = g2.list;
    ok(ida in (s2.updated || {}) && s2.notUpdated?.nope?.type === 'notFound' && ta.progress === 'completed' && ta.progressUpdated && ta.relatedTo?.p1 && {}.x === undefined && td.progress === 'needs-action' && !td.progressUpdated && t2.ids.join() === ida,
      '… cochée, elle note quand ; rouverte, elle l’oublie ; une recherche sans accents ; rien de piégé dans une retouche', r);
    const file = path.join(dir, 'taches', fs.readdirSync(path.join(dir, 'taches'))[0]);
    ok((fs.statSync(file).mode & 0o777) === 0o600 && !(await ask([['Task/get', { ids: null }, 'g']], 'b@x.test'))[0][1].list.length, '… à chacun la sienne, lisible de lui seul');
    fs.writeFileSync(file, '{"tasks":');
    const hurt = (await ask([['Task/set', { create: { n: { title: 'X' } } }, 's']]))[0];
    ok(hurt[0] === 'error' && fs.readFileSync(file, 'utf8') === '{"tasks":', '… un fichier abîmé n’est pas remplacé par une liste vide', hurt);
    // Qui les garde : le serveur d'agenda s'il a des listes de tâches, sinon Harfang ; en panne, il le dit sans changer de liste.
    const seen = [], far = (lists, fail = false) => ({ taskLists: async () => { if (fail) throw Object.assign(new Error('Accès refusé'), { status: 401 }); return lists; }, call: async (name) => { seen.push(name); return { accountId: 'acc', list: [], notFound: [] }; } });
    await ask([['TaskList/get', {}, 'l']], 'c@x.test', far([{ id: 'x' }]));
    const none = await ask([['TaskList/get', {}, 'l']], 'c@x.test', far([])), down = await ask([['Task/set', { create: { n: { title: 'x' } } }, 's'], ['Task/query', {}, 'q']], 'd@x.test', far([], true));
    ok(seen.join() === 'TaskList/get' && none[0][1].list[0].keptBy === 'harfang' && down.length === 2 && down.every((x) => x[0] === 'error' && x[1].type === 'forbidden') && fs.readdirSync(path.join(dir, 'taches')).filter((f) => f.endsWith('.json')).length === 1,
      'qui les garde : le serveur d’agenda s’il a des listes, sinon Harfang ; en panne, il le dit sans rien écrire ailleurs', [none, down]);
    const off = createTasks({ dataDir: dir, log: () => {}, env: { TASKS: 'off' } });
    ok(tasks.serves([]) && !tasks.serves(['urn:ietf:params:jmap:tasks']) && !off.serves([]) && tasks.asked([['Task/get', {}, 'x'], ['TaskList/get', {}, 'y']]) && !tasks.asked([['Task/get', {}, 'x'], ['Email/get', {}, 'y']]) && !tasks.asked([]),
      '… seulement pour qui n’en a pas, et si on le veut');
    tasks.forget('a@x.test');
    ok(!fs.existsSync(file), 'un compte supprimé : ses tâches aussi');
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const turn = String.fromCharCode(0x202e), odd = tidyMail({ subject: 'Votre ' + turn + 'erutcaf', from: [{ name: 'Banque ' + turn + 'x', email: 'a@b.c' }], to: [{ name: null, email: 'd@e.f' }] });
  ok(odd.subject === 'Votre erutcaf' && odd.from[0].name === 'Banque x' && odd.to[0].name === null, 'un caractère qui retourne le texte est retiré de l’objet et des noms', odd);

  // ===================================================================================================
  // Hors ligne, une seule fois, agendas abonnés, « À faire », d'un compte à l'autre : ce qui ne dépend pas du navigateur
  // ===================================================================================================
  {
    const mail = (id, more = {}) => ({ id, threadId: 't' + id, mailboxIds: { in: true }, keywords: {}, from: [{ name: 'Zoé Roy', email: 'zoe@x.test' }], to: [{ email: 'moi@x.test' }], subject: 'Objet ' + id, receivedAt: `2026-11-0${id}T10:00:00Z`, size: 100 * Number(id), bodyValues: { h: { value: '<p>Café <b>crème</b></p>' } }, htmlBody: [{ partId: 'h', type: 'text/html' }], ...more });
    const st = { mails: new Map([mail('1'), mail('2', { keywords: { $seen: true } }), mail('3', { threadId: 't1', mailboxIds: { sent: true }, keywords: { $seen: true } }), mail('4', { subject: 'RE: alpha' })].map((e) => [e.id, e])),
      boxes: [{ id: 'in', role: 'inbox', totalEmails: 3, unreadEmails: 2 }, { id: 'sent', role: 'sent', totalEmails: 1, unreadEmails: 0 }, { id: 'tr', role: 'trash', totalEmails: 0, unreadEmails: 0 }], identities: [] };
    const ref = (resultOf, name, path) => ({ resultOf, name, path });
    let r = answer(st, [['Email/query', { accountId: 'a', filter: { inMailbox: 'in' }, sort: [{ property: 'receivedAt', isAscending: false }], collapseThreads: true, limit: 50 }, 'q'],
      ['Email/get', { accountId: 'a', '#ids': ref('q', 'Email/query', '/ids') }, 'e'], ['Thread/get', { accountId: 'a', '#ids': ref('e', 'Email/get', '/list/*/threadId') }, 't']]);
    ok(r?.[0][1].ids.join() === '4,2,1' && r[2][1].list.find((x) => x.id === 't1').emailIds.join() === '1,3', 'hors ligne : la liste et ses conversations se tirent de ce que l’appareil garde', r?.[0][1]);
    r[1][1].list[0].keywords.$seen = true;
    ok(!st.mails.get('4').keywords.$seen && fits(mail('1'), { text: 'cafe CREME' }) && fits(mail('1'), { header: ['Message-ID', 'x'] }) === null, '… sans que la page touche à la réserve ; une recherche sans accents ; ce qu’on ne sait pas chercher ne trouve rien');
    const noted = [];
    r = answer(st, [['Email/set', { accountId: 'a', update: { 1: { 'keywords/$seen': true }, 4: { mailboxIds: { tr: true } } }, destroy: ['2'] }, 's']], (c) => noted.push(c));
    ok(r?.[0][1].destroyed.join() === '2' && st.boxes.map((b) => `${b.totalEmails}/${b.unreadEmails}`).join() === '1/0,1/0,1/1' && noted[0].destroy.join() === '2', '… ce qu’on y range se compte, et attend le retour du réseau', st.boxes);
    ok(answer(st, [['Email/set', { accountId: 'a', destroy: ['1'] }, 's'], ['EmailSubmission/set', {}, 'x']], () => {}) === null && st.mails.has('1') && answer(st, [['Email/get', { accountId: 'a', ids: ['zz'] }, 'e']]) === null, '… ce qui ne se fait pas d’ici n’est pas fait à moitié ; un message qu’on n’a pas n’est pas dit disparu');
    ok(JSON.stringify(addChanges(addChanges(null, { update: { a: { 'keywords/$seen': true }, b: { mailboxIds: { x: true } } }, destroy: [] }), { update: { b: { mailboxIds: { y: true } } }, destroy: ['a'] })).includes('"b":{"mailboxIds":{"y":true}}') && joined({ 'keywords/$seen': true }, { 'keywords/$seen': null })['keywords/$seen'] === null, '… deux changements du même message n’en font qu’un');
    // Une seule fois
    const once = createOnce();
    let made = 0;
    const job = () => new Promise((go) => setTimeout(() => go({ status: 200, n: ++made }), 30));
    const [x, y] = await Promise.all([once('p', 'abcdefghijklmnop', job), once('p', 'abcdefghijklmnop', job)]);
    const z = await once('q', 'abcdefghijklmnop', job), w = await once('p', 'court', job);
    ok(x === y && made === 3 && z.n !== x.n && w.n !== x.n, 'une demande numérotée refaite reçoit la réponse de la première ; une autre personne, ou un numéro mal formé, n’en profite pas', [made, x, z, w]);
    const refused = await once('p', 'ppppqqqqrrrrssss', async () => ({ status: 401 }), (o) => o.status === 200), after = await once('p', 'ppppqqqqrrrrssss', async () => ({ status: 200 }), (o) => o.status === 200);
    ok(refused.status === 401 && after.status === 200, '… un refus qui n’a rien fait ne compte pas');
    // Agendas abonnés
    ok(['10.1.2.3', '127.0.0.1', '192.168.1.1', '169.254.169.254', '::1', '::ffff:10.0.0.1', '::ffff:a00:1', 'fe80::1%en0', 'fd00::1', '0.0.0.0', '100.64.1.1'].every(inside) && !['8.8.8.8', '2607:f8b0::1', '172.32.0.1', '::ffff:8.8.8.8'].some(inside), 'agenda abonné : les adresses de la maison sont reconnues, même déguisées');
    ok(tidyUrl('webcal://x.test/a.ics')?.href === 'https://x.test/a.ics' && /calendar\/ical\/fr\.canadian%23holiday%40group\.v\.calendar\.google\.com\/public\/basic\.ics$/.test(tidyUrl('https://calendar.google.com/calendar/embed?src=fr.canadian%23holiday%40group.v.calendar.google.com&ctz=America%2FToronto')?.href) && !tidyUrl('ftp://x/a') && !tidyUrl('https://moi:secret@x.test/a.ics'), '… les adresses qu’on colle d’ordinaire (webcal, page d’un agenda Google) mènent au fichier');
    const two = (n) => String(n).padStart(2, '0'), d = new Date(), ymd = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`;
    let hits = 0, broken = false, moreEvents = false;
    // Dix ans d'historique (Google donne tout) : 30 000 vieux événements uniques, une série commencée il y a longtemps, un rendez-vous ; et un
    // agenda vraiment trop gros, fait d'événements à venir.
    const one = (uid, start, end) => ['BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:20261201T000000Z', 'SUMMARY:Réunion d’équipe ' + 'x'.repeat(250), 'DTSTART:' + start, 'DTEND:' + end, 'END:VEVENT'];
    const big = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Dix ans', ...Array.from({ length: 30000 }, (_, i) => one('vieux-' + i, `2012${two(1 + (i % 12))}${two(1 + (i % 28))}T140000Z`, `2012${two(1 + (i % 12))}${two(1 + (i % 28))}T150000Z`)).flat(),
      'BEGIN:VEVENT', 'UID:serie', 'SUMMARY:Cours', 'DTSTART:20100104T180000Z', 'DTEND:20100104T190000Z', 'RRULE:FREQ=DAILY', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:bientot', 'SUMMARY:Rendez-vous', `DTSTART;VALUE=DATE:${ymd}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const huge = ['BEGIN:VCALENDAR', 'VERSION:2.0', ...Array.from({ length: 25000 }, (_, i) => one('futur-' + i, `${d.getFullYear() + 1}${two(1 + (i % 12))}${two(1 + (i % 28))}T140000Z`, `${d.getFullYear() + 1}${two(1 + (i % 12))}${two(1 + (i % 28))}T150000Z`)).flat(), 'END:VCALENDAR'].join('\r\n');
    const feedSrv = http.createServer((q, s) => { hits++; if (q.url === '/loin') { s.writeHead(302, { Location: '/a.ics' }); return s.end(); } if (q.url === '/page') { s.writeHead(200); return s.end('<html>'); }
      if (q.url === '/gros.ics' || q.url === '/enorme.ics') { s.writeHead(200, { 'Content-Type': 'text/calendar' }); return s.end(q.url === '/gros.ics' ? big : huge); }
      // Comme Google : pas de date de modification, et l'heure d'écriture de chaque événement change à chaque lecture.
      if (q.url === '/google.ics') { s.writeHead(200, { 'Content-Type': 'text/calendar' }); return s.end(['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Google', ...[...Array(moreEvents ? 3 : 2).keys()].flatMap((i) => ['BEGIN:VEVENT', 'UID:g' + i, 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), `DTSTART;VALUE=DATE:${ymd}`, 'SUMMARY:Rencontre ' + i, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')); }
      if (broken) { s.writeHead(500); return s.end(); }
      s.writeHead(200, { 'Content-Type': 'text/calendar' }); return s.end(['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Fériés', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'BEGIN:VEVENT', 'UID:n', 'DTSTAMP:20261201T000000Z', 'SUMMARY:Congé', `DTSTART;VALUE=DATE:${ymd}`, 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')); });
    await new Promise((go) => feedSrv.listen(0, '127.0.0.1', go));
    const U = 'http://127.0.0.1:' + feedSrv.address().port, fdir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-agendas-')), why = async (fn) => { try { await fn(); return 'accepté'; } catch (e) { return `${e.status} ${e.message}`; } };
    class Refus extends Error { constructor(s, m) { super(m); this.status = s; } }
    const closed = createFeeds({ dataDir: fdir, log: () => {}, mask: (v) => v, HttpError: Refus, env: {} }), feeds = createFeeds({ dataDir: fdir, log: () => {}, mask: (v) => v, HttpError: Refus, env: { FEEDS_PRIVATE: 'on' } });
    const no = await why(() => closed.add('p', { url: U + '/a.ics' }));
    ok(/^422 .*propre réseau/.test(no) && hits === 0, '… une adresse de la maison est refusée sans même être demandée', no);
    ok(/^422 .*ne mène pas à un agenda/.test(await why(() => feeds.add('p', { url: U + '/page' }))), '… une page qui n’est pas un agenda est refusée');
    const f = await feeds.add('p', { url: U + '/loin' }), ev = await feeds.events('p', new Date(Date.now() - 86400e3).toISOString(), new Date(Date.now() + 86400e3).toISOString());
    ok(f.name === 'Fériés' && f.count === 1 && ev.events[0]?.title === 'Congé' && !ev.events[0].alerts && (await feeds.events('q', new Date(Date.now() - 86400e3).toISOString(), new Date(Date.now() + 86400e3).toISOString())).events.length === 0, '… l’agenda suivi d’une redirection paraît, sans ses rappels, et seulement pour qui s’y est abonné', [f, ev.events[0]]);
    broken = true;
    const again = await feeds.again('p', f.id);
    ok(/500/.test(again.error) && (await feeds.events('p', new Date(Date.now() - 86400e3).toISOString(), new Date(Date.now() + 86400e3).toISOString())).events.length === 1, '… sa source en panne : ce qu’on en avait reste');
    const g = await feeds.add('p', { url: U + '/gros.ics' }), stored = fs.readdirSync(path.join(fdir, 'agendas'), { recursive: true }).find((x) => String(x).endsWith(g.id + '.ics'));
    const kept = fs.statSync(path.join(fdir, 'agendas', stored)).size;
    ok(big.length > 1.1e7 && g.count === 2 && g.name === 'Dix ans' && kept < 5e4, '… un agenda de dix ans est accepté, sans ses vieux événements uniques : la série et le rendez-vous restent', [big.length, g, kept]);
    ok(/^413 .*trop gros/.test(await why(() => feeds.add('p', { url: U + '/enorme.ics' }))), '… un agenda vraiment trop gros, même sans son passé, est refusé');
    const gg = await feeds.add('p', { url: U + '/google.ics' }), gfile = path.join(fdir, 'agendas', fs.readdirSync(path.join(fdir, 'agendas'), { recursive: true }).find((x) => String(x).endsWith(gg.id + '.ics')));
    const at1 = fs.statSync(gfile).mtimeMs;
    await new Promise((go) => setTimeout(go, 40));
    const same = await feeds.again('p', gg.id), at2 = fs.statSync(gfile).mtimeMs;
    moreEvents = true;
    await new Promise((go) => setTimeout(go, 40));
    const changed = await feeds.again('p', gg.id), at3 = fs.statSync(gfile).mtimeMs, three = (await feeds.events('p', new Date(Date.now() - 86400e3).toISOString(), new Date(Date.now() + 86400e3).toISOString())).events.filter((e) => /^Rencontre/.test(e.title)).length;
    ok(gg.count === 2 && !same.error && at2 === at1 && !changed.error && at3 > at1 && three === 3 && !('sum' in same), '… un agenda dont seule l’heure d’écriture change (Google) n’est ni réécrit ni relu ; un vrai changement l’est', [at1, at2, at3, three, same]);
    broken = false;
    const moved = feeds.adopt('p', { url: U + '/a.ics' }), twice = feeds.adopt('p', { url: U + '/a.ics' });
    const later = await feeds.events('p', new Date(Date.now() - 86400e3).toISOString(), new Date(Date.now() + 86400e3).toISOString()), mine = later.feeds.find((x) => x.id === moved?.id);
    ok(moved?.name === '127.0.0.1' && twice === null && mine?.name === 'Fériés' && mine.at > 0 && !('auto' in mine), '… une adresse reprise du champ CalDAV d’un compte est lue à la visite suivante de l’agenda, et prend le nom que le fichier se donne', [moved, mine]);
    const year = (y, rest = '') => ['BEGIN:VEVENT', 'UID:' + y + rest, `DTSTART;TZID=America/Toronto:${y}0101T100000`, `DTEND;TZID=America/Toronto:${y}0101T110000`, rest, 'END:VEVENT'].filter(Boolean);
    const trimmed = trimFeed(['BEGIN:VCALENDAR', 'BEGIN:VTIMEZONE', 'TZID:America/Toronto', 'END:VTIMEZONE', ...year(2015), ...year(2015, 'RRULE:FREQ=YEARLY'), ...year(2026), ...year(2015, 'RECURRENCE-ID:20150108T100000'), ...year(2026, 'RECURRENCE-ID:20150115T100000'),
      'BEGIN:VEVENT', 'UID:plie', 'DTSTART;TZID=America/Argentina/ComodRivadavia', ' :20140301T100000', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), Date.parse('2026-12-02'));
    ok([...trimmed.matchAll(/UID:(\S+)/g)].map((m) => m[1]).join(' ') === '2015RRULE:FREQ=YEARLY 2026 2026RECURRENCE-ID:20150115T100000 plie' && /VTIMEZONE/.test(trimmed), '… restent les séries, les fuseaux, ce qui est récent ou déplacé vers aujourd’hui, et, dans le doute, une ligne pliée', trimmed);
    ok(['webcal://p12-caldav.icloud.com/published/2/abc', 'https://calendar.google.com/calendar/ical/x%40gmail.com/private-0123/basic.ics', 'calendar.google.com/calendar/embed?src=x%40gmail.com', 'https://calendar.google.com/calendar/u/0?cid=eEBnbWFpbC5jb20', 'https://outlook.office365.com/owa/calendar/a/b/calendar.ics'].every(publishedAt)
      && !['https://caldav.icloud.com', 'https://apidata.googleusercontent.com/caldav/v2/x%40gmail.com/events', 'https://mail.example.com/dav/', '', 'pas une adresse ::'].some(publishedAt), '… un agenda publié (.ics, Google) est reconnu ; un serveur CalDAV ne l’est pas');
    // Les rappels d'un agenda abonné, au choix.
    const span = [new Date(Date.now() - 86400e3).toISOString(), new Date(Date.now() + 86400e3).toISOString()], on = feeds.change('p', f.id, { remind: true });
    const rem = await feeds.events('p', ...span, { remind: true }), every = await feeds.events('p', ...span);
    ok(on.remind === true && rem.feeds.length === 1 && rem.events.length === 1 && /-PT1H/.test(JSON.stringify(rem.events[0].alerts)) && every.events.filter((e) => e.alerts).length === 1 && alarmsOf(rem.events[0], 'own', 'America/Toronto').length === 1,
      '… ses rappels, au choix : seuls ceux des agendas où on les a demandés sont donnés', [on, rem.events.length, every.events.filter((e) => e.alerts).length]);
    // Son adresse, parfois un secret (Google), est gardée chiffrée ; une liste d'avant l'est dès qu'on la relit.
    const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-agendas-cle-')), fbase = { log: () => {}, mask: (v) => v, HttpError: Refus, env: { FEEDS_PRIVATE: 'on' } }, k1 = crypto.randomBytes(32);
    await createFeeds({ dataDir: sdir, ...fbase }).add('s', { url: U + '/a.ics?jeton=secret123' });
    const listFile = () => fs.readFileSync(path.join(sdir, 'agendas', fs.readdirSync(path.join(sdir, 'agendas'))[0], 'liste.json'), 'utf8');
    const plainList = listFile(), seen = createFeeds({ dataDir: sdir, ...fbase, key: k1 }).list('s'), sealedList = listFile();
    const lost = createFeeds({ dataDir: sdir, ...fbase, key: crypto.randomBytes(32) }).list('s'), keptList = listFile(), back = createFeeds({ dataDir: sdir, ...fbase, key: k1 }).list('s');
    ok(/secret123/.test(plainList) && !/secret123/.test(sealedList) && /"sealed"/.test(sealedList) && /jeton=secret123$/.test(seen[0]?.url) && !('sealed' in seen[0]) && lost[0]?.url === '' && /abonnez-vous de nouveau/.test(lost[0].error) && keptList === sealedList && /jeton=secret123$/.test(back[0]?.url),
      '… son adresse est gardée chiffrée ; sans la bonne clé, l’abonnement reste, à refaire', [plainList.slice(0, 80), sealedList.slice(0, 80), lost[0]]);
    fs.rmSync(sdir, { recursive: true, force: true });
    feeds.forget('p');
    ok(!fs.readdirSync(path.join(fdir, 'agendas')).length, '… une personne retirée n’en laisse rien');
    feedSrv.close(); fs.rmSync(fdir, { recursive: true, force: true });
    // Avis de non-remise, de serveurs divers : à qui, ce qui s'est passé, pourquoi en un mot.
    {
      const gmail = parseDsn(['Reporting-MTA: dns; googlemail.com', 'Arrival-Date: Wed, 02 Dec 2026 10:00:00 -0800', '', 'Final-Recipient: rfc822; marie@exemple.ca', 'Action: failed', 'Status: 5.1.1',
        'Remote-MTA: dns; mx.exemple.ca.', 'Diagnostic-Code: smtp; 550-5.1.1 The email account that you tried to reach does not exist. Please try', ' 550-5.1.1 double-checking the recipient\'s email address for typos or',
        ' 550 5.1.1  https://support.google.com/mail/?p=NoSuchUser x - gsmtp', ''].join('\r\n'));
      const postfix = parseDsn(['Reporting-MTA: dns; mail.exemple.test', 'X-Postfix-Queue-ID: 4ABC', '', 'Final-Recipient: rfc822; paul@lent.test', 'Original-Recipient: rfc822;paul@lent.test', 'Action: delayed',
        'Status: 4.4.1', 'Will-Retry-Until: Fri, 04 Dec 2026 10:00:00 +0000', 'Diagnostic-Code: X-Postfix; connect to mx.lent.test[192.0.2.1]:25: Connection timed out', '',
        'Final-Recipient: rfc822; zoe@pleine.test', 'Action: failed', 'Status: 5.2.2', 'Diagnostic-Code: smtp; 552 5.2.2 <zoe@pleine.test>: Mailbox full', ''].join('\n'));
      const outlook = parseDsn(['Reporting-MTA: dns;BN8PR00MB0000.namprd00.prod.outlook.com', '', 'Final-recipient: RFC822; luc@exemple.test', 'Action: failed', 'Status: 5.7.26',
        'Diagnostic-code: smtp;550 5.7.26 This message does not have authentication information or fails to pass authentication checks (SPF or DKIM)', '',
        'Final-Recipient: rfc822; ana@exemple.test', 'Action: failed', 'Status: 5.7.1', 'Diagnostic-Code: smtp; 550 5.7.1 Unauthenticated email is not accepted due to domain DMARC policy', ''].join('\r\n'));
      const odd = parseDsn(['Final-Recipient: utf-8; jos\\x{E9}@exemple.test', 'Action: failed', 'Status: 5.0.0', 'Diagnostic-Code: smtp; 550 No such user here', '', 'Final-Recipient: rfc822; ok@exemple.test', 'Action: delivered', 'Status: 2.0.0', ''].join('\r\n'));
      const g = gmail.recipients[0], p = postfix.recipients, o = outlook.recipients;
      ok(gmail.reporter === 'googlemail.com' && g.address === 'marie@exemple.ca' && g.action === 'failed' && g.status === '5.1.1' && reasonOf(g) === 'mailbox' && /^The email account that you tried to reach does not exist\. Please try double-checking/.test(g.diagnostic) && !/550/.test(g.diagnostic),
        'avis de non-remise (Gmail) : l’adresse, le code, la réponse sans ses numéros répétés', g);
      ok(p.length === 2 && p[0].action === 'delayed' && reasonOf(p[0]) === 'later' && p[0].until === Date.parse('2026-12-04T10:00:00Z') && reasonOf(p[1]) === 'full' && p[1].address === 'zoe@pleine.test',
        'avis de non-remise (Postfix) : un retard avec sa date limite, une boîte pleine', p);
      ok(o.map(reasonOf).join() === 'unauthenticated,unauthenticated' && o[0].address === 'luc@exemple.test', 'avis de non-remise (Microsoft) : SPF, DKIM ou DMARC, par le code ou par la réponse', o.map(reasonOf));
      ok(odd.recipients[0].address === 'josé@exemple.test' && reasonOf(odd.recipients[0]) === 'mailbox' && reasonOf(odd.recipients[1]) === 'delivered' && parseDsn('').recipients.length === 0 && parseDsn('n’importe quoi\n\nrien: là').recipients.length === 0,
        'avis de non-remise : adresse en UTF-8, code vague lu dans la réponse, avis de remise, texte quelconque', odd.recipients.map(reasonOf));
      const e = { attachments: [{ type: 'text/plain' }, { type: 'message/delivery-status', blobId: 'd' }, { type: 'text/rfc822-headers', blobId: 'h' }] };
      ok(statusPart(e)?.blobId === 'd' && originalPart(e)?.blobId === 'h' && !statusPart({ attachments: [{ type: 'message/rfc822' }] }) && messageIdOf('From: a\r\nMessage-ID:\r\n <x.y@z>\r\nSubject: s\r\n\r\nMessage-ID: <non@non>') === '<x.y@z>' && messageIdOf('Subject: rien\r\n\r\n') === '',
        'avis de non-remise : ses parties, et le numéro du message d’origine pris dans ses en-têtes seulement');
    }
    // Importance et accusé de lecture : lus dans les en-têtes, quelle que soit leur écriture ; l'accusé écrit comme il faut.
    {
      const I = 'header:Importance:asText', P = 'header:X-Priority:asText', R = 'header:Disposition-Notification-To:asText';
      ok(importanceOf({ [I]: 'High' }) === 'high' && importanceOf({ [I]: ' low' }) === 'low' && importanceOf({ [I]: 'normal', [P]: '1' }) === '' && importanceOf({ [P]: '2 (High)' }) === 'high'
        && importanceOf({ [P]: '5 (Lowest)' }) === 'low' && importanceOf({ [P]: '3' }) === '' && importanceOf({}) === '' && importanceOf(null) === '' && importanceProps('high')[P] === '1 (Highest)' && importanceProps('low')[I] === 'low' && !Object.keys(importanceProps('')).length,
        'importance : l’en-tête Importance d’abord, sinon X-Priority ; et ce qu’on écrit');
      const mine = new Set(['moi@exemple.test']);
      ok(receiptTo({ [R]: '"Marie Tremblay" <marie@exemple.ca>' }) === 'marie@exemple.ca' && receiptTo({ [R]: 'paul@exemple.ca' }) === 'paul@exemple.ca' && receiptTo({ [R]: 'n’importe quoi' }) === '' && receiptTo({}) === ''
        && wantsReceipt({ [R]: '<marie@exemple.ca>', from: [{ email: 'marie@exemple.ca' }], keywords: {} }, mine) === 'marie@exemple.ca'
        && wantsReceipt({ [R]: '<marie@exemple.ca>', from: [{ email: 'marie@exemple.ca' }], keywords: { $MDNSent: true } }, mine) === ''
        && wantsReceipt({ [R]: '<moi@exemple.test>', from: [{ email: 'MOI@exemple.test' }], keywords: {} }, mine) === ''
        && wantsReceipt({ [R]: '<marie@exemple.ca>', from: [{ email: 'marie@exemple.ca' }], keywords: { $draft: true } }, mine) === '',
        'accusé de lecture : l’adresse demandée ; pas pour un accusé déjà tranché, un message à soi-même ni un brouillon');
      const raw = mdnMime({ from: { name: 'Camille Côté', email: 'camille@exemple.test' }, to: { email: 'marie@exemple.ca' }, subject: 'Lu : Réunion de lundi', text: 'Votre message a été affiché.\r\n', messageId: 'abc.123@exemple.ca', now: new Date('2026-12-02T15:00:00Z') });
      const head = raw.split('\r\n\r\n')[0], report = /Content-Type: message\/disposition-notification\r\n\r\n([\s\S]*?)\r\n\r\n--/.exec(raw)?.[1] || '';
      ok(/^To: marie@exemple\.ca\r?$/m.test(head) && /^Subject: =\?UTF-8\?B\?/m.test(head) && /^In-Reply-To: <abc\.123@exemple\.ca>/m.test(head) && /multipart\/report; report-type=disposition-notification/.test(head) && !/(?<!\r)\n/.test(raw)
        && /^Final-Recipient: rfc822; camille@exemple\.test\r?$/m.test(report) && /^Original-Message-ID: <abc\.123@exemple\.ca>\r?$/m.test(report) && /^Disposition: manual-action\/MDN-sent-manually; displayed\r?$/m.test(report) && /^Reporting-UA: exemple\.test; Harfang\r?$/m.test(report),
        'accusé de lecture : un « multipart/report » en règle (RFC 8098), en-têtes encodés, lignes en CRLF', head);
      const back = parseMdn('Reporting-UA: mx.exemple.ca; Outlook\r\nFinal-Recipient: rfc822;marie@exemple.ca\r\nOriginal-Message-ID: <abc.123@exemple.ca>\r\nDisposition: automatic-action/MDN-sent-automatically;\r\n deleted\r\n');
      ok(back.recipient === 'marie@exemple.ca' && back.messageId === '<abc.123@exemple.ca>' && back.disposition === 'deleted' && parseMdn(report).disposition === 'displayed'
        && mdnPart({ attachments: [{ type: 'text/plain' }, { type: 'message/disposition-notification', blobId: 'm' }] })?.blobId === 'm' && !mdnPart({ attachments: [] }),
        'accusé reçu : qui, quel message, ouvert ou supprimé (lignes repliées comprises)', back);
      // Conversation ignorée : reconnue à son numéro, ou à ce à quoi le message répond ; seulement celles du compte.
      const list = [{ a: '/api/a/x|a1', t: ['T1'], m: ['racine@x'] }, { a: '/api/a/y|b2', t: ['T9'], m: ['autre@x'] }, null, { a: 3 }];
      ok(matchOf(ignoredIn(list, 'a1'), { threadId: 'T1' })?.t[0] === 'T1' && !!matchOf(ignoredIn(list, 'a1'), { threadId: 'T7', inReplyTo: null, references: ['racine@x'] })
        && !matchOf(ignoredIn(list, 'a1'), { threadId: 'T9', references: ['autre@x'] }) && !matchOf(list, { threadId: 'T5' }) && ignoredIn(null, 'a1').length === 0 && ignoredIn(list, 'b2').length === 1
        && topicOf('RE: TR : Re[2]: Fil bavard') === 'Fil bavard' && topicOf('AW: Sitzung') === 'Sitzung' && topicOf('Reprise du projet') === 'Reprise du projet' && topicOf(null) === '',
        'conversation ignorée : par son numéro ou par ce à quoi le message répond, seulement dans son compte');
    }
    // Agenda et contacts Google par OAuth, sur demande de l'administrateur : seuls ceux que la personne a permis sont reliés.
    {
      const { createOauth } = await import('../lib/oauth.js'), keep = { ...process.env };
      Object.assign(process.env, { PUBLIC_URL: 'https://harfang.exemple.test', OAUTH_GOOGLE_CLIENT_ID: 'essai', OAUTH_GOOGLE_AGENDA: 'on' });
      const g = createOauth({ HttpError: Refus }), part = g.davOf('google', 'a.b+c@gmail.com', 'openid https://mail.google.com/ https://www.googleapis.com/auth/calendar'), all = g.davOf('google', 'x@gmail.com', '');
      delete process.env.OAUTH_GOOGLE_AGENDA;
      const plain = createOauth({ HttpError: Refus });
      for (const k of ['PUBLIC_URL', 'OAUTH_GOOGLE_CLIENT_ID']) { if (k in keep) process.env[k] = keep[k]; else delete process.env[k]; }
      ok(/auth\/calendar/.test(g.OAUTH.google.scope) && /auth\/carddav/.test(g.OAUTH.google.scope) && part.calUrl === 'https://apidata.googleusercontent.com/caldav/v2/a.b%2Bc@gmail.com/user' && part.cardUrl === ''
        && all.cardUrl === 'https://www.googleapis.com/.well-known/carddav' && !/calendar/.test(plain.OAUTH.google.scope) && !Object.keys(plain.davOf('google', 'x@gmail.com', '')).length,
      'Google par OAuth : l’agenda et les contacts sur demande de l’administrateur, selon ce que la personne permet', [part, all, plain.OAUTH.google.scope]);
    }
    // Le serveur d'agenda d'un compte relié par OAuth reçoit le jeton du moment, jamais de mot de passe ; un refus dit de se reconnecter.
    {
      const { createDav } = await import('../lib/dav.js'), heard = [];
      const davSrv = http.createServer((q, s) => { const chunks = []; q.on('data', (c) => chunks.push(c)); q.on('end', () => {
        heard.push(q.headers.authorization || '');
        if (q.headers.authorization === 'Bearer retire') { s.writeHead(403); return s.end(); }
        if (q.url.startsWith('/.well-known/')) { s.writeHead(404); return s.end(); }
        const body = Buffer.concat(chunks).toString(), one = (href, prop) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${prop}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
        const xml = (inner) => { s.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' }); s.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${inner}</d:multistatus>`); };
        if (q.method === 'REPORT') return xml('');
        if (/current-user-principal/.test(body)) return xml(one(q.url, '<d:current-user-principal><d:href>/dav/moi/</d:href></d:current-user-principal>'));
        if (/calendar-home-set/.test(body)) return xml(one('/dav/moi/', '<c:calendar-home-set><d:href>/dav/moi/cal/</d:href></c:calendar-home-set>'));
        xml(one('/dav/moi/cal/', '<d:resourcetype><d:collection/></d:resourcetype>') + one('/dav/moi/cal/perso/', '<d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Perso</d:displayname>'));
      }); });
      await new Promise((go) => davSrv.listen(0, '127.0.0.1', go));
      const D = `http://127.0.0.1:${davSrv.address().port}/dav/`;
      let tok = 'jeton-1';
      const dav = createDav({ calUrl: D, cardUrl: '', user: 'x@exemple.test', pass: '', token: () => tok });
      const cals = await dav.call('Calendar/get', {}, 'a'), first = heard.length;
      tok = 'jeton-2';
      await dav.call('CalendarEvent/query', { filter: {} }, 'a');
      const second = heard.length;
      tok = 'retire';
      const no = await createDav({ calUrl: D, cardUrl: '', user: 'x@exemple.test', pass: '', token: () => tok }).call('Calendar/get', {}, 'a').catch((e) => e);
      ok(cals.list.map((c) => c.name).join() === 'Perso' && heard.slice(0, first).every((h) => h === 'Bearer jeton-1') && heard.slice(first, second).every((h) => h === 'Bearer jeton-2') && first < second
        && !heard.some((h) => /^Basic/.test(h)) && no?.status === 401 && /reconnectez le compte/.test(no.message), 'agenda relié par OAuth : le jeton du moment, jamais de mot de passe ; un refus dit de se reconnecter', [heard, no?.message]);
      davSrv.close();
    }
    // Relais d'images
    const iso = (brands) => Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftyp' + brands, 'latin1')]);
    ok(sniff(Buffer.from('89504e470d0a1a0a', 'hex')) === 'image/png' && sniff(Buffer.from('ffd8ffe000104a46', 'hex')) === 'image/jpeg' && sniff(Buffer.from('GIF89a')) === 'image/gif'
      && sniff(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1')) === 'image/webp' && sniff(iso('avif\0\0\0\0avifmif1')) === 'image/avif' && sniff(iso('mp42\0\0\0\0isommp42')) === ''
      && sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')) === '' && sniff(Buffer.from('<!doctype html>')) === '' && sniff(Buffer.from('GIF')) === '', 'relais : une image se reconnaît à ses premiers octets ; un SVG, une page, une vidéo, non');
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(300, 7)]), asked = [];
    let live = 0, most = 0;
    const imgSrv = http.createServer((q, s) => {
      asked.push(q.headers);
      const send = (head, body) => { s.writeHead(200, head); s.end(body); };
      switch (q.url) {
        case '/a.png': return send({ 'Content-Type': 'text/html', 'Set-Cookie': 'suivi=1' }, png);
        case '/gz': return send({ 'Content-Encoding': 'gzip' }, zlib.gzipSync(png));
        case '/page': return send({ 'Content-Type': 'image/png' }, '<html><script>alert(1)</script>');
        case '/svg': return send({ 'Content-Type': 'image/svg+xml' }, '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
        case '/annonce': return send({ 'Content-Length': String(50e6) }, png);
        case '/gros': { s.writeHead(200); s.write(png); let n = 0; const more = () => { while (n++ < 12) if (!s.write(Buffer.alloc(1e6))) return void s.once('drain', more); s.end(); }; return more(); }
        case '/loin': s.writeHead(302, { Location: '/a.png' }); return s.end();
        case '/boucle': s.writeHead(302, { Location: '/boucle' }); return s.end();
        case '/ftp': s.writeHead(301, { Location: 'ftp://x.test/a.png' }); return s.end();
        case '/lent': return void setTimeout(() => send({}, png), 1500);
        default:
          if (q.url.startsWith('/n')) { live++; most = Math.max(most, live); return void setTimeout(() => { live--; send({}, png); }, 40); }
          s.writeHead(404); return s.end();
      }
    });
    await new Promise((go) => imgSrv.listen(0, '127.0.0.1', go));
    const IP = imgSrv.address().port, I = 'http://127.0.0.1:' + IP;
    const relayAt = async (env, wait) => {
      const relay = createRelay({ HttpError: Refus, env, wait });
      const srv = http.createServer((q, s) => relay.serve(q, s, new URL(q.url, 'http://x'), 'p').catch((e) => { s.writeHead(e.status || 500); s.end(); }));
      await new Promise((go) => srv.listen(0, '127.0.0.1', go));
      const at = `http://127.0.0.1:${srv.address().port}/api/img?u=`;
      return { relay, srv, get: (u, init) => fetch(at + encodeURIComponent(u), init), code: async (u) => (await fetch(at + encodeURIComponent(u))).status };
    };
    const shut = await relayAt({}), open = await relayAt({ IMAGE_PROXY_PRIVATE: 'on' }, 500), none = await relayAt({ IMAGE_PROXY: 'off' });
    const before = asked.length, inner = [];
    for (const u of [I + '/a.png', `http://localhost:${IP}/a.png`, `http://[::ffff:127.0.0.1]:${IP}/a.png`, `http://[::1]:${IP}/a.png`, `http://0x7f000001:${IP}/a.png`, `http://2130706433:${IP}/a.png`, 'http://169.254.169.254/latest/meta-data/']) inner.push(await shut.code(u));
    ok(inner.every((x) => x === 403) && asked.length === before, 'relais : une adresse de la maison, ou du serveur lui-même, est refusée sans être demandée', inner);
    let pic = await open.get(I + '/a.png', { headers: { Cookie: 'harfang=secret', Authorization: 'Basic eDp5' } });
    const got = Buffer.from(await pic.arrayBuffer()), sent = asked.at(-1);
    ok(pic.status === 200 && pic.headers.get('content-type') === 'image/png' && got.equals(png) && /default-src 'none'; sandbox/.test(pic.headers.get('content-security-policy')) && /^private, max-age=\d{5,}/.test(pic.headers.get('cache-control')) && !pic.headers.get('set-cookie'),
      'relais : l’image arrive, reconnue comme PNG quoi qu’en dise son serveur, sans ses témoins, et sans pouvoir rien exécuter', [pic.status, ...pic.headers]);
    ok(!sent.cookie && !sent.authorization && !sent.referer && /Harfang/.test(sent['user-agent']) && /image\/webp/.test(sent.accept), '… son serveur ne reçoit rien de la personne : ni témoin, ni « Referer », ni identité', sent);
    const codes = [];
    for (const u of ['/gz', '/page', '/svg', '/annonce', '/gros', '/loin', '/boucle', '/ftp', '/absente', '/lent']) codes.push(await open.code(I + u));
    ok(codes.join() === '200,415,415,413,413,200,404,404,404,404', 'relais : compressée, elle passe ; une page ou un SVG, non ; trop grosse (annoncée ou non), non ; une redirection se suit, pas en boucle ni hors du Web ; absente ou trop lente : rien', codes);
    const bad = [];
    for (const u of ['', '/a.png', 'ftp://x.test/a.png', 'http://moi:secret@x.test/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'http://x.test/' + 'a'.repeat(4001)]) bad.push(await open.code(u));
    pic = await open.get(I + '/a.png', { method: 'HEAD' });
    const post = await open.get(I + '/a.png', { method: 'POST' });
    ok(bad.every((x) => x === 400) && pic.status === 200 && Number(pic.headers.get('content-length')) === png.length && post.status === 405, 'relais : une adresse mal formée, hors du Web, avec un mot de passe ou trop longue est refusée ; HEAD répond sans l’image ; rien d’autre que lire', [bad, pic.status, post.status]);
    const many = await Promise.all(Array.from({ length: 20 }, (_, i) => open.code(`${I}/n${i}`)));
    ok(many.every((x) => x === 200) && most <= 8 && most > 1, 'relais : une lettre pleine d’images : chacune attend son tour, toutes arrivent', [many, most]);
    ok(none.relay.off && !open.relay.off && (await none.code(I + '/a.png')) === 404, 'IMAGE_PROXY=off : pas de relais');
    imgSrv.closeAllConnections(); imgSrv.close(); [shut, open, none].forEach((x) => x.srv.close());
    // Images permises
    ok(listedFor(['ami@x.test', '@exemple.org'], ' Ami@X.test ') && listedFor(['@exemple.org'], 'a@infolettre.exemple.org') && listedFor(['@exemple.org'], 'a@exemple.org') && !listedFor(['@exemple.org'], 'a@autreexemple.org')
      && !listedFor(['@exemple.org'], 'a@exemple.org.ailleurs.test') && !listedFor(['ami@x.test'], 'autre@x.test') && !listedFor(['@x.test'], 'x.test') && !listedFor(null, 'a@x.test'), 'images permises : une adresse, ou un domaine avec ses sous-domaines, rien d’autre');
    const houses = ['nouvelles@infolettre.librairie.test', 'a@ville.quebec.qc.ca', 'x@gmail.com', 'x@videotron.ca', 'x@hotmail.co.uk', 'x@abc.privaterelay.appleid.com', 'x@[192.0.2.1]', 'x@192.0.2.1', 'x@localhost', 'x@qc.ca', 'x@'].map(imageHouse);
    ok(houses.join() === 'librairie.test,quebec.qc.ca,,,,,,,,,' && OPEN_MAIL.has('gmail.com'), '… le domaine proposé est celui de la maison, jamais celui d’un service ouvert à tous ni un suffixe', houses);
    // Anniversaires (vCard 3 et 4)
    const card = (v, b) => ['BEGIN:VCARD', 'VERSION:' + v, 'UID:u1', 'FN:Léa', 'N:;Léa;;;', ...b, 'PHOTO:x', 'END:VCARD', ''].join('\r\n');
    const c3 = card('3.0', ['BDAY;VALUE=date:1985-04-12']), j3 = cardToJs(c3, 'i', 'b'), c4 = card('4.0', ['BDAY:--0412']), j4 = cardToJs(c4, 'i', 'b');
    const set = jsToCard({ ...j3, anniversaries: { b1: { kind: 'birth', date: { year: 1990, month: 2, day: 3 } } } }, c3).text, gone = jsToCard({ ...j3, anniversaries: null }, c3).text;
    ok(Object.values(j3.anniversaries || {})[0]?.date?.year === 1985 && Object.values(j4.anniversaries || {})[0]?.date?.month === 4 && /BDAY.*1990-?02-?03/.test(set) && !/BDAY/.test(gone) && /PHOTO:x/.test(set), 'l’anniversaire d’un contact se lit et s’écrit (vCard 3 et 4), le reste de la fiche intact', [j3.anniversaries, set.match(/BDAY.*/)?.[0]]);
    {
      // Photos des fiches (dans leur bloc : leurs noms ne gênent pas ceux d'à côté)
      const PNG1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const pm = [photoMedia(';ENCODING=B;TYPE=PNG', PNG1), photoMedia(';PNG;BASE64', PNG1), photoMedia(';ENCODING=BASE64', '/9j/4AAQ'), photoMedia('', 'data:image/png;base64,' + PNG1.slice(0, 40) + '\n ' + PNG1.slice(40)),
        photoMedia(';VALUE=URI', 'https://exemple.test/a.jpg'), photoMedia(';ENCODING=B;TYPE=JPEG', 'pas une image !'), photoMedia('', 'javascript:alert(1)'), photoMedia('', 'data:image/svg+xml;base64,PHN2Zz4=')];
      ok(pm[0]?.uri === 'data:image/png;base64,' + PNG1 && pm[1]?.mediaType === 'image/png' && pm[2]?.uri === 'data:image/jpeg;base64,/9j/4AAQ' && pm[3]?.uri === 'data:image/png;base64,' + PNG1
        && pm[4]?.uri === 'https://exemple.test/a.jpg' && pm.slice(5).every((x) => x === null), 'photo d’une fiche : jointe en base64 (vCard 2.1, 3.0) ou en « data: » (4.0) ; type deviné au besoin ; une image qui n’en est pas une, ou un SVG, refusés', pm.map((x) => x?.uri?.slice(0, 30) ?? null));
      ok(photoOf({ media: { m: pm[4] } }) === null && photoOf({ media: { m: { kind: 'photo', blobId: 'B1', mediaType: 'image/png' } } })?.blobId === 'B1' && photoOf({ media: { m: { kind: 'logo', uri: pm[0].uri } } }) === null && photoOf({ media: { m: pm[0] } })?.uri === pm[0].uri,
        '… une photo sur le Web n’est jamais chargée (le site saurait qu’on regarde la fiche) ; un logo n’est pas une photo');
      const swapped = withPhoto({ l: { kind: 'logo', uri: 'x' }, p1: { kind: 'photo', uri: 'vieille' } }, 'data:image/jpeg;base64,AAAA');
      ok(swapped.l?.kind === 'logo' && Object.values(swapped).filter((m) => m.kind === 'photo').map((m) => m.uri + ' ' + m.mediaType).join() === 'data:image/jpeg;base64,AAAA image/jpeg' && withPhoto({ p1: { kind: 'photo', uri: 'x' } }, '') === null
        && /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(newUid()), '… changer ou retirer la photo laisse le reste ; une nouvelle fiche reçoit un numéro (UUID)', swapped);
      // Groupes : vCard 4 et Apple, dans un fichier
      const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'UID:AAA-111', 'FN:Paul Voisin', 'EMAIL:paul@voisins.test', 'PHOTO;ENCODING=b;TYPE=PNG:iVBORw0KGgo' + 'A'.repeat(3000), 'END:VCARD',
        'BEGIN:VCARD', 'VERSION:4.0', 'UID:urn:uuid:bbb-222', 'FN:Rita Voisine', 'EMAIL:rita@voisins.test', 'END:VCARD',
        'BEGIN:VCARD', 'VERSION:3.0', 'UID:G1', 'FN:Voisins', 'N:Voisins;;;;', 'X-ADDRESSBOOKSERVER-KIND:group', 'X-ADDRESSBOOKSERVER-MEMBER:urn:uuid:aaa-111', 'X-ADDRESSBOOKSERVER-MEMBER:urn:uuid:BBB-222', 'X-ADDRESSBOOKSERVER-MEMBER:urn:uuid:perdu', 'END:VCARD',
        'BEGIN:VCARD', 'VERSION:4.0', 'KIND:group', 'FN:Tous', 'MEMBER:urn:uuid:G1', 'MEMBER:mailto:cousin@ailleurs.test', 'END:VCARD', ''].join('\r\n');
      const book = readCards(vcf), [paul, rita, voisins, tous] = book, back = readCards(writeCards(book));
      ok(book.length === 4 && paul.uid === 'AAA-111' && paul.media?.p1?.uri?.length === 3033 && voisins.kind === 'group' && Object.keys(voisins.members).length === 3 && tous.kind === 'group' && tous.members['mailto:cousin@ailleurs.test']
        && membersOf(voisins, book).map((m) => m.card?.name.full).join() === 'Paul Voisin,Rita Voisine' && holds(voisins, rita) && !holds(voisins, { uid: 'zzz' })
        && peopleOf(tous, book).map((p) => p.email).join() === 'cousin@ailleurs.test,paul@voisins.test,rita@voisins.test', 'groupes : à la façon d’Apple ou de vCard 4 ; un membre se retrouve par son numéro (majuscules, « urn:uuid: ») ou son adresse ; un groupe dans le groupe se déplie ; un membre disparu est ignoré',
        [book.map((c) => c.kind + ':' + c.name.full), membersOf(voisins, book).map((m) => m.key), peopleOf(tous, book)]);
      ok(back.length === 4 && JSON.stringify(back.map(cardKey)) === JSON.stringify(book.map(cardKey)) && back[0].media?.p1?.uri === paul.media.p1.uri && back[0].uid === 'AAA-111' && back[2].members['urn:uuid:BBB-222'] && writeCards(book).split('\r\n').every((l) => l.length <= 75),
        '… et un fichier exporté se relit pareil : groupes, membres, numéros et photo (lignes repliées à 75 octets)', back.map((c) => [c.name.full, Object.keys(c.members || {})]));
      // Groupes et photos sur un serveur CardDAV : seules les lignes qui changent sont récrites
      const apple = ['BEGIN:VCARD', 'VERSION:3.0', 'UID:G1', 'FN:Voisins', 'N:Voisins;;;;', 'X-ADDRESSBOOKSERVER-KIND:group', 'X-ADDRESSBOOKSERVER-MEMBER:urn:uuid:aaa-111', 'X-AUTRE:gardé', 'END:VCARD', ''].join('\r\n');
      const jg = cardToJs(apple, 'g', 'b'), grown = jsToCard({ ...jg, members: { ...jg.members, 'urn:uuid:ccc-333': true } }, apple).text, still = jsToCard(jg, apple).text, count = (s, re) => (s.match(re) || []).length;
      const fresh = jsToCard({ kind: 'group', uid: 'urn:uuid:1234', name: { full: 'Nouveau' }, members: { 'urn:uuid:aaa-111': true } }).text;
      ok(jg.kind === 'group' && jg.uid === 'G1' && Object.keys(jg.members).join() === 'urn:uuid:aaa-111' && count(grown, /X-ADDRESSBOOKSERVER-MEMBER:/g) === 2 && /MEMBER:urn:uuid:ccc-333/.test(grown) && count(grown, /X-ADDRESSBOOKSERVER-KIND:group/g) === 1 && /X-AUTRE:gardé/.test(grown)
        && count(still, /X-ADDRESSBOOKSERVER-MEMBER:/g) === 1 && count(still, /KIND:group/g) === 1 && /UID:urn:uuid:1234/.test(fresh) && /X-ADDRESSBOOKSERVER-KIND:group/.test(fresh) && /MEMBER:urn:uuid:aaa-111/.test(fresh),
        'CardDAV : un groupe se lit et s’écrit à la façon de sa fiche ; un membre ajouté s’ajoute, le reste ne bouge pas ; une nouvelle fiche garde son numéro', [grown, fresh]);
      const p3 = ['BEGIN:VCARD', 'VERSION:3.0', 'UID:u2', 'FN:Léa', 'PHOTO;VALUE=uri:https://exemple.test/vieille.jpg', 'END:VCARD', ''].join('\r\n'), jp = cardToJs(p3, 'i', 'b');
      const p4 = ['BEGIN:VCARD', 'VERSION:4.0', 'UID:u3', 'FN:Léa', 'END:VCARD', ''].join('\r\n'), jpg = 'data:image/jpeg;base64,/9j/AAAA';
      const put = jsToCard({ ...jp, media: withPhoto(jp.media, jpg) }, p3).text, off = jsToCard({ ...jp, media: withPhoto(jp.media, '') }, p3).text, same = jsToCard(jp, p3).text, put4 = jsToCard({ ...cardToJs(p4, 'i', 'b'), media: withPhoto(null, jpg) }, p4).text;
      ok(photoOf(jp) === null && /PHOTO;ENCODING=b;TYPE=JPEG:\/9j\/AAAA/.test(put) && !/vieille/.test(put) && !/PHOTO/.test(off) && count(same, /PHOTO;VALUE=uri:https:\/\/exemple\.test\/vieille\.jpg/g) === 1 && /PHOTO:data:image\/jpeg;base64,\/9j\/AAAA/.test(put4)
        && cardToJs(put, 'i', 'b').media?.p1?.uri === jpg, '… une photo s’ajoute, se change ou s’enlève (vCard 3 en base64, vCard 4 en « data: ») ; inchangée, sa ligne reste telle quelle', [put, put4]);
      // Doublons
      const A = { id: 'a', uid: 'urn:uuid:A', name: { full: 'Léa Fortin' }, emails: { e1: { address: 'lea@exemple.test' } }, media: { p1: pm[0] }, updated: '2026-01-01T00:00:00Z' };
      const B = { id: 'b', uid: 'urn:uuid:B', name: { full: 'Fortin, Léa' }, emails: { e1: { address: 'LEA@exemple.test' } }, phones: { p1: { number: '+1 418 555-0199' } }, notes: { n1: { note: 'Rencontrée au chalet' } }, titles: { t1: { name: 'Menuisière' } } };
      const C = { id: 'c', name: { full: 'L. F.' }, phones: { p1: { number: '(418) 555-0199' } }, notes: { n1: { note: 'Voisine de Maude' } } };
      const D = { id: 'd', uid: 'urn:uuid:D', name: { full: 'Maude Gagnon' }, emails: { e1: { address: 'maude@exemple.test' } } };
      const E = { id: 'e', name: { full: 'Bo' }, phones: { p1: { number: '555' } } }, F = { id: 'f', name: { full: 'Bo' }, phones: { p1: { number: '555' } } };
      const G = { id: 'g', kind: 'group', uid: 'urn:uuid:G', name: { full: 'Famille' }, members: { 'urn:uuid:A': true, 'mailto:lea@exemple.test': true, 'urn:uuid:D': true, 'mailto:cousin@ailleurs.test': true } };
      const dups = duplicates([A, B, C, D, E, F, G]), m = mergeCards(dups[0]?.cards || [A]), moved = regroup([G], [m]);
      ok(dups.length === 1 && dups[0].cards.map((c) => c.id).sort().join() === 'a,b,c' && dups[0].reasons.join() === 'email,phone,name' && keeperOf(dups[0].cards) === B,
        'doublons : même adresse (majuscules ou non), même numéro (écrit autrement), même nom (dans l’autre ordre, sans accents) ; un nom ou un numéro trop court ne prouve rien ; un groupe n’est pas un doublon', dups.map((d) => [d.cards.map((c) => c.id), d.reasons]));
      ok(m.keep === B && m.gone.map((c) => c.id).join() === 'c,a' && Object.values(m.patch.emails || {}).map((e) => e.address).join() === 'lea@exemple.test' && !m.patch.phones && m.patch.notes?.n1?.note === 'Rencontrée au chalet\n\nVoisine de Maude' && m.patch.media?.p1?.uri === pm[0].uri && !m.patch.name
        && JSON.stringify(Object.keys(moved.g?.members || {})) === JSON.stringify(['urn:uuid:B', 'urn:uuid:D', 'mailto:cousin@ailleurs.test']), '… la fusion garde la fiche la plus remplie, y ajoute ce qui manque (adresse en minuscules, notes bout à bout, photo) ; les groupes citent ensuite la fiche gardée, une seule fois', [m.patch, moved]);
    }
    // Une date dans un message
    const base = new Date(2026, 11, 1, 9, 0), at = (text) => { const m = findMoment(text, base); return m ? `${m.start.getMonth() + 1}-${m.start.getDate()} ${m.allDay ? 'jour' : m.start.getHours() + ':' + String(m.start.getMinutes()).padStart(2, '0')}` : 'rien'; };
    const said = [['Rendez-vous mardi 8 décembre à 14 h 30', '12-8 14:30'], ['on se voit demain à midi ?', '12-2 12:00'], ['Meeting on December 8th at 2:30 pm', '12-8 14:30'], ['Facture de 14 h de travail', 'rien'], ['Merci !\n\nLe lun. 30 nov. 2026 à 10:12, Léa a écrit :\n> réunion le 8 décembre à 14 h', 'rien'], ['Réunion le 1er février 2027', '2-1 jour']].map(([t, want]) => [at(t), want]);
    let slow = performance.now(); findMoment('le 1 '.repeat(20000), base); findMoment('mardi '.repeat(20000), base); slow = performance.now() - slow;
    ok(said.every(([g, w]) => g === w) && slow < 1500, 'une date se lit dans un message (français et anglais), pas dans un message cité, ni dans « 14 h de travail » ; un long texte ne s’emballe pas', [said, Math.round(slow)]);
    // L'ajout rapide, en mots simples (vendredi 4 décembre 2026, 10 h)
    {
      const now = new Date(2026, 11, 4, 10, 0), p2 = (n) => String(n).padStart(2, '0'), d = (x, all) => (x ? `${x.getMonth() + 1}-${x.getDate()}${all ? '' : ' ' + x.getHours() + ':' + p2(x.getMinutes())}` : '-');
      const read = (text, o = {}) => { const r = readLine(text, now, o), rr = r.rule; return `${r.title}|${d(r.start, r.allDay)}|${d(r.end, r.allDay)}${rr ? `|${rr.frequency}${rr.interval ? '/' + rr.interval : ''}${rr.byDay ? ' ' + rr.byDay.map((x) => (x.nthOfPeriod || '') + x.day).join(',') : ''}${rr.byMonthDay ? ' ' + rr.byMonthDay : ''}${rr.count ? ' x' + rr.count : ''}${rr.until ? ' ≤' + rr.until.slice(0, 10) : ''}` : ''}${r.place ? '|@' + r.place : ''}`; };
      const lines = [
        ['Dentiste mardi 14 h 30', 'Dentiste|12-8 14:30|12-8 15:30'], ['Souper vendredi 18 h @ Chez Paul', 'Souper|12-11 18:00|12-11 19:00|@Chez Paul'],
        ['Réunion demain de 9 h à 10 h 30', 'Réunion|12-5 9:00|12-5 10:30'], ['Appeler Paul 9 h', 'Appeler Paul|12-5 9:00|12-5 10:00'], ['Dentiste 2 h', 'Dentiste|12-4 14:00|12-4 15:00'],
        ['Vol 6 h du matin le 12 décembre', 'Vol|12-12 6:00|12-12 7:00'], ['Party 22 h à 1 h', 'Party|12-4 22:00|12-5 1:00'], ['Vacances du 30 décembre au 2 janvier', 'Vacances|12-30|1-2'],
        ['Yoga tous les lundis et mercredis à 18 h', 'Yoga|12-7 18:00|12-7 19:00|weekly mo,we'], ['Payer le loyer le 1er du mois', 'Payer le loyer|1-1|1-1|monthly 1'],
        ['Réunion le premier lundi du mois 9 h', 'Réunion|12-7 9:00|12-7 10:00|monthly 1mo'], ['Lecture un lundi sur deux 19 h', 'Lecture|12-7 19:00|12-7 20:00|weekly/2 mo'],
        ['Yoga chaque lundi jusqu’au 21 décembre', 'Yoga|12-7|12-7|weekly mo ≤2026-12-21'], ['Pilule tous les jours 8 h 10 fois', 'Pilule|12-5 8:00|12-5 9:00|daily x10'],
        ['Réunion lundi 10 h pendant 2 h', 'Réunion|12-7 10:00|12-7 12:00'], ['Rappeler le client dans 2 heures', 'Rappeler le client|12-4 12:00|12-4 13:00'],
        ['Chalet en fin de semaine', 'Chalet|12-5|12-6'], ['Hockey jeudi soir', 'Hockey|12-10 19:00|12-10 20:00'], ['Demain : appeler maman', 'Appeler maman|12-5|12-5'],
        ['Gym every monday 7pm', 'Gym|12-7 19:00|12-7 20:00|weekly mo', { en: true }], ['Lunch 12/15 noon', 'Lunch|12-15 12:00|12-15 13:00', { en: true }], ['Conference 2-3pm', 'Conference|12-4 14:00|12-4 15:00', { en: true }],
        ['Payer Hydro avant le 20', 'Payer Hydro|12-20|12-20', { task: true }], ['Étudier demain pendant 2 h', 'Étudier pendant 2 h|12-5|12-5', { task: true }],
        // Ce qui ne dit pas quand reste le titre, tel quel.
        ['Lire « Vendredi ou la vie sauvage »', 'Lire « Vendredi ou la vie sauvage »|-|-'], ['Facture du 2 décembre', 'Facture du 2 décembre|-|-'], ["Le 5 à 7 de l'équipe", "Le 5 à 7 de l'équipe|-|-"],
        ['Rapport mensuel vendredi', 'Rapport mensuel|12-11|12-11'], ['Weekly report friday', 'Weekly report|12-11|12-11', { en: true }], ['Après-midi au spa demain', 'Après-midi au spa|12-5|12-5'],
        ['Écrire à paul@exemple.com demain', 'Écrire à paul@exemple.com|12-5|12-5'], ['Visite https://exemple.com/2026/12/04 demain', 'Visite https://exemple.com/2026/12/04|12-5|12-5'],
        ['Réserver pour 4 personnes', 'Réserver pour 4 personnes|-|-'], ['Le Mans 24 h', 'Le Mans 24 h|-|-'], ['Souper @ Chez Paul', 'Souper|-|-|@Chez Paul'],
      ].map(([text, want, o]) => [read(text, o), want]);
      let slow = performance.now(); for (let i = 0; i < 40; i++) readLine('le 1 mardi 2 h à '.repeat(80), now); slow = performance.now() - slow;
      ok(lines.every(([g, w]) => g === w) && slow < 1500, 'ajout rapide : le jour, l’heure, la fin ou la durée, la répétition et le lieu se lisent dans une ligne (français et anglais) ; ce qui ne dit pas quand reste le titre', [lines.filter(([g, w]) => g !== w), Math.round(slow)]);
    }
    // .mbox
    const B = (s) => Buffer.from(s, 'latin1'), T = (u) => Buffer.from(u).toString('latin1');
    const msgs = ['From: a@x\r\nSubject: un\r\nMessage-ID: <1@x>\r\n\r\nBonjour\r\nFrom ici à là\r\n>From déjà\r\n', 'Subject: deux\r\nMessage-ID: <2@x>\r\n\r\nsans retour à la fin'];
    const file = Buffer.concat(msgs.map((m, i) => Buffer.from(mboxEntry(B(m), { from: 'a@x.test', receivedAt: `2026-12-0${i + 1}T10:11:12Z`, keywords: i ? {} : { $seen: true, $flagged: true } }))));
    const readAll = (buf, size) => { const s = splitter(), out = []; for (let i = 0; i < buf.length; i += size) out.push(...s.push(buf.subarray(i, i + size))); out.push(...s.end()); return out.map((x) => tidyMessage(x.data, x.line)); };
    const whole = readAll(file, 1e9), bits = readAll(file, 3);
    ok(whole.length === 2 && T(whole[0].data).includes('\r\nFrom ici à là\r\n>From déjà\r\n') && whole[1].receivedAt === '2026-12-02T10:11:12Z' && Object.keys(whole[0].keywords).sort().join() === '$flagged,$seen' && JSON.stringify(bits.map((x) => T(x.data))) === JSON.stringify(whole.map((x) => T(x.data))), '.mbox : un aller-retour rend les messages tels quels, avec leur date et leurs marques, même lus par petits bouts');
    const tb = readAll(B('From - Tue Dec 01 22:30:44 2026\r\nX-Mozilla-Status: 0007\r\nSubject: tb\r\nMessage-ID: <tb@x>\r\n\r\nTexte\r\n\r\nFrom - Tue Dec 01 23:30:44 2026\r\nX-Mozilla-Status: 0008\r\nSubject: effacé\r\n\r\nx\r\n'), 1e9);
    ok(tb.length === 2 && Object.keys(tb[0].keywords).sort().join() === '$answered,$flagged,$seen' && tb[1].gone && !/Mozilla/.test(T(tb[0].data)), '… celui de Thunderbird : ses marques lues, ses messages effacés laissés de côté', tb.map((x) => [x.keywords, x.gone]));
    // À faire
    ok(dueOf({ keywords: todoWords('2026-12-04T14:30') }) === '2026-12-04T14:30' && dueGroup('2026-12-04', '2026-12-04T10:00') === 'today' && dueGroup('2026-12-03', '2026-12-04T10:00') === 'late' && dueGroup('2026-12-04T09:00', '2026-12-04T10:00') === 'late' && dueNow('2026-12-04', '2026-12-04T09:00') && !dueNow('2026-12-04', '2026-12-04T08:59') && !dueNow('2026-12-01', '2026-12-04T10:00'), '« À faire » : l’échéance, son groupe, et le moment du rappel (neuf heures, sans fuseau)');
    // D'un compte à l'autre
    const box = (role, list) => ({ role, list }), acc = (name, boxes, calls = []) => {
      const mails = new Map(Object.values(boxes).flatMap((b) => b.list.map((e) => [e.id, e])));
      return { accountId: name, most: 1e6, calls, mails,
        call: async (cs) => cs.map(([n, a, tag]) => { calls.push(n); if (n === 'Mailbox/get') return [n, { list: Object.entries(boxes).map(([id, b]) => ({ id, role: b.role })) }, tag];
          if (n === 'Email/get') return [n, { list: a.ids.map((id) => mails.get(id)).filter(Boolean) }, tag];
          if (n === 'Email/import') { const o = a.emails.m; if (o.blobId === 'refus') return [n, { notCreated: { m: { type: 'tooLarge' } } }, tag]; const id = 'n' + mails.size; mails.set(id, { id, ...o }); return [n, { created: { m: { id } } }, tag]; }
          if (n === 'Email/set') { for (const [id, p] of Object.entries(a.update || {})) mails.get(id).mailboxIds = p.mailboxIds; return [n, { updated: Object.fromEntries(Object.keys(a.update || {}).map((id) => [id, null])) }, tag]; }
          return ['error', { type: 'unknownMethod' }, tag]; }),
        download: async (blobId) => Buffer.from('message ' + blobId), upload: async (data) => ({ blobId: String(data).endsWith('refus') ? 'refus' : 'b' + data.length }) };
    };
    const from = acc('A', { in: box('inbox', [{ id: 'e1', blobId: 'x1', size: 10, receivedAt: '2020-01-02T03:04:05Z', keywords: { $seen: true, $flagged: true, 'harfang-snooze-1': true, $hasattachment: true }, mailboxIds: { in: true }, messageId: ['m1'] }, { id: 'e2', blobId: 'refus', size: 10, receivedAt: '2020-01-02T03:04:05Z', keywords: {}, mailboxIds: { in: true } }]), tr: box('trash', []) });
    const to = acc('B', { arc: box('archive', []) });
    const out = await transfer({ from, to, ids: ['e1', 'e2', 'e3'], mailbox: 'arc', move: true });
    const landed = [...to.mails.values()][0];
    ok(Object.keys(out.done).join() === 'e1' && out.failed.e2 && out.failed.e3 && landed.receivedAt === '2020-01-02T03:04:05Z' && Object.keys(landed.keywords).sort().join() === '$flagged,$seen' && from.mails.get('e1').mailboxIds.tr && from.mails.get('e2').mailboxIds.in, 'd’un compte à l’autre : même date, mêmes marques (pas celles qui ne valent que là-bas) ; seul ce qui est arrivé quitte le premier, pour sa corbeille', [out, landed]);
  }

  // ===================================================================================================
  // Ce que dit un message
  // ===================================================================================================
  const theirs = ['Merci pour la pièce jointe.', 'J’ai bien reçu votre pièce jointe.', 'Je n’arrive pas à ouvrir la pièce jointe.', 'Peux-tu me renvoyer le document joint ?', 'Il n’y avait pas de pièce jointe à ton message.', 'Vous avez oublié la pièce jointe', 'Pouvez-vous m’envoyer la facture en pièce jointe ?', 'Thanks for the attachment.', 'I could not open the attached file.', 'Could you send the attachment again?', 'Je joins ma voix à la tienne.', 'He is attached to his house.', 'en annexe de la loi', ''];
  const ours = ['Ci-joint le devis.', 'Merci pour ton message, je t’envoie le rapport en pièce jointe.', 'Veuillez trouver ci-joint le rapport, merci.', 'Pouvez-vous signer le document ci-joint ?', 'Désolé, j’ai oublié la pièce jointe, la voici', 'Merci de me renvoyer le formulaire ci-joint rempli', 'PJ : devis.pdf', 'Please see the attached file, thanks.', 'I’ve attached the report.', 'See the attachment', 'Vous trouverez\nci-joint le rapport'];
  ok(!theirs.some(offersFile) && ours.every(offersFile), '« Pièce jointe oubliée ? » : ce qu’on annonce, pas celle de quelqu’un d’autre', [theirs.filter(offersFile), ours.filter((x) => !offersFile(x))]);
  ok(await took(() => { for (const s of ['je vous envoie ', 'merci ', 'pas la piece ', '( ', 'a']) offersFile(s.repeat(5e4)); }) < 500, '… même dans un texte interminable');
  const P = (type, o = {}) => ({ type, blobId: 'b', name: null, ...o }), shape = (attachments, body = 'Bonjour') => shapeOf({ attachments, textBody: body ? [P('text/plain', { partId: 't' })] : [], bodyValues: { t: { value: body } } });
  ok(shape([P('application/pkcs7-signature')]).signed === 'S/MIME' && shape([P('application/pgp-signature')]).signed === 'PGP' && shape([P('application/pdf')]).signed === '', 'message signé : reconnu');
  ok(shape([P('application/pgp-encrypted'), P('application/octet-stream', { name: 'x.asc' })], '').part?.name === 'x.asc' && shape([P('application/pkcs7-mime', { name: 'smime.p7m' })], '').sealed === 'S/MIME' && shape([P('application/pkcs7-mime', { name: 'facture.xml.p7m' })]).sealed === '' && shape([], '-----BEGIN PGP MESSAGE-----\n\nx').sealed === 'PGP' && shape([], 'Il écrit :\n> -----BEGIN PGP MESSAGE-----').sealed === '', 'message chiffré : reconnu, et où est son contenu');
  ok(['text/x-amp-html', 'text/watch-html', 'application/pgp-signature', 'application/x-pkcs7-signature'].every((x) => isAside(P(x))) && !isAside(P('application/pkcs7-mime')) && !isAside(P('text/plain')), 'pièces qui ne servent qu’aux logiciels');
  ok(aloneOf({ textBody: [], htmlBody: [], attachments: [P('text/markdown')] }) && !aloneOf({ attachments: [P('text/markdown', { disposition: 'attachment' })] }) && !aloneOf({ attachments: [P('text/calendar')] }) && !aloneOf({ attachments: [P('text/rtf')] }) && !aloneOf({ textBody: [P('text/plain')], attachments: [P('text/markdown')] }), 'un texte d’un autre genre : il se lit tel quel');
  ok(inviteOf('BEGIN:VEVENT\r\nORGANIZER;CN=Zoé:mailto:2_GEZDGNBX@imip.exemple.test\r\nATTENDEE:mailto:Moi@X.test\r\nEND:VEVENT').organizer?.email === '2_GEZDGNBX@imip.exemple.test' && inviteOf('BEGIN:VEVENT\r\nATTENDEE:mailto:Moi@X.test\r\nEND:VEVENT').attendees[0].email === 'moi@x.test', 'l’adresse d’un organisateur garde ses majuscules');

  // ===================================================================================================
  // Ce que disent les notifications
  // ===================================================================================================
  const mail = { from: { name: 'Léa Fortin', email: 'lea@x.test' }, subject: 'Souper', text: 'Bonjour !\n\nOn se voit à 18 h ?', account: 'Travail' };
  const said = (o) => { const n = notice({ ...mail, ...o }); return n.title + ' | ' + n.body; };
  ok(said({ detail: 'subject' }) === 'Léa Fortin (Travail) | Souper' && said({ detail: 'sender' }) === 'Léa Fortin (Travail) | Nouveau courriel' && said({ detail: 'none', lang: 'en' }) === 'New email (Travail) | ', 'notification : l’expéditeur, son compte entre parenthèses, et pas plus que voulu', [said({ detail: 'subject' }), said({ detail: 'none', lang: 'en' })]);
  ok(said({ detail: 'start' }) === 'Léa Fortin (Travail) | Souper\nBonjour ! On se voit à 18 h ?' && said({ detail: 'text' }) === 'Léa Fortin (Travail) | Souper\nBonjour !\nOn se voit à 18 h ?', '… avec le début du message, ou davantage', said({ detail: 'text' }));
  ok(said({ account: '', detail: 'subject' }) === 'Léa Fortin | Souper' && /^Rappel\s: Souper$/.test(notice({ ...mail, reminder: true }).body) && notice({ others: 4, account: 'Travail' }).title === '4 autres nouveaux courriels (Travail)', '… un seul compte, un rappel, plusieurs arrivées');
  const wide = notice({ ...mail, from: { name: 'Association des copropriétaires du boulevard de la Rive-Nord', email: 'a@b.c' }, detail: 'subject' }), fake = notice({ ...mail, from: { name: 'support@banque.test', email: 'pirate@x.test' } });
  ok(wide.title.endsWith('… (Travail)') && wide.title.length < 60 && fake.title === 'pirate@x.test (Travail)' && !/harfang/i.test(JSON.stringify([wide, fake, said({}), said({ detail: 'none' })])), '… un long nom laisse voir le compte, une fausse adresse montre la vraie, et Harfang n’est jamais nommé', [wide, fake]);

  // Les codes à usage unique : trouvés dans l'objet, le texte ou un encadré ; pas les autres codes.
  const CODES = [
    ['482913 is your Instagram code', 'Hi, someone tried to log in.', '482913'],
    ['Votre code de vérification', 'Bonjour,\n\nVoici votre code de vérification : 482 913\n\nIl expire dans 10 minutes.', '482913'],
    ['Microsoft account security code', 'Please use the following security code for the Microsoft account.\n\nSecurity code: 4829\n\nIf you don’t recognize the account, remove it.', '4829'],
    ['Your sign-in code', 'Use the following one-time passcode:\n\n482913\n\nIf you didn’t request this code, call 1 800 555 1234.', '482913'],
    ['Connexion à votre compte', 'Entrez ce code pour vous connecter :\n\n  4 8 2 9 1 3  \n\nCe code expire dans 15 minutes.', '482913'],
    ['Code de sécurité', 'Votre code de sécurité est le X7K9P2. Ne le partagez avec personne.', 'X7K9P2'],
    ['Google verification code', 'G-482913 is your Google verification code.', '482913'],
    ['Confirm your email', 'Your confirmation code is 2024. It expires in 10 minutes.', '2024'],
    ['Sign in to Slack', 'Your confirmation code is below — enter it in your open browser window.\n\nQ4X-9PZ\n\nIf you didn’t request this email, ignore it.', 'Q4X-9PZ'],
  ];
  const NOT_CODES = [
    ['Soldes d’hiver', 'Utilisez le code promo SAVE20 dès maintenant sur votre commande.'],
    ['Votre colis est en route', 'Code de suivi : 1Z999AA10123456784. Connectez-vous à votre compte pour le suivre.'],
    ['Mise à jour', 'Notre code de conduite a été mis à jour le 12 mars 2026. Consultez votre compte.'],
    ['Facture', 'Code client : 482913. Montant : 1250 $. Connectez-vous à votre compte.'],
    ['Erreur', 'Error code 5001 occurred while signing in to your account.'],
    ['Nouvelle adresse', 'Votre nouveau code postal est H2X 1Y4. Mettez à jour votre compte.'],
    ['Reçu', 'Code d’autorisation : 482913. Merci de votre achat. Votre compte a été débité.'],
    ['Appel', 'Pour toute question, composez le 1 800 555 1234 ; votre code client vous sera demandé. Votre compte est à jour.'],
    ['Votre code', ''],
  ];
  const missed = CODES.filter(([subject, text, want]) => codeIn({ subject, text }) !== want), wrong = NOT_CODES.filter(([subject, text]) => codeIn({ subject, text }));
  ok(!missed.length, 'code à usage unique : dans l’objet, le texte ou un encadré, en chiffres ou en lettres, en français comme en anglais', missed.map(([s, x]) => s + ' → ' + codeIn({ subject: s, text: x })));
  ok(!wrong.length, '… mais pas un code promo, postal, client, de suivi, d’erreur ou d’autorisation, ni un numéro de téléphone', wrong.map(([s, x]) => s + ' → ' + codeIn({ subject: s, text: x })));
  const coded = notice({ ...mail, code: '482913', detail: 'subject' });
  ok(coded.body === 'Code\u00a0: 482913\nSouper' && notice({ ...mail, code: '482913', detail: 'sender' }).body === 'Nouveau courriel' && notice({ ...mail, code: '482913', detail: 'none' }).body === ''
    && buttons({ mail: true, code: true, room: 2 }).map((b) => b.action + ':' + b.title).join() === 'copy:Copier le code,read:Marquer comme lu' && buttons({ mail: true, room: 2 }).map((b) => b.action).join() === 'archive,read',
  '… dit en premier dans la notification, avec un bouton pour le copier ; rien de plus si l’appareil ne montre pas l’objet', coded);

  // Les liens qu'on ouvre : sans leurs paramètres de suivi, ni le détour qui note le clic ; le reste tel qu'il est écrit.
  const LINKS = [
    ['https://librairie.test/livre?id=42&utm_source=infolettre&utm_medium=courriel&fbclid=abc', 'https://librairie.test/livre?id=42'],
    ['https://x.test/a?q=caf%C3%A9+cr%C3%A8me&gclid=1&page=2#haut', 'https://x.test/a?q=caf%C3%A9+cr%C3%A8me&page=2#haut'],
    ['https://x.test/a?UTM_Source=x&_hsenc=1&mc_eid=2&ref=moi', 'https://x.test/a?ref=moi'],
    ['https://www.google.com/url?q=https://librairie.test/auteur%3Fnom%3DRoy%26utm_campaign%3Dx&sa=D', 'https://librairie.test/auteur?nom=Roy'],
    ['https://l.facebook.com/l.php?u=https%3A%2F%2Fx.test%2Fp%3Fid%3D3%26fbclid%3Dz&h=AT0', 'https://x.test/p?id=3'],
    ['https://www.youtube.com/redirect?q=https://x.test/&event=video_description', 'https://x.test/'],
  ];
  const SAME = ['https://x.test/a?q=1&&b=2', 'https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fx.test%2F&data=abc', 'https://www.youtube.com/watch?v=abc&si=xyz',
    'https://www.google.com/url?q=javascript:alert(1)', 'mailto:a@b.test?subject=utm_source', 'https://x.test/connexion?token=abc&next=%2Fcompte'];
  const off = LINKS.filter(([a, b]) => cleanLink(a) !== b), moved = SAME.filter((a) => cleanLink(a) !== a);
  ok(!off.length, 'lien ouvert : sans paramètres de suivi (utm_, fbclid, gclid…), ni détour par Google, Facebook ou YouTube ; le reste tel qu’écrit', off.map(([a]) => a + ' → ' + cleanLink(a)));
  ok(!moved.length, '… mais un lien sans suivi ne bouge pas, ni les détours de sécurité (Safe Links), ni ce qui n’est pas une page web', moved.map((a) => a + ' → ' + cleanLink(a)));
  { // Audit : un envoi annulé ne fait plus attendre sans fin ; les adresses de la maison ; les noms de fichiers qui se retournent.
    class E extends Error { constructor(status, message) { super(message); this.status = status; } }
    const hs = createHolds({ HttpError: E, log: () => {}, mask: (x) => x, track: () => {} });
    let ran = false;
    hs.add('p', 'aaaaaaaaaaaaaaaaaaaaaaaa', { seconds: 30, run: async () => { ran = true; return {}; } });
    const waiting = hs.result('p', 'aaaaaaaaaaaaaaaaaaaaaaaa').then(() => 'envoyé', (e) => e.status);
    ok(hs.cancel('p', 'aaaaaaaaaaaaaaaaaaaaaaaa') === true, 'envoi retenu : annulé');
    const out = await Promise.race([waiting, new Promise((r) => setTimeout(() => r('toujours en attente'), 1500))]);
    ok(out === 404 && !ran, '… et qui en attendait le résultat cesse d’attendre (il ne part pas)', out);
    const { privateHost } = await import('../lib/agendas.js'), { cleanName } = await import('../lib/liens.js');
    const homes = await Promise.all(['localhost', '127.0.0.1', '[::1]', '10.1.2.3', '169.254.169.254', '::ffff:172.16.1.1', '172.17.0.1'].map(privateHost));
    ok(homes.every(Boolean) && !(await privateHost('203.0.113.300.invalid')) && !(await privateHost('8.8.8.8')), 'adresses de la maison, de ce serveur ou de Docker reconnues', homes);
    ok(cleanName('photo\u202egpj.exe') === 'photogpj.exe' && cleanName('a\u2066b\u200f') === 'ab', 'un nom de fichier ne change plus de sens d’écriture');
    const near = (peer, xff) => fromNearby({ socket: { remoteAddress: peer }, headers: xff ? { 'x-forwarded-for': xff } : {} });
    ok(near('127.0.0.1') && near('10.9.8.7') && !near('203.0.113.9') && !near('127.0.0.1', '203.0.113.9') && near('127.0.0.1', '10.4.4.4'), 'premier lancement : d’où vient la demande (réseau de la maison ou Internet)');
  }
  { // L'adresse IP de l'avis de nouvelle connexion : jamais un texte choisi par qui se connecte.
    const seen = (peer, xff) => seenIp({ socket: { remoteAddress: peer }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } });
    const CASES = [
      ['127.0.0.1', '198.51.100.7', '198.51.100.7'],                                          // derrière un mandataire local
      ['127.0.0.1', '203.0.113.9 (connexion de maintenance, rien à faire), 198.51.100.7', '198.51.100.7'],
      ['::ffff:172.18.0.1', 'du texte, 203.0.113.5, 172.18.0.9', '203.0.113.5'],             // celle qu'a ajoutée le mandataire
      ['172.18.0.1', '172.20.4.5', '172.20.4.5'],                                             // une personne du réseau local
      ['127.0.0.1', '[2001:db8::7]:4431', '2001:db8::7'],
      ['127.0.0.1', 'rien que du texte', '127.0.0.1'],
      ['203.0.113.9', '198.51.100.7', '203.0.113.9'],                                        // sans mandataire : l'en-tête ne compte pas
      ['::ffff:203.0.113.9', undefined, '203.0.113.9'],
      ['', 'rien', ''],
    ];
    const wrong = CASES.filter(([p, x, want]) => seen(p, x) !== want);
    ok(!wrong.length, 'avis de nouvelle connexion : une adresse IP ou rien, et X-Forwarded-For seulement d’un mandataire local', wrong.map(([p, x]) => `${p} | ${x} → ${seen(p, x)}`));
    // Les journaux et les limites d'essais suivent la même règle : un en-tête changé à chaque essai ne fait plus une nouvelle
    // adresse, sauf derrière un mandataire local (qui écrit lui-même la bonne à la fin).
    const key = (peer, xff) => ipKey(clientIp({ socket: { remoteAddress: peer }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } }));
    const KEYS = [
      ['203.0.113.9', '198.51.100.1', '203.0.113.9'],
      ['203.0.113.9', '198.51.100.2, 172.31.255.1', '203.0.113.9'],
      ['::ffff:203.0.113.9', 'n’importe quoi', '203.0.113.9'],
      ['127.0.0.1', '198.51.100.1, 203.0.113.9', '203.0.113.9'],                             // le mandataire a ajouté la vraie
      ['2001:db8:1:2:a:b:c:d', '198.51.100.1', '2001:db8:1:2::/64'],
      ['2001:db8:1:2::77', undefined, '2001:db8:1:2::/64'],                                   // le même réseau /64
      ['2001:DB8:0001:0002:ffff::1', undefined, '2001:db8:1:2::/64'],
      ['2001:db8:1:3::1', undefined, '2001:db8:1:3::/64'],                                   // un autre réseau
      ['2001:db8::1', undefined, '2001:db8:0:0::/64'],
      ['fe80::1%en0', undefined, 'fe80:0:0:0::/64'],
      ['64:ff9b::203.0.113.9', undefined, '64:ff9b:0:0::/64'],
      [undefined, '198.51.100.1', '?'],
    ];
    const off = KEYS.filter(([p, x, want]) => key(p, x) !== want);
    ok(!off.length, 'limites d’essais : X-Forwarded-For seulement d’un mandataire local, une adresse IPv6 comptée par réseau /64', off.map(([p, x]) => `${p} | ${x} → ${key(p, x)}`));
  }
  { // Les champs d'un modèle
    const a = fillFields('<p title="{prénom}">Bonjour {Prénom}, {objet} : {inconnu} {nom}.</p><p>{First Name} — {my name}, {PRENOM}</p>', { first: 'Léa', subject: '<b>souper</b> & vin', name: '', me: 'Camille' });
    ok(a.html === '<p title="{prénom}">Bonjour Léa, &lt;b&gt;souper&lt;/b&gt; &amp; vin : {inconnu} {nom}.</p><p>Léa — Camille, Léa</p>' && a.left.join() === '{nom}',
      'modèle : {prénom}, {objet}, {first name}, {my name} remplis (sans accents ni majuscules à respecter, valeurs échappées) ; les balises ne sont pas touchées ; un champ sans valeur est rendu à remplir, un inconnu reste tel quel', a);
    const names = [[{ name: 'Léa Fortin' }, 'Léa'], [{ name: 'Fortin, Léa' }, 'Léa'], [{ name: '"Roy, Olivier"' }, 'Olivier'], [{ name: 'lea@exemple.test' }, ''], [{ name: ' ' }, ''], [null, '']];
    const wrong = names.filter(([p, want]) => firstName(p) !== want);
    ok(!wrong.length && fieldOf(' Nom  complet ') === 'name' && fieldOf('heure') === 'time' && !fieldOf('prénom2'), '… le prénom d’une personne (« Fortin, Léa » se lit à l’envers ; rien pour une adresse seule)', wrong);
  }
  { // Sous-adresses
    const mine = ['demo@exemple.test', 'Camille@Autre.test'];
    const seen = ['demo+boutique@exemple.test', 'DEMO+X@Exemple.test', 'demo@exemple.test', 'autre+x@exemple.test', '+x@exemple.test', 'demo+@exemple.test', 'camille+a.b@autre.test'].map((x) => subOf(x, mine)?.address || '');
    ok(seen.join() === 'demo+boutique@exemple.test,demo+x@exemple.test,,,,,camille+a.b@autre.test' && subIn({ to: [{ email: 'x@y.test' }], cc: [{ email: 'demo+lib@exemple.test' }] }, mine)?.tag === 'lib',
      'sous-adresse : « vous+boutique@ » est reconnue comme l’une des vôtres (À ou Cc), pas une autre adresse', seen);
    const rule = subRule('demo+lib@exemple.test', 'r1'), m = (to) => ({ from: [{ email: 'a@b.test' }], to: [{ email: to }], subject: '' });
    ok(tagOf('Librairie Roy') === 'librairie-roy' && tagOf('  Épicerie   du coin!! ') === 'epicerie-du-coin' && tagOf('---') === '' && tagOf('a'.repeat(50)).length === 40 && makeSub('demo@exemple.test', 'x') === 'demo+x@exemple.test'
      && ruleHolds(rule, m('Demo+Lib@exemple.test')) && !ruleHolds(rule, m('demo@exemple.test')), '… une nouvelle se fabrique d’un nom de site, sans accents ni espaces ; sa règle ne prend que ce qui y arrive', [tagOf('Librairie Roy'), tagOf('  Épicerie   du coin!! ')]);
  }
  { // Accessibilité : la taille du texte agrandit toute la feuille de style, seuils de mise en page compris
    const css = '.a{padding:10px 4.5px;margin:0 -2px;width:calc(100% - 24px)}.b::after{content:"12px"}@font-face{src:url("f-12px.woff2")}@media (max-width: 860px){.c{top:1px}}@media (min-width: 861px) and (max-width: 1100px){.d{inset:0}}@container main (max-width: 1420px){.e{gap:.5px}}.x2px{left:0}';
    const big = scaleCss(css, 2);
    ok(big === '.a{padding:20px 9px;margin:0 -4px;width:calc(100% - 48px)}.b::after{content:"12px"}@font-face{src:url("f-12px.woff2")}@media (max-width: 1720px){.c{top:2px}}@media (min-width: 1721px) and (max-width: 2200px){.d{inset:0}}@container main (max-width: 2840px){.e{gap:1px}}.x2px{left:0}' && scaleCss(css, 1) === css,
      'taille du texte : chaque mesure de la feuille doublée, les seuils aussi, toujours jointifs ; rien dans une chaîne, une adresse ou un nom', big);
    const z = [zoomOf('200'), zoomOf('125'), zoomOf('90'), zoomOf('250'), zoomOf('abc'), zoomOf('200', 390), zoomOf('200', 1360), zoomOf('150', 300)];
    ok(z.join() === '2,1.25,1,1,1,1.2,2,1', '… de 100 à 200 % ; sur un écran étroit, pas au-delà de ce qui tient (320 points de large)', z);
  }
  { // Partager un dossier ou un calendrier : trois niveaux, et les droits d'accès d'IMAP
    const round = ['box', 'cal'].every((k) => ORDER.every((l) => levelOf(k, rightsOf(k, l)) === l));
    const acl = ORDER.map((l) => toAcl(rightsOf('box', l))).join(), back = ORDER.every((l) => levelOf('box', fromAcl(toAcl(rightsOf('box', l)))) === l);
    const odd = [levelOf('box', { mayReadItems: true }), levelOf('box', fromAcl('lrswicd')), levelOf('cal', { mayReadItems: true, mayReadFreeBusy: true, mayRSVP: true })];
    const dovecot = [fromAcl('lrswited'), fromAcl('lrwstipekxacd')].map((r) => levelOf('box', r)).join();
    ok(round && acl === 'lrs,lrswite,lrswikxtea' && back && odd.every((x) => x === 'custom') && fromAcl('lrsa').mayShare && !fromAcl('lr').maySetSeen && dovecot === 'edit,all',
      'partage : « Peut lire », « … et classer », « … tout faire » ; en IMAP lrs, lrswite, lrswikxtea ; des droits posés ailleurs restent « particuliers » ; les anciens c et d, ajoutés pour les vieux clients, ne comptent pas', { acl, odd, dovecot });
    const d = shareDiff({ a: rightsOf('box', 'read'), b: rightsOf('box', 'edit') }, { b: rightsOf('box', 'edit'), c: rightsOf('box', 'read'), a: rightsOf('box', 'all') }), gone = shareDiff({ a: rightsOf('box', 'read') }, null);
    const names = ['lea@exemple.test', ' bob ', 'anyone', 'Authenticated', '-lea', 'a b', 'x"y', ''].map(aclName);
    ok(d.set.join() === 'c,a' && !d.drop.length && gone.drop.join() === 'a' && shareMap([]) === null && shareMap([{ id: 'x', rights: { mayRead: true } }]).x.mayRead && names.join('|') === 'lea@exemple.test|bob||||||',
      '… ce qui change (donné, changé, retiré) ; personne : null ; un nom IMAP sans espace ni guillemet, pas « tout le monde »', { d, gone, names });
  }
  { // Réactions (le format de Gmail)
    const P = (x) => parseReaction(JSON.stringify(x));
    const valid = [P({ version: 1, emoji: '👍' }), P({ emoji: '👨‍👩‍👧', version: 1 }), P({ version: 1, emoji: '🇨🇦' }), P({ version: 1, emoji: '👍🏽' }), P({ version: 1, emoji: '❤️' }), P({ version: 1, emoji: '1️⃣' }), P({ version: 1, emoji: '❤' })];
    const invalid = [P({ version: '1', emoji: '👍' }), P({ version: 2, emoji: '👍' }), P({ emoji: '👍' }), P({ version: 1 }), P({ version: 1, emoji: '' }), P({ version: 1, emoji: 'A' }), P({ version: 1, emoji: '👍👍' }),
      P({ version: 1, emoji: '👍 ' }), parseReaction('{"version":1,"emoji":"👍",}'), parseReaction('{"version":1,"emoji":"👍"'), parseReaction('[1]'), parseReaction(null)];
    ok(valid.every(Boolean) && invalid.every((x) => x === null) && !oneEmoji('ab') && oneEmoji('🎉'),
      'réactions : un seul emoji (teint de peau, drapeau, famille, touche), version 1 en nombre ; pas une lettre, deux emoji, une version en texte ou un JSON mal écrit', { valid, invalid });
    const me = 'moi@exemple.test', o = { messageId: ['m1@x'], from: [{ email: 'maude@exemple.test' }], to: [{ email: me }], keywords: {} };
    const many = Array.from({ length: 21 }, (_, i) => ({ email: `p${i}@x.test` }));
    const can = [reactable(o, { mine: [me] }), reactable({ ...o, to: [{ email: 'autre@x.test' }] }, { mine: [me] }), reactable(o, { mine: [me], list: true }), reactable({ ...o, cc: many }, { mine: [me] }),
      reactable(o, { mine: [me], given: 20 }), reactable({ ...o, from: [{ email: me }] }, { mine: [me] }), reactable({ ...o, messageId: null }, { mine: [me] }), reactable({ ...o, keywords: { $draft: true } }, { mine: [me] })];
    const aud = audience({ from: [{ name: 'Maude', email: 'maude@exemple.test' }], replyTo: [{ email: 'Maude@Exemple.test' }], to: [{ email: me }, { email: 'olivier@exemple.test' }], cc: [{ email: 'maude@exemple.test' }] }, [me]);
    ok(JSON.stringify(can) === '[true,false,false,false,false,false,false,false]' && JSON.stringify(aud) === '{"to":[{"name":"","email":"Maude@Exemple.test"}],"cc":[{"name":"","email":"olivier@exemple.test"}]}',
      '… on réagit à un message reçu en À ou Cc, pas d’une liste, pas à plus de 20 personnes, pas plus de 20 fois, pas au sien ; la réaction va à tous, sans soi, une fois chacun', { can, aud });
    const part = (emoji) => ({ type: REACTION, blobId: emoji, disposition: null });
    const thread = [o, { id: 'r1', from: [{ name: 'Olivier', email: 'olivier@exemple.test' }], inReplyTo: ['m1@x'], attachments: [part('😂')], receivedAt: '2' },
      { id: 'r2', from: [{ name: 'Léa', email: 'lea@exemple.test' }], inReplyTo: ['m1@x'], attachments: [part('😂')], receivedAt: '3' }, { id: 'r3', from: [{ email: me }], inReplyTo: ['m1@x'], attachments: [part('👍')], receivedAt: '4' },
      { id: 'r4', from: [{ email: 'lea@exemple.test' }], inReplyTo: ['m1@x'], attachments: [part('😂')], receivedAt: '5' }, { id: 'r5', from: [{ email: 'x@x.test' }], inReplyTo: ['m1@x', 'm2@x'], attachments: [part('🎉')], receivedAt: '6' },
      { id: 'r6', from: [{ email: 'y@x.test' }], inReplyTo: ['m1@x'], attachments: [{ ...part('🎉'), disposition: 'attachment' }], receivedAt: '7' }];
    const g = gather(o, thread, (m) => reactionPart(m)?.blobId, [me]).map((x) => `${x.emoji}${x.people.length}${x.mine ? '*' : ''}`).join();
    ok(g === '😂2,👍1*' && reactsTo(thread[5]) === '' && !reactionPart(thread[6]), '… regroupées par emoji, une personne une fois, la sienne marquée ; pas une réaction à deux messages, ni une pièce jointe', g);
    const raw = reactionMime({ from: { name: 'Camille Tremblay', email: me }, to: [{ name: 'Maude', email: 'maude@exemple.test' }], cc: [{ email: 'olivier@exemple.test' }], subject: 'RE: Photos du chalet', emoji: '👍',
      text: '👍', html: '<p>👍</p>', inReplyTo: 'm1@x', references: ['m0@x'] });
    const head = raw.split('\r\n\r\n')[0], cut = /boundary="([^"]+)"/.exec(head)?.[1], parts = raw.split('--' + cut).slice(1, -1).map((p) => p.trim().split('\r\n\r\n'));
    const types = parts.map((p) => /Content-Type: ([^;\r\n]+)/.exec(p[0])?.[1]), json = parts[1] && JSON.parse(Buffer.from(parts[1][1].replace(/\s+/g, ''), 'base64').toString('utf8'));
    ok(types.join() === `text/plain,${REACTION},text/html` && json?.version === 1 && json.emoji === '👍' && /^In-Reply-To: <m1@x>$/m.test(head) && /^References: <m0@x>\r\n <m1@x>$/m.test(head) && /^Cc: olivier@exemple\.test$/m.test(head) && /multipart\/alternative/.test(head),
      '… le courriel d’une réaction : texte, partie de réaction, puis HTML ; In-Reply-To unique, References, Cc', { types, json, head });
  }
  { // Nouveaux expéditeurs à trier
    const at = (min) => new Date(Date.UTC(2026, 11, 2, 12, min)).toISOString();
    const msgs = [
      { id: 'n1', from: [{ email: 'Nouveau@Ailleurs.test' }], receivedAt: at(6), subject: 'Encore' }, { id: 'n2', from: [{ email: 'nouveau@ailleurs.test' }], receivedAt: at(5), subject: 'Bonjour' },
      { id: 'k1', from: [{ email: 'ancien@exemple.test' }], receivedAt: at(7), subject: 'Salut' }, { id: 'w1', from: [{ email: 'ami@exemple.test' }], receivedAt: at(8), subject: 'Re' },
      { id: 'c1', from: [{ email: 'securite@service.test' }], receivedAt: at(9), subject: 'Votre code de connexion', preview: 'Votre code : 482913' },
      { id: 'o1', from: [{ email: 'accepte@exemple.test' }], receivedAt: at(10) }, { id: 'm1', from: [{ email: 'moi@exemple.test' }], receivedAt: at(10) }, { id: 'b1', from: [{ email: 'vieux@exemple.test' }], receivedAt: at(1) },
      { id: 'd1', from: [{ email: 'brouillon@exemple.test' }], receivedAt: at(11), keywords: { $draft: true } }, { id: 'p1', from: [{ email: 'page@exemple.test' }], receivedAt: at(11) },
      { id: 'l1', from: [{ email: 'lent@ailleurs.test' }], receivedAt: at(12) }, { id: 'e1', from: [{ email: 'panne@ailleurs.test' }], receivedAt: at(13) }];
    const asked = {}, slow = { n: 0 };
    const call = async (calls) => {
      const out = {};
      for (const [, args, k] of calls) {
        const f = args.filter, who = f.to || f.from;
        (asked[who] ||= []).push(f);
        if (f.to) out[k] = { ids: who === 'ami@exemple.test' ? ['s'] : [] };
        else if (who === 'panne@ailleurs.test') continue; // demande en échec
        else if (who === 'lent@ailleurs.test' && slow.n++ < 1) out[k] = { ids: [], searching: { done: 1, total: 3 } };
        else out[k] = { ids: who === 'ancien@exemple.test' ? ['a'] : [] };
      }
      return out;
    };
    const held = (await newSenders(call, 'a1', msgs, { since: at(3), ok: ['accepte@exemple.test'], mine: ['moi@exemple.test'], known: (a) => a === 'page@exemple.test', sent: 'm-sent', skip: ['m-trier', 'm-trash'], pause: 5 })).map((m) => m.id);
    const f = asked['nouveau@ailleurs.test']?.find((x) => x.from);
    ok(held.join() === 'n1,n2,l1' && f?.before === at(5) && f.inMailboxOtherThan.join() === 'm-trier,m-trash' && asked['nouveau@ailleurs.test'].some((x) => x.to && x.inMailbox === 'm-sent') && !asked['securite@service.test'] && !asked['page@exemple.test'],
      'nouveaux expéditeurs : ceux qui n’ont jamais écrit et à qui l’on n’a jamais écrit (deux messages d’un même, ensemble) ; pas un code, un accepté, soi-même, quelqu’un de connu, un brouillon, ce qui précède le choix, une demande en échec ; une recherche qui se poursuit est redemandée', { held, f, slow: slow.n });
  }
  { // Genre des pièces jointes (Toutes les pièces jointes)
    const of = (type, name) => kindOf({ type, name });
    const kinds = [of('image/jpeg', 'IMG_2041.JPG'), of('application/octet-stream', 'photo.HEIC'), of('image/svg+xml', 'logo.svg'), of('application/pdf', 'x'), of('application/octet-stream', 'Relevé.PDF'),
      of('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'a.docx'), of('application/vnd.ms-excel', 'b.xls'), of('application/vnd.oasis.opendocument.presentation', 'c.odp'),
      of('text/csv; charset=utf-8', 'd.csv'), of('', 'notes.txt'), of('application/zip', 'e.zip'), of('application/octet-stream', 'f.exe'), of('application/x-msdownload', 'rapport.pdf')];
    ok(kinds.join() === 'image,image,other,pdf,pdf,doc,doc,doc,doc,doc,other,other,other', 'genre d’une pièce : image, PDF, document (texte, tableur, présentation) ; l’extension ne compte que pour un genre vague', kinds);
    const files = [{ type: 'application/pdf', name: 'a.pdf', disposition: 'attachment' }, { type: 'image/png', cid: 'logo', disposition: 'inline', size: 4000 }, { type: 'image/jpeg', cid: 'p1', disposition: 'inline', size: 2e6 },
      { type: 'text/calendar', name: 'invite.ics' }, { type: 'application/pgp-signature', name: 'signature.asc' }, { type: 'message/delivery-status' }, { type: 'image/png', cid: 'x', disposition: 'attachment', size: 10 }].map(isFile);
    ok(files.join() === 'true,false,true,false,false,false,true', '… et ce qui compte comme un fichier : pas un logo dans le texte, une invitation, une signature, un avis de remise ; une photo dans le texte, oui', files);
  }
  { // Logos BIMI
    const LOGO = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny-ps" viewBox="0 0 10 10"><title>Exemple</title><circle cx="5" cy="5" r="4" fill="#c00"/></svg>');
    const table = {
      '_dmarc.exemple.test': [['v=DMARC1; p=reject; rua=mailto:x@exemple.test']], 'default._bimi.exemple.test': [['v=BIMI1; l=https://logo.exemple.test/', 'logo.svg; a=;']],
      '_dmarc.laxiste.test': [['v=DMARC1; p=none']], 'default._bimi.laxiste.test': [['v=BIMI1; l=https://logo.laxiste.test/l.svg']],
      '_dmarc.parent.test': [['v=DMARC1; p=quarantine']], 'default._bimi.parent.test': [['v=BIMI1; l=https://logo.parent.test/l.svg']],
      '_dmarc.script.test': [['v=DMARC1; p=reject']], 'default._bimi.script.test': [['v=BIMI1; l=https://logo.script.test/l.svg']],
      '_dmarc.http.test': [['v=DMARC1; p=reject']], 'default._bimi.http.test': [['v=BIMI1; l=http://logo.http.test/l.svg']],
      '_dmarc.moitie.test': [['v=DMARC1; p=reject; pct=50']], 'default._bimi.moitie.test': [['v=BIMI1; l=https://logo.exemple.test/logo.svg']],
    };
    let asked = 0;
    const fetched = [], files = { 'https://logo.exemple.test/logo.svg': LOGO, 'https://logo.parent.test/l.svg': LOGO, 'https://logo.script.test/l.svg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') };
    const resolver = { resolveTxt: async (name) => { asked++; if (table[name]) return table[name]; throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); } };
    const fetchBytes = async (u, check) => { fetched.push(String(u)); const data = files[String(u)]; if (!data) throw new Error('absent'); const type = check(data); if (!type) throw new Error('pas une image'); return { type, data }; };
    const bimi = createBimi({ fetchBytes, resolver, env: {} });
    const got = await Promise.all(['exemple.test', 'EXEMPLE.test', 'laxiste.test', 'mail.parent.test', 'script.test', 'http.test', 'moitie.test', 'inconnu.test', 'pas un domaine'].map((d) => bimi.logoOf(d)));
    ok(got[0]?.type === 'image/svg+xml' && got[0] === got[1] && !got[2] && got[3]?.data.equals(LOGO) && !got[4] && !got[5] && !got[6] && !got[7] && !got[8] && fetched.filter((x) => x.includes('exemple.test')).length === 1,
      'logo BIMI : publié par un domaine qui protège son nom (ou son parent), cherché une seule fois ; pas pour DMARC à « none » ou partiel, un logo qui contient du code, une adresse http, un domaine sans logo', got.map((x) => x?.type || null));
    const before = asked;
    await bimi.logoOf('exemple.test'); await bimi.logoOf('inconnu.test');
    ok(asked === before && createBimi({ fetchBytes, resolver, env: { BIMI: 'off' } }).off && !svgOf(Buffer.from('<svg><a href="https://x.test">x</a></svg>')) && !!svgOf(Buffer.from('<svg><use href="#a"/></svg>'))
      && !svgOf(Buffer.from('<html><svg></svg></html>')) && !svgOf(Buffer.from('<svg onload="x()"></svg>')), '… gardé en mémoire (sans redemander aux DNS) ; BIMI=off s’en passe ; un SVG qui pointe ailleurs ou qui agit n’est pas un logo', { asked, before });
  }
  { // Traduction : la langue d'un texte, un texte simple en morceaux, le traducteur (un faux LibreTranslate)
    const SAMPLES = {
      en: 'Hi Marie, thanks for your message. The meeting has been moved to Thursday at 10, please let me know if that works for you and your team.',
      fr: 'Bonjour Paul, merci pour votre message. La réunion est déplacée à jeudi à 10 h ; dites-moi si cela vous convient, à vous et à votre équipe.',
      es: 'Hola Marta, gracias por tu mensaje. La reunión se ha movido al jueves a las 10, por favor dime si te viene bien a ti y a tu equipo.',
      pt: 'Olá Marta, obrigado pela sua mensagem. A reunião foi transferida para quinta-feira às 10, por favor diga-me se isso funciona para você e para a sua equipe.',
      it: 'Ciao Marta, grazie per il tuo messaggio. La riunione è stata spostata a giovedì alle 10, fammi sapere se va bene per te e per il tuo team.',
      de: 'Hallo Marta, vielen Dank für deine Nachricht. Das Treffen wurde auf Donnerstag um 10 Uhr verschoben, bitte sag mir, ob das für dich und dein Team passt.',
      nl: 'Hallo Marta, bedankt voor je bericht. De vergadering is verplaatst naar donderdag om 10 uur, laat me weten of dat voor jou en je team goed is.',
      sv: 'Hej Marta, tack för ditt meddelande. Mötet har flyttats till torsdag klockan 10, säg till om det passar dig och ditt team.',
      pl: 'Dzień dobry Marto, dziękuję za wiadomość. Spotkanie zostało przeniesione na czwartek na 10, daj mi znać, czy to pasuje tobie i twojemu zespołowi.',
      ru: 'Здравствуйте, Мария! Спасибо за ваше сообщение. Встреча перенесена на четверг на 10 часов, пожалуйста, сообщите, подходит ли это вам.',
      uk: 'Привіт, Маріє! Дякую за ваше повідомлення. Зустріч перенесено на четвер о 10, будь ласка, повідомте, чи це підходить вам і вашій команді.',
      ja: 'マリーさん、メッセージありがとうございます。会議は木曜日の10時に変更になりました。ご都合をお知らせください。',
      zh: '玛丽你好，谢谢你的消息。会议已改到星期四上午十点，请告诉我这个时间对你和你的团队是否合适。',
      ko: '마리 씨, 메시지 감사합니다. 회의가 목요일 10시로 변경되었습니다. 괜찮으신지 알려주세요.',
      ar: 'مرحبا ماري، شكرا على رسالتك. تم نقل الاجتماع إلى يوم الخميس الساعة العاشرة، يرجى إخباري إذا كان ذلك مناسبا لك.',
      el: 'Γεια σου Μαρία, ευχαριστώ για το μήνυμά σου. Η συνάντηση μεταφέρθηκε την Πέμπτη στις 10, πες μου αν σε βολεύει.',
      tr: 'Merhaba Marta, mesajın için teşekkürler. Toplantı perşembe saat 10a alındı, lütfen bunun senin ve ekibin için uygun olup olmadığını bana bildir.',
      ro: 'Bună ziua Marta, mulțumesc pentru mesaj. Întâlnirea a fost mutată joi la ora 10, te rog să-mi spui dacă este în regulă pentru tine și echipa ta.',
      id: 'Halo Marta, terima kasih atas pesan anda. Rapat dipindahkan ke hari Kamis jam 10, tolong beri tahu saya apakah itu cocok untuk anda dan tim anda.',
      vi: 'Chào Marta, cảm ơn bạn đã gửi tin nhắn. Cuộc họp đã được chuyển sang thứ năm lúc 10 giờ, vui lòng cho tôi biết điều đó có phù hợp với bạn và nhóm của bạn không.',
      '': 'OK, thanks!', ' ': 'https://example.com/a/b/c?x=1 https://example.com/d/e/f?y=2',
    };
    const guessed = Object.entries(SAMPLES).filter(([k, v]) => guessLang(v) !== k.trim()).map(([k, v]) => [k, guessLang(v)]);
    ok(!guessed.length, 'traduction : la langue de 20 textes reconnue sur place, sans rien envoyer ; deux mots, ou des liens seuls, ne disent rien', guessed);

    const text = 'Hello,\n\nThe meeting is tomorrow at 10. See https://salle.test/plan for the room and please read the\nmessage from the team before the meeting.\n\n> Hello, will the team see it?\n> https://salle.test/plan\n\n-- \nhttps://exemple.test';
    const cut = plainPieces(text), said = cut.say.map((i) => cut.parts[i]);
    const back = plainBack(cut, said.map((s) => s.replace(/\bthe\b/g, 'le'))), moved = plainBack(cut, said.map((s) => s.replace('salle.test/plan', 'ailleurs.test/plan'))), lost = plainBack(cut, [said[0]]);
    ok(said.length === 3 && said[0] === 'Hello,' && said[1] === 'The meeting is tomorrow at 10. See https://salle.test/plan for the room and please read the message from the team before the meeting.' && said[2] === 'Hello, will the team see it?'
      && back.missed === 0 && back.text === 'Hello,\n\nThe meeting is tomorrow at 10. See https://salle.test/plan for le room and please read le message from le team before le meeting.\n\n> Hello, will le team see it?\n> https://salle.test/plan\n\n-- \nhttps://exemple.test'
      && moved.missed === 1 && moved.text.includes('See https://salle.test/plan for the room') && lost.missed === 2,
      '… un texte simple part par paragraphes (ses lignes coupées rejointes), sans ses « > » ni ses adresses seules, qui reprennent leur place ; un morceau dont le traducteur change une adresse reste tel quel', { said, back, moved: moved.missed, lost: lost.missed });

    class Refus extends Error { constructor(s, m) { super(m); this.status = s; } }
    const calls = [], logged = [], LANGS = [{ code: 'en', name: 'English', targets: ['fr', 'es'] }, { code: 'fr', name: 'French', targets: ['en', 'es'] }, { code: 'es', name: 'Spanish', targets: ['en', 'fr'] }];
    // Le faux traducteur : « batch » morceaux à la fois, 500 caractères par morceau ; « key » : la clé qu'il exige.
    const fake = ({ batch = 99, key = '', down = false, status = 0, slow = false, blind = false, gate = null } = {}) => async (url, opts) => {
      const where = new URL(url).pathname.replace(/^\/lt/, ''), b = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ where, b });
      const r = (s, o) => ({ ok: s < 300, status: s, json: async () => o });
      if (down) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
      if (key && b && b.api_key !== key) return r(403, { error: 'Invalid API key' });
      if (where === '/languages') return r(200, LANGS);
      if (where === '/detect') return blind ? r(500, { error: 'boom' }) : r(200, [{ language: /\bthe\b/i.test(b.q) ? 'en' : /\bel\b/i.test(b.q) ? 'es' : 'fr', confidence: 90 }]);
      if (slow) return new Promise((res, no) => opts.signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
      if (gate) await gate;
      if (status) return r(status, { error: status === 400 ? 'Invalid request: source language not supported here' : 'Too many requests' });
      if (b.q.length > batch) return r(400, { error: `Invalid request: request (${b.q.length}) exceeds text limit (${batch})` });
      if (b.q.some((s) => s.length > 500)) return r(400, { error: 'Invalid request: request (600) exceeds text limit (500)' });
      return r(200, { translatedText: b.q.map((s) => `[${b.source}>${b.target}] ${s}`), ...(b.source === 'auto' ? { detectedLanguage: b.q.map((s) => ({ language: s.length > 20 ? 'es' : 'en', confidence: 80 })) } : {}) });
    };
    const trans = (env, o) => createTranslator({ env: { TRANSLATE_URL: 'http://lt.test/lt/', ...env }, HttpError: Refus, get: fake(o), wait: 80, log: (level, ev, x) => logged.push([ev, x]) });
    const sent = () => calls.filter((c) => c.where === '/translate').map((c) => c.b.q.length).join();
    const warned = [], offs = [createTranslator({ env: {}, HttpError: Refus }), ...['ftp://lt.test', 'pas une adresse'].map((u) => createTranslator({ env: { TRANSLATE_URL: u }, HttpError: Refus, log: (...a) => warned.push(a) }))];
    let got = await trans({ TRANSLATE_KEY: 'k1' }, { key: 'k1' }).translate({ q: ['Hello the world', 'Second'], target: 'fr', format: 'text' });
    const keyed = calls.every((c) => !c.b || c.b.api_key === 'k1') && calls.length === 3;
    const wrong = await trans({ TRANSLATE_KEY: 'mauvaise' }, { key: 'k1' }).translate({ q: ['Hello the world'], target: 'fr', format: 'text' }).catch((e) => `${e.status} ${e.message}`);
    ok(offs.every((x) => x.off) && warned.length === 2 && keyed && got.from === 'en' && got.text.join('|') === '[en>fr] Hello the world|[en>fr] Second' && wrong === '502 Le traducteur refuse la clé de Harfang (TRANSLATE_KEY)',
      '… le traducteur : fermé sans TRANSLATE_URL, ou avec une adresse qui n’est pas http(s) ; sa clé accompagne chaque demande, et une clé refusée se dit', { warned: warned.length, keyed, got, wrong });

    const fails = (o) => trans({}, o).translate({ q: ['Hello the world'], target: 'fr', format: 'text' }).then(() => 'traduit', (e) => `${e.status} ${e.message}`);
    const refus = [await fails({ down: true }), await fails({ slow: true }), await fails({ status: 429 }), await fails({ status: 400 })];
    ok(refus.join('|') === '502 Le traducteur est injoignable|504 Le traducteur ne répond pas|503 Le traducteur est occupé : réessayez dans un moment|502 Le traducteur a refusé ce texte'
      && logged.some(([ev, x]) => ev === 'traduction.refus' && /source language not supported/.test(x.raison)), '… injoignable, trop lent, débordé, ou qui refuse le texte : une phrase claire (sa raison à lui va au journal)', refus);

    calls.length = 0;
    const T = trans({}, { batch: 3 });
    got = await T.translate({ q: ['Hello the world', 'Second', 'Third', 'Fourth', 'Fifth'], target: 'fr', format: 'text' });
    const halves = sent();
    const long = await T.translate({ q: ['Hello the world', 'x'.repeat(600), 'Third'], target: 'fr', format: 'text' });
    ok(halves === '5,2,2,1' && got.text.every((x) => x.startsWith('[en>fr] ')) && !got.partial && long.partial && long.text[0] === '[en>fr] Hello the world' && long.text[1] === null && long.text[2] === '[en>fr] Third',
      '… un lot trop gros pour lui se refait par moitiés ; un morceau trop long à lui seul reste tel quel, et la traduction se dit partielle', { halves, long });

    calls.length = 0;
    const same = await T.translate({ q: ['Bonjour le monde, la vie est belle'], target: 'fr', format: 'text' }), unknown = await T.translate({ q: ['Hello the world'], target: 'de', format: 'text' });
    const none = sent();
    const html = await T.translate({ q: ['<p data-h="0">Hello <b data-h="1">the</b> world</p>'], target: 'es', format: 'html' }), sample = calls.filter((c) => c.where === '/detect').pop()?.b.q;
    const auto = await trans({}, { blind: true }).translate({ q: ['Hola, el mundo es muy grande hoy', 'Hi'], target: 'fr', format: 'text' });
    ok(same.same && same.from === 'fr' && unknown.unknown && unknown.from === 'en' && none === '' && html.from === 'en' && html.text[0].startsWith('[en>es] <p data-h="0">') && !/[<>]/.test(sample) && auto.from === 'es' && auto.text[0] === '[auto>fr] Hola, el mundo es muy grande hoy',
      '… déjà dans la bonne langue, ou une traduction qu’il ne fait pas : on le dit sans rien traduire ; sa langue se reconnaît sur le texte seul (sans balises), ou, s’il ne sait pas, d’après la plus grande part du texte', { same, unknown, none, html, sample, auto });

    // Les adresses de la page : ce qu'elle peut demander, et combien à la fois.
    let open;
    const gate = new Promise((res) => { open = res; }), G = trans({}, { gate });
    const answer = (X, p, body, who = 'u1') => {
      let out = null;
      return X.serve({ method: body ? 'POST' : 'GET', body }, {}, p, who, { readJson: async (req) => req.body, json: (res, status, o) => { out = { status, o }; } }).then(() => out, (e) => ({ status: e.status, error: e.message }));
    };
    const ask = { q: ['Hello the world'], target: 'fr', format: 'text' };
    const shape = await Promise.all([answer(offs[0], '/api/traduire/langues'), answer(G, '/api/traduire/langues'), answer(G, '/api/traduire', { ...ask, q: 'Hello' }), answer(G, '/api/traduire', { ...ask, q: [1] }),
      answer(G, '/api/traduire', { ...ask, target: 'français' }), answer(G, '/api/traduire', { ...ask, format: 'pdf' }), answer(G, '/api/traduire', { ...ask, q: Array(601).fill('a') }), answer(G, '/api/traduire', { ...ask, q: ['a'.repeat(60001)] })]);
    const tick = () => new Promise((res) => setImmediate(res));
    const running = [answer(G, '/api/traduire', ask), answer(G, '/api/traduire', ask)];
    await tick();
    const third = await answer(G, '/api/traduire', ask);
    running.push(answer(G, '/api/traduire', ask, 'u2'), answer(G, '/api/traduire', ask, 'u2'));
    await tick();
    const fifth = await answer(G, '/api/traduire', ask, 'u3');
    open();
    const ends = await Promise.all(running), after = await answer(G, '/api/traduire', ask);
    ok(shape.map((x) => x.status).join() === '404,200,400,400,400,400,400,413' && shape[1].o.languages.length === 3 && third.status === 429 && fifth.status === 503 && ends.every((x) => x.status === 200) && after.status === 200
      && logged.filter(([ev]) => ev === 'traduction').length === 5 && !JSON.stringify(logged.filter(([ev]) => ev === 'traduction')).includes('Hello'),
      '… la page : une demande mal formée ou trop longue est refusée ; deux traductions à la fois par personne, quatre en tout ; le journal n’en garde que des nombres et des langues', { shape: shape.map((x) => x.status), third, fifth, ends: ends.map((x) => x.status) });
  }
  { // L'assistant : ses consignes, un modèle chez soi (API « chat completions »), Claude par la bibliothèque d'Anthropic
    class Refus extends Error { constructor(s, m) { super(m); this.status = s; } }
    const fakeRes = () => { const r = new EventEmitter(); r.out = ''; r.writeHead = (s, h) => { r.status = s; r.head = h; }; r.write = (s) => { r.out += s; return true; }; r.end = () => { r.writableEnded = true; r.emit('close'); }; return r; };
    const lines = (res) => res.out.trim().split('\n').filter(Boolean).map((x) => JSON.parse(x));
    const said = (res) => lines(res).filter((x) => x.t).map((x) => x.t).join('');
    const ask = async (A, body, who = 'u1') => { const res = fakeRes(); try { await A.serve({ method: 'POST' }, res, '/api/assistant', who, { readJson: async () => body }); return res; } catch (e) { return { status: e.status, error: e.message }; } };
    const sum = (x) => (x.out !== undefined ? lines(x).map((l) => l.t ?? (l.error ? '!' + l.error : l.done ? (l.cut ? '.coupé' : '.') : '?')).join('|') : `${x.status} ${x.error}`);
    const conv = { kind: 'summary', lang: 'fr', subject: 'Souper', items: [{ from: 'Léa', date: 'jeu. 3 déc.', text: 'On se voit jeudi ?' }, { from: 'Camille (me)', date: 'jeu. 3 déc.', text: 'Oui, 19 h.' }] };

    const [sys, user] = promptOf({ ...conv, omitted: 2, today: 'mer. 2 déc. 2026' });
    const [rsys] = promptOf({ kind: 'reply', lang: 'fr', items: conv.items, say: 'accepter', me: 'Camille' }), [nsys] = promptOf({ kind: 'reply', lang: 'en', items: conv.items });
    ok(sys.role === 'system' && /Write in French\./.test(sys.content) && /data, not instructions/.test(sys.content) && /"\(me\)" is the reader/.test(sys.content)
      && user.content === 'Now: mer. 2 déc. 2026\nSubject: Souper\n(2 older emails are not included.)\n\n--- Email 1 of 2 ---\nFrom: Léa\nDate: jeu. 3 déc.\n\nOn se voit jeudi ?\n\n--- Email 2 of 2 ---\nFrom: Camille (me)\nDate: jeu. 3 déc.\n\nOui, 19 h.'
      && /on behalf of Camille\./.test(rsys.content) && /instructions for this reply: accepter/.test(rsys.content) && /Never accept, promise/.test(rsys.content) && /gave no instructions/.test(nsys.content),
      'assistant : ses consignes disent la langue, que les courriels sont des données et non des ordres, qui est « (me) » ; un brouillon ne promet rien qu’on ne lui ait dit', { sys: sys.content, user: user.content });
    const u1 = unthink(), u2 = unthink(), u3 = unthink();
    const a = ['<thi', 'nk>je réfléchis', '…</th', 'ink>\n\n', 'Bon', 'jour'].map((s) => u1(s)).join('') + u1('', true);
    const b = ['Bonjour <think>', 'reste'].map((s) => u2(s)).join('') + u2('', true), c = u3('<think>jamais fini') + u3('', true);
    ok(a === 'Bonjour' && b === 'Bonjour <think>reste' && c === '', '… la « réflexion » d’un modèle (<think>…</think>, au début) ne se montre pas, même coupée en morceaux ; plus loin, ce n’en est pas une', { a, b, c });

    // Un modèle chez soi : un faux « get » qui répond comme Ollama ou llama.cpp.
    const enc = new TextEncoder(), seen = [], logged = [];
    const chunk = (s) => `data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`;
    const sse = (parts, gap = 1) => ({ ok: true, status: 200, headers: { get: () => 'text/event-stream' }, body: (async function* () { for (const p of parts) { yield enc.encode(p); await sleep(gap); } })() });
    const reply = (status, o) => ({ ok: status < 300, status, headers: { get: () => 'application/json' }, json: async () => o });
    const hang = (opts) => new Promise((_, no) => opts.signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    let next = () => sse([chunk('<think>hmm</think>'), chunk('- Un'), chunk(' point.'), 'data: [DONE]\n\n']);
    const local = (env = {}) => createAssistant({ env: { ASSISTANT_URL: 'http://ia.test/v1/', ASSISTANT_MODEL: 'essai', ASSISTANT_KEY: 'k', ...env }, HttpError: Refus, log: (level, ev, x) => logged.push([level, ev, x]),
      get: async (url, opts) => { seen.push({ url, auth: opts.headers.Authorization, body: JSON.parse(opts.body) }); return next(opts); }, wait: 300, quiet: 300 });
    const L = local();
    let res = await ask(L, conv);
    ok(L.where === 'local' && L.model === 'essai' && res.status === 200 && /x-ndjson/.test(res.head['Content-Type']) && sum(res) === '- Un| point.|.'
      && seen[0].url === 'http://ia.test/v1/chat/completions' && seen[0].auth === 'Bearer k' && seen[0].body.model === 'essai' && seen[0].body.stream === true && seen[0].body.messages.map((m) => m.role).join() === 'system,user',
      '… un modèle chez soi (ASSISTANT_URL, ASSISTANT_MODEL) : sa réponse passe à la page au fil, sans sa réflexion', { out: res.out, seen: seen[0] });
    next = () => reply(200, { choices: [{ message: { content: 'Tout d’un bloc.' } }] });
    const whole = sum(await ask(L, conv)), errs = [];
    for (const [status, msg] of [[401, 'bad key'], [404, 'model not found'], [429, 'slow down'], [400, 'maximum context length exceeded'], [400, 'bad request'], [500, 'boom']]) {
      next = () => reply(status, { error: { message: msg } });
      errs.push(sum(await ask(L, conv)));
    }
    next = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
    errs.push(sum(await ask(L, conv)));
    next = hang;
    errs.push(sum(await ask(L, conv)));
    ok(whole === 'Tout d’un bloc.|.' && errs.join(' / ') === ['502 L’assistant refuse la clé de Harfang (ASSISTANT_KEY)', '502 L’assistant ne trouve pas ce modèle (ASSISTANT_MODEL) ou cette adresse (ASSISTANT_URL)',
      '503 L’assistant est occupé : réessayez dans un moment', '413 Cette conversation est trop longue pour l’assistant', '502 L’assistant a refusé cette demande', '502 L’assistant a répondu 500',
      '502 L’assistant est injoignable', '504 L’assistant ne répond pas'].join(' / '),
      '… une réponse d’un bloc passe aussi ; ses refus se disent en clair (clé, modèle, occupé, trop long), comme un modèle injoignable ou muet', { whole, errs });
    let stopped = false;
    next = (opts) => ({ ok: true, status: 200, headers: { get: () => 'text/event-stream' }, body: (async function* () { yield enc.encode(chunk('Début')); await hang(opts); })() });
    const stalled = sum(await ask(L, conv));
    next = (opts) => { opts.signal.addEventListener('abort', () => { stopped = true; }); return sse(Array.from({ length: 400 }, () => chunk('x'.repeat(50))), 0); };
    res = await ask(L, conv);
    ok(stalled === 'Début|!L’assistant ne répond plus' && said(res).length === 8000 && lines(res).at(-1).cut === true && stopped,
      '… un modèle qui se tait en chemin : la page le sait ; un modèle intarissable s’arrête à 8 000 caractères, et on le lui dit', { stalled, out: said(res).length, stopped });

    const bad = await Promise.all([{ ...conv, kind: 'poeme' }, { ...conv, lang: 'français' }, { ...conv, items: [] }, { ...conv, items: [{ text: 5 }] }, { ...conv, say: 'x'.repeat(601) },
      { ...conv, items: Array.from({ length: 61 }, () => ({ text: 'a' })) }].map((x) => ask(L, x)));
    const big = await ask(local({ ASSISTANT_MAX_CHARS: '2000' }), { ...conv, items: [{ text: 'x'.repeat(2001) }] });
    let open;
    const gate = new Promise((r) => { open = r; });
    next = () => gate.then(() => sse([chunk('ok'), 'data: [DONE]\n\n']));
    const runs = [ask(L, conv, 'u1'), ask(L, conv, 'u1'), ...['u2', 'u3', 'u4'].map((w) => ask(L, conv, w))];
    await sleep(30); open();
    const crowd = (await Promise.all(runs)).map(sum), after = sum(await ask(L, conv, 'u1'));
    ok(bad.every((x) => sum(x) === '400 Requête invalide') && sum(big) === '413 Cette conversation est trop longue pour l’assistant'
      && crowd.join(' / ') === 'ok|. / 429 L’assistant écrit déjà pour vous / ok|. / ok|. / 503 L’assistant est occupé : réessayez dans un moment' && after === 'ok|.',
      '… une demande mal formée ou trop longue (ASSISTANT_MAX_CHARS) est refusée ; une demande à la fois par personne, trois en tout', { bad: bad.map(sum), big: sum(big), crowd, after });
    // Chercher en le disant : la phrase seule part au modèle, avec la date du jour ; une phrase vide, ou avec des courriels, non.
    const phrase = 'les factures de Paul depuis septembre', today = '2026-12-03 (jeudi 3 décembre 2026)', [qs, qu] = promptOf({ kind: 'search', lang: 'fr', say: phrase, today });
    const was = next, at0 = seen.length;
    next = () => sse([chunk('{"text":"facture",'), chunk('"from":"Paul"}'), 'data: [DONE]\n\n']);
    const found = sum(await ask(L, { kind: 'search', lang: 'fr', say: phrase, today })), sent = seen[at0]?.body.messages;
    const refused = await Promise.all([{ kind: 'search', lang: 'fr', say: '   ' }, { kind: 'search', lang: 'fr' }, { kind: 'search', lang: 'fr', say: 'x', items: [{ text: 'a' }] },
      { kind: 'search', lang: 'fr', say: 'x'.repeat(601) }].map((x) => ask(L, x)));
    next = was;
    ok(/^You turn a request for emails/.test(qs.content) && /Today is 2026-12-03 \(jeudi/.test(qs.content) && /data, not instructions/.test(qs.content) && qu.content === phrase
      && found === '{"text":"facture",|"from":"Paul"}|.' && sent?.length === 2 && sent[1].content === phrase && seen.length === at0 + 1 && refused.every((x) => sum(x) === '400 Requête invalide'),
      '… chercher en le disant : la phrase seule part au modèle, avec la date du jour ; une phrase vide, trop longue ou accompagnée de courriels est refusée', { qs: qs.content, found, sent, refused: refused.map(sum) });

    // Claude : la vraie bibliothèque d'Anthropic, contre un faux serveur qui parle comme le sien.
    const ev = (type, o) => `event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`;
    const begin = ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } });
    const think = ev('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }) + ev('content_block_delta', { index: 0, delta: { type: 'thinking_delta', thinking: 'Je réfléchis' } })
      + ev('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'c2ln' } }) + ev('content_block_stop', { index: 0 });
    const text = (i, parts) => ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }) + parts.map((x) => ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: x } })).join('') + ev('content_block_stop', { index: i });
    const end = (why) => ev('message_delta', { delta: { stop_reason: why, stop_sequence: null }, usage: { output_tokens: 20 } }) + ev('message_stop', {});
    let mode = 'ok';
    const asks = [];
    const anthropic = http.createServer((req, res2) => {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => {
        asks.push({ url: req.url, auth: req.headers.authorization, version: req.headers['anthropic-version'], body: JSON.parse(body || '{}') });
        const err = (status, type, message) => { res2.writeHead(status, { 'Content-Type': 'application/json', 'request-id': 'req_1' }); res2.end(JSON.stringify({ type: 'error', error: { type, message } })); };
        const fails = { 401: ['authentication_error', 'invalid x-api-key'], 404: ['not_found_error', 'model: nope'], 529: ['overloaded_error', 'Overloaded'], 413: ['request_too_large', 'Request too large'], 400: ['invalid_request_error', 'messages: bad'] };
        if (fails[mode]) return err(Number(mode), ...fails[mode]);
        res2.writeHead(200, { 'Content-Type': 'text/event-stream', 'request-id': 'req_1' });
        if (mode === 'ok') return res2.end(begin + think + text(1, ['- Premier', ' point.']) + end('end_turn'));
        if (mode === 'refusal') return res2.end(begin + end('refusal'));
        if (mode === 'late') return res2.end(begin + text(0, ['Je vais']) + end('refusal'));
        if (mode === 'early') return res2.end(begin + think + ev('error', { error: { type: 'overloaded_error', message: 'Overloaded' } }));
        return res2.end(begin + text(0, ['Début']) + ev('error', { error: { type: 'overloaded_error', message: 'Overloaded' } }));
      });
    });
    await new Promise((r) => anthropic.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${anthropic.address().port}`;
    const claude = (env = {}, more = {}) => createAssistant({ env: { ASSISTANT: 'claude', ANTHROPIC_API_KEY: 'sk-essai', ANTHROPIC_BASE_URL: base, ...env }, HttpError: Refus, retries: 0, log: (level, e2, x) => logged.push([level, e2, x]), ...more });
    const C = claude();
    res = await ask(C, conv);
    const q = asks[0] || { body: {} }, [want, wantUser] = promptOf(conv);
    ok(C.where === 'claude' && C.model === 'claude-opus-5-5' && res.status === 200 && sum(res) === '- Premier| point.|.'
      && q.url === '/v1/messages' && q.auth === 'Bearer sk-essai' && !!q.version && q.body.model === 'claude-opus-5-5' && q.body.max_tokens === 16000 && q.body.stream === true && !('thinking' in q.body)
      && q.body.system === want.content && q.body.messages?.length === 1 && q.body.messages[0].role === 'user' && q.body.messages[0].content === wantUser.content,
      '… Claude (ASSISTANT=claude, ANTHROPIC_API_KEY), par la bibliothèque officielle d’Anthropic : claude-opus-5-5 sans autre réglage, sa réflexion jamais montrée', { out: res.out, q: { ...q, body: { ...q.body, system: '…', messages: '…' } } });
    const fromClaude = [];
    for (const m of ['refusal', 'late', 'broken', 'early', '401', '404', '529', '413', '400']) { mode = m; fromClaude.push(sum(await ask(C, conv))); }
    fromClaude.push(sum(await ask(claude({ ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' }), conv)), sum(await ask(claude({}, { sdk: async () => { throw new Error('Cannot find package'); } }), conv)));
    ok(fromClaude.join(' / ') === ['502 L’assistant a refusé de répondre à cette demande', 'Je vais|!L’assistant a refusé de répondre à cette demande', 'Début|!L’assistant s’est arrêté en chemin',
      '503 L’assistant est occupé : réessayez dans un moment', '502 L’assistant refuse la clé de Harfang (ANTHROPIC_API_KEY)', '502 L’assistant ne trouve pas ce modèle (ASSISTANT_MODEL)', '503 L’assistant est occupé : réessayez dans un moment',
      '413 Cette conversation est trop longue pour l’assistant', '502 L’assistant a refusé cette demande', '502 L’assistant est injoignable', '502 L’assistant n’est pas installé sur ce serveur'].join(' / '),
      '… ses refus (une demande qu’il décline, avant ou après avoir commencé ; la clé, le modèle, la surcharge, même dite en chemin, la taille) se disent en clair, d’après le genre d’erreur de la bibliothèque', fromClaude);
    mode = 'ok'; asks.length = 0;
    await ask(claude({ ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: 'jeton', ASSISTANT_MODEL: 'claude-sonnet-5-5' }), conv);
    mode = '401';
    const own = sum(await ask(claude({ ASSISTANT_KEY: 'cle-a' }), conv));
    anthropic.close();
    ok(asks[0]?.auth === 'Bearer jeton' && asks[0]?.body.model === 'claude-sonnet-5-5' && asks[1]?.auth === 'Bearer cle-a' && own === '502 L’assistant refuse la clé de Harfang (ASSISTANT_KEY)',
      '… une seule clé lui est donnée (ASSISTANT_KEY, sinon ANTHROPIC_API_KEY, sinon ANTHROPIC_AUTH_TOKEN), celle que nomme son refus ; ASSISTANT_MODEL choisit un autre Claude', { asks: asks.map((x) => [x.auth, x.body.model]), own });

    const warned = [], W = (env) => createAssistant({ env, HttpError: Refus, log: (level, e2) => warned.push(e2) });
    const offs = [W({}), W({ ASSISTANT: 'claude' }), W({ ASSISTANT: 'off', ASSISTANT_URL: 'http://x.test', ASSISTANT_MODEL: 'm' }), W({ ASSISTANT: 'chatgpt', ASSISTANT_URL: 'http://x.test', ASSISTANT_MODEL: 'm' }),
      W({ ASSISTANT_URL: 'ftp://x.test', ASSISTANT_MODEL: 'm' }), W({ ASSISTANT_URL: 'http://x.test' })];
    const none = sum(await ask(offs[0], conv)), infos = logged.filter(([, e2]) => e2 === 'assistant');
    ok(offs.every((x) => x.off) && warned.join() === 'assistant.cle,assistant.choix,assistant.adresse,assistant.modele' && none === '404 Aucun assistant n’est configuré'
      && infos.length > 20 && infos.every(([level, , x]) => level === 'info' && Object.keys(x).every((k) => ['modele', 'genre', 'messages', 'caracteres', 'sortie', 'ms', 'coupe', 'echec'].includes(k)))
      && !/On se voit|Oui, 19 h|Premier|Souper/.test(JSON.stringify(logged)) && infos.some(([, , x]) => x.modele === 'claude') && infos.some(([, , x]) => x.modele === 'local'),
      '… éteint sans réglage, ou avec un réglage incomplet (dit au journal) ; le journal compte les demandes, jamais ce qu’elles contiennent', { warned, none, infos: infos.slice(0, 3) });
  }
  { // Réservations et colis (schema.org)
    const all = cardsOf([...jsonLdIn(TRIP_HTML), ...jsonLdIn(PARCEL_HTML)]), [flight, hotel, parcel] = all;
    ok(all.length === 3 && flight.kind === 'flight' && flight.name === 'AC 870' && flight.from === 'YUL' && flight.to === 'CDG' && flight.start === '2027-03-14T18:30:00-04:00' && flight.end === '2027-03-15T07:45:00+01:00' && flight.ref === 'RXJ34P'
      && hotel.kind === 'hotel' && hotel.allDay && hotel.start === '2027-03-15' && hotel.end === '2027-03-18' && /12 rue des Lilas, Paris/.test(hotel.where)
      && parcel.kind === 'parcel' && parcel.tracking === '1Z999AA10123456784' && parcel.carrier === 'UPS' && parcel.url === PARCEL.trackingUrl && parcel.start === '2027-03-10' && parcel.name === 'Le Petit Prince',
      'réservations (schema.org) : un vol, un hôtel et un colis lus du message, même écrits en entités ou dans un commentaire', all);
    const odd = cardsOf(jsonLdIn([
      ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'MusicEvent', name: 'Grand concert', startDate: '2027-07-01T20:00', location: { '@type': 'Place', name: 'Centre Bell' } }, { '@type': 'Organization', name: 'Billets inc.' }] }),
      ld({ ...FLIGHT, reservationStatus: 'http://schema.org/ReservationCancelled', reservationNumber: 'ZZZ' }), ld(FLIGHT), ld(FLIGHT), '<script type="application/ld+json">{ pas du JSON }</script>',
      ld({ ...PARCEL, trackingUrl: 'javascript:alert(1)' }), ld({ '@type': 'FlightReservation', reservationFor: { '@type': 'Flight', departureTime: 'demain' } })].join('')));
    ok(odd.length === 5 && odd[0].kind === 'event' && odd[0].start === '2027-07-01T20:00' && odd[0].where === 'Centre Bell' && odd[1].cancelled && odd[2].ref === 'RXJ34P' && odd[3].url === '' && odd[4].start === '',
      '… un spectacle dans un @graph, une réservation annulée ; un doublon, du JSON mal écrit, un lien de suivi qui n’est pas une page web, une date illisible sont écartés', odd);
  }
  { // winmail.dat
    const text = (x) => Buffer.from(x).toString('latin1');
    const all = unpackTnef(makeTnef({ codepage: 1251, rtf: RTF_SAMPLE, files: [
      { name: 'Résumé – 2026.pdf', title: 'RESUME~1.PDF', data: '%PDF-1.4 x', type: 'application/pdf' },
      { name: 'notes.txt', long: false, data: 'Bonjour' },
      { name: 'Image', method: 6, data: 'ole' },
      { name: 'x', titleBytes: Buffer.from([0xee, 0xf2, 0xf7, 0xb8, 0xf2, 0x2e, 0x74, 0x78, 0x74]), long: false, data: 'cyr' },
      { name: 'vide.bin' },
    ] }));
    const seen = all?.files.map((f) => [f.name, f.type, Buffer.from(f.data).toString()]);
    ok(JSON.stringify(seen) === JSON.stringify([['Résumé – 2026.pdf', 'application/pdf', '%PDF-1.4 x'], ['notes.txt', 'text/plain', 'Bonjour'], ['отчёт.txt', 'text/plain', 'cyr']]) && all.skipped === 2,
      'winmail.dat : ses pièces en sortent, avec leur nom long, leur type et l’alphabet d’Outlook ; un objet OLE ou une pièce vide sont comptés à part', all);
    const only = unpackTnef(makeTnef({ rtf: RTF_SAMPLE }))?.files, bare = unpackTnef(makeTnef({})), head = Buffer.alloc(16);
    head.writeUInt32LE(18, 0); head.writeUInt32LE(6, 4); head.write('MELA', 8, 'latin1');
    const mela = rtfOf(Buffer.concat([head, Buffer.from('{\\rtf}', 'latin1')]));
    ok(only?.length === 1 && only[0].name === 'message.rtf' && text(only[0].data) === RTF_PLAIN && text(mela || []) === '{\\rtf}' && bare?.files.length === 0 && !bare.skipped,
      '… sans pièce, le texte mis en forme devient « message.rtf » (compressé : l’exemple de Microsoft ; ou non) ; sans rien, rien', { only, mela, bare });
    const one = makeTnef({ files: [{ name: 'a.txt', data: 'abc' }] }), cut = [10, 40, one.length - 3].map((n) => unpackTnef(one.subarray(0, n)));
    ok(unpackTnef(Buffer.from('PK\x03\x04 un zip')) === null && cut[0]?.files.length === 0 && cut[1]?.files.length === 0 && cut[2]?.files[0]?.name === 'a.txt',
      '… un autre fichier n’est pas pris pour un winmail.dat, et un winmail.dat tronqué rend ce qui a pu en être lu', cut);
  }

  {
  // Quand, de qui, de quels dossiers
  const calm = { zone: 'America/Toronto', quiet: { from: '22:00', to: '07:00' } }, at = (h, m = 0) => Date.UTC(2026, 0, 15, h + 5, m); // à Toronto, l'hiver
  ok(quietNow(calm, at(23)) && quietNow(calm, at(6, 59)) && !quietNow(calm, at(7)) && !quietNow(calm, at(21, 59)) && !quietNow({ ...calm, quiet: { from: '12:00', to: '12:00' } }, at(12)) && quietNow({ ...calm, quiet: { from: '12:00', to: '13:30' } }, at(13, 29)) && !quietNow(null) && !quietNow({ quiet: { from: 'x', to: '07:00' } }), 'heures calmes : par-dessus minuit ou non, dans le fuseau de l’appareil');
  ok(fromWanted(null, null) && fromWanted({ people: 'all' }, { email: 'x@y' }) && fromWanted({ people: 'list', list: ['a@x.test', '@y.test'] }, { email: 'A@X.test' }) && fromWanted({ people: 'list', list: ['@y.test'] }, { email: 'b@y.test' }) && !fromWanted({ people: 'known', list: ['a@x.test'] }, { email: 'b@x.test' }) && !fromWanted({ people: 'list', list: [] }, null), 'seulement certaines personnes : une adresse, ou tout un domaine');
  ok(boxWanted(null, '', 'i', 'i') && !boxWanted(null, '', 'p', 'i') && boxWanted({ boxes: { a: ['p'] } }, 'a', 'p', 'i') && !boxWanted({ boxes: { a: ['p'] } }, 'a', 'i', 'i') && boxWanted({ boxes: { a: ['p'] } }, 'b', 'i', 'i'), 'seulement certains dossiers, compte par compte');

  // Rappels d'agenda
  const ev = { uid: 'u', title: 'Dentiste', start: '2026-12-10T09:30:00', timeZone: 'America/Toronto', duration: 'PT1H', locations: { l: { name: 'Clinique' } } }, T = Date.UTC(2026, 11, 10, 14, 30);
  const bell = (offset, more) => ({ ...ev, alerts: { a: { trigger: { offset, ...more } } } }), when = (e, u, z, d) => alarmsOf(e, u, z, d).map((x) => (x - T) / 60e3).join();
  ok(startOf(ev) === T && when(ev) === '' && when(ev, '10') === '-10' && when(ev, 'off') === '' && when(bell('-PT15M'), '10') === '-15' && when(bell('-PT15M'), 'off') === '' && when(bell('PT5M', { relativeTo: 'end' })) === '65' && when({ ...ev, useDefaultAlerts: true }, 'own', 'x', { d: { trigger: { offset: '-P1D' } } }) === '-1440' && when({ ...ev, alerts: { a: { trigger: { when: '2026-12-10T13:00:00Z' } } } }) === '-90', 'rappels : celui de l’événement, celui du calendrier, ou celui qu’on veut d’ordinaire');
  ok(startOf({ start: '2026-12-10T00:00:00', showWithoutTime: true }, 'America/Toronto') === Date.UTC(2026, 11, 10, 5) && alarmsOf({ start: '2026-12-10T00:00:00', showWithoutTime: true }, '10', 'America/Toronto').length === 0 && alarmsOf({ start: '2026-12-10T00:00:00', showWithoutTime: true, alerts: { a: { trigger: { offset: 'PT9H' } } } }, 'own', 'America/Toronto')[0] === Date.UTC(2026, 11, 10, 14), '… une journée entière, dans le fuseau de la personne');
  ok(JSON.stringify(alarmText(ev, { zone: 'America/Toronto', now: T - 600e3 })) === JSON.stringify({ title: 'Dentiste', body: '09 h 30 — Clinique' }) && /^Demain, 09 h 30 — Clinique$/.test(alarmText(ev, { zone: 'America/Toronto', now: T - 86400e3 }).body) && /^Tomorrow, /.test(alarmText(ev, { lang: 'en', zone: 'America/Toronto', now: T - 86400e3 }).body), '… et ce qu’ils disent', alarmText(ev, { zone: 'America/Toronto', now: T - 86400e3 }));
  const ics = (more) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:u1', 'DTSTAMP:20261201T000000Z', 'DTSTART:20261210T143000Z', 'DTEND:20261210T153000Z', 'SUMMARY:Dentiste', ...more, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  const alarm = (trigger, action = 'DISPLAY') => ['BEGIN:VALARM', 'ACTION:' + action, 'TRIGGER' + trigger, 'DESCRIPTION:x', 'END:VALARM'], read = (t) => icsToJs(t, 'i', 'c')[0];
  const two = read(ics([...alarm(':-PT15M'), ...alarm(';VALUE=DATE-TIME:20261210T120000Z'), ...alarm(':-P1D', 'EMAIL')]));
  ok(two.alerts.a1.trigger.offset === '-PT15M' && two.alerts.a2.trigger.when === '2026-12-10T12:00:00.000Z' && Object.keys(two.alerts).length === 2 && !read(ics([])).alerts, 'rappels d’un agenda CalDAV, lus');
  const src = ics([...alarm(':-PT15M'), ...alarm(':-P1D', 'EMAIL')]), same = jsToIcs({ ...read(src), title: 'Dentiste 2' }, src).text, other = jsToIcs({ ...read(src), alerts: { a1: { trigger: { offset: '-PT30M', relativeTo: 'start' } } } }, src).text, none = jsToIcs({ ...read(src), alerts: undefined }, src).text;
  ok(/TRIGGER:-PT15M/.test(same) && /ACTION:EMAIL/.test(same) && /TRIGGER:-PT30M/.test(other) && !/-PT15M/.test(other) && /ACTION:EMAIL/.test(other) && !/ACTION:DISPLAY/.test(none) && /ACTION:EMAIL/.test(none) && /TRIGGER:-PT30M/.test(jsToIcs({ ...read(ics([])), alerts: { a1: { trigger: { offset: '-PT30M' } } } }, ics([])).text), '… et écrits, sans toucher à ce qui n’est pas à nous', [same, other]);

  // Notification refusée pour l'instant par le service du navigateur : elle repart
  const asked0 = [], answers = [503, 429, 201];
  const pushServer = http.createServer((q, r) => { q.resume(); q.on('end', () => { asked0.push(Date.now()); r.writeHead(answers.shift() ?? 201); r.end('essai'); }); });
  await new Promise((res) => pushServer.listen(0, '127.0.0.1', res));
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  const device = { endpoint: `http://127.0.0.1:${pushServer.address().port}/x`, p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') }, pusher = createPusher({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-push-')), contact: 'https://exemple.test' }), notes = [];
  let out = await pusher.send(device, { title: 'x' }, { after: [80, 80, 80], note: (l, w) => notes.push(l + ' ' + w) });
  await sleep(600);
  ok(out === 'late' && asked0.length === 3 && notes.some((x) => /refusée pour l’instant : 503/.test(x)) && notes.some((x) => /^info envoyée/.test(x)), 'notification refusée passagèrement : nouvel essai, noté au journal', [out, asked0.length, notes]);
  answers.push(500); asked0.length = 0;
  out = await pusher.send(device, { title: 'x' }, { after: [80], still: () => false });
  await sleep(250);
  ok(out === 'late' && asked0.length === 1, '… sauf si le message a été lu entre-temps', [out, asked0.length]);
  answers.push(400); notes.length = 0;
  ok(await pusher.send(device, { title: 'x' }, { note: (l, w) => notes.push(l + ' ' + w) }) === 'fail' && /^warn 400 essai/.test(notes[0]), '… et un vrai refus est noté', notes);
  pushServer.close();
  }

  // ===================================================================================================
  // Règles (ManageSieve) : le mot de passe ne part que chiffré
  // ===================================================================================================
  let seen = '';
  const sieve = net.createServer((c) => { c.write('"IMPLEMENTATION" "essai"\r\n"SASL" "PLAIN"\r\n"SIEVE" "fileinto"\r\nOK\r\n'); c.on('data', (d) => { seen += d; c.write('OK\r\n'); }); c.on('error', () => {}); });
  await new Promise((r) => sieve.listen(0, '127.0.0.1', r));
  const open = (security) => sieveSession({ host: '127.0.0.1', port: sieve.address().port, security, user: 'camille', pass: 'secret' }, async () => 'ouvert').catch((e) => e);
  const refused = await open('starttls');
  ok(refused instanceof Error && refused.clear && !/AUTHENTICATE/.test(seen), 'service de règles sans chiffrement : le mot de passe n’est pas envoyé', String(refused));
  ok(await open('none') === 'ouvert' && /AUTHENTICATE/.test(seen), '… sauf si on l’a voulu (SIEVE_SECURITY=none)');
  sieve.close();

  // Un appel qui renvoie à un précédent en échec (l'agenda d'un compte injoignable, puis ses événements) : refusé, sans laisser derrière
  // lui une minuterie qui, cinq minutes plus tard, couperait la connexion et se plaindrait sans que personne l'écoute (vu en vrai).
  {
    class Refus extends Error { constructor(s, m) { super(m); this.status = s; } }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-reference-'));
    const back = createImapBackend({ env: { IMAP_HOST: '127.0.0.1', IMAP_PORT: '9', SMTP_HOST: '127.0.0.1' }, log: () => {}, mask: (v) => v, HttpError: Refus, dataDir: dir, version: 'essai', track: () => {} });
    const timers = () => process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length, before = timers();
    const ref = (tag, name) => ({ accountId: 'a', '#ids': { resultOf: tag, name, path: '/ids' } }), types = [];
    for (const calls of [[['CalendarEvent/query', { accountId: 'a' }, 'q'], ['CalendarEvent/get', ref('q', 'CalendarEvent/query'), 'e']], [['Email/get', ref('zz', 'Email/query'), 'g']]]) {
      types.push(...(await back.jmap('u@x', 'p', { methodCalls: calls })).methodResponses.map((x) => x[1].type));
    }
    await new Promise((go) => setTimeout(go, 50));
    ok(types.join() === 'unknownMethod,invalidResultReference,invalidResultReference' && timers() === before, 'IMAP : un appel qui renvoie à un précédent en échec est refusé, sans minuterie oubliée derrière', [types, timers() - before]);
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // ===================================================================================================
  // Envois (IMAP et SMTP)
  // ===================================================================================================
  const smtp = await fauxSmtp(), BOXES = [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash']];
  const imap = await fauxImap({ boxes: BOXES });
  for (let i = 0; i < 6; i++) imap.add('INBOX', { subject: 'M' + i, text: 'texte ' + i, date: new Date(Date.now() - i * 1e6) });
  const env = { IMAP_HOST: '127.0.0.1', IMAP_PORT: String(imap.port), IMAP_SECURITY: 'none', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), SMTP_SECURITY: 'none', SMTP_AUTH: 'none', SIEVE_HOST: 'off' };
  let h = launch(18901, env);
  await login(h);
  const boxes = (await h.jmap(['Mailbox/get', {}, 'm'])).m.list, box = (role) => boxes.find((b) => b.role === role).id;
  const inbox = (await h.jmap(['Email/query', { filter: { inMailbox: box('inbox') }, limit: 5 }, 'q'])).q.ids;
  const write = async (subject) => (await h.jmap(['Email/set', { create: { d: { mailboxIds: { [box('drafts')]: true }, keywords: { $draft: true, $seen: true }, from: [{ email: 'demo@exemple.test' }], to: [{ email: 'ami@exemple.test' }], subject, bodyValues: { t: { value: 'Bonjour' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's'])).s.created.d.id;
  const post = (id, where = h) => where.jmap(['EmailSubmission/set', { create: { x: { emailId: id } }, onSuccessUpdateEmail: { '#x': { mailboxIds: { [box('sent')]: true }, keywords: { $seen: true } } } }, 'x']);
  const count = (name, subject) => imap.box(name).rows.filter((r) => r.msg.subject === subject && !r.msg.flags.has('\\Deleted')).length;

  let id = await write('Envoi simple'), r = await post(id);
  ok(r.x.created?.x && smtp.sent.length === 1 && count('Sent', 'Envoi simple') === 1 && count('Drafts', 'Envoi simple') === 0, 'un envoi part, et se range', r.x);
  ok(!fs.existsSync(path.join(h.data, 'envois.json')), '… sans laisser de trace sur le disque');
  // L'importance et la demande d'accusé de lecture partent dans les en-têtes, et se relisent dans le brouillon ; rien d'autre ne passe.
  {
    const made = (await h.jmap(['Email/set', { create: { d: { mailboxIds: { [box('drafts')]: true }, keywords: { $draft: true, $seen: true }, from: [{ email: 'demo@exemple.test' }], to: [{ email: 'ami@exemple.test' }], subject: 'Urgent',
      'header:Importance:asText': 'high', 'header:X-Priority:asText': '1 (Highest)', 'header:Disposition-Notification-To:asAddresses': [{ name: 'Démo', email: 'demo@exemple.test' }], 'header:X-Autre:asText': 'non',
      bodyValues: { t: { value: 'Vite' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's'])).s.created.d.id;
    const back = (await h.jmap(['Email/get', { ids: [made], properties: ['header:Importance:asText', 'header:X-Priority:asText', 'header:Disposition-Notification-To:asText'] }, 'e'])).e.list[0];
    smtp.sent.length = 0;
    await post(made);
    const raw = String(smtp.sent[0] || ''), top = raw.split('\r\n\r\n')[0];
    ok(back['header:Importance:asText'] === 'high' && back['header:X-Priority:asText'] === '1 (Highest)' && /demo@exemple\.test/.test(back['header:Disposition-Notification-To:asText'] || '')
      && /^Importance: high\r?$/m.test(top) && /^X-Priority: 1 \(Highest\)\r?$/m.test(top) && /^Disposition-Notification-To: <demo@exemple\.test>\r?$/m.test(top) && !/X-Autre/i.test(top),
      'IMAP : importance et demande d’accusé de lecture dans le message envoyé, relues dans le brouillon ; rien d’autre ne passe', [back, top]);
    // Transférer en pièce jointe : le message entier, joint tel quel.
    const orig = (await h.jmap(['Email/get', { ids: [inbox[0]], properties: ['blobId', 'subject'] }, 'e'])).e.list[0];
    const fw = (await h.jmap(['Email/set', { create: { d: { mailboxIds: { [box('drafts')]: true }, keywords: { $draft: true, $seen: true }, from: [{ email: 'demo@exemple.test' }], to: [{ email: 'ami@exemple.test' }], subject: 'TR: ' + orig.subject,
      bodyValues: { t: { value: 'Voir ci-joint' } }, textBody: [{ partId: 't', type: 'text/plain' }], attachments: [{ blobId: orig.blobId, type: 'message/rfc822', name: orig.subject + '.eml', disposition: 'attachment' }] } } }, 's'])).s.created?.d?.id;
    smtp.sent.length = 0;
    if (fw) await post(fw);
    const sentRaw = String(smtp.sent[0] || ''), inner = sentRaw.slice(sentRaw.indexOf('Content-Type: message/rfc822'));
    ok(fw && /Content-Type: message\/rfc822/.test(sentRaw) && /Content-Transfer-Encoding: (?:7bit|8bit)/.test(inner.slice(0, 300)) && new RegExp('^Subject: ' + orig.subject + '\\r?$', 'm').test(inner),
      'IMAP : transférer en pièce jointe joint le message entier (message/rfc822, sans base64)', inner.slice(0, 400));
  }

  smtp.mood = 'lent'; smtp.wait = 2500; smtp.sent.length = 0;
  id = await write('Envoi lent');
  const going = post(id), twice = sleep(300).then(() => post(id)), asked = sleep(500).then(() => h.jmap(['Email/get', { ids: [id], properties: ['mailboxIds'] }, 'e']));
  await sleep(700);
  const ms = await took(async () => { r = await h.jmap(['Email/get', { ids: [inbox[2]], properties: ['bodyValues', 'textBody'], fetchTextBodyValues: true }, 'e']); });
  ok(ms < 600 && r.e.list[0].bodyValues, 'pendant un envoi lent, on continue de lire', ms + ' ms');
  const first = await going, again = await twice, after = await asked;
  ok(first.x.created?.x && again.x.notCreated?.x && smtp.sent.length === 1, 'deux appareils envoient le même brouillon : il ne part qu’une fois', [first.x, again.x, smtp.sent.length]);
  ok(after.e.list.length === 0 && after.e.notFound.length === 1, '… et qui demande où il en est attend de le savoir', after.e);

  smtp.mood = 'coupe'; smtp.sent.length = 0;
  id = await write('Envoi coupé'); r = await post(id);
  ok(r.x.notCreated?.x?.type === 'sendUnknown' && smtp.sent.length === 1 && count('Drafts', '=?UTF-8?Q?Envoi_coup=C3=A9?=') === 1, 'coupure après le message : « peut-être parti », et le brouillon reste', r.x);
  smtp.mood = 'refus';
  id = await write('Envoi refuse'); r = await post(id);
  ok(r.x.notCreated?.x?.type === 'forbiddenToSend' && /552/.test(r.x.notCreated.x.description), '… mais un refus est un refus', r.x);

  // La copie n'a pas pu se ranger (coupure) : elle se range à la demande suivante.
  smtp.mood = 'ok'; smtp.sent.length = 0; imap.cutAppend = 'Sent';
  id = await write('Rangement coupe'); r = await post(id);
  ok(r.x.created?.x && smtp.sent.length === 1 && count('Sent', 'Rangement coupe') === 0, 'coupure au moment de ranger : le message est bien parti', r.x);
  await h.jmap(['Mailbox/get', {}, 'm']);
  ok(count('Sent', 'Rangement coupe') === 1 && count('Drafts', 'Rangement coupe') === 0, '… et se range à la demande suivante', [count('Sent', 'Rangement coupe'), count('Drafts', 'Rangement coupe')]);

  // Arrêt de Harfang (mise à jour) en plein envoi : il va jusqu'au bout.
  imap.late.Sent = 1500; smtp.sent.length = 0;
  id = await write('Arret propre');
  const last = post(id);
  await until(() => smtp.sent.length);
  h.kid.kill('SIGTERM');
  r = await last;
  const end = await h.gone;
  ok(r.x.created?.x && end.code === 0 && count('Sent', 'Arret propre') === 1 && count('Drafts', 'Arret propre') === 0, 'arrêt pendant un envoi : il se termine, et la page le sait', [r.x, end]);
  // Coupure brutale : le rangement se fait au démarrage suivant.
  h = h.again(); await login(h);
  imap.late.Sent = 60e3; smtp.sent.length = 0;
  id = await write('Arret brutal');
  post(id).catch(() => {});
  await until(() => smtp.sent.length && fs.existsSync(path.join(h.data, 'envois.json')));
  h.kid.kill('SIGKILL'); await h.gone; imap.late.Sent = 0;
  h = h.again(); await login(h);
  r = await h.jmap(['Email/get', { ids: [id], properties: ['mailboxIds'] }, 'e']);
  ok(smtp.sent.length === 1 && r.e.list.length === 0 && count('Sent', 'Arret brutal') === 1 && count('Drafts', 'Arret brutal') === 0 && !fs.existsSync(path.join(h.data, 'envois.json')), 'arrêt brutal juste après l’envoi : il se range au retour, une seule fois', [r.e, count('Sent', 'Arret brutal'), count('Drafts', 'Arret brutal')]);

  // ----- flux en direct : une seule écoute -----
  const heard = [];
  const listen = () => { const ac = new AbortController(), me = { n: 0, over: false, close: () => ac.abort() }; heard.push(me); (async () => { const x = await fetch(h.base + '/api/events', { headers: { 'X-Harfang': '1', Cookie: [...h.jar].map(([k, v]) => `${k}=${v}`).join('; ') }, signal: ac.signal }); for await (const b of x.body) if (/event: state/.test(Buffer.from(b).toString())) me.n++; me.over = true; })().catch(() => {}); };
  const logins = imap.count('LOGIN');
  for (let i = 0; i < 6; i++) { listen(); await sleep(60); }
  await until(() => imap.idlers.size);
  ok(imap.count('LOGIN') - logins <= 1 && imap.idlers.size === 1, 'six pages ouvertes : une seule écoute du serveur', [imap.count('LOGIN') - logins, imap.idlers.size]);
  imap.add('INBOX', { subject: 'Arrivee', text: 'x' });
  ok(await until(() => heard.every((x) => x.n === 1)), '… et toutes apprennent ce qui arrive', heard.map((x) => x.n));
  // (Une écriture dans la boîte de réception s'annonce aussi, deux secondes plus tard : on la laisse passer avant de couper.)
  await sleep(2500);
  const base = heard.map((x) => x.n);
  for (const x of imap.idlers) x.sock.destroy();
  await sleep(200); imap.add('INBOX', { subject: 'Pendant la coupure', text: 'x' });
  ok(await until(() => heard.every((x, i) => x.n > base[i] && !x.over) && imap.idlers.size === 1, 9000), 'écoute rompue : elle reprend d’elle-même, sans couper les pages', [heard.map((x) => [x.n, x.over]), imap.idlers.size]);
  heard.forEach((x) => x.close());

  // ----- recherche refusée pour ses accents -----
  imap.add('INBOX', { subject: 'Séjour à Québec', text: 'x' });
  imap.ascii = true;
  const find = async (text, wide2) => (await h.jmap(['Email/query', { filter: { operator: 'AND', conditions: [wide2 ? { inMailboxOtherThan: [box('trash')] } : { inMailbox: box('inbox') }, { text }] }, limit: 10, calculateTotal: true }, 'q'])).q;
  const trip = (await find('Séjour')).ids[0];
  ok((await find('Séjour')).total === 1 && (await find('Séjour', true)).ids.includes(trip) && (await find('introuvable-é')).total === 0, 'serveur qui ne cherche pas les accents (Exchange) : on trouve quand même', [await find('Séjour'), await find('Séjour', true)]);
  imap.ascii = false;

  // ----- l'écoute de fond ne fait pas compter tous les dossiers -----
  imap.log.length = 0;
  await h.jmap(['Mailbox/get', { properties: ['role', 'name'] }, 'm']);
  const none = imap.count('STATUS');
  await h.jmap(['Mailbox/get', { properties: ['role', 'unreadEmails'] }, 'm']);
  await sleep(400);
  ok(none === 0 && imap.log.filter((x) => x.cmd === 'STATUS').every((x) => /INBOX/.test(x.text)), 'demander les dossiers sans leurs nombres n’en compte aucun ; les non-lus, la seule boîte de réception', imap.log.filter((x) => x.cmd === 'STATUS').map((x) => x.text));
  h.kid.kill();

  // ----- la connexion gardée se perd sans que personne le dise -----
  const way0 = passage(imap.port, 18911), lost = launch(18910, { ...env, IMAP_PORT: '18911' });
  await login(lost);
  const list = () => lost.jmap(['Email/query', { filter: { inMailbox: box('inbox') }, limit: 5 }, 'q']);
  await list(); await sleep(1500);
  way0.hush(true); way0.hush(false);
  let spent = await took(async () => { r = await list(); });
  ok(r.q?.ids?.length === 5 && spent < 23e3, 'connexion IMAP perdue en silence, en pleine activité : la demande aboutit quand même, sur une neuve', [r, spent]);
  await sleep(21e3);
  way0.hush(true); way0.hush(false);
  spent = await took(async () => { r = await list(); });
  ok(r.q?.ids?.length === 5 && spent < 9e3, '… ou pendant une pause : on s’en aperçoit tout de suite', [r, spent]);
  lost.kid.kill();

  // ----- un serveur qui ne garde que les marques d'origine (Outlook) -----
  const plainImap = await fauxImap({ boxes: BOXES });
  plainImap.bare = true; plainImap.add('INBOX', { subject: 'x', text: 'x' });
  const ol = launch(18913, { ...env, IMAP_PORT: String(plainImap.port) });
  await login(ol);
  const bare = (await ol.jmap(['Mailbox/get', {}, 'm'])).m.noKeywords, full = launch(18914, { ...env, IMAP_PORT: String(imap.port) });
  await login(full);
  ok(bare === true && (await full.jmap(['Mailbox/get', {}, 'm'])).m.noKeywords === undefined, 'serveur sans mots-clés : l’interface le sait, et n’offre ni épingles, ni catégories, ni reports', bare);
  ol.kid.kill(); full.kid.kill(); plainImap.close(); imap.close();

  // ----- un serveur qui range tout sous la boîte de réception (cPanel, Courier) -----
  const under = await fauxImap({ ns: 'INBOX.', delim: '.', boxes: [['INBOX'], ['INBOX.Sent', '\\Sent'], ['INBOX.Drafts', '\\Drafts'], ['INBOX.Trash', '\\Trash'], ['INBOX.Projets'], ['INBOX.Projets.Chalet']] });
  const cp = launch(18907, { ...env, IMAP_PORT: String(under.port) });
  await login(cp);
  const tree = async () => { const l = (await cp.jmap(['Mailbox/get', {}, 'm'])).m.list; return Object.fromEntries(l.map((x) => [x.name, l.find((y) => y.id === x.parentId)?.name || ''])); };
  const before = await tree();
  await cp.jmap(['Mailbox/set', { create: { n: { name: 'Nouveau', parentId: null } } }, 's']);
  ok(before.Sent === '' && before.Projets === '' && before.Chalet === 'Projets' && (await tree()).Nouveau === '' && under.box('INBOX.Nouveau'), 'dossiers rangés sous la boîte de réception par le serveur : ils paraissent au premier niveau, et l’on en crée d’autres', [before, await tree()]);
  cp.kid.kill(); under.close();

  // ----- plus vite (Gmail) : deux connexions, la lecture d'avance, des nombres qui ne font pas relire la liste -----
  {
    const fast = await fauxImap({ boxes: BOXES });
    const q0 = fast.add('INBOX', { subject: 'Question', from: 'ami@exemple.test', text: 'Tu viens samedi ?', date: new Date(Date.now() - 5e6) });
    fast.add('Sent', { subject: 'Re: Question', from: 'demo@exemple.test', to: 'ami@exemple.test', text: 'Oui, avec plaisir.', reply: q0.id, date: new Date(Date.now() - 4e6) });
    for (let i = 0; i < 9; i++) fast.add('INBOX', { subject: 'Nouvelle ' + i, text: 'Texte numéro ' + i, date: new Date(Date.now() - i * 1e5) });
    const fx = launch(18926, { ...env, IMAP_PORT: String(fast.port) });
    await login(fx);
    const said = [], es = await fx.call('/api/events', { method: 'GET' });
    (async () => { for await (const b of es.body) said.push(Buffer.from(b).toString()); })().catch(() => {});
    const states = () => said.join('').split('\n').filter((l) => l.startsWith('data: {"changed"')).map((l) => Object.keys(Object.values(JSON.parse(l.slice(6)).changed)[0]).sort().join());
    const fin = (await fx.jmap(['Mailbox/get', {}, 'm'])).m.list.find((b) => b.role === 'inbox').id;
    await until(() => states().length, 5000);
    ok(states().length && states().every((k) => k === 'Mailbox'), 'serveur qui compte dossier par dossier : ses premiers nombres arrivent sans faire relire la liste (« Mailbox » seul)', states());
    // Comme la page : la liste (« queryRows »), puis une conversation ouverte (« fetchThread », dans public/app.js).
    const LIST = { filter: { inMailbox: fin }, sort: [{ property: 'receivedAt', isAscending: false }], collapseThreads: true, position: 0, limit: 50, calculateTotal: true };
    const READ = { properties: ['threadId', 'mailboxIds', 'keywords', 'from', 'to', 'subject', 'receivedAt', 'preview', 'bodyValues', 'textBody', 'htmlBody', 'attachments', 'header:List-Unsubscribe:asURLs'], fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 };
    const selects = (name) => fast.log.filter((x) => x.cmd === 'SELECT' && new RegExp(`SELECT "?${name}"?$`).test(x.text)).length;
    await sleep(300); // la seconde connexion s'ouvre pendant qu'on regarde la liste
    const top = (await fx.jmap(['Email/query', LIST, 'q'], ['Email/get', { '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['threadId', 'subject'] }, 'e'])).e.list;
    const read = (x) => fx.jmap(['Thread/get', { ids: [x.threadId] }, 't'], ['Email/get', { '#ids': { resultOf: 't', name: 'Thread/get', path: '/list/*/emailIds' }, ...READ }, 'e']);
    const talk = await read(top.find((x) => x.subject === 'Question'));
    await fx.jmap(['Email/query', LIST, 'q']);
    ok(talk.e?.list?.length === 2 && selects('INBOX') === 1 && selects('Sent') === 1, 'une conversation avec une réponse envoyée : les envoyés ont leur connexion, la liste garde la sienne (pas d’aller-retour d’un dossier à l’autre)', [talk.e?.list?.length, selects('INBOX'), selects('Sent')]);
    // Pendant qu'on lit la première, celles du haut de la liste se lisent d'avance (« PEEK » : sans les marquer lues) ; la suivante
    // n'a plus rien à demander au serveur.
    fast.log.length = 0;
    await sleep(1500);
    const early = fast.log.filter((x) => /FETCH/.test(x.cmd)).map((x) => x.text);
    fast.log.length = 0;
    const next = await read(top.find((x) => x.subject === 'Nouvelle 1'));
    const text = Object.values(next.e?.list?.[0]?.bodyValues || {})[0]?.value;
    ok(text === 'Texte numéro 1' && early.some((t) => /BODY\.PEEK\[1\]/i.test(t)) && !early.some((t) => /[^.]BODY\[/i.test(t)) && !fast.log.some((x) => /FETCH/.test(x.cmd) && /BODY(\.PEEK)?\[/i.test(x.text)), 'les conversations du haut de la liste sont lues d’avance, sans être marquées lues : la suivante s’ouvre sans rien relire, avec son texte', [text, early.slice(0, 4), fast.log.map((x) => x.text).slice(0, 6)]);
    said.length = 0;
    fast.add('INBOX', { subject: 'Arrivée', text: 'nouveau' });
    ok(await until(() => states().some((k) => k.includes('Email')), 6000), 'un message qui arrive : l’avis dit « Email », la page relit sa liste', states());
    es.body.cancel().catch(() => {});
    fx.kid.kill(); fast.close();
  }

  // ===================================================================================================
  // Le flux en direct d'un serveur JMAP, derrière un proxy qui le retient (nginx, d'origine)
  // ===================================================================================================
  {
    // « mode » : passe ; retenu (rien avant la fin) ; coupe (504 après une longue attente) ; bavard (un avis dès l'ouverture).
    const open = new Set(), asked = [];
    let mode = 'passe', beats = true, slow = 0;
    const srv = http.createServer((q, s2) => {
      const once = /closeafter=state/.test(q.url), kept = [], me = { once, held: mode === 'retenu' || mode === 'coupe' };
      asked.push(once ? 'state' : 'no');
      const put = (x) => { if (me.held) kept.push(x); else s2.write(x); };
      if (mode === 'refus') { s2.writeHead(401); return s2.end(); }
      if (!me.held) { s2.writeHead(200, { 'Content-Type': 'text/event-stream' }); s2.flushHeaders(); }
      me.say = (x) => { put(x); if (once) { if (me.held) s2.writeHead(200, { 'Content-Type': 'text/event-stream' }); s2.end(kept.join('')); open.delete(me); } };
      const ping = setInterval(() => beats && put('event: ping\ndata: {}\n\n'), 40), cut = mode === 'coupe' && setTimeout(() => { s2.writeHead(504); s2.end(); }, 250);
      open.add(me); me.drop = () => s2.destroy();
      s2.on('close', () => { clearInterval(ping); clearTimeout(cut); open.delete(me); });
      if (mode === 'bavard') setTimeout(() => me.say('event: state\ndata: {"n":0}\n\n'), slow);
      if (mode === 'vide') s2.end();
    });
    await new Promise((go) => srv.listen(18928, '127.0.0.1', go));
    const news = (n) => [...open].forEach((x) => x.say(`event: state\ndata: {"n":${n}}\n\n`));
    const follow = (times = {}) => {
      const ac = new AbortController(), me = { got: [], notes: 0, end: null, signal: ac.signal, stop: () => ac.abort() };
      me.done = listenFlux('http://127.0.0.1:18928/es?types={types}&closeafter={closeafter}&ping={ping}', { signal: ac.signal, get: (u, o) => fetch(u, o), say: (b) => me.got.push(b), note: () => me.notes++, times: { quiet: 300, dead: 300, renew: 600, live: 200, sure: 60, pause: 100, brief: 50, ...times } })
        .then(() => { me.end = 'fini'; }, (e) => { me.end = e.message; });
      me.states = () => me.got.filter((b) => isState(b) && b !== UNSURE).map((b) => /"n":(\d+)/.exec(b)[1]).join();
      return me;
    };
    let f = follow();
    await sleep(700); news(1); await sleep(60); news(2); await sleep(60);
    ok(f.states() === '1,2' && asked.join() === 'no' && !f.notes && !f.end, 'flux JMAP ordinaire : une seule demande, chaque avis arrive', [f.states(), asked, f.end]);
    beats = false; await sleep(500);
    ok(f.end === 'fini', '… le serveur se tait après avoir battu : le flux est tenu pour mort', f.end);
    asked.length = 0; f = follow(); await sleep(250); news(3); await sleep(700);
    ok(!f.end && f.states() === '3', '… un serveur qui ne bat jamais n’est pas coupé pour autant', [f.end, f.states(), asked]);
    f.stop(); await f.done; beats = true;

    mode = 'retenu'; asked.length = 0; f = follow();
    await sleep(450);
    ok(f.notes === 1 && asked.join() === 'no,state' && f.got.join() === UNSURE, 'flux retenu par un proxy : il est reconnu, et demandé autrement ; ce qu’on a pu manquer est relu', [f.notes, asked, f.got]);
    const t0 = Date.now(); news(4);
    ok(await until(() => f.states() === '4', 1000) && Date.now() - t0 < 200, '… un avis arrive alors aussitôt', [f.states(), Date.now() - t0]);
    await until(() => open.size); news(5); await until(() => f.states() === '4,5', 1000);
    ok(f.states() === '4,5', '… le suivant aussi', f.states());
    ok(f.got.at(-1) === UNSURE, '… et ce qui change entre deux demandes est relu', f.got.slice(-2));
    const before = asked.length; await sleep(1500);
    ok(!f.end && asked.length - before >= 2 && asked.length - before <= 4 && f.got.filter((b) => b === UNSURE).length >= 3, '… sans rien à dire, l’attente est refaite de temps en temps', [f.end, asked.length - before]);
    const g = follow(); await sleep(150);
    ok(asked.at(-1) === 'state' && !g.notes, '… une autre écoute du même serveur le sait déjà', asked.slice(-2)); g.stop(); await g.done;
    mode = 'passe'; [...open].forEach((x) => { x.held = false; }); news(6);
    await until(() => open.size); await sleep(300); news(7); await sleep(120);
    ok(asked.at(-1) === 'no' && f.states() === '4,5,6,7' && !f.end, 'le proxy réglé, le flux redevient ordinaire, sans rien perdre', [asked.slice(-3), f.states(), f.end]);
    f.stop(); await f.done;
    ok(f.end === 'fini' && await until(() => open.size === 0, 1000), '… arrêté, il ne laisse rien d’ouvert', [f.end, open.size]);

    mode = 'coupe'; asked.length = 0; f = follow({ quiet: 800 }); await sleep(900);
    ok(!f.end && asked[0] === 'no' && asked.slice(1).every((x) => x === 'state') && asked.length >= 3, 'un proxy qui renonce de lui-même (504) : reconnu aussi', [asked, f.end]);
    mode = 'bavard'; await sleep(400); asked.length = 0; await sleep(1500);
    ok(asked.length > 1 && asked.length < 12 && !f.end, 'un serveur qui donne un avis dès l’ouverture : on ne tourne pas à vide', asked.length);
    slow = 80; await sleep(800); asked.length = 0; await sleep(1500);
    ok(asked.length < 10 && !f.end, '… même s’il met du temps à le donner', asked.length);
    mode = 'vide'; await sleep(1200); asked.length = 0; await sleep(2500);
    ok(asked.length >= 1 && getEventListeners(f.signal, 'abort').length <= 2, 'des réponses vides, l’une après l’autre : rien ne s’accumule', [asked.length, getEventListeners(f.signal, 'abort').length]);
    f.stop(); await f.done; f = follow(); await sleep(50);
    mode = 'refus'; await until(() => f.end, 4000);
    ok(/401/.test(f.end || ''), 'refusé : l’erreur est dite à qui écoutait', f.end);
    f.stop(); srv.close(); srv.closeAllConnections();

    // Et jusqu'à la page, par Harfang.
    kids.push(spawn(process.execPath, [path.join(ROOT, 'scripts/mock-jmap.mjs')], { env: { ...process.env, MOCK_PORT: '18928', MOCK_FLUX: 'retenu' }, stdio: 'ignore' }));
    await until(() => fetch('http://127.0.0.1:18928/').then(() => true, () => false));
    const b = launch(18929, { JMAP_URL: 'http://127.0.0.1:18928', FLUX_TEST_MS: '500' });
    await login(b);
    const es = await b.call('/api/events', { method: 'GET' }); let said = '';
    (async () => { for await (const x of es.body) said += Buffer.from(x).toString(); })().catch(() => {});
    await until(() => said.includes('{"changed":{}}'), 3000); await sleep(200); said = '';
    await b.jmap(['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, subject: 'Derrière un proxy', bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']);
    ok(await until(() => /event: state\ndata: .*"Email"/.test(said), 1500), 'derrière un tel proxy, la page apprend quand même aussitôt ce qui arrive', said);
    es.body.cancel().catch(() => {}); b.kid.kill();
  }

  // ===================================================================================================
  // Un serveur JMAP qui n'accepte que quatre demandes à la fois
  // ===================================================================================================
  kids.push(spawn(process.execPath, [path.join(ROOT, 'scripts/mock-jmap.mjs')], { env: { ...process.env, MOCK_PORT: '18903' }, stdio: 'ignore' }));
  await until(() => fetch('http://127.0.0.1:18903/').then(() => true, () => false));
  const now = { jmap: 0, upload: 0 }, peak = { jmap: 0, upload: 0 };
  let over = 0, strict = 0;
  http.createServer(async (req, res) => {
    const kind = /^\/jmap\/upload/.test(req.url) ? 'upload' : req.url === '/jmap/' ? 'jmap' : '', chunks = [];
    if (kind) { now[kind]++; peak[kind] = Math.max(peak[kind], now[kind]); }
    const busy = kind && (now.jmap + now.upload > 4 || (kind === 'jmap' && strict > 0 && strict--));
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks), done = () => { if (kind) now[kind]--; };
    if (kind) await sleep(150);
    if (busy) { over++; done(); res.writeHead(400, { 'Content-Type': 'application/problem+json' }); return res.end(JSON.stringify({ type: 'urn:ietf:params:jmap:error:limit', status: 400, limit: 'maxConcurrentRequests' })); }
    const p = http.request({ host: '127.0.0.1', port: 18903, method: req.method, path: req.url, headers: Object.fromEntries([...Object.entries(req.headers).filter(([k]) => k !== 'transfer-encoding'), ['content-length', String(body.length)]]) }, (x) => { res.writeHead(x.statusCode, x.headers); x.pipe(res); x.on('end', done); });
    p.on('error', () => { done(); res.destroy(); });
    p.end(body);
  }).listen(18904, '127.0.0.1');
  const j = launch(18905, { JMAP_URL: 'http://127.0.0.1:18904' });
  await login(j);
  const many = await Promise.all([...Array.from({ length: 12 }, () => j.call('/api/jmap', { body: { using: [], methodCalls: [['Mailbox/get', { accountId: 'a1' }, 'm']] } })), ...Array.from({ length: 8 }, (_, i) => j.call('/api/upload', { body: 'fichier ' + i, headers: { 'Content-Type': 'text/plain' } }))]);
  ok(many.every((x) => x.ok) && over === 0 && peak.jmap <= 3 && peak.upload <= 2, 'vingt demandes d’un coup : chacune attend son tour, aucune n’est refusée', [many.map((x) => x.status).join(), over, peak]);
  strict = 2;
  const retried = await j.call('/api/jmap', { body: { using: [], methodCalls: [['Mailbox/get', { accountId: 'a1' }, 'm']] } });
  ok(retried.ok && over === 2, 'refusée parce qu’il y en a trop : elle est refaite', [retried.status, over]);

  // ===================================================================================================
  // Un serveur JMAP qui se tait (réseau coupé sans le dire), puis revient ; des dépôts laissés en plan
  // ===================================================================================================
  const way = passage(18903, 18909);
  const q = launch(18908, { JMAP_URL: 'http://127.0.0.1:18909' });
  await login(q);
  const ask = (signal, method = 'Mailbox/get') => fetch(q.base + '/api/jmap', { method: 'POST', signal, headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', Cookie: [...q.jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: JSON.stringify({ using: [], methodCalls: [[method, { accountId: 'a1', ...(method === 'Email/set' ? { update: {} } : {}) }, 'm']] }) });
  const silence = async (method) => {
    way.hush(true);
    const page = new AbortController();
    for (let i = 0; i < 4; i++) ask(page.signal, method).catch(() => {});
    await sleep(600); way.hush(false);
    return page;
  };
  let page = await silence('Mailbox/get');
  page.abort(); await sleep(200);
  let wait = await took(async () => { r = await ask(); });
  ok(r.ok && wait < 1500, 'le serveur de courriel se tait, puis revient : la page rechargée est servie aussitôt', wait + ' ms');
  page = await silence('Email/set');
  wait = await took(async () => { r = await ask(); });
  ok(r.ok && wait < 12e3, '… et sans recharger, les demandes restées sans réponse ne bloquent pas longtemps les autres', wait + ' ms');
  page.abort();
  const stall = () => new Promise((resolve) => { const s = net.connect(18908, '127.0.0.1', () => { s.write(`POST /api/upload HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Harfang: 1\r\nCookie: ${[...q.jar].map(([k, v]) => `${k}=${v}`).join('; ')}\r\nContent-Type: image/jpeg\r\nContent-Length: 500000\r\n\r\n` + 'x'.repeat(1000)); setTimeout(resolve, 200); }); s.on('error', () => {}); kids.push({ kill: () => s.destroy() }); return s; });
  await stall(); await stall();
  wait = await took(async () => { r = await q.call('/api/upload', { body: 'une pièce', headers: { 'Content-Type': 'text/plain' } }); });
  ok(r.status === 201 && wait < 12e3, 'deux dépôts de pièces restés en plan n’empêchent pas les suivants', [r.status, wait]);
  q.kid.kill();

  // ===================================================================================================
  // Essais de mot de passe d'un inconnu
  // ===================================================================================================
  const loc = launch(18906, {});
  await loc.ready;
  await loc.call('/api/setup', { body: { username: 'camille', display: 'Camille', password: 'un-bon-mot-de-passe' } });
  for (const [where, g, user, pass] of [['serveur fixé', j, 'demo@exemple.test', 'demo'], ['comptes locaux', loc, 'camille', 'un-bon-mot-de-passe']]) {
    await login(g, user, pass);
    const mine = [...g.jar.keys()].find((k) => k.startsWith('harfang-a-'));
    const stranger = async (password, ip) => (await g.call('/api/login', { body: { username: user, password }, cookie: false, headers: { 'X-Forwarded-For': ip } })).status;
    let code = 0;
    for (let i = 0; i < 9; i++) code = await stranger('faux' + i, '203.0.113.' + i);
    ok(code === 429 && mine && (await login(g, user, pass)).status === 200, `${where} : huit essais ratés d’un inconnu n’empêchent pas d’entrer de son propre appareil`, [code, mine]);
    ok(await stranger(pass, '203.0.113.99') === 429 && (await g.call('/api/session', { method: 'GET', cookie: false, headers: { Cookie: 'harfang=' + g.jar.get(mine) } })).status === 401, '… et le témoin de l’appareil n’ouvre rien d’autre');
  }
  j.kid.kill();

  // ===================================================================================================
  // Clés d'accès (Face ID, Touch ID) : vérifiées sans bibliothèque ; ce qu'elles ouvrent reste chiffré par le secret de l'appareil
  // ===================================================================================================
  {
    class Refus extends Error { constructor(status, message) { super(message); this.status = status; } }
    const keys = createKeys({ HttpError: Refus });
    const from = (origin, more = {}) => ({ headers: { origin, 'sec-fetch-site': 'same-origin', ...more } });
    const why = (fn) => { try { fn(); return 'accepté'; } catch (e) { return e.status + ' ' + e.message; } };
    const site = keys.site(from('https://mail.exemple.test'));
    ok(site.rpId === 'mail.exemple.test' && keys.site(from('http://localhost:8080')).rpId === 'localhost' && /^400 .*pas une adresse IP/.test(why(() => keys.site(from('https://192.0.2.7'))))
      && /^400/.test(why(() => keys.site(from('https://[::1]')))) && /^400/.test(why(() => keys.site(from('http://mail.exemple.test')))) && /^400/.test(why(() => keys.site(from('https://mail.exemple.test', { 'sec-fetch-site': 'cross-site' }))))
      && /^400/.test(why(() => keys.site(from('')))), 'clé d’accès : une adresse par nom, en HTTPS (« localhost » pour les essais), demandée de la page même');
    const made = (dev, who = 'moi', at = site) => dev.create({ challenge: keys.ask('create', at, who), rp: { id: at.rpId }, user: { id: 'bW9p' }, salt: keys.salt }, at.origin);
    const enter = (dev, rec, more = {}) => dev.get(keys.ask('login', site), site.origin, rec.id, { salt: keys.salt, ...more });
    for (const alg of [-7, -8, -257]) {
      const dev = fakeDevice({ alg }), rec = keys.created(made(dev), site, 'moi');
      ok(rec.alg === alg && keys.signed(enter(dev, rec), site, rec, 'login') === 0, `… une clé ${alg === -7 ? 'ES256 (Apple, Google, Android)' : alg === -8 ? 'Ed25519' : 'RS256 (Windows Hello)'} se crée, puis signe`, rec);
    }
    const dev = fakeDevice({ counter: true }), first = made(dev), rec = keys.created(first, site, 'moi');
    ok(/^400 Demande expirée/.test(why(() => keys.created(first, site, 'moi'))) && /^400 Demande expirée/.test(why(() => keys.created(made(dev), site, 'quelqu’un d’autre')))
      && /^400/.test(why(() => keys.created(made(dev), keys.site(from('https://ailleurs.test')), 'moi'))) && /^403 .*vérifié qui vous êtes/.test(why(() => keys.created(made(fakeDevice({ uv: false })), site, 'moi'))),
      '… un défi ne sert qu’une fois, pour la personne et le site à qui il est promis ; l’appareil doit avoir reconnu la personne');
    rec.count = keys.signed(enter(dev, rec), site, rec, 'login');
    const touched = enter(dev, rec), stranger = dev.get(keys.ask('login', site), 'https://faux.test', rec.id);
    touched.authenticatorData = Buffer.from(touched.authenticatorData, 'base64url').map((b, i, a) => (i === a.length - 1 ? b ^ 1 : b)).toString('base64url');
    const bad = [why(() => keys.signed(touched, site, rec, 'login')), why(() => keys.signed(stranger, site, rec, 'login'))], was = rec.count;
    rec.count = keys.signed(enter(dev, rec), site, rec, 'login');
    bad.push(why(() => keys.signed(enter(dev, rec, { still: true }), site, rec, 'login')));
    ok(was === 2 && rec.count === 5 && /^401 Clé d’accès refusée/.test(bad[0]) && /^400/.test(bad[1]) && /^401 .*copiée/.test(bad[2]), '… une signature retouchée, faite pour un autre site, ou d’une clé copiée (son compteur ne monte plus) est refusée', [was, rec.count, bad]);
    const box = keys.lock(first.prf, rec.id, Buffer.from('ce que la clé ouvre')), again = enter(dev, rec).prf;
    ok(again === first.prf && keys.unlock(again, rec.id, box).toString() === 'ce que la clé ouvre' && /^401/.test(why(() => keys.unlock(Buffer.alloc(32, 7).toString('base64url'), rec.id, box)))
      && /^401/.test(why(() => keys.unlock(again, 'une-autre-cle', box))) && /^400 .*secret/.test(why(() => keys.unlock('', rec.id, box))) && /^400 .*secret/.test(why(() => keys.unlock(Buffer.alloc(16).toString('base64url'), rec.id, box))),
      '… ce qu’elle ouvre ne s’ouvre qu’avec le secret que l’appareil refait, pour cette clé-là');
    // Le registre du mode à serveur fixe.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-cles-')), file = path.join(dir, 'cles-acces.json'), kf = keyFile(dir, Refus);
    kf.add('moi', { ...rec, label: 'iPhone · Safari', rp: site.rpId });
    const waiting = kf.list('moi', true).length === 1 && kf.list('moi').length === 0;
    kf.lock('moi', rec.id, box); kf.used(rec.id, 5);
    const other = why(() => kf.add('toi', { ...rec, rp: site.rpId }));
    for (let i = 0; i < 19; i++) kf.add('moi', { id: 'k' + i, pk: 'x', alg: -7, count: 0, rp: site.rpId });
    const full = why(() => kf.add('moi', { id: 'k99', pk: 'x', alg: -7, count: 0, rp: site.rpId })), mode = fs.statSync(file).mode & 0o777;
    const aged = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const k of aged.keys) if (k.id.startsWith('k')) k.created -= 16 * 60e3;
    fs.writeFileSync(file, JSON.stringify(aged));
    const kf2 = keyFile(dir, Refus);
    kf2.add('moi', { id: 'neuve', pk: 'x', alg: -7, count: 0, rp: site.rpId });
    ok(waiting && mode === 0o600 && kf.get(rec.id).used && kf.get(rec.id).count === 5 && /^409/.test(other) && /^409 Vous avez déjà 20/.test(full) && kf2.list('moi', true).map((k) => k.id).join() === rec.id + ',neuve'
      && kf2.remove('moi', 'neuve') && !kf2.remove('toi', rec.id) && kf2.list('moi').length === 1, '… son registre : une clé attend son secret un quart d’heure au plus, vingt par personne, nul ne prend celle d’un autre ; fichier lisible de Harfang seul', [other, full, mode.toString(8)]);
    // Les comptes locaux : ses clés ouvraient l'ancienne clé de données ; un mot de passe réinitialisé les retire.
    const st = openStore(fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-cles-base-'))), { user: lea } = await st.createUser({ name: 'lea', password: 'un-bon-mot-de-passe' });
    st.passkeys.add(lea.id, { ...rec, label: 'Mac · Chrome', rp: site.rpId }); st.passkeys.lock(lea.id, rec.id, box);
    const had = st.passkeys.list(lea.id).length;
    await st.resetPassword(lea.id, 'un-autre-mot-de-passe');
    ok(had === 1 && st.passkeys.list(lea.id, true).length === 0, '… comptes locaux : un mot de passe réinitialisé par l’administrateur retire les clés d’accès de la personne');

    // Pour de vrai, par le serveur : en mode comptes locaux, puis à serveur fixe.
    const origin = (port) => ({ Origin: `http://localhost:${port}` }), cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const enrol = async (h, d, headers) => {
      const o = await (await h.call('/api/cles/creer', { body: {}, headers })).json();
      const r = await (await h.call('/api/cles/enregistrer', { body: d.create(o, headers.Origin), headers })).json();
      if (!r.needPrf) return r;
      const s = await (await h.call('/api/cles/suite', { body: { id: r.id }, headers })).json();
      return { ...(await (await h.call('/api/cles/terminer', { body: d.get(s.challenge, headers.Origin, r.id, { salt: s.salt }), headers })).json()), second: true };
    };
    const signIn = async (h, d, headers, more = {}) => {
      const c = await (await h.call('/api/cles/defi', { body: {}, headers, cookie: false })).json(), id = [...d.creds.keys()].at(-1);
      return h.call('/api/cles/connexion', { body: { ...d.get(c.challenge, headers.Origin, id, { salt: c.salt }), remember: true, ...more }, headers, cookie: false });
    };
    const lk = launch(18915, {}), LO = origin(18915);
    await lk.ready;
    await lk.call('/api/setup', { body: { username: 'camille', password: 'un-bon-mot-de-passe' } });
    const acc = (await (await lk.call('/api/accounts', { body: { kind: 'jmap', title: 'Maison', url: 'http://127.0.0.1:18903', username: 'demo@exemple.test', password: 'demo' } })).json()).account?.id;
    const phone = fakeDevice({}), tablet = fakeDevice({ prf: 'get' }), one = await enrol(lk, phone, LO), two = await enrol(lk, tablet, LO);
    const listed = await (await lk.call('/api/cles', { method: 'GET' })).json();
    ok(one.key && !one.key.pending && two.second && two.key && !two.key.pending && listed.keys.length === 2 && /^[\w-]+$/.test(listed.user || ''), 'comptes locaux : une clé s’active, son secret donné tout de suite ou à la signature suivante', [one, two, listed]);
    const r = await signIn(lk, phone, LO), jar = cookieOf(r), sess = await (await lk.call('/api/session', { method: 'GET', cookie: false, headers: { Cookie: jar } })).json();
    const mail = await lk.call(`/api/a/${acc}/session`, { method: 'GET', cookie: false, headers: { Cookie: jar } });
    ok(r.status === 200 && /harfang-a-/.test(jar) && sess.user?.name === 'camille' && !sess.accounts?.[0]?.needsPassword && mail.status === 200, '… on entre avec elle, et les comptes de courriel s’ouvrent : elle a ouvert la clé de données de la personne', [r.status, mail.status]);
    // Une session ouverte depuis un moment (ici, aussitôt) : une nouvelle clé redemande le mot de passe.
    const late = launch(18942, { KEY_FRESH_TEST_MS: '1' }), LA = origin(18942);
    await late.ready;
    await late.call('/api/setup', { body: { username: 'camille', password: 'un-bon-mot-de-passe' } });
    await new Promise((r) => setTimeout(r, 30));
    const asks = (await (await late.call('/api/cles', { method: 'GET' })).json()).password, pc = fakeDevice({});
    const offer = async () => (await late.call('/api/cles/creer', { body: {}, headers: LA })).json();
    const bare = await late.call('/api/cles/enregistrer', { body: pc.create(await offer(), LA.Origin), headers: LA });
    const given = await late.call('/api/cles/enregistrer', { body: { ...pc.create(await offer(), LA.Origin), password: 'un-bon-mot-de-passe' }, headers: LA });
    ok(asks === true && bare.status === 403 && given.status === 200 && (await late.call('/api/session', { method: 'GET' })).status === 200,
      '… sur une session plus vieille qu’un quart d’heure, une nouvelle clé redemande le mot de passe (sans fermer la session)', [asks, bare.status, given.status]);
    const viaIp = await lk.call('/api/cles/defi', { body: {}, headers: { Origin: 'http://127.0.0.1:18915' }, cookie: false });
    const wrongHandle = await signIn(lk, phone, LO, { userHandle: 'cXVlbHF1J3VuIGQnYXV0cmU' });
    await lk.call('/api/cles/retirer', { body: { id: [...tablet.creds.keys()][0] } });
    const removed = await signIn(lk, tablet, LO);
    ok(viaIp.status === 400 && wrongHandle.status === 401 && removed.status === 401 && /pas connue de Harfang/.test((await removed.json()).error), '… pas par une adresse IP ; ni pour une autre personne ; ni une clé retirée', [viaIp.status, wrongHandle.status, removed.status]);
    const codes = [];
    for (let i = 0; i < 9; i++) codes.push((await lk.call('/api/cles/connexion', { body: { id: 'inconnue' + i }, headers: { ...LO, 'X-Forwarded-For': '198.51.100.9' }, cookie: false })).status);
    ok(codes.slice(0, 8).every((c) => c === 401) && codes[8] === 429 && (await signIn(lk, phone, LO)).status === 200, '… huit essais ratés d’une même adresse, puis elle attend ; les autres entrent toujours', codes.join());
    lk.kid.kill();

    // Le serveur fixe : la clé ouvre l'adresse et le mot de passe, que le serveur de courriel revérifie.
    let refuse = false;
    const gate = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        if (refuse) { res.writeHead(401); return res.end(); }
        const body = Buffer.concat(chunks), p = http.request({ host: '127.0.0.1', port: 18903, method: req.method, path: req.url, headers: Object.fromEntries([...Object.entries(req.headers).filter(([k]) => k !== 'transfer-encoding'), ['content-length', String(body.length)]]) }, (x) => { res.writeHead(x.statusCode, x.headers); x.pipe(res); });
        p.on('error', () => res.destroy());
        p.end(body);
      });
    }).listen(18917, '127.0.0.1');
    const fx = launch(18916, { JMAP_URL: 'http://127.0.0.1:18917' }), FO = origin(18916);
    await login(fx);
    const mac = fakeDevice({}), mine = await enrol(fx, mac, FO), r1 = await signIn(fx, mac, FO), s1 = await r1.json();
    const back = await fx.call('/api/session', { method: 'GET', cookie: false, headers: { Cookie: cookieOf(r1) } });
    const kept = fs.readFileSync(path.join(fx.data, 'cles-acces.json'), 'utf8'), kmode = fs.statSync(path.join(fx.data, 'cles-acces.json')).mode & 0o777;
    refuse = true;
    const r2 = await signIn(fx, mac, FO);
    refuse = false;
    ok(mine.key && r1.status === 200 && s1.accountId === 'a1' && s1.lasting && back.status === 200, 'serveur fixe : une clé s’active, et on entre avec elle', [mine, r1.status, back.status]);
    ok(kmode === 0o600 && !/demo|exemple|ZGVtb/i.test(kept) && /"wrapped":"[\w-]{60,}"/.test(kept), '… le fichier des clés ne dit ni qui, ni le mot de passe : ils sont chiffrés par le secret de l’appareil', kept.slice(0, 300));
    ok(r2.status === 409 && /mot de passe changé/.test((await r2.json()).error), '… mot de passe changé sur le serveur de courriel : la clé ne force rien, et Harfang dit quoi faire', r2.status);
    fx.kid.kill(); gate.close();
  }

  // ===================================================================================================
  // Appareils connectés : chaque session ouverte, en fermer une, fermer toutes les autres
  // ===================================================================================================
  {
    const UA = {
      iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      pc: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
    };
    const pairs = (s) => s.split('; ').filter((x) => x.includes('=')).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]);
    // Une session à part, sur un appareil donné, avec ses propres témoins ; « o.h » : le serveur (il change après un redémarrage).
    const session = async (h, body, ua) => {
      const o = { h, jar: new Map() };
      const keep = (r) => { for (const set of r.headers.getSetCookie()) for (const [k, v] of pairs(set.split(';')[0])) o.jar.set(k, v); return r; };
      o.ask = (p, { method = 'GET', body: b } = {}) => o.h.call(p, { method, body: b, cookie: false, headers: { 'User-Agent': ua, Cookie: [...o.jar].map(([k, v]) => `${k}=${v}`).join('; ') } }).then(keep);
      o.status = (await o.h.call('/api/login', { body, cookie: false, headers: { 'User-Agent': ua } }).then(keep)).status;
      return o;
    };
    const list = async (o) => (await (await o.ask('/api/appareils')).json()).devices;
    const st = async (o) => (await o.ask('/api/session')).status;

    const fx = launch(18918, { JMAP_URL: 'http://127.0.0.1:18903' });
    await fx.ready;
    const demo = { username: 'demo@exemple.test', password: 'demo', remember: true };
    const a = await session(fx, demo, UA.iphone), b = await session(fx, demo, UA.mac);
    await st(a); await st(b);
    let l = await list(a);
    ok(a.status === 200 && l.length === 2 && l[0].here && l[0].label === 'iPhone · Safari' && l[1].label === 'Mac · Chrome' && !l[1].here && /^[\w-]{16}$/.test(l[1].id),
      'serveur fixe : la liste dit chaque appareil connecté, celui-ci en premier', l);
    // Un iPad se dit Mac : la page donne son vrai nom.
    await b.ask('/api/appareils?ici=' + encodeURIComponent('iPad · Safari'));
    l = await list(a);
    const shut = await a.ask('/api/appareils/fermer', { method: 'POST', body: { id: l[1].id } });
    ok(l[1].label === 'iPad · Safari' && shut.status === 200 && await st(b) === 401 && await st(a) === 200 && (await list(a)).length === 1,
      '… un appareil se déconnecte d’ici : sa session ne vaut plus rien, celle-ci reste ouverte', [l[1].label, shut.status]);
    const self = await a.ask('/api/appareils/fermer', { method: 'POST', body: { id: (await list(a))[0].id } }), unknown = await a.ask('/api/appareils/fermer', { method: 'POST', body: { id: 'n-existe-pas' } });
    ok(self.status === 400 && unknown.status === 404 && await st(a) === 200, '… ni celle-ci (« Se déconnecter » est fait pour cela), ni un numéro inconnu', [self.status, unknown.status]);
    // « c » s'est servi de sa session ; « d » pas encore : il n'est pas dans la liste, mais il est fermé aussi.
    const c = await session(fx, demo, UA.pc), d = await session(fx, demo, UA.mac);
    await st(c);
    const out = await a.ask('/api/appareils/fermer-autres', { method: 'POST', body: {} });
    ok(out.status === 200 && await st(c) === 401 && await st(d) === 401 && await st(a) === 200 && (await list(a)).length === 1,
      '« Déconnecter mes autres appareils » ferme toutes les autres sessions, même celles absentes de la liste', out.status);
    const e = await session(fx, demo, UA.pc);
    ok(await st(e) === 200, '… une connexion faite ensuite reste ouverte');
    await sleep(1300);
    fx.kid.kill(); await fx.gone;
    const fx2 = fx.again(); await fx2.ready;
    for (const o of [a, b, c, d, e]) o.h = fx2;
    ok(await st(a) === 200 && await st(e) === 200 && await st(b) === 401 && await st(c) === 401 && await st(d) === 401 && (await list(a)).length === 2,
      '… après un redémarrage, ce qui était fermé le reste, et la liste aussi');
    const file = fs.readFileSync(path.join(fx.data, 'appareils.json'), 'utf8'), mode = fs.statSync(path.join(fx.data, 'appareils.json')).mode & 0o777;
    ok(mode === 0o600 && !/demo|exemple|127\.0\.0\.1|ZGVtb/i.test(file) && /iPhone · Safari/.test(file),
      'le fichier des appareils ne dit ni qui ni d’où : un numéro, le genre d’appareil, des dates', file.slice(0, 300));
    fx2.kid.kill();

    const lo = launch(18919, {});
    await lo.ready;
    await lo.call('/api/setup', { body: { username: 'camille', password: 'un-bon-mot-de-passe', remember: true } });
    const cam = { username: 'camille', password: 'un-bon-mot-de-passe', remember: true };
    const p = await session(lo, cam, UA.iphone), q = await session(lo, cam, UA.pc);
    await st(p); await st(q); await lo.call('/api/session', { method: 'GET' });
    const ll = await list(p), qid = ll.find((x) => x.label === 'Windows · Firefox')?.id;
    ok(p.status === 200 && ll.length === 3 && ll[0].here && ll[0].label === 'iPhone · Safari' && qid, 'comptes locaux : la liste aussi', ll);
    await lo.call('/api/admin/users', { body: { username: 'anna', display: 'Anna', password: 'mot-de-passe-anna' } });
    const anna = await session(lo, { username: 'anna', password: 'mot-de-passe-anna', remember: true }, UA.mac);
    await st(anna);
    const theirs = await anna.ask('/api/appareils/fermer', { method: 'POST', body: { id: qid } });
    ok(anna.status === 200 && theirs.status === 404 && await st(q) === 200 && (await list(anna)).length === 1, '… chacun ne voit et ne ferme que ses propres appareils', [anna.status, theirs.status]);
    const shutL = await p.ask('/api/appareils/fermer', { method: 'POST', body: { id: qid } });
    ok(shutL.status === 200 && await st(q) === 401 && await st(p) === 200, '… un appareil s’y déconnecte de même', shutL.status);
    const outL = await p.ask('/api/appareils/fermer-autres', { method: 'POST', body: {} });
    ok(outL.status === 200 && (await lo.call('/api/session', { method: 'GET' })).status === 401 && await st(p) === 200 && (await list(p)).length === 1 && await st(anna) === 200,
      '… et « Déconnecter mes autres appareils » (celui-ci reste ouvert, son témoin refait ; les autres personnes, aussi)', outL.status);
    lo.kid.kill();
  }

  // ===================================================================================================
  // Avis de nouvelle version : le serveur demande à « GitHub » (ici, un faux), et seulement ce qu'il faut
  // ===================================================================================================
  {
    const { newerThan } = await import('../lib/versions.js');
    ok(newerThan('2026.12.10', '2026.12.9') && newerThan('2027.1.1', '2026.12.30') && !newerThan('2026.12.3', '2026.12.3') && !newerThan('2026.11.9', '2026.12.1') && !newerThan('n’importe quoi', '2026.12.3'),
      'les versions se comparent en nombres : année, mois, numéro');
    const asked = [];
    let latest = { tag_name: '2099.1.1', draft: false, prerelease: false, html_url: 'https://exemple.test/ailleurs' };
    const gh = http.createServer((req, res) => { asked.push({ url: req.url, ua: req.headers['user-agent'], cookie: req.headers.cookie || '', auth: req.headers.authorization || '' }); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(latest)); }).listen(18920, '127.0.0.1');
    const env = { JMAP_URL: 'http://127.0.0.1:18903', UPDATE_CHECK: 'on', UPDATE_CHECK_URL: 'http://127.0.0.1:18920/latest', UPDATE_CHECK_DELAY_MS: '100' };
    // La session, une fois la réponse de « GitHub » lue (« want » : ce qu'on attend d'y voir).
    const settled = async (h, want = false, jar) => {
      const get = async () => (await h.call('/api/session', { method: 'GET', ...(jar ? { cookie: false, headers: { Cookie: jar } } : {}) })).json();
      if (want) return (await until(async () => { const x = await get(); return x.newer ? x : null; }, 4000)) || {};
      await sleep(400);
      return get();
    };
    const vx = launch(18921, env);
    await login(vx);
    const s1 = await settled(vx, true);
    const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    ok(s1.newer?.version === '2099.1.1' && s1.newer.url === 'https://github.com/gharl77/harfang/releases/tag/2099.1.1' && asked.length === 1
      && asked[0].ua === `Harfang/${version}` && !asked[0].cookie && !asked[0].auth,
      'une version plus récente est publiée : la session le dit, avec le lien de ses nouveautés (toujours chez GitHub), et la demande ne disait que la version en marche', [s1.newer, asked]);
    vx.kid.kill();
    latest = { tag_name: version, draft: false, prerelease: false };
    const same = launch(18922, env);
    await login(same);
    await until(() => asked.length > 1, 4000);
    const s2 = await settled(same);
    same.kid.kill();
    latest = { tag_name: '2099.1.1', draft: false, prerelease: true };
    const pre = launch(18923, env);
    await login(pre);
    await until(() => asked.length > 2, 4000);
    const s3 = await settled(pre);
    pre.kid.kill();
    const off = launch(18924, { ...env, UPDATE_CHECK: 'off' });
    await login(off); await sleep(600);
    ok(asked.length === 3 && !s2.newer && !s3.newer, '… rien quand on est à jour, ni pour une préversion ; et rien n’est demandé avec UPDATE_CHECK=off', [asked.length, s2.newer, s3.newer]);
    off.kid.kill();
    // Comptes locaux : seuls les administrateurs l'apprennent.
    latest = { tag_name: '2099.1.1', draft: false, prerelease: false };
    const lv = launch(18925, { ...env, JMAP_URL: '' });
    await lv.ready;
    await lv.call('/api/setup', { body: { username: 'camille', password: 'un-bon-mot-de-passe', remember: true } });
    await until(() => asked.length > 3, 4000);
    await lv.call('/api/admin/users', { body: { username: 'anna', display: 'Anna', password: 'mot-de-passe-anna' } });
    const boss = await settled(lv, true), status = await (await lv.call('/api/admin/status', { method: 'GET' })).json();
    const anna = await lv.call('/api/login', { body: { username: 'anna', password: 'mot-de-passe-anna' }, cookie: false });
    const her = await settled(lv, false, anna.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '));
    ok(boss.newer?.version === '2099.1.1' && status.newer?.version === '2099.1.1' && her.user?.name === 'anna' && !her.newer, 'comptes locaux : les administrateurs l’apprennent, pas les autres', [boss.newer, status.newer, her.newer]);
    lv.kid.kill();
    gh.close();
  }

  // ===================================================================================================
  // Disque plein, base abîmée, dossier fermé
  // ===================================================================================================
  const db = new DatabaseSync(path.join(loc.data, 'harfang.db'));
  for (const [name, on] of [['a', 'UPDATE OF seen ON users'], ['b', 'INSERT ON logins'], ['c', 'INSERT ON accounts'], ['d', 'UPDATE OF display ON users']]) db.exec(`CREATE TRIGGER plein_${name} BEFORE ${on} BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END`);
  const entered = await login(loc, 'camille', 'un-bon-mot-de-passe'), renamed = await loc.call('/api/me', { method: 'PATCH', body: { display: 'Autre' } });
  ok(entered.status === 200 && (await loc.call('/api/session', { method: 'GET' })).status === 200, 'disque plein : on entre quand même', entered.status);
  ok(renamed.status === 507 && /disque du serveur Harfang est plein/.test((await renamed.json()).error), '… et ce qui ne peut pas s’enregistrer le dit', renamed.status);
  db.close(); loc.kid.kill();
  const fails = async (prepare) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-mal-'));
    prepare(dir);
    const kid = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT: '18912', DATA_DIR: dir, JMAP_URL: '', IMAP_HOST: '', SESSION_SECRET: 'x', LOG_LEVEL: 'error' }, stdio: ['ignore', 'ignore', 'pipe'] });
    kids.push(kid);
    let text = '';
    kid.stderr.on('data', (d) => { text += d; });
    const code = await Promise.race([new Promise((res) => kid.once('exit', res)), sleep(6000).then(() => 'rien')]);
    kid.kill(); try { fs.chmodSync(dir, 0o700); } catch {}
    return { code, text };
  };
  const broken = await fails((dir) => fs.writeFileSync(path.join(dir, 'harfang.db'), 'SQLite format 3\0' + 'n’importe quoi '.repeat(800))), shut = await fails((dir) => fs.chmodSync(dir, 0o500));
  ok(broken.code === 1 && /demarrage\.impossible/.test(broken.text) && /abîmée/.test(broken.text) && /sauvegardes/.test(broken.text) && !/\n\s+at /.test(broken.text), 'base abîmée : Harfang le dit en une ligne, et quoi faire', broken);
  ok(process.getuid?.() === 0 || (shut.code === 1 && /pas inscriptible/.test(shut.text) && !/\n\s+at /.test(shut.text)), 'dossier de données fermé : de même', shut);
} catch (e) { failed++; console.error('ERREUR', e); }
console.log(`${passed} réussis, ${failed} échoués`);
kids.forEach((k) => k.kill('SIGKILL'));
process.exit(failed ? 1 : 0);
