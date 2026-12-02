// Les accusés de lecture : celui qu'un expéditeur demande (la personne choisit de l'envoyer ou non, rien ne part tout seul),
// et ceux qui nous reviennent, dits en clair.
import { S, fail, isJunk, role } from './app.js';
import { bind, blobText, jmap } from './jmap.js';
import { sendRaw } from './guests.js';
import { mdnPart, parseMdn, wantsReceipt } from './mdn.js';
import { mdnMime } from './rsvp.js';
import { fullDate, h, icon, prefs, t, toast, who } from './ui.js';

// Les demandes déjà tranchées sur cet appareil, au cas où le serveur ne garde pas le mot-clé « $MDNSent ».
const KEPT = 'harfang-accuses';
let answered = null;
function done() {
  if (answered) return answered;
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(KEPT) || 'null'); } catch { /* abîmé */ }
  return (answered = new Set(kept?.owner === prefs.owner && Array.isArray(kept.ids) ? kept.ids : []));
}
const keyOf = (e) => e.messageId?.[0] || e.id;
function settle(e) {
  done().add(keyOf(e));
  try { localStorage.setItem(KEPT, JSON.stringify({ owner: prefs.owner, ids: [...done()].slice(-500) })); } catch { /* sans mémoire */ }
  e.keywords = { ...e.keywords, $mdnsent: true };
  if (!S.noKeywords) jmap([['Email/set', { accountId: S.acc, update: { [e.id]: { 'keywords/$mdnsent': true } } }, 'k']], [], { soft: ['k'] }).catch(() => {});
}

// L'expéditeur demande un accusé : on le dit, avec de quoi l'envoyer ou non. Rien pour un indésirable, ni à la corbeille.
export function receiptAsk(e) {
  const trash = role('trash');
  if (prefs.receipts === 'never' || isJunk(e) || (trash && e.mailboxIds?.[trash.id])) return null;
  const to = wantsReceipt(e, new Set((S.identities || []).map((i) => String(i.email || '').toLowerCase())));
  if (!to || done().has(keyOf(e))) return null;
  const from = e.from?.[0], elsewhere = from?.email && from.email.toLowerCase() !== to.toLowerCase();
  const box = h('div.banner.is-receipt', { role: 'note' }, icon('check', 16),
    h('span', t('{0} demande un accusé de lecture.', who(from) || to), elsewhere ? ' ' + t('L’accusé irait à {0}.', to) : ''),
    h('button.linkbtn', { type: 'button', 'data-f': 'accuse', onclick: () => answer(e, to, true, box) }, t('Envoyer l’accusé')),
    h('button.linkbtn', { type: 'button', 'data-f': 'sans-accuse', onclick: () => answer(e, to, false, box) }, t('Ne pas envoyer')));
  return box;
}
async function answer(e, to, send, box) {
  const buttons = [...box.querySelectorAll('button')];
  for (const b of buttons) b.disabled = true;
  try {
    if (send) {
      // De l'adresse qui a reçu le message, quand on en a plusieurs.
      const lists = new Set([...(e.to || []), ...(e.cc || [])].map((a) => String(a?.email || '').toLowerCase())), ids = S.identities || [];
      const mine = ids.find((i) => lists.has(String(i.email || '').toLowerCase())) || ids[0];
      if (!mine?.id) throw new Error('Aucune identité d’envoi n’existe sur le serveur pour ce compte.');
      const text = t('Votre message « {0} », envoyé le {1}, a été affiché le {2}.', e.subject || t('(sans objet)'), fullDate(e.sentAt || e.receivedAt), fullDate(new Date().toISOString()))
        + '\r\n\r\n' + t('Cet accusé confirme seulement que le message a été affiché : rien ne garantit qu’il a été lu ou compris.') + '\r\n';
      const raw = mdnMime({ from: { name: mine.name || '', email: mine.email }, to: { email: to }, subject: t('Lu : {0}', e.subject || ''), text, messageId: e.messageId?.[0] || '' });
      await sendRaw({ run: bind(), accountId: S.acc, role, identityId: mine.id, raw, name: 'accuse.eml', keep: false });
    }
    settle(e);
    box.remove();
    if (send) toast(t('Accusé de lecture envoyé'));
  } catch (err) { for (const b of buttons) b.disabled = false; fail(err); }
}

// Un accusé qui nous revient : qui a ouvert le message, ou l'a supprimé sans l'ouvrir.
const read = new Map();
export function receiptCard(e) {
  const part = mdnPart(e);
  if (!part) return null;
  const box = h('div.banner.is-receipt', { role: 'note' }, icon('check', 16), h('span.muted', t('Lecture de l’accusé…')));
  const paint = (m) => {
    const by = m.recipient || e.from?.[0]?.email || '';
    if (!by) return box.remove();
    const said = m.disposition === 'deleted' ? t('{0} a supprimé votre message sans l’ouvrir.', by)
      : m.disposition === 'displayed' ? t('{0} a ouvert votre message.', by) : t('{0} a reçu votre message.', by);
    box.replaceChildren(icon('check', 16), h('span', h('strong', said), ' ', h('span.muted', fullDate(e.sentAt || e.receivedAt))));
  };
  const got = read.get(part.blobId);
  if (got) paint(got);
  else {
    blobText(part.blobId, undefined, part.charset || '').then((text) => {
      const m = parseMdn(text);
      if (read.size > 50) read.clear();
      read.set(part.blobId, m);
      paint(m);
    }, () => box.remove());
  }
  return box;
}
