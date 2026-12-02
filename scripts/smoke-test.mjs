// Test de bout en bout : faux JMAP + Harfang, puis les parcours essentiels par HTTP.
import { spawn, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-'));
const env = { ...process.env, MOCK_PORT: '18790', PORT: '18780', JMAP_URL: 'http://127.0.0.1:18790', DATA_DIR: data };
const kids = [spawn(process.execPath, ['scripts/mock-jmap.mjs'], { cwd: root, env, stdio: 'ignore' }), spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore' })];
const base = 'http://127.0.0.1:18780';
const H = { 'X-Harfang': '1', 'Content-Type': 'application/json' };
let cookie = '';
const call = (p, opts = {}) => fetch(base + p, { ...opts, headers: { ...H, Cookie: cookie, ...opts.headers } });
const jmap = async (calls) => (await (await call('/api/jmap', { method: 'POST', body: JSON.stringify({ using: [], methodCalls: calls }) })).json()).methodResponses;

// Les fichiers se lisent, et aucun n'emploie un nom que rien ne déclare. (3 : cette version de Node n'a pas l'analyseur.)
const names = spawnSync(process.execPath, ['--expose-internals', 'scripts/dev/noms.cjs'], { cwd: root, encoding: 'utf8' });

try {
  assert.ok(names.status === 0 || names.status === 3, 'relecture des fichiers :\n' + names.stderr);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  const home = await fetch(base + '/');
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(await home.text(), /\/v\/[0-9a-f]+\/app\.js/);
  assert.equal((await call('/api/session')).status, 401, 'session sans témoin');
  assert.equal((await fetch(base + '/api/login', { method: 'POST', body: '{}' })).status, 403, 'en-tête anti-CSRF exigé');
  assert.equal((await call('/api/login', { method: 'POST', body: JSON.stringify({ username: 'demo@exemple.test', password: 'faux' }) })).status, 401);
  const login = await call('/api/login', { method: 'POST', body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });
  assert.equal(login.status, 200);
  const set = login.headers.get('set-cookie');
  assert.match(set, /HttpOnly; SameSite=Strict/);
  assert.ok(!set.includes('demo'), 'le témoin ne contient rien en clair');
  cookie = set.split(';')[0];
  assert.equal((await (await call('/api/session')).json()).accountId, 'a1');

  const r = await jmap([
    ['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-inbox', hasAttachment: true }, limit: 5 }, 'q'],
    ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['attachments', 'subject'] }, 'e'],
  ]);
  const att = r[1][1].list.flatMap((e) => e.attachments).find((a) => a.type === 'application/pdf');
  const txt = r[1][1].list.flatMap((e) => e.attachments).find((a) => a.type === 'text/plain');
  const pdf = await call(`/api/blob/${att.blobId}/${encodeURIComponent(att.name)}?type=application/pdf`);
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get('content-disposition'), /^inline/);
  assert.ok((await pdf.text()).startsWith('%PDF'));
  const html = await call(`/api/blob/${txt.blobId}/x.html?type=text/html`);
  assert.match(html.headers.get('content-disposition'), /^attachment/, 'le HTML n’est jamais affiché depuis notre origine');
  assert.match(html.headers.get('content-security-policy'), /sandbox/);

  assert.ok((await (await call('/api/session')).json()).maxDelayedSend > 0, 'envoi différé annoncé par le serveur');
  // Envoi différé : il reste en attente, se voit dans la liste, puis s'annule
  const later = await jmap([
    ['Email/set', { accountId: 'a1', create: { d: { mailboxIds: { 'm-drafts': true }, keywords: { $draft: true }, to: [{ email: 'x@exemple.test' }], subject: 'Plus tard', bodyValues: { t: { value: 'Allo' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's'],
    ['EmailSubmission/set', { accountId: 'a1', create: { sub: { identityId: 'i1', emailId: '#d', envelope: { mailFrom: { email: 'demo@exemple.test', parameters: { HOLDUNTIL: '2027-01-01T08:00:00Z' } }, rcptTo: [{ email: 'x@exemple.test', parameters: null }] } } } }, 'x'],
    ['EmailSubmission/query', { accountId: 'a1', filter: { undoStatus: 'pending' } }, 'q'],
    ['EmailSubmission/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'EmailSubmission/query', path: '/ids' } }, 'g'],
  ]);
  const pending = later[3][1].list[0];
  assert.equal(pending?.sendAt, '2027-01-01T08:00:00Z', 'envoi programmé visible');
  const cancel = await jmap([['EmailSubmission/set', { accountId: 'a1', update: { [pending.id]: { undoStatus: 'canceled' } } }, 'c'], ['EmailSubmission/query', { accountId: 'a1', filter: { undoStatus: 'pending' } }, 'q']]);
  assert.equal(cancel[1][1].ids.length, 0, 'envoi programmé annulé');

  // Connexion par jeton d'accès : le nom retenu est celui que le serveur annonce, pas celui qui est saisi.
  const tok = await fetch(base + '/api/login', { method: 'POST', headers: H, body: JSON.stringify({ username: 'quelqu-un-d-autre@exemple.test', password: 'jeton-demo' }) });
  assert.equal(tok.status, 200, 'connexion par jeton');
  assert.equal((await tok.json()).username, 'demo@exemple.test', 'le nom vient du serveur');

  const up = await (await call('/api/upload', { method: 'POST', body: 'bonjour', headers: { 'Content-Type': 'text/plain' } })).json();
  assert.equal(up.size, 7);
  const sent = await jmap([
    ['Email/set', { accountId: 'a1', create: { d: { mailboxIds: { 'm-drafts': true }, keywords: { $draft: true }, to: [{ email: 'x@exemple.test' }], subject: 'Essai',
      bodyValues: { t: { value: 'Allo' } }, textBody: [{ partId: 't', type: 'text/plain' }], attachments: [{ blobId: up.blobId, name: 'a.txt', type: 'text/plain' }] } } }, 's'],
    ['EmailSubmission/set', { accountId: 'a1', create: { sub: { identityId: 'i1', emailId: '#d' } }, onSuccessUpdateEmail: { '#sub': { 'mailboxIds/m-drafts': null, 'mailboxIds/m-sent': true, 'keywords/$draft': null } } }, 'x'],
    ['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-sent', text: 'Essai' } }, 'q'],
  ]);
  assert.equal(sent[2][1].ids.length, 1, 'le message envoyé est dans Éléments envoyés');

  assert.equal((await (await call('/api/prefs')).json()).prefs, null, 'pas de réglages au départ');
  assert.equal((await call('/api/prefs', { method: 'PUT', body: JSON.stringify({ favs: ['m-proj'] }) })).status, 200);
  assert.deepEqual((await (await call('/api/prefs')).json()).prefs.favs, ['m-proj'], 'réglages relus depuis le serveur');
  // Deux appareils : chacun n'envoie que ce qu'il a changé, le serveur l'ajoute.
  const patch = async (ops) => (await (await call('/api/prefs', { method: 'PATCH', body: JSON.stringify({ ops }) })).json()).prefs;
  await patch([['put', 'signatures', 'i1', 'A', 'map'], ['put', 'templates', 'Bonjour', { name: 'Bonjour', html: 'x' }, 'list'], ['set', 'sort', 'size']]);
  assert.deepEqual(await patch([['put', 'signatures', 'i2', 'B', 'map'], ['put', 'favs', 'm-chalet', 'm-chalet', 'list']]),
    { favs: ['m-proj', 'm-chalet'], signatures: { i1: 'A', i2: 'B' }, templates: [{ name: 'Bonjour', html: 'x' }], sort: 'size' }, 'retouches de deux appareils réunies');
  assert.deepEqual(await patch([['del', 'favs', 'm-proj', null, 'list'], ['del', 'signatures', 'i1', null, 'map'], ['put', 'templates', 'Bonjour', { name: 'Bonjour', html: 'y' }, 'list'], ['set', '__proto__', { x: 1 }], ['put', 'signatures', '__proto__', { x: 1 }, 'map'], 'rien', null]),
    { favs: ['m-chalet'], signatures: { i2: 'B' }, templates: [{ name: 'Bonjour', html: 'y' }], sort: 'size' }, 'retraits, remplacements, et retouches insensées ignorées');
  assert.equal((await call('/api/prefs', { method: 'PATCH', body: '{}' })).status, 400);
  // Qui a déjà la dernière version ne retélécharge rien (signatures et modèles ont des images).
  const { tag: mark } = await (await call('/api/prefs')).json();
  assert.deepEqual(await (await call('/api/prefs?tag=' + mark)).json(), { tag: mark }, 'réglages inchangés');
  const edit = async (known, v) => (await call('/api/prefs?tag=' + known, { method: 'PATCH', body: JSON.stringify({ ops: [['set', 'sort', v]] }) })).json();
  const own = await edit(mark, 'from');
  assert.ok(own.tag && own.tag !== mark && !own.prefs, 'personne d’autre n’y a touché : rien à reprendre');
  assert.equal((await edit(mark, 'size')).prefs.sort, 'size', 'un autre appareil y a touché : tout est rendu');
  assert.equal((await call('/api/prefs', { method: 'PATCH', body: JSON.stringify({ ops: [['set', 'gros', 'x'.repeat(850e3)]] }) })).status, 413, 'réglages trop volumineux');
  const { diffPrefs, applyOps } = await import('../public/merge.js');
  const before = { signatures: { a: '1', b: '2' }, templates: [{ name: 'T1', html: 'x' }, { name: 'T2', html: 'y' }], favs: ['f1'], quick: ['x'], sort: 'date' };
  const pc = { ...before, signatures: { a: '1', b: 'pc' }, sort: 'size', quick: ['x', 'y'] };
  const phone = { ...before, signatures: { a: 'tel', b: '2' }, templates: [{ name: 'T2', html: 'y' }, { name: 'T3', html: 'z' }], favs: [] };
  const KEYS = Object.keys(before), both = applyOps(applyOps(before, diffPrefs(before, phone, KEYS)), diffPrefs(before, pc, KEYS));
  assert.deepEqual(both, { signatures: { a: 'tel', b: 'pc' }, templates: [{ name: 'T2', html: 'y' }, { name: 'T3', html: 'z' }], favs: [], quick: ['x', 'y'], sort: 'size' }, 'téléphone et ordinateur : rien ne se perd');
  assert.deepEqual(diffPrefs(before, structuredClone(before), KEYS), [], 'rien de changé, rien à envoyer');

  // Chaque page dit pour qui elle a été ouverte : si une autre personne s'est connectée depuis, rien ne passe.
  const asWho = (id, opts) => call('/api/prefs', { ...opts, headers: { 'X-Harfang-Qui': encodeURIComponent(id) } });
  assert.equal((await asWho('demo@exemple.test')).status, 200, 'la bonne personne');
  const other = await asWho('zoé@exemple.test', { method: 'PATCH', body: JSON.stringify({ ops: [['set', 'sort', 'from']] }) });
  assert.equal(other.status, 412, 'l’onglet d’une autre personne est refusé');
  assert.equal(other.headers.get('set-cookie'), null, '… sans fermer la session de celle qui est connectée');
  assert.equal((await (await call('/api/prefs')).json()).prefs.sort, 'size', '… et rien n’est enregistré chez elle');
  assert.equal((await call('/api/jmap', { method: 'POST', body: JSON.stringify({ using: [], methodCalls: [] }), headers: { 'X-Harfang-Qui': 'zo%C3%A9' } })).status, 412);

  // Une pièce jointe reste dans la mémoire du navigateur, mais ne se montre qu'avec l'accord du serveur.
  const tag = pdf.headers.get('etag'), again = (headers) => call(`/api/blob/${att.blobId}/${encodeURIComponent(att.name)}?type=application/pdf`, { headers });
  assert.equal(pdf.headers.get('cache-control'), 'private, no-cache');
  assert.equal((await again({ 'If-None-Match': tag })).status, 304, 'pièce inchangée : rien à retélécharger');
  assert.equal((await fetch(`${base}/api/blob/${att.blobId}/x.pdf?type=application/pdf`, { headers: { 'If-None-Match': tag } })).status, 401, 'sans session, la pièce gardée ne se montre plus');

  // Trente essais de mot de passe lancés ensemble n'en font que huit, quelle que soit l'adresse annoncée.
  const rush = await Promise.all(Array.from({ length: 30 }, (_, i) => fetch(base + '/api/login', { method: 'POST', headers: { ...H, 'X-Forwarded-For': '203.0.113.' + i }, body: JSON.stringify({ username: 'cible@exemple.test', password: 'faux' }) }).then((x) => x.status)));
  assert.equal(rush.filter((s) => s === 401).length, 8, 'huit essais au plus');
  assert.equal(rush.filter((s) => s === 429).length, 22, 'les autres attendent');

  // Travailleur de service, tel que le serveur le sert : une annonce reçue montre toujours quelque chose, sinon le navigateur
  // coupe l'abonnement. Il dit l'expéditeur, jamais Harfang, et pas plus que ce que l'appareil accepte.
  const vm = await import('node:vm'), code = await (await fetch(base + '/sw')).text();
  assert.ok(!/^(import|export) /m.test(code), 'le travailleur est d’un seul tenant');
  const worker = (unread, kept = new Map(), { room = 0, refuse = false } = {}) => {
    const shown = [], closed = [], on = {}, badge = [], answer = (o) => ({ ok: true, json: async () => o });
    const live = () => shown.filter((n) => !closed.includes(n));
    const self = { location: { href: 'http://h/sw' }, navigator: { language: 'fr', userAgent: 'AppleWebKit Safari', setAppBadge: async (n) => { badge.push(n); }, clearAppBadge: async () => { badge.push(0); } }, addEventListener: (k, f) => { on[k] = f; }, clients: { matchAll: async () => [], openWindow: async (u) => { on.opened = u; } }, registration: {
      showNotification: async (title, o) => { const n = { title, ...o }; n.close = () => closed.push(n); for (const x of live()) if (x.tag === o.tag) closed.push(x); shown.push(n); }, getNotifications: async ({ tag } = {}) => live().filter((n) => !tag || n.tag === tag) } };
    const asked = [];
    const server = async (u, o) => {
      const calls = o?.body ? JSON.parse(o.body).methodCalls : null;
      if (refuse && calls) return { ok: false, status: 401 };
      if (calls) asked.push(...calls.map(([m, a]) => [String(u), m, a]));
      if (!calls) return answer({ accountId: 'a1' });
      return answer({ methodResponses: calls.map(([m, , id]) => [m, m === 'Email/set' ? { updated: Object.fromEntries(Object.keys(calls.find((c) => c[0] === 'Email/set')[1].update).map((k) => [k, null])) } : m === 'Mailbox/get' ? { list: [{ id: 'm', role: 'inbox', unreadEmails: unread.length }, { id: 'arch', role: 'archive', unreadEmails: 0 }] } : m === 'Email/get' ? { list: unread } : { ids: unread.map((e) => e.id) }, id]) });
    };
    const caches = { open: async () => ({ match: async (k) => (kept.has(k) ? { json: async () => JSON.parse(kept.get(k)) } : undefined), put: async (k, r) => { kept.set(k, await r.text()); } }) };
    if (room) self.Notification = { maxActions: room };
    vm.runInNewContext(code, { self, fetch: server, caches, URL, URLSearchParams, Response });
    const push = async (data) => { let p; on.push({ data: { json: () => data }, waitUntil: (x) => { p = x; } }); await p; return shown.length; };
    const click = async (n, action = '') => { let p; on.opened = ''; on.notificationclick({ notification: n, action, waitUntil: (x) => { p = x; } }); await p; return on.opened; };
    return { push, click, shown, closed, live, badge, asked };
  };
  const day = (n) => `2026-11-30T10:00:0${n}Z`, change = { '@type': 'StateChange', changed: { a1: { Email: '2' } } };
  const box = [{ id: 'e1', from: [{ name: 'Léa' }], subject: 'Salut', preview: 'Ça va ?', receivedAt: day(1) }], w = worker(box), calm = worker([]);
  assert.equal(await w.push(change), 1);
  assert.deepEqual([w.shown[0].title, w.shown[0].body, w.badge.at(-1)], ['Léa', 'Salut', 1], 'un message non lu est annoncé, et compté sur l’icône');
  assert.equal(await w.push(change), 2, 'la même annonce, encore : une notification quand même');
  assert.ok(w.shown[1].silent && w.closed.includes(w.shown[1]) && w.live().length === 1, '… muette, et refermée aussitôt ; l’autre reste');
  box.unshift({ id: 'e3', from: [{ email: 'c@x.test' }], subject: '', receivedAt: day(3) }, { id: 'e2', from: [{ name: 'Max' }], subject: 'Deux', receivedAt: day(2) });
  await w.push(change);
  assert.deepEqual(w.live().map((n) => n.title + ' : ' + n.body), ['Léa : Salut', 'Max : Deux', 'c@x.test : (sans objet)'], 'deux arrivées : deux notifications, la plus récente en dernier');
  box.pop(); await w.push(change);
  assert.deepEqual(w.live().map((n) => n.title), ['Max', 'c@x.test'], 'lu ailleurs : sa notification s’en va');
  assert.equal(await w.click(w.live()[0]), '/?message=e2', 'un clic ouvre le message');
  assert.equal(await calm.push(change), 1, 'rien de non lu : pareil');
  assert.ok(calm.shown[0].silent && calm.closed.length === 1);
  const none = worker(box, new Map([['/reglages', JSON.stringify({ detail: 'none', lang: 'en', badge: false })]]));
  await none.push(change);
  assert.deepEqual([none.shown[0].title, none.shown[0].body, none.badge.at(-1)], ['New email', '', 0], 'aucun détail, en anglais, sans pastille : comme l’appareil l’a voulu');
  const ours = worker([]);
  await ours.push({ harfang: 2, title: 'Léa (Travail)', body: 'Salut', tag: 't1', account: 'c1', email: 'm1', unread: 4, keep: [] });
  assert.deepEqual([ours.live()[0].title, ours.badge.at(-1), await ours.click(ours.live()[0])], ['Léa (Travail)', 4, '/?compte=c1&message=m1'], 'annonce préparée par Harfang : titre, pastille, message à ouvrir');
  // Des boutons, là où le système en montre : c'est fait sans ouvrir Harfang ; si ça n'aboutit pas, le message s'ouvre.
  const acts = worker([], new Map(), { room: 2 }), note = { harfang: 2, title: 'Léa', body: 'Salut', tag: 't2', account: 'c1', email: 'm1', keep: ['x'], acts: 1 };
  await acts.push(note);
  assert.deepEqual([...acts.live()[0].actions].map((x) => x.action + ' ' + x.title), ['archive Archiver', 'read Marquer comme lu'], 'deux boutons sur un courriel');
  assert.equal(await acts.click(acts.live()[0], 'archive'), '', 'archiver n’ouvre rien');
  assert.deepEqual(acts.asked.filter((x) => x[1] === 'Email/set').map((x) => [x[0], x[2].update]), [['/api/a/c1/jmap', { m1: { 'keywords/$seen': true, mailboxIds: { arch: true } } }]], '… et range le message, dans le compte qui l’a reçu');
  await acts.push({ ...note, tag: 't3' }); await acts.click(acts.live().at(-1), 'read');
  assert.deepEqual(acts.asked.filter((x) => x[1] === 'Email/set').at(-1)[2].update, { m1: { 'keywords/$seen': true } }, 'marquer comme lu');
  await acts.push({ harfang: 2, title: 'Réunion', body: '14 h', tag: 't4', remind: 'r1', join: 'https://meet.jit.si/x' });
  assert.deepEqual([[...acts.live().at(-1).actions].map((x) => x.title), await acts.click(acts.live().at(-1), 'join')], [['Rejoindre'], 'https://meet.jit.si/x'], 'une réunion se rejoint de sa notification');
  await acts.push({ harfang: 2, title: 'Max', body: 'Sans réponse', tag: 't5', email: 'm9' });
  assert.equal(acts.live().at(-1).actions, undefined, 'une relance n’a pas de boutons');
  const cold = worker([], new Map(), { room: 2, refuse: true });
  await cold.push(note);
  assert.equal(await cold.click(cold.live()[0], 'read'), '/?compte=c1&message=m1', 'session fermée : le message s’ouvre');
  assert.equal(ours.shown[0].actions, undefined, 'sans place pour des boutons, il n’y en a pas');
  // Un partage qui arrive sans travailleur de service n'est pas gardé ; la page le saura.
  const lost = await fetch(base + '/partage', { method: 'POST', body: new URLSearchParams({ titre: 'x' }), redirect: 'manual' });
  assert.deepEqual([lost.status, lost.headers.get('location')], [303, '/?partage=0']);
  assert.ok(![...w.shown, ...calm.shown, ...none.shown, ...ours.shown].some((n) => /harfang/i.test(n.title + (n.body || ''))), 'aucune ne nomme Harfang');

  // L'interface voyage comprimée, et dit la même chose.
  const bare = await (await fetch(base + '/app.js', { headers: { 'Accept-Encoding': 'identity' } })).text();
  for (const how of ['br', 'gzip']) {
    const r = await fetch(base + '/app.js', { headers: { 'Accept-Encoding': how } });
    assert.equal(r.headers.get('content-encoding'), how);
    assert.ok(Number(r.headers.get('content-length') || 0) < bare.length / 2 && (await r.text()) === bare, 'comprimée : ' + how);
  }
  assert.equal((await fetch(base + '/api/session', { headers: { 'Accept-Encoding': 'br, gzip' } })).headers.get('content-encoding'), null, 'mais pas les réponses de l’API');

  const es = await call('/api/events');
  assert.match(es.headers.get('content-type'), /event-stream/);
  await es.body.cancel();
  // Serveur de courriel arrêté : une réponse claire, pas une « erreur interne ».
  kids[0].kill();
  await new Promise((ok) => setTimeout(ok, 400));
  const down = await call('/api/jmap', { method: 'POST', body: JSON.stringify({ using: [], methodCalls: [] }), headers: { 'Content-Type': 'application/json' } });
  assert.equal(down.status, 502);
  assert.match((await down.json()).error, /injoignable/, 'la panne du serveur de courriel est dite clairement');
  {
  // Une session dure trente jours après la dernière visite, et un an en tout ; la fermer ferme aussi ses anciens témoins.
  const key = fs.readFileSync(path.join(data, 'session.key')), DAY = 86400e3;
  const token = (o) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv), ct = Buffer.concat([c.update(JSON.stringify(o), 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url'); };
  const basic = 'Basic ' + Buffer.from('demo@exemple.test:demo').toString('base64'), sess = (o) => token({ u: 'demo@exemple.test', a: basic, r: 1, t: Date.now() - 20 * DAY, sid: 'essai-1', exp: Date.now() + 10 * DAY, ...o });
  kids.push(spawn(process.execPath, ['scripts/mock-jmap.mjs'], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 50; i++) { try { if ((await fetch('http://127.0.0.1:18790/')).status) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  const visit = async (t, headers = { 'X-Harfang': '1' }) => { const r = await fetch(base + '/api/session', { headers: { ...headers, Cookie: 'harfang=' + t } }); return { status: r.status, set: r.headers.getSetCookie().find((x) => x.startsWith('harfang=')) || '' }; };
  const first = sess({}), again = await visit(first);
  assert.match(again.set, /Max-Age=2592000/, 'une visite prolonge la session');
  assert.equal((await visit(first, {})).set, '', '… mais pas le travailleur de service');
  assert.equal((await visit(sess({ t: Date.now() - 366 * DAY }))).set, '', '… ni au-delà d’un an');
  assert.equal((await visit(sess({ r: 0 }))).set, '', '… ni sans « Rester connecté »');
  assert.equal((await visit(sess({ exp: Date.now() + 29.5 * DAY }))).set, '', '… au plus une fois par jour');
  const next = again.set.split(';')[0].slice(8);
  assert.equal((await fetch(base + '/api/logout', { method: 'POST', headers: { ...H, Cookie: 'harfang=' + next } })).status, 200);
  assert.deepEqual([(await visit(first)).status, (await visit(next)).status], [401, 401], 'la session fermée, aucun de ses témoins n’ouvre plus rien');
  // La page qui paraît hors ligne, et le travailleur de service qui la garde.
  assert.match(await (await fetch(base + '/hors-ligne.html')).text(), /Hors ligne/);
  assert.match(await (await fetch(base + '/sw')).text(), /hors-ligne/);
  // Chaque texte de l'interface a sa version anglaise.
  const { EN, EN_PREFIX } = await import('../public/i18n.js'), missing = [];
  for (const f of fs.readdirSync(path.join(root, 'public')).filter((x) => x.endsWith('.js') && x !== 'i18n.js')) {
    for (const m of fs.readFileSync(path.join(root, 'public', f), 'utf8').matchAll(/\bt\(\s*'((?:\\.|[^'\\])*)'/g)) { const x = m[1].replace(/\\'/g, "'"); if (EN[x] === undefined && !EN_PREFIX.some(([fr]) => x.startsWith(fr))) missing.push(`${f} : ${x}`); }
  }
  assert.deepEqual(missing, [], 'textes sans version anglaise');
  }
  const bye = await call('/api/logout', { method: 'POST' });
  assert.equal(bye.status, 200);
  assert.equal(bye.headers.get('clear-site-data'), '"cache"', 'à la déconnexion, le navigateur oublie ce qu’il gardait');
  // Un témoin copié avant la déconnexion ne rouvre rien après, même si Harfang redémarre ou si on en retouche le texte.
  assert.equal((await call('/api/prefs')).status, 401, 'témoin copié, après la déconnexion');
  kids[1].kill();
  await new Promise((r) => kids[1].once('exit', r));
  kids.push(spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  for (const tail of ['', '=', '.']) assert.equal((await fetch(base + '/api/prefs', { headers: { ...H, Cookie: cookie + tail } })).status, 401, 'témoin copié, après un redémarrage');
  console.log('OK — tous les contrôles passent');
} finally {
  // Un serveur écrit encore dans son dossier en s'arrêtant : on attend qu'il ait fini avant de l'effacer.
  await Promise.all(kids.map((k) => (k.exitCode !== null || k.signalCode !== null ? null : new Promise((r) => { k.once('exit', r); k.kill(); setTimeout(r, 5000).unref(); }))));
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
