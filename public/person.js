// La fiche d'une personne, d'un clic sur son nom dans un message : qui elle est, et ce qu'on peut faire de son adresse.
import { S, cardOf, composer, face, fail, homeAcc, knownAddr, noteCard, openContact, searchFrom } from './app.js';
import { editCard, importCards, nameParts, tellImport } from './contacts.js';
import { CAP, blobText, has } from './jmap.js';
import { addSender, isBlocked, isSafe, rulesAvailable } from './rules.js';
import { confirmDialog, copyText, h, menu, t, toast, who } from './ui.js';
import { readCards } from './vcard.js';
import { isGroup } from './fiches.js';

const ctx = () => ({ accountId: homeAcc, fail, saved: noteCard }); // son carnet, même depuis une boîte partagée
// « Ajouter aux contacts », la fiche déjà remplie.
export const addPerson = (a) => editCard(ctx(), null, { fill: { ...(a.name && a.name.trim() !== a.email ? { name: nameParts(a.name) } : {}), emails: { e1: { address: a.email } } } });
async function rule(kind, email) {
  try { if (await addSender(kind, email)) toast(kind === 'safe' ? t('{0} est maintenant un expéditeur approuvé', email) : t('{0} est bloqué', email)); } catch (e) { fail(e); }
}
export function personCard(anchor, a) {
  if (!a?.email) return;
  const email = a.email, mine = S.identities.some((i) => i.email?.toLowerCase() === email.toLowerCase()), card = cardOf(email);
  const status = mine ? t('Votre adresse') : card ? t('Dans vos contacts') : knownAddr(email) ? t('Vous lui avez déjà écrit') : t('Vous ne lui avez jamais écrit');
  const head = h('div.menu-head', face(a, 'lg'), h('div', h('strong', h('bdi', who(a))), h('span.menu-mail', email), h('small.muted', status)));
  menu(anchor, [
    !mine && { label: t('Écrire'), icon: 'compose', fn: () => composer.open({ mode: 'new', to: [{ name: a.name || '', email }] }) },
    { label: t('Chercher ses messages'), icon: 'search', fn: () => searchFrom(email) },
    { label: t('Copier l’adresse'), icon: 'link', fn: () => copyText(email, t('Adresse copiée')) },
    has(CAP.contacts) && !mine && (card ? { label: t('Voir sa fiche'), icon: 'users', fn: () => openContact(card.id) } : { label: t('Ajouter aux contacts'), icon: 'userPlus', fn: () => addPerson(a) }),
    ...(!mine && rulesAvailable() ? ['-',
      !isSafe(email) && { label: t('Approuver {0}', email), icon: 'shield', fn: () => rule('safe', email) },
      !isBlocked(email) && { label: t('Bloquer {0}', email), icon: 'junk', danger: true, fn: () => rule('blocked', email) }] : []),
  ], head);
}
// Une fiche reçue en pièce jointe (.vcf) : seule, elle s'ouvre, prête à enregistrer ; à plusieurs, elles s'ajoutent d'un coup.
export const isCardFile = (a) => /^text\/(?:x-)?vcard$/i.test(a.type || '') || /\.vcf$/i.test(a.name || '');
export async function addCardFile(att) {
  try {
    const found = readCards(await blobText(att.blobId));
    if (!found.length) return toast(t('Aucune fiche lisible dans ce fichier.'), { error: true });
    if (found.length === 1 && !isGroup(found[0])) return await editCard(ctx(), null, { fill: found[0] });
    if (!(await confirmDialog(t('Ajouter ces {0} contacts ?', found.length), t('Ceux qui sont déjà dans votre carnet ne seront pas répétés.'), t('Ajouter'), false))) return undefined;
    const r = await importCards(ctx(), found);
    for (const c of r.cards) noteCard(c);
    return tellImport(ctx(), r);
  } catch (e) { return fail(e); }
}
