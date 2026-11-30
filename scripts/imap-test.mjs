// Essais du mode IMAP/SMTP contre un vrai serveur IMAP (Dovecot local, voir scripts/dev/dovecot.sh).
// Usage : scripts/dev/dovecot.sh &   puis   npm run test:imap
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed } from './dev/seed-imap.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const IMAP = Number(process.env.IMAP_TEST_PORT) || 11143, SINK = IMAP + 1000 - 118; // 11143 → 12025
const PORT = 18795, BASE = `http://127.0.0.1:${PORT}`;
const reachable = (port) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });
if (!(await reachable(IMAP))) { console.error('Serveur IMAP d’essai absent : lancez d’abord scripts/dev/dovecot.sh'); process.exit(2); }

const kids = [];
// Contacts et agenda : un vrai serveur CardDAV/CalDAV (Radicale), s'il est installé (pip install radicale).
const DAV = 'http://127.0.0.1:15232/';
const davDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-dav-'));
const radicale = spawn('python3', ['-m', 'radicale', '--storage-filesystem-folder', davDir, '--auth-type', 'none', '--hosts', '127.0.0.1:15232', '--logging-level', 'error'], { stdio: 'ignore' });
kids.push(radicale);
let dav = false;
for (let i = 0; i < 40 && !dav; i++) { dav = await reachable(15232); if (!dav) await new Promise((r) => setTimeout(r, 150)); }
if (dav) {
  const auth = { Authorization: 'Basic ' + Buffer.from('demo@exemple.test:demo').toString('base64') };
  const mk = (p, type, name) => fetch(DAV + 'demo@exemple.test/' + p, { method: 'MKCOL', headers: { ...auth, 'Content-Type': 'application/xml' }, body: `<?xml version="1.0"?><d:mkcol xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="urn:ietf:params:xml:ns:carddav"><d:set><d:prop><d:resourcetype><d:collection/>${type}</d:resourcetype><d:displayname>${name}</d:displayname></d:prop></d:set></d:mkcol>` });
  await fetch(DAV, { method: 'PROPFIND', headers: { ...auth, Depth: '0' } });
  await mk('carnet/', '<a:addressbook/>', 'Carnet'); await mk('agenda/', '<c:calendar/>', 'Agenda');
}
const start = (file, env) => { const k = spawn(process.execPath, [path.join(ROOT, file)], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); kids.push(k); k.stderr.on('data', (d) => process.stderr.write(d)); if (process.env.VERBOSE) k.stdout.on('data', (d) => process.stdout.write(d)); return k; };
const stop = () => kids.forEach((k) => k.kill());
process.on('exit', stop);

start('scripts/dev/smtp-sink.mjs', { SINK_PORT: String(SINK), IMAP_TEST_PORT: String(IMAP) });
await seed();
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-imap-'));
start('server.js', { PORT, DATA_DIR: data, JMAP_URL: '', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(IMAP), IMAP_SECURITY: 'none', SMTP_PORT: String(SINK), SIEVE_PORT: String(IMAP + 3047), ...(dav ? { CARDDAV_URL: DAV, CALDAV_URL: DAV } : {}), SMTP_SECURITY: 'none', LOG_LEVEL: process.env.VERBOSE ? 'debug' : 'warn' });
for (let i = 0; i < 50 && !(await reachable(PORT)); i++) await new Promise((r) => setTimeout(r, 100));

let cookie = '', failed = 0, passed = 0;
const H = () => ({ 'X-Harfang': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) });
const ok = (cond, label, extra = '') => { if (cond) { passed++; if (process.env.VERBOSE) console.log('  ok  ' + label); } else { failed++; console.error('ÉCHEC ' + label, extra); } };
async function login(username, password) {
  const r = await fetch(BASE + '/api/login', { method: 'POST', headers: H(), body: JSON.stringify({ username, password }) });
  if (r.ok) cookie = r.headers.get('set-cookie').split(';')[0];
  return [r.status, await r.json()];
}
async function jmap(calls) {
  const r = await fetch(BASE + '/api/jmap', { method: 'POST', headers: H(), body: JSON.stringify({ methodCalls: calls }) });
  const out = {};
  for (const [name, args, tag] of (await r.json()).methodResponses) if (!(tag in out)) out[tag] = name === 'error' ? { error: args } : args;
  return out;
}
const ref = (resultOf, name, p) => ({ resultOf, name, path: p });
const LIST = ['threadId', 'mailboxIds', 'keywords', 'from', 'to', 'subject', 'receivedAt', 'preview', 'hasAttachment', 'size'];
const FULL = [...LIST, 'cc', 'bcc', 'replyTo', 'sentAt', 'messageId', 'inReplyTo', 'references', 'blobId', 'bodyValues', 'htmlBody', 'textBody', 'attachments'];
async function list(filter, extra = {}) {
  const r = await jmap([
    ['Email/query', { filter, sort: [{ property: 'receivedAt', isAscending: false }], collapseThreads: true, position: 0, limit: 50, calculateTotal: true, ...extra }, 'q'],
    ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: LIST }, 'e'],
    ['Thread/get', { '#ids': ref('e', 'Email/get', '/list/*/threadId') }, 't'],
  ]);
  return r;
}

