// Ce qu'une notification dit d'un courriel. Le serveur (comptes locaux), le travailleur de service et la page s'en servent tous
// les trois : elle se lit de la même façon, d'où qu'elle vienne. Elle ne nomme jamais Harfang : son icône suffit.
import { personName, tidyName } from './parts.js';

// Ce qu'on accepte d'y lire, du plus bavard au plus discret. C'est un choix propre à chaque appareil : ce qui paraît sur un
// téléphone verrouillé n'est pas ce qu'on veut lire sur un ordinateur.
export const DETAILS = ['text', 'start', 'subject', 'sender', 'none'];
export const USUAL = 'subject';
const ROOM = { text: 600, start: 140 }; // caractères du message
const WORDS = {
  fr: { mail: 'Nouveau courriel', many: (n) => `${n} autres nouveaux courriels`, empty: '(sans objet)', reminder: 'Rappel', about: (s) => `Rappel\u00a0: ${s}`, archive: 'Archiver', read: 'Marquer comme lu', join: 'Rejoindre', code: (c) => `Code\u00a0: ${c}`, copy: 'Copier le code', unanswered: 'Sans réponse', silent: (s) => `Sans réponse\u00a0: ${s}`, todo: 'À faire', task: (s) => `À faire\u00a0: ${s}`, quiet: 'Courrier à jour', ready: 'Les notifications sont activées sur cet appareil.', down: (n) => `Le serveur de courriel ne répond plus depuis ${n} minutes. Harfang réessaie et vous préviendra dès qu’il répondra.`, back: 'Le serveur de courriel répond de nouveau.' },
  en: { mail: 'New email', many: (n) => `${n} more new emails`, empty: '(no subject)', reminder: 'Reminder', about: (s) => `Reminder: ${s}`, archive: 'Archive', read: 'Mark as read', join: 'Join', code: (c) => `Code: ${c}`, copy: 'Copy code', unanswered: 'No reply', silent: (s) => `No reply: ${s}`, todo: 'To do', task: (s) => `To do: ${s}`, quiet: 'Mail up to date', ready: 'Notifications are turned on for this device.', down: (n) => `The mail server has not answered for ${n} minutes. Harfang keeps trying and will tell you as soon as it answers.`, back: 'The mail server is answering again.' },
};
export const words = (lang) => WORDS[lang] || WORDS.fr;
export const detailOf = (v) => (DETAILS.includes(v) ? v : USUAL);

// Les infolettres remplissent le début de leur texte de caractères qu'on ne voit pas.
const UNSEEN = new RegExp(`[${String.fromCharCode(0xad, 0x34f, 0x200b, 0x200c, 0x2060, 0xfeff)}]`, 'g');
function cut(text, most) {
  if (text.length <= most) return text;
  const s = text.slice(0, most), end = s.lastIndexOf(' ');
  return s.slice(0, end > most * 0.6 ? end : most).replace(/[\ud800-\udbff]$/, '').replace(/[\s,;:]+$/, '') + '…';
}
// Le début d'un message : ses lignes, sans les vides.
export function excerpt(text, most, oneLine = false) {
  const lines = String(text || '').slice(0, most * 12).replace(UNSEEN, '').split(/[\r\n\u2028\u2029]+/).map(tidyName).filter(Boolean);
  return cut(lines.join(oneLine ? ' ' : '\n'), most);
}

