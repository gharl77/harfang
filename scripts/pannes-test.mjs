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
const { createDav, feedToJs, icsToJs, jsToIcs, jsToTodo, textOf, todoToJs } = await import('../lib/dav.js'), { transfer } = await import('../lib/passage.js'), { createPusher } = await import('../lib/webpush.js');
const { occurrences, patched, ruleFrom, rulesOf } = await import('../public/recur.js'), I = await import('../public/ical.js');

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
  // Deux destinations d'un même geste (des règles) : celle qui refuse ne retient pas l'autre
  imap.add('INBOX', { subject: 'B' }); imap.add('INBOX', { subject: 'C' });
  const [b1, b2] = (await J(['Email/query', { filter: { inMailbox: id('inbox') } }, 'q']))[0][1].ids;
  imap.refuse.add('>Trash');
  const two = (await J(['Email/set', { update: { [b1]: { mailboxIds: { [id('trash')]: true } }, [b2]: { mailboxIds: { [id('sent')]: true } } } }, 's']))[0][1];
  imap.refuse.delete('>Trash');
  ok(two.notUpdated?.[b1] && b2 in (two.updated || {}) && !(b1 in two.updated) && imap.box('Sent').rows.length === 1 && imap.box('INBOX').rows.length === 1, 'un dossier refuse : les messages destinés à un autre y vont quand même', two);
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