try {
  ok((await login('demo@exemple.test', 'mauvais'))[0] === 401, 'mot de passe refusé');
  const [st, session] = await login('demo@exemple.test', 'demo');
  ok(st === 200 && session.backend === 'imap' && session.push, 'connexion', JSON.stringify(session));

  // Dossiers
  let boxes = (await jmap([['Mailbox/get', {}, 'm']])).m.list;
  const role = (r) => boxes.find((b) => b.role === r);
  const named = (n) => boxes.find((b) => b.name === n);
  ok(['inbox', 'sent', 'drafts', 'trash', 'junk', 'archive'].every(role), 'rôles des dossiers');
  ok(named('Terrasse')?.parentId === named('Projets')?.id, 'sous-dossier rattaché à son parent');
  ok(role('inbox').totalEmails === 6 && role('inbox').unreadEmails === 3, 'compteurs de la boîte de réception', JSON.stringify(role('inbox')));

  // Liste et conversations
  let r = await list({ inMailbox: role('inbox').id });
  ok(r.q.total === 5 && r.e.list.length === 5, 'liste regroupée par conversation', `total=${r.q.total}`);
  const top = r.e.list[0];
  ok(top.subject === 'Re: Plan de la terrasse' && top.from[0].name === 'Maude Tremblay', 'tri par date, expéditeur décodé', JSON.stringify(top));
  ok(top.preview.startsWith('Oui, sans problème') && !top.keywords.$seen, 'aperçu et état non lu');
  const thread = r.t.list.find((t) => t.id === top.threadId);
  ok(thread.emailIds.length === 3, 'conversation répartie entre réception et envoyés', JSON.stringify(thread));
  const photo = r.e.list.find((e) => e.subject === 'Photos du chalet');
  ok(photo.hasAttachment && photo.keywords.$flagged && photo.preview.startsWith('Salut'), 'pièce jointe, indicateur, aperçu tiré du HTML', JSON.stringify(photo));
  const old = r.e.list.find((e) => e.from[0].email === 'renee@exemple.test');
  ok(old.subject === 'Réunion d\'équipe reportée' && old.from[0].name === 'Renée Côté' && old.preview.includes('reportée à jeudi, même heure') && old.keywords.$answered, 'ISO-8859-1 et quoted-printable', JSON.stringify(old));
  const news = r.e.list.find((e) => e.subject.startsWith('Les arrivages'));
  ok(news.preview === 'Arrivages Courges, pommes & poires éclatantes.', 'aperçu HTML sans styles ni balises', news.preview);
  ok(r.e.list.find((e) => e.subject.startsWith('Votre relevé')).keywords['harfang-cat-blue'], 'catégorie lue depuis un mot-clé IMAP');
  r = await list({ inMailbox: role('inbox').id }, { collapseThreads: false });
  ok(r.q.total === 6, 'liste sans regroupement');

  // Filtres, tri, pagination
  r = await list({ operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { notKeyword: '$seen' }] });
  ok(r.q.total === 3, 'filtre non lus', r.q.total);
  r = await list({ operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { hasAttachment: true }] });
  ok(r.q.total === 2, 'filtre pièces jointes', r.q.total);
  r = await jmap([['Email/query', { filter: { inMailbox: role('archive').id }, sort: [{ property: 'subject', isAscending: true }], position: 50, limit: 50, calculateTotal: true }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['subject'] }, 'e']]);
  ok(r.q.total === 60 && r.e.list.length === 10 && r.e.list[0].subject === 'Dossier 51', 'tri par objet et pagination', JSON.stringify(r.e.list[0]));
  r = await list({ operator: 'AND', conditions: [{ inMailboxOtherThan: [role('trash').id, role('junk').id] }, { text: 'terrasse' }] });
  ok(r.q.total === 1 && r.t.list[0].emailIds.length === 3, 'recherche dans tous les dossiers', r.q.total);
  r = await list({ operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { from: 'renée' }] });
  ok(r.q.total === 1, 'recherche par expéditeur avec accents', r.q.total);

  r = await list({ inMailbox: named('Terrasse').id });
  const odd = r.e?.list.find((e) => e.subject === 'Date illisible');
  ok(r.q?.total === 2 && odd && odd.receivedAt, 'message à la date illisible : la liste s’affiche quand même', JSON.stringify(r.q || r));

  // Lecture
  r = await jmap([['Thread/get', { ids: [top.threadId] }, 't'], ['Email/get', { '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: [...FULL, 'header:List-Unsubscribe:asURLs'], fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 }, 'e']]);
  const first = r.e.list[0];
  ok(r.e.list.length === 3 && first.subject === 'Plan de la terrasse', 'lecture de la conversation', r.e.list.map((e) => e.subject).join());
  ok(first.bodyValues[first.htmlBody[0].partId].value.includes('<b>plan révisé</b>') && first.bodyValues[first.textBody[0].partId].value.includes('Voici le plan révisé'), 'corps HTML et texte');
  ok(first.attachments.length === 1 && first.attachments[0].name === 'plan-terrasse.pdf' && first.attachments[0].type === 'application/pdf', 'pièce jointe décrite', JSON.stringify(first.attachments));
  ok(r.e.list[1].inReplyTo[0] === 't1@exemple.test' && r.e.list[2].references.length === 2, 'en-têtes de réponse');
  let b = await fetch(`${BASE}/api/blob/${encodeURIComponent(first.attachments[0].blobId)}/plan.pdf?type=application/pdf`, { headers: H() });
  ok(b.status === 200 && (await b.text()).startsWith('%PDF-1.4'), 'téléchargement d’une pièce jointe');
  b = await fetch(`${BASE}/api/blob/${encodeURIComponent(first.blobId)}/message.eml?type=message/rfc822&dl=1`, { headers: H() });
  ok(b.status === 200 && (await b.text()).includes('Subject: Plan de la terrasse'), 'téléchargement du message entier');
  r = await jmap([['Email/get', { ids: [photo.id, news.id], properties: [...FULL, 'header:List-Unsubscribe:asURLs'], fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
  const [ph, nw] = r.e.list;
  ok(ph.attachments.some((a) => a.cid === 'lac@exemple.test' && a.type === 'image/png') && ph.attachments.some((a) => a.name === 'notes.txt') && ph.cc[0].email === 'maude@exemple.test', 'image intégrée, pièce texte et copie', JSON.stringify(ph.attachments));
  ok(nw['header:List-Unsubscribe:asURLs']?.[0] === 'https://marche.exemple.test/desabonner?u=1', 'lien de désabonnement', JSON.stringify(nw['header:List-Unsubscribe:asURLs']));

  // Drapeaux
  r = await jmap([['Email/set', { update: { [top.id]: { 'keywords/$seen': true, 'keywords/harfang-cat-red': true, 'keywords/$pinned': true } } }, 's'], ['Email/get', { ids: [top.id], properties: ['keywords'] }, 'e'], ['Mailbox/get', {}, 'm']]);
  ok(r.e.list[0].keywords.$seen && r.e.list[0].keywords['harfang-cat-red'] && r.e.list[0].keywords.$pinned, 'lu, catégorie et épingle', JSON.stringify(r));
  ok(r.m.list.find((x) => x.role === 'inbox').unreadEmails === 2, 'compteur de non lus mis à jour');
  r = await jmap([['Email/set', { update: { [top.id]: { 'keywords/$pinned': null } } }, 's'], ['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { hasKeyword: '$pinned' }] }, calculateTotal: true }, 'q']]);
  ok(r.q.total === 0, 'épingle retirée');

  // Déplacement, puis annulation avec l'ancien identifiant
  r = await jmap([['Email/set', { update: { [photo.id]: { mailboxIds: { [role('archive').id]: true } } } }, 's'], ['Email/query', { filter: { inMailbox: role('inbox').id }, calculateTotal: true }, 'q'], ['Email/query', { filter: { inMailbox: role('archive').id }, calculateTotal: true }, 'a']]);
  ok(r.s.updated && photo.id in r.s.updated && r.q.total === 5 && r.a.total === 61, 'déplacement vers les archives', JSON.stringify(r.s));
  r = await jmap([['Email/set', { update: { [photo.id]: { mailboxIds: { [role('inbox').id]: true } } } }, 's'], ['Email/query', { filter: { inMailbox: role('inbox').id }, calculateTotal: true }, 'q']]);
  ok(photo.id in (r.s.updated || {}) && r.q.total === 6, 'annulation du déplacement', JSON.stringify(r.s));

  // Dossiers : création, renommage, suppression
  r = await jmap([['Mailbox/set', { create: { n: { name: 'Été 2026', parentId: named('Projets').id } } }, 's'], ['Mailbox/get', {}, 'm']]);
  const made = r.m.list.find((x) => x.name === 'Été 2026');
  ok(made && made.parentId === named('Projets').id && r.s.created.n.id === made.id, 'création d’un sous-dossier accentué', JSON.stringify(r.s));
  r = await jmap([['Mailbox/set', { update: { [made.id]: { name: 'Automne' } } }, 's'], ['Mailbox/get', {}, 'm']]);
  const renamed = r.m.list.find((x) => x.name === 'Automne');
  ok(renamed && !r.m.list.some((x) => x.name === 'Été 2026'), 'renommage');
  r = await jmap([['Mailbox/set', { destroy: [renamed.id], onDestroyRemoveEmails: true }, 's'], ['Mailbox/get', {}, 'm']]);
  ok(r.s.destroyed[0] === renamed.id && !r.m.list.some((x) => x.name === 'Automne'), 'suppression');

  // Brouillon avec pièce jointe téléversée et image intégrée
  const up = async (body, type) => (await fetch(BASE + '/api/upload', { method: 'POST', headers: { ...H(), 'Content-Type': type }, body })).json();
  const file = await up('Liste : clous, vis, colle.\n', 'text/plain');
  const img = await up(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'), 'image/png');
  ok(file.blobId && img.size === 70, 'téléversement', JSON.stringify(img));
  const ident = (await jmap([['Identity/get', {}, 'i']])).i.list[0];
  await jmap([['Identity/set', { update: { [ident.id]: { name: 'Camille Démo' } } }, 's']]);
  const me = (await jmap([['Identity/get', {}, 'i']])).i.list[0];
  ok(me.name === 'Camille Démo' && me.email === 'demo@exemple.test', 'nom affiché enregistré', JSON.stringify(me));
  const draft = (extra) => ({
    mailboxIds: { [role('drafts').id]: true }, keywords: { $draft: true, $seen: true }, from: [{ name: me.name, email: me.email }],
    to: [{ name: 'Maude Tremblay', email: 'maude@exemple.test' }], bcc: [{ name: null, email: 'secret@exemple.test' }], subject: 'Liste d’achats — été',
    inReplyTo: ['t3@exemple.test'], references: ['t1@exemple.test', 't2@exemple.test', 't3@exemple.test'],
    bodyValues: { t: { value: 'Voici la liste.' }, h: { value: '<div>Voici la <i>liste</i>. <img src="cid:img1@harfang"></div>' } },
    textBody: [{ partId: 't', type: 'text/plain' }], htmlBody: [{ partId: 'h', type: 'text/html' }],
    attachments: [{ blobId: img.blobId, name: 'image.png', type: 'image/png', cid: 'img1@harfang', disposition: 'inline' }, { blobId: file.blobId, name: 'achats.txt', type: 'text/plain', disposition: 'attachment' }], ...extra,
  });
  r = await jmap([['Email/set', { create: { d: draft() } }, 's']]);
  const d1 = r.s.created?.d?.id;
  ok(d1, 'brouillon enregistré', JSON.stringify(r.s));
  r = await jmap([['Email/set', { create: { d: draft({ subject: 'Liste d’achats — été (v2)' }) }, destroy: [d1] }, 's'], ['Email/query', { filter: { inMailbox: role('drafts').id }, calculateTotal: true }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: FULL, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
  const d2 = r.s.created?.d?.id, dr = r.e.list[0];
  ok(r.q.total === 1 && dr.id === d2 && dr.keywords.$draft && dr.subject.endsWith('(v2)'), 'brouillon remplacé', JSON.stringify(r.q));
  ok(dr.bcc?.[0].email === 'secret@exemple.test' && dr.attachments.some((a) => a.name === 'achats.txt') && dr.attachments.some((a) => a.cid === 'img1@harfang') && dr.bodyValues[dr.htmlBody[0].partId].value.includes('<i>liste</i>'), 'brouillon relu : Cci, pièces, corps', JSON.stringify(dr.attachments));

  // Envoi
  r = await jmap([['EmailSubmission/set', { create: { sub: { identityId: me.id, emailId: d2 } }, onSuccessUpdateEmail: { '#sub': { mailboxIds: { [role('sent').id]: true }, keywords: { $seen: true } } } }, 'x'],
    ['Email/set', { update: { [top.id]: { 'keywords/$answered': true } } }, 'k'],
    ['Email/query', { filter: { inMailbox: role('drafts').id }, calculateTotal: true }, 'd'], ['Email/query', { filter: { inMailbox: role('sent').id }, calculateTotal: true }, 'q'],
    ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: FULL }, 'e']]);
  ok(r.x.created?.sub?.id, 'envoi accepté', JSON.stringify(r.x));
  const sentCopy = r.e.list.find((e) => e.subject.endsWith('(v2)'));
  ok(r.d.total === 0 && sentCopy && sentCopy.keywords.$seen && !sentCopy.keywords.$draft && sentCopy.bcc?.[0].email === 'secret@exemple.test', 'copie dans les envoyés (avec Cci), brouillon retiré', JSON.stringify(r.d));
  const cookieDemo = cookie;
  await login('maude@exemple.test', 'demo');
  boxes = (await jmap([['Mailbox/get', {}, 'm']])).m.list;
  r = await jmap([['Email/query', { filter: { inMailbox: role('inbox').id } }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: FULL, fetchHTMLBodyValues: true }, 'e']]);
  const got = r.e.list.find((e) => e.subject.endsWith('(v2)'));
  ok(got && got.from[0].name === 'Camille Démo' && got.attachments.length === 2 && !got.bcc, 'message reçu par la destinataire, sans Cci', JSON.stringify(got?.bcc));
  b = got && await fetch(`${BASE}/api/blob/${encodeURIComponent(got.blobId)}/m.eml?dl=1`, { headers: H() });
  ok(got && !/^bcc:/im.test(await b.text()), 'en-tête Cci absent du message transmis');
  await login('secret@exemple.test', 'demo');
  boxes = (await jmap([['Mailbox/get', {}, 'm']])).m.list;
  ok(role('inbox').totalEmails >= 1, 'destinataire en Cci servi');
  cookie = cookieDemo;
  boxes = (await jmap([['Mailbox/get', {}, 'm']])).m.list;

  // Refus du serveur d'envoi
  r = await jmap([['Email/set', { create: { d: draft({ subject: 'Refus partiel', to: [{ name: 'Ami', email: 'ami@exemple.test' }, { name: 'Refusé', email: 'refuse@exemple.test' }], bcc: undefined, attachments: undefined }) } }, 's']]);
  r = await jmap([['EmailSubmission/set', { create: { sub: { identityId: me.id, emailId: r.s.created.d.id } }, onSuccessUpdateEmail: { '#sub': { mailboxIds: { [role('sent').id]: true }, keywords: { $seen: true } } } }, 'x']]);
  ok(r.x.created?.sub?.deliveryStatus?.['refuse@exemple.test']?.delivered === 'no' && Object.keys(r.x.created.sub.deliveryStatus).length === 1, 'un destinataire refusé parmi d’autres : envoyé aux autres, et le refus est rapporté', JSON.stringify(r.x));
  r = await jmap([['Email/set', { create: { d: draft({ to: [{ name: null, email: 'refuse@exemple.test' }], bcc: undefined, attachments: undefined }) } }, 's']]);
  r = await jmap([['EmailSubmission/set', { create: { sub: { identityId: me.id, emailId: r.s.created.d.id } } }, 'x']]);
  ok(r.x.notCreated?.sub?.description, 'refus d’envoi signalé', JSON.stringify(r.x));

  // Suppression définitive et vidage
  r = await jmap([['Email/query', { filter: { inMailbox: role('junk').id } }, 'q']]);
  r = await jmap([['Email/set', { destroy: r.q.ids }, 's'], ['Mailbox/get', {}, 'm']]);
  ok(r.s.destroyed.length === 1 && r.m.list.find((x) => x.role === 'junk').totalEmails === 0, 'suppression définitive');

  // Règles : le script de Harfang est déposé, relu et activé par ManageSieve
  ok(session.caps.includes('urn:ietf:params:jmap:sieve'), 'service de règles détecté', session.caps.join());
  const script = '# harfang:e30=\nrequire ["fileinto"];\nif address :is "from" "promo@pourriel.exemple.test" { fileinto "Junk"; stop; }\n';
  const sv = await up(script, 'application/sieve');
  r = await jmap([['SieveScript/set', { create: { n: { name: 'harfang', blobId: sv.blobId } }, onSuccessActivateScript: '#n' }, 's'], ['SieveScript/get', {}, 'g']]);
  const mine = r.g.list?.find((x) => x.name === 'harfang');
  ok(r.s.created?.n?.id && mine?.isActive, 'règles déposées et activées', JSON.stringify(r));
  b = await fetch(`${BASE}/api/blob/${encodeURIComponent(mine.blobId)}/texte.txt?type=text/plain`, { headers: H() });
  ok((await b.text()).replace(/\r/g, '') === script, 'règles relues à l’identique');
  ok(b.headers.get('cache-control') === 'no-store', 'un script de règles n’est jamais gardé en mémoire par le navigateur', b.headers.get('cache-control'));
  const bad = await up('ceci n’est pas du sieve {', 'application/sieve');
  r = await jmap([['SieveScript/set', { update: { [mine.id]: { blobId: bad.blobId } }, onSuccessActivateScript: mine.id }, 's']]);
  ok(r.s.notUpdated?.[mine.id]?.description, 'script invalide refusé par le serveur, avec son explication', JSON.stringify(r.s));

  // Contacts (CardDAV) et agenda (CalDAV)
  if (dav) {
    ok(session.caps.includes('urn:ietf:params:jmap:contacts') && session.caps.includes('urn:ietf:params:jmap:calendars'), 'contacts et agenda annoncés');
    r = await jmap([['AddressBook/get', {}, 'b']]);
    const book = r.b.list?.[0];
    ok(book?.name === 'Carnet', 'carnet d’adresses trouvé', JSON.stringify(r.b));
    r = await jmap([['ContactCard/set', { create: { n: { '@type': 'Card', version: '1.0', kind: 'individual', addressBookIds: { [book.id]: true }, name: { full: 'Zoé Lévesque-Côté' }, emails: { e1: { address: 'zoe@exemple.test' } }, phones: { p1: { number: '418 555-0101' } }, organizations: { o1: { name: 'Atelier; bois, & fer' } }, notes: { n1: { note: 'Ligne 1\nLigne 2' } } } } }, 's'],
      ['ContactCard/query', {}, 'q'], ['ContactCard/get', { '#ids': ref('q', 'ContactCard/query', '/ids') }, 'c']]);
    const card = r.c.list?.[0];
    ok(r.s.created?.n?.id === card?.id && card.name.full === 'Zoé Lévesque-Côté' && card.emails.e1.address === 'zoe@exemple.test' && card.organizations.o1.name === 'Atelier; bois, & fer' && card.notes.n1.note === 'Ligne 1\nLigne 2', 'contact créé et relu à l’identique', JSON.stringify(card || r.s));
    r = await jmap([['ContactCard/set', { update: { [card.id]: { name: { full: 'Zoé Côté' }, phones: null } } }, 's'], ['ContactCard/query', {}, 'q'], ['ContactCard/get', { '#ids': ref('q', 'ContactCard/query', '/ids') }, 'c']]);
    ok(r.c.list[0].name.full === 'Zoé Côté' && !Object.keys(r.c.list[0].phones).length && r.c.list[0].emails.e1, 'contact modifié', JSON.stringify(r.c.list[0]));
    r = await jmap([['ContactCard/set', { destroy: [card.id] }, 's'], ['ContactCard/query', {}, 'q']]);
    ok(r.s.destroyed[0] === card.id && r.q.total === 0, 'contact supprimé');
    // Une fiche riche, créée ailleurs (téléphone) : la modifier ne doit rien faire perdre de ce qu'on n'a pas touché.
    const davAuth = { Authorization: 'Basic ' + Buffer.from('demo@exemple.test:demo').toString('base64') };
    const put = (p, type, lines) => fetch(DAV + 'demo@exemple.test/' + p, { method: 'PUT', headers: { ...davAuth, 'Content-Type': type }, body: lines.join('\r\n') + '\r\n' });
    const rawLines = async (p) => (await (await fetch(DAV + 'demo@exemple.test/' + p, { headers: davAuth })).text()).replace(/\r?\n[ \t]/g, '').split(/\r?\n/).filter(Boolean);
    const lost = (before, after, changed) => before.filter((l) => !after.includes(l) && !changed.test(l));
    await put('carnet/riche.vcf', 'text/vcard', ['BEGIN:VCARD', 'VERSION:3.0', 'UID:riche-1', 'N:Tremblay;Marie;Lou;Dre;M.D.', 'FN:Dre Marie Lou Tremblay', 'item1.EMAIL;type=INTERNET;type=pref:marie@travail.test', 'item1.X-ABLabel:Clinique',
      'EMAIL;type=INTERNET;type=HOME:marie@maison.test', 'TEL;type=CELL:+1 514 555-0100', 'TEL;type=WORK:+1 514 555-0199', 'ORG:Clinique;Cardiologie', 'NOTE:Une note', 'BDAY:1980-01-02', 'END:VCARD']);
    const cardBefore = await rawLines('carnet/riche.vcf');
    r = await jmap([['ContactCard/query', {}, 'q'], ['ContactCard/get', { '#ids': ref('q', 'ContactCard/query', '/ids') }, 'c']]);
    const rich = r.c.list[0];
    ok(rich.name.components?.map((x) => x.kind).join() === 'title,given,given2,surname,credential' && Object.keys(rich.emails).length === 2 && Object.keys(rich.phones).length === 2, 'fiche riche : nom en parties, deux courriels, deux téléphones', JSON.stringify(rich));
    const work = Object.keys(rich.phones).find((k) => rich.phones[k].number.endsWith('0199'));
    r = await jmap([['ContactCard/set', { update: { [rich.id]: { phones: { ...rich.phones, [work]: { ...rich.phones[work], number: '+1 418 555-0199' } } } } }, 's']]);
    let after = await rawLines('carnet/riche.vcf');
    ok(r.s.updated && rich.id in r.s.updated && !lost(cardBefore, after, /0199|^REV|^PRODID/).length && after.some((l) => /^TEL;.*WORK.*:\+1 418 555-0199$/i.test(l)), 'modifier un téléphone garde étiquettes, anniversaire, service et nom', JSON.stringify(lost(cardBefore, after, /0199|^REV|^PRODID/)));
    r = await jmap([['ContactCard/set', { update: { [rich.id]: { name: { full: 'Dre Marie Lou Côté M.D.', components: rich.name.components.map((x) => (x.kind === 'surname' ? { ...x, value: 'Côté' } : x)) }, organizations: { o1: { name: 'Hôpital' } } } } }, 's']]);
    after = await rawLines('carnet/riche.vcf');
    ok(after.some((l) => /^N:Côté;Marie;Lou;Dre;M\.D\.$/.test(l)) && after.some((l) => /^ORG:Hôpital;Cardiologie$/.test(l)) && after.some((l) => /^EMAIL;.*HOME.*:marie@maison\.test$/i.test(l)), 'changer le nom ou l’entreprise ne touche pas au reste', JSON.stringify(after));
    await jmap([['ContactCard/set', { destroy: [rich.id] }, 's']]);

    r = await jmap([['Calendar/get', {}, 'c']]);
    const cal = r.c.list?.[0];
    ok(cal?.name === 'Agenda', 'calendrier trouvé', JSON.stringify(r.c));
    const win = { after: '2026-12-01T00:00:00Z', before: '2027-01-01T00:00:00Z' };
    r = await jmap([['CalendarEvent/set', { create: {
      a: { '@type': 'Event', title: 'Rendez-vous; dentiste', start: '2026-12-10T14:30:00', timeZone: 'America/Toronto', showWithoutTime: false, duration: 'PT45M', description: 'Apporter la carte', locations: { l1: { '@type': 'Location', name: 'Clinique du Parc' } }, calendarIds: { [cal.id]: true } },
      b: { '@type': 'Event', title: 'Congé', start: '2026-12-24T00:00:00', timeZone: null, showWithoutTime: true, duration: 'P2D', calendarIds: { [cal.id]: true } } } }, 's'],
      ['CalendarEvent/query', { filter: win, limit: 500 }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const ev = r.e.list?.find((x) => x.title.startsWith('Rendez-vous')), off = r.e.list?.find((x) => x.title === 'Congé');
    ok(ev && ev.utcStart === '2026-12-10T19:30:00.000Z' && ev.duration === 'PT45M' && ev.locations.l1.name === 'Clinique du Parc' && ev.description === 'Apporter la carte', 'événement créé : heure exacte, durée, lieu', JSON.stringify(ev || r.s));
    ok(off && off.showWithoutTime && off.start === '2026-12-24T00:00:00' && off.duration === 'P2D', 'événement de journées entières', JSON.stringify(off));
    r = await jmap([['CalendarEvent/set', { update: { [ev.id]: { title: 'Dentiste', start: '2026-12-11T09:00:00', timeZone: 'America/Toronto', duration: 'PT1H', locations: null } } }, 's'],
      ['CalendarEvent/query', { filter: win }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const moved = r.e.list.find((x) => x.id === ev.id);
    ok(moved?.title === 'Dentiste' && moved.utcStart === '2026-12-11T14:00:00.000Z' && moved.duration === 'PT1H' && !moved.locations, 'événement déplacé', JSON.stringify(moved || r.s));
    r = await jmap([['CalendarEvent/query', { filter: { after: '2027-02-01T00:00:00Z', before: '2027-03-01T00:00:00Z' } }, 'q']]);
    ok(r.q.total === 0, 'la période demandée est respectée');
    // Une série créée ailleurs : le serveur la déplie, chaque occurrence apparaît à sa date
    await fetch(DAV + 'demo@exemple.test/agenda/serie.ics', { method: 'PUT', headers: { Authorization: 'Basic ' + Buffer.from('demo@exemple.test:demo').toString('base64'), 'Content-Type': 'text/calendar' }, body: 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:essai\r\nBEGIN:VEVENT\r\nUID:serie-1\r\nDTSTAMP:20261101T000000Z\r\nDTSTART:20261202T150000Z\r\nDTEND:20261202T160000Z\r\nRRULE:FREQ=WEEKLY;COUNT=3\r\nSUMMARY:Cours de piano\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n' });
    r = await jmap([['CalendarEvent/query', { filter: win }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const piano = r.e.list.filter((x) => x.title === 'Cours de piano');
    ok(piano.length === 3 && piano.every((x) => x.recurrenceId || x.recurrenceRules) && new Set(piano.map((x) => x.utcStart)).size === 3, 'événement récurrent déplié en trois occurrences', JSON.stringify(piano.map((x) => x.utcStart)));
    const seriesId = piano[0].id.split('~')[0];
    r = await jmap([['CalendarEvent/set', { update: { [seriesId]: { title: 'Autre' } } }, 's']]);
    ok(/série/.test(r.s.notUpdated?.[seriesId]?.description || ''), 'une série d’événements n’est pas réécrite', JSON.stringify(r.s));
    // Un événement créé ailleurs, avec invités et rappel : renommer ne doit toucher qu'au titre.
    await put('agenda/riche.ics', 'text/calendar', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:essai', 'BEGIN:VEVENT', 'UID:evenement-riche', 'DTSTAMP:20261101T000000Z', 'DTSTART;TZID=America/Toronto:20261215T090000', 'DTEND;TZID=America/Toronto:20261215T100000', 'SUMMARY:Réunion',
      'LOCATION:Salle 2', 'ORGANIZER;CN=Léa:mailto:lea@exemple.test', 'ATTENDEE;CN=Marc;PARTSTAT=ACCEPTED:mailto:marc@exemple.test', 'CATEGORIES:Travail', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Rappel', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR']);
    const eventBefore = await rawLines('agenda/riche.ics');
    r = await jmap([['CalendarEvent/query', { filter: win }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const meeting = r.e.list.find((x) => x.title === 'Réunion');
    r = await jmap([['CalendarEvent/set', { update: { [meeting.id]: { title: 'Réunion reportée' } } }, 's']]);
    const eventAfter = await rawLines('agenda/riche.ics'), gone = lost(eventBefore, eventAfter, /^SUMMARY|^DTSTAMP|^SEQUENCE|^PRODID|^LAST-MOD/);
    ok(!gone.length && eventAfter.includes('SUMMARY:Réunion reportée'), 'renommer un événement garde invités, rappel, lieu et fuseau', JSON.stringify(gone));
    await jmap([['CalendarEvent/set', { destroy: [meeting.id] }, 's']]);
    r = await jmap([['CalendarEvent/set', { destroy: [moved.id, off.id] }, 's'], ['CalendarEvent/query', { filter: win }, 'q']]);
    ok(r.s.destroyed.length === 2 && r.q.total === 3, 'événements supprimés');
  } else console.log('  (Radicale absent : contacts et agenda non essayés)');

  // Flux en direct : un message qui arrive est signalé
  const ac = new AbortController();
  const es = await fetch(BASE + '/api/events', { headers: H(), signal: ac.signal });
  let heard = false;
  (async () => { try { for await (const chunk of es.body) if (Buffer.from(chunk).toString().includes('event: state')) heard = true; } catch {} })();
  await new Promise((res) => setTimeout(res, 1200));
  const { ImapFlow } = await import('imapflow');
  const c = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
  await c.connect(); await c.append('INBOX', 'From: x@exemple.test\r\nSubject: Arrivage\r\n\r\nBonjour\r\n'); await c.logout();
  for (let i = 0; i < 40 && !heard; i++) await new Promise((res) => setTimeout(res, 100));
  ac.abort();
  ok(heard, 'nouveau message signalé en direct');
  r = await list({ inMailbox: role('inbox').id });
  ok(r.e.list[0].subject === 'Arrivage', 'nouveau message visible sans recharger l’index', r.e.list[0].subject);
} catch (e) { failed++; console.error('ERREUR', e); }
console.log(`${passed} réussis, ${failed} échoués`);
stop();
process.exit(failed ? 1 : 0);
