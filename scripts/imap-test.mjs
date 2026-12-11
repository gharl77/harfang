// Essais du mode IMAP/SMTP contre un vrai serveur IMAP (Dovecot local, voir scripts/dev/dovecot.sh).
// Usage : scripts/dev/dovecot.sh &   puis   npm run test:imap
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed } from './dev/seed-imap.mjs';
import { reactionMime } from '../public/rsvp.js';
import { REACTION } from '../public/reaction.js';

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
  await mk('carnet/', '<a:addressbook/>', 'Carnet'); await mk('agenda/', '<c:calendar/>', 'Agenda'); await mk('autre/', '<c:calendar/>', 'Autre');
  // Une liste qui ne garde que des tâches (comme les rappels d'Apple) : pas un calendrier.
  await fetch(DAV + 'demo@exemple.test/rappels/', { method: 'MKCOL', headers: { ...auth, 'Content-Type': 'application/xml' }, body: '<?xml version="1.0"?><d:mkcol xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:set><d:prop><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Rappels</d:displayname><c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set></d:prop></d:set></d:mkcol>' });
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
  // Plus gros, ou plus petit, qu'un nombre d'octets (« Faire de la place ») : dans un dossier, puis dans tous.
  r = await jmap([['Email/query', { filter: { inMailbox: role('inbox').id }, limit: 50 }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['size'] }, 'e']]);
  const sizes = r.e.list.map((e) => e.size).sort((x, y) => y - x), cut = sizes[1];
  r = await jmap([['Email/query', { filter: { inMailbox: role('inbox').id, minSize: cut }, sort: [{ property: 'size', isAscending: false }], calculateTotal: true }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['size'] }, 'e'],
    ['Email/query', { filter: { inMailbox: role('inbox').id, maxSize: cut }, calculateTotal: true }, 'small']]);
  ok(sizes.length > 2 && r.q.total === sizes.filter((n) => n >= cut).length && r.e.list.every((e, i, l) => e.size >= cut && (!i || l[i - 1].size >= e.size)) && r.small.total === sizes.filter((n) => n < cut).length,
    'messages d’au moins (ou de moins de) tant d’octets, les plus gros d’abord', { sizes, got: r.e.list.map((e) => e.size), small: r.small.total });
  let wide;
  for (let i = 0; i < 60; i++) { wide = await jmap([['Email/query', { filter: { inMailboxOtherThan: [role('trash').id, role('junk').id], minSize: cut }, sort: [{ property: 'size', isAscending: false }], calculateTotal: true }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['size'] }, 'e']]); if (!wide.q.searching) break; await new Promise((res) => setTimeout(res, 200)); }
  ok(!wide.q.searching && wide.q.total >= r.q.total && wide.e.list.every((e, i, l) => e.size >= cut && (!i || l[i - 1].size >= e.size)), '… et dans tous les dossiers', { total: wide.q.total, got: wide.e.list.map((e) => e.size) });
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

  // Partager un dossier : les droits d'accès d'IMAP (RFC 4314), lus et écrits comme « shareWith » de JMAP.
  {
    const { levelOf, rightsOf } = await import('../public/droits.js');
    const proj = named('Projets'), ask = async () => (await jmap([['Mailbox/get', { ids: [proj.id], properties: ['name', 'shareWith', 'myRights'] }, 'm']])).m;
    let m = await ask();
    ok(session.caps.includes('urn:ietf:params:jmap:mail:share') && m.list.length === 1 && m.list[0].name === 'Projets' && m.list[0].shareWith === null && m.list[0].myRights.mayShare === true,
      'partage : le serveur sait le faire ; le dossier demandé, seul, partagé avec personne', JSON.stringify(m));
    r = await jmap([['Mailbox/set', { update: { [proj.id]: { shareWith: { 'lea@exemple.test': rightsOf('box', 'edit'), 'maude@exemple.test': rightsOf('box', 'read') } } } }, 's']]);
    const sw = (await ask()).list[0].shareWith || {};
    ok(proj.id in (r.s?.updated || {}) && Object.keys(sw).length === 2 && levelOf('box', sw['lea@exemple.test']) === 'edit' && levelOf('box', sw['maude@exemple.test']) === 'read', '… partagé avec deux personnes, à deux niveaux', JSON.stringify({ s: r.s, sw }));
    r = await jmap([['Mailbox/set', { update: { [proj.id]: { 'shareWith/maude@exemple.test': null } } }, 's'], ['Mailbox/set', { update: { [proj.id]: { shareWith: { ...sw, anyone: rightsOf('box', 'read') } } } }, 'x']]);
    m = await ask();
    ok(Object.keys(m.list[0].shareWith || {}).join() === 'lea@exemple.test' && r.x?.notUpdated?.[proj.id]?.type === 'invalidProperties', '… on retire quelqu’un ; « tout le monde » est refusé, sans rien changer', JSON.stringify({ x: r.x, sw: m.list[0].shareWith }));
    r = await jmap([['Mailbox/set', { update: { [proj.id]: { shareWith: null } } }, 's']]);
    ok((await ask()).list[0].shareWith === null, '… et plus personne', JSON.stringify(r.s));
  }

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
  r = await jmap([['Email/set', { create: { d: draft({ subject: 'Liste d’achats — été (v2)', messageId: ['essai.choisi-2026@exemple.test'] }) }, destroy: [d1] }, 's'], ['Email/query', { filter: { inMailbox: role('drafts').id }, calculateTotal: true }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: FULL, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
  const d2 = r.s.created?.d?.id, dr = r.e.list[0];
  ok(r.q.total === 1 && dr.id === d2 && dr.keywords.$draft && dr.subject.endsWith('(v2)'), 'brouillon remplacé', JSON.stringify(r.q));
  ok(dr.bcc?.[0].email === 'secret@exemple.test' && dr.attachments.some((a) => a.name === 'achats.txt') && dr.attachments.some((a) => a.cid === 'img1@harfang') && dr.bodyValues[dr.htmlBody[0].partId].value.includes('<i>liste</i>') && dr.messageId?.[0] === 'essai.choisi-2026@exemple.test', 'brouillon relu : Cci, pièces, corps, et le numéro choisi par la page', JSON.stringify(dr.attachments));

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
  ok(got && got.from[0].name === 'Camille Démo' && got.attachments.length === 2 && !got.bcc && got.messageId?.[0] === 'essai.choisi-2026@exemple.test', 'message reçu par la destinataire, sans Cci, avec son numéro', JSON.stringify([got?.bcc, got?.messageId]));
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

  // Une autre adresse d'envoi (un alias, « Envoyer en tant que » de Gmail) : ajoutée après la principale, utilisée pour envoyer,
  // gardée quand la principale change, puis retirée.
  {
    r = await jmap([['Identity/set', { create: { a: { name: 'Camille Alias', email: 'alias@exemple.test' }, b: { email: 'pas-une-adresse' }, c: { email: 'DEMO@exemple.test' }, d: { email: 'x@exemple.test, y@exemple.test' } } }, 's'], ['Identity/get', {}, 'i']]);
    const alias = r.i.list.find((i) => i.email === 'alias@exemple.test');
    ok(alias?.mayDelete && r.s.created?.a?.id === alias.id && r.s.notCreated?.b?.type === 'invalidProperties' && r.s.notCreated?.d?.type === 'invalidProperties' && r.s.created?.c?.id === me.id
      && r.i.list[0].id === me.id && r.i.list[1].id === alias.id && !r.i.list[0].mayDelete, 'autre adresse d’envoi : ajoutée après la principale ; une adresse invalide (ou deux) refusée ; la sienne reste la principale', JSON.stringify(r.s));
    r = await jmap([['Identity/set', { create: { e: { email: 'Alias@Exemple.test' } }, update: { [alias.id]: { name: 'Camille (alias)' }, [me.id]: { name: 'Camille Démo' } }, destroy: [me.id] }, 's'], ['Identity/get', {}, 'i']]);
    ok(r.s.notCreated?.e?.description === 'Cette adresse est déjà la vôtre' && r.s.updated?.[alias.id] === null && r.s.notDestroyed?.[me.id]?.type === 'forbidden'
      && r.i.list.find((i) => i.id === alias.id)?.name === 'Camille (alias)' && r.i.list[0].name === 'Camille Démo', '… en double, refusée ; son nom se change ; la principale change sans la perdre, et ne se retire pas', JSON.stringify(r.s));
    r = await jmap([['Email/set', { create: { d: draft({ subject: 'Depuis mon alias', from: [{ name: 'Camille (alias)', email: 'alias@exemple.test' }], bcc: undefined, attachments: undefined }) } }, 's']]);
    r = await jmap([['EmailSubmission/set', { create: { sub: { identityId: alias.id, emailId: r.s.created.d.id } }, onSuccessUpdateEmail: { '#sub': { mailboxIds: { [role('sent').id]: true }, keywords: { $seen: true } } } }, 'x']]);
    ok(r.x.created?.sub?.id, '… un message part de cette adresse', JSON.stringify(r.x));
    const back = cookie;
    await login('maude@exemple.test', 'demo');
    boxes = (await jmap([['Mailbox/get', {}, 'm']])).m.list;
    r = await jmap([['Email/query', { filter: { inMailbox: role('inbox').id, subject: 'Depuis mon alias' } }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['from', 'subject'] }, 'e']]);
    ok(r.e.list[0]?.from?.[0]?.email === 'alias@exemple.test' && r.e.list[0].from[0].name === 'Camille (alias)', '… et arrive de cette adresse', JSON.stringify(r.e.list));
    cookie = back;
    boxes = (await jmap([['Mailbox/get', {}, 'm']])).m.list;
    r = await jmap([['Identity/set', { destroy: [alias.id, 'autre-inconnue'] }, 's'], ['Identity/get', {}, 'i']]);
    ok(r.s.destroyed?.join() === alias.id && r.s.notDestroyed?.['autre-inconnue']?.type === 'notFound' && r.i.list.filter((i) => !i.shared).length === 1 && r.i.list[0].name === 'Camille Démo', '… puis se retire (et une inconnue ne se retire pas)', JSON.stringify(r.s));
  }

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
    // Des fiches importées : leurs usages sont écrits, et le carnet se lit par pages.
    r = await jmap([['ContactCard/set', { create: { a: { '@type': 'Card', version: '1.0', kind: 'individual', addressBookIds: { [book.id]: true }, name: { full: 'M. René Lévesque', components: [{ kind: 'title', value: 'M.' }, { kind: 'given', value: 'René' }, { kind: 'surname', value: 'Lévesque' }] }, emails: { e1: { address: 'rene@exemple.test', contexts: { work: true } } }, phones: { p1: { number: '514 555-0100', features: { mobile: true }, contexts: { private: true } } }, notes: { n1: { note: 'Dossier C:\\nouveau\nfin' } } },
      b: { '@type': 'Card', version: '1.0', kind: 'individual', addressBookIds: { [book.id]: true }, name: { full: 'Anne' } }, c: { '@type': 'Card', version: '1.0', kind: 'individual', addressBookIds: { [book.id]: true }, name: { full: 'Zoé' } } } }, 's'],
    ['ContactCard/query', { position: 0, limit: 2 }, 'q'], ['ContactCard/get', { '#ids': ref('q', 'ContactCard/query', '/ids') }, 'c'], ['ContactCard/query', { position: 2, limit: 2 }, 'p'], ['ContactCard/get', { '#ids': ref('p', 'ContactCard/query', '/ids') }, 'd']]);
    ok(r.q.ids.length === 2 && r.q.total === 3 && r.p.ids.length === 1 && r.p.position === 2 && r.c.list.map((x) => x.name.full).join() === 'Anne,M. René Lévesque' && r.d.list[0]?.name.full === 'Zoé', 'le carnet se lit page par page', JSON.stringify([r.q, r.p]));
    const made = await rawLines(Buffer.from(r.s.created.a.id, 'base64url').toString().split('/demo@exemple.test/').pop().replace(/^.*demo%40exemple\.test\//, ''));
    ok(made.some((l) => /^TEL;TYPE=HOME(,|;TYPE=)CELL:514 555-0100$/i.test(l)) && made.some((l) => /^EMAIL;.*WORK:rene@exemple\.test$/i.test(l)) && made.includes('N:Lévesque;René;;M.;'), 'une fiche importée garde prénom, nom et usages', JSON.stringify(made));
    ok(r.c.list[1].notes.n1.note === 'Dossier C:\\nouveau\nfin', 'une barre oblique inverse dans une note n’avale pas la lettre suivante', JSON.stringify(r.c.list[1].notes));
    await jmap([['ContactCard/set', { destroy: Object.values(r.s.created).map((x) => x.id) }, 's']]);

    r = await jmap([['Calendar/get', {}, 'c']]);
    const cal = r.c.list?.find((c) => c.name === 'Agenda');
    ok(cal && r.c.list.length === 2 && r.c.list.every((c) => c.myRights?.mayWriteAll !== false), 'calendriers trouvés', JSON.stringify(r.c));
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
    r = await jmap([['CalendarEvent/get', { ids: [seriesId] }, 'g'], ['CalendarEvent/set', { update: { [seriesId]: { title: 'Cours de violon' } } }, 's'], ['CalendarEvent/query', { filter: win }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const raw1 = await rawLines('agenda/serie.ics');
    ok(r.g.list[0]?.recurrenceRules?.[0]?.frequency === 'weekly' && r.g.list[0].recurrenceRules[0].count === 3 && r.s.updated && raw1.includes('RRULE:FREQ=WEEKLY;COUNT=3') && raw1.includes('SUMMARY:Cours de violon') && r.e.list.filter((x) => x.title === 'Cours de violon').length === 3, 'une série se lit et se modifie en entier', JSON.stringify([r.g.list[0], r.s, raw1]));
    r = await jmap([['CalendarEvent/set', { update: { [seriesId]: { 'recurrenceOverrides/2026-12-09T15:00:00': { excluded: true }, 'recurrenceOverrides/2026-12-16T15:00:00': { title: 'Récital', start: '2026-12-16T18:00:00' } } } }, 's'], ['CalendarEvent/query', { filter: win }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const raw2 = await rawLines('agenda/serie.ics'), dates = r.e.list.filter((x) => /violon|Récital/.test(x.title)).map((x) => x.title + ' ' + x.utcStart.slice(0, 13)).sort();
    ok(dates.join() === 'Cours de violon 2026-12-02T15,Récital 2026-12-16T18' && raw2.includes('EXDATE:20261209T150000Z') && raw2.includes('RECURRENCE-ID:20261216T150000Z'), '… une date se retire, une autre se déplace', JSON.stringify([dates, raw2, r.s]));
    r = await jmap([['CalendarEvent/set', { create: { n: { '@type': 'Event', title: 'Yoga', start: '2026-12-01T18:00:00', timeZone: 'America/Toronto', duration: 'PT1H', calendarIds: { [cal.id]: true }, recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'weekly', byDay: [{ '@type': 'NDay', day: 'tu' }], until: '2026-12-22T23:59:59' }], participants: { p1: { '@type': 'Participant', name: 'Léa', email: 'lea@exemple.test', roles: { attendee: true }, participationStatus: 'needs-action' }, p2: { '@type': 'Participant', email: 'demo@exemple.test', roles: { owner: true, attendee: true }, participationStatus: 'accepted' } } } } }, 's'], ['CalendarEvent/query', { filter: win }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const yoga = r.e.list.filter((x) => x.title === 'Yoga'), yogaId = r.s.created?.n?.id, rawYoga = (await (await fetch(new URL(Buffer.from(yogaId || '', 'base64url').toString(), DAV), { headers: davAuth })).text()).replace(/\r?\n[ \t]/g, '');
    ok(yoga.map((x) => x.utcStart.slice(0, 13)).sort().join() === '2026-12-01T23,2026-12-08T23,2026-12-15T23,2026-12-22T23' && /DTSTART;TZID=America\/Toronto:20261201T180000/.test(rawYoga) && /BEGIN:VTIMEZONE/.test(rawYoga) && /ATTENDEE;CN="?Léa"?;.*SCHEDULE-AGENT=CLIENT:mailto:lea@exemple\.test/.test(rawYoga) && /ORGANIZER;SCHEDULE-AGENT=CLIENT:mailto:demo@exemple\.test/.test(rawYoga) && /UNTIL=20261223T045959Z/.test(rawYoga), 'une série créée ici, avec un invité : à la bonne heure, fuseau décrit, le serveur n’écrit à personne', JSON.stringify([yoga.map((x) => x.utcStart), rawYoga.slice(-900), r.s]));
    // Un événement se retrouve par son numéro, où qu'il soit rangé, et change de calendrier.
    await put('agenda/nom-quelconque.ics', 'text/calendar', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:x', 'BEGIN:VEVENT', 'UID:numéro & <précis>', 'DTSTAMP:20261201T000000Z', 'DTSTART:20261210T150000Z', 'DTEND:20261210T160000Z', 'SUMMARY:Ailleurs', 'CATEGORIES:Garde', 'END:VEVENT', 'END:VCALENDAR']);
    r = await jmap([['CalendarEvent/query', { filter: { uid: 'numéro & <précis>' } }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e'], ['CalendarEvent/query', { filter: { uid: 'numéro' } }, 'n']]);
    ok(r.q.ids.length === 1 && r.e.list[0].title === 'Ailleurs' && r.n.ids.length === 0, 'un événement se retrouve par son numéro, quel que soit son fichier', JSON.stringify([r.q, r.n]));
    const there = r.q.ids[0];
    r = await jmap([['Calendar/get', { ids: null }, 'c']]);
    const other = r.c.list.find((c) => c.name === 'Autre');
    {
      r = await jmap([['CalendarEvent/set', { update: { [there]: { calendarIds: { [other.id]: true }, title: 'Déménagé' } } }, 's']]);
      const moved = await fetch(DAV + 'demo@exemple.test/autre/nom-quelconque.ics', { headers: davAuth }), left = await fetch(DAV + 'demo@exemple.test/agenda/nom-quelconque.ics', { headers: davAuth }), text = await moved.text();
      ok(r.s.updated && moved.status === 200 && left.status === 404 && /Déménagé/.test(text) && /CATEGORIES:Garde/.test(text), '… et change de calendrier, avec tout ce qu’il contient', JSON.stringify([r.s, moved.status, left.status]));
      await fetch(DAV + 'demo@exemple.test/autre/nom-quelconque.ics', { method: 'DELETE', headers: davAuth });
    }
    await jmap([['CalendarEvent/set', { destroy: [yogaId, seriesId] }, 's']]);
    await fetch(DAV + 'demo@exemple.test/agenda/serie.ics', { method: 'PUT', headers: { Authorization: 'Basic ' + Buffer.from('demo@exemple.test:demo').toString('base64'), 'Content-Type': 'text/calendar' }, body: 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:essai\r\nBEGIN:VEVENT\r\nUID:serie-1\r\nDTSTAMP:20261101T000000Z\r\nDTSTART:20261202T150000Z\r\nDTEND:20261202T160000Z\r\nRRULE:FREQ=WEEKLY;COUNT=3\r\nSUMMARY:Cours de piano\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n' });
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
    // Fuseaux d'Outlook, deux fuseaux pour un vol, et une invitation répétée rangée telle qu'elle est écrite.
    const single = (uid, ...body) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:essai', 'BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:20261101T000000Z', ...body, 'END:VEVENT', 'END:VCALENDAR'];
    await put('agenda/outlook.ics', 'text/calendar', single('outlook-1', 'SUMMARY:Appel Berlin', 'DTSTART;TZID=W. Europe Standard Time:20261216T140000', 'DTEND;TZID=W. Europe Standard Time:20261216T150000'));
    await put('agenda/vol.ics', 'text/calendar', single('vol-1', 'SUMMARY:Vol', 'DTSTART;TZID=America/Toronto:20261217T180000', 'DTEND;TZID=Europe/Paris:20261218T070000'));
    r = await jmap([['CalendarEvent/query', { filter: win }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const berlin = r.e.list.find((x) => x.title === 'Appel Berlin'), flight = r.e.list.find((x) => x.title === 'Vol');
    ok(berlin?.utcStart === '2026-12-16T13:00:00.000Z' && berlin.duration === 'PT1H', 'événement d’Outlook : à la bonne heure', JSON.stringify(berlin));
    ok(flight?.utcStart === '2026-12-17T23:00:00.000Z' && flight.duration === 'PT7H', 'événement à cheval sur deux fuseaux : la bonne durée', JSON.stringify(flight));
    const invitation = ['BEGIN:VCALENDAR', 'METHOD:REQUEST', 'VERSION:2.0', 'PRODID:-//Outlook', 'BEGIN:VTIMEZONE', 'TZID:Berlin', 'BEGIN:STANDARD', 'DTSTART:16010101T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10', 'END:STANDARD', 'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3', 'END:DAYLIGHT', 'END:VTIMEZONE',
      'BEGIN:VEVENT', 'UID:invitation-1', 'DTSTAMP:20261101T000000Z', 'SUMMARY:Suivi', 'DTSTART;TZID=Berlin:20261202T140000', 'DTEND;TZID=Berlin:20261202T150000', 'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE;TZID=Berlin:20261209T140000', 'ORGANIZER:mailto:lea@exemple.test', 'ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:demo@exemple.test', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Rappel', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const take = { '@type': 'Event', calendarIds: { [cal.id]: true }, title: 'Suivi', start: '2026-12-02T14:00:00', timeZone: null, duration: 'PT1H', icalendar: invitation };
    r = await jmap([['CalendarEvent/set', { create: { n: take } }, 's'], ['CalendarEvent/set', { create: { n: take } }, 't'], ['CalendarEvent/query', { filter: win }, 'q'], ['CalendarEvent/get', { '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]);
    const series = r.e.list.filter((x) => x.title === 'Suivi').map((x) => x.utcStart).sort();
    ok(series.join() === '2026-12-02T13:00:00.000Z,2026-12-16T13:00:00.000Z,2026-12-23T13:00:00.000Z', 'invitation répétée : toutes ses dates, sauf celle qui est annulée', JSON.stringify(series));
    ok(/existe déjà/.test(r.t.notCreated?.n?.description || ''), 'la même invitation n’est pas ajoutée deux fois', JSON.stringify(r.t));
    const kept = await rawLines('agenda/invitation-1.ics');
    ok(kept.some((l) => /^RRULE:/.test(l)) && kept.includes('TZID:Berlin') && !kept.some((l) => /^(ATTENDEE|ORGANIZER|METHOD|BEGIN:VALARM)/.test(l)), '… sans invités ni rappel : le serveur n’écrit à personne', JSON.stringify(kept));
    for (const f of ['outlook', 'vol', 'invitation-1']) await fetch(DAV + `demo@exemple.test/agenda/${f}.ics`, { method: 'DELETE', headers: davAuth });
    r = await jmap([['CalendarEvent/set', { destroy: [moved.id, off.id] }, 's'], ['CalendarEvent/query', { filter: win }, 'q']]);
    ok(r.s.destroyed.length === 2 && r.q.total === 3, 'événements supprimés');

    // Tâches : celles du serveur d'agenda (VTODO), que vos autres appareils voient aussi.
    r = await jmap([['TaskList/get', {}, 'l']]);
    const lists = r.l.list || [], reminders = lists.find((x) => x.name === 'Rappels');
    ok(session.caps.includes('urn:ietf:params:jmap:tasks') && reminders?.isDefault && lists[0] === reminders && !lists.some((x) => x.keptBy), 'listes de tâches du serveur d’agenda : celle des rappels d’abord', JSON.stringify(lists));
    r = await jmap([['Task/set', { create: {
      a: { title: 'Payer l’électricité', due: '2026-12-10T00:00:00', showWithoutTime: true, priority: 1, description: 'Avant le 10', taskListIds: { [reminders.id]: true } },
      b: { title: 'Rappeler le plombier', due: '2026-12-11T16:00:00', timeZone: 'America/Toronto', showWithoutTime: false, recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'weekly' }] } } }, 's'],
      ['Task/query', { filter: { progress: ['needs-action', 'in-process'] }, sort: [{ property: 'due', isAscending: true }] }, 'q'], ['Task/get', { '#ids': ref('q', 'Task/query', '/ids') }, 'g']]);
    const [bill, plumber] = r.g.list || [], rawTask = async (id) => (await (await fetch(new URL(Buffer.from(String(id).split('~')[0], 'base64url').toString(), DAV), { headers: davAuth })).text()).replace(/\r?\n[ \t]/g, '');
    const rawB = await rawTask(plumber?.id);
    ok(bill?.title === 'Payer l’électricité' && bill.showWithoutTime && bill.due === '2026-12-10T00:00:00' && bill.priority === 1 && bill.description === 'Avant le 10' && plumber?.due === '2026-12-11T16:00:00' && plumber.timeZone === 'America/Toronto'
      && plumber.recurrenceRules?.[0]?.frequency === 'weekly' && /DUE;TZID=America\/Toronto:20261211T160000/.test(rawB) && /BEGIN:VTIMEZONE/.test(rawB) && /RRULE:FREQ=WEEKLY/.test(rawB) && /\/rappels\//.test(Buffer.from(plumber.id.split('~')[0], 'base64url').toString()),
      'tâches créées sur le serveur d’agenda : un jour, une heure dans son fuseau, une répétition ; sans liste dite, dans celle des rappels', JSON.stringify([r.s, r.g]));
    r = await jmap([['Task/set', { update: { [bill.id]: { progress: 'completed' } } }, 's'], ['Task/query', { filter: { progress: ['needs-action', 'in-process'] } }, 'q'], ['Task/query', { filter: { progress: ['completed'] }, sort: [{ property: 'updated', isAscending: false }] }, 'd']]);
    const rawA = await rawTask(bill.id);
    ok(bill.id in (r.s.updated || {}) && r.q.ids.join() === plumber.id && r.d.ids.includes(bill.id) && /STATUS:COMPLETED/.test(rawA) && /\nCOMPLETED:\d{8}T\d{6}Z/.test(rawA) && /PERCENT-COMPLETE:100/.test(rawA), '… cochée : faite sur le serveur, et seulement parmi les faites', JSON.stringify([r, rawA]));
    await put('rappels/ailleurs.ics', 'text/calendar', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:essai', 'BEGIN:VTODO', 'UID:tache-ailleurs', 'DTSTAMP:20261101T000000Z', 'SUMMARY:Arroser les plantes', 'DUE;VALUE=DATE:20261212', 'CATEGORIES:Maison', 'X-APPLE-SORT-ORDER:3',
      'RELATED-TO;RELTYPE=PARENT:tache-mere', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Rappel', 'TRIGGER;VALUE=DATE-TIME:20261212T130000Z', 'END:VALARM', 'END:VTODO', 'END:VCALENDAR']);
    const todoBefore = await rawLines('rappels/ailleurs.ics');
    r = await jmap([['Task/query', { filter: { uid: 'tache-ailleurs' } }, 'q'], ['Task/get', { '#ids': ref('q', 'Task/query', '/ids') }, 'g']]);
    const plants = r.g.list?.[0];
    r = await jmap([['Task/set', { update: { [plants?.id]: { title: 'Arroser les plantes du salon' } } }, 's']]);
    const todoAfter = await rawLines('rappels/ailleurs.ics'), dropped = lost(todoBefore, todoAfter, /^SUMMARY|^DTSTAMP|^PRODID|^LAST-MOD/);
    ok(plants?.title === 'Arroser les plantes' && plants.relatedTo?.['tache-mere'] && !dropped.length && todoAfter.includes('SUMMARY:Arroser les plantes du salon'), 'renommer une tâche venue d’ailleurs garde rappel, catégorie, parent et le reste', JSON.stringify([plants, dropped, r.s]));
    r = await jmap([['Task/set', { destroy: [bill.id, plumber.id, plants.id] }, 's'], ['Task/query', {}, 'q']]);
    ok(r.s.destroyed?.length === 3 && r.q.total === 0 && !fs.existsSync(path.join(data, 'taches')), 'tâches supprimées ; Harfang n’en a rien gardé pour lui', JSON.stringify(r));

    // Un serveur JMAP sans tâches, avec un serveur d'agenda (CALDAV_URL) qui en a : Harfang s'y présente comme au serveur JMAP.
    {
      const MOCK = 18791, VIA = 18792, viaData = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-jmap-dav-')), H2 = { 'X-Harfang': '1', 'Content-Type': 'application/json' };
      start('scripts/mock-jmap.mjs', { MOCK_PORT: String(MOCK), MOCK_WITHOUT: 'tasks' });
      start('server.js', { PORT: String(VIA), DATA_DIR: viaData, JMAP_URL: `http://127.0.0.1:${MOCK}`, IMAP_HOST: '', CALDAV_URL: DAV, CARDDAV_URL: '', LOG_LEVEL: 'warn' });
      for (let i = 0; i < 60 && !((await reachable(MOCK)) && (await reachable(VIA))); i++) await new Promise((res) => setTimeout(res, 100));
      const entered = await fetch(`http://127.0.0.1:${VIA}/api/login`, { method: 'POST', headers: H2, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo' }) }), c2 = entered.headers.get('set-cookie')?.split(';')[0] || '';
      const caps2 = (await (await fetch(`http://127.0.0.1:${VIA}/api/session`, { headers: { ...H2, Cookie: c2 } })).json()).caps || [];
      const said = (await (await fetch(`http://127.0.0.1:${VIA}/api/jmap`, { method: 'POST', headers: { ...H2, Cookie: c2 }, body: JSON.stringify({ methodCalls: [['TaskList/get', {}, 'l'], ['Task/set', { create: { n: { title: 'Par le serveur JMAP' } } }, 's']] }) })).json()).methodResponses || [];
      const made = said[1]?.[1]?.created?.n?.id, there = made && (await fetch(new URL(Buffer.from(made, 'base64url').toString(), DAV), { headers: davAuth })).status;
      ok(entered.status === 200 && caps2.includes('urn:ietf:params:jmap:tasks') && said[0]?.[1]?.list?.[0]?.name === 'Rappels' && there === 200 && !fs.existsSync(path.join(viaData, 'taches')), 'serveur JMAP sans tâches : celles du serveur d’agenda (CALDAV_URL), avec le même accès', JSON.stringify([entered.status, caps2, said]));
      if (made) await fetch(new URL(Buffer.from(made, 'base64url').toString(), DAV), { method: 'DELETE', headers: davAuth });
    }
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

  // Un autre logiciel marque des messages non lus « supprimés » sans les effacer : la liste ne les montre pas, le nombre de non lus
  // (le titre de la fenêtre) ne les compte pas non plus.
  const unreadNow = async () => (await jmap([['Mailbox/get', { properties: ['role', 'unreadEmails', 'totalEmails'] }, 'm']])).m.list.find((x) => x.role === 'inbox');
  const u0 = await unreadNow();
  const ghost = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
  await ghost.connect();
  for (const n of [1, 2]) await ghost.append('INBOX', `From: x@exemple.test\r\nSubject: Fantome ${n}\r\n\r\nBonjour\r\n`, ['\\Deleted']);
  r = await list({ inMailbox: role('inbox').id });
  const u1 = await unreadNow();
  ok(!r.e.list.some((e) => /Fantome/.test(e.subject)) && u1.unreadEmails === u0.unreadEmails && u1.totalEmails === u0.totalEmails, 'messages marqués supprimés par un autre logiciel : ni montrés ni comptés comme non lus', { u0, u1 });
  await ghost.mailboxOpen('INBOX'); const gone = await ghost.search({ deleted: true }, { uid: true }); if (gone.length) await ghost.messageDelete(gone, { uid: true }); await ghost.logout();

  // Courriels de vieux logiciels : alphabets absents, inconnus ou faux, octets bruts, lignes coupées, pièces sans nom.
  const L1 = (s) => Buffer.from(s, 'latin1'), U8 = (s) => Buffer.from(s, 'utf8'), mix = (...p) => Buffer.concat(p.map((x) => (typeof x === 'string' ? L1(x.replace(/\n/g, '\r\n')) : x)));
  const aged = (subject, head, body, from = 'X <x@exemple.test>') => mix('From: ', from, '\nTo: demo@exemple.test\nSubject: ', subject, `\nDate: Mon, 30 Nov 2026 10:00:00 -0500\nMIME-Version: 1.0\n${head}\n\n`, body, '\n');
  const nested = (subject, head, body = 'contenu') => mix('From: X <x@exemple.test>\nSubject: ', subject, '\nDate: Mon, 30 Nov 2026 10:00:00 -0500\nMIME-Version: 1.0\nContent-Type: multipart/mixed; boundary=b\n\n--b\nContent-Type: text/plain\n\nBonjour\n--b\n', head, '\n\n', body, '\n--b--\n');
  const FR = 'Été à Montréal : façade', head8 = (cs) => `Content-Type: text/plain${cs ? `; charset=${cs}` : ''}\nContent-Transfer-Encoding: 8bit`;
  const alphabets = [['us-ascii', L1(FR), FR], ['', L1(FR), FR], ['', U8(FR + ' œuvre'), FR + ' œuvre'], ['x-unknown', L1(FR), FR], ['unknown-8bit', U8(FR), FR], ['utf-8', L1(FR), FR], ['iso-8859-1', L1(FR), FR], ['utf-8', U8(FR), FR]];
  const mails = [...alphabets.map(([cs, body], i) => aged('Alphabet ' + i, head8(cs), body)),
    aged('Page 1', 'Content-Type: text/html\nContent-Transfer-Encoding: 8bit', mix('<html><head><meta charset="windows-1251"></head><body>', Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]), '</body></html>')),
    aged(L1('Objet brut é'), head8('utf-8'), U8('x'), L1('"René, Côté" <r@exemple.test>')),
    aged('Coulant', 'Content-Type: text/plain; charset=utf-8; format=flowed\nContent-Transfer-Encoding: 8bit', U8('Une phrase coupée \r\nen deux.\r\n> Une citation \r\n> coupée.\r\n')),
    nested('Nom brut', mix('Content-Type: application/pdf\nContent-Disposition: attachment; filename="', L1('résumé.pdf'), '"')),
    nested('Courriel joint', 'Content-Type: message/rfc822\nContent-Disposition: attachment', 'From: B <b@exemple.test>\nSubject: =?utf-8?Q?Devis_=C3=A9t=C3=A9_1/2?=\n\nTexte joint'),
    nested('Signature jointe', 'Content-Type: application/pkcs7-signature; name=smime.p7s\nContent-Disposition: attachment; filename=smime.p7s'),
    nested('Voix dans le texte', 'Content-Type: audio/amr; name=voix.amr\nContent-Disposition: inline; filename=voix.amr'),
    aged('Markdown', 'Content-Type: text/markdown; charset=utf-8\nContent-Transfer-Encoding: 8bit', U8('# Été\n\n* un'))];
  // Une réaction d'un emoji, au format de Gmail.
  mails.push(reactionMime({ from: { name: 'Maude', email: 'maude@exemple.test' }, to: [{ email: 'demo@exemple.test' }], subject: 'RE: Photos du chalet', emoji: '👍', text: '👍\r\n\r\nMaude a réagi.\r\n',
    html: '<p>👍</p><p>Maude a réagi.</p>', inReplyTo: 'photos@exemple.test' }));
  const put2 = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
  await put2.connect();
  for (const m of mails) await put2.append('INBOX', m);
  await put2.logout();
  r = await jmap([['Email/query', { filter: { inMailbox: role('inbox').id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 60 }, 'q'],
    ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: FULL, fetchTextBodyValues: true, fetchHTMLBodyValues: true }, 'e']]);
  const found = (re) => r.e.list.find((e) => re.test(e.subject)), textOf = (e) => Object.values(e?.bodyValues || {}).map((v) => v.value).join('');
  const wrong = alphabets.map(([cs, , want], i) => [cs, textOf(found(new RegExp(`^Alphabet ${i}$`))).trim(), want, found(new RegExp(`^Alphabet ${i}$`))?.preview]).filter(([, got, want, preview]) => got !== want || preview !== want);
  ok(!wrong.length, 'accents : alphabet absent, inconnu ou faux, dans le texte comme dans l’aperçu', JSON.stringify(wrong));
  ok(/Привет/.test(textOf(found(/^Page 1$/))), 'l’alphabet que dit la page elle-même', textOf(found(/^Page 1$/)));
  ok(found(/^Objet brut é$/)?.from[0].name === 'René, Côté', 'objet et nom écrits en octets bruts', JSON.stringify(r.e.list.map((e) => [e.subject, e.from?.[0]?.name]).slice(0, 8)));
  ok(/Une phrase coupée en deux\.\r?\n> Une citation coupée\./.test(textOf(found(/^Coulant$/))), 'texte « coulant » : lignes recollées', textOf(found(/^Coulant$/)));
  ok(found(/^Nom brut$/)?.attachments[0]?.name === 'résumé.pdf', 'nom de pièce écrit en octets bruts', JSON.stringify(found(/^Nom brut$/)?.attachments));
  ok(found(/^Courriel joint$/)?.attachments[0]?.name === 'Devis été 1 2.eml', 'un courriel joint prend le nom de son objet', JSON.stringify(found(/^Courriel joint$/)?.attachments));
  const clip = (re) => found(re)?.hasAttachment;
  const rx = found(/^RE: Photos du chalet$/), rxPart = rx?.attachments?.[0];
  ok(rx?.attachments?.length === 1 && rxPart.type === REACTION && rxPart.disposition == null && rx.hasAttachment === false && rx.inReplyTo?.join() === 'photos@exemple.test'
    && rx.textBody?.length === 1 && rx.htmlBody?.length === 1 && /👍/.test(textOf(rx)), 'réaction (le format de Gmail) : sa partie se lit à part, sans trombone ; le texte reste pour les autres', JSON.stringify(rx && { attachments: rx.attachments, hasAttachment: rx.hasAttachment, inReplyTo: rx.inReplyTo }));
  ok(clip(/^Courriel joint$/) === true && clip(/^Signature jointe$/) === false && clip(/^Voix dans le texte$/) === true && clip(/^Markdown$/) === false && /^# Été \* un/.test(found(/^Markdown$/)?.preview || ''), 'trombone : pas pour une signature, mais pour un son placé dans le texte ; aperçu d’un texte d’un autre genre', JSON.stringify([clip(/^Signature jointe$/), clip(/^Voix dans le texte$/), clip(/^Markdown$/), found(/^Markdown$/)?.preview]));
  {
  // Un en-tête répété, tous ses exemplaires, dans l'ordre : celui du dessus vient du serveur.
  const put3 = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: 'demo@exemple.test', pass: 'demo' }, logger: false });
  await put3.connect();
  await put3.append('INBOX', 'Authentication-Results: mx.exemple.test;\r\n dmarc=fail (p=reject)\r\nAuthentication-Results: pirate.test; dmarc=pass\r\nFrom: B <info@banque.test>\r\nSubject: Tetes\r\nMessage-ID: <tetes@x>\r\n\r\nx\r\n');
  await put3.logout();
  r = await jmap([['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { subject: 'Tetes' }] } }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['subject', 'header:Authentication-Results:all', 'header:List-Unsubscribe:asURLs'] }, 'e']]);
  const heads = r.e.list[0]?.['header:Authentication-Results:all'];
  ok(heads?.length === 2 && /^mx\.exemple\.test; dmarc=fail/.test(heads[0]) && /^pirate/.test(heads[1]) && r.e.list[0]['header:List-Unsubscribe:asURLs'] === null, 'en-tête répété : tous ses exemplaires, dans l’ordre', JSON.stringify(r.e.list));
  // Un en-tête précis se cherche, et ceux de beaucoup de messages viennent d'un coup.
  r = await jmap([['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { header: ['List-Unsubscribe'] }] } }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['subject', 'header:List-Unsubscribe:asURLs'] }, 'e'],
    ['Email/query', { filter: { inMailbox: role('inbox').id }, limit: 200 }, 'q2'], ['Email/get', { '#ids': ref('q2', 'Email/query', '/ids'), properties: ['subject', 'inReplyTo', 'header:List-Unsubscribe:asURLs', 'header:List-Id:asText'] }, 'e2']]);
  const lists = r.e.list, every = r.e2.list, reply = every.find((x) => x.inReplyTo?.length);
  ok(lists.length > 0 && lists.every((x) => x['header:List-Unsubscribe:asURLs']?.length) && every.length === r.q2.ids.length && every.filter((x) => x['header:List-Unsubscribe:asURLs']?.length).length === lists.length, 'les messages qui disent comment se désabonner se trouvent, sans lire les autres', JSON.stringify([lists.length, every.length]));
  // Infolettres et personnes : venu ou non d'une liste de diffusion.
  {
    const LISTED = [{ header: ['List-Id'] }, { header: ['List-Unsubscribe'] }], listed = (x) => x['header:List-Unsubscribe:asURLs']?.length || x['header:List-Id:asText'];
    const both = await jmap([['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { operator: 'OR', conditions: LISTED }] }, limit: 200 }, 'a'],
      ['Email/get', { '#ids': ref('a', 'Email/query', '/ids'), properties: ['header:List-Unsubscribe:asURLs', 'header:List-Id:asText'] }, 'ea'],
      ['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { operator: 'NOT', conditions: LISTED }] }, limit: 200 }, 'b'],
      ['Email/get', { '#ids': ref('b', 'Email/query', '/ids'), properties: ['header:List-Unsubscribe:asURLs', 'header:List-Id:asText'] }, 'eb']]);
    ok(both.ea.list.length > 0 && both.ea.list.every(listed) && both.eb.list.length > 0 && !both.eb.list.some(listed) && both.ea.list.length + both.eb.list.length === every.length,
      'filtres « Infolettres » et « Personnes » : ce qui vient d’une liste, et le reste, sans rien perdre', JSON.stringify([both.ea.list.length, both.eb.list.length, every.length]));
  }
  r = await jmap([['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: role('inbox').id }, { header: ['In-Reply-To', `<${reply?.inReplyTo[0]}>`] }] } }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['subject', 'inReplyTo'] }, 'e']]);
  ok(reply && r.e.list.length > 0 && r.e.list.every((x) => x.inReplyTo.includes(reply.inReplyTo[0])), '… une réponse se trouve à ce à quoi elle répond', JSON.stringify(r.e.list));
  // Un message tout fait (réponse à une invitation) : déposé, rangé, envoyé tel quel.
  const raw = ['From: Camille <demo@exemple.test>', 'To: lea@exemple.test', 'Subject: Accepte', 'Message-ID: <rsvp1@exemple.test>', 'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="b"', '', '--b', 'Content-Type: text/plain', '', 'oui', '--b', 'Content-Type: text/calendar; charset=utf-8; method=REPLY', '', 'BEGIN:VCALENDAR', 'METHOD:REPLY', 'END:VCALENDAR', '--b--', ''].join('\r\n');
  const up = await (await fetch(BASE + '/api/upload', { method: 'POST', headers: { ...H(), 'Content-Type': 'message/rfc822' }, body: raw })).json();
  r = await jmap([['Email/import', { emails: { r: { blobId: up.blobId, mailboxIds: { [role('drafts').id]: true }, keywords: { $draft: true, $seen: true } } } }, 'i']]);
  const made = r.i.created?.r?.id, sentBox = role('sent').id;
  r = await jmap([['EmailSubmission/set', { create: { x: { emailId: made } }, onSuccessUpdateEmail: { '#x': { mailboxIds: { [sentBox]: true }, keywords: { $seen: true } } } }, 'x']]);
  const was = r.x;
  r = await jmap([['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: sentBox }, { subject: 'Accepte' }] } }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['subject', 'attachments', 'keywords', 'blobId'] }, 'e']]);
  const whole = r.e.list[0] && await (await fetch(`${BASE}/api/blob/${r.e.list[0].blobId}/m.eml?type=message/rfc822&dl=1`, { headers: H() })).text();
  ok(made && was.created?.x && r.e.list.length === 1 && /method=REPLY/.test(whole || ''), 'un message tout fait se range et part tel quel', JSON.stringify([made, was, r.e.list]));
  ok((await jmap([['Email/import', { emails: { r: { blobId: 'inconnu', mailboxIds: { [role('drafts').id]: true } } } }, 'i']])).i.notCreated?.r?.type === 'blobNotFound', '… et un dépôt inconnu est refusé');
  // Envoi retenu par Harfang, puis fait, ou annulé.
  const draft = async (subject) => (await jmap([['Email/set', { create: { d: { mailboxIds: { [role('drafts').id]: true }, keywords: { $draft: true, $seen: true }, from: [{ email: 'demo@exemple.test' }], to: [{ email: 'lea@exemple.test' }], subject, bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']])).s.created.d.id;
  const holdOf = (id, what, body = {}) => fetch(`${BASE}/api/hold/${id}${what}`, { method: 'POST', headers: H(), body: JSON.stringify(body) }).then(async (x) => [x.status, await x.json()]);
  const call = (emailId) => ({ seconds: 2, using: [], methodCalls: [['EmailSubmission/set', { create: { sub: { emailId } }, onSuccessUpdateEmail: { '#sub': { mailboxIds: { [sentBox]: true }, keywords: { $seen: true } } } }, 'x']] });
  const there = async (subject, box) => (await jmap([['Email/query', { filter: { operator: 'AND', conditions: [{ inMailbox: box }, { subject }] } }, 'q']])).q.ids.length;
  const A1 = 'a'.repeat(24), B1 = 'b'.repeat(24), C1 = 'c'.repeat(24);
  await holdOf(A1, '', call(await draft('Retenu un'))); await holdOf(B1, '', call(await draft('Retenu deux')));
  const early = await there('Retenu un', sentBox), cancel = await holdOf(B1, '/cancel'), done = await holdOf(A1, '/result');
  ok(early === 0 && cancel[1].cancelled === true && done[1].methodResponses?.[0]?.[1]?.created?.sub && await there('Retenu un', sentBox) === 1, 'envoi retenu : il part à l’heure dite', JSON.stringify([early, cancel, done]));
  await new Promise((res) => setTimeout(res, 2500));
  ok(await there('Retenu deux', sentBox) === 0 && await there('Retenu deux', role('drafts').id) === 1 && (await holdOf(B1, '', call('x')))[0] === 409 && (await holdOf(A1, '/cancel'))[1].cancelled === false, '… annulé, il ne part pas ; parti, il ne s’annule plus');
  ok((await holdOf(C1, '', { seconds: 2, methodCalls: [['Email/set', { destroy: ['x'] }, 's']] }))[0] === 400 && (await holdOf(C1, '/now'))[0] === 404, '… et rien d’autre qu’un envoi ne peut être retenu');
  }
  // ----- La mémoire gardée sur le disque (lib/memoire.js) : un second Harfang, arrêté puis relancé sur le même dossier de données, comme
  // lors d'une mise à jour. Ce qui a changé sur le serveur pendant l'arrêt se voit ; le reste n'est pas relu. -----
  {
    const { ImapFlow } = await import('imapflow');
    const WHO = 'memoire@exemple.test', MP = PORT + 7, MB = `http://127.0.0.1:${MP}`;
    const direct = new ImapFlow({ host: '127.0.0.1', port: IMAP, secure: false, doSTARTTLS: false, auth: { user: WHO, pass: 'demo' }, logger: false });
    await direct.connect();
    if ((await direct.mailboxOpen('INBOX')).exists) await direct.messageDelete('1:*');
    const at = (i) => new Date(Date.now() - (50 - i) * 3600e3);
    const mail = (i) => Buffer.from([`From: Expediteur ${i} <e${i}@exemple.test>`, `To: ${WHO}`, `Subject: Memoire ${String(i).padStart(2, '0')}`, `Message-ID: <mem${i}@exemple.test>`, `Date: ${at(i).toUTCString()}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', '', `Texte du message ${i}.`, ''].join('\r\n'));
    for (let i = 1; i <= 30; i++) await direct.append('INBOX', mail(i), i % 3 ? ['\\Seen'] : [], at(i));
    const data2 = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-memoire-')), data3 = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-memoire-'));
    const base = { PORT: String(MP), DATA_DIR: data2, JMAP_URL: '', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(IMAP), IMAP_SECURITY: 'none', SMTP_PORT: String(SINK), SMTP_SECURITY: 'none', SIEVE_PORT: String(IMAP + 3047), LOG_LEVEL: 'debug' };
    const launch = async (more = {}) => {
      const k = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, ...base, ...more }, stdio: ['ignore', 'pipe', 'pipe'] });
      kids.push(k); k.out = '';
      k.stdout.on('data', (d) => { k.out += d; }); k.stderr.on('data', (d) => { k.out += d; });
      for (let i = 0; i < 80 && !(await reachable(MP)); i++) await new Promise((r) => setTimeout(r, 100));
      return k;
    };
    const halt = (k) => new Promise((done) => { k.once('exit', done); k.kill('SIGTERM'); });
    let mc = '';
    const post = async (p, body) => {
      const r = await fetch(MB + p, { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', ...(mc ? { Cookie: mc } : {}) }, body: JSON.stringify(body) });
      if (p === '/api/login' && r.ok) mc = r.headers.get('set-cookie').split(';')[0];
      return [r.status, await r.json().catch(() => null)];
    };
    const inbox = async () => {
      const [, m] = await post('/api/jmap', { methodCalls: [['Mailbox/get', {}, 'm']] });
      const box = m.methodResponses[0][1].list.find((b) => b.role === 'inbox');
      const [, r] = await post('/api/jmap', { methodCalls: [['Email/query', { filter: { inMailbox: box.id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 100 }, 'q'], ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['subject', 'keywords', 'preview'] }, 'e']] });
      return Object.fromEntries(r.methodResponses[1][1].list.map((e) => [e.subject, e]));
    };
    const files = () => { try { return fs.readdirSync(path.join(data2, 'memoire')).filter((f) => f.endsWith('.bin')).map((f) => path.join(data2, 'memoire', f)); } catch { return []; } };
    const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    const lines = (k) => k.out.split('\n').filter((l) => /imap\.(memoire|index)/.test(l)).map((l) => l.slice(25, 160));

    let k = await launch();
    ok((await post('/api/login', { username: WHO, password: 'demo' }))[0] === 200, 'mémoire : connexion à un second Harfang');
    const before = await inbox();
    await halt(k);
    const [file] = files(), raw = file ? fs.readFileSync(file) : Buffer.alloc(0);
    ok(Object.keys(before).length === 30 && files().length === 1 && (fs.statSync(file).mode & 0o777) === 0o600 && raw.subarray(0, 4).toString() === 'HFM1' && !raw.includes('Memoire') && !raw.includes('exemple.test')
      && /imap\.memoire-gardee/.test(k.out) && /imap\.index /.test(k.out), 'mémoire : gardée à l’arrêt, chiffrée, dans un fichier à soi', [Object.keys(before).length, files(), lines(k)]);
    // Pendant l'arrêt, un autre logiciel lit un message, en efface un autre ; un nouveau arrive.
    await direct.mailboxOpen('INBOX');
    const uidOf = async (s) => (await direct.search({ subject: s }, { uid: true }))[0];
    await direct.messageFlagsAdd(String(await uidOf('Memoire 03')), ['\\Seen'], { uid: true });
    await direct.messageDelete(String(await uidOf('Memoire 05')), { uid: true });
    await direct.append('INBOX', mail(31), [], at(31));
    k = await launch();
    const after = await inbox(); // la même session, comme après une mise à jour : sans se reconnecter
    ok(/imap\.memoire-lue/.test(k.out) && !/imap\.index /.test(k.out), 'mémoire : relue au redémarrage ; le dossier n’est pas relu en entier', lines(k));
    ok(Object.keys(after).length === 30 && after['Memoire 31'] && !after['Memoire 05'] && after['Memoire 03']?.keywords?.$seen && !after['Memoire 06']?.keywords?.$seen && after['Memoire 07']?.keywords?.$seen
      && /Texte du message 10/.test(after['Memoire 10']?.preview || ''), 'mémoire : ce qui a changé pendant l’arrêt se voit (arrivé, effacé, lu)', ['03', '06', '07', '10', '31'].map((n) => [n, Object.keys(after['Memoire ' + n]?.keywords || {}).join('+'), after['Memoire ' + n]?.preview]));
    // Harfang en marche : une marque posée ailleurs, puis un message qui arrive ; les deux se voient.
    await direct.messageFlagsAdd(String(await uidOf('Memoire 06')), ['\\Seen'], { uid: true });
    await direct.append('INBOX', mail(32), [], at(32));
    const live = await inbox();
    ok(Object.keys(live).length === 31 && live['Memoire 06']?.keywords?.$seen && live['Memoire 32'], 'IMAP : un message lu ailleurs se voit lu, même si un autre arrive ensuite', Object.keys(live['Memoire 06']?.keywords || {}));
    // Un mauvais mot de passe ne la lit pas, et n'y touche pas.
    const kept = sha(file), mine = mc;
    mc = '';
    ok((await post('/api/login', { username: WHO, password: 'mauvais' }))[0] === 401 && sha(file) === kept && files().length === 1, 'mémoire : un mauvais mot de passe n’y touche pas');
    mc = mine;
    await halt(k);
    ok(files().length === 1 && sha(file) !== kept && /imap\.memoire-illisible[^\n]*autre clé/.test(k.out), 'mémoire : réécrite à l’arrêt ; illisible avec un mauvais mot de passe', lines(k));
    // La clé d'un autre serveur ne la lit pas : tout est relu, comme avant.
    const was = sha(file);
    k = await launch({ SESSION_SECRET: 'une autre clé de serveur' });
    mc = '';
    await post('/api/login', { username: WHO, password: 'demo' });
    const other = await inbox();
    await halt(k);
    // (Le nom même du fichier dépend de la clé : l'autre serveur ne le trouve pas, et le laisse.)
    ok(Object.keys(other).length === 31 && !/imap\.memoire-lue/.test(k.out) && /imap\.index /.test(k.out) && files().length === 2 && files().includes(file) && sha(file) === was, 'mémoire : la clé d’un autre serveur ne la trouve pas ; tout est relu, et la sienne reste', lines(k));
    // MAIL_MEMORY=off : aucune.
    k = await launch({ DATA_DIR: data3, MAIL_MEMORY: 'off' });
    mc = '';
    await post('/api/login', { username: WHO, password: 'demo' });
    const none = await inbox();
    await halt(k);
    ok(Object.keys(none).length === 31 && !fs.existsSync(path.join(data3, 'memoire')), 'mémoire : MAIL_MEMORY=off n’en garde aucune');
    await direct.logout();
    for (const d of [data2, data3]) fs.rmSync(d, { recursive: true, force: true });
  }
} catch (e) { failed++; console.error('ERREUR', e); }
console.log(`${passed} réussis, ${failed} échoués`);
stop();
process.exit(failed ? 1 : 0);
