// Faux serveur JMAP (sous-ensemble de ce que Harfang utilise) pour la démo et les tests.
// Compte : demo@exemple.test / demo. Rien n'est conservé à l'arrêt.
import http from 'node:http';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { startOf } from '../public/alarms.js';
import { isSeries, occurrences } from '../public/recur.js';

const PORT = Number(process.env.MOCK_PORT) || 8790;
const ACC = 'a1';
// MOCK_SHARED : une boîte partagée avec la personne (« info@exemple.test »), un second compte que le serveur lui ouvre. Chaque compte a
// ses dossiers, ses messages et ses pièces : une pièce demandée au mauvais compte est introuvable, comme sur un vrai serveur.
const SH = process.env.MOCK_SHARED ? 'a2' : '';
let cur = ACC; // le compte de l'appel en cours
const owner = new Map(); // pièce → compte, quand ce n'est pas celui de la personne
const ownerOf = (id) => owner.get(id) || ACC;
const ME = { name: 'Camille Tremblay', email: 'demo@exemple.test' };
// L'annuaire du serveur (JMAP Sharing, RFC 9670) : avec qui partager un dossier ou un calendrier.
const PRINCIPALS = [{ id: 'p0', type: 'individual', ...ME }, { id: 'p1', type: 'individual', name: 'Maude Gagnon', email: 'maude@exemple.test' },
  { id: 'p2', type: 'individual', name: 'Olivier Roy', email: 'olivier@exemple.test' }, { id: 'p3', type: 'individual', name: 'Léa Fortin', email: 'lea@exemple.test' },
  { id: 'p4', type: 'group', name: 'Famille', email: 'famille@exemple.test' }];
const calShares = new Map();
const AUTH = 'Basic ' + Buffer.from('demo@exemple.test:demo').toString('base64');

let state = 1;
const listeners = new Set();
function bump() {
  state += 1;
  const data = JSON.stringify({ '@type': 'StateChange', changed: Object.fromEntries([ACC, SH].filter(Boolean).map((a) => [a, { Email: String(state), Mailbox: String(state), Thread: String(state) }])) });
  for (const res of [...listeners]) res.tell(`event: state\ndata: ${data}\n\n`);
}

let mailboxes = [
  { id: 'm-inbox', name: 'Inbox', role: 'inbox', parentId: null, sortOrder: 1 },
  { id: 'm-drafts', name: 'Drafts', role: 'drafts', parentId: null, sortOrder: 2 },
  { id: 'm-sent', name: 'Sent Items', role: 'sent', parentId: null, sortOrder: 3 },
  // MOCK_ARCHIVE=all : comme Gmail, « Tous les messages » tient lieu d'archives ; MOCK_ARCHIVE=none : pas d'archives du tout.
  ...(process.env.MOCK_ARCHIVE === 'none' ? [] : [{ id: 'm-archive', name: process.env.MOCK_ARCHIVE === 'all' ? 'Tous les messages' : 'Archive', role: process.env.MOCK_ARCHIVE || 'archive', parentId: null, sortOrder: 4 }]),
  { id: 'm-junk', name: 'Junk Mail', role: 'junk', parentId: null, sortOrder: 5 },
  { id: 'm-trash', name: 'Deleted Items', role: 'trash', parentId: null, sortOrder: 6 },
  { id: 'm-proj', name: process.env.MOCK_LANG === 'en' ? 'Projects' : 'Projets', role: null, parentId: null, sortOrder: 10 },
  { id: 'm-chalet', name: process.env.MOCK_LANG === 'en' ? 'Cottage' : 'Chalet', role: null, parentId: 'm-proj', sortOrder: 10 },
  { id: 'm-fact', name: process.env.MOCK_LANG === 'en' ? 'Bills' : 'Factures', role: null, parentId: null, sortOrder: 10 },
];
const blobs = new Map();
let emails = new Map();
const senders = []; // les autres adresses d'envoi (Identity/set)
let seq = 0;
const nid = (p) => p + (++seq).toString(36);

