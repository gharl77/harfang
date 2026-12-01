// Ce qu'une notification dit d'un courriel. Le serveur (comptes locaux), le travailleur de service et la page s'en servent tous
// les trois : elle se lit de la même façon, d'où qu'elle vienne. Elle ne nomme jamais Harfang : son icône suffit.
import { personName, tidyName } from './parts.js';

// Ce qu'on accepte d'y lire, du plus bavard au plus discret. C'est un choix propre à chaque appareil : ce qui paraît sur un
// téléphone verrouillé n'est pas ce qu'on veut lire sur un ordinateur.
export const DETAILS = ['text', 'start', 'subject', 'sender', 'none'];
export const USUAL = 'subject';
const ROOM = { text: 600, start: 140 }; // caractères du message
const WORDS = {
  fr: { mail: 'Nouveau courriel', many: (n) => `${n} autres nouveaux courriels`, empty: '(sans objet)', reminder: 'Rappel', about: (s) => `Rappel\u00a0: ${s}`, quiet: 'Courrier à jour', ready: 'Les notifications sont activées sur cet appareil.' },
  en: { mail: 'New email', many: (n) => `${n} more new emails`, empty: '(no subject)', reminder: 'Reminder', about: (s) => `Reminder: ${s}`, quiet: 'Mail up to date', ready: 'Notifications are turned on for this device.' },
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
export function notice({ from = null, subject = '', text = '', account = '', reminder = false, others = 0, detail = USUAL, lang = 'fr' }) {
  const w = words(lang), where = account ? ` (${cut(tidyName(account), 30)})` : '';
  if (others) return { title: w.many(others) + where, body: '' };
  if (detail === 'none') return { title: (reminder ? w.reminder : w.mail) + where, body: '' };
  const title = cut(tidyName(personName(from)) || w.mail, where ? Math.max(20, 46 - where.length) : 60) + where;
  if (detail === 'sender') return { title, body: reminder ? w.reminder : w.mail };
  const about = cut(tidyName(subject), 160) || w.empty, start = ROOM[detail] ? excerpt(text, ROOM[detail], detail === 'start') : '';
  return { title, body: [reminder ? w.about(about) : about, start].filter(Boolean).join('\n') };
}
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
// Une courte empreinte d'un identifiant, pour dire lesquels sont encore non lus.
export const brief = (id) => { let x = 0x811c9dc5; for (let i = 0; i < id.length; i++) x = Math.imul(x ^ id.charCodeAt(i), 0x01000193); return (x >>> 0).toString(36); };
export const tagOf = (account, email) => `harfang-${account || 'courriel'}-${brief(String(email))}`;
