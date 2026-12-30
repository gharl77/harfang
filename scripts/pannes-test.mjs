// Essais des cas rares : un serveur de courriel qui refuse sans le dire, une panne pendant l'écoute, un texte illisible, un nom qui se met
// à mener au réseau de la maison, un message en attente rouvert pendant qu'il part, des agendas aux fuseaux d'Outlook. Tout est factice.
// Usage : npm run test:pannes
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { registerHooks } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileFunction } from 'node:vm';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-pannes-'));
Object.assign(process.env, { WATCH_DOWN_TEST_MS: '1500', FLUX_TEST_MS: '700', NOMS: path.join(TMP, 'noms.json') });
const names = (o) => fs.writeFileSync(process.env.NOMS, JSON.stringify(o));
names({});
await import('./dev/faux-noms.mjs');
const { fauxImap } = await import('./dev/faux-imap.mjs'), { createImapBackend } = await import('../lib/imap.js'), { createWatch } = await import('../lib/watch.js');
const { createSweeps } = await import('../lib/menage.js'), { createRules } = await import('../lib/regles.js'), { createHolds } = await import('../lib/holds.js');
const { createDav, icsToJs, jsToIcs } = await import('../lib/dav.js'), { createPusher } = await import('../lib/webpush.js');
const { occurrences, rulesOf } = await import('../public/recur.js'), I = await import('../public/ical.js');

