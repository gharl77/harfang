// Les sous-adresses : « vous+boutique@exemple.test » arrive chez « vous@exemple.test », si le serveur les accepte (la plupart le
// font : Stalwart, Fastmail, Gmail, Dovecot avec Postfix…). Donnée à un seul site, elle dit qui l'a laissée filer ; une règle
// range ce qui y arrive, ou le jette. Rien ici ne dépend du navigateur.
const SEP = '+';
const low = (s) => String(s || '').trim().toLowerCase();

// Si « email » est une sous-adresse d'une des adresses « mine » : { address, tag, base }.
export function subOf(email, mine) {
  const e = low(email), at = e.lastIndexOf('@'), plus = e.indexOf(SEP);
  if (at < 1 || plus < 1 || plus > at - 2) return null;
  const base = e.slice(0, plus) + e.slice(at);
  if (!mine.some((m) => low(m) === base)) return null;
  return { address: e, tag: e.slice(plus + 1, at), base };
}
// La sous-adresse qui a reçu ce message (À ou Cc), s'il y en a une.
export const subIn = (e, mine) => [...(e.to || []), ...(e.cc || [])].map((a) => subOf(a?.email, mine)).find(Boolean) || null;
// Ce qu'on met après le « + » : lettres sans accents, chiffres, « . », « _ » et « - ». « Librairie Roy » → « librairie-roy ».
export const tagOf = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9._-]+/g, '-').replace(/^[-._]+|[-._]+$/g, '').slice(0, 40).replace(/[-._]+$/, '');
export const makeSub = (base, tag) => { const at = base.lastIndexOf('@'); return base.slice(0, at) + SEP + tag + base.slice(at); };
// La règle qui range ce qui arrive à une sous-adresse (le dossier se choisit ensuite) ; « id » : celui d'une nouvelle règle.
export const subRule = (address, id) => ({ id, name: address, enabled: true, match: 'all', conds: [{ field: 'to', op: 'contains', value: address }], stop: true });