// Un classement que le serveur ne peut pas faire tout de suite ; un autre, qu'il refuse pour de bon.
async function rulesAgain() {
  const boxes = [{ id: 'in', role: 'inbox', name: 'I' }, { id: 'jk', role: 'junk', name: 'J' }], logs = [];
  const at = (min) => new Date(Date.now() + min * 60e3).toISOString();
  const mail = (id, from, min) => ({ id, messageId: [id + '@z'], from: [{ email: from }], subject: 's', receivedAt: at(min), keywords: {}, mailboxIds: { in: true } });
  const dataDir = folder(), ru = createRules({ dataDir, log: (l, e) => { if (e === 'regles.refus') logs.push(e); }, mask: (v) => v, HttpError, env: {} });
  ru.save('u', { blocked: ['b@b.c'], safe: [], rules: [], vacation: null }, 0);
  await sleep(20);
  let list = [mail('un', 'b@b.c', 1)], mode = 'busy', sets = [];
  const call = async (cs) => cs.map(([n, a, t]) => {
    if (n === 'Mailbox/get') return [n, { list: boxes }, t];
    if (n === 'Email/query') { const after = a.filter.conditions.find((c) => c.after).after; return [n, { ids: (cs.shown = list.filter((x) => x.mailboxIds.in && x.receivedAt >= after)).map((x) => x.id) }, t]; }
    if (n === 'Email/get') return [n, { list: a.ids ? list.filter((x) => a.ids.includes(x.id)) : cs.shown }, t];
    sets.push(Object.keys(a.update).join());
    if (mode === 'busy') return ['error', { type: 'serverUnavailable' }, t];
    if (mode === 'one') return [n, { notUpdated: { un: { type: 'serverFail' } } }, t];
    if (mode === 'never') return [n, { notUpdated: Object.fromEntries(Object.keys(a.update).map((id) => [id, { type: 'forbidden' }])) }, t];
    for (const id of Object.keys(a.update)) list.find((x) => x.id === id).mailboxIds = { jk: true };
    return [n, { updated: a.update }, t];
  });
  const run = async () => { sets = []; await ru.run('u', { call, accountId: 'A' }); return sets.join('|'); };
  ok(await run() === 'un' && logs.join() === 'regles.refus', 'expéditeur bloqué, serveur occupé : essayé une fois par passage, et noté', [sets, logs]);
  mode = 'one'; list.push(mail('deux', 'b@b.c', 60));
  ok(await run() === 'deux|un' && logs.length === 1, '… essayé de nouveau, sans le noter chaque fois', [sets, logs]);
  // « un » est maintenant bien plus vieux que la période relue
  mode = 'up';
  ok(await run() === 'un' && list[0].mailboxIds.jk, '… même une heure plus tard : il finit aux indésirables', [sets, list]);
  ok(await run() === '', '… et n’est plus repris');
  mode = 'never'; list.push(mail('trois', 'b@b.c', 61));
  ok(await run() === 'trois' && await run() === '', 'un refus définitif n’est pas répété', sets);
  mode = 'busy'; list.push(mail('quatre', 'b@b.c', 62)); await run();
  list.at(-1).mailboxIds = { jk: true }; mode = 'up';
  ok(await run() === '', 'un message rangé entre-temps par la personne n’est plus touché', sets);
}
// Le compte d'arrivée a déjà ce message, mais à la corbeille.
async function backFromTrash() {
  for (const [what, refuse, twin] of [['remise dans le dossier choisi, l’original peut partir', false, { trB: true }], ['si le serveur refuse, l’original reste où il est', true, { trB: true }], ['déjà au bon endroit : rien à changer', false, { boxB: true }]]) {
    const src = { id: 'm1', blobId: 'b', size: 100, receivedAt: '2026-01-01T00:00:00Z', keywords: {}, mailboxIds: { in: true }, messageId: ['x@y'] }, sets = [];
    const from = { accountId: 'A', download: async () => Buffer.from('x'), call: async (c) => c.map(([n, a, t]) => { if (n === 'Email/get') return [n, { list: [src] }, t]; if (n === 'Mailbox/get') return [n, { list: [{ id: 'trA', role: 'trash' }] }, t]; src.mailboxIds = a.update.m1.mailboxIds; return [n, { updated: a.update }, t]; }) };
    const to = { accountId: 'B', most: 1e9, upload: async () => ({ blobId: 'u' }), call: async (c) => c.map(([n, a, t]) => {
      if (n === 'Email/import') return [n, { notCreated: { m: { type: 'alreadyExists', existingId: 'old' } } }, t];
      if (n === 'Email/get') return [n, { list: [{ id: 'old', mailboxIds: twin }] }, t];
      if (n === 'Mailbox/get') return [n, { list: [{ id: 'trB', role: 'trash' }, { id: 'boxB', role: 'inbox' }] }, t];
      sets.push(a.update.old);
      return [n, refuse ? { notUpdated: { old: { type: 'forbidden' } } } : { updated: a.update }, t];
    }) };
    const r = await transfer({ from, to, ids: ['m1'], mailbox: 'boxB', move: true }), good = refuse ? r.failed.m1 && src.mailboxIds.in : r.done.m1 === 'old' && src.mailboxIds.trA;
    ok(good && JSON.stringify(sets) === (twin.boxB ? '[]' : '[{"mailboxIds/boxB":true,"mailboxIds/trB":null}]'), 'message déjà dans l’autre compte, à la corbeille : ' + what, [r, sets, src.mailboxIds]);
  }
}
// L'écoute coupée pendant une panne, puis rallumée quand tout va bien.
async function staleOutage() {
  const j = await jmapHeld(), g = rig({ kind: 'jmap', open: j.open });
  g.on(); await sleep(2500);
  j.down('refuse');
  await until(() => g.pushes.length, 15e3);
  g.off(); j.mode = 'up'; await sleep(500);
  const n = g.pushes.length; g.on(); await sleep(3000);
  ok(n === 1 && g.pushes.length === n, 'écoute coupée pendant une panne : la rallumer n’annonce pas un retour', g.pushes);
  g.off();
}
// Les messages marqués « supprimé » sont ôtés du compte des non lus, une fois seulement.
function ghosts() {
  const a = backend(9).testAccount('u@x.test', 'p'), ix = a.blank('INBOX', '1');
  a.index.set('INBOX', ix);
  for (const uid of [5, 6, 7]) Object.assign(a.stub(ix, uid), { loaded: true, deleted: uid === 5 });
  Object.assign(ix, { partial: false, maxUid: 7, next: 8, count: 3 });
  const n = (total, unread, next) => a.unghost('INBOX', { total, unread, next }).unread;
  ok(n(3, 3, 8) === 2, 'un message marqué « supprimé » ne compte pas');
  ok(n(2, 2, 8) === 2, '… ni deux fois, s’il vient d’être effacé', n(2, 2, 8));
  ok(n(4, 4, 9) === 3 && n(3, 3, 9) === 3, '… même si un autre arrive', [n(4, 4, 9), n(3, 3, 9)]);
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

// Une série modifiée ici : ses dates déplacées, un autre appareil, une règle rare.
async function seriesEdits() {
  const occ = (e, a, b) => occurrences(e, Date.parse(a), Date.parse(b), TO).map((o) => o.start.slice(0, 10)).join();
  // Renommer la série renomme ses dates déplacées ; celles qui ont leur propre nom le gardent
  const moved = (day, h, ...l) => ev(`RECURRENCE-ID;TZID=${TO}:202612${day}T090000`, `DTSTART;TZID=${TO}:202612${day}T${h}0000`, `DTEND;TZID=${TO}:202612${day}T${h + 1}0000`, ...l);
  const text = cal(...ev(`DTSTART;TZID=${TO}:20261201T090000`, `DTEND;TZID=${TO}:20261201T100000`, 'RRULE:FREQ=WEEKLY;COUNT=4', 'SUMMARY:Cours', 'LOCATION:Salle 1'), ...moved('08', 14, 'SUMMARY:Cours', 'LOCATION:Salle 1', 'X-A:1'), ...moved('15', 15, 'SUMMARY:Examen', 'LOCATION:Salle 1'));
  const next = js(jsToIcs({ ...js(text), title: 'Atelier', locations: { l1: { name: 'Salle 2' } } }, text).text), seen = occurrences(next, Date.parse('2026-12-01'), Date.parse('2026-12-31'), TO).map((o) => `${o.start.slice(8, 13)} ${o.title} ${o.locations.l1.name}`).join();
  ok(seen === '01T09 Atelier Salle 2,08T14 Atelier Salle 2,15T15 Examen Salle 2,22T09 Atelier Salle 2', 'série renommée : ses dates déplacées aussi', seen);
  const kept = jsToIcs({ ...js(text), recurrenceOverrides: { ...js(text).recurrenceOverrides, '2026-12-22T09:00:00': { excluded: true } } }, text).text;
  ok(/X-A:1/.test(kept) && (kept.match(/^SEQUENCE/gm) || []).length === 1, '… sans changement qui les touche, leurs lignes restent telles quelles', kept);

  const PST = zone('Pacific Standard Time', ['-0800', '-0700'], [['BYDAY=1SU;BYMONTH=11', 2], ['BYDAY=2SU;BYMONTH=3']]), far = cal(...EST, ...PST, ...ev('DTSTART;TZID=Eastern Standard Time:20261201T090000', 'DTEND;TZID=Eastern Standard Time:20261201T100000', 'RRULE:FREQ=WEEKLY;COUNT=3', 'SUMMARY:P'), ...ev('RECURRENCE-ID;TZID=Eastern Standard Time:20261208T090000', 'DTSTART;TZID=Pacific Standard Time:20261208T090000', 'DTEND;TZID=Pacific Standard Time:20261208T100000', 'SUMMARY:P'));
  const west = jsToIcs({ ...js(far), title: 'Q' }, far).text, k8 = '2026-12-08T09:00:00', east = jsToIcs({ ...js(far), recurrenceOverrides: { [k8]: { ...js(far).recurrenceOverrides[k8], start: '2026-12-08T11:00:00' } } }, far).text;
  ok(![west, east].some((x) => /TZID="?America/.test(x)) && times(js(west)).includes('12-08T17:00') && times(js(east)).includes('12-08T19:00'), 'date dans un autre fuseau d’Outlook : elle garde le nom que le fichier décrit', [west, east]);
  const no = cal(...ev(`DTSTART;TZID=${TO}:20261201T090000`, `DTEND;TZID=${TO}:20261201T100000`, 'RRULE:FREQ=WEEKLY;COUNT=3', 'SUMMARY:R', 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:m@x.test'), ...ev(`RECURRENCE-ID;TZID=${TO}:20261208T090000`, `DTSTART;TZID=${TO}:20261208T090000`, `DTEND;TZID=${TO}:20261208T100000`, 'SUMMARY:R', 'ATTENDEE;PARTSTAT=DECLINED:mailto:m@x.test'));
  const said = jsToIcs({ ...js(no), title: 'S' }, no).text;
  ok(/PARTSTAT=DECLINED/.test(said) && (said.match(/^SUMMARY:S/gm) || []).length === 2 && !/RDATE/.test(said), 'date déclinée, sans autre différence : gardée quand la série change', said);

  // Une date d'une autre partie du monde, près de minuit
  const tokyo = { id: 'x', start: '2026-12-02T09:00:00', timeZone: TO, duration: 'PT1H', recurrenceRules: [{ frequency: 'weekly' }], recurrenceOverrides: { '2026-12-09T09:00:00': { start: '2026-12-09T09:00:00', timeZone: 'Asia/Tokyo' } } };
  ok(occ(tokyo, '2026-12-08T05:00Z', '2026-12-09T05:00Z') === '2026-12-09' && !occ(tokyo, '2026-12-09T05:00Z', '2026-12-10T05:00Z'), 'une date à 9 h de Tokyo se voit la veille au soir, ici');

  // Une règle qui répète l'heure du début
  const hour = (r) => js(cal(...ev(`DTSTART;TZID=${TO}:20261201T093000`, `DTEND;TZID=${TO}:20261201T103000`, 'RRULE:FREQ=WEEKLY;COUNT=4;BYDAY=TU,TH;' + r, 'SUMMARY:H')));
  ok(occ(hour('BYHOUR=9;BYMINUTE=30;BYSECOND=0'), '2026-11-30', '2027-01-30') === '2026-12-01,2026-12-03,2026-12-08,2026-12-10', 'BYHOUR qui répète l’heure du début : jours et fin gardés', hour('BYHOUR=9;BYMINUTE=30').recurrenceRules);
  ok(hour('BYHOUR=9,14').recurrenceRules[0].unreadable && hour('BYHOUR=10').recurrenceRules[0].unreadable, '… un autre BYHOUR reste une règle qu’on ne touche pas');
  const todo = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', 'UID:t1', `DUE;TZID=${TO}:20261201T090000`, 'RRULE:FREQ=DAILY;BYHOUR=9', 'SUMMARY:T', 'END:VTODO', 'END:VCALENDAR', ''].join('\r\n'), task = todoToJs(todo, 'i', 'l');
  const later = jsToTodo({ ...task, due: '2026-12-01T10:00:00' }, todo).text;
  ok(!task.recurrenceRules[0].unreadable && !/BYHOUR/.test(later) && /^RRULE:FREQ=DAILY/m.test(later) && /BYHOUR=9/.test(jsToTodo({ ...task, title: 'U' }, todo).text), '… une tâche qui change d’heure n’en garde pas l’ancienne', later);

  // Des règles annuelles rares, d'après la norme
  for (const [r, start, want] of [
    ['BYDAY=20MO', '1997-05-19', '1997-05-19,1998-05-18,1999-05-17'],
    ['BYWEEKNO=20;BYDAY=MO', '1997-05-12', '1997-05-12,1998-05-11,1999-05-17'],
    ['INTERVAL=3;COUNT=4;BYYEARDAY=1,100,200', '1997-01-01', '1997-01-01,1997-04-10,1997-07-19,2000-01-01'],
    ['BYMONTHDAY=13;BYDAY=FR', '1998-02-13', '1998-02-13,1998-03-13,1998-11-13,1999-08-13'],
    ['BYYEARDAY=1,100;BYMONTH=4', '1998-04-10', '1998-04-10,1999-04-10'],
    ['BYWEEKNO=1', '1997-12-30', '1997-12-30,1999-01-05'],
    ['BYDAY=TU;BYSETPOS=-1', '1997-12-30', '1997-12-30,1998-12-29,1999-12-28'],
    ['', '1997-05-12', '1997-05-12,1998-05-12,1999-05-12']]) {
    const e = { id: 'x', start: start + 'T09:00:00', timeZone: 'Etc/UTC', duration: 'PT1H', recurrenceRules: [I.ruleOf('FREQ=YEARLY;' + r)] }, got = occ(e, '1997-01-01', r.startsWith('INTERVAL') ? '2010-01-01' : '2000-01-01');
    ok(got === want, 'chaque année, ' + (r || 'le même jour'), got);
  }
  const t0 = Date.now(); occ({ id: 'x', start: '1950-02-01T09:00:00', timeZone: 'Etc/UTC', duration: 'PT1H', recurrenceRules: [I.ruleOf('FREQ=YEARLY;BYYEARDAY=60;BYMONTH=1')] }, '2026-01-01', '2027-01-01');
  ok(Date.now() - t0 < 500, 'une règle qui ne tombe jamais ne fait pas attendre', Date.now() - t0);

  // Un accent coupé en deux par le repli des lignes, à l'octet près
  const whole = Buffer.from(cal(...ev('DTSTART:20261201T090000Z', 'SUMMARY:Réunion à Noël'))), k = whole.indexOf(0xc3) + 1, cutAt = (sep) => Buffer.concat([whole.subarray(0, k), Buffer.from(sep), whole.subarray(k)]);
  ok(['\r\n ', '\n\t', '&#13;\n '].every((s) => js(textOf(cutAt(s))).title === 'Réunion à Noël') && textOf(whole) === whole.toString() && feedToJs(textOf(cutAt('\r\n ')), 'f')[0].title === 'Réunion à Noël', 'accent coupé par le repli d’une ligne : recollé', js(textOf(cutAt('\r\n '))).title);

  // Le vrai texte de « event.js », devant un serveur factice
  const src = fs.readFileSync(path.join(ROOT, 'public/event.js'), 'utf8'), cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error('introuvable : ' + a); return src.slice(i, j); };
  let held, sent = null, undo = null, during = () => {};
  const DOW = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'], el = () => ({ checked: true, value: want, querySelector: () => ({ value: want }) });
  let want = 'date';
  const env = { same: (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), rulesOf, occurrences, patched, ...I, LOCAL_TZ: TO, DOW, CAP: {}, ref() {}, isSeries: () => true, partOfSeries: () => true, guestsOf: () => [], foreign: () => false, inviter: () => null, told() {}, readAlarms() {}, t: (s) => s, h: el, titleOf: () => '', whenText: () => '', upFirst: (s) => s, undoLabel: () => '',
    dialog: async () => { during(); return true; }, toast: (m, o) => { undo = o?.action?.fn; }, put: async (c, id, o) => { sent = o; held = patched(held, structuredClone(o)); return { id, lost: [] }; },
    durationIso: (ms) => `PT${ms / 6e4}M`, ymd: (d) => I.utcToWall(d.getTime(), TO).slice(0, 10), hm: (d) => I.utcToWall(d.getTime(), TO).slice(11, 16), dayOf: (d) => d };
  const { moveEvent, saveWhole } = compileFunction(cut('async function baseOf(', '// Enregistre, sous l') + cut('async function saveDate(', 'const unheard') + cut('async function saveWhole(', '// ---------- déplacer, allonger') + cut('const laterEnd =', '// Répéter : les choix courants').replace('export async', 'async') + 'return { moveEvent, saveWhole };', Object.keys(env))(...Object.values(env));
  const errors = [], page = { reload() {}, ctx: { accountId: () => 'A', fail: (e) => errors.push(e.message), run: async () => ({ e: { list: [structuredClone(held)] } }) } };
  const series = () => ({ id: 'b', uid: 'u', start: '2026-12-01T09:00:00', timeZone: TO, duration: 'PT1H', recurrenceRules: [{ frequency: 'weekly' }], recurrenceOverrides: { '2026-12-08T09:00:00': { start: '2026-12-08T17:00:00', timeZone: 'Europe/Paris' } } });
  const at = (s) => new Date(I.wallToUtc(s, { name: TO })), drag = (rid, a, b) => moveEvent(page, { e: { baseEventId: 'b', recurrenceId: rid }, start: at(a), end: new Date(+at(a) + 36e5), allDay: false }, { start: at(b), end: new Date(+at(b) + 36e5) });
  held = series();
  await drag('2026-12-08T09:00:00', '2026-12-08T11:00:00', '2026-12-08T13:00:00');
  ok(times(held).includes('12-08T18:00') && held.recurrenceOverrides['2026-12-08T09:00:00'].timeZone === 'Europe/Paris', 'date au fuseau de Paris, glissée à 13 h d’ici : à la bonne heure', held.recurrenceOverrides);
  await undo();
  ok(times(held).includes('12-08T16:00'), '… et remise où elle était', held.recurrenceOverrides);
  // Un autre appareil ôte une date pendant que la question est posée
  const other = () => { held.recurrenceOverrides['2026-12-22T09:00:00'] = { excluded: true }; };
  held = series(); during = other;
  await drag('2026-12-15T09:00:00', '2026-12-15T09:00:00', '2026-12-15T10:00:00');
  ok(times(held).join() === '12-01T14:00,12-08T16:00,12-15T15:00,12-29T14:00', 'une date ôtée ailleurs pendant ce temps le reste', times(held));
  await undo();
  ok(times(held).join() === '12-01T14:00,12-08T16:00,12-15T14:00,12-29T14:00', '… même si l’on annule', times(held));
  held = series(); want = 'series';
  await drag('2026-12-15T09:00:00', '2026-12-15T09:00:00', '2026-12-15T10:00:00');
  ok(!times(held).some((x) => x.startsWith('12-22')) && times(held).includes('12-15T15:00'), '… ni si toute la série se déplace', times(held));
  held = series(); held.recurrenceOverrides['2026-12-08T09:00:00'] = { start: '2026-12-08T10:00:00', timeZone: null }; held.timeZone = 'Europe/Paris'; during = () => {}; want = 'date';
  await drag('2026-12-08T09:00:00', '2026-12-08T10:00:00', '2026-12-08T12:00:00');
  ok(held.recurrenceOverrides['2026-12-08T09:00:00'].start === '2026-12-08T12:00:00', 'date sans fuseau, dans une série de Paris : à l’heure d’ici', held.recurrenceOverrides);
  // Le premier essai avait abouti sans que la réponse arrive : recommencer ne décale rien de plus
  held = series(); want = 'series';
  const opened = structuredClone(held), props = () => ({ start: '2026-12-02T09:00:00' });
  await saveWhole(page, { mode: 'series', e: structuredClone(opened), props: props(), guests: [], quiet: true });
  const once = JSON.stringify(held.recurrenceOverrides);
  await saveWhole(page, { mode: 'series', e: structuredClone(opened), props: props(), guests: [], quiet: true });
  ok(JSON.stringify(held.recurrenceOverrides) === once && /12-09/.test(once), 'série déplacée, réponse perdue : recommencer aboutit, sans la décaler deux fois', [once, held.recurrenceOverrides]);
  held = series(); want = 'date'; during = () => { held.recurrenceOverrides['2026-12-15T09:00:00'] = { excluded: true }; };
  ok(await drag('2026-12-15T09:00:00', '2026-12-15T09:00:00', '2026-12-15T10:00:00') === false && /supprimée ailleurs/.test(errors.pop() || ''), 'cette date vient d’être supprimée ailleurs : c’est dit', held.recurrenceOverrides);
  held = series(); sent = null; want = 'date'; during = () => { held.start = '2026-12-01T08:00:00'; };
  const done = await drag('2026-12-15T09:00:00', '2026-12-15T09:00:00', '2026-12-15T10:00:00');
  ok(done === false && !sent && /modifié ailleurs/.test(errors[0] || ''), 'l’heure de la série a changé ailleurs : c’est dit, et rien n’est écrit', [errors, sent]);

  // « Toutes les deux semaines » : le premier jour de la semaine est gardé
  const withWeek = compileFunction(cut('const withWeek =', 'const shape =') + 'return withWeek;')(), rule = I.ruleOf('FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=SU,WE'), e = { id: 'x', start: '2026-12-02T09:00:00', timeZone: TO, duration: 'PT1H' };
  const ended = withWeek(ruleFrom('biweekly', e.start, { days: ['su', 'we'], end: { until: '2027-06-30' } }), rule), span = ['2026-12-01', '2027-01-10'];
  ok(occ({ ...e, recurrenceRules: [ended] }, ...span) === occ({ ...e, recurrenceRules: [rule] }, ...span) && /withWeek\(ruleFrom\(/.test(src), 'série aux deux semaines commençant le dimanche : changer sa fin ne décale rien', occ({ ...e, recurrenceRules: [ended] }, ...span));
}

// Chacun a ses serveurs : tous à la fois. (« queue » remplace des modules : après les autres pages.)
const jobs = { rulesAgain, backFromTrash, staleOutage, seriesEdits, ghosts: async () => ghosts(), refusals, stopped, imapDown, held504, lateAlert, sweeps, rules, redirected, page: async () => { await lostAnswer(); await queue(); }, calendars: async () => calendars() };
const run = ([name, fn]) => Promise.race([fn(), sleep(50e3).then(() => { throw new Error('trop long'); })]).catch((e) => { failed++; console.error('ERREUR', name, e); });
await Promise.all(Object.entries(jobs).map(run));
await run(['announced', announced]);
await run(['flipped', flipped]); // il change l'annuaire que « redirected » lit
console.log(`${passed} réussis, ${failed} échoués`);
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