let passed = 0, failed = 0;
const ok = (yes, what, detail) => { if (yes) passed++; else { failed++; console.log('ÉCHEC', what, detail === undefined ? '' : JSON.stringify(detail)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (await fn()) return true; return false; };
const listening = (srv, host = '127.0.0.1', port = 0) => new Promise((r) => srv.listen(port, host, () => r(srv.address().port)));
class HttpError extends Error { constructor(status, m) { super(m); this.status = status; } }
const BOXES = [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash']];
const folder = () => fs.mkdtempSync(path.join(TMP, 'd-'));
const backend = (port, smtp = 1) => createImapBackend({ env: { IMAP_HOST: '127.0.0.1', IMAP_PORT: String(port), IMAP_SECURITY: 'none', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp), SMTP_SECURITY: 'none', SMTP_AUTH: 'none', SIEVE_HOST: 'off' }, log() {}, mask: (v) => v, HttpError, dataDir: folder(), version: 'essai' });

// Une écoute, sur un magasin factice d'un seul compte.
function rig({ kind, open, pusher, sub = {} }) {
  const row = { id: 'acc1', user_id: 'u1', title: 'Boîte', kind, config: { username: 'demo' }, notified: null, watch: null }, pushes = [];
  let on = false;
  const store = { watched: () => (on ? [{ ...row }] : []), setWatch: () => { on = false; }, setNotified: (i, d) => { row.notified = d; }, delSub() {}, listAccounts: () => [row], getSetting: () => '', setSetting() {},
    subsOf: () => [{ endpoint: 'http://127.0.0.1:1/x', p256dh: '', auth: '', detail: 'subject', lang: 'en', rules: null, ...sub }] };
  const w = createWatch({ store, pusher: pusher || { send: async (s, d) => { pushes.push(d); return 'ok'; } }, openAccount: open, log() {}, mask: (x) => x, HttpError, KEY: Buffer.alloc(32, 1), toolsOf: () => ({}) });
  row.watch = w.sealWatch('demo');
  return { pushes, w, on() { on = true; w.syncWatchers(); }, off() { on = false; row.notified = null; w.syncWatchers(); } };
}
const imapOpen = (port) => { const b = backend(port); return async (acc, secret, probe) => { const creds = ['demo@exemple.test', secret]; return { auth: { a: '' }, creds, imap: b, s: probe ? await b.login(...creds) : await b.session(...creds) }; }; };
// Un serveur JMAP dont le flux est retenu par un proxy. « mode » : « up », « refuse », « 504 » (après un délai).
async function jmapHeld() {
  const st = { mode: 'up', held: new Set(), asked: 0 };
  const srv = http.createServer(async (q, r) => {
    const flux = q.url.startsWith('/es');
    if (flux) st.asked++;
    if (st.mode === '504') { await sleep(300); r.writeHead(504); return r.end('gateway'); }
    if (st.mode === 'refuse') { r.writeHead(502); return r.end('bad'); }
    if (flux) { st.held.add(r); r.on('close', () => st.held.delete(r)); return; }
    let b = '';
    for await (const c of q) b += c;
    r.end(JSON.stringify({ methodResponses: JSON.parse(b).methodCalls.map(([n, a, t]) => [n, n === 'Mailbox/get' ? { list: [{ id: 'i', role: 'inbox', name: 'Inbox', unreadEmails: 0 }] } : n === 'Email/query' ? { ids: [] } : { list: [] }, t]) }));
  });
  const base = 'http://127.0.0.1:' + await listening(srv);
  st.down = (mode) => { st.mode = mode; for (const r of st.held) if (mode === '504') { r.writeHead(504); r.end(); } else r.destroy(); };
  st.open = async () => ({ auth: { a: 'Basic x' }, creds: null, imap: null, s: { accountId: 'a', caps: [], apiUrl: base + '/jmap', eventSourceUrl: base + '/es?types={types}&closeafter={closeafter}&ping={ping}' } });
  return st;
}

// ---------- un serveur IMAP qui refuse ----------
async function refusals() {
  let mails = 0;
  const smtp = net.createServer((s) => {
    let data = false, b = '';
    s.on('error', () => {}); s.write('220 x\r\n');
    s.on('data', (d) => { b += d; for (;;) { const i = b.indexOf(data ? '\r\n.\r\n' : '\r\n'); if (i < 0) return; const l = b.slice(0, i); b = b.slice(i + (data ? 5 : 2)); if (data) { data = false; mails++; s.write('250 ok\r\n'); } else if (/^data/i.test(l)) { data = true; s.write('354 go\r\n'); } else if (/^quit/i.test(l)) s.end('221 bye\r\n'); else s.write('250 ok\r\n'); } });
  });
  const imap = await fauxImap({ boxes: BOXES }), back = backend(imap.port, await listening(smtp));
  const J = async (...c) => (await back.jmap('demo@x.test', 'demo', { methodCalls: c })).methodResponses;
  const boxes = (await J(['Mailbox/get', {}, 'm']))[0][1].list, id = (r) => boxes.find((b) => b.role === r).id;
  // La suppression y échoue, comme quand le serveur refuse de marquer un message.
  const stuck = (row) => { const real = row.msg.flags; row.msg.flags = new Proxy(real, { get(o, k) { if (k === 'add') return (f) => { if (f === '\\Deleted') throw new Error('refus'); return o.add(f); }; const v = o[k]; return typeof v === 'function' ? v.bind(o) : v; } }); };
  imap.add('INBOX', { subject: 'A' });
  const [a] = (await J(['Email/query', { filter: { inMailbox: id('inbox') } }, 'q']))[0][1].ids;
  imap.refuse.add('>Trash');
  const moved = (await J(['Email/set', { update: { [a]: { mailboxIds: { [id('trash')]: true } } } }, 's']))[0][1];
  ok(moved.notUpdated?.[a] && !(a in (moved.updated || {})) && imap.box('INBOX').rows.length === 1, 'déplacement refusé par le serveur IMAP : on le dit, et le message reste', moved);
  imap.refuse.delete('>Trash');
  const again = (await J(['Email/set', { update: { [a]: { mailboxIds: { [id('trash')]: true } } } }, 's']))[0][1];
  ok(a in (again.updated || {}) && imap.box('Trash').rows.length === 1, '… et l’essai suivant réussit', again);
  const draft = async () => (await J(['Email/set', { create: { d: { mailboxIds: { [id('drafts')]: true }, keywords: { $draft: true }, from: [{ email: 'demo@x.test' }], to: [{ email: 'z@x.test' }], subject: 'S', bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']))[0][1].created.d.id;
  const d = await draft(), rows = imap.box('Drafts').rows;
  stuck(rows.at(-1));
  const gone = (await J(['Email/set', { destroy: [d] }, 's']))[0][1];
  ok(gone.notDestroyed?.[d] && !gone.destroyed?.length && rows.length === 1, 'suppression refusée : on le dit', gone);
  const d2 = await draft();
  stuck(rows.at(-1));
  const sent = await J(['EmailSubmission/set', { create: { sub: { emailId: d2 } }, onSuccessUpdateEmail: { '#sub': { mailboxIds: { [id('sent')]: true }, keywords: { $seen: true } } } }, 'x']);
  ok(mails === 1 && sent[0][1].created?.sub && sent[1][1].notUpdated?.[d2], 'message parti, son brouillon ne s’enlève pas : l’envoi est dit, le classement aussi', sent.map((x) => x[1]));
  smtp.close();
}

// ---------- l'écoute ----------
async function stopped() {
  const f = await fauxImap({ boxes: BOXES }), g = rig({ kind: 'imap', open: imapOpen(f.port) });
  f.lag = 700;
  g.on(); await sleep(300); g.off(); await sleep(4000);
  f.lag = 0;
  f.add('INBOX', { subject: 'Après', from: 'a@b.test', date: new Date(Date.now() + 1000) });
  await sleep(3000);
  ok(!g.pushes.length, 'écoute retirée pendant sa première vérification : plus rien n’est annoncé', g.pushes);
  g.on(); await sleep(2500);
  f.add('INBOX', { subject: 'Un seul', from: 'a@b.test', date: new Date(Date.now() + 9000) });
  await until(() => g.pushes.length, 6000); await sleep(2500);
  ok(g.pushes.length === 1, '… remise, elle annonce une seule fois', g.pushes.map((x) => x.body));
  g.off();
}
async function imapDown() {
  const f = await fauxImap({ boxes: BOXES }), socks = new Set();
  let up = true;
  const px = net.createServer((s) => { if (!up) return s.destroy(); const u = net.connect(f.port, '127.0.0.1'); socks.add(s); s.pipe(u).pipe(s); s.on('error', () => {}); u.on('error', () => {}); });
  const g = rig({ kind: 'imap', open: imapOpen(await listening(px)) });
  g.on(); await sleep(2500);
  up = false; for (const s of socks) s.destroy();
  ok(await until(() => g.pushes.length, 15e3) && /not answered/.test(g.pushes[0].body), 'serveur IMAP en panne pendant l’écoute : la panne est annoncée', g.pushes);
  g.off();
}
async function held504() {
  const j = await jmapHeld(), g = rig({ kind: 'jmap', open: j.open });
  g.on(); await sleep(3500);
  j.down('504');
  ok(await until(() => g.pushes.length, 15e3), 'serveur JMAP en panne derrière un proxy qui renonce (504) : la panne est annoncée', j.asked);
  g.off();
}
async function lateAlert() {
  let pushUp = false;
  const got = [], ec = crypto.createECDH('prime256v1'); ec.generateKeys();
  const ps = http.createServer((q, r) => { q.resume(); if (pushUp) got.push(q.headers.topic || ''); r.writeHead(pushUp ? 201 : 503); r.end(); });
  const real = createPusher({ dataDir: folder(), contact: 'mailto:x@y.test' }), tries = [];
  const sub = { endpoint: `http://127.0.0.1:${await listening(ps)}/p`, p256dh: ec.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
  const j = await jmapHeld(), g = rig({ kind: 'jmap', open: j.open, sub, pusher: { send: (s, d, o) => { tries.push({ body: d.body, still: o.still }); return real.send(s, d, o); } } });
  g.on(); await sleep(2500);
  j.down('refuse');
  await until(() => tries.length, 12e3);
  const down = tries[0];
  ok(/not answered/.test(down?.body || '') && down.still(), 'avis de panne retardé (service de notifications injoignable) : il vaut tant que dure la panne', tries.length);
  j.mode = 'up'; pushUp = true;
  ok(await until(() => !down.still(), 20e3), '… plus une fois le serveur revenu');
  g.off();
}

// ---------- règles et ménage ----------
async function sweeps() {
  const boxes = [{ id: 'in', role: 'inbox', name: 'I' }, { id: 'tr', role: 'trash', name: 'T' }], logs = [];
  const sw = createSweeps({ dataDir: folder(), log: (...a) => logs.push(a), HttpError });
  const server = (n, most, calls = []) => {
    const mails = Array.from({ length: n }, (_, i) => ({ id: 'e' + i, from: [{ email: 'a@b.c' }], receivedAt: new Date(1.7e12 - i * 1000).toISOString(), keywords: {}, mailboxIds: { in: true } }));
    return async (cs) => {
      calls.push(cs.length);
      if (cs.length > 16) return [['error', { type: 'requestTooLarge' }, cs[0][2]]];
      let ids = [];
      return cs.map(([m, a, t]) => {
        if (m === 'Mailbox/get') return [m, { list: boxes }, t];
        if (m === 'Email/query') { const k = Math.min(a.limit, most); ids = mails.slice(a.position || 0, (a.position || 0) + k).map((x) => x.id); return [m, { ids, ...(k < a.limit ? { limit: k } : {}) }, t]; }
        if (m === 'Email/get') return ids.length > 500 ? ['error', { type: 'requestTooLarge' }, t] : [m, { list: mails.filter((x) => ids.includes(x.id)) }, t];
        return [m, { updated: a.update }, t];
      });
    };
  };
  for (const [n, most] of [[501, 1000], [900, 1000], [230, 50]]) {
    const o = await sw.run('u', { call: server(n, most), accountId: 'A' }, { once: { from: 'a@b.c', box: 'in', to: 'trash' } });
    ok(o.changed === n, `ménage de ${n} messages, ${most} au plus par réponse : tous`, o);
  }
  const calls = [];
  sw.save('v', Array.from({ length: 12 }, (_, i) => ({ from: `a${i}@b.c`, box: 'in', to: 'trash', keep: 'latest' })), 0);
  await sw.run('v', { call: server(0, 1000, calls), accountId: 'A' }, { force: true });
  ok(calls.every((x) => x <= 16), 'douze ménages : jamais trop d’appels par demande', calls);
  logs.length = 0;
  await sw.run('w', { call: async (cs) => cs.map(([m, , t]) => (m === 'Mailbox/get' ? [m, { list: boxes }, t] : ['error', { type: 'serverUnavailable' }, t])), accountId: 'A' }, { once: { from: 'a@b.c', box: 'in', to: 'trash' } }).catch(() => {});
  ok(logs.some((x) => x[1] === 'menage.refus'), 'lecture refusée : le journal le dit', logs);
}
async function rules() {
  const boxes = [{ id: 'in', role: 'inbox', name: 'I' }, { id: 'tr', role: 'trash', name: 'T' }];
  const ru = createRules({ dataDir: folder(), log() {}, mask: (v) => v, HttpError, env: {} });
  ru.save('u', { blocked: [], safe: [], rules: [{ id: 'r', name: 'x', enabled: true, match: 'all', conds: [{ field: 'body', op: 'notcontains', value: 'Projet Falcon' }], trash: true }] }, 0);
  await sleep(20);
  const mail = (id) => ({ id, messageId: [id + '@z'], from: [{ email: 'b@b.c' }], subject: 's', receivedAt: new Date(Date.now() + 1000).toISOString(), keywords: {}, mailboxIds: { in: true } });
  const list = [mail('y'), mail('z')];
  let set = {}, body = null;
  const call = async (cs) => cs.map(([n, a, t]) => {
    if (n === 'Mailbox/get') return [n, { list: boxes }, t];
    if (n === 'Email/query') return [n, { ids: list.map((x) => x.id) }, t];
    if (n === 'Email/get') return !a.fetchTextBodyValues ? [n, { list }, t] : body ? [n, { list: body }, t] : ['error', { type: 'serverUnavailable' }, t];
    set = { ...set, ...a.update };
    return [n, { updated: a.update }, t];
  });
  const e = await ru.run('u', { call, accountId: 'A' }).catch((x) => x);
  ok(e instanceof Error && !Object.keys(set).length, 'textes illisibles : « ne contient pas » ne passe pas', [e.message, set]);
  body = [{ id: 'y', textBody: [{ partId: '1', type: 'text/plain' }], bodyValues: { 1: { value: 'Bonjour' } } }];
  await ru.run('u', { call, accountId: 'A' });
  ok('y' in set && !('z' in set), '… au passage suivant, celui qu’on lit est classé ; l’autre reste', set);
}

// ---------- la page (sans navigateur) ----------
async function lostAnswer() {
  globalThis.addEventListener = () => {}; globalThis.document = { hidden: false, addEventListener() {} }; globalThis.location = { origin: 'http://x' }; globalThis.localStorage = { getItem: () => null };
  const holds = createHolds({ HttpError, log() {}, mask: (v) => v, track() {} }), real = globalThis.fetch, { bind } = await import('../public/jmap.js');
  let late = true, sent = 0;
  globalThis.fetch = async (url, o) => {
    const m = /\/hold\/(\w+)(?:\/(\w+))?$/.exec(url);
    if (!m) return /^http/.test(url) ? real(url, o) : Response.json({});
    if (!m[2]) { holds.add('me', m[1], { seconds: late ? 1 : 5, emailId: 'd', name: 'me', run: async () => { sent++; return { methodResponses: [] }; } }); await sleep(1300); throw new TypeError('network'); }
    return Response.json(m[2] === 'cancel' ? { cancelled: holds.cancel('me', m[1]) } : {});
  };
  const one = await bind().hold([['EmailSubmission/set', {}, 'x']], 1).catch((e) => e);
  ok(sent === 1 && one.held, 'réponse perdue, message déjà parti : on ne dit pas qu’il n’est pas parti', [sent, one.held]);
  late = false;
  const two = await bind().hold([['EmailSubmission/set', {}, 'x']], 1).catch((e) => e);
  ok(sent === 1 && !two.held, '… retiré à temps : il n’est pas parti, et on le sait', [sent, two.held]);
  globalThis.fetch = real;
}
// Le vrai « attente.js », entouré de voisins factices : deux messages attendent.
async function queue() {
  const W = globalThis.ESSAI = { store: new Map(), sent: [], opened: [], toasts: [], accept: true, gate: null };
  const src = {
    'app.js': `const W = globalThis.ESSAI; export const S = { started: true, view: 'mail' }, composer = { open: async (o) => { W.opened.push(o.rescue.subject); return W.accept; } }, fail = (e) => W.toasts.push(String(e)), openDraft = () => {}, renderRows = () => {}, setView = async () => {}, switchAccount = async () => {}, syncSoon = () => {};`,
    'horsligne.js': `const W = globalThis.ESSAI; export const alone = (n, f) => f(), offlineAble = () => true, onKept = () => () => {}, onResume = (f) => { W.resume = f; }, resume = () => W.resume(), told = () => {};`,
    'jmap.js': `const W = globalThis.ESSAI; export const ref = () => ({}), upload = async () => { W.uploading?.(); await W.gate; return { blobId: 'B' }; }, jmap = async (calls) => { const [n, a, t] = calls[0]; if (n === 'Email/set' && a.create) return { [t]: { created: { d: { id: 'd-' + a.create.d.subject } } } }; if (n === 'EmailSubmission/set') { W.sent.push(a.create.sub.emailId); return { [t]: { created: { sub: {} } } }; } return { [t]: { list: [] }, q: { ids: [] }, e: { list: [] } }; };`,
    'local.js': 'export const L = { accounts: [], on: false, active: null };', 'net.js': 'export const netDown = () => false;',
    'reserve.js': `const s = globalThis.ESSAI.store, c = (x) => structuredClone(x); export const outbox = async () => [...s.values()].map(c), putOut = async (i) => { s.set(i.id, c(i)); }, getOut = async (id) => c(s.get(id)), delOut = async (id) => { s.delete(id); }, changeOut = async (id, f) => { const v = s.get(id); if (!v) return null; const n = f(c(v)); if (n) s.set(id, c(n)); else if (n === false) s.delete(id); return n || n === false ? c(v) : null; };`,
    'ui.js': `const W = globalThis.ESSAI; export const prefs = { offline: 'mail', owner: 'me' }, t = (s) => s, toast = (x) => W.toasts.push(x), icon = () => '', who = (a) => a.email, fullDate = String, shortDate = String, confirmDialog = async () => true;
      export const h = (tag, ...k) => { const p = k[0] && typeof k[0] === 'object' && !Array.isArray(k[0]) && !k[0].tag ? k.shift() : {}; return { tag, p, k: k.flat(9), replaceChildren(...n) { this.k = n.flat(9); }, closest: () => ({ close() {} }), isConnected: true }; };
      export const dialog = async ({ body }) => { W.dlg = body; await new Promise(() => {}); };`,
  };
  registerHooks({
    resolve: (s, c, next) => { const m = /^\.\/([\w-]+\.js)$/.exec(s); return m && src[m[1]] && c.parentURL?.includes('/public/attente.js') ? { url: 'essai:' + m[1], shortCircuit: true } : next(s, c); },
    load: (u, c, next) => (u.startsWith('essai:') ? { format: 'module', source: src[u.slice(6)], shortCircuit: true } : next(u, c)),
  });
  const { waitingDialog } = await import('../public/attente.js');
  const put = (id, at, files = [], more = {}) => W.store.set(id, { id, kind: 'send', owner: 'me', base: '/api', caps: [], acc: 'a', at, holdUntil: 0, email: { subject: id, to: [{ email: 'x@y.z' }], messageId: [id + '@h'], attachments: files.map((f) => ({ blobId: f.id })) }, files, identityId: 'i', from: 'me@x', rcpt: ['x@y.z'], marks: {}, box: 'dr', sentId: 'se', drop: [], lost: [], edit: { subject: id, atts: [] }, made: '', triedAt: 0, askedAt: 0, why: '', ...more });
  const all = (n, tag, out = []) => { if (n && typeof n === 'object') { if (n.tag === tag) out.push(n); for (const x of n.k || []) all(x, tag, out); } return out; };
  const press = async (row, label) => { all(all(W.dlg, 'div.acct-row.is-waiting')[row], 'button.btn').find((b) => b.k.includes(label)).p.onclick(); await sleep(30); };
  const file = [{ id: 'reserve:0', name: 'f', type: 'x', data: new ArrayBuffer(3) }];
  put('UN', Date.now() - 2000, file); put('DEUX', Date.now() - 1000);
  let open;
  W.gate = new Promise((r) => { open = r; });
  const up = new Promise((r) => { W.uploading = r; }), run = W.resume();
  await up; waitingDialog(); await sleep(30);
  await press(0, 'Modifier'); await press(all(W.dlg, 'div.acct-row.is-waiting').length - 1, 'Supprimer');
  open(); await run;
  ok(W.opened.join() === 'UN' && !W.sent.length && !W.store.size, 'message rouvert, ou supprimé, pendant l’envoi des autres : il ne part pas, et ne revient pas', [W.opened, W.sent, [...W.store.keys()]]);
  // Demandé il y a un instant, sans réponse encore : il est peut-être parti.
  put('TROIS', Date.now(), [], { askedAt: Date.now() });
  waitingDialog(); await sleep(30);
  await press(0, 'Modifier'); await press(0, 'Supprimer');
  ok(W.opened.length === 1 && W.store.has('TROIS') && W.toasts.length === 2, 'message en train de partir : ni rouvert ni supprimé, et on le dit', [W.opened, W.toasts]);
  // Un message qu'on ne rouvre pas, finalement, attend de nouveau son tour.
  W.store.clear(); W.accept = false; put('QUATRE', Date.now());
  waitingDialog(); await sleep(30);
  await press(0, 'Modifier'); await until(() => !W.store.size, 2000);
  ok(W.sent.join() === 'd-QUATRE' && !W.store.size, 'ouverture annulée : il part à son tour', [W.sent, [...W.store.keys()]]);
  // La page fermée pendant l'ouverture : il attend encore, et l'on y reviendra.
  const later = [], real = globalThis.setTimeout;
  W.sent.length = 0; put('CINQ', Date.now(), [], { openAt: Date.now() });
  globalThis.setTimeout = (f, ms, ...a) => { later.push(ms); return real(f, ms > 5000 ? 1 : ms, ...a); };
  await W.resume(); globalThis.setTimeout = real;
  ok(!W.sent.length && later.includes(60e3), 'rouvert puis page fermée : un nouvel essai est prévu', [W.sent, later]);
  W.store.clear();
}

// ---------- le réseau de la maison ----------
async function redirected() {
  let hits = 0, target;
  const inner = net.createServer((s) => { hits++; s.on('error', () => {}); s.destroy(); }), at = await listening(inner);
  const far = http.createServer((q, r) => { r.writeHead(302, { Location: target }); r.end(); });
  names({ 'dav.essai.test': 'public', 'nas.essai.test': '127.0.0.1' });
  target = `https://nas.essai.test:${at}/`;
  const e = await createDav({ calUrl: `http://dav.essai.test:${await listening(far, '::1')}/`, user: 'u', pass: 'p' }).call('Calendar/get', {}, 'a').catch((x) => x);
  ok(!hits && /interne/.test(e.message), 'agenda qui renvoie vers la maison : aucune connexion', [hits, e.message]);
  inner.close(); far.close();
}
async function announced() {
  const { guardHosts, follows, checkedAddress } = await import('../lib/voisins.js');
  names({ 'loin.essai.test': 'public', 'nas.essai.test': '127.0.0.1' });
  guardHosts(['loin.essai.test'], ['nas.essai.test']);
  ok(!(await follows('loin.essai.test', 'nas.essai.test')) && await follows('nas.essai.test', 'nas.essai.test'), 'un serveur public ne mène pas au serveur de la maison de l’administrateur');
  ok(await checkedAddress('loin.essai.test') === '93.184.216.34', 'envoi : on se connecte à l’adresse vérifiée');
  names({ 'loin.essai.test': '127.0.0.1' });
  ok((await checkedAddress('loin.essai.test').catch((e) => e)).code === 'EPRIVATE', '… et pas à une adresse de la maison');
}
async function flipped() {
  const data = folder(), port = 21000 + Math.floor(Math.random() * 9000), hits = [];
  const session = (host, P) => { const b = `http://${host}:${P}`; return JSON.stringify({ username: 'x@y.z', apiUrl: b + '/api', downloadUrl: b + '/{name}?b={blobId}', uploadUrl: b + '/upload', eventSourceUrl: b + '/es', primaryAccounts: { 'urn:ietf:params:jmap:mail': 'a' }, accounts: { a: {} }, capabilities: { 'urn:ietf:params:jmap:core': {}, 'urn:ietf:params:jmap:mail': {} } }); };
  const answer = (tell) => (q, r) => { if (tell) hits.push(q.url); r.setHeader('content-type', 'application/json'); r.setHeader('connection', 'close'); r.end(q.method === 'POST' ? JSON.stringify({ methodResponses: [['Email/get', { list: [], notFound: [] }, 'x']] }) : session(q.headers.host.split(':')[0], P)); };
  const inner = http.createServer(answer(true)), P = await listening(inner), far = http.createServer(answer(false));
  await listening(far, '::1', P);
  let kid, out = '';
  const start = async (env = {}) => {
    kid = spawn(process.execPath, ['--import', path.join(ROOT, 'scripts/dev/faux-noms.mjs'), path.join(ROOT, 'server.js')], { env: { PATH: process.env.PATH, HOME: data, NOMS: process.env.NOMS, PORT: String(port), DATA_DIR: data, UPDATE_CHECK: 'off', VERSION_CHECK: 'off', ...env }, cwd: data, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [kid.stdout, kid.stderr]) s.on('data', (d) => { out += d; });
    await until(() => fetch(`http://127.0.0.1:${port}/healthz`).then(() => true, () => false), 10e3);
  };
  const stop = async () => { const k = kid; k.kill(); await until(() => k.exitCode !== null || k.signalCode, 10e3); };
  const jar = {};
  const call = async (who, method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'X-Harfang': '1', ...(jar[who] ? { cookie: jar[who] } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '), text = await r.text();
    if (c) jar[who] = c;
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text };
  };
  const add = (who, host) => call(who, 'POST', '/api/accounts', { kind: 'jmap', url: `http://${host}:${P}`, username: 'x@y.z', password: 'essai' });
  const ask = (who, id) => call(who, 'POST', `/api/a/${id}/jmap`, { using: ['urn:ietf:params:jmap:mail'], methodCalls: [['Email/get', { accountId: 'a', ids: [] }, 'x']] });
  try {
    names({ 'loin.essai.test': 'public', 'maison.essai.test': '127.0.0.1' });
    await start();
    await call('admin', 'POST', '/api/setup', { username: 'admin', password: 'essai-admin-000' });
    await call('admin', 'POST', '/api/admin/users', { username: 'bob', password: 'essai-bob-0000', role: 'user' });
    await call('bob', 'POST', '/api/login', { username: 'bob', password: 'essai-bob-0000' });
    ok((await add('bob', 'maison.essai.test')).status === 403, 'une personne ne peut pas ajouter un serveur de la maison');
    const far1 = await add('bob', 'loin.essai.test'), id = far1.json?.account?.id;
    ok(id && (await ask('bob', id)).status === 200, 'un serveur public, oui', far1.text);
    names({ 'loin.essai.test': '127.0.0.1', 'maison.essai.test': '127.0.0.1' });
    hits.length = 0;
    const r = await ask('bob', id);
    ok(r.status >= 400 && !hits.length && /comptes\.adresse-privee/.test(out), 'son nom se met à mener à la maison : refusé à la connexion, et noté', [r.status, hits]);
    const home = await add('admin', 'maison.essai.test');
    ok(home.status < 300 && (await ask('admin', home.json.account.id)).status === 200, 'l’administrateur, lui, garde ses serveurs de la maison', home.text);
    await call('admin', 'PUT', '/api/admin/settings', { servers: 'any', allowed: ['loin.essai.test'] });
    await sleep(200);
    ok((await ask('bob', id)).status === 200, '… et peut permettre celui-là');
    // Une installation d'avant cette garde : ce qui y servait déjà continue.
    await call('admin', 'PUT', '/api/admin/settings', { servers: 'any', allowed: [] });
    await stop();
    const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(path.join(data, 'harfang.db'));
    db.prepare("DELETE FROM settings WHERE key = 'voisins'").run(); db.close();
    await start(); await sleep(300);
    ok((await ask('bob', id)).status === 200, 'à la mise à jour, un serveur de la maison déjà en usage le reste', out.slice(-300));
  } finally { kid?.kill(); inner.close(); far.close(); }
}

// ---------- l'agenda ----------
const cal = (...l) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...l, 'END:VCALENDAR', ''].join('\r\n'), ev = (...l) => ['BEGIN:VEVENT', 'UID:u1', 'DTSTAMP:20260101T000000Z', ...l, 'END:VEVENT'];
const zone = (name, [std, dst], [w, s]) => ['BEGIN:VTIMEZONE', 'TZID:' + name, 'BEGIN:STANDARD', 'DTSTART:16010101T0' + w[1] + '0000', 'TZOFFSETFROM:' + dst, 'TZOFFSETTO:' + std, 'RRULE:FREQ=YEARLY;' + w[0], 'END:STANDARD', 'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', 'TZOFFSETFROM:' + std, 'TZOFFSETTO:' + dst, 'RRULE:FREQ=YEARLY;' + s[0], 'END:DAYLIGHT', 'END:VTIMEZONE'];
const EST = zone('Eastern Standard Time', ['-0500', '-0400'], [['BYDAY=1SU;BYMONTH=11', 2], ['BYDAY=2SU;BYMONTH=3']]), CET = zone('Customized Time Zone', ['+0100', '+0200'], [['BYDAY=-1SU;BYMONTH=10', 3], ['BYDAY=-1SU;BYMONTH=3']]);
const js = (t) => icsToJs(t, 'i', 'c')[0], TO = 'America/Toronto';
const times = (e, a = '2026-12-01', b = '2026-12-31') => occurrences(e, Date.parse(a), Date.parse(b), TO).map((o) => new Date(I.wallToUtc(o.start, I.zoneOf((!o.showWithoutTime && o.timeZone) || TO))).toISOString().slice(5, 16) + (o.showWithoutTime ? ' J' : ''));
function calendars() {
  // Une série d'Outlook, au fuseau nommé à la façon de Windows
  const outlook = cal(...EST, ...ev('DTSTART;TZID=Eastern Standard Time:20261201T090000', 'DTEND;TZID=Eastern Standard Time:20261201T100000', 'RRULE:FREQ=WEEKLY;BYDAY=TU', 'SUMMARY:Point')), o = js(outlook);
  const before = times(o);
  for (const [what, change, want] of [['une date retirée', { recurrenceOverrides: { '2026-12-08T09:00:00': { excluded: true } } }, before.filter((x) => !x.startsWith('12-08'))], ['un rappel', { alerts: { a1: { trigger: { offset: '-PT15M' } } } }, before], ['un nouveau nom', { title: 'X' }, before], ['une date renommée', { recurrenceOverrides: { '2026-12-08T09:00:00': { title: 'R' } } }, before]]) {
    let t = ''; try { t = jsToIcs({ ...o, ...change }, outlook).text; } catch (e) { t = e.message; }
    ok(/BEGIN:VEVENT/.test(t) && times(js(t)).join() === want.join() && (t.match(/BEGIN:VTIMEZONE/g) || []).length === 1 && !/TZID="?America/.test(t), `série d’Outlook, ${what} : écrite, aux mêmes heures, dans son fuseau`, t);
  }
  // Un événement sans fuseau le reste
  const float = cal(...ev('DTSTART:20261201T090000', 'DTEND:20261201T100000', 'SUMMARY:F')), f = jsToIcs({ ...js(float), start: '2026-12-01T10:00:00' }, float).text;
  ok(/^DTSTART:20261201T100000\r?$/m.test(f) && /^DTEND:20261201T110000\r?$/m.test(f), 'événement sans fuseau, déplacé : toujours à l’heure de chacun', f);
  const floats = cal(...ev('DTSTART:20261201T090000', 'DTEND:20261201T100000', 'RRULE:FREQ=WEEKLY', 'SUMMARY:F')), fs1 = jsToIcs({ ...js(floats), recurrenceOverrides: { '2026-12-08T09:00:00': { title: 'R' } } }, floats).text;
  ok((fs1.match(/^DTSTART:\d{8}T090000\r?$/gm) || []).length === 2, '… de même pour une date d’une série', fs1);
  // Un fuseau que seul le fichier décrit
  const own = (...l) => cal(...CET, ...ev('DTSTART;TZID=Customized Time Zone:20261201T150000', 'DTEND;TZID=Customized Time Zone:20261201T160000', ...l));
  ok(times(js(own('RRULE:FREQ=WEEKLY;COUNT=2', 'SUMMARY:C'))).join() === '12-01T14:00,12-08T14:00', 'série au fuseau décrit par le fichier : à la bonne heure', times(js(own('RRULE:FREQ=WEEKLY;COUNT=2', 'SUMMARY:C'))));
  const odd = ['BEGIN:VTIMEZONE', 'TZID:Maison', 'BEGIN:STANDARD', 'DTSTART:16010101T000000', 'TZOFFSETFROM:+0117', 'TZOFFSETTO:+0117', 'END:STANDARD', 'END:VTIMEZONE'], alone = cal(...odd, ...ev('DTSTART;TZID=Maison:20261201T150000', 'DTEND;TZID=Maison:20261201T160000', 'SUMMARY:M'));
  ok(times(js(alone)).join() === '12-01T13:43' && /DTSTART;TZID=Maison:20261201T150000/.test(jsToIcs({ ...js(alone), title: 'N' }, alone).text), '… même s’il ne ressemble à aucun autre', js(alone).start);
  // Journée entière ou à une heure : une date peut différer de sa série
  const days = js(cal(...ev('DTSTART;VALUE=DATE:20261201', 'RRULE:FREQ=WEEKLY;COUNT=2', 'SUMMARY:J'), ...ev('RECURRENCE-ID;VALUE=DATE:20261208', `DTSTART;TZID=${TO}:20261208T140000`, `DTEND;TZID=${TO}:20261208T150000`, 'SUMMARY:H')));
  ok(times(days).join() === '12-01T05:00 J,12-08T19:00', 'série de journées, une date à 14 h', times(days));
  const hours = js(cal(...ev(`DTSTART;TZID=${TO}:20261201T090000`, `DTEND;TZID=${TO}:20261201T100000`, 'RRULE:FREQ=WEEKLY;COUNT=2', 'SUMMARY:H'), ...ev(`RECURRENCE-ID;TZID=${TO}:20261208T090000`, 'DTSTART;VALUE=DATE:20261208', 'DTEND;VALUE=DATE:20261209', 'SUMMARY:J')));
  ok(times(hours).join() === '12-01T14:00,12-08T05:00 J', 'série à 9 h, une date d’une journée entière', times(hours));
  // Le vrai texte de « event.js », pour déplacer une série
  const text = fs.readFileSync(path.join(ROOT, 'public/event.js'), 'utf8'), cut = (a, b) => { const i = text.indexOf(a), j = text.indexOf(b, i); if (i < 0 || j < 0) throw new Error('introuvable : ' + a); return text.slice(i, j); };
  const env = { same: (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), rulesOf, occurrences, ...I, LOCAL_TZ: TO, DOW: ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'] };
  const { shiftSeries, shifted, laterEnd } = compileFunction(cut('const laterEnd =', '// « to » : { start, end }') + cut('function shifted(', '// Répéter : les choix courants') + 'return { shiftSeries, shifted, laterEnd };', Object.keys(env))(...Object.values(env));
  const ends = js(cal(...ev(`DTSTART;TZID=${TO}:20261201T090000`, `DTEND;TZID=${TO}:20261201T100000`, 'RRULE:FREQ=WEEKLY;UNTIL=20261222T140000Z;BYDAY=TU', 'SUMMARY:S')));
  ok(times({ ...ends, ...shiftSeries(ends, 2 * 36e5, 0) }).join() === '12-01T16:00,12-08T16:00,12-15T16:00,12-22T16:00', 'série finie à la dernière date, poussée de deux heures : aucune date perdue', shiftSeries(ends, 2 * 36e5, 0));
  ok(times({ ...ends, ...shiftSeries(ends, 864e5, 1) }).join() === '12-02T14:00,12-09T14:00,12-16T14:00,12-23T14:00', '… et d’un jour : de même', shiftSeries(ends, 864e5, 1));
  ok(laterEnd({ until: '2026-12-22T23:59:59' }, 36e5, 0).until === '2026-12-22T23:59:59', 'une fin de journée reste la fin de cette journée');
  const e = { id: 'x', start: '2026-12-01T09:00:00', timeZone: TO, duration: 'PT1H', recurrenceRules: [{ frequency: 'weekly' }], recurrenceOverrides: { '2026-12-08T09:00:00': { start: '2026-12-08T10:00:00' } } };
  for (const h of ['20', '21', '23']) ok(shifted(e, { start: `2026-12-01T${h}:00:00` })[`2026-12-08T${h}:00:00`]?.start === '2026-12-08T10:00:00', `série passée de 9 h à ${h} h : la date déplacée reste à son jour`, shifted(e, { start: `2026-12-01T${h}:00:00` }));
  const extra = { ...ends, recurrenceOverrides: { '2026-12-03T09:00:00': { title: 'Extra', start: '2026-12-03T09:30:00' } } };
  ok(shifted(extra, shiftSeries(extra, 36e5, 0))?.['2026-12-03T10:00:00']?.title === 'Extra', 'série poussée d’une heure : une date ajoutée hors de la règle reste', shifted(extra, shiftSeries(extra, 36e5, 0)));
  const old = cal('BEGIN:VTIMEZONE', 'TZID:Vieux', ...[['STANDARD', '20181104T020000', '-0400', '-0500'], ['DAYLIGHT', '20190310T020000', '-0500', '-0400'], ['STANDARD', '20191103T020000', '-0400', '-0500']].flatMap(([k, d, a, b]) => ['BEGIN:' + k, 'DTSTART:' + d, 'TZOFFSETFROM:' + a, 'TZOFFSETTO:' + b, 'END:' + k]), 'END:VTIMEZONE', ...ev('DTSTART;TZID=Vieux:20190701T090000', 'DTEND;TZID=Vieux:20190701T100000', 'SUMMARY:V'));
  ok(js(old).utcStart === '2019-07-01T13:00:00.000Z', 'fuseau décrit pour deux années passées : l’heure de cette époque', js(old).utcStart);
  ok(shifted(e, { start: '2026-12-02T09:00:00' })['2026-12-09T09:00:00']?.start === '2026-12-09T10:00:00', '… et suit, d’un jour, une série déplacée d’un jour', shifted(e, { start: '2026-12-02T09:00:00' }));
  const paris = { ...e, start: '2026-12-01T15:00:00', timeZone: 'Europe/Paris', recurrenceOverrides: { '2026-12-08T15:00:00': { start: '2026-12-08T16:00:00' } } };
  ok(shifted(paris, { start: '2026-12-01T09:00:00', timeZone: TO })['2026-12-08T09:00:00']?.start === '2026-12-08T10:00:00', 'série qui change de fuseau : la date déplacée garde son instant', shifted(paris, { start: '2026-12-01T09:00:00', timeZone: TO }));
}

// Chacun a ses serveurs : tous à la fois. (« queue » remplace des modules : après les autres pages.)
const jobs = { refusals, stopped, imapDown, held504, lateAlert, sweeps, rules, redirected, page: async () => { await lostAnswer(); await queue(); }, calendars: async () => calendars() };
const run = ([name, fn]) => Promise.race([fn(), sleep(50e3).then(() => { throw new Error('trop long'); })]).catch((e) => { failed++; console.error('ERREUR', name, e); });
await Promise.all(Object.entries(jobs).map(run));
await run(['announced', announced]);
await run(['flipped', flipped]); // il change l'annuaire que « redirected » lit
console.log(`${passed} réussis, ${failed} échoués`);
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