function addBlob(type, data) {
  const id = 'b' + crypto.randomBytes(6).toString('hex');
  blobs.set(id, { type, data: Buffer.isBuffer(data) ? data : Buffer.from(data) });
  if (cur !== ACC) owner.set(id, cur);
  return id;
}
// Petite image PNG fabriquée sur place (dégradé), pour éviter un fichier binaire dans le dépôt.
function makePng(w, hgt) {
  const raw = Buffer.alloc((w * 3 + 1) * hgt);
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * 3 + 1) + 1 + x * 3;
    raw[o] = 40 + Math.round((x / w) * 60); raw[o + 1] = 110 + Math.round((y / hgt) * 90); raw[o + 2] = 190;
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(hgt, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = makePng(192, 120);
const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 44>>stream\nBT /F1 18 Tf 30 80 Td (Facture de demo) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';

const strip = (h) => h.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// Le message entier, tel qu'un serveur le garderait.
function rawOf(o, text) {
  const who = (l) => (l || []).map((a) => (a.name ? `"${a.name}" <${a.email}>` : a.email)).join(', '), ids = (l) => (l || []).filter(Boolean).map((x) => `<${x}>`).join(' ');
  return [`From: ${who(o.from || [ME])}`, `To: ${who(o.to || [ME])}`, `Date: ${new Date(o.receivedAt || Date.now()).toUTCString()}`, `Message-ID: ${ids(o.messageId || [o.id + '@exemple.test'])}`, ...(o.inReplyTo?.some(Boolean) ? [`In-Reply-To: ${ids(o.inReplyTo)}`] : []), `Subject: ${o.subject || ''}`, 'MIME-Version: 1.0', `Content-Type: text/${o.html ? 'html' : 'plain'}; charset=utf-8`, '', o.html || text].join('\r\n');
}
function addEmail(o) {
  const id = o.id || nid('e');
  const text = o.text ?? (o.html ? strip(o.html) : '');
  const e = {
    id, blobId: addBlob('message/rfc822', rawOf({ ...o, id }, text)), threadId: o.threadId || nid('t'),
    mailboxIds: o.mailboxIds || { 'm-inbox': true }, keywords: o.keywords || {},
    from: o.from || [ME], sender: o.sender || null, to: o.to || [ME], cc: o.cc || null, bcc: o.bcc || null, replyTo: o.replyTo || null,
    subject: o.subject || '', receivedAt: o.receivedAt || new Date().toISOString(), sentAt: o.receivedAt || new Date().toISOString(),
    messageId: o.messageId || [id + '@exemple.test'], inReplyTo: o.inReplyTo || null, references: o.references || null,
    html: o.html || null, text, flowed: o.flowed || '', attachments: o.attachments || [],
    hasAttachment: (o.attachments || []).some((a) => a.disposition !== 'inline'), newsletter: !!o.newsletter, ...(o.listId ? { listId: o.listId } : {}), ...(o.auth ? { auth: o.auth } : {}), ...(o.heads ? { heads: o.heads } : {}),
    size: 1200 + text.length + (o.html || '').length + (o.attachments || []).reduce((n, a) => n + (a.size || 0), 0), preview: text.slice(0, 200),
  };
  emails.set(id, e);
  return e;
}

// Contenu de démonstration en français ou en anglais (MOCK_LANG=en), pour les captures de la documentation.
const EN_DEMO = process.env.MOCK_LANG === 'en';
const L = (fr, en) => (EN_DEMO ? en : fr);
function seed() {
  const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const P = (name, email) => [{ name, email }];
  const imgBlob = addBlob('image/png', PNG);
  const pdfBlob = addBlob('application/pdf', PDF);
  const txtBlob = addBlob('text/plain', L('Liste de matériel\n- Vis 3 po\n- Colle\n- Lasure\n', 'Supply list\n- 3 in. screws\n- Glue\n- Wood stain\n'));

  const t1 = 't-chalet';
  const a = addEmail({ threadId: t1, mailboxIds: { 'm-inbox': true }, keywords: { $seen: true }, from: P('Maude Gagnon', 'maude@exemple.test'),
    subject: L('Fin de semaine au chalet', 'Weekend at the cottage'), receivedAt: ago(60 * 26),
    html: L('<p>Salut Camille,</p><p>On monte toujours au chalet samedi ? Je peux apporter le souper du premier soir.</p><p>Maude</p>',
      '<p>Hi Camille,</p><p>Are we still heading to the cottage on Saturday? I can bring dinner for the first night.</p><p>Maude</p>') });
  const b = addEmail({ threadId: t1, mailboxIds: { 'm-sent': true }, keywords: { $seen: true }, from: [ME], to: P('Maude Gagnon', 'maude@exemple.test'),
    subject: L('RE: Fin de semaine au chalet', 'RE: Weekend at the cottage'), receivedAt: ago(60 * 22), inReplyTo: a.messageId, references: a.messageId,
    html: L('<p>Oui ! Départ vers 9 h. Je m’occupe du bois et du déjeuner.</p>', '<p>Yes! Leaving around 9. I’ll take care of the firewood and breakfast.</p>') });
  addEmail({ threadId: t1, mailboxIds: { 'm-inbox': true }, from: P('Maude Gagnon', 'maude@exemple.test'), cc: P('Olivier Roy', 'olivier@exemple.test'),
    subject: L('RE: Fin de semaine au chalet', 'RE: Weekend at the cottage'), receivedAt: ago(35), inReplyTo: b.messageId, references: [...a.messageId, ...b.messageId],
    html: L('<p>Parfait. Voici la liste de ce qu’il manque, et une photo du quai après la tempête.</p><p><img src="cid:quai" alt="Le quai" width="96"></p><p>À samedi !</p>',
      '<p>Perfect. Here is the list of what’s missing, and a photo of the dock after the storm.</p><p><img src="cid:quai" alt="The dock" width="96"></p><p>See you Saturday!</p>'),
    attachments: [
      { blobId: imgBlob, name: L('quai.png', 'dock.png'), type: 'image/png', size: PNG.length, cid: 'quai', disposition: 'inline' },
      { blobId: txtBlob, name: L('materiel.txt', 'supplies.txt'), type: 'text/plain', size: 52, cid: null, disposition: 'attachment' },
    ] });

  // Messages réservés aux essais de l'interface : des gabarits qui ont déjà fait afficher un message coupé.
  if (process.env.MOCK_TESTS) {
    const lines = '<p>Ligne du relevé.</p>'.repeat(30) + '<p id="fin">Fin de l’avis</p>';
    const bandeau = '<tr><td height="80" style="background:#000;color:#fff">Vue navigateur</td></tr>';
    const large = `<table style="width:640px;min-width:640px;max-width:none">${bandeau}<tr><td>${lines}</td></tr></table>`;
    // Page « à 100 % de hauteur », imposée jusque dans ses balises, et plus large qu'un téléphone.
    addEmail({ from: P('Caisse Boréale', 'avis@caisse.exemple.test'), subject: 'Avis de dépôt', receivedAt: ago(40), keywords: { $seen: true },
      html: `<html style="height:100%!important"><head><style>html,body{height:100%!important;margin:0}</style></head><body style="height:100%!important">${large}</body></html>` });
    // Image externe qui ne répond jamais : l'événement « load » du cadre n'arrive pas.
    addEmail({ from: P('Caisse Muette', 'avis@muette.exemple.test'), subject: 'Avis de retrait', receivedAt: ago(41), keywords: { $seen: true },
      html: `<img src="http://127.0.0.1:${PORT}/muet.png" width="600" height="80" alt="">${large}` });
    // Page qui suit la hauteur de l'écran : le cadre ne doit pas grandir sans fin.
    addEmail({ from: P('Caisse Élastique', 'avis@elastique.exemple.test'), subject: 'Avis de virement', receivedAt: ago(42), keywords: { $seen: true },
      html: `<div style="min-height:100vh">${lines}</div>` });
  }

  addEmail({ from: P('Hydro Service', 'factures@hydro.exemple.test'), subject: L('Votre facture de novembre est disponible', 'Your November bill is ready'), receivedAt: ago(8),
    keywords: { $flagged: true },
    html: `<table width="100%" cellpadding="0" cellspacing="0" style="background:#f2f6f9;padding:24px;font-family:Arial,sans-serif"><tr><td align="center">
<table width="520" style="background:#ffffff;border-radius:8px;padding:28px;text-align:left"><tr><td>
<img src="https://picsum.photos/seed/harfang/520/120" alt="${L('Bannière', 'Banner')}" width="464" style="border-radius:6px">
<h2 style="color:#0b5cab;margin:18px 0 6px">${L('Votre facture est prête', 'Your bill is ready')}</h2>
<p style="color:#333;line-height:1.5">${L('Bonjour Camille, le montant de <b>128,46 $</b> sera prélevé le 12 décembre.', 'Hello Camille, the amount of <b>$128.46</b> will be withdrawn on December 12.')}</p>
<p><a href="https://exemple.test/facture" style="display:inline-block;background:#0b5cab;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${L('Voir la facture', 'View the bill')}</a></p>
<p style="color:#777;font-size:12px">${L('Ceci est un message automatique.', 'This is an automated message.')} <a href="mailto:aide@hydro.exemple.test">${L('Nous écrire', 'Contact us')}</a></p>
</td></tr></table></td></tr></table><script>document.title='pirate'</script>`,
    attachments: [{ blobId: pdfBlob, name: L('facture-2026-11.pdf', 'bill-2026-11.pdf'), type: 'application/pdf', size: PDF.length, cid: null, disposition: 'attachment' }] });

  const d = new Date(Date.now() + 3 * 86400e3), z = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}`;
  const icsBlob = addBlob('text/calendar', `BEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:reunion-1@exemple.test\r\nSUMMARY:${L('Rencontre du comité', 'Committee meeting')}\r\nDTSTART;TZID=America/Toronto:${stamp}T190000\r\nDTEND;TZID=America/Toronto:${stamp}T203000\r\nLOCATION:${L('Centre communautaire\\, salle B', 'Community centre\\, room B')}\r\nORGANIZER;CN=Léa Fortin:mailto:lea@exemple.test\r\nBEGIN:VALARM\r\nTRIGGER:-PT15M\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`);
  addEmail({ from: P('Léa Fortin', 'lea@exemple.test'), subject: L('Invitation : Rencontre du comité', 'Invitation: Committee meeting'), receivedAt: ago(50),
    html: L('<p>Bonjour, vous êtes invités à la prochaine rencontre.</p><blockquote type="cite"><p>Le 20 nov., Camille a écrit :</p><p>On se voit bientôt ?</p></blockquote>',
      '<p>Hello, you are invited to the next meeting.</p><blockquote type="cite"><p>On Nov. 20, Camille wrote:</p><p>See you soon?</p></blockquote>'),
    attachments: [{ blobId: icsBlob, name: 'invitation.ics', type: 'text/calendar', size: 300, cid: null, disposition: 'attachment' }] });
  addEmail({ from: P('Olivier Roy', 'olivier@exemple.test'), subject: L('Plan de la terrasse — version 3', 'Deck plan — version 3'), receivedAt: ago(95),
    text: L('Bonjour,\n\nVoici la version 3 du plan. Les changements :\n  - poutres de 2x10 au lieu de 2x8\n  - escalier déplacé côté jardin\n\nDétails : https://exemple.test/plans/terrasse-v3\n\nOlivier',
      'Hello,\n\nHere is version 3 of the plan. What changed:\n  - 2x10 beams instead of 2x8\n  - stairs moved to the garden side\n\nDetails: https://exemple.test/plans/deck-v3\n\nOlivier') });
  addEmail({ from: P(L('Bibliothèque municipale', 'Public Library'), 'avis@biblio.exemple.test'), sender: P(L('Service des avis', 'Notice service'), 'envois@courrielleur.exemple.test'),
    subject: L('Rappel : 2 documents à rendre vendredi', 'Reminder: 2 items due Friday'), receivedAt: ago(60 * 5), keywords: { $seen: true },
    html: L('<p>Bonjour,</p><p>Les documents suivants sont à rendre <b>vendredi</b> :</p><ul><li>Le guide du jardinier nordique</li><li>Menuiserie pour tous</li></ul>',
      '<p>Hello,</p><p>The following items are due <b>Friday</b>:</p><ul><li>The Northern Gardener’s Guide</li><li>Woodworking for Everyone</li></ul>') });
  addEmail({ from: P('Léa Fortin', 'lea@exemple.test'), subject: L('Compte rendu de la réunion du comité', 'Minutes of the committee meeting'), receivedAt: ago(60 * 30), keywords: { $seen: true, $answered: true },
    html: L('<p>Bonjour à tous,</p><p>Vous trouverez ci-dessous les décisions prises hier soir.</p><ol><li>Budget adopté</li><li>Corvée de nettoyage le 6 décembre</li><li>Prochaine rencontre en janvier</li></ol><blockquote>Merci à Camille pour le café !</blockquote>',
      '<p>Hello everyone,</p><p>Below are the decisions made last night.</p><ol><li>Budget approved</li><li>Clean-up day on December 6</li><li>Next meeting in January</li></ol><blockquote>Thanks to Camille for the coffee!</blockquote>') });
  const names = [['Marc Pelletier', 'marc'], ['Sophie Lavoie', 'sophie'], [L('Garage Bélanger', 'Bélanger Auto'), 'service'], ['Julie Côté', 'julie'], [L('Club de vélo', 'Cycling Club'), 'info'], ['Antoine Bouchard', 'antoine']];
  const subjects = L(['Photos de la randonnée', 'Votre rendez-vous est confirmé', 'Question rapide sur le devis', 'Souper jeudi ?', 'Infolettre de novembre', 'Reçu de votre don',
    'Mise à jour du calendrier', 'Documents signés', 'Idées pour le cadeau', 'Changement d’horaire', 'Suivi de votre commande', 'Merci pour hier'],
  ['Photos from the hike', 'Your appointment is confirmed', 'Quick question about the quote', 'Dinner on Thursday?', 'November newsletter', 'Receipt for your donation',
    'Calendar update', 'Signed documents', 'Gift ideas', 'Schedule change', 'Your order status', 'Thanks for yesterday']);
  for (let i = 0; i < 64; i++) {
    const [n, u] = names[i % names.length];
    const sub = subjects[i % subjects.length];
    addEmail({ from: P(n, `${u}@exemple.test`), subject: i >= subjects.length ? `${sub} (${Math.floor(i / subjects.length) + 1})` : sub,
      receivedAt: ago(60 * 24 * (2 + i * 1.7)), keywords: i % 5 === 0 ? {} : { $seen: true },
      mailboxIds: i % 9 === 4 ? { 'm-proj': true } : i % 11 === 7 ? { 'm-archive': true } : { 'm-inbox': true },
      newsletter: i % subjects.length === 4,
      html: L(`<p>Bonjour Camille,</p><p>${sub}. Voici quelques détails supplémentaires pour le message numéro ${i + 1}, afin de donner un aperçu réaliste dans la liste.</p><p>${n}</p>`,
        `<p>Hello Camille,</p><p>${sub}. Here are a few more details for message number ${i + 1}, to give a realistic preview in the list.</p><p>${n}</p>`) });
  }
  addEmail({ mailboxIds: { 'm-junk': true }, from: P(L('Grand Prix', 'Grand Prize'), 'gagnant@loterie.exemple.test'), subject: L('Vous avez gagné !!!', 'You have won!!!'), receivedAt: ago(60 * 50),
    html: L('<p>Cliquez <a href="https://exemple.test/piege">ici</a> pour réclamer votre prix.</p>', '<p>Click <a href="https://exemple.test/piege">here</a> to claim your prize.</p>') });
  addEmail({ mailboxIds: { 'm-drafts': true }, keywords: { $draft: true, $seen: true }, from: [ME], to: P('Olivier Roy', 'olivier@exemple.test'),
    subject: L('Commande de bois', 'Lumber order'), receivedAt: ago(60 * 3), html: L('<p>Salut Olivier, pour la commande de bois je pensais à…</p>', '<p>Hi Olivier, for the lumber order I was thinking of…</p>') });
  addEmail({ mailboxIds: { 'm-fact': true }, keywords: { $seen: true }, from: P(L('Télécom Nord', 'North Telecom'), 'facturation@telecom.exemple.test'), subject: L('Facture d’octobre', 'October bill'), receivedAt: ago(60 * 24 * 31),
    html: L('<p>Votre facture d’octobre est jointe.</p>', '<p>Your October bill is attached.</p>'), attachments: [{ blobId: pdfBlob, name: L('facture-2026-10.pdf', 'bill-2026-10.pdf'), type: 'application/pdf', size: PDF.length, cid: null, disposition: 'attachment' }] });
}
seed();

const sieve = [];
const vacation = { id: 'singleton', isEnabled: false, fromDate: null, toDate: null, subject: null, textBody: null, htmlBody: null };
const cards = new Map();
const events = new Map();
const tasks = new Map(); // JMAP Tasks (« urn:ietf:params:jmap:tasks »)
const durMs = (d) => { const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(d || 'PT1H'); return ((+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 60e3; };
(() => {
  const card = (full, email, phone, org) => { const id = nid('c'); cards.set(id, { id, uid: 'urn:uuid:mock-' + id, '@type': 'Card', version: '1.0', kind: 'individual', addressBookIds: { ab1: true },
    name: { full }, emails: { e1: { address: email } }, ...(phone ? { phones: { p1: { number: phone } } } : {}), ...(org ? { organizations: { o1: { name: org } } } : {}) }); };
  const en = process.env.MOCK_LANG === 'en';
  card('Maude Gagnon', 'maude@exemple.test', '418 555-0142'); card('Olivier Roy', 'olivier@exemple.test', '514 555-0188', en ? 'Roy Woodworking' : 'Menuiserie Roy'); card('Léa Fortin', 'lea@exemple.test');
  const pad = (n) => String(n).padStart(2, '0');
  const at = (days, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:${pad(m)}:00`; };
  const ev = (o) => { const id = nid('ev'); events.set(id, { id, '@type': 'Event', calendarIds: { cal1: true }, timeZone: 'America/Toronto', duration: 'PT1H', ...o }); };
  ev({ title: en ? 'Dentist' : 'Dentiste', start: at(1, 9, 30) }); ev({ title: en ? 'Dinner at Maude’s' : 'Souper chez Maude', start: at(2, 18), duration: 'PT3H', locations: { l1: { '@type': 'Location', name: en ? 'Maude’s place' : 'Chez Maude' } }, calendarIds: { cal2: true } });
  ev({ title: en ? 'Weekend at the cottage' : 'Fin de semaine au chalet', start: at(6, 0), duration: 'P2D', showWithoutTime: true, calendarIds: { cal2: true } }); ev({ title: en ? 'Committee meeting' : 'Réunion du comité', start: at(-3, 19), description: en ? 'Budget and clean-up day.' : 'Budget et corvée.' });
  // Des tâches : une en retard, une pour aujourd'hui à une heure dite, une qui revient chaque semaine, une sans échéance, une faite.
  const task = (o) => { const id = nid('tk'); tasks.set(id, { id, '@type': 'Task', uid: 'tache-' + id, taskListIds: { tl1: true }, progress: 'needs-action', showWithoutTime: true, timeZone: null, ...o }); };
  task({ title: en ? 'Pay the electricity bill' : 'Payer la facture d’électricité', due: at(-1, 0) });
  task({ title: en ? 'Call the plumber back' : 'Rappeler le plombier', due: at(0, 16), showWithoutTime: false, timeZone: 'America/Toronto', description: en ? 'About the water heater.' : 'Pour le chauffe-eau.' });
  task({ title: en ? 'Take out the recycling' : 'Sortir le recyclage', due: at(2, 0), recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'weekly' }] });
  task({ title: en ? 'Renew the passport' : 'Renouveler le passeport', due: at(9, 0), priority: 1 });
  task({ title: en ? 'Buy milk' : 'Acheter du lait', taskListIds: { tl2: true } });
  task({ title: en ? 'Book the cottage' : 'Réserver le chalet', progress: 'completed', progressUpdated: new Date(Date.now() - 2 * 864e5).toISOString(), percentComplete: 100, updated: new Date(Date.now() - 2 * 864e5).toISOString() });
})();

