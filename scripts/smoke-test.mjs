// Test de bout en bout : faux JMAP + Harfang, puis les parcours essentiels par HTTP.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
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

try {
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

  const es = await call('/api/events');
  assert.match(es.headers.get('content-type'), /event-stream/);
  await es.body.cancel();
  // Serveur de courriel arrêté : une réponse claire, pas une « erreur interne ».
  kids[0].kill();
  await new Promise((ok) => setTimeout(ok, 400));
  const down = await call('/api/jmap', { method: 'POST', body: JSON.stringify({ using: [], methodCalls: [] }), headers: { 'Content-Type': 'application/json' } });
  assert.equal(down.status, 502);
  assert.match((await down.json()).error, /injoignable/, 'la panne du serveur de courriel est dite clairement');
  const bye = await call('/api/logout', { method: 'POST' });
  assert.equal(bye.status, 200);
  assert.equal(bye.headers.get('clear-site-data'), '"cache"', 'à la déconnexion, le navigateur oublie ce qu’il gardait');
  console.log('OK — tous les contrôles passent');
} finally {
  for (const k of kids) k.kill();
  fs.rmSync(data, { recursive: true, force: true });
}
