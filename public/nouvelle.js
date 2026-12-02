// Une nouvelle version de Harfang est publiée (le serveur le demande à GitHub une fois par jour ; voir lib/versions.js) : on le dit
// une fois par version, avec ses nouveautés et la façon de mettre à jour.
import { h, lang, t, toast } from './ui.js';

const SEEN = 'harfang.version-vue';
const HOW = { fr: 'https://github.com/gharl77/harfang/blob/main/docs/fr/administration.md#mise-à-jour', en: 'https://github.com/gharl77/harfang/blob/main/docs/en/administration.md#updating' };
export const howToUpdate = () => HOW[lang()] || HOW.fr;

export function tellNewer(newer) {
  if (!newer?.version) return;
  let seen = '';
  try { seen = localStorage.getItem(SEEN) || ''; } catch { /* sans mémoire : on le dira à chaque ouverture */ }
  if (seen === newer.version) return;
  try { localStorage.setItem(SEEN, newer.version); } catch { /* idem */ }
  toast(t('Harfang {0} est publié.', newer.version), { timeout: 15000, action: { label: t('Voir les nouveautés'), fn: () => open(newer.url, '_blank', 'noopener') } });
}

// La ligne des réglages (À propos, Administration).
export const newerLine = (newer) => h('p.notice-line', t('Une nouvelle version est publiée : {0}.', newer.version), ' ',
  h('a.linkbtn', { href: newer.url, target: '_blank', rel: 'noopener noreferrer' }, t('Voir les nouveautés')),
  h('a.linkbtn', { href: howToUpdate(), target: '_blank', rel: 'noopener noreferrer' }, t('Comment mettre à jour')));