// ---------- méthodes JMAP ----------
function mailboxOut(m) {
  const mine = [...emails.values()].filter((e) => e.mailboxIds[m.id]);
  const unread = mine.filter((e) => !e.keywords.$seen);
  return { ...m, totalEmails: mine.length, unreadEmails: unread.length,
    totalThreads: new Set(mine.map((e) => e.threadId)).size, unreadThreads: new Set(unread.map((e) => e.threadId)).size,
    isSubscribed: true, myRights: { mayReadItems: true, mayAddItems: true, mayRemoveItems: true, maySetSeen: true, maySetKeywords: true, mayCreateChild: true, mayRename: !m.role, mayDelete: !m.role, maySubmit: true, mayShare: true },
    shareWith: m.shareWith || null };
}
function emailOut(e, props, partProps = []) {
  const plain = { partId: 't', type: 'text/plain', ...(partProps?.includes('header:Content-Type') ? { 'header:Content-Type': ` text/plain; charset=utf-8${e.flowed ? '; format=flowed' + (e.flowed === 'delsp' ? '; delsp=yes' : '') : ''}` } : {}) };
  const full = { ...e,
    bodyValues: { t: { value: e.text, isTruncated: false }, ...(e.html ? { h: { value: e.html, isTruncated: false } } : {}) },
    textBody: [plain],
    htmlBody: [e.html ? { partId: 'h', type: 'text/html' } : plain] };
  delete full.html; delete full.text; delete full.flowed;
  delete full.newsletter;
  if (e.auth) { full['header:Authentication-Results:all'] = [' ' + e.auth]; delete full.auth; }
  if (e.listId) full['header:List-Id:asText'] = e.listId;
  if (e.newsletter) full['header:List-Unsubscribe:asURLs'] = ['https://exemple.test/desabonnement', 'mailto:stop@exemple.test?subject=unsubscribe'];
  Object.assign(full, e.heads || {}); delete full.heads;
  if (!props) return full;
  for (const p of props) if (/^header:/i.test(p) && !(p in full)) full[p] = /:all$/i.test(p) ? [] : null; // un en-tête absent, comme chez un vrai serveur
  const out = { id: e.id };
  for (const p of props) if (p in full) out[p] = full[p];
  return out;
}
function matches(e, f) {
  if (!f) return true;
  if (f.operator) {
    const r = f.conditions.map((c) => matches(e, c));
    return f.operator === 'AND' ? r.every(Boolean) : f.operator === 'OR' ? r.some(Boolean) : !r.some(Boolean);
  }
  if (f.inMailbox && !e.mailboxIds[f.inMailbox]) return false;
  if (f.inMailboxOtherThan && !Object.keys(e.mailboxIds).some((id) => !f.inMailboxOtherThan.includes(id))) return false;
  if (f.hasKeyword && !e.keywords[f.hasKeyword]) return false;
  if (f.notKeyword && e.keywords[f.notKeyword]) return false;
  if (f.hasAttachment != null && e.hasAttachment !== f.hasAttachment) return false;
  if (f.header) {
    const [name, want] = [f.header[0].toLowerCase(), f.header[1]], said = { 'message-id': (e.messageId || []).map((x) => `<${x}>`), 'list-unsubscribe': e.newsletter ? ['x'] : [], 'list-id': e.listId ? [e.listId] : [], 'in-reply-to': (e.inReplyTo || []).map((x) => `<${x}>`), references: (e.references || []).map((x) => `<${x}>`) }[name];
    if (!said) throw Object.assign(new Error('unsupportedFilter'), { type: 'unsupportedFilter' });
    if (!said.some((x) => !want || x.includes(want))) return false;
  }
  const inc = (list, q) => (list || []).some((x) => `${x.name || ''} ${x.email}`.toLowerCase().includes(q.toLowerCase()));
  if (f.from && !inc(e.from, f.from)) return false;
  if (f.to && !inc(e.to, f.to)) return false;
  if (f.subject && !e.subject.toLowerCase().includes(f.subject.toLowerCase())) return false;
  if (f.before && !(e.receivedAt < f.before)) return false;
  if (f.after && !(e.receivedAt >= f.after)) return false;
  if (f.minSize != null && !(e.size >= f.minSize)) return false;
  if (f.maxSize != null && !(e.size < f.maxSize)) return false;
  if (f.text) {
    const hay = [e.subject, e.text, ...[...e.from, ...(e.to || [])].flatMap((x) => [x.name, x.email]), ...(e.attachments || []).map((a) => a.name || '')].join(' ').toLowerCase();
    if (!hay.includes(f.text.toLowerCase())) return false;
  }
  return true;
}
function resolveRefs(args, done) {
  const out = {};
  for (const [k, v] of Object.entries(args)) {
    if (!k.startsWith('#')) { out[k] = v; continue; }
    const src = done.find((d) => d[2] === v.resultOf && d[0] === v.name);
    let cur = [src ? src[1] : null];
    for (const part of v.path.split('/').slice(1)) {
      cur = cur.flatMap((c) => (c == null ? [] : part === '*' ? c : [c[part]]));
    }
    out[k.slice(1)] = cur.flat();
  }
  return out;
}
// Comme chez un vrai serveur : les pièces d'un message sont à lui et disparaissent avec lui, et un dépôt finit par
// expirer. Pour les essais (MOCK_CONTROL), « /essai » fait expirer les dépôts, oublie une pièce ou remplit la boîte.
const uploads = new Set();
let full = false;
let slow = 0; // « /essai?lent=ms » : chaque demande JMAP attend autant avant sa réponse (l'ouverture instantanée)
function createEmail(o) {
  const missing = (o.attachments || []).map((a) => a.blobId).filter((id) => !blobs.has(id) || ownerOf(id) !== cur);
  if (missing.length) throw Object.assign(new Error('blobNotFound'), { set: { type: 'blobNotFound', notFound: missing } });
  if (full) throw Object.assign(new Error('overQuota'), { set: { type: 'overQuota' } });
  const bv = o.bodyValues || {};
  const val = (parts) => (parts || []).map((p) => bv[p.partId]?.value || '').join('');
  // Les autres en-têtes donnés à la création (importance, accusé de lecture…) : rendus tels quels, et sous leur forme « asText ».
  const heads = {};
  for (const [k, v] of Object.entries(o)) {
    const m = /^header:([\w-]+)(?::(asText|asAddresses))?$/i.exec(k);
    if (!m || /^(?:List-Unsubscribe|List-Id|Authentication-Results)$/i.test(m[1])) continue;
    heads[k] = v;
    heads[`header:${m[1]}:asText`] = m[2]?.toLowerCase() === 'asaddresses' ? (v || []).map((a) => (a.name ? `"${a.name}" <${a.email}>` : `<${a.email}>`)).join(', ') : v;
  }
  return addEmail({ heads, mailboxIds: o.mailboxIds, keywords: o.keywords, from: o.from, sender: o.sender, to: o.to || [], cc: o.cc, bcc: o.bcc, replyTo: o.replyTo, subject: o.subject, receivedAt: o.receivedAt,
    messageId: o.messageId, newsletter: !!o['header:List-Unsubscribe:asURLs'] || !!o.newsletter, listId: o['header:List-Id:asText'], auth: o['header:Authentication-Results'], inReplyTo: o.inReplyTo, references: o.references, html: val(o.htmlBody) || null, text: val(o.textBody) || undefined, flowed: o.flowed,
    threadId: o.inReplyTo ? [...emails.values()].find((e) => o.inReplyTo.includes(e.messageId[0]))?.threadId : undefined,
    attachments: (o.attachments || []).map((a) => { const b = blobs.get(a.blobId); return { cid: null, disposition: 'attachment', size: b.data.length, ...a, blobId: addBlob(b.type, b.data) }; }) });
}
function patch(obj, upd) {
  for (const [k, v] of Object.entries(upd)) {
    const parts = k.split('/');
    let cur = obj;
    for (const p of parts.slice(0, -1)) cur = cur[p] ??= {};
    const last = parts.at(-1);
    if (v === null && parts.length > 1) delete cur[last]; else cur[last] = v;
  }
}
const shared = new Set(blobs.keys()); // pièces du courrier de démonstration, communes à plusieurs messages
const methods = {
  'Mailbox/get': () => ({ accountId: ACC, state: String(state), list: mailboxes.map(mailboxOut), notFound: [] }),
  'Mailbox/set': (a) => {
    const created = {}, updated = {}, destroyed = [];
    for (const [k, o] of Object.entries(a.create || {})) {
      const m = { id: nid('m'), name: o.name, role: null, parentId: o.parentId || null, sortOrder: 10 };
      mailboxes.push(m); created[k] = { id: m.id };
    }
    for (const [id, u] of Object.entries(a.update || {})) { patch(mailboxes.find((m) => m.id === id), u); updated[id] = null; }
    for (const id of a.destroy || []) {
      mailboxes.splice(mailboxes.findIndex((m) => m.id === id), 1);
      for (const e of [...emails.values()]) if (e.mailboxIds[id]) emails.delete(e.id);
      destroyed.push(id);
    }
    bump();
    return { accountId: ACC, created, updated, destroyed };
  },
  'Identity/get': () => ({ accountId: ACC, state: '1', list: [{ id: 'i1', name: ME.name, email: ME.email }, ...(process.env.MOCK_TWO ? [{ id: 'i2', name: 'Boutique Boréale', email: 'boutique@exemple.test' }] : []), ...senders].map((i) => ({ replyTo: null, bcc: null, textSignature: '', htmlSignature: '', mayDelete: false, ...i, ...(process.env.MOCK_COPIES && i.id === 'i2' ? { replyTo: [{ email: 'contact@exemple.test' }], bcc: [{ email: 'archives@exemple.test' }] } : {}) })) }),
  // Les autres adresses d'envoi qu'on ajoute soi-même (comme le mode IMAP de Harfang) : elles se retirent.
  'Identity/set': (a) => {
    const created = {}, notCreated = {}, destroyed = [], notDestroyed = {};
    for (const [cid, o] of Object.entries(a.create || {})) {
      if (!o?.email || o.email.toLowerCase() === ME.email) { created[cid] = { id: 'i1' }; continue; }
      if (senders.some((s) => s.email.toLowerCase() === o.email.toLowerCase())) { notCreated[cid] = { type: 'invalidProperties', description: 'Cette adresse est déjà la vôtre' }; continue; }
      const id = 'autre-' + (senders.length + 1) + '-' + Date.now().toString(36);
      senders.push({ id, name: o.name || '', email: o.email, mayDelete: true });
      created[cid] = { id, mayDelete: true };
    }
    for (const id of a.destroy || []) {
      const i = senders.findIndex((s) => s.id === id);
      if (i < 0) notDestroyed[id] = { type: id === 'i1' ? 'forbidden' : 'notFound' }; else { senders.splice(i, 1); destroyed.push(id); }
    }
    return { accountId: ACC, created, notCreated, updated: {}, notUpdated: {}, destroyed, notDestroyed };
  },
  'Email/query': (a) => {
    const key = a.sort?.[0]?.property || 'receivedAt', asc = !!a.sort?.[0]?.isAscending;
    const val = (e) => (key === 'from' ? (e.from?.[0]?.name || e.from?.[0]?.email || '').toLowerCase() : key === 'subject' ? e.subject.toLowerCase() : e[key]);
    let list = [...emails.values()].filter((e) => matches(e, a.filter))
      .sort((x, y) => (val(x) === val(y) ? (x.receivedAt < y.receivedAt ? 1 : -1) : (val(x) < val(y) ? -1 : 1) * (asc ? 1 : -1)));
    if (a.collapseThreads) { const seen = new Set(); list = list.filter((e) => !seen.has(e.threadId) && seen.add(e.threadId)); }
    const pos = a.position || 0;
    return { accountId: ACC, queryState: String(state), canCalculateChanges: false, position: pos, total: list.length,
      ids: list.slice(pos, pos + (a.limit || 50)).map((e) => e.id) };
  },
  'Email/get': (a) => ({ accountId: ACC, state: String(state),
    list: (a.ids || []).map((id) => emails.get(id)).filter(Boolean).map((e) => emailOut(e, a.properties, a.bodyProperties)),
    notFound: (a.ids || []).filter((id) => !emails.has(id)) }),
  'Thread/get': (a) => ({ accountId: ACC, state: String(state), notFound: [],
    list: [...new Set(a.ids || [])].map((id) => ({ id,
      emailIds: [...emails.values()].filter((e) => e.threadId === id).sort((x, y) => (x.receivedAt < y.receivedAt ? -1 : 1)).map((e) => e.id) })) }),
  'Email/set': (a) => {
    const created = {}, updated = {}, destroyed = [], notCreated = {}, notUpdated = {}, notDestroyed = {};
    for (const [k, o] of Object.entries(a.create || {})) {
      try { const e = createEmail(o); created[k] = { id: e.id, blobId: e.blobId, threadId: e.threadId, size: e.size }; } catch (e) { if (!e.set) throw e; notCreated[k] = e.set; }
    }
    for (const [id, u] of Object.entries(a.update || {})) {
      const e = emails.get(id);
      if (!e) { notUpdated[id] = { type: 'notFound' }; continue; }
      patch(e, u); updated[id] = null;
    }
    for (const id of a.destroy || []) {
      for (const x of emails.get(id)?.attachments || []) if (!shared.has(x.blobId)) blobs.delete(x.blobId);
      if (emails.delete(id)) destroyed.push(id); else notDestroyed[id] = { type: 'notFound' };
    }
    bump();
    return { accountId: ACC, created, updated, destroyed, ...(Object.keys(notCreated).length ? { notCreated } : {}), ...(Object.keys(notUpdated).length ? { notUpdated } : {}), ...(Object.keys(notDestroyed).length ? { notDestroyed } : {}) };
  },
  // ----- règles Sieve, absence, quota -----
  'SieveScript/get': () => ({ accountId: ACC, state: '1', list: sieve.map((x) => ({ ...x })), notFound: [] }),
  'SieveScript/set': (a) => {
    const created = {}, updated = {};
    const check = (blobId) => { if (!blobs.has(blobId)) throw new Error('blob introuvable'); if (blobs.get(blobId).data.toString().includes('ERREUR')) throw new Error('invalidScript'); };
    for (const [k, o] of Object.entries(a.create || {})) { check(o.blobId); const x = { id: nid('sv'), name: o.name, blobId: o.blobId, isActive: false }; sieve.push(x); created[k] = { id: x.id, isActive: false }; }
    for (const [id, u] of Object.entries(a.update || {})) { if (u.blobId) check(u.blobId); Object.assign(sieve.find((x) => x.id === id), u); updated[id] = null; }
    let act = a.onSuccessActivateScript;
    if (act) { if (act.startsWith('#')) act = created[act.slice(1)].id; for (const x of sieve) x.isActive = x.id === act; }
    return { accountId: ACC, created, updated, destroyed: [] };
  },
  'VacationResponse/get': () => ({ accountId: ACC, state: '1', list: [{ ...vacation }], notFound: [] }),
  'VacationResponse/set': (a) => { Object.assign(vacation, a.update?.singleton || {}); return { accountId: ACC, updated: { singleton: null } }; },
  'Quota/get': () => ({ accountId: ACC, state: '1', notFound: [], list: [{ id: 'q1', resourceType: 'octets', scope: 'account', name: 'Stockage', used: 318000000, hardLimit: 2000000000, types: ['Email'] }] }),
  // ----- carnet d'adresses -----
  'AddressBook/get': () => ({ accountId: ACC, state: '1', notFound: [], list: [{ id: 'ab1', name: 'Contacts', isDefault: true }] }),
  'ContactCard/query': (a) => { const at = a.position || 0; return { accountId: ACC, queryState: '1', position: at, ids: [...cards.keys()].slice(at, at + (a.limit || 1e9)) }; },
  'ContactCard/get': (a) => ({ accountId: ACC, state: '1', notFound: [], list: (a.ids || [...cards.keys()]).map((id) => cards.get(id)).filter(Boolean)
    .map((c) => (a.properties ? Object.fromEntries(Object.entries(c).filter(([k]) => k === 'id' || a.properties.includes(k))) : c)) }),
  'ContactCard/set': (a) => {
    const created = {}, updated = {}, destroyed = [];
    for (const [k, o] of Object.entries(a.create || {})) { const id = nid('c'); cards.set(id, { ...o, id, uid: o.uid || 'urn:uuid:mock-' + id }); created[k] = { id }; }
    for (const [id, u] of Object.entries(a.update || {})) { patch(cards.get(id), u); updated[id] = null; }
    for (const id of a.destroy || []) { cards.delete(id); destroyed.push(id); }
    return { accountId: ACC, created, updated, destroyed };
  },
  // ----- tâches -----
  'TaskList/get': (a) => ({ accountId: ACC, state: '1', notFound: [], list: [{ id: 'tl1', name: process.env.MOCK_LANG === 'en' ? 'Personal' : 'Personnel', color: '#2f5a9e', isDefault: true }, { id: 'tl2', name: process.env.MOCK_LANG === 'en' ? 'Groceries' : 'Courses', color: '#c0702a', isDefault: false }]
    .filter((l) => !a?.ids || a.ids.includes(l.id)).map((l, i) => ({ ...l, sortOrder: i, isVisible: true, isSubscribed: true, myRights: { mayReadItems: true, mayWrite: true, mayUpdatePrivate: true, mayShare: false, mayDelete: !l.isDefault } })) }),
  'Task/query': (a) => {
    const f = a.filter || {}, want = Array.isArray(f.progress) ? f.progress : null, words = String(f.text || '').toLowerCase(), by = a.sort?.[0]?.property || 'due', up = a.sort?.[0]?.isAscending !== false;
    const ids = [...tasks.values()].filter((t) => (!f.inTaskList || t.taskListIds?.[f.inTaskList]) && (!want || want.includes(t.progress || 'needs-action')) && (!words || `${t.title} ${t.description || ''}`.toLowerCase().includes(words)))
      .sort((x, y) => { const p = x[by] || (up ? '9999' : ''), q = y[by] || (up ? '9999' : ''); return (p < q ? -1 : p > q ? 1 : 0) * (up ? 1 : -1); }).map((t) => t.id);
    return { accountId: ACC, queryState: '1', canCalculateChanges: false, position: 0, ids: ids.slice(0, a.limit || 1000), total: ids.length };
  },
  'Task/get': (a) => ({ accountId: ACC, state: '1', list: (a.ids || [...tasks.keys()]).map((id) => tasks.get(id)).filter(Boolean), notFound: (a.ids || []).filter((id) => !tasks.has(id)) }),
  'Task/set': (a) => {
    const created = {}, updated = {}, destroyed = [], notUpdated = {};
    for (const [k, o] of Object.entries(a.create || {})) { const id = nid('tk'); tasks.set(id, { uid: crypto.randomUUID(), progress: 'needs-action', ...o, '@type': 'Task', id, updated: new Date().toISOString() }); created[k] = { id }; }
    for (const [id, u] of Object.entries(a.update || {})) { if (!tasks.has(id)) { notUpdated[id] = { type: 'notFound' }; continue; } patch(tasks.get(id), { ...u, updated: new Date().toISOString() }); updated[id] = null; }
    for (const id of a.destroy || []) { tasks.delete(id); destroyed.push(id); }
    return { accountId: ACC, oldState: '1', newState: '1', created, updated, destroyed, ...(Object.keys(notUpdated).length ? { notUpdated } : {}) };
  },
  // ----- agenda -----
  'Calendar/get': (a) => ({ accountId: ACC, state: '1', notFound: [], list: [{ id: 'cal1', name: process.env.MOCK_LANG === 'en' ? 'Personal' : 'Personnel', color: '#2f5a9e', isDefault: true }, { id: 'cal2', name: process.env.MOCK_LANG === 'en' ? 'Family' : 'Famille', color: '#2f9e5b' }]
    .filter((c) => !a?.ids || a.ids.includes(c.id))
    .map((c) => ({ ...c, shareWith: calShares.get(c.id) || null, myRights: { mayReadFreeBusy: true, mayReadItems: true, mayWriteAll: true, mayWriteOwn: true, mayUpdatePrivate: true, mayRSVP: true, mayShare: true, mayDelete: !c.isDefault } })) }),
  'Calendar/set': (a) => {
    const updated = {};
    for (const [id, u] of Object.entries(a.update || {})) { if ('shareWith' in u) { if (u.shareWith) calShares.set(id, u.shareWith); else calShares.delete(id); } updated[id] = null; }
    return { accountId: ACC, oldState: '1', newState: '1', updated };
  },
  'Principal/get': (a) => ({ accountId: ACC, state: '1', list: PRINCIPALS.filter((p) => !a.ids || a.ids.includes(p.id)).map((p) => ({ ...p, description: null, timeZone: null })),
    notFound: (a.ids || []).filter((id) => !PRINCIPALS.some((p) => p.id === id)) }),
  'Principal/query': (a) => {
    const f = a.filter || {}, has = (v, s) => String(v || '').toLowerCase().includes(String(s).toLowerCase());
    const ids = PRINCIPALS.filter((p) => (!f.text || has(p.name, f.text) || has(p.email, f.text)) && (!f.email || has(p.email, f.email)) && (!f.name || has(p.name, f.name)) && (!f.type || p.type === f.type)).map((p) => p.id);
    return { accountId: ACC, queryState: '1', canCalculateChanges: false, position: 0, ids: ids.slice(0, a.limit || 50), total: ids.length };
  },
  'CalendarEvent/query': (a) => {
    // L'heure d'un événement est celle de son fuseau, non celle de la machine qui fait l'essai.
    const iso = (ms) => new Date(ms).toISOString(), from = (e) => iso(startOf(e)), end = (e) => iso(startOf(e) + durMs(e.duration));
    const f = a.filter || {}, low = f.after ? Date.parse(f.after) : -8e15, high = f.before ? Date.parse(f.before) : 8e15;
    // Une série se déplie, si on le demande ; sinon, elle compte si l'une de ses dates tombe dans la période.
    const dates = (e) => occurrences(e, low, Math.min(high, Date.now() + 2 * 366 * 864e5), a.timeZone || 'Etc/UTC');
    if (a.expandRecurrences && process.env.MOCK_EXPAND === 'non') throw new Error('unsupportedFilter');
    return { accountId: ACC, queryState: '1', position: 0,
      ids: [...events.values()].filter((e) => !f.uid || e.uid === f.uid).flatMap((e) => (isSeries(e) ? (a.expandRecurrences ? dates(e).map((x) => x.id) : dates(e).length ? [e.id] : []) : (!f.before || from(e) < f.before) && (!f.after || end(e) > f.after) ? [e.id] : [])) };
  },
  'CalendarEvent/get': (a) => ({ accountId: ACC, state: '1', notFound: [], list: (a.ids || [...events.keys()]).map((id) => {
    const [base, rid] = String(id).split('~'), e = events.get(base);
    if (!rid || !e) return e;
    const one = occurrences(e, -8e15, 8e15).find((x) => x.recurrenceId === rid) || occurrences(e, startOf({ ...e, utcStart: null, start: rid }) - 864e5, startOf({ ...e, utcStart: null, start: rid }) + 864e5).find((x) => x.recurrenceId === rid);
    return one && { ...one, utcStart: one.showWithoutTime ? undefined : new Date(startOf(one)).toISOString() };
  }).filter(Boolean) }),
  'CalendarEvent/set': (a) => {
    const created = {}, updated = {}, destroyed = [], notCreated = {}, notUpdated = {};
    // Des serveurs de toutes sortes : qui ne suivent qu'une des deux formes de la norme, ou qui ne gardent pas les invités.
    const bad = (o) => (process.env.MOCK_CAL === 'bis' && (o.recurrenceRules || o.replyTo) ? ['recurrenceRules'] : process.env.MOCK_CAL === 'seul' && o.participants ? ['participants'] : null);
    for (const [k, o] of Object.entries(a.create || {})) {
      if (bad(o)) { notCreated[k] = { type: 'invalidProperties', properties: bad(o) }; continue; }
      const id = nid('ev'); events.set(id, { uid: crypto.randomUUID(), ...o, id }); created[k] = { id };
    }
    for (const [id, u] of Object.entries(a.update || {})) {
      if (!events.has(id)) { notUpdated[id] = { type: 'notFound' }; continue; }
      if (bad(u)) { notUpdated[id] = { type: 'invalidProperties', properties: bad(u) }; continue; }
      patch(events.get(id), u); updated[id] = null;
    }
    for (const id of a.destroy || []) { events.delete(id); destroyed.push(id); }
    return { accountId: ACC, created, updated, destroyed, ...(Object.keys(notCreated).length ? { notCreated } : {}), ...(Object.keys(notUpdated).length ? { notUpdated } : {}) };
  },
  // Un message tout fait, déposé en entier : on n'en lit que ce qu'il faut.
  'Email/import': (a) => {
    const created = {}, notCreated = {};
    for (const [k, o] of Object.entries(a.emails || {})) {
      const b = blobs.get(o.blobId);
      if (!b || ownerOf(o.blobId) !== cur) { notCreated[k] = { type: 'blobNotFound', notFound: [o.blobId] }; continue; }
      const raw = b.data.toString('utf8'), head = raw.split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
      const get = (n) => (new RegExp(`^${n}: *(.*)$`, 'im').exec(head) || [])[1] || '', word = (s) => s.replace(/=\?UTF-8\?B\?([^?]*)\?=\s*/gi, (_, x) => Buffer.from(x, 'base64').toString('utf8'));
      const one = (s) => { const m = /^(?:"?(.*?)"?\s*)?<([^>]+)>$/.exec(word(s).trim()); return m ? { name: m[1] || null, email: m[2] } : { name: null, email: s.trim() }; };
      const cal = /^Content-Type: (text\/calendar[^\r\n]*)[\s\S]*?\r?\n\r?\n([\s\S]*?)\r?\n--/m.exec(raw), data = cal && Buffer.from(cal[2], 'base64');
      const body = raw.slice(raw.search(/\r?\n\r?\n/)).trim(), kind = /^text\/(html|plain)/i.exec(get('Content-Type').trim())?.[1]?.toLowerCase(), mid = get('Message-ID').replace(/[<>\s]/g, '');
      // Une réaction (le format de Gmail) : sa partie, et la conversation du message auquel elle répond.
      const rx = /^Content-Type: text\/vnd\.google\.email-reaction\+json[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]*?)\r?\n--/im.exec(raw), react = rx && Buffer.from(rx[1].replace(/\s+/g, ''), 'base64');
      const irt = get('In-Reply-To').replace(/[<>\s]/g, ''), thread = irt ? [...emails.values()].find((x) => x.messageId?.[0] === irt)?.threadId : undefined;
      const e = addEmail({ mailboxIds: o.mailboxIds, keywords: o.keywords || {}, from: [one(get('From'))], to: [one(get('To'))], subject: word(get('Subject')), inReplyTo: [get('In-Reply-To').replace(/[<>]/g, '')], html: kind === 'html' ? body : null, text: kind === 'plain' ? body : 'réponse', ...(mid ? { messageId: [mid] } : {}), ...(o.receivedAt ? { receivedAt: o.receivedAt } : {}),
        ...(react && thread ? { threadId: thread } : {}), ...(get('Cc') ? { cc: get('Cc').split(/,\s*/).map(one) } : {}),
        attachments: [...(data ? [{ blobId: addBlob('text/calendar', data), name: cal[1], type: 'text/calendar', size: data.length, cid: null, disposition: 'inline' }] : []),
          ...(react ? [{ blobId: addBlob('text/vnd.google.email-reaction+json', react), name: null, type: 'text/vnd.google.email-reaction+json', size: react.length, cid: null, disposition: null }] : [])] });
      created[k] = { id: e.id, blobId: e.blobId, threadId: e.threadId, size: e.size };
    }
    bump();
    return { accountId: ACC, created, ...(Object.keys(notCreated).length ? { notCreated } : {}) };
  },
  'EmailSubmission/set': (a, ctx) => {
    const created = {}, notCreated = {};
    for (const [k, o] of Object.entries(a.create || {})) {
      const emailId = o.emailId.startsWith('#') ? ctx.created[o.emailId.slice(1)] : o.emailId;
      if (!emails.has(emailId)) { notCreated[k] = { type: 'invalidProperties', properties: ['emailId'], description: 'Message introuvable' }; continue; }
      if (process.env.MOCK_CONTROL && emails.get(emailId).to?.some((x) => /^refus@/.test(x.email))) { notCreated[k] = { type: 'invalidRecipients', invalidRecipients: emails.get(emailId).to.map((x) => x.email) }; continue; }
      sentLog.push(emails.get(emailId).subject);
      created[k] = { id: nid('s'), emailId };
      // Envoi différé : gardé « en attente » jusqu'à l'heure demandée, annulable d'ici là.
      const hold = o.envelope?.mailFrom?.parameters?.HOLDUNTIL;
      if (hold) submissions.set(created[k].id, { id: created[k].id, emailId, sendAt: hold, undoStatus: 'pending' });
      const upd = a.onSuccessUpdateEmail?.['#' + k];
      if (upd && emails.get(emailId)) patch(emails.get(emailId), upd);
      if (a.onSuccessDestroyEmail?.includes('#' + k)) emails.delete(emailId);
      console.log('[mock] envoi de', emailId, '→', (emails.get(emailId)?.to || []).map((x) => x.email).join(', '));
    }
    const updated = {};
    for (const [id, p] of Object.entries(a.update || {})) { const s = submissions.get(id); if (s && p.undoStatus === 'canceled') { s.undoStatus = 'canceled'; updated[id] = null; } }
    bump();
    return { accountId: ACC, created, updated, ...(Object.keys(notCreated).length ? { notCreated } : {}) };
  },
  'EmailSubmission/query': (a) => ({ accountId: ACC, ids: [...submissions.values()].filter((s) => !a.filter?.undoStatus || s.undoStatus === a.filter.undoStatus).map((s) => s.id) }),
  'EmailSubmission/get': (a) => ({ accountId: ACC, list: (a.ids || [...submissions.keys()]).map((id) => submissions.get(id)).filter(Boolean), notFound: [] }),
};
const submissions = new Map();
const sentLog = []; // l'objet de chaque message envoyé, dans l'ordre
// Essais : une grosse boîte (700 messages en 350 conversations), et un serveur qui refuse plus de 500 objets par demande.
if (process.env.MOCK_BIG) for (let i = 0; i < 350; i++) for (let k = 0; k < 2; k++) {
  addEmail({ threadId: 'gros' + i, from: [{ name: 'Expéditeur ' + i, email: `e${i}@exemple.test` }], subject: 'Conversation ' + String(i).padStart(3, '0'), text: 'Texte', receivedAt: new Date(Date.now() - (i * 10 + k + 600) * 60e3).toISOString(), keywords: { $seen: true } });
}
// … une conversation plus longue que ce que le serveur rend d'un coup, et un gros carnet.
if (process.env.MOCK_LONG) for (let i = 0; i < Number(process.env.MOCK_LONG); i++) addEmail({ threadId: 'longue', from: [{ name: 'Liste', email: 'liste@exemple.test' }], subject: 'Très longue conversation', text: 'Message ' + i, receivedAt: new Date(Date.now() - (i + 1) * 60e3).toISOString(), keywords: { $seen: true } });
if (process.env.MOCK_CARDS) for (let i = 0; i < Number(process.env.MOCK_CARDS); i++) { const id = nid('c'); cards.set(id, { id, '@type': 'Card', version: '1.0', kind: 'individual', addressBookIds: { ab1: true }, name: { full: 'Personne ' + String(i).padStart(4, '0') }, emails: { e1: { address: `personne${i}@exemple.test` } } }); }
if (process.env.MOCK_LIMIT) for (const m of ['Email/get', 'Email/set', 'Thread/get', 'ContactCard/get']) {
  const real = methods[m];
  methods[m] = (a, ctx) => { if ((a.ids || []).length + Object.keys(a.update || {}).length + (a.destroy || []).length > 500) throw Object.assign(new Error('requestTooLarge'), { type: 'requestTooLarge' }); return real(a, ctx); };
}
if (SH) {
  const world = { mailboxes: [
    { id: 's-inbox', name: 'Inbox', role: 'inbox', parentId: null, sortOrder: 1 },
    { id: 's-drafts', name: 'Drafts', role: 'drafts', parentId: null, sortOrder: 2 },
    { id: 's-sent', name: 'Sent', role: 'sent', parentId: null, sortOrder: 3 },
    { id: 's-trash', name: 'Trash', role: 'trash', parentId: null, sortOrder: 6 },
    { id: 's-clients', name: 'Clients', role: null, parentId: null, sortOrder: 10 },
  ], emails: new Map() };
  const theirs = (fn) => {
    const mine = { mailboxes, emails }, was = cur;
    ({ mailboxes, emails } = world); cur = SH;
    try { return fn(); } finally { cur = was; ({ mailboxes, emails } = mine); }
  };
  theirs(() => {
    const plan = addBlob('application/pdf', PDF);
    addEmail({ mailboxIds: { 's-inbox': true }, from: [{ name: 'Client Nord', email: 'client@ailleurs.test' }], to: [{ name: 'Info', email: 'info@exemple.test' }], subject: 'Demande de soumission',
      receivedAt: new Date(Date.now() - 90 * 60e3).toISOString(), html: '<p>Bonjour, pouvez-vous me faire une soumission ? Le plan est joint.</p>',
      attachments: [{ blobId: plan, name: 'plan.pdf', type: 'application/pdf', size: PDF.length, cid: null, disposition: 'attachment' }] });
  });
  // Ce compte-là n'a que le courrier : le reste lui est refusé, comme le ferait un vrai serveur.
  const MAIL = /^(?:Mailbox|Email|Thread|EmailSubmission|Identity)\//;
  for (const [name, real] of Object.entries(methods)) {
    methods[name] = (a, ctx) => {
      if (a?.accountId !== SH) return real(a, ctx);
      if (!MAIL.test(name)) throw Object.assign(new Error('accountNotSupportedByMethod'), { type: 'accountNotSupportedByMethod' });
      if (name === 'Identity/get') return { accountId: SH, state: '1', notFound: [], list: [{ id: 's-i1', name: 'Info Boréale', email: 'info@exemple.test', replyTo: null, bcc: null, textSignature: '', htmlSignature: '', mayDelete: false }] };
      return theirs(() => ({ ...real(a, ctx), accountId: SH }));
    };
  }
}

