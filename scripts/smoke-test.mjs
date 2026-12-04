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
const env = { ...process.env, MOCK_PORT: '18790', PORT: '18780', JMAP_URL: 'http://127.0.0.1:18790', DATA_DIR: data, FILE_LINKS_MAX: '300k' };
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

  // Avis de nouvelle connexion (lib/connexions.js) : rien la toute première fois, ni depuis un navigateur déjà connu, ni quand
  // la personne a coupé l'avis (plus bas, avec les réglages) ; sinon, un message non lu dans sa boîte de réception, dans sa langue.
  const notices = async () => (await jmap([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-inbox', text: 'Nouvelle connexion à Harfang' } }, 'q']]))[0][1].ids;
  const noticesAfter = async (n) => { // le message part après la réponse : on l'attend, puis on laisse aux autres le temps d'arriver
    let ids = [];
    for (let i = 0; i < 80 && ids.length < n; i++) { await new Promise((r) => setTimeout(r, 50)); ids = await notices(); }
    await new Promise((r) => setTimeout(r, 300));
    return notices();
  };
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const enter = async (headers = {}) => (await fetch(base + '/api/login', { method: 'POST', headers: { ...H, 'User-Agent': iphone, 'Accept-Language': 'en-CA,en', ...headers }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo' }) })).status;
  {
    const known = login.headers.getSetCookie().find((x) => x.startsWith('harfang-a-'))?.split(';')[0];
    assert.ok(known, 'témoin d’appareil posé à la connexion');
    assert.equal(await enter({ Cookie: known }), 200, 'connexion depuis le même navigateur');
    assert.equal(await enter(), 200, 'connexion depuis un navigateur inconnu');
    const ids = await noticesAfter(1);
    assert.equal(ids.length, 1, 'un seul avis : ni la première connexion, ni le navigateur connu n’en donnent');
    const [m] = (await jmap([['Email/get', { accountId: 'a1', ids, properties: ['subject', 'keywords', 'from'] }, 'g']]))[0][1].list;
    assert.equal(m.subject, 'Nouvelle connexion à Harfang : iPhone · Safari', 'l’appareil, dans la langue de la personne (pas celle du navigateur inconnu)');
    assert.ok(!m.keywords.$seen, 'non lu : aucune notification ne l’a déjà dit');
    assert.deepEqual(m.from.map((x) => [x.name, x.email]), [['Harfang', 'demo@exemple.test']]);
    await jmap([['Email/set', { accountId: 'a1', destroy: ids }, 'd']]);
  }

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
  // … et c'est à cette personne-là que l'avis de nouvelle connexion est adressé.
  const byToken = await noticesAfter(1);
  assert.equal(byToken.length, 1, 'connexion par jeton depuis un navigateur inconnu : avis');
  await jmap([['Email/set', { accountId: 'a1', destroy: byToken }, 'd']]);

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
  // L'avis de nouvelle connexion coupé dans les réglages : la connexion suivante n'en donne pas (celle d'après, avec l'avis
  // rétabli, en donne un, et un seul).
  {
    const kept = (await (await call('/api/prefs')).json()).prefs;
    assert.equal((await call('/api/prefs', { method: 'PATCH', body: JSON.stringify({ ops: [['set', 'signinAlert', 'off']] }) })).status, 200);
    assert.equal(await enter(), 200, 'connexion avec l’avis coupé');
    assert.equal((await call('/api/prefs', { method: 'PUT', body: JSON.stringify(kept) })).status, 200);
    assert.equal(await enter(), 200);
    const ids = await noticesAfter(1);
    assert.equal(ids.length, 1, 'avis coupé : rien');
    await jmap([['Email/set', { accountId: 'a1', destroy: ids }, 'd']]);
  }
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
  // La veille des failles (scripts/veille.mjs) lit bien npm audit, apk et la base de sécurité d'Alpine, et ne réclame rien
  // pour une mise à jour sans faille connue.
  {
    const v = await import('./veille.mjs');
    assert.deepEqual([v.apkCmp('1.37.0-r12', '1.37.0-r13'), v.apkCmp('3.3.2-r1', '3.3.10-r0'), v.apkCmp('1.2_rc1-r0', '1.2-r0'), v.apkCmp('1.2_p1-r0', '1.2-r5'), v.apkCmp('2.0a-r0', '2.0-r3'), v.apkCmp('8.11.1-r0', '8.11.1-r0')], [-1, -1, -1, 1, 1, 0], 'versions Alpine');
    const ups = v.apkUpdates('libcrypto3-3.3.3-r0 x86_64 {openssl} (Apache-2.0) [upgradable from: libcrypto3-3.3.2-r0]\nbusybox-1.37.0-r13 x86_64 {busybox} (GPL-2.0-only) [upgradable from: busybox-1.37.0-r12]\nzlib-1.3.1-r2 x86_64 {zlib} (Zlib) [upgradable from: zlib-1.3.1-r1]');
    const found = v.secFixes(ups, [{ packages: [{ pkg: { name: 'openssl', secfixes: { '3.3.3-r0': ['CVE-2025-0001'], '3.3.2-r0': ['CVE-2024-0002'], 0: ['CVE-2000-1'] } } }, { pkg: { name: 'busybox', secfixes: { '1.37.0-r13': ['CVE-2025-0003 ALPINE-1'] } } }] }]);
    assert.deepEqual(found.map((u) => [u.name, u.origin, u.from, u.to, u.cves.join()]), [['libcrypto3', 'openssl', '3.3.2-r0', '3.3.3-r0', 'CVE-2025-0001'], ['busybox', 'busybox', '1.37.0-r12', '1.37.0-r13', 'CVE-2025-0003'], ['zlib', 'zlib', '1.3.1-r1', '1.3.1-r2', '']], 'apk list -u et secdb');
    assert.deepEqual(v.apkUpdates('Installed:                                Available:\nlibssl3-3.3.2-r0                        < 3.3.3-r0\n').map((u) => [u.name, u.from, u.to].join()), ['libssl3,3.3.2-r0,3.3.3-r0'], 'apk version');
    const audit = v.auditFindings({ vulnerabilities: { standardwebhooks: { name: 'standardwebhooks', severity: 'moderate', via: ['@stablelib/ed25519'], effects: ['@anthropic-ai/sdk'], fixAvailable: true },
      '@stablelib/ed25519': { name: '@stablelib/ed25519', severity: 'moderate', via: [{ name: '@stablelib/ed25519', title: 'Signature malleability', url: 'https://github.com/advisories/GHSA-x3ff-w252-2g7j', severity: 'moderate', range: '<=2.0.2' }], effects: ['standardwebhooks'], fixAvailable: true } } });
    assert.deepEqual(audit.map((a) => [a.name, a.range, a.fix, a.through.join()]), [['@stablelib/ed25519', '<=2.0.2', 'npm audit fix', 'standardwebhooks']], 'npm audit');
    const node = v.nodeFix('v24.11.0', [{ version: 'v25.2.0', security: true }, { version: 'v24.12.0', security: false, date: '2026-12-01' }, { version: 'v24.11.1', security: true, date: '2026-11-20' }, { version: 'v24.11.0', security: false }]);
    assert.deepEqual(node, { current: 'v24.11.0', fixed: 'v24.11.1', date: '2026-11-20', latest: 'v24.12.0' }, 'Node.js');
    assert.equal(v.nodeFix('v24.12.0', [{ version: 'v24.12.0', security: true }]), null, 'Node.js déjà à jour');
    const r = v.report({ audit, image: { name: 'img', alpine: '3.22.2', created: '2026-12-03T10:00:00Z', node: 'v24.11.0', updates: found }, node, when: new Date('2026-12-07T06:17:00Z') });
    assert.ok(r.todo === 4 && /CVE-2025-0001/.test(r.text) && /Autres mises à jour · Other updates : zlib/.test(r.text) && /^<!-- veille: \w{16} -->/.test(r.text), 'rapport de la veille');
    assert.equal(v.report({ audit: [], image: { name: 'img', alpine: '3.22.2', node: 'v24.12.0', updates: [found[2]] }, node: null }).todo, 0, 'une mise à jour sans faille connue ne demande rien');
  }
  }
  // Gros fichiers envoyés en lien (lib/liens.js) : refus clairs, dépôt par morceaux, page publique, fichier entier ou en partie, retrait.
  {
    const s = await (await call('/api/session')).json();
    assert.deepEqual(s.fileLinks && [s.fileLinks.max, s.fileLinks.days.join(), s.fileLinks.chunk > 0], [300000, '1,7,30', true], 'la session annonce les liens');
    const make = (b) => call('/api/liens', { method: 'POST', body: JSON.stringify(b) });
    assert.equal((await make({ name: 'trop.bin', size: 300001, days: 7 })).status, 413, 'au-delà de FILE_LINKS_MAX');
    assert.equal((await make({ name: 'x.bin', size: 10, days: 3 })).status, 400, 'une durée qui n’est pas offerte');
    assert.equal((await make({ name: 'x.bin', size: 0, days: 7 })).status, 400, 'un fichier vide');
    const made = await make({ name: 'Plan <final> "v2".pdf', type: 'application/pdf', size: 250000, days: 7, zone: 'America/Toronto' });
    assert.equal(made.status, 201);
    const link = await made.json();
    assert.match(link.token, /^[A-Za-z0-9_-]{32}$/, 'un jeton de 32 caractères');
    assert.equal(link.done, false);
    assert.equal((await fetch(`${base}/f/${link.token}`)).status, 404, 'pas de page avant que le fichier soit arrivé');
    const bytes = crypto.randomBytes(250000);
    const put = (at, part) => call(`/api/liens/${link.token}?at=${at}`, { method: 'PUT', body: part, headers: { 'Content-Type': 'application/octet-stream' } });
    assert.equal((await put(5, bytes.subarray(5, 100))).status, 409, 'un morceau qui n’est pas à sa place');
    assert.equal((await put(0, bytes.subarray(0, 150000))).status, 200);
    const last = await put(150000, bytes.subarray(150000));
    assert.equal(last.status, 200);
    assert.equal((await last.json()).done, true, 'arrivé en entier');
    const pg = await fetch(`${base}/f/${link.token}`, { headers: { 'Accept-Language': 'fr-CA' } }), page = await pg.text();
    assert.equal(pg.status, 200);
    assert.match(pg.headers.get('content-security-policy'), /default-src 'none'/);
    assert.match(pg.headers.get('x-robots-tag'), /noindex/);
    assert.ok(page.includes('Plan &lt;final&gt; &quot;v2&quot;.pdf') && !page.includes('<final>'), 'le nom du fichier, échappé');
    assert.ok(page.includes(`href="/f/${link.token}/fichier"`) && /Télécharger/.test(page), 'la page mène au fichier');
    const file = await fetch(`${base}/f/${link.token}/fichier`);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('content-disposition'), 'attachment; filename="Plan <final> _v2_.pdf"; filename*=UTF-8\'\'Plan%20%3Cfinal%3E%20%22v2%22.pdf');
    assert.ok(Buffer.from(await file.arrayBuffer()).equals(bytes), 'le fichier, tel qu’envoyé');
    const tail = await fetch(`${base}/f/${link.token}/fichier`, { headers: { Range: 'bytes=249990-' } });
    assert.equal(tail.status, 206);
    assert.equal(tail.headers.get('content-range'), 'bytes 249990-249999/250000');
    assert.ok(Buffer.from(await tail.arrayBuffer()).equals(bytes.subarray(249990)), 'la fin seulement, pour reprendre un téléchargement');
    const list = await (await call('/api/liens')).json();
    assert.deepEqual([list.used, list.links.length, list.links[0].downloads], [250000, 1, 1], 'la liste : la place prise, un téléchargement compté (pas la reprise)');
    assert.equal((await fetch(`${base}/api/liens`, { headers: H })).status, 401, 'la liste, sans témoin');
    assert.equal((await call(`/api/liens/${link.token}`, { method: 'DELETE' })).status, 200);
    assert.equal((await fetch(`${base}/f/${link.token}/fichier`)).status, 404, 'retiré : le lien ne mène plus à rien');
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
