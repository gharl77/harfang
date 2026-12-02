// Un message revenu (avis de non-remise) dit en clair, au-dessus de lui : à qui il n'a pas été remis, pourquoi, et de quoi
// corriger et renvoyer. Le message lui-même n'est pas touché.
import { FULL_PROPS, S, composer, fail, role } from './app.js';
import { blobText, blobUrl, jmap, ref, upload } from './jmap.js';
import { messageIdOf, originalPart, parseDsn, reasonOf, statusPart } from './dsn.js';
import { fullDate, h, icon, t, toast } from './ui.js';

const REASON = {
  mailbox: () => t('Cette adresse n’existe pas chez son fournisseur : vérifiez son orthographe.'),
  domain: () => t('Ce domaine n’existe pas ou ne reçoit pas de courriel : vérifiez ce qui suit le « @ ».'),
  syntax: () => t('Cette adresse est mal écrite.'),
  moved: () => t('Cette personne a changé d’adresse.'),
  address: () => t('Cette adresse est refusée : vérifiez-la.'),
  closed: () => t('Cette boîte aux lettres est fermée ou ne reçoit plus de courriel.'),
  full: () => t('La boîte aux lettres de ce destinataire est pleine : réessayez plus tard, ou écrivez-lui autrement.'),
  size: () => t('Le message est trop gros pour ce destinataire : allégez ou retirez des pièces jointes.'),
  unreachable: () => t('Le serveur du destinataire ne répond pas.'),
  expired: () => t('Le serveur du destinataire n’a pas répondu à temps : l’envoi est abandonné.'),
  unauthenticated: () => t('Refusé faute de preuve qu’il vient bien de votre domaine (SPF, DKIM, DMARC) : c’est un réglage du serveur d’envoi, à voir avec qui gère votre courriel.'),
  refused: () => t('Le serveur du destinataire a refusé le message, par une règle ou un filtre de sa part.'),
  content: () => t('Le contenu du message a été refusé.'),
  later: () => t('Pas encore remis : le serveur réessaie.'),
  delivered: () => t('Remis.'),
  other: () => t('Le serveur du destinataire a refusé le message.'),
};
export const reasonText = (r) => (REASON[reasonOf(r)] || REASON.other)();

// Les avis déjà lus, pour qu'un message redessiné ne les redemande pas.
const read = new Map();
export function bounceCard(e) {
  const part = statusPart(e);
  if (!part) return null;
  const box = h('div.banner.is-bounce', { role: 'note' }, icon('send', 16), h('span.muted', t('Lecture de l’avis de non-remise…')));
  const got = read.get(part.blobId);
  if (got) paint(box, got, e);
  else {
    blobText(part.blobId, undefined, part.charset || '').then((text) => {
      const dsn = parseDsn(text);
      if (read.size > 50) read.clear();
      read.set(part.blobId, dsn);
      paint(box, dsn, e);
    }, () => box.remove());
  }
  return box;
}
function paint(box, dsn, e) {
  const all = dsn.recipients;
  if (!all.length) return box.remove();
  const failed = all.filter((r) => r.action === 'failed'), later = all.filter((r) => reasonOf(r) === 'later' && r.action !== 'failed'), done = all.filter((r) => reasonOf(r) === 'delivered');
  const bad = failed.length > 0, title = bad ? t('Ce message n’a pas pu être remis') : later.length ? t('Ce message n’est pas encore remis') : t('Ce message a été remis');
  const line = (r) => h('li', h('strong', h('bdi', r.address)), ' — ', reasonText(r), r.until && reasonOf(r) === 'later' ? ' ' + t('Il réessaie jusqu’au {0}.', fullDate(new Date(r.until).toISOString())) : '');
  const said = [...failed, ...later].filter((r) => r.diagnostic || r.raw);
  box.className = 'banner is-alert is-bounce' + (bad ? '' : ' is-calm');
  box.replaceChildren(icon('send', 18), h('div.alert-text', h('strong', title), h('ul.bounce-list', [...failed, ...later, ...done].map(line)),
    said.length > 0 && h('details.bounce-raw', h('summary', t('Réponse du serveur')), said.map((r) => h('p', h('bdi', r.address), ' : ', r.diagnostic || r.raw)))),
  bad && h('div.alert-acts', h('button.linkbtn', { type: 'button', 'data-f': 'renvoyer', onclick: (ev) => resend(e, failed, ev.currentTarget) }, t('Corriger et renvoyer'))));
}

// Corriger et renvoyer : le message d'origine, retrouvé dans les éléments envoyés par son numéro, s'ouvre comme un nouveau
// message ; les adresses refusées y sont marquées. Sinon, celui que l'avis porte en entier est repris comme brouillon.
async function resend(e, failed, btn) {
  btn.disabled = true;
  try {
    const part = originalPart(e), id = part ? messageIdOf(await blobText(part.blobId).catch(() => '')) : '', sent = role('sent');
    let orig = null;
    if (id) {
      const r = await jmap([['Email/query', { accountId: S.acc, filter: { ...(sent ? { inMailbox: sent.id } : {}), header: ['Message-ID', id] }, limit: 5 }, 'q'],
        ['Email/get', { accountId: S.acc, '#ids': ref('q', 'Email/query', '/ids'), properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
      orig = r.e.list.find((m) => (m.messageId || []).some((x) => `<${x}>` === id)) || null;
    }
    if (!orig && part && /^message\/(?:rfc822|global)$/i.test(part.type)) orig = await imported(part);
    if (!orig) return toast(t('Le message d’origine n’est ni joint à cet avis ni dans vos éléments envoyés.'), { error: true });
    const refused = failed.map((r) => ({ email: r.address, why: reasonText(r) }));
    await composer.open({ mode: orig.keywords?.$draft ? 'draft' : 'again', email: orig, refused });
    if (orig.keywords?.$draft) toast(t('Le message d’origine est repris comme brouillon.'));
  } catch (ex) { fail(ex); } finally { btn.disabled = false; }
}
// Le message joint à l'avis, versé dans les brouillons : il se reprend alors comme eux, pièces jointes comprises.
async function imported(part) {
  const drafts = role('drafts');
  if (!drafts) return null;
  const got = await fetch(blobUrl(part.blobId, 'message.eml', 'message/rfc822'), { cache: 'no-store' });
  if (!got.ok) throw new Error('Pièce introuvable');
  const up = await upload(new File([await got.arrayBuffer()], 'message.eml', { type: 'message/rfc822' }));
  const r = await jmap([['Email/import', { accountId: S.acc, emails: { o: { blobId: up.blobId, mailboxIds: { [drafts.id]: true }, keywords: { $draft: true, $seen: true } } } }, 'i']]);
  const made = r.i.created?.o?.id;
  if (!made) throw new Error(r.i.notCreated?.o?.description || 'Le message d’origine n’a pas pu être repris');
  const g = await jmap([['Email/get', { accountId: S.acc, ids: [made], properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
  return g.e.list[0] || null;
}
