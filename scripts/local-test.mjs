// Essais du mode comptes locaux : compte administrateur, personnes, comptes de courriel chiffrés.
// Le compte JMAP s'appuie sur le faux serveur ; le compte IMAP est essayé si le Dovecot d'essai tourne.
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 18797, MOCK = 18798, IMAP = Number(process.env.IMAP_TEST_PORT) || 11143, BASE = `http://127.0.0.1:${PORT}`;
const reachable = (port) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-local-'));
const kids = [];
const start = (file, env) => { const k = spawn(process.execPath, [path.join(ROOT, file)], { env: { ...process.env, ...env }, stdio: ['ignore', process.env.VERBOSE ? 'inherit' : 'ignore', 'inherit'] }); kids.push(k); return k; };
const stop = () => kids.forEach((k) => k.kill());
process.on('exit', stop);
start('scripts/mock-jmap.mjs', { MOCK_PORT: String(MOCK) });
start('scripts/mock-jmap.mjs', { MOCK_PORT: '18786', MOCK_FLUX: 'retenu' }); // derrière un proxy qui retient son flux
const mockAt = (port) => start('scripts/mock-jmap.mjs', { MOCK_PORT: String(port) }); // un serveur à arrêter et relancer
// Faux service de notifications : il reçoit ce que Harfang envoie aux appareils.
const PUSH = 18799, received = [];
const http = await import('node:http');
http.createServer((req, res) => { const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => { received.push({ headers: req.headers, body: Buffer.concat(chunks) }); res.writeHead(201); res.end(); }); }).listen(PUSH, '127.0.0.1');
// Faux fournisseur OAuth : il « identifie » la personne et remet des jetons, comme Microsoft ou Google.
const OAUTH = 18796, issued = { refreshes: 0, email: 'demo@exemple.test' };
const idToken = () => 'x.' + Buffer.from(JSON.stringify({ email: issued.email, name: 'Camille Démo' })).toString('base64url') + '.x';
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/authorize') { issued.challenge = u.searchParams.get('code_challenge'); res.writeHead(302, { Location: `${u.searchParams.get('redirect_uri')}?code=code-essai&state=${u.searchParams.get('state')}` }); return res.end(); }
  const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', async () => {
    const b = new URLSearchParams(Buffer.concat(chunks).toString());
    const crypto = await import('node:crypto');
    const good = b.get('grant_type') === 'authorization_code' ? b.get('code') === 'code-essai' && crypto.createHash('sha256').update(b.get('code_verifier') || '').digest('base64url') === issued.challenge : (b.get('refresh_token') || '').startsWith('renouvellement-');
    if (b.get('grant_type') === 'refresh_token') issued.refreshes++;
    res.writeHead(good ? 200 : 400, { 'Content-Type': 'application/json' });
    // La personne permet l'agenda, pas les contacts.
    res.end(JSON.stringify(good ? { access_token: 'demo', refresh_token: 'renouvellement-' + issued.refreshes, expires_in: 3600, id_token: idToken(), scope: 'openid email agenda' } : { error: 'invalid_grant' }));
  });
}).listen(OAUTH, '127.0.0.1');
// Faux agenda du fournisseur (CalDAV) : il ne répond qu'à son jeton.
const DAVP = 18795, DAVURL = `http://127.0.0.1:${DAVP}/dav/`, davHeard = [];
http.createServer((q, s) => { const chunks = []; q.on('data', (c) => chunks.push(c)); q.on('end', () => {
  davHeard.push(q.headers.authorization || '');
  if (q.headers.authorization !== 'Bearer demo') { s.writeHead(401); return s.end(); }
  if (q.url.startsWith('/.well-known/')) { s.writeHead(404); return s.end(); }
  const body = Buffer.concat(chunks).toString(), one = (href, prop) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${prop}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const xml = (inner) => { s.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' }); s.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${inner}</d:multistatus>`); };
  if (q.method === 'REPORT') return xml('');
  if (/current-user-principal/.test(body)) return xml(one(q.url, '<d:current-user-principal><d:href>/dav/moi/</d:href></d:current-user-principal>'));
  if (/calendar-home-set/.test(body)) return xml(one('/dav/moi/', '<c:calendar-home-set><d:href>/dav/moi/cal/</d:href></c:calendar-home-set>'));
  xml(one('/dav/moi/cal/', '<d:resourcetype><d:collection/></d:resourcetype>') + one('/dav/moi/cal/perso/', '<d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Perso</d:displayname>'));
}); }).listen(DAVP, '127.0.0.1');
// Faux modèle de langue pour l'assistant (l'API « chat completions ») : il redit l'objet qu'on lui donne.
const IAP = 18789, iaHeard = [];
http.createServer((q, s) => { const chunks = []; q.on('data', (c) => chunks.push(c)); q.on('end', () => {
  const b = JSON.parse(Buffer.concat(chunks).toString() || '{}'), said = b.messages?.[1]?.content || '';
  iaHeard.push({ url: q.url, model: b.model });
  s.writeHead(200, { 'Content-Type': 'text/event-stream' });
  s.end(`data: ${JSON.stringify({ choices: [{ delta: { content: '- ' + (/^Subject: (.*)$/m.exec(said)?.[1] || '?') } }] })}\n\ndata: [DONE]\n\n`);
}); }).listen(IAP, '127.0.0.1');
start('server.js', { PORT: String(PORT), DATA_DIR: data, JMAP_URL: '', IMAP_HOST: '', LOG_LEVEL: 'error', SETUP_CODE: 'code-essai', PUSH_TEST_ENDPOINT: `http://127.0.0.1:${PUSH}/`, MORNING_TICK_TEST: '1000', FLUX_TEST_MS: '700', WATCH_DOWN_TEST_MS: '1500',
  ASSISTANT_URL: `http://127.0.0.1:${IAP}/v1`, ASSISTANT_MODEL: 'essai-local',
  PUBLIC_URL: BASE, OAUTH_TEST_AUTH: `http://127.0.0.1:${OAUTH}/authorize`, OAUTH_TEST_TOKEN: `http://127.0.0.1:${OAUTH}/token`, OAUTH_TEST_IMAP_PORT: String(IMAP), OAUTH_TEST_SMTP_PORT: '11025', OAUTH_TEST_DAV: DAVURL });
for (let i = 0; i < 60 && !(await reachable(PORT) && await reachable(MOCK)); i++) await new Promise((r) => setTimeout(r, 100));
const withImap = await reachable(IMAP);
if (withImap) await (await import('./dev/seed-imap.mjs')).seed();

let failed = 0, passed = 0;
const ok = (cond, label, extra = '') => { if (cond) { passed++; if (process.env.VERBOSE) console.log('  ok  ' + label); } else { failed++; console.error('ÉCHEC ' + label, extra); } };
const client = () => {
  const jar = new Map(); // comme un navigateur : un témoin par nom
  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(BASE + p, { method, headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    for (const set of r.headers.getSetCookie()) { const [pair] = set.split(';'), at = pair.indexOf('='); jar.set(pair.slice(0, at), pair.slice(at + 1)); }
    cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    return [r.status, await r.json().catch(() => null)];
  };
  call.raw = (p, headers = {}) => fetch(BASE + p, { headers: { 'X-Harfang': '1', Cookie: cookie, ...headers } });
  call.cookie = () => cookie;
  return call;
};
// Un appareil abonné aux notifications, avec de vraies clés : il déchiffre ce qu'il reçoit (RFC 8291).
const pushDevice = async (name) => {
  const nodeCrypto = await import('node:crypto'), ec = nodeCrypto.createECDH('prime256v1'), auth = nodeCrypto.randomBytes(16);
  ec.generateKeys();
  const read = (x) => {
    const b = x.body, salt = b.subarray(0, 16), idlen = b[20], as = b.subarray(21, 21 + idlen), ct = b.subarray(21 + idlen);
    const hk = (sl, ikm, info, n) => Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, sl, info, n));
    const ikm = hk(auth, ec.computeSecret(as), Buffer.concat([Buffer.from('WebPush: info\0'), ec.getPublicKey(), as]), 32);
    const d = nodeCrypto.createDecipheriv('aes-128-gcm', hk(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hk(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12));
    d.setAuthTag(ct.subarray(ct.length - 16));
    const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
    return JSON.parse(plain.subarray(0, plain.length - 1).toString());
  };
  return { sub: { endpoint: `http://127.0.0.1:${PUSH}/${name}`, keys: { p256dh: ec.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } }, read };
};

try {
  const admin = client(), anna = client(), nobody = client();
  let [st, r] = await admin('GET', '/api/about');
  ok(r.mode === 'local' && r.setup === true && !r.setupCode, 'premier lancement : installation proposée', JSON.stringify(r));
  // Depuis Internet (ici, derrière un mandataire local qui le dit), le code d'installation est demandé.
  const far = { 'X-Harfang': '1', 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.9' }, farSetup = (body) => fetch(BASE + '/api/setup', { method: 'POST', headers: far, body: JSON.stringify(body) });
  ok((await (await fetch(BASE + '/api/about', { headers: far })).json()).setupCode === true, 'premier lancement depuis Internet : le code est annoncé');
  ok((await farSetup({ username: 'intrus', password: 'un-autre-mot-de-passe' })).status === 403 && (await farSetup({ username: 'intrus', password: 'un-autre-mot-de-passe', code: 'mauvais' })).status === 403,
    'premier lancement depuis Internet : sans le bon code, refusé');
  [st] = await admin('POST', '/api/setup', { username: 'camille', password: 'court' });
  ok(st === 400, 'mot de passe trop court refusé', st);
  [st] = await admin('POST', '/api/setup', { username: 'camille', display: 'Camille', password: 'un-bon-mot-de-passe' });
  ok(st === 200, 'compte administrateur créé', st);
  [st] = await nobody('POST', '/api/setup', { username: 'intrus', password: 'un-autre-mot-de-passe' });
  ok(st === 409, 'une seconde installation est refusée', st);
  [st, r] = await admin('GET', '/api/session');
  ok(r.user.role === 'admin' && r.accounts.length === 0, 'session administrateur', JSON.stringify(r));
  ok((await nobody('GET', '/api/session'))[0] === 401, 'sans connexion : refusé');
  // Un onglet resté ouvert pour quelqu'un d'autre, dans le même navigateur : refusé, sans fermer la session en cours.
  const mine = await admin.raw('/api/session', { 'X-Harfang-Qui': r.user.id }), theirs = await admin.raw('/api/prefs', { 'X-Harfang-Qui': 'quelqu-un-d-autre' });
  ok(mine.status === 200 && theirs.status === 412 && !theirs.headers.get('set-cookie') && (await admin('GET', '/api/session'))[0] === 200, 'l’onglet d’une autre personne est refusé', [mine.status, theirs.status]);
  ok((await nobody('POST', '/api/login', { username: 'camille', password: 'mauvais-mot-de-passe' }))[0] === 401, 'mauvais mot de passe Harfang refusé');

  // Comptes de courriel
  [st, r] = await admin('POST', '/api/accounts', { kind: 'jmap', title: 'Maison', color: 'gold', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'mauvais' });
  ok(st === 422, 'compte de courriel aux identifiants refusés : non enregistré', st);
  [st, r] = await admin('POST', '/api/accounts', { kind: 'jmap', title: 'Maison', color: 'gold', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'demo' });
  const jm = r?.account;
  ok(st === 201 && jm.title === 'Maison' && jm.color === 'gold' && !('config' in jm) && !JSON.stringify(r).includes('demo"') , 'compte JMAP ajouté, avec titre et pastille', JSON.stringify(r));
  [st, r] = await admin('GET', `/api/a/${jm.id}/session`);
  ok(st === 200 && r.accountId === 'a1', 'session du compte JMAP', JSON.stringify(r));
  {
    const asked = await fetch(BASE + '/api/assistant', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', Cookie: admin.cookie() },
      body: JSON.stringify({ kind: 'summary', lang: 'fr', subject: 'Souper', items: [{ from: 'Léa', date: 'jeudi', text: 'On se voit jeudi ?' }] }) });
    const out = await asked.text(), nobodyAsks = (await fetch(BASE + '/api/assistant', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: '{}' })).status;
    ok(r?.assistant?.model === 'essai-local' && r.assistant.where === 'local' && r.assistant.max === 24000 && asked.status === 200 && out === '{"t":"- Souper"}\n{"done":true}\n'
      && iaHeard.length === 1 && iaHeard[0].url === '/v1/chat/completions' && nobodyAsks === 401,
      'comptes locaux : l’assistant, dit dans la session du compte, répond à la personne connectée, à elle seule', { session: r?.assistant, status: asked.status, out, iaHeard, nobodyAsks });
  }
  { // Les gros fichiers en lien, en comptes locaux : à la personne connectée ; la session du compte les annonce.
    const made = await admin('POST', '/api/liens', { name: 'grand.zip', size: 5, days: 1 }), token = made[1]?.token;
    const put = await fetch(`${BASE}/api/liens/${token}?at=0`, { method: 'PUT', headers: { 'X-Harfang': '1', 'Content-Type': 'application/octet-stream', Cookie: admin.cookie() }, body: 'abcde' });
    const got = await (await fetch(`${BASE}/f/${token}/fichier`)).text(), list = await admin('GET', '/api/liens');
    const strangers = [(await nobody('GET', '/api/liens'))[0], (await nobody('POST', '/api/liens', { name: 'x', size: 1, days: 1 }))[0]];
    ok(r?.fileLinks?.days?.join() === '1,7,30' && made[0] === 201 && put.status === 200 && got === 'abcde' && list[1]?.links?.[0]?.token === token && strangers.join() === '401,401',
      'comptes locaux : un fichier en lien, à la personne connectée ; la session du compte l’annonce', { session: r?.fileLinks, made, put: put.status, got, strangers });
  }
  [st, r] = await admin('POST', `/api/a/${jm.id}/jmap`, { using: [], methodCalls: [['Mailbox/get', { accountId: 'a1' }, 'm']] });
  ok(st === 200 && r.methodResponses[0][1].list.length > 3, 'courriel lu par le compte JMAP');
  // Hors ligne, d'un compte à l'autre, agendas abonnés, demandes numérotées.
  {
    const post = async (p, body, headers = {}) => { const q = await fetch(BASE + p, { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', Cookie: admin.cookie(), ...headers }, body: JSON.stringify(body) }); return [q.status, await q.json()]; };
    [st, r] = await admin('GET', `/api/a/${jm.id}/session`);
    const { build } = (await admin('GET', '/api/about'))[1], files = await (await fetch(`${BASE}/v/${build}/tout.json`)).json();
    ok(r.offline === true && r.feeds === true && files.includes('app.js') && files.includes('horsligne.js') && files.includes('app.css') && !files.includes('sw.js') && !files.some((f) => /\.html$/.test(f)), 'la session dit ce que l’appareil peut garder ; la liste des fichiers de l’interface, pour s’ouvrir sans réseau', JSON.stringify(files.slice(0, 6)));
    [st, r] = await admin('POST', '/api/accounts', { kind: 'jmap', title: 'Bureau', color: 'teal', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'demo' });
    const jm2 = r.account, inbox = (await admin('POST', `/api/a/${jm.id}/jmap`, { using: [], methodCalls: [['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-inbox' }, limit: 1 }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['messageId', 'receivedAt'] }, 'e']] }))[1].methodResponses[1][1].list[0];
    const ask = { from: jm.id, to: jm2.id, ids: [inbox.id], mailbox: 'm-archive', move: false }, key = { 'X-Harfang-Fois': 'passage-essai-0123456789' };
    const [x, y] = await Promise.all([post('/api/transfer', ask, key), post('/api/transfer', ask, key)]);
    const copies = (await admin('POST', `/api/a/${jm2.id}/jmap`, { using: [], methodCalls: [['Email/query', { accountId: 'a1', filter: { operator: 'AND', conditions: [{ inMailbox: 'm-archive' }, { header: ['Message-ID', `<${inbox.messageId[0]}>`] }] } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['receivedAt'] }, 'e']] }))[1].methodResponses[1][1].list;
    ok(x[0] === 200 && JSON.stringify(x[1]) === JSON.stringify(y[1]) && Object.keys(x[1].done).length === 1 && copies.length === 1 && copies[0].receivedAt === inbox.receivedAt, 'un message passe d’un compte à l’autre, avec sa date ; la même demande refaite ne le copie pas deux fois', JSON.stringify([x, copies]));
    ok((await post('/api/transfer', { ...ask, to: jm.id }))[0] === 400 && (await post('/api/transfer', { ...ask, ids: Array(26).fill(inbox.id) }))[0] === 400, '… vers le même compte, ou trop d’un coup : refusé');
    [st, r] = await admin('POST', '/api/feeds', { url: `http://127.0.0.1:${PORT}/rien.ics` });
    ok(st === 422 && /propre réseau/.test(r.error) && (await admin('GET', '/api/feeds'))[1].feeds.length === 0, 'agenda abonné : une adresse du réseau de la maison est refusée', JSON.stringify(r));
    // L'adresse secrète d'un Google Agenda collée dans le champ CalDAV d'un compte : refusée là (le mot de passe ne lui est pas présenté) ;
    // laissée là par une version précédente, elle devient un agenda abonné au retour de la personne, sans être lue tout de suite.
    const secretIcs = 'https://calendar.google.com/calendar/ical/x%40exemple.test/private-0123456789abcdef/basic.ics';
    [st, r] = await admin('POST', '/api/accounts', { kind: 'imap', title: 'Gmail', imapHost: '127.0.0.1', username: 'x@exemple.test', password: 'x', calUrl: secretIcs });
    ok(st === 422 && /agenda publié/.test(r.error), 'compte : une adresse d’agenda publié (.ics) n’est pas prise pour un serveur CalDAV', JSON.stringify(r));
    const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(path.join(data, 'harfang.db')), owner = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get().id;
    db.prepare("INSERT INTO accounts (id, user_id, title, color, kind, config, secret, position, created) VALUES ('ancien-gmail', ?, 'Gmail', 'teal', 'imap', ?, x'00', 9, ?)")
      .run(owner, JSON.stringify({ imapHost: '127.0.0.1', imapPort: 993, imapSecurity: '', smtpHost: '127.0.0.1', smtpPort: 587, smtpSecurity: '', username: 'x@exemple.test', name: '', email: '', cardUrl: '', calUrl: secretIcs }), Date.now());
    db.close();
    const after = (await admin('GET', '/api/session'))[1].accounts.find((a) => a.id === 'ancien-gmail'), adopted = (await admin('GET', '/api/feeds'))[1].feeds.find((f) => f.url === secretIcs);
    ok(after?.calUrl === '' && adopted && !adopted.at && !adopted.error, '… laissée là par une version précédente, elle devient un agenda abonné, lu à la visite suivante de l’agenda', JSON.stringify([after, adopted]));
    await admin('DELETE', '/api/accounts/ancien-gmail');
    if (adopted) await admin('DELETE', `/api/feeds/${adopted.id}`);
    // Les images des courriels, par le serveur : offertes, jamais vers le réseau de la maison, jamais sans connexion.
    const img = '/api/img?u=' + encodeURIComponent(`http://127.0.0.1:${PORT}/healthz`), near = await admin.raw(img), stranger = await fetch(BASE + img);
    ok((await admin('GET', `/api/a/${jm.id}/session`))[1].relay === true && near.status === 403 && near.headers.get('x-content-type-options') === 'nosniff' && stranger.status === 401,
      'images par le serveur : offertes ; une adresse de la maison refusée ; sans connexion, rien', [near.status, stranger.status]);
    // Les logos des expéditeurs vérifiés : la session les annonce, et leur adresse mène bien au serveur de logos (un domaine
    // impossible : refusé de lui-même, sans rien demander aux DNS).
    const logo = await admin.raw('/api/bimi?d=' + encodeURIComponent('pas un domaine'));
    ok((await admin('GET', `/api/a/${jm.id}/session`))[1].bimi === true && logo.status === 404 && /max-age=21600/.test(logo.headers.get('cache-control') || ''),
      'logos des expéditeurs vérifiés : offerts, et servis aussi avec les comptes locaux', [logo.status, logo.headers.get('cache-control')]);
    await admin('DELETE', `/api/accounts/${jm2.id}`);
  }
  let im = null;
  if (withImap) {
    [st, r] = await admin('POST', '/api/accounts', { kind: 'imap', title: 'Perso', color: 'coral', imapHost: '127.0.0.1', imapPort: IMAP, imapSecurity: 'none', smtpPort: 11025, smtpSecurity: 'none', username: 'demo@exemple.test', password: 'demo', name: 'Camille Démo' });
    im = r?.account;
    ok(st === 201 && im.kind === 'imap', 'compte IMAP ajouté', JSON.stringify(r));
    [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Mailbox/get', {}, 'm'], ['Identity/get', {}, 'i']] });
    ok(st === 200 && r.methodResponses[0][1].list.some((b) => b.role === 'inbox') && r.methodResponses[1][1].list[0].name === 'Camille Démo', 'courriel lu par le compte IMAP, nom d’envoi repris', JSON.stringify(r).slice(0, 200));
  } else console.log('  (Dovecot d’essai absent : compte IMAP non essayé)');
  // Connexion OAuth : aller chez le fournisseur, revenir avec un code, obtenir un compte sans mot de passe
  if (withImap) {
    [st, r] = await admin('GET', '/api/session');
    ok(r.oauth.some((o) => o.id === 'essai'), 'fournisseur OAuth proposé');
    [st, r] = await admin('POST', '/api/oauth/start', { provider: 'essai', title: 'Boîte OAuth', color: 'purple' });
    const go = await fetch(r.url, { redirect: 'manual' });
    const back = await fetch(go.headers.get('location'), { redirect: 'manual' });
    const q = new URL(back.headers.get('location'), BASE).searchParams;
    ok(back.status === 302 && q.get('oauth_code') === 'code-essai' && q.get('oauth_state'), 'retour du fournisseur renvoyé à l’interface', back.headers.get('location'));
    ok((await anna('POST', '/api/oauth/finish', { state: q.get('oauth_state'), code: q.get('oauth_code') }))[0] !== 201, 'le code d’une autre personne est refusé');
    [st, r] = await admin('POST', '/api/oauth/start', { provider: 'essai', title: 'Boîte OAuth', color: 'purple' });
    const q2 = new URL((await fetch((await fetch(r.url, { redirect: 'manual' })).headers.get('location'), { redirect: 'manual' })).headers.get('location'), BASE).searchParams;
    [st, r] = await admin('POST', '/api/oauth/finish', { state: q2.get('oauth_state'), code: q2.get('oauth_code') });
    const oa = r?.account;
    ok(st === 201 && oa.oauth === 'essai' && oa.username === 'demo@exemple.test' && oa.title === 'Boîte OAuth', 'compte ajouté par OAuth, adresse tirée du fournisseur', JSON.stringify(r));
    [st, r] = await admin('POST', `/api/a/${oa.id}/jmap`, { methodCalls: [['Mailbox/get', {}, 'm']] });
    ok(st === 200 && r.methodResponses[0][1].list.some((b) => b.role === 'inbox'), 'courriel lu avec le jeton du fournisseur');
    ok((await admin('POST', '/api/oauth/finish', { state: q2.get('oauth_state'), code: q2.get('oauth_code') }))[0] === 400, 'un retour déjà utilisé ne sert pas deux fois');
    // L'agenda permis est relié (pas les contacts, refusés) et se lit avec le jeton du fournisseur.
    [st, r] = await admin('GET', `/api/a/${oa.id}/session`);
    const caps = r?.caps || [];
    ok(oa.calUrl === DAVURL && oa.cardUrl === '' && caps.some((c) => /calendars$/.test(c)), 'l’agenda permis est relié au compte, pas les contacts refusés', [oa.calUrl, oa.cardUrl, caps]);
    [st, r] = await admin('POST', `/api/a/${oa.id}/jmap`, { methodCalls: [['Calendar/get', {}, 'c']] });
    ok(st === 200 && r.methodResponses[0][1].list?.[0]?.name === 'Perso' && davHeard.length > 1 && davHeard.every((h) => h === 'Bearer demo'), 'agenda lu avec le jeton du fournisseur, jamais un mot de passe', [JSON.stringify(r).slice(0, 200), davHeard]);
    // Se reconnecter : le même compte, ses réglages gardés ; un autre compte chez le fournisseur est refusé.
    const viaProvider = async (u) => new URL((await fetch((await fetch(u, { redirect: 'manual' })).headers.get('location'), { redirect: 'manual' })).headers.get('location'), BASE).searchParams;
    const before = (await admin('GET', '/api/session'))[1].accounts.length;
    ok((await admin('POST', '/api/oauth/start', { provider: 'essai', account: 'nimporte' }))[0] === 404, 'se reconnecter : un compte inconnu est refusé');
    [st, r] = await admin('POST', '/api/oauth/start', { provider: 'essai', account: oa.id });
    const hint = new URL(r.url).searchParams.get('login_hint'), q3 = await viaProvider(r.url);
    [st, r] = await admin('POST', '/api/oauth/finish', { state: q3.get('oauth_state'), code: q3.get('oauth_code') });
    const after = (await admin('GET', '/api/session'))[1].accounts;
    ok(st === 200 && r.again && r.account.id === oa.id && hint === 'demo@exemple.test' && after.length === before && after.find((a) => a.id === oa.id)?.title === 'Boîte OAuth', 'se reconnecter garde le compte et ses réglages', [st, JSON.stringify(r).slice(0, 160), hint]);
    issued.email = 'autre@exemple.test';
    [st, r] = await admin('POST', '/api/oauth/start', { provider: 'essai', account: oa.id });
    const q4 = await viaProvider(r.url);
    [st, r] = await admin('POST', '/api/oauth/finish', { state: q4.get('oauth_state'), code: q4.get('oauth_code') });
    issued.email = 'demo@exemple.test';
    ok(st === 409 && /pas le même compte/.test(r.error), 'se reconnecter avec un autre compte du fournisseur est refusé', [st, r]);
    await admin('DELETE', `/api/accounts/${oa.id}`);
  }

  // Notifications application fermée : un appareil s'abonne, le compte IMAP passe à l'écoute, un courriel arrive
  if (im) {
    const nodeCrypto = await import('node:crypto');
    const ua = nodeCrypto.createECDH('prime256v1'); ua.generateKeys();
    const authSecret = nodeCrypto.randomBytes(16);
    const sub = { endpoint: `http://127.0.0.1:${PUSH}/appareil-1`, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url') } };
    ok((await admin('POST', '/api/push/subscribe', { ...sub, endpoint: 'https://exemple.test/x' }))[0] === 400, 'abonnement vers une adresse quelconque refusé');
    ok((await admin('POST', '/api/push/subscribe', sub))[0] === 200, 'appareil abonné');
    [st, r] = await admin('PATCH', `/api/accounts/${im.id}`, { watch: true });
    ok(st === 200 && r.account.watch === true, 'compte IMAP mis à l’écoute', JSON.stringify(r));
    await new Promise((res) => setTimeout(res, 3500));
    const { ImapFlow } = await import('imapflow');
    const c = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
    await c.connect(); await c.append('INBOX', 'From: Maude <maude@exemple.test>\r\nSubject: Arrive pendant votre absence\r\nMessage-ID: <push1@exemple.test>\r\n\r\nBonjour\r\n'); await c.logout();
    for (let i = 0; i < 80 && !received.length; i++) await new Promise((res) => setTimeout(res, 100));
    const got = received[0];
    ok(got && /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{80,}$/.test(got.headers.authorization) && got.headers['content-encoding'] === 'aes128gcm', 'notification envoyée, signée', got ? got.headers.authorization.slice(0, 20) : 'rien reçu');
    // L'appareil déchiffre : c'est la preuve que seul lui peut lire le contenu (RFC 8291).
    const opened = (x) => {
      const b = x.body, salt = b.subarray(0, 16), idlen = b[20], as = b.subarray(21, 21 + idlen), ct = b.subarray(21 + idlen);
      const hk = (sl, ikm, info, n) => Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, sl, info, n));
      const ikm = hk(authSecret, ua.computeSecret(as), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), as]), 32);
      const d = nodeCrypto.createDecipheriv('aes-128-gcm', hk(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hk(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12));
      d.setAuthTag(ct.subarray(ct.length - 16));
      const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
      return JSON.parse(plain.subarray(0, plain.length - 1).toString());
    };
    if (got) {
      const msg = opened(got);
      ok(msg.harfang === 2 && msg.title === 'Maude (Perso)' && msg.body === 'Arrive pendant votre absence' && msg.account === im.id && msg.email && msg.unread > 0 && msg.keep.length > 0 && msg.lang === 'fr', 'contenu déchiffré par l’appareil : expéditeur (compte), objet, message à ouvrir', JSON.stringify(msg));
    }
    // Ce que l'appareil accepte de lire, et dans quelle langue
    const arrive = async (list) => { const x = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false }); await x.connect(); for (const [subject, text] of list) await x.append('INBOX', `From: Maude <maude@exemple.test>\r\nSubject: ${subject}\r\nMessage-ID: <${subject.replace(/\W/g, '')}@exemple.test>\r\n\r\n${text}\r\n`); await x.logout(); };
    const told = async (n) => { for (let i = 0; i < 100 && received.length < n; i++) await new Promise((res) => setTimeout(res, 100)); await new Promise((res) => setTimeout(res, 800)); const all = received.map(opened); received.length = 0; return all; };
    const choose = (more) => admin('POST', '/api/push/subscribe', { ...sub, ...more });
    received.length = 0;
    await choose({ detail: 'text', lang: 'en' }); await arrive([['Premier', 'Bonjour,\r\n\r\nDeux lignes.'], ['Second', 'x']]);
    let got2 = await told(2);
    ok(got2.length === 2 && got2[0].title === 'Maude (Perso)' && got2[0].body === 'Premier\nBonjour,\nDeux lignes.' && got2[1].body === 'Second\nx' && got2[0].tag !== got2[1].tag, 'deux arrivées à la fois : deux notifications, avec le message si on l’a voulu', JSON.stringify(got2));
    await choose({ detail: 'none', lang: 'en' }); await arrive([['Discret', 'secret']]);
    got2 = await told(1);
    ok(got2.length === 1 && got2[0].title === 'New email (Perso)' && got2[0].body === '' && !/Discret|secret|Maude/.test(JSON.stringify(got2)), '… et rien du message, pas même à l’envoi, si on ne veut aucun détail', JSON.stringify(got2));
    await choose({ detail: 'subject', lang: 'fr' }); await arrive([['Votre code de connexion', 'Bonjour,\r\n\r\nEntrez ce code pour vous connecter :\r\n\r\n482913\r\n\r\nIl expire dans 10 minutes.']]);
    got2 = await told(1);
    ok(got2.length === 1 && got2[0].code === '482913' && /^Code\s: 482913\nVotre code de connexion$/.test(got2[0].body), 'un code à usage unique : dit en premier, et de quoi le copier', JSON.stringify(got2));
    await choose({ detail: 'sender' }); await arrive([['Votre code de connexion', 'Entrez ce code pour vous connecter : 482913']]);
    got2 = await told(1);
    ok(got2.length === 1 && !got2[0].code && !/482913/.test(JSON.stringify(got2)), '… mais rien de lui à un appareil qui ne montre que l’expéditeur', JSON.stringify(got2));
    await choose({ detail: 'n’importe quoi' }); await arrive(Array.from({ length: 7 }, (_, i) => ['Rafale ' + i, 'x']));
    got2 = await told(5);
    ok(got2.length === 5 && got2[0].title === '3 autres nouveaux courriels (Perso)' && got2.slice(1).map((x) => x.body).join() === 'Rafale 3,Rafale 4,Rafale 5,Rafale 6', 'sept d’un coup : les quatre derniers, et combien d’autres', JSON.stringify(got2.map((x) => [x.title, x.body])));
    await choose({ detail: 'text' }); await arrive([['Très long'.normalize('NFD').replace(/[^\x20-\x7e]/g, ''), '漢字'.repeat(3000)]]);
    ok(received.length === 0 && (await told(1)).length === 1, 'un très long message tient quand même dans une notification');
    // Quand, de qui et de quels dossiers : c'est l'appareil qui choisit.
    const put = async (box, subject, from = 'Maude <maude@exemple.test>') => { const x = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false }); await x.connect(); await x.mailboxCreate(box).catch(() => {}); await x.append(box, `From: ${from}\r\nSubject: ${subject}\r\nMessage-ID: <${nodeCrypto.randomUUID()}@x>\r\n\r\nx\r\n`); await x.logout(); };
    const heard = async (ms = 4000) => { await new Promise((res) => setTimeout(res, ms)); const all = received.map(opened).map((x) => x.body); received.length = 0; return all.join(); };
    received.length = 0;
    await choose({ rules: { zone: 'UTC', people: 'list', list: ['PAUL@x.test', '@ecole.test'] } });
    await put('INBOX', 'De Maude'); await put('INBOX', 'De Paul', 'Paul <paul@x.test>'); await put('INBOX', 'De lecole', 'Secretariat <info@ecole.test>');
    let what = await heard();
    ok(what.split(',').sort().join() === 'De Paul,De lecole', 'notifications de certaines personnes seulement', what);
    await choose({ rules: { zone: 'UTC', boxes: { [im.id]: [Buffer.from('Choisi').toString('base64url')] } } });
    await put('Choisi', 'Avant de choisir'); await put('INBOX', 'Declenche'); await heard();
    await put('Choisi', 'Dans le dossier choisi'); await put('INBOX', 'Dans la boite de reception');
    what = await heard();
    ok(what === 'Dans le dossier choisi', '… de certains dossiers seulement', what);
    const hhmm = (ms) => new Date(Date.now() + ms).toISOString().slice(11, 16);
    await choose({ rules: { zone: 'UTC', quiet: { from: hhmm(-3600e3), to: hhmm(3600e3) } } });
    await put('INBOX', 'En pleine nuit');
    what = await heard();
    ok(what === '', '… et pas pendant les heures calmes', what);
    await choose({ rules: { zone: 'nulle part', quiet: { from: '99:00', to: 5 }, people: 'x', list: 'x', boxes: { '../x': ['y'] } } });
    await put('INBOX', 'Choix mal formes');
    what = await heard();
    ok(what === 'Choix mal formes', '… des choix mal formés ne valent rien', what);
    await choose({});
    ok((await admin('POST', '/api/push/status', { endpoint: sub.endpoint }))[1].watched === 1, 'état : un compte à l’écoute');
    // Une conversation ignorée depuis un appareil : Harfang fermé, sa suite n'est pas annoncée et va aux éléments supprimés.
    {
      const acct = (await admin('GET', `/api/a/${im.id}/session`))[1].accountId;
      [st] = await admin('PATCH', `/api/a/${im.id}/prefs`, { ops: [['set', 'ignored', [{ a: `/api/a/${encodeURIComponent(im.id)}|${acct}`, t: [], m: ['bavard-1@exemple.test'], s: 'Fil bavard', at: Date.now() }]]] });
      received.length = 0;
      const x = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
      await x.connect();
      await x.append('INBOX', 'From: Maude <maude@exemple.test>\r\nSubject: Re: Fil bavard\r\nMessage-ID: <bavard-2@exemple.test>\r\nIn-Reply-To: <bavard-1@exemple.test>\r\nReferences: <bavard-1@exemple.test>\r\n\r\nEncore\r\n');
      await x.append('INBOX', 'From: Maude <maude@exemple.test>\r\nSubject: Autre chose\r\nMessage-ID: <autre-chose@exemple.test>\r\n\r\nx\r\n');
      await x.logout();
      const said = await heard();
      const boxes = (await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Mailbox/get', {}, 'm']] }))[1].methodResponses[0][1].list;
      const ids = async (role) => (await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Email/query', { filter: { inMailbox: boxes.find((b) => b.role === role).id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 30 }, 'q'],
        ['Email/get', { '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['messageId'] }, 'e']] }))[1].methodResponses[1][1].list.flatMap((m) => m.messageId || []);
      const [inTrash, inInbox] = [await ids('trash'), await ids('inbox')];
      ok(st === 200 && said === 'Autre chose' && inTrash.includes('bavard-2@exemple.test') && !inInbox.includes('bavard-2@exemple.test') && inInbox.includes('autre-chose@exemple.test'),
        'conversation ignorée, Harfang fermé : sa suite n’est pas annoncée et va aux éléments supprimés ; le reste, si', JSON.stringify({ st, said, trash: inTrash.includes('bavard-2@exemple.test') }));
    }
    // Nouveaux expéditeurs à trier, Harfang fermé : le message de quelqu'un de nouveau va « À trier », sans être annoncé ; celui de
    // quelqu'un qui a déjà écrit l'est.
    {
      const call = async (calls) => (await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: calls }))[1].methodResponses;
      const box = (await call([['Mailbox/set', { create: { n: { name: 'À trier', parentId: null } } }, 's']]))[0][1].created?.n?.id;
      [st] = await admin('PATCH', `/api/a/${im.id}/prefs`, { ops: [['set', 'screen', 'on'], ['set', 'screenSince', new Date(Date.now() - 1500).toISOString()], ['set', 'screenBox', box]] });
      received.length = 0;
      const x = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
      await x.connect();
      await x.append('INBOX', 'From: Quelqu’un <nouveau@ailleurs.test>\r\nSubject: Premier contact\r\nMessage-ID: <premier-contact@ailleurs.test>\r\n\r\nBonjour\r\n');
      await x.append('INBOX', 'From: Maude <maude@exemple.test>\r\nSubject: Toujours la\r\nMessage-ID: <toujours-la@exemple.test>\r\n\r\nx\r\n');
      await x.logout();
      const said = await heard(9000);
      const ids = async (id) => (await call([['Email/query', { filter: { inMailbox: id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 30 }, 'q'],
        ['Email/get', { '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['messageId'] }, 'e']]))[1][1].list.flatMap((m) => m.messageId || []);
      const boxes = (await call([['Mailbox/get', {}, 'm']]))[0][1].list, inHeld = box ? await ids(box) : [], inInbox = await ids(boxes.find((b) => b.role === 'inbox').id);
      ok(st === 200 && !!box && said === 'Toujours la' && inHeld.includes('premier-contact@ailleurs.test') && !inInbox.includes('premier-contact@ailleurs.test') && inInbox.includes('toujours-la@exemple.test'),
        'nouveaux expéditeurs à trier, Harfang fermé : le premier message de quelqu’un de nouveau va « À trier » sans être annoncé ; celui de quelqu’un qui a déjà écrit est annoncé', JSON.stringify({ st, box, said, inHeld }));
      await admin('PATCH', `/api/a/${im.id}/prefs`, { ops: [['set', 'screen', 'off']] });
    }
    received.length = 0;
    [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Mailbox/get', {}, 'm']] });
    const inb = r.methodResponses[0][1].list.find((b) => b.role === 'inbox').id;
    [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: inb }, { notKeyword: '$seen' }] }, sort: [{ property: 'receivedAt', isAscending: false }] }, 'q']] });
    const unseen = r.methodResponses[0][1].ids;
    await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Email/set', { update: { [unseen[0]]: { 'keywords/$seen': true } } }, 's']] });
    await new Promise((res) => setTimeout(res, 3500));
    ok(unseen.length > 1 && received.length === 0, 'lire le dernier message n’annonce pas le précédent comme nouveau', `non lus=${unseen.length} envois=${received.length}`);
    [st, r] = await admin('PATCH', `/api/accounts/${im.id}`, { watch: false });
    ok(st === 200 && r.account.watch === false, 'écoute retirée');
    // Message reporté dont l'heure est passée : un compte à l'écoute le ramène dans la boîte de réception
    const c2 = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
    await c2.connect(); await c2.mailboxCreate('Reportés').catch(() => {});
    await c2.append('Reportés', 'From: Banque <banque@exemple.test>\r\nSubject: Payer la facture\r\nMessage-ID: <report1@exemple.test>\r\n\r\nRappel\r\n', ['\\Seen', 'harfang-snooze-' + (Math.floor(Date.now() / 1000) - 60)]);
    await c2.logout();
    received.length = 0;
    await admin('PATCH', `/api/accounts/${im.id}`, { watch: true });
    let back = null;
    for (let i = 0; i < 60 && !back; i++) {
      await new Promise((res) => setTimeout(res, 250));
      [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Mailbox/get', {}, 'm']] });
      const inboxId = r.methodResponses[0][1].list.find((b) => b.role === 'inbox').id;
      [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: inboxId }, { subject: 'Payer la facture' }] } }, 'q'], ['Email/get', { '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['keywords', 'subject'] }, 'e']] });
      back = r.methodResponses[1][1].list[0] || null;
    }
    ok(back && !back.keywords.$seen && back.keywords['harfang-back'], 'message reporté revenu dans la boîte de réception, non lu, et marqué « de retour »', JSON.stringify(back));
    for (let i = 0; i < 30 && !received.length; i++) await new Promise((res) => setTimeout(res, 100));
    const bell = received.length ? opened(received[0]) : {};
    ok(received.length === 1 && bell.title === 'Banque (Perso)' && /^Rappel\s: Payer la facture$/.test(bell.body) && bell.email, 'rappel envoyé à l’appareil, une seule fois', JSON.stringify(bell));
    await admin('PATCH', `/api/accounts/${im.id}`, { watch: false });
    // « Me rappeler si personne ne répond » : l'heure passée, c'est annoncé ; une réponse arrivée, on n'en dit rien.
    const c3 = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
    await c3.connect();
    const outbox = (await c3.list()).find((b) => b.specialUse === '\\Sent')?.path || 'Sent', past = Math.floor(Date.now() / 1000) - 60, then = new Date(Date.now() - 3 * 86400e3);
    const wrote = (subject, mid, to) => c3.append(outbox, `From: Camille <demo@exemple.test>\r\nTo: ${to}\r\nSubject: ${subject}\r\nMessage-ID: <${mid}>\r\nDate: ${then.toUTCString().replace('GMT', '+0000')}\r\n\r\nBonjour\r\n`, ['\\Seen', 'harfang-relance', 'harfang-relance-' + past], then);
    await wrote('Devis sans nouvelle', 'relance1@exemple.test', 'Lea Fortin <lea@exemple.test>'); await wrote('Devis avec nouvelle', 'relance2@exemple.test', 'Max <max@exemple.test>');
    await c3.append('INBOX', 'From: Max <max@exemple.test>\r\nTo: demo@exemple.test\r\nSubject: RE: Devis avec nouvelle\r\nIn-Reply-To: <relance2@exemple.test>\r\nMessage-ID: <relance2r@exemple.test>\r\n\r\nOui\r\n', ['\\Seen']);
    await c3.logout();
    received.length = 0;
    await admin('PATCH', `/api/accounts/${im.id}`, { watch: true });
    for (let i = 0; i < 60 && !received.length; i++) await new Promise((res) => setTimeout(res, 150));
    await new Promise((res) => setTimeout(res, 1500));
    const nags = received.map((x) => opened(x));
    [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Mailbox/get', {}, 'm']] });
    const sentId = r.methodResponses[0][1].list.find((b) => b.role === 'sent').id;
    [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: sentId }, { subject: 'nouvelle' }] } }, 'q'], ['Email/get', { '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['keywords', 'subject'] }, 'e']] });
    const left = Object.fromEntries(r.methodResponses[1][1].list.map((e) => [e.subject, Object.keys(e.keywords).filter((k) => /relance/.test(k)).sort().join()]));
    ok(nags.length === 1 && nags[0].title === 'Lea Fortin (Perso)' && /^Sans réponse\s: Devis sans nouvelle$/.test(nags[0].body) && !nags[0].acts && left['Devis sans nouvelle'] === 'harfang-relance,harfang-relance-due' && left['Devis avec nouvelle'] === '', 'un message resté sans réponse est annoncé, l’heure venue ; celui qui en a une, non', JSON.stringify([nags, left]));
    // Règles tenues par Harfang : un compte à l'écoute les applique avant d'annoncer quoi que ce soit.
    [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Mailbox/get', {}, 'm']] });
    const boxes = r.methodResponses[0][1].list, at = (role) => boxes.find((b) => b.role === role)?.id, projects = boxes.find((b) => b.name === 'Projets')?.id;
    [st, r] = await admin('PUT', `/api/a/${im.id}/rules`, { rev: 0, rules: { blocked: ['pub@exemple.test'], safe: [], rules: [{ id: 'r1', name: 'Devis', enabled: true, match: 'all', conds: [{ field: 'subject', op: 'contains', value: 'devis du jour' }], move: projects, read: true, stop: true }] } });
    ok(st === 200 && r.rev === 1 && projects, 'règles gardées par Harfang pour un serveur qui n’en a pas', JSON.stringify([st, r]));
    ok((await admin('PUT', `/api/a/${im.id}/rules`, { rev: 0, rules: { blocked: [], safe: [], rules: [] } }))[0] === 409, '… sans écraser ce qu’un autre appareil vient d’y changer');
    const c4 = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
    received.length = 0;
    await admin('PATCH', `/api/accounts/${im.id}`, { watch: true });
    await new Promise((res) => setTimeout(res, 3500));
    received.length = 0;
    await c4.connect();
    const send4 = (name, subject) => c4.append('INBOX', `From: ${name} <${name.toLowerCase()}@exemple.test>\r\nTo: demo@exemple.test\r\nSubject: ${subject}\r\nMessage-ID: <regle-${name}@exemple.test>\r\n\r\nBonjour\r\n`);
    await send4('Entreprise', 'Devis du jour'); await send4('Pub', 'Solde'); await send4('Ami', 'Un mot');
    await c4.logout();
    for (let i = 0; i < 80 && !received.some((x) => /^Ami/.test(opened(x).title || '')); i++) await new Promise((res) => setTimeout(res, 150));
    await new Promise((res) => setTimeout(res, 1500));
    [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Devis du jour', 'Solde', 'Un mot'].map((x) => x)].flatMap((l) => l.flatMap((x, i) => [['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: [projects, at('junk'), at('inbox')][i] }, { subject: x }] } }, 'q' + i]])) });
    ok(received.map((x) => opened(x).title).join() === 'Ami (Perso)' && r.methodResponses.map((x) => x[1].ids.length).join() === '1,1,1', 'un compte à l’écoute classe ce qui arrive, écarte un expéditeur bloqué, et n’annonce que le reste', JSON.stringify([received.map((x) => opened(x).title), r.methodResponses.map((x) => x[1].ids)]));
    await admin('PUT', `/api/a/${im.id}/rules`, { rev: 1, rules: { blocked: [], safe: [], rules: [] } });
    await admin('PATCH', `/api/accounts/${im.id}`, { watch: false });
  }
  // Rappel d'agenda, poussé par Harfang quand l'application est fermée
  {
    const nodeCrypto = await import('node:crypto'), ua = nodeCrypto.createECDH('prime256v1'), authSecret = nodeCrypto.randomBytes(16);
    ua.generateKeys();
    const device = { endpoint: `http://127.0.0.1:${PUSH}/appareil-9`, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url') } };
    const read = (x) => {
      const b = x.body, as = b.subarray(21, 21 + b[20]), ct = b.subarray(21 + b[20]), hk = (sl, ikm, info, n) => Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, sl, info, n));
      const ikm = hk(authSecret, ua.computeSecret(as), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), as]), 32), d = nodeCrypto.createDecipheriv('aes-128-gcm', hk(b.subarray(0, 16), ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hk(b.subarray(0, 16), ikm, Buffer.from('Content-Encoding: nonce\0'), 12));
      d.setAuthTag(ct.subarray(ct.length - 16));
      const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
      return JSON.parse(plain.subarray(0, plain.length - 1).toString());
    };
    await admin('POST', '/api/push/subscribe', { ...device, rules: { zone: 'UTC', quiet: { from: '00:00', to: '23:59' } } });
    await admin('PATCH', '/api/prefs', { ops: [['set', 'remind', 'own'], ['set', 'zone', 'America/Toronto']] });
    const start = new Date(Date.now() + 4 * 60e3).toISOString().slice(0, 19);
    [st, r] = await admin('POST', `/api/a/${jm.id}/jmap`, { using: [], methodCalls: [['CalendarEvent/set', { accountId: 'a1', create: { n: { '@type': 'Event', uid: 'rdv-1', title: 'Rendez-vous', calendarIds: { cal1: true }, start, timeZone: 'Etc/UTC', duration: 'PT1H', locations: { l1: { name: 'Clinique' } }, alerts: { a1: { '@type': 'Alert', action: 'display', trigger: { '@type': 'OffsetTrigger', offset: '-PT4M', relativeTo: 'start' } } } } } }, 's']] });
    received.length = 0;
    await admin('PATCH', `/api/accounts/${jm.id}`, { watch: true });
    await new Promise((res) => setTimeout(res, 4000));
    const mine = received.map((x) => { try { return read(x); } catch { return null; } }).filter(Boolean), bell = mine.find((x) => x.remind);
    ok(bell && bell.title === 'Rendez-vous' && /Clinique$/.test(bell.body) && bell.account === jm.id && mine.filter((x) => x.remind).length === 1, 'rappel d’agenda envoyé à l’appareil, même pendant les heures calmes', JSON.stringify(mine));
    // Un rappel demandé deux semaines avant.
    await admin('PATCH', `/api/accounts/${jm.id}`, { watch: false });
    await admin('POST', `/api/a/${jm.id}/jmap`, { using: [], methodCalls: [['CalendarEvent/set', { accountId: 'a1', create: { n: { '@type': 'Event', uid: 'voyage-1', title: 'Voyage', calendarIds: { cal1: true }, start: new Date(Date.now() + 14 * 86400e3 - 20e3).toISOString().slice(0, 19), timeZone: 'Etc/UTC', duration: 'PT1H', alerts: { a1: { '@type': 'Alert', action: 'display', trigger: { '@type': 'OffsetTrigger', offset: '-P14D', relativeTo: 'start' } } } } } }, 's']] });
    received.length = 0;
    await admin('PATCH', `/api/accounts/${jm.id}`, { watch: true });
    await new Promise((res) => setTimeout(res, 4000));
    const late = received.map((x) => { try { return read(x); } catch { return null; } }).filter((x) => x?.remind);
    ok(late.some((x) => x.title === 'Voyage'), '… un rappel demandé deux semaines avant aussi', JSON.stringify(late));
    // Un agenda abonné dont on a demandé les rappels : le serveur les envoie aussi, une fois.
    await admin('PATCH', `/api/accounts/${jm.id}`, { watch: false });
    const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(path.join(data, 'harfang.db')), owner = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get().id;
    db.close();
    const fdir = path.join(data, 'agendas', nodeCrypto.createHash('sha256').update(('local:' + owner).toLowerCase()).digest('hex')), soon = new Date(Date.now() + 3 * 60e3).toISOString().replace(/[-:]|\.\d+/g, '');
    fs.mkdirSync(fdir, { recursive: true });
    fs.writeFileSync(path.join(fdir, 'f0123456789abcdef.ics'), ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:ecole-1', 'SUMMARY:Rencontre de parents', `DTSTART:${soon}`, 'DURATION:PT1H', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT3M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
    fs.writeFileSync(path.join(fdir, 'liste.json'), JSON.stringify({ feeds: [{ id: 'f0123456789abcdef', url: 'https://agenda.exemple.test/ecole.ics', name: 'École', color: '#2f9e8f', at: Date.now(), tried: Date.now(), error: '', every: 86400e3, remind: true }] }));
    received.length = 0;
    await admin('PATCH', `/api/accounts/${jm.id}`, { watch: true });
    await new Promise((res) => setTimeout(res, 4000));
    const school = received.map((x) => { try { return read(x); } catch { return null; } }).filter((x) => x?.remind && x.title === 'Rencontre de parents');
    const stored = fs.readFileSync(path.join(fdir, 'liste.json'), 'utf8');
    ok(school.length === 1 && !/agenda\.exemple\.test/.test(stored), '… et ceux d’un agenda abonné où on les a demandés ; son adresse est gardée chiffrée', JSON.stringify([school, stored.slice(0, 120)]));
    // Home Assistant : un jeton, qui ne permet que de lire la journée de la personne.
    {
      const { wallNow } = await import('../public/afaire.js');
      const home = (token) => fetch(BASE + '/api/maison', { headers: token ? { Authorization: 'Bearer ' + token } : {} });
      // (Tout près de minuit à Toronto, les événements d'ici quelques minutes sont de demain : on ne les compte pas.)
      const today = wallNow('America/Toronto', Date.now() + 10 * 60e3).slice(0, 10) === wallNow('America/Toronto').slice(0, 10);
      ok((await home('')).status === 401 && (await home('hf_' + 'x'.repeat(43))).status === 401, 'Home Assistant : sans jeton valable, rien');
      [st, r] = await admin('POST', '/api/maison/jeton', {});
      const token = r.token;
      ok(st === 200 && /^hf_[\w-]{43}$/.test(token || '') && (await admin('GET', '/api/maison/jeton'))[1].on === true, 'Home Assistant : un jeton créé', JSON.stringify(r));
      let res = await home(token), body = await res.json();
      ok(res.status === 200 && res.headers.get('cache-control') === 'no-store' && Number.isInteger(body.unread) && body.accounts.length === 1 && !('latest' in body) && !body.next_event?.title && (!today || body.events_today >= 2),
        'Home Assistant : des nombres seulement (les événements du jour, l’agenda abonné compris)', JSON.stringify(body));
      await admin('PATCH', '/api/maison/jeton', { detail: true });
      body = await (await home(token)).json();
      ok('latest' in body && (!today || body.next_event?.title), '… et, permis, de qui, quoi et les titres', JSON.stringify(body));
      if (body.latest?.address) {
        await admin('PATCH', '/api/prefs', { ops: [['set', 'haSenders', 'personne@ailleurs.test, ' + body.latest.address.split('@')[1]]] });
        const b2 = await (await home(token)).json();
        ok(b2.followed_unread >= 1 && b2.followed_latest?.address === body.latest.address, '… les expéditeurs suivis comptés à part', JSON.stringify(b2));
      }
      [st, r] = await admin('POST', '/api/maison/jeton', {});
      ok(st === 200 && (await home(token)).status === 401 && (await home(r.token)).status === 200, 'Home Assistant : un nouveau jeton remplace l’ancien');
      await admin('DELETE', '/api/maison/jeton');
      ok((await home(r.token)).status === 401 && (await admin('GET', '/api/maison/jeton'))[1].on === false, '… et retiré, il ne vaut plus rien');
      // Le résumé du matin : à l'heure choisie, une fois par jour, même pendant les heures calmes de l'appareil.
      const matin = () => received.map((x) => { try { return read(x); } catch { return null; } }).filter((x) => x?.tag === 'harfang-matin');
      received.length = 0;
      await admin('PATCH', '/api/prefs', { ops: [['set', 'zone', 'America/Toronto'], ['set', 'morning', wallNow('America/Toronto').slice(11, 16)]] });
      for (let i = 0; i < 80 && !matin().length; i++) await new Promise((res2) => setTimeout(res2, 100));
      await new Promise((res2) => setTimeout(res2, 2500));
      const said = matin();
      ok(said.length === 1 && said[0].open === 'journee' && /^Votre journée · /.test(said[0].title) && (!today || /événements/.test(said[0].body)), 'résumé du matin envoyé, une seule fois', JSON.stringify(said));
      await admin('PATCH', '/api/prefs', { ops: [['set', 'morning', 'off'], ['set', 'haSenders', '']] });
    }
    await admin('DELETE', '/api/feeds/f0123456789abcdef');
    await admin('PATCH', '/api/prefs', { ops: [['set', 'remind', 'off']] });
    await admin('PATCH', `/api/accounts/${jm.id}`, { watch: false });
    await admin('POST', '/api/push/unsubscribe', { endpoint: device.endpoint });
    // Un proxy retient le flux du serveur de courriel (nginx, d'origine) : ce qui arrive est annoncé quand même, aussitôt.
    for (let i = 0; i < 60 && !(await reachable(18786)); i++) await new Promise((res) => setTimeout(res, 100));
    await admin('POST', '/api/push/subscribe', { ...device, rules: {} });
    const behind = (await admin('POST', '/api/accounts', { kind: 'jmap', title: 'Retenu', username: 'demo@exemple.test', password: 'demo', url: 'http://127.0.0.1:18786' }))[1].account;
    await admin('PATCH', `/api/accounts/${behind.id}`, { watch: true });
    await new Promise((res) => setTimeout(res, 3500)); // le temps de reconnaître le proxy
    const waits = [];
    for (const subject of ['Retenu un', 'Retenu deux']) {
      received.length = 0;
      const t0 = Date.now();
      await admin('POST', `/api/a/${behind.id}/jmap`, { using: [], methodCalls: [['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, from: [{ email: 'x@exemple.test' }], subject, receivedAt: new Date(Date.now() + 1000).toISOString(), bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']] });
      const seen = () => received.some((x) => { try { return new RegExp(subject).test(read(x).body); } catch { return false; } });
      while (!seen() && Date.now() - t0 < 12000) await new Promise((res) => setTimeout(res, 100));
      waits.push(seen() ? Date.now() - t0 : null);
    }
    ok(waits.every((x) => x && x < 6000), 'flux retenu par un proxy : les arrivées sont annoncées quand même, l’une après l’autre', waits);
    await admin('DELETE', `/api/accounts/${behind.id}`);
    await admin('POST', '/api/push/unsubscribe', { endpoint: device.endpoint });
    // Un serveur de courriel qui ne répond plus : c'est dit à l'appareil (ici après 1,5 s, quinze minutes d'ordinaire), puis son retour.
    let far = mockAt(18785);
    for (let i = 0; i < 60 && !(await reachable(18785)); i++) await new Promise((res) => setTimeout(res, 100));
    await admin('POST', '/api/push/subscribe', { ...device, rules: {} });
    const gone = (await admin('POST', '/api/accounts', { kind: 'jmap', title: 'Lointain', username: 'demo@exemple.test', password: 'demo', url: 'http://127.0.0.1:18785' }))[1].account;
    await admin('PATCH', `/api/accounts/${gone.id}`, { watch: true });
    await new Promise((res) => setTimeout(res, 2500));
    const said = () => received.map((x) => { try { return read(x); } catch { return null; } }).filter((x) => /Lointain/.test(x?.title || '') || /Lointain/.test(x?.account || '') || x?.account === gone.id).map((x) => x.body);
    const all = () => received.map((x) => { try { const y = read(x); return [y.title, y.body]; } catch (e) { return 'illisible ' + e.message; } });
    const until = async (f, ms) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((res) => setTimeout(res, 100)); return f(); };
    received.length = 0; far.kill();
    ok(await until(() => said().some((b) => /ne répond plus depuis/.test(b)), 12000) && said().length === 1, 'serveur de courriel injoignable : l’appareil en est prévenu, une fois', all());
    far = mockAt(18785);
    ok(await until(() => said().some((b) => /répond de nouveau/.test(b)), 25000) && said().length === 2, '… puis de son retour', said());
    // Sans appareil abonné, l'écoute reste en direct (une connexion qui attend coûte moins que des reconnexions), mais rien n'est
    // lu ni envoyé ; un appareil qui s'abonne est prévenu de ce qui arrive ensuite.
    await admin('POST', '/api/push/unsubscribe', { endpoint: device.endpoint });
    received.length = 0;
    await admin('POST', `/api/a/${gone.id}/jmap`, { using: [], methodCalls: [['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, from: [{ email: 'x@exemple.test' }], subject: 'Sans appareil', receivedAt: new Date(Date.now() + 1000).toISOString(), bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']] });
    await new Promise((res) => setTimeout(res, 3000));
    await admin('POST', '/api/push/subscribe', { ...device, rules: {} });
    await admin('POST', `/api/a/${gone.id}/jmap`, { using: [], methodCalls: [['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, from: [{ email: 'x@exemple.test' }], subject: 'Avec appareil', receivedAt: new Date(Date.now() + 2000).toISOString(), bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']] });
    ok(await until(() => said().some((b) => /Avec appareil/.test(b)), 6000) && !said().some((b) => /Sans appareil/.test(b)), 'sans appareil abonné, rien n’est envoyé ; un appareil qui s’abonne est prévenu de la suite, aussitôt', said());
    await admin('DELETE', `/api/accounts/${gone.id}`);
    await admin('POST', '/api/push/unsubscribe', { endpoint: device.endpoint });
  }
  // Un envoi retenu qui échoue, la page fermée : on l'apprend dès l'ouverture, quel que soit le compte où l'on est.
  {
    const id = 'e'.repeat(24), hold = (what, body = {}) => admin('POST', `/api/a/${jm.id}/hold/${id}${what}`, body);
    await hold('', { seconds: 1, using: [], methodCalls: [['EmailSubmission/set', { accountId: 'a1', create: { sub: { emailId: 'perdu' } } }, 'x']] });
    await new Promise((res) => setTimeout(res, 4600));
    const told = async () => [(await admin('GET', '/api/session'))[1].accounts.filter((a) => a.unsent).map((a) => a.id).join(), (await admin('GET', `/api/a/${jm.id}/session`))[1].unsent?.length || 0];
    const before = await told();
    await hold('/seen');
    ok(before[0] === jm.id && before[1] === 1 && (await told()).join() === ',0', 'envoi raté en l’absence de la page : le compte est signalé, jusqu’à ce qu’on l’ait lu', JSON.stringify(before));
  }
  // Sauvegardes quotidiennes
  {
    [st, r] = await admin('POST', '/api/admin/backups');
    const name = r.list?.[0]?.name, dir = path.join(data, 'sauvegardes', String(name));
    ok(st === 200 && /^harfang-\d{4}-\d\d-\d\d$/.test(name || '') && fs.existsSync(path.join(dir, 'harfang.db')) && fs.existsSync(path.join(dir, 'prefs')) && !fs.existsSync(path.join(dir, 'session.key')) && (fs.statSync(path.join(dir, 'harfang.db')).mode & 0o77) === 0, 'sauvegarde : la base et les réglages, sans la clé du serveur', JSON.stringify(r));
    const raw = await admin.raw('/api/admin/backups/' + name), bytes = Buffer.from(await raw.arrayBuffer());
    ok(raw.status === 200 && bytes.subarray(0, 15).toString() === 'SQLite format 3' && (await admin('GET', '/api/admin/backups/../../session.key'))[0] === 404, '… elle se télécharge, et rien d’autre', raw.status);
    ok((await admin('POST', `/api/admin/backups/${name}/restore`, { password: 'faux-mot-de-passe' }))[0] === 403, '… y revenir exige son mot de passe');
    for (let i = 1; i < 40; i++) { const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10); fs.mkdirSync(path.join(data, 'sauvegardes', 'harfang-' + d), { recursive: true }); }
    [st, r] = await admin('POST', '/api/admin/backups');
    ok(r.list.length >= 10 && r.list.length <= 11, '… les sept derniers jours et quatre dimanches sont gardés', r.list.map((x) => x.day).join());
    // La copie ailleurs : la régler redemande le mot de passe ; la destination est essayée ; la page n'en voit aucun secret.
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-ailleurs-')), PHRASE = 'une phrase de passe assez longue';
    const refused = (await admin('PUT', '/api/admin/backup-copy', { to: elsewhere, confirm: 'faux-mot-de-passe' }))[0];
    const missing = await admin('PUT', '/api/admin/backup-copy', { to: path.join(elsewhere, 'pas-monte'), confirm: 'un-bon-mot-de-passe' });
    ok(refused === 403 && missing[0] === 400 && missing[1].error === 'Copie impossible : dossier introuvable dans le conteneur' && !(await admin('GET', '/api/admin/backup-copy'))[1].set,
      'copie ailleurs : la régler exige son mot de passe, et la destination est essayée d’abord', missing);
    [st, r] = await admin('PUT', '/api/admin/backup-copy', { to: elsewhere, passphrase: PHRASE, confirm: 'un-bon-mot-de-passe' });
    const info = r;
    [st, r] = await admin('POST', '/api/admin/backup-copy');
    ok(info.set && info.encrypted && info.kind === 'dossier' && st === 200 && r.last?.encrypted && !r.last.error && fs.readdirSync(elsewhere).some((f) => /^harfang-\d{4}-\d\d-\d\d\.tar\.gz\.enc$/.test(f))
      && !JSON.stringify([info, r, (await admin('GET', '/api/admin/backup-copy'))[1]]).includes(PHRASE), 'copie ailleurs : chiffrée, faite tout de suite, sans que la phrase de passe revienne à la page', r);
    [st, r] = await admin('PUT', '/api/admin/backup-copy', { to: '', confirm: 'un-bon-mot-de-passe' });
    ok(st === 200 && !r.set && (await admin('POST', '/api/admin/backup-copy'))[0] === 400, '… « Ne plus copier »');
    fs.rmSync(elsewhere, { recursive: true, force: true });
  }
  [st, r] = await admin('PATCH', `/api/accounts/${jm.id}`, { title: 'Stalwart maison', color: 'teal' });
  ok(st === 200 && r.account.title === 'Stalwart maison' && r.account.color === 'teal', 'titre et pastille modifiés');
  [st, r] = await admin('GET', '/api/session');
  ok(r.accounts.length === (withImap ? 2 : 1), 'liste des comptes');

  // La base ne contient aucun mot de passe en clair
  const raw = Buffer.concat(fs.readdirSync(data).filter((f) => f.startsWith('harfang.db')).map((f) => fs.readFileSync(path.join(data, f)))).toString('latin1');
  ok(raw.includes('Stalwart maison') && !raw.includes('un-bon-mot-de-passe') && !raw.includes('une phrase de passe assez longue') && !/"password"|"secret":"demo"/.test(raw) && !raw.includes('ZGVtb0BleGVtcGxlLnRlc3Q6ZGVtbw'), 'aucun mot de passe en clair dans la base');

  // Personnes et droits
  [st, r] = await admin('POST', '/api/admin/users', { username: 'anna', display: 'Anna', password: 'mot-de-passe-anna' });
  const annaId = r?.user?.id;
  ok(st === 201 && r.user.role === 'user', 'personne créée par l’administrateur');
  ok((await admin('POST', '/api/admin/users', { username: 'ANNA', password: 'mot-de-passe-anna' }))[0] === 409, 'nom déjà pris refusé');
  ok((await anna('POST', '/api/login', { username: 'anna', password: 'mot-de-passe-anna' }))[0] === 200, 'connexion de la nouvelle personne');
  ok((await anna('GET', '/api/admin/users'))[0] === 403, 'administration réservée à l’administrateur');
  ok((await anna('GET', `/api/a/${jm.id}/session`))[0] === 404 && (await anna('DELETE', `/api/accounts/${jm.id}`))[0] === 404, 'les comptes de courriel d’autrui sont invisibles');
  // Un serveur du réseau local (ou ce serveur lui-même) : seulement si l'administrateur le permet par son nom.
  [st, r] = await anna('POST', '/api/accounts', { kind: 'jmap', title: 'Le mien', url: `http://localhost:${MOCK}`, username: 'demo@exemple.test', password: 'demo' });
  ok(st === 403 && /réseau local/.test(r?.error || ''), 'adresse locale refusée aux autres personnes', JSON.stringify(r));
  ok((await anna('POST', '/api/accounts', { kind: 'imap', title: 'Le mien', imapHost: '169.254.169.254', username: 'x', password: 'x' }))[0] === 403, 'adresse interne refusée aux autres personnes');
  await admin('PUT', '/api/admin/settings', { servers: 'any', allowed: ['127.0.0.1'] });
  [st, r] = await anna('POST', '/api/accounts', { kind: 'jmap', title: 'Le mien', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'demo' });
  const hers = r?.account;
  ok(st === 201, 'chacun ajoute ses propres comptes');
  // Pièce jointe gardée par le navigateur pour l'une : l'étiquette de l'une ne vaut rien pour l'autre.
  const piece = async (call, acc) => { const q = await call('POST', `/api/a/${acc.id}/jmap`, { using: [], methodCalls: [['Email/query', { accountId: 'a1', filter: { hasAttachment: true }, limit: 1 }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['attachments'] }, 'e']] }); return `/api/a/${acc.id}/blob/${q[1].methodResponses[1][1].list[0].attachments[0].blobId}/x.pdf?type=application/pdf`; };
  const etag = (await admin.raw(await piece(admin, jm))).headers.get('etag'), ask = async (tag) => (await fetch(BASE + await piece(anna, hers), { headers: { 'X-Harfang': '1', Cookie: anna.cookie(), 'If-None-Match': tag } })).status;
  ok(etag && await ask(etag) === 200, 'une pièce gardée pour une personne ne vaut pas pour une autre', String(etag));

  // Avis de nouvelle connexion (lib/connexions.js) : Anna entre depuis un navigateur où elle n'était jamais venue. Son appareil
  // abonné reçoit une notification qui ouvre la liste des appareils ; son premier compte de courriel, un message, déjà lu
  // puisque la notification est arrivée.
  {
    const phone = await pushDevice('anna-avis');
    ok((await anna('POST', '/api/push/subscribe', phone.sub))[0] === 200, 'avis de connexion : un appareil d’Anna abonné');
    received.length = 0;
    ok((await client()('POST', '/api/login', { username: 'anna', password: 'mot-de-passe-anna' }))[0] === 200, 'Anna entre depuis un autre navigateur');
    for (let i = 0; i < 80 && !received.length; i++) await new Promise((res) => setTimeout(res, 50));
    let told = null;
    try { told = received[0] && phone.read(received[0]); } catch (e) { told = { erreur: e.message }; }
    const look = async () => (await anna('POST', `/api/a/${hers.id}/jmap`, { using: [], methodCalls: [['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-inbox', text: 'Nouvelle connexion à Harfang' } }, 'q'],
      ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'keywords'] }, 'g']] }))[1]?.methodResponses?.[1]?.[1]?.list || [];
    let found = [];
    for (let i = 0; i < 80 && !found.length; i++) { found = await look(); if (!found.length) await new Promise((res) => setTimeout(res, 50)); }
    ok(received.length === 1 && told?.title === 'Nouvelle connexion à Harfang' && /^appareil inconnu, .+\.\nCe n’est pas vous \? Touchez pour voir vos appareils\.$/.test(told.body)
      && told.open === 'appareils' && told.tag === 'harfang-connexion' && told.lang === 'fr', 'avis de connexion : la notification, déchiffrée par l’appareil', JSON.stringify(told));
    ok(found.length === 1 && found[0].subject === 'Nouvelle connexion à Harfang : appareil inconnu' && found[0].keywords.$seen === true, 'avis de connexion : le message, déjà lu, dans le premier compte', JSON.stringify(found));
    await anna('POST', `/api/a/${hers.id}/jmap`, { using: [], methodCalls: [['Email/set', { accountId: 'a1', destroy: found.map((x) => x.id) }, 'd']] });
    await anna('POST', '/api/push/unsubscribe', { endpoint: phone.sub.endpoint });
    received.length = 0;
  }

  // Appareils prévenus : plus rien après une déconnexion, « Déconnecter mes autres appareils », un nouveau mot de passe.
  const device = (n) => ({ endpoint: `http://127.0.0.1:${PUSH}/anna-${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
  const known = async (n) => (await anna('POST', '/api/push/status', { endpoint: device(n).endpoint }))[1].known;
  const phone = client(), laptop = client(), oldPhone = client();
  for (const [c, n] of [[anna, 1], [phone, 2], [laptop, 3], [oldPhone, 4]]) { if (c !== anna) await c('POST', '/api/login', { username: 'anna', password: 'mot-de-passe-anna', remember: true }); await c('POST', '/api/push/subscribe', device(n)); }
  ok(await known(1) && await known(2) && await known(3) && await known(4), 'quatre appareils abonnés');
  await phone('POST', '/api/logout');
  ok(!(await known(2)) && await known(3), 'déconnexion : cet appareil n’est plus prévenu, les autres si');
  await anna('POST', '/api/me/signout-all', { endpoint: device(1).endpoint });
  ok(!(await known(3)) && !(await known(4)) && await known(1), '« Déconnecter mes autres appareils » : ils ne sont plus prévenus, celui-ci si');
  await laptop('POST', '/api/login', { username: 'anna', password: 'mot-de-passe-anna', remember: true }); await laptop('POST', '/api/push/subscribe', device(3));
  [st] = await anna('POST', '/api/me/password', { current: 'mot-de-passe-anna', next: 'nouveau-mot-de-passe', endpoint: device(1).endpoint });
  ok(!(await known(3)) && await known(1), 'mot de passe changé : les autres appareils ne sont plus prévenus');
  ok(st === 200 && (await anna('GET', `/api/a/${hers.id}/session`))[0] === 200, 'changement de mot de passe : les comptes restent lisibles');
  ok((await nobody('POST', '/api/login', { username: 'anna', password: 'mot-de-passe-anna' }))[0] === 401, 'l’ancien mot de passe ne vaut plus');

  // Serveurs permis : la liste s'applique aux autres personnes, pas à l'administrateur
  [st, r] = await admin('PUT', '/api/admin/settings', { servers: 'list', allowed: ['https://Mail.Example.com/jmap', 'pas un nom'] });
  ok(st === 200 && r.allowed.join() === 'mail.example.com', 'liste des serveurs permis nettoyée', JSON.stringify(r));
  ok((await anna('POST', '/api/accounts', { kind: 'jmap', title: 'Autre', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'demo' }))[0] === 403, 'serveur hors liste refusé aux autres personnes');
  ok((await anna('PUT', '/api/admin/settings', { servers: 'any' }))[0] === 403, 'ce réglage est réservé à l’administrateur');
  await admin('PUT', '/api/admin/settings', { servers: 'any', allowed: [] });
  // Réglages propres à chaque compte de courriel (sans avoir à joindre le serveur de courriel)
  await anna('PUT', `/api/a/${hers.id}/prefs`, { signatures: { x: 'Anna' } });
  ok((await anna('GET', `/api/a/${hers.id}/prefs`))[1].prefs.signatures.x === 'Anna' && (await anna('GET', '/api/prefs'))[1].prefs === null, 'signatures gardées par compte de courriel');

  // Réinitialisation par l'administrateur : session fermée, mots de passe de courriel à ressaisir
  [st] = await admin('PATCH', `/api/admin/users/${annaId}`, { password: 'reinitialise-par-admin' });
  ok(st === 200 && (await anna('GET', '/api/session'))[0] === 401, 'réinitialisation : la session ouverte est fermée');
  ok((await admin('GET', '/api/admin/status'))[1].devices === (withImap ? 1 : 0), 'réinitialisation : ses appareils sont oubliés');
  await anna('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' });
  [st, r] = await anna('GET', '/api/session');
  ok(r.accounts[0].needsPassword === true && (await anna('GET', `/api/a/${hers.id}/session`))[0] === 409, 'réinitialisation : mot de passe de courriel à ressaisir');
  [st, r] = await anna('PATCH', `/api/accounts/${hers.id}`, { password: 'demo' });
  ok(st === 200 && r.account.needsPassword === false && (await anna('GET', `/api/a/${hers.id}/session`))[0] === 200, 'mot de passe de courriel ressaisi');

  // Ce qu'une personne et un compte laissent sur le disque, effacé avec eux (voir plus bas).
  const crypto = await import('node:crypto');
  const prefsFile = (key) => path.join(data, 'prefs', crypto.createHash('sha256').update(key).digest('hex') + '.json'), left = (...keys) => keys.map((k) => fs.existsSync(prefsFile(k))).join();
  await anna('PUT', '/api/prefs', { templates: [{ name: 'Privé', html: 'secret' }] });
  await anna('PUT', `/api/a/${hers.id}/prefs`, { signatures: { i1: 'Signature privée' } });
  await admin('PUT', `/api/a/${jm.id}/prefs`, { signatures: { i1: 'Signature' } });
  [, r] = await admin('GET', '/api/session');
  const adminId = r.user.id, annaKeys = ['local:' + annaId.toLowerCase(), `local:${annaId}:${hers.id}`.toLowerCase()], adminKey = `local:${adminId}:${jm.id}`.toLowerCase();
  ok(left(...annaKeys, adminKey) === 'true,true,true', 'réglages enregistrés, par personne et par compte', left(...annaKeys, adminKey));

  // Un témoin copié avant la déconnexion ne rouvre rien après ; une retouche de son texte n'y change rien.
  const brief = client();
  await brief('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' });
  const stolen = brief.cookie(), reuse = async (c) => (await fetch(BASE + '/api/session', { headers: { 'X-Harfang': '1', Cookie: c } })).status;
  ok(await reuse(stolen) === 200, 'témoin valable avant la déconnexion');
  await brief('POST', '/api/logout');
  ok([await reuse(stolen), await reuse(stolen + '='), await reuse(stolen + '.')].join() === '401,401,401' && (await anna('GET', '/api/session'))[0] === 200, 'témoin copié : plus rien après la déconnexion, sans toucher aux autres appareils');

  // Cent demandes lancées ensemble ne font pas cent essais de mot de passe.
  const [, target] = await admin('POST', '/api/admin/users', { username: 'cible', password: 'mot-de-passe-cible' });
  const guess = (password, i) => fetch(BASE + '/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.' + i }, body: JSON.stringify({ username: 'cible', password }) }).then((x) => x.status);
  const rush = await Promise.all(Array.from({ length: 30 }, (_, i) => guess('faux', i)));
  ok(rush.filter((s) => s === 401).length === 8 && rush.filter((s) => s === 429).length === 22 && await guess('mot-de-passe-cible', 99) === 429, 'trente essais à la fois : huit seulement sont faits', JSON.stringify(rush));
  await admin('DELETE', '/api/admin/users/' + target.user.id);

  // Validation en deux étapes
  const unb32 = (t) => { let bits = ''; for (const ch of t) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); };
  const codeFor = (secret, shift = 0) => { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + shift)); const mac = crypto.createHmac('sha1', unb32(secret)).update(m).digest(), o = mac[19] & 15; return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
  ok((await anna('POST', '/api/me/totp', { action: 'start' }))[0] === 403, 'deux étapes : l’activation redemande le mot de passe');
  [st, r] = await anna('POST', '/api/me/totp', { action: 'start', password: 'reinitialise-par-admin' });
  const secret = r.secret;
  ok(st === 200 && /^[A-Z2-7]{32}$/.test(secret) && r.uri.startsWith('otpauth://totp/Harfang:anna'), 'deux étapes : secret proposé', JSON.stringify(r));
  ok((await anna('POST', '/api/me/totp', { action: 'confirm', code: '000000' }))[0] === 422, 'deux étapes : mauvais code refusé');
  [st, r] = await anna('POST', '/api/me/totp', { action: 'confirm', code: codeFor(secret) });
  const recovery = r.recovery;
  ok(st === 200 && recovery.length === 8, 'deux étapes : activée, codes de secours remis');
  ok((await anna('POST', '/api/me/totp', { action: 'start' }))[0] === 409, 'deux étapes : une protection active ne se remplace pas sans la retirer');
  ok((await anna('POST', '/api/me/totp', { action: 'disable', password: 'mauvais-mot-de-passe' }))[0] === 403, 'deux étapes : le retrait redemande le mot de passe');
  const again = client();
  [st, r] = await again('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' });
  ok(st === 401 && r.totp === true, 'deux étapes : le mot de passe seul ne suffit plus', JSON.stringify(r));
  ok((await again('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin', code: '123456' }))[0] === 401, 'deux étapes : faux code refusé');
  ok((await again('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin', code: codeFor(secret, 1) }))[0] === 200, 'deux étapes : connexion avec le code');
  ok((await client()('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin', code: recovery[0] }))[0] === 200 && (await client()('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin', code: recovery[0] }))[0] === 401, 'code de secours : utilisable une seule fois');
  [st] = await admin('PATCH', `/api/admin/users/${annaId}`, { totp: false });
  ok(st === 200 && (await client()('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' }))[0] === 200, 'l’administrateur peut retirer les deux étapes');

  // Invitation par lien
  [st, r] = await admin('POST', '/api/admin/invites', { role: 'user', note: 'pour Léo' });
  const token = r.path.split('=')[1];
  ok(st === 201 && (await admin('GET', '/api/admin/invites'))[1].invites.length === 1, 'invitation créée');
  const leo = client();
  ok((await leo('GET', `/api/invite/${token}`))[0] === 200 && (await leo('GET', '/api/invite/' + 'x'.repeat(32)))[0] === 404, 'invitation reconnue, fausse invitation refusée');
  [st] = await leo('POST', `/api/invite/${token}`, { username: 'leo', display: 'Léo', password: 'mot-de-passe-leo' });
  ok(st === 200 && (await leo('GET', '/api/session'))[1].user.name === 'leo' && (await client()('GET', `/api/invite/${token}`))[0] === 404, 'invitation acceptée, puis consommée');

  // Journal des connexions et sauvegarde
  [st, r] = await admin('GET', '/api/admin/logins');
  ok(st === 200 && r.logins.some((l) => l.name === 'anna' && !l.ok) && r.logins.some((l) => l.name === 'leo' && l.ok), 'journal des connexions', JSON.stringify(r.logins.slice(0, 2)));
  const bk = await admin.raw('/api/admin/backup');
  const copy = Buffer.from(await bk.arrayBuffer());
  ok(bk.status === 200 && copy.subarray(0, 15).toString() === 'SQLite format 3' && !copy.toString('latin1').includes('mot-de-passe-leo'), 'sauvegarde : une base complète, sans mot de passe lisible');
  // État du service et restauration d'une sauvegarde
  [st, r] = await admin('GET', '/api/admin/status');
  ok(st === 200 && r.people >= 2 && r.memory > 1e6 && Array.isArray(r.issues), 'état du service', JSON.stringify(r).slice(0, 160));
  // Vitesse : ce que la page a mesuré, et la part du serveur pour une liste qu'elle chronomètre (voir lib/vitesse.js).
  {
    const noted = await admin('POST', `/api/a/${jm.id}/vitesse`, { s: [['liste', 900], ['liste', 1100], ['ouverture', 400], ['inconnue', 5], ['liste', -3], ['demarrage', 1e9]] });
    const timedList = await fetch(BASE + `/api/a/${jm.id}/jmap`, { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', 'X-Harfang-Mesure': 'liste', Cookie: admin.cookie() },
      body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls: [['Mailbox/get', { accountId: 'a1' }, 'm']] }) });
    [st, r] = await admin('GET', '/api/admin/status');
    const host = r.speed?.find((x) => x.host === `127.0.0.1:${MOCK}`), k = (name) => host?.kinds.find((x) => x.kind === name);
    ok(noted[0] === 200 && timedList.status === 200 && k('liste')?.page?.n === 2 && k('liste').page.med === 900 && k('liste').server?.n === 1 && k('ouverture')?.page?.med === 400 && !k('demarrage') && host.cold?.ms >= 0,
      'vitesse : la page et le serveur mesurent, l’administrateur voit par serveur de courriel', JSON.stringify(r.speed));
  }
  const pw = (v) => Buffer.from(v).toString('base64url');
  const send = (body, password) => fetch(BASE + '/api/admin/restore', { method: 'POST', body, headers: { 'X-Harfang': '1', 'Content-Type': 'application/octet-stream', 'X-Harfang-Password': pw(password), Cookie: admin.cookie() } });
  ok((await send(copy, 'mauvais-mot-de-passe')).status === 403, 'restauration : le mot de passe est redemandé');
  ok((await send(Buffer.from('pas une base'), 'un-bon-mot-de-passe')).status === 400, 'restauration : un fichier quelconque est refusé');
  await admin('POST', '/api/admin/users', { username: 'ephemere', password: 'mot-de-passe-ephemere' });
  const epoch = await leo('GET', '/api/session');
  ok((await send(copy, 'un-bon-mot-de-passe')).status === 200, 'sauvegarde restaurée');
  ok(epoch[0] === 200 && (await leo('GET', '/api/session'))[0] === 401, 'après restauration : toutes les sessions sont à rouvrir');
  ok((await admin('POST', '/api/login', { username: 'camille', password: 'un-bon-mot-de-passe' }))[0] === 200 && !(await admin('GET', '/api/admin/users'))[1].users.some((u) => u.name === 'ephemere'), 'après restauration : on se reconnecte, la base est celle de la sauvegarde');
  await anna('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' });
  [st] = await anna('GET', '/api/admin/backup');
  ok(st === 403, 'sauvegarde réservée à l’administrateur');

  // Sans « Rester connecté », un appareil n'est plus prévenu une fois sa session terminée.
  const { openStore } = await import('../lib/store.js'), other = openStore(fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-store-')));
  const { user: zoe } = await other.createUser({ name: 'zoe', password: 'mot-de-passe-zoe' });
  other.addSub(zoe.id, { endpoint: 'a', p256dh: 'x', auth: 'x' }, Date.now() - 1000); other.addSub(zoe.id, { endpoint: 'b', p256dh: 'x', auth: 'x' }, Date.now() + 60000); other.addSub(zoe.id, { endpoint: 'c', p256dh: 'x', auth: 'x' });
  ok(other.subsOf(zoe.id).map((s) => s.endpoint).join() === 'b,c', 'session terminée : l’appareil n’est plus prévenu', JSON.stringify(other.subsOf(zoe.id)));

  // Désactivation, garde-fous, suppression
  [st] = await admin('PATCH', `/api/admin/users/${annaId}`, { disabled: true });
  ok(st === 200 && (await anna('GET', '/api/session'))[0] === 401 && (await anna('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' }))[0] === 401, 'personne désactivée : plus d’accès');
  [st, r] = await admin('GET', '/api/session');
  ok((await admin('PATCH', `/api/admin/users/${r.user.id}`, { role: 'user' }))[0] === 409 && (await admin('DELETE', `/api/admin/users/${r.user.id}`))[0] === 409, 'le dernier administrateur ne peut pas se retirer');
  ok((await admin('DELETE', `/api/admin/users/${annaId}`))[0] === 200 && (await admin('GET', '/api/admin/users'))[1].users.length === 2, 'personne supprimée, ses comptes avec elle');
  ok(left(...annaKeys, adminKey) === 'false,false,true', '… et ce qu’elle laissait sur le disque', left(...annaKeys, adminKey));
  ok((await admin('DELETE', `/api/accounts/${jm.id}`))[0] === 200 && (await admin('GET', `/api/a/${jm.id}/session`))[0] === 404, 'compte de courriel retiré');
  ok(left(adminKey) === 'false', '… avec ses signatures', left(adminKey));
} catch (e) { failed++; console.error('ERREUR', e); }
console.log(`${passed} réussis, ${failed} échoués`);
stop();
process.exit(failed ? 1 : 0);
