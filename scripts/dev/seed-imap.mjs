// Remplit le serveur IMAP d'essai de messages variés : conversation répartie entre la boîte de réception
// et les envoyés, HTML, pièces jointes, image intégrée, jeux de caractères anciens, lettre d'information.
import { ImapFlow } from 'imapflow';
import MailComposer from 'nodemailer/lib/mail-composer';

const PORT = Number(process.env.IMAP_TEST_PORT) || 11143;
const USER = process.env.SEED_USER || 'demo@exemple.test';
const ago = (h) => new Date(Date.now() - h * 3600e3);
const build = (o) => new MailComposer(o).compile().build();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export async function seed() {
  const c = new ImapFlow({ host: '127.0.0.1', port: PORT, secure: false, doSTARTTLS: false, auth: { user: USER, pass: 'demo' }, logger: false });
  await c.connect();
  for (const box of ['INBOX', 'Sent', 'Drafts', 'Trash', 'Junk', 'Archive', 'Projets', 'Projets/Terrasse']) {
    await c.mailboxCreate(box).catch(() => {});
    const mb = await c.mailboxOpen(box);
    if (mb.exists) await c.messageDelete('1:*');
  }
  const put = async (box, o, flags = [], hours = 1) => c.append(box, Buffer.isBuffer(o) ? o : await build({ date: ago(hours), ...o }), flags, ago(hours));
  const me = { name: 'Camille Démo', address: USER };
  const maude = { name: 'Maude Tremblay', address: 'maude@exemple.test' };

  await put('INBOX', { from: maude, to: me, subject: 'Plan de la terrasse', messageId: '<t1@exemple.test>', text: 'Bonjour Camille,\n\nVoici le plan révisé de la terrasse. Dis-moi ce que tu en penses.\n\nMaude', html: '<p>Bonjour Camille,</p><p>Voici le <b>plan révisé</b> de la terrasse. Dis-moi ce que tu en penses.</p><p>Maude</p>', attachments: [{ filename: 'plan-terrasse.pdf', content: Buffer.from('%PDF-1.4\n% essai\n'), contentType: 'application/pdf' }] }, ['\\Seen'], 30);
  await put('Sent', { from: me, to: maude, subject: 'Re: Plan de la terrasse', messageId: '<t2@exemple.test>', inReplyTo: '<t1@exemple.test>', references: ['<t1@exemple.test>'], text: 'Merci Maude, ça me semble très bien. Peut-on élargir l’escalier ?' }, ['\\Seen'], 28);
  await put('INBOX', { from: maude, to: me, subject: 'Re: Plan de la terrasse', messageId: '<t3@exemple.test>', inReplyTo: '<t2@exemple.test>', references: ['<t1@exemple.test>', '<t2@exemple.test>'], text: 'Oui, sans problème : je passe à 1,5 m.' }, [], 2);
  await put('INBOX', { from: { name: 'Olivier Gagnon', address: 'olivier@exemple.test' }, to: me, cc: maude, subject: 'Photos du chalet', messageId: '<p1@exemple.test>', html: '<p>Salut ! Une photo du lac ce matin :</p><p><img src="cid:lac@exemple.test" alt="lac"></p><p>À bientôt</p>', attachments: [{ filename: 'lac.png', content: PNG, contentType: 'image/png', cid: 'lac@exemple.test' }, { filename: 'notes.txt', content: 'Apporter du bois.\n', contentType: 'text/plain' }] }, ['\\Flagged'], 5);
  await put('INBOX', { from: { name: 'Infolettre du Marché', address: 'infolettre@marche.exemple.test' }, to: me, subject: 'Les arrivages de la semaine', messageId: '<n1@exemple.test>', headers: { 'List-Unsubscribe': '<https://marche.exemple.test/desabonner?u=1>, <mailto:desabonner@marche.exemple.test>' }, html: '<html><head><style>p{color:#333}</style></head><body><table width="600"><tr><td><h1>Arrivages</h1><p>Courges, pommes &amp; poires &eacute;clatantes.</p><img src="https://marche.exemple.test/pixel.gif" width="1" height="1"></td></tr></table></body></html>' }, [], 8);
  // Message ancien en ISO-8859-1 et « quoted-printable », sans partie HTML.
  await put('INBOX', Buffer.from(['From: =?ISO-8859-1?Q?Ren=E9e_C=F4t=E9?= <renee@exemple.test>', `To: ${USER}`, 'Subject: =?ISO-8859-1?Q?R=E9union_d=27=E9quipe_report=E9e?=', 'Message-ID: <l1@exemple.test>', `Date: ${ago(50).toUTCString().replace('GMT', '+0000')}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=ISO-8859-1', 'Content-Transfer-Encoding: quoted-printable', '', 'La r=E9union est report=E9e =E0 jeudi, m=EAme heure. Pr=E9venez-moi en cas d=', '=27emp=EAchement.', ''].join('\r\n'), 'latin1'), ['\\Seen', '\\Answered'], 50);
  await put('INBOX', { from: { name: 'Banque Exemple', address: 'avis@banque.exemple.test' }, to: me, subject: 'Votre relevé est prêt', messageId: '<b1@exemple.test>', text: 'Votre relevé de novembre est disponible dans votre espace client.' }, ['\\Seen', 'harfang-cat-blue'], 75);
  for (let i = 1; i <= 60; i++) await put('Archive', { from: { name: `Correspondant ${i}`, address: `c${i}@exemple.test` }, to: me, subject: `Dossier ${String(i).padStart(2, '0')}`, messageId: `<a${i}@exemple.test>`, text: `Contenu du dossier numéro ${i}.` }, ['\\Seen'], 100 + i);
  await put('Junk', { from: { name: 'Gagnez gros', address: 'promo@pourriel.exemple.test' }, to: me, subject: 'Vous avez gagné !!!', messageId: '<j1@exemple.test>', text: 'Cliquez ici pour réclamer votre prix.' }, ['$Junk'], 12);
  await put('Projets/Terrasse', { from: maude, to: me, subject: 'Soumission du menuisier', messageId: '<s1@exemple.test>', text: 'La soumission est de 4 200 $, matériaux compris.' }, ['\\Seen'], 200);
  // Message mal formé, comme on en trouve dans les vieilles boîtes : date illisible, pas d'identifiant.
  await c.append('Projets/Terrasse', Buffer.from(['From: Vieux Logiciel <vieux@exemple.test>', `To: ${USER}`, 'Subject: Date illisible', 'Date: mardi 32 brumaire, vers midi', '', 'Ce message a une date que personne ne sait lire.', ''].join('\r\n')), ['\\Seen'], ago(300));
  await c.logout();
}
if (import.meta.url === `file://${process.argv[1]}`) seed().then(() => console.log('boîte d’essai remplie'));
