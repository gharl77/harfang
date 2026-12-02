// Palette de commandes (Ctrl+K ou ⌘K) : tout ce que Harfang sait faire, en quelques lettres. Aller à un dossier, ranger le
// message ouvert, lancer une étape rapide, ouvrir une section des réglages… Ce qu'on tape se cherche sans accents ni
// majuscules, au début des mots ; « Rechercher dans le courrier » reste toujours au bout de la liste.
import { h, icon, t } from './ui.js';

const MOST = 60;
export const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Ce que vaut une commande pour ces mots : -1 si l'un d'eux n'y est pas. Le début du libellé compte plus que le début
// d'un mot, qui compte plus que le reste (le groupe, les mots-clés).
export function score(item, words) {
  const name = fold(item.label), rest = name + ' ' + fold(item.group) + ' ' + fold(item.words);
  let s = 0;
  for (const w of words) {
    if (name.startsWith(w)) s += 4;
    else if (new RegExp('(^|[^a-z0-9])' + esc(w)).test(name)) s += 3;
    else if (new RegExp('(^|[^a-z0-9])' + esc(w)).test(rest)) s += 2;
    else if (rest.includes(w)) s += 1;
    else return -1;
  }
  return s;
}
export function pick(items, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items.filter((x) => x.top).slice(0, MOST);
  return items.map((x, i) => [x, score(x, words), i]).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1] || a[2] - b[2]).slice(0, MOST).map(([x]) => x);
}

let open = null;
// « items » : [{ label, group, icon, hint, words, top, run }] ; « more(texte) » : ce qui s'ajoute au bout pour ce texte.
export function openPalette({ items, more = () => [] }) {
  if (open) return open.focus();
  const input = h('input.palette-input', { type: 'text', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list', 'aria-autocomplete': 'list',
    placeholder: t('Que voulez-vous faire ? Un dossier, une action, une recherche…'), autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none', 'aria-label': t('Commande') });
  const list = h('div.palette-list', { id: 'palette-list', role: 'listbox', 'aria-label': t('Commandes') });
  const dlg = h('dialog.palette', { 'aria-label': t('Palette de commandes') }, h('div.palette-head', icon('search', 18), input, h('kbd', t('Échap'))), list);
  let shown = [], at = 0;
  const paint = () => {
    shown = [...pick(items, input.value), ...more(input.value.trim())];
    at = Math.min(at, Math.max(0, shown.length - 1));
    list.replaceChildren(...(shown.length ? shown.map((x, i) => h('div.palette-item', { id: 'pal-' + i, role: 'option', 'aria-selected': String(i === at), class: i === at ? 'is-active' : '',
      onpointermove: () => { if (at !== i) { at = i; mark(); } }, onclick: () => go(i) },
    icon(x.icon || 'chevRight', 16), h('span.palette-label', x.label), x.group && h('span.palette-group', x.group), x.hint && h('kbd', x.hint)))
      : [h('p.muted.palette-none', t('Aucune commande ne correspond.'))]));
    mark();
  };
  const mark = () => {
    [...list.children].forEach((el, i) => { el.classList?.toggle('is-active', i === at); el.setAttribute?.('aria-selected', String(i === at)); });
    input.setAttribute('aria-activedescendant', shown.length ? 'pal-' + at : '');
    list.children[at]?.scrollIntoView?.({ block: 'nearest' });
  };
  const go = (i) => {
    const x = shown[i];
    if (!x) return;
    dlg.close();
    // Après la fermeture : la commande peut ouvrir une fenêtre ou un menu à son tour.
    setTimeout(() => x.run(), 0);
  };
  input.addEventListener('input', () => { at = 0; paint(); });
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const n = shown.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) { at = (at + 1) % n; mark(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) { at = (at - 1 + n) % n; mark(); } }
    else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); if (n) { at = Math.max(0, Math.min(n - 1, at + (e.key === 'PageDown' ? 8 : -8))); mark(); } }
    else if (e.key === 'Enter') { e.preventDefault(); go(at); }
  });
  let outside = false;
  dlg.addEventListener('pointerdown', (e) => { outside = e.target === dlg; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && outside) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); open = null; });
  document.body.append(dlg);
  dlg.showModal();
  open = input;
  paint();
  input.focus();
}
