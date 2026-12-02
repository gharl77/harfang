// Les champs d'un modèle, remplis quand on l'insère : {prénom}, {nom}, {objet}, {date}… (ou {first name}, {name}, {subject}…). Ce
// qui n'a pas encore de valeur (pas de destinataire, pas d'objet) reste écrit, à remplir soi-même. Seul le texte du modèle est
// lu : ses balises ne sont jamais touchées. Le serveur n'en sait rien : tout se fait dans la page.
const FIELDS = {
  prenom: 'first', 'first name': 'first', firstname: 'first',
  nom: 'name', 'nom complet': 'name', name: 'name', 'full name': 'name',
  courriel: 'email', adresse: 'email', email: 'email',
  objet: 'subject', subject: 'subject',
  date: 'date', jour: 'day', day: 'day', heure: 'time', time: 'time',
  moi: 'me', 'mon nom': 'me', me: 'me', 'my name': 'me',
};
// Ceux qu'on montre, dans chaque langue.
export const FIELD_NAMES = { fr: ['prénom', 'nom', 'courriel', 'objet', 'date', 'jour', 'heure', 'moi'], en: ['first name', 'name', 'email', 'subject', 'date', 'day', 'time', 'me'] };
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const fieldOf = (raw) => FIELDS[plain(raw)] || '';
export const FIELD = /\{([^{}<>\n]{1,20})\}/g;

// « values » : { first, name, email, subject, date, day, time, me }. Rend le HTML rempli, et les champs restés à remplir.
export function fillFields(html, values) {
  const left = [];
  const out = String(html).split(/(<[^>]*>)/).map((part) => (part.startsWith('<') ? part : part.replace(FIELD, (m, raw) => {
    const k = fieldOf(raw);
    if (!k) return m;
    if (values[k]) return esc(values[k]);
    left.push(m);
    return m;
  }))).join('');
  return { html: out, left };
}
// Le prénom d'une personne : le premier mot de son nom ; « Fortin, Léa » se lit à l'envers. Rien pour une adresse seule.
export function firstName(a) {
  const n = String(a?.name || '').replace(/["“”]/g, '').trim();
  if (!n || n.includes('@')) return '';
  const m = /^([^,]+),\s*(.+)$/.exec(n);
  return (m ? m[2] : n).split(/\s+/)[0];
}