function body(req) {
  return new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
}

// Un faux LibreTranslate (« /lt/… ») pour éprouver la traduction. Il met quelques mots d'anglais en français et laisse le
// reste, balises et attributs compris, comme le vrai en « format: html ». MOCK_LT_KEY : la clé qu'il exige ; MOCK_LT_BATCH :
// combien de morceaux il prend à la fois (au-delà, son refus « exceeds text limit »). « /essai?traductions » rend ce qu'il a reçu.
const LT_WORDS = { hello: 'bonjour', the: 'le', your: 'votre', order: 'commande', has: 'a', been: 'été', shipped: 'expédiée', thank: 'merci',
  you: 'vous', for: 'pour', click: 'cliquez', here: 'ici', to: 'pour', track: 'suivre', it: 'la', meeting: 'réunion', is: 'est',
  tomorrow: 'demain', and: 'et', see: 'voir', will: 'va', at: 'à', with: 'avec', all: 'toute', team: 'équipe', please: 'veuillez',
  read: 'lire', message: 'message', from: 'de', before: 'avant', help: 'aide', this: 'ceci', best: 'meilleures', regards: 'salutations',
  new: 'nouvelle', room: 'salle' };
const LT_FR = new Set('le la les et est des une un pour vous nous que qui dans du au sur pas avec ce cette votre'.split(' '));
const ltLog = [];
const ltDetect = (s) => {
  const words = String(s).toLowerCase().match(/\p{L}+/gu) || [];
  return words.filter((w) => Object.hasOwn(LT_WORDS, w)).length >= words.filter((w) => LT_FR.has(w)).length ? 'en' : 'fr';
};
const ltWord = (w) => {
  const v = Object.hasOwn(LT_WORDS, w.toLowerCase()) ? LT_WORDS[w.toLowerCase()] : null;
  return !v ? w : /^[A-Z]/.test(w) ? v[0].toUpperCase() + v.slice(1) : v;
};
const ltText = (s) => s.replace(/\b[A-Za-z]+\b/g, ltWord);
const ltHtml = (s) => s.split(/(<[^>]*>)/).map((x, i) => (i % 2 ? x : ltText(x))).join('');
async function fakeTranslator(req, res, url) {
  const j = (o, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const p = url.pathname.slice(3);
  if (p === '/languages' && req.method === 'GET') {
    return j([{ code: 'en', name: 'English', targets: ['en', 'es', 'fr'] }, { code: 'es', name: 'Spanish', targets: ['en', 'es'] }, { code: 'fr', name: 'French', targets: ['en', 'es', 'fr'] }]);
  }
  if (req.method !== 'POST' || !['/detect', '/translate'].includes(p)) return j({ error: 'Not Found' }, 404);
  let b;
  try { b = JSON.parse((await body(req)).toString('utf8') || '{}'); } catch { return j({ error: 'Invalid request: unable to parse JSON' }, 400); }
  if (process.env.MOCK_LT_KEY && b.api_key !== process.env.MOCK_LT_KEY) return j({ error: 'Invalid API key' }, 403);
  if (p === '/detect') { ltLog.push({ detect: true, q: String(b.q ?? '').slice(0, 300) }); return j([{ language: ltDetect(b.q), confidence: 90 }]); }
  const list = (Array.isArray(b.q) ? b.q : [b.q]).map((s) => String(s ?? '')), most = Number(process.env.MOCK_LT_BATCH) || 0;
  ltLog.push({ n: list.length, source: b.source, target: b.target, format: b.format, q: list });
  if (ltLog.length > 200) ltLog.shift();
  if (most && list.length > most) return j({ error: `Invalid request: request (${list.length}) exceeds text limit (${most})` }, 400);
  const out = list.map((s) => (b.target !== 'fr' ? s : b.format === 'html' ? ltHtml(s) : ltText(s)));
  const found = list.map((s) => ({ confidence: 90, language: ltDetect(s) }));
  return j({ translatedText: Array.isArray(b.q) ? out : out[0], ...(b.source === 'auto' ? { detectedLanguage: Array.isArray(b.q) ? found : found[0] } : {}) });
}
// Un faux LanguageTool (« /gr/v2/… ») pour éprouver le correcteur. Il connaît quelques fautes : des mots mal écrits
// (orthographe), un mot répété (grammaire), une espace avant une virgule (style) ; il reconnaît la langue à quelques mots
// courants (ses remarques sont dans la langue du texte, comme celles du vrai), et refuse comme le vrai une variante qu'il ne
// connaît pas. MOCK_GR_USER, MOCK_GR_KEY : le compte qu'il exige.
// « /essai?correcteur » rend ce qu'il a reçu ; « /essai?correcteur-vide » l'oublie ; « /essai?correcteur-panne=n » : les n
// prochaines demandes échouent.
const GR_WORDS = { bonjuor: ['bonjour'], mesage: ['message', 'ménage'], recieve: ['receive'] };
const GR_LANGS = ['fr', 'fr-FR', 'fr-CA', 'en-US', 'en-GB', 'en-CA', 'de-DE', 'de-AT', 'pt-PT', 'pt-BR'];
const GR_FR = /^(?:le|la|les|et|est|une?|pour|vous|nous|que|voici|merci|bonjour|bonjuor|mesage|de|du|avec|léa)$/;
const grLog = [];
let grDown = 0;
async function fakeChecker(req, res, url) {
  const j = (o, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const no = (status, text) => { res.writeHead(status, { 'Content-Type': 'text/plain' }); res.end(text); };
  const p = url.pathname.slice(3);
  if (p === '/v2/languages' && req.method === 'GET') { grLog.push({ languages: true }); return j(GR_LANGS.map((c) => ({ name: c, code: c.slice(0, 2), longCode: c }))); }
  if (p !== '/v2/check' || req.method !== 'POST') return j({ message: 'Not found' }, 404);
  const q = Object.fromEntries(new URLSearchParams((await body(req)).toString('utf8')));
  grLog.push(q);
  if (grLog.length > 100) grLog.shift();
  if (grDown > 0) { grDown--; return no(500, 'Error: Internal Error'); }
  if (process.env.MOCK_GR_KEY && (q.username !== process.env.MOCK_GR_USER || q.apiKey !== process.env.MOCK_GR_KEY)) return no(403, 'Error: Access denied');
  if (q.preferredVariants && q.language !== 'auto') return no(400, "Error: You specified 'preferredVariants' but you didn't specify 'language=auto'");
  const text = String(q.text || ''), words = text.toLowerCase().match(/\p{L}+/gu) || [];
  const code = q.language && q.language !== 'auto' ? q.language.slice(0, 2) : words.filter((w) => GR_FR.test(w)).length * 4 >= words.length ? 'fr' : 'en';
  const want = String(q.preferredVariants || '').split(',').filter(Boolean);
  const bad = want.find((v) => !GR_LANGS.includes(v) && v.slice(0, 2) === code);
  if (bad) return no(400, `Error: Invalid 'preferredVariants', no such language/variant found: '${bad}'`);
  const lang = q.language && q.language !== 'auto' ? q.language : want.find((v) => v.startsWith(code + '-')) || code;
  const rule = (id, issueType, category) => ({ id, description: id, issueType, category: { id: category, name: category } });
  const say = code === 'en'
    ? { typo: ['Possible spelling mistake found.', 'Spelling mistake'], twice: ['Possible typo: you repeated a word.', 'Word repetition'], comma: ['Don’t put a space before the comma.', ''] }
    : { typo: ['Faute de frappe possible trouvée.', 'Faute de frappe'], twice: ['Un mot est répété.', 'Mot répété'], comma: ['Pas d’espace avant une virgule.', ''] };
  const matches = [];
  for (const m of text.matchAll(/\p{L}+/gu)) {
    const fix = GR_WORDS[m[0].toLowerCase()];
    if (fix) matches.push({ message: say.typo[0], shortMessage: say.typo[1], offset: m.index, length: m[0].length,
      replacements: fix.map((v) => ({ value: /^\p{Lu}/u.test(m[0]) ? v[0].toUpperCase() + v.slice(1) : v })), rule: rule('ESSAI_ORTHOGRAPHE', 'misspelling', 'TYPOS') });
  }
  for (const m of text.matchAll(/(?<![\p{L}])(\p{L}+) \1(?![\p{L}])/giu)) matches.push({ message: say.twice[0], shortMessage: say.twice[1], offset: m.index, length: m[0].length, replacements: [{ value: m[1] }], rule: rule('ESSAI_REPETE', 'grammar', 'GRAMMAR') });
  for (const m of text.matchAll(/ ,/g)) matches.push({ message: say.comma[0], shortMessage: say.comma[1], offset: m.index, length: 2, replacements: [{ value: ',' }], rule: rule('ESSAI_VIRGULE', 'whitespace', 'TYPOGRAPHY') });
  matches.sort((a, b) => a.offset - b.offset);
  return j({ software: { name: 'LanguageTool', version: 'essai' }, language: { name: lang, code: lang, detectedLanguage: { name: lang, code: lang, confidence: 0.9 } }, matches });
}
// Un faux modèle de langue (« /ia/v1/chat/completions », l'API que suivent Ollama, llama.cpp, vLLM…) pour éprouver l'assistant.
// Il ne comprend rien : il redit ce qu'on lui a donné (l'objet, combien de messages, de qui ; la consigne d'une réponse), au fil,
// par petits morceaux, après une « réflexion » (<think>) qui ne doit pas se montrer. D'une recherche dite, il reconnaît quelques
// mots (« factures », « de Paul », « depuis septembre », « pièces jointes ») ; à « charabia », il répond à côté. MOCK_IA_KEY : la
// clé qu'il exige.
// « /essai?ia » rend ce qu'il a reçu ; « /essai?ia-occupe » : la prochaine demande trouve le modèle occupé.
const iaLog = [];
let iaBusy = false;
async function fakeModel(req, res, url) {
  const j = (o, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.method !== 'POST' || url.pathname !== '/ia/v1/chat/completions') return j({ error: { message: 'not found' } }, 404);
  if (process.env.MOCK_IA_KEY && req.headers.authorization !== `Bearer ${process.env.MOCK_IA_KEY}`) return j({ error: { message: 'invalid api key' } }, 401);
  let b;
  try { b = JSON.parse((await body(req)).toString('utf8') || '{}'); } catch { return j({ error: { message: 'bad json' } }, 400); }
  const system = String(b.messages?.find((m) => m.role === 'system')?.content || ''), user = String(b.messages?.find((m) => m.role === 'user')?.content || '');
  iaLog.push({ model: b.model, stream: b.stream, system, user });
  if (iaLog.length > 50) iaLog.shift();
  if (iaBusy) { iaBusy = false; return j({ error: { message: 'server busy' } }, 503); }
  const subject = /^Subject: (.*)$/m.exec(user)?.[1] || '', froms = [...user.matchAll(/^From: (.*)$/gm)].map((m) => m[1]);
  const asked = /The person's instructions for this reply: (.*)$/m.exec(system)?.[1];
  const year = /Today is (\d{4})-/.exec(system)?.[1] || String(new Date().getFullYear());
  const search = /^You turn a request for emails/.test(system) && (/charabia/i.test(user) ? 'Je ne sais pas quoi chercher.'
    : JSON.stringify({ text: /factures?/i.test(user) ? 'facture' : '', from: /\bde ([A-ZÀ-Ý][\p{L}-]+)/u.exec(user)?.[1] || '', to: '', subject: '',
      after: /depuis septembre/i.test(user) ? `${year}-09-01` : '', before: '', attachment: /pièces? jointes?/i.test(user) }));
  const out = search || (/^You summarize/.test(system) ? `- Sujet : **${subject}**.\n- ${froms.length} message(s), le dernier de ${froms.at(-1)}.`
    : `Bonjour,\n\n${asked ? `Entendu : ${asked}.` : 'Bien reçu, merci.'}\n\nBonne journée`);
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (s) => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`);
  send('<think>Voyons…</think>\n\n');
  for (const piece of out.match(/[\s\S]{1,10}/g) || []) {
    await new Promise((ok) => setTimeout(ok, 30));
    if (res.destroyed) return undefined;
    send(piece);
  }
  return res.end('data: [DONE]\n\n');
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (process.env.MOCK_TESTS && url.pathname === '/muet.png') return; // ne répond jamais
  if (process.env.MOCK_CONTROL && url.pathname === '/essai') {
    if (url.searchParams.has('expire')) for (const id of uploads) blobs.delete(id);
    if (url.searchParams.has('oublie')) blobs.delete(url.searchParams.get('oublie'));
    if (url.searchParams.has('envois')) return res.end(JSON.stringify(sentLog));
    if (url.searchParams.has('traductions')) return res.end(JSON.stringify(ltLog));
    if (url.searchParams.has('ia')) return res.end(JSON.stringify(iaLog));
    if (url.searchParams.has('correcteur')) return res.end(JSON.stringify(grLog));
    if (url.searchParams.has('correcteur-vide')) { grLog.length = 0; return res.end('ok'); }
    if (url.searchParams.has('correcteur-panne')) { grDown = Number(url.searchParams.get('correcteur-panne')) || 1; return res.end('ok'); }
    if (url.searchParams.has('ia-occupe')) { iaBusy = true; return res.end('ok'); }
    if (url.searchParams.has('lent')) { slow = Math.min(30e3, Number(url.searchParams.get('lent')) || 0); return res.end('ok'); }
    full = url.searchParams.has('plein');
    return res.end('ok');
  }
  if (url.pathname.startsWith('/lt/')) return fakeTranslator(req, res, url);
  if (url.pathname.startsWith('/ia/')) return fakeModel(req, res, url);
  if (url.pathname.startsWith('/gr/')) return fakeChecker(req, res, url);
  // « Bearer jeton-demo » : pour éprouver la connexion par jeton d'accès (Fastmail et consorts).
  if (req.headers.authorization !== AUTH && req.headers.authorization !== 'Bearer jeton-demo') { res.writeHead(401, { 'WWW-Authenticate': 'Basic' }); return res.end(); }
  const j = (o, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  // Adresses volontairement « publiques » : Harfang doit les ramener vers JMAP_URL.
  const base = 'https://courriel.public.invalid';
  if (url.pathname === '/.well-known/jmap') {
    const sharing = !(process.env.MOCK_WITHOUT || '').split(',').includes('principals');
    return j({ username: ME.email, apiUrl: base + '/jmap/', downloadUrl: base + '/jmap/download/{accountId}/{blobId}/{name}?accept={type}',
      uploadUrl: base + '/jmap/upload/{accountId}/', eventSourceUrl: base + '/jmap/eventsource/?types={types}&closeafter={closeafter}&ping={ping}',
      state: '1', primaryAccounts: { 'urn:ietf:params:jmap:mail': ACC, 'urn:ietf:params:jmap:submission': ACC, ...(sharing ? { 'urn:ietf:params:jmap:principals': ACC } : {}) },
      accounts: { [ACC]: { name: ME.email, isPersonal: true, isReadOnly: false, accountCapabilities: sharing ? { 'urn:ietf:params:jmap:principals': { currentUserPrincipalId: 'p0' }, 'urn:ietf:params:jmap:principals:owner': { accountIdForPrincipal: ACC, principalId: 'p0' } } : {} },
        ...(SH ? { [SH]: { name: 'info@exemple.test', isPersonal: false, isReadOnly: false, accountCapabilities: { 'urn:ietf:params:jmap:mail': {}, 'urn:ietf:params:jmap:submission': {} } } } : {}) },
      capabilities: Object.fromEntries(['core', 'mail', 'submission', 'sieve', 'vacationresponse', 'quota', 'contacts', 'calendars', 'tasks', 'principals', 'mail:share'].filter((c) => !(process.env.MOCK_WITHOUT || '').split(',').includes(c)).map((c) => ['urn:ietf:params:jmap:' + c, c === 'core' ? { maxSizeUpload: 5e6 } : c === 'submission' ? { maxDelayedSend: 30 * 86400 } : {}])) });
  }
  if (url.pathname === '/jmap/' && req.method === 'POST') {
    const reqBody = JSON.parse((await body(req)).toString('utf8'));
    if (slow) await new Promise((r) => setTimeout(r, slow));
    const done = [];
    const ctx = { created: {} };
    for (const [name, args, id] of reqBody.methodCalls) {
      try {
        if (!methods[name]) { done.push(['error', { type: 'unknownMethod' }, id]); continue; }
        const out = methods[name](resolveRefs(args, done), ctx);
        for (const [k, v] of Object.entries(out.created || {})) ctx.created[k] = v.id;
        done.push([name, out, id]);
      } catch (e) {
        done.push(['error', e.type ? { type: e.type } : { type: 'serverFail', description: e.message }, id]);
      }
    }
    return j({ methodResponses: done, sessionState: '1' });
  }
  if (url.pathname.startsWith('/jmap/download/')) {
    const [, , , acc, id] = url.pathname.split('/').map((x) => decodeURIComponent(x)), blob = blobs.get(id);
    if (!blob || ownerOf(id) !== acc) return j({ type: 'notFound' }, 404);
    res.writeHead(200, { 'Content-Type': url.searchParams.get('accept') || blob.type, 'Content-Length': blob.data.length });
    return res.end(blob.data);
  }
  if (url.pathname.startsWith('/jmap/upload/') && req.method === 'POST') {
    const data = await body(req);
    const type = req.headers['content-type'] || 'application/octet-stream';
    const acc = decodeURIComponent(url.pathname.split('/')[3] || ACC), was = cur;
    cur = acc; const blobId = addBlob(type, data); cur = was;
    uploads.add(blobId);
    return j({ accountId: acc, blobId, type, size: data.length }, 201);
  }
  if (url.pathname.startsWith('/jmap/eventsource/')) {
    // MOCK_FLUX=retenu : comme derrière un proxy qui garde la réponse jusqu'à ce qu'elle soit finie. « closeafter=state » : elle
    // finit après un avis.
    const held = process.env.MOCK_FLUX === 'retenu', once = url.searchParams.get('closeafter') === 'state', kept = [];
    const put = (x) => { if (held) kept.push(x); else res.write(x); };
    if (!held) res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    put(': bienvenue\n\n');
    res.tell = (x) => { put(x); if (!once) return; listeners.delete(res); if (held) res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(kept.join('')); };
    listeners.add(res);
    const ping = setInterval(() => put('event: ping\ndata: {"interval":30}\n\n'), 30e3);
    return req.on('close', () => { clearInterval(ping); listeners.delete(res); });
  }
  j({ type: 'notFound' }, 404);
});
server.listen(PORT, '127.0.0.1', () => console.log(`[mock] JMAP factice sur http://127.0.0.1:${PORT} (demo@exemple.test / demo)`));

if (process.env.MOCK_INCOMING) {
  let n = 0;
  setInterval(() => {
    n += 1;
    addEmail({ from: [{ name: 'Sophie Lavoie', email: 'sophie@exemple.test' }], subject: `Nouveau message en direct nº ${n}`,
      html: `<p>Ce message est arrivé pendant que la page était ouverte (${new Date().toLocaleTimeString('fr-CA')}).</p>` });
    bump();
  }, Number(process.env.MOCK_INCOMING) * 1000 || 30e3);
}
