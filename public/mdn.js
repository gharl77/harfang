// L'importance d'un message et l'accusé de lecture (RFC 8098), lus dans ses en-têtes ; et ce qu'un accusé reçu raconte.
// Rien ici ne dépend du navigateur.

// Les en-têtes lus avec le message (si le serveur les donne), et ceux qu'on écrit.
export const IMPORTANCE = 'header:Importance:asText', PRIORITY = 'header:X-Priority:asText', RECEIPT = 'header:Disposition-Notification-To:asText';
export const RECEIPT_SET = 'header:Disposition-Notification-To:asAddresses';

// « high », « low » ou '' (normale) : l'en-tête Importance d'abord ; sinon X-Priority, de 1 (la plus haute) à 5.
export function importanceOf(e) {
  const said = String(e?.[IMPORTANCE] || '').trim().toLowerCase();
  if (said) return /^high\b/.test(said) ? 'high' : /^low\b/.test(said) ? 'low' : '';
  const pri = /^\s*([1-5])\b/.exec(String(e?.[PRIORITY] || ''));
  return !pri ? '' : pri[1] <= '2' ? 'high' : pri[1] >= '4' ? 'low' : '';
}
// Ce qu'il faut écrire pour une importance donnée : Outlook lit l'un, d'autres logiciels l'autre.
export const importanceProps = (level) => (level === 'high' ? { [IMPORTANCE]: 'high', [PRIORITY]: '1 (Highest)' }
  : level === 'low' ? { [IMPORTANCE]: 'low', [PRIORITY]: '5 (Lowest)' } : {});

// L'adresse où l'expéditeur demande l'accusé de lecture : la première de l'en-tête, s'il y en a une qui tienne.
export function receiptTo(e) {
  const v = String(e?.[RECEIPT] || '').trim();
  if (!v) return '';
  const m = /<\s*([^<>\s@]+@[^<>\s@]+?)\s*>/.exec(v) || /(?:^|[\s,:;])([^<>\s@,;:"()]+@[^<>\s@,;:"()]+)/.exec(v);
  return m ? m[1].replace(/\.+$/, '') : '';
}
const looked = (e) => Object.keys(e?.keywords || {}).some((k) => k.toLowerCase() === '$mdnsent');
// Faut-il demander à la personne d'envoyer l'accusé ? Pas pour un message à elle-même, un brouillon, ni un accusé déjà
// envoyé ou refusé (le mot-clé « $MDNSent », RFC 3503, que les autres logiciels de courriel lisent aussi).
export function wantsReceipt(e, mine = new Set()) {
  const to = receiptTo(e);
  if (!to || looked(e) || e.keywords?.$draft) return '';
  if ((e.from || []).some((a) => mine.has(String(a?.email || '').toLowerCase()))) return '';
  return to;
}

// Un accusé de lecture reçu : la partie des logiciels (« message/disposition-notification »), et ce qu'elle dit.
export const mdnPart = (e) => (e?.attachments || []).find((a) => /^message\/(?:global-)?disposition-notification$/i.test(a.type || '')) || null;
export function parseMdn(text) {
  const head = {};
  let last = '';
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) { if (Object.keys(head).length) break; continue; }
    if (/^[ \t]/.test(line)) { if (last) head[last] += ' ' + line.trim(); continue; }
    const m = /^([A-Za-z][\w-]*)[ \t]*:[ \t]*(.*)$/.exec(line);
    last = m && !(m[1].toLowerCase() in head) ? m[1].toLowerCase() : '';
    if (last) head[last] = m[2].trim();
  }
  const typed = (v) => String(v || '').replace(/^[\w-]+[ \t]*;[ \t]*/, '').replace(/^<|>$/g, '').trim();
  // « manual-action/MDN-sent-manually; displayed » : ce qui compte est après le point-virgule.
  const disposition = (String(head.disposition || '').split(';')[1] || '').trim().toLowerCase().match(/^[a-z-]+/)?.[0] || '';
  return { recipient: typed(head['final-recipient'] || head['original-recipient']), messageId: (/<[^<>\s]+>/.exec(head['original-message-id'] || '') || [''])[0], disposition };
}