// « account » : le compte qui a reçu le message, s'il y en a plusieurs ; il paraît entre parenthèses, à la droite de
// l'expéditeur, qui lui laisse la place. « text » : le début du message, s'il est connu.
// « reminder » : un message reporté qui revient ; « nudge » : un message envoyé resté sans réponse (« from » : à qui il était adressé) ;
// « todo » : un message à faire, l'échéance venue. « code » : le code à usage unique qu'il donne (voir codeIn), dit en premier.
export function notice({ from = null, subject = '', text = '', account = '', reminder = false, nudge = false, todo = false, others = 0, detail = USUAL, lang = 'fr', code = '' }) {
  const w = words(lang), where = account ? ` (${cut(tidyName(account), 30)})` : '';
  if (others) return { title: w.many(others) + where, body: '' };
  const kind = todo ? w.todo : nudge ? w.unanswered : reminder ? w.reminder : w.mail;
  if (detail === 'none') return { title: kind + where, body: '' };
  const title = cut(tidyName(personName(from)) || w.mail, where ? Math.max(20, 46 - where.length) : 60) + where;
  if (detail === 'sender') return { title, body: kind };
  const about = cut(tidyName(subject), 160) || w.empty, start = ROOM[detail] ? excerpt(text, ROOM[detail], detail === 'start') : '';
  return { title, body: [code && w.code(code), todo ? w.task(about) : nudge ? w.silent(about) : reminder ? w.about(about) : about, start].filter(Boolean).join('\n') };
}
// Les boutons d'une notification : pour un courriel, l'archiver ou le marquer comme lu (copier son code, s'il en donne un) ; pour une
// réunion en ligne, la rejoindre. Bien des systèmes n'en montrent pas (iPhone, Safari).
export function buttons({ mail = false, join = '', lang = 'fr', room = 0, code = false }) {
  const w = words(lang), list = join ? ['join'] : mail ? (code ? ['copy', 'read'] : ['archive', 'read']) : [];
  return room > 0 ? list.slice(0, room).map((action) => ({ action, title: w[action] })) : [];
}
// Ce que la personne veut qu'on lui annonce, sur cet appareil : pas pendant ses heures calmes, seulement certaines personnes,
// seulement certains dossiers (d'ordinaire, la boîte de réception). « r » : { zone, quiet : { from, to }, people, list, boxes }.
const minutes = (v) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '')); return m ? (+m[1] * 60 + +m[2]) % 1440 : -1; };
export function quietNow(r, now = Date.now()) {
  const from = minutes(r?.quiet?.from), to = minutes(r?.quiet?.to);
  if (from < 0 || to < 0 || from === to) return false;
  let here;
  try { here = minutes(new Intl.DateTimeFormat('en-GB', { timeZone: r.zone || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)); } catch { return false; }
  return from < to ? here >= from && here < to : here >= from || here < to;
}
export const fromWanted = (r, from) => {
  if (r?.people !== 'known' && r?.people !== 'list') return true;
  const email = String(from?.email || '').toLowerCase();
  return !!email && (r.list || []).some((x) => (x.startsWith('@') ? email.endsWith(x) : x === email));
};
// Les dossiers d'un compte qu'on veut voir annoncés ; aucun choix : la boîte de réception.
export const boxesWanted = (r, account = '') => { const list = r?.boxes?.[account]; return Array.isArray(list) ? list : null; };
export const boxWanted = (r, account, box, inbox) => { const list = boxesWanted(r, account); return list ? list.includes(box) : box === inbox; };
// Le texte d'un message qui n'est qu'en HTML, pour en lire le début. Chaque recherche va d'un bout à l'autre une seule fois.
const SIGNS = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ecirc: 'ê', rsquo: '’', lsquo: '‘', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»' };
export function fromHtml(html) {
  return String(html || '').replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').replace(/<(style|script|head|title)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/table)\b[^>]*(?:>|$)/gi, '\n').replace(/<[^>]*(?:>|$)/g, ' ')
    .replace(/&(#x?[0-9a-f]{1,8}|[a-z]{2,8});/gi, (m, e) => {
      if (e[0] !== '#') return SIGNS[e.toLowerCase()] ?? m;
      try { return String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)); } catch { return ' '; }
    });
}
// Le code qu'un message donne à recopier (validation, connexion, accès), pour le copier d'un geste. Rien si le message ne parle pas
// d'un tel code : un code postal, un code promo, une erreur ou un numéro de commande ne comptent pas. Le message lui-même n'en est
// pas touché. « subject » et « text » : son objet et le début de son texte (en texte simple).
const CODE_WORD = /\b(?:codes?|c[oó]digos?|codice|passcode|otp|pin|one[- ]time password|mot de passe (?:à usage unique|temporaire|unique)|einmal(?:passwort|kennwort|code))\b/gi;
const NOT_CODE = /postal|zip|promo|coupon|discount|r[ée]duc|rabais|cadeau|gift|voucher|bon d.achat|offre|offer|qr|barres?\b|bar ?code|source|conduite|conduct|[ée]thique|ethic|route|civil|p[ée]nal|dress|vestimentaire|couleur|colou?r|html|css|erreur|error|status|statut|http|parrain|referral|invitation|tracking|suivi|colis|client|customer|produit|product|article|sku|fiscal|tax|naf|ape\b|swift|bic\b|iban|area|r[ée]gion|pays|country|langue|language|review|scanning|owners|morse|g[ée]n[ée]tique|genetic|merchant|marchand|r[ée]servation|booking|order|commande|transaction|autoris|authoriz|facture|invoice|re[çc]u\b|receipt|paiement|payment/i;
const ABOUT_CODE = /v[ée]rif|confirm|connexion|connecter|sign[- ]?in|log[- ]?in|s[ée]cur|one[- ]time|usage unique|otp|2fa|mfa|authenti|passcode|temporaire|temporar|valid|expir|entre[rz]|saisi|tape[rz]|enter|share|partag|account|compte|password|mot de passe|acc[èe]s|access|r[ée]initialis|reset|identit/i;
// Un code : des chiffres (« 482913 », « 482 913 », « G-482913 »), ou des majuscules mêlées de chiffres (« X7K9P2 », « Q4X-9PZ »). Ni un montant,
// ni une partie d'adresse ou de numéro de téléphone (« 1 800 555 1234 »), ni une durée.
const CODE_AT = /(?<![\w/=&@#$€£%+-]|\d[.,: ])(?:[A-Z]{1,3}-)?(\d{3,4}[ -]\d{3,4}|\d{4,10}|(?=[A-Z\d]*\d)(?=[A-Z\d]*[A-Z])[A-Z\d]{5,10}|(?=[A-Z\d-]*\d)[A-Z\d]{3,4}-[A-Z\d]{3,4})(?![\w/=&@%€$£+]|[.,: -]\d| ?[%€$£]| (?:ans|years?|jours?|days?|min|minutes?|heures?|hours?|h|km|points?|pts|miles|personnes|people)\b)/g;
const CODE_LINE = /^(?:[A-Z]{1,3}-)?(\d{3,4}[ -]?\d{3,4}|\d{4,10}|\d(?: \d){3,9}|(?=[A-Z\d]*\d)(?=[A-Z\d]*[A-Z])[A-Z\d]{5,10}|(?=[A-Z\d-]*\d)[A-Z\d]{3,4}-[A-Z\d]{3,4})$/;
const year = (c) => /^(19|20)\d\d$/.test(c);
const bare = (c) => (/\d/.test(c) && !/[A-Z]/.test(c) ? c.replace(/[ -]/g, '') : c);
function codeWords(s) {
  const out = [];
  for (const m of String(s).matchAll(CODE_WORD)) {
    if (m[0].toLowerCase() === 'pin' && m[0] !== 'PIN') continue; // une épingle, pas un NIP
    const around = s.slice(Math.max(0, m.index - 18), m.index) + ' ' + s.slice(m.index + m[0].length, m.index + m[0].length + 22);
    if (!NOT_CODE.test(around)) out.push({ at: m.index, end: m.index + m[0].length });
  }
  return out;
}
// Le premier code trouvé après le mot (dans la phrase qui suit), sinon juste avant (« 482913 est votre code »).
function codeNear(s, w) {
  const after = s.slice(w.end, w.end + 140);
  for (const m of after.matchAll(CODE_AT)) {
    if (!year(m[1]) || after.slice(0, m.index).trim().length <= 6) return bare(m[1]);
  }
  const before = s.slice(Math.max(0, w.at - 40), w.at), last = [...before.matchAll(CODE_AT)].pop();
  if (last && !year(last[1]) && !/[.!?\n\d]/.test(before.slice(last.index + last[0].length))) return bare(last[1]);
  return '';
}
// Une ligne qui ne porte que le code, comme ces encadrés en gros caractères.
function codeLine(s) {
  for (const line of s.split(/\n/)) {
    const m = CODE_LINE.exec(line.replace(/[\s\u00a0]+/g, ' ').trim());
    if (m && !year(m[1])) return bare(m[1].replace(/ /g, ''));
  }
  return '';
}
export function codeIn({ subject = '', text = '' }) {
  const head = String(subject || '').slice(0, 300), body = String(text || '').slice(0, 3000).replace(/\r/g, '');
  if (!ABOUT_CODE.test(head + '\n' + body.slice(0, 1500))) return '';
  const top = codeWords(head), inside = codeWords(body);
  for (const w of top) { const c = codeNear(head, w); if (c) return c; }
  for (const w of inside) { const c = codeNear(body, w); if (c) return c; }
  if (inside.length) return codeLine(body.slice(inside[0].end, inside[0].end + 600));
  return top.length ? codeLine(body.slice(0, 1500)) : '';
}
// Une courte empreinte d'un identifiant, pour dire lesquels sont encore non lus.
export const brief = (id) => { let x = 0x811c9dc5; for (let i = 0; i < id.length; i++) x = Math.imul(x ^ id.charCodeAt(i), 0x01000193); return (x >>> 0).toString(36); };
export const tagOf = (account, email) => `harfang-${account || 'courriel'}-${brief(String(email))}`;
