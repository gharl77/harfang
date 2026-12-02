// Ce qu'on permet en partageant un dossier ou un calendrier (JMAP Sharing, RFC 9670 ; pour un dossier, le brouillon « JMAP Mail
// Sharing », pour un calendrier, « JMAP Calendars »), réduit à trois niveaux qui se comprennent d'un coup d'œil ; et, pour un
// serveur IMAP, la traduction en droits d'accès (RFC 4314). Rien ici ne dépend du navigateur : le serveur (lib/imap.js) et les
// essais (scripts/tenue-test.mjs) s'en servent aussi.

// Tous les droits d'un dossier (RFC 8621, plus « mayShare ») et d'un calendrier.
export const KEYS = {
  box: ['mayReadItems', 'mayAddItems', 'mayRemoveItems', 'maySetSeen', 'maySetKeywords', 'mayCreateChild', 'mayRename', 'mayDelete', 'maySubmit', 'mayShare'],
  cal: ['mayReadFreeBusy', 'mayReadItems', 'mayWriteAll', 'mayWriteOwn', 'mayUpdatePrivate', 'mayRSVP', 'mayShare', 'mayDelete'],
};
// Du plus petit au plus grand ; ce qui n'est pas nommé n'est pas permis. Lire un dossier, c'est aussi pouvoir y marquer un
// message comme lu : sans quoi chaque message ouvert serait une erreur.
export const LEVELS = {
  box: {
    read: ['mayReadItems', 'maySetSeen'],
    edit: ['mayReadItems', 'maySetSeen', 'maySetKeywords', 'mayAddItems', 'mayRemoveItems'],
    all: ['mayReadItems', 'maySetSeen', 'maySetKeywords', 'mayAddItems', 'mayRemoveItems', 'mayCreateChild', 'mayRename', 'mayDelete', 'mayShare'],
  },
  cal: {
    read: ['mayReadFreeBusy', 'mayReadItems'],
    edit: ['mayReadFreeBusy', 'mayReadItems', 'mayWriteAll', 'mayWriteOwn', 'mayUpdatePrivate', 'mayRSVP'],
    all: ['mayReadFreeBusy', 'mayReadItems', 'mayWriteAll', 'mayWriteOwn', 'mayUpdatePrivate', 'mayRSVP', 'mayShare', 'mayDelete'],
  },
};
export const ORDER = ['read', 'edit', 'all'];
// Les droits complets d'un niveau : chaque droit dit, vrai ou faux.
export const rightsOf = (kind, level) => Object.fromEntries(KEYS[kind].map((k) => [k, LEVELS[kind][level].includes(k)]));
// Le niveau que donnent des droits ; « custom » s'ils ne sont aucun des trois (posés ailleurs : on les garde tels quels).
export function levelOf(kind, rights) {
  for (const level of ORDER) if (KEYS[kind].every((k) => !!rights?.[k] === LEVELS[kind][level].includes(k))) return level;
  return 'custom';
}
// Un partage complet, prêt à envoyer : chaque personne, ses droits ; personne, null (RFC 9670).
export function shareMap(rows) {
  const out = {};
  for (const r of rows || []) if (r?.id && r.rights) out[r.id] = r.rights;
  return Object.keys(out).length ? out : null;
}
// Ce qui change entre deux partages : à qui l'on donne (ou change) des droits, à qui on les retire.
export function shareDiff(before, after) {
  const was = before || {}, now = after || {}, same = (a, b) => Object.keys({ ...a, ...b }).every((k) => !!a?.[k] === !!b?.[k]);
  return { set: Object.keys(now).filter((id) => !was[id] || !same(was[id], now[id])), drop: Object.keys(was).filter((id) => !now[id]) };
}

// IMAP (RFC 4314) : l voir le dossier, r lire, s lu/non lu, w étiquettes et indicateurs, i ajouter, p poster, k créer un
// sous-dossier, x supprimer ou renommer le dossier, t marquer pour suppression, e effacer pour de bon, a gérer les droits. La
// correspondance est celle de RFC 8621 ; « a » est « mayShare » (brouillon JMAP Mail Sharing).
const TO_ACL = { mayReadItems: 'lr', mayAddItems: 'i', mayRemoveItems: 'te', maySetSeen: 's', maySetKeywords: 'w', mayCreateChild: 'k', mayRename: 'x', mayDelete: 'x', mayShare: 'a' };
const LETTERS = 'lrswipkxtea';
export const toAcl = (rights) => [...new Set(Object.entries(TO_ACL).filter(([k]) => rights?.[k]).flatMap(([, v]) => [...v]))]
  .sort((a, b) => LETTERS.indexOf(a) - LETTERS.indexOf(b)).join('');
// Les droits d'un dossier d'après ceux d'IMAP. Les anciens « c » et « d » (RFC 2086) valent « k » et « xte ».
// « c » et « d » sont les droits d'avant (RFC 2086). Un serveur d'aujourd'hui les ajoute pour les vieux clients (Dovecot met
// « d » dès qu'on peut effacer) : on ne les lit que s'il ne donne aucun des droits qui les remplacent (k, x, t, e).
export function fromAcl(letters) {
  const raw = String(letters || ''), s = new Set(/[kxte]/.test(raw) ? raw.replace(/[cd]/g, '') : raw.replace(/c/g, 'k').replace(/d/g, 'xte'));
  return { mayReadItems: s.has('l') && s.has('r'), mayAddItems: s.has('i'), mayRemoveItems: s.has('t') && s.has('e'), maySetSeen: s.has('s'), maySetKeywords: s.has('w'),
    mayCreateChild: s.has('k'), mayRename: s.has('x'), mayDelete: s.has('x'), maySubmit: false, mayShare: s.has('a') };
}
// Le nom d'une personne pour un serveur IMAP : son adresse ou son identifiant, sans espace ni guillemet. Pas « anyone » ni
// « authenticated » (tout le monde, ou tous les comptes du serveur), ni un droit retiré (« -nom ») : on partage avec quelqu'un.
const EVERYONE = /^(?:anyone|anonymous|authenticated)$/i;
export const aclName = (s) => { const x = String(s ?? '').trim(); return x.length <= 200 && /^[^\s"\\\x00-\x1f\x7f-][^\s"\\\x00-\x1f\x7f]*$/.test(x) && !EVERYONE.test(x) ? x : ''; };
export const isEveryone = (s) => EVERYONE.test(String(s ?? '').trim());
