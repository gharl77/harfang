// Barre de mise en forme partagée par la rédaction et l'éditeur de signature.
import { h, icon, t, menu, promptDialog, escapeHtml } from './ui.js';
import { ACCEPT } from './images.js';

const COLORS = [['#1b1e25', 'Noir'], ['#5b6272', 'Gris'], ['#c2362b', 'Rouge'], ['#c9400f', 'Orange'], ['#2f7d4f', 'Vert'], ['#2f5a9e', 'Bleu'], ['#6b3fb5', 'Violet']];
const SIZES = [['2', 'Petit'], ['3', 'Normal'], ['4', 'Grand'], ['5', 'Très grand']];
// Le surligneur : des teintes claires, où un texte foncé se lit toujours ; et de quoi l'enlever.
const MARKS = [['#fff176', 'Jaune'], ['#b9f6ca', 'Vert'], ['#b3e5fc', 'Bleu'], ['#f8bbd0', 'Rose'], ['transparent', 'Aucun']];
// Les tableaux, en colonnes × lignes. Leur style est écrit dans chaque case : c'est lui que le destinataire verra.
const TABLES = [[2, 2], [3, 3], [4, 4], [2, 6]];
const CELL = 'border:1px solid #c8ccd6;padding:4px 8px;vertical-align:top';
const tableHtml = (cols, rows) => `<table data-harfang-new="1" style="border-collapse:collapse;table-layout:fixed;width:100%"><tbody>${
  `<tr>${`<td style="${CELL}"><br></td>`.repeat(cols)}</tr>`.repeat(rows)}</tbody></table><div><br></div>`;
const caretIn = (el) => { const r = document.createRange(), s = getSelection(); r.selectNodeContents(el); r.collapse(true); s.removeAllRanges(); s.addRange(r); };
const wired = new WeakSet();

// Renvoie les boutons ; « changed » est appelé après chaque modification. « addImages » : pour en choisir une à insérer.
export function richTools(editor, changed = () => {}, addImages = null) {
  const run = (name, val) => { editor.focus(); document.execCommand(name, false, val); changed(); };
  const tool = (label, title, fn, cls = '') => h('button.tool', { type: 'button', title, 'aria-label': title, class: cls,
    onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
  // Un menu ou un dialogue fait perdre la sélection : on la mémorise pour la remettre.
  const keep = () => { const s = getSelection(); return s.rangeCount && editor.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null; };
  const restore = (range) => { editor.focus(); if (range) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); } };
  async function link() {
    const range = keep();
    const url = await promptDialog(t('Insérer un lien'), t('Adresse du lien'), 'https://');
    if (!url || !editor.isConnected) return;
    restore(range);
    const safe = /^(https?:|mailto:)/i.test(url) ? url : 'https://' + url;
    if (getSelection().isCollapsed) document.execCommand('insertHTML', false, `<a href="${escapeHtml(safe)}">${escapeHtml(url)}</a>`);
    else document.execCommand('createLink', false, safe);
    changed();
  }
  // Choisir un fichier fait quitter le texte : le curseur y retrouve sa place avant l'insertion.
  let place = null;
  const chooser = addImages && h('input', { type: 'file', accept: ACCEPT, multiple: true, hidden: true, onchange: () => { const files = [...chooser.files]; chooser.value = ''; if (files.length && editor.isConnected) { restore(place); addImages(files); } } });
  // Le surligneur passe par le style (Firefox ne le fait pas autrement) ; le reste garde les balises de toujours.
  const apply = (command, val) => {
    const css = command === 'hiliteColor';
    if (css) document.execCommand('styleWithCSS', false, true);
    document.execCommand(command, false, val);
    if (css) document.execCommand('styleWithCSS', false, false);
  };
  const pick = (items, command) => (e) => {
    const range = keep();
    menu(e.currentTarget, items.map(([val, label]) => ({ label: t(label), fn: () => { restore(range); apply(command, val); changed(); },
      ...((command === 'foreColor' || command === 'hiliteColor') && val !== 'transparent' ? { swatch: val } : {}) })));
  };
  // Un tableau vide, le curseur dans sa première case.
  const table = (e) => {
    const range = keep();
    menu(e.currentTarget, [{ title: t('Colonnes × lignes') }, ...TABLES.map(([cols, rows]) => ({ label: `${cols} × ${rows}`, fn: () => {
      restore(range);
      document.execCommand('insertHTML', false, tableHtml(cols, rows));
      const made = editor.querySelector('table[data-harfang-new]');
      if (made) { made.removeAttribute('data-harfang-new'); const first = made.querySelector('td'); if (first) caretIn(first); }
      changed();
    } }))]);
  };
  // Dans un tableau écrit ici, Tab passe à la case suivante et Maj+Tab à la précédente ; après la dernière, une ligne s'ajoute.
  // Le message cité n'est pas concerné : on y circule comme ailleurs.
  if (!wired.has(editor)) {
    wired.add(editor);
    editor.addEventListener('keydown', (e) => {
      // Ctrl+K (⌘K) : un lien, comme dans les traitements de texte ; ailleurs, ce raccourci ouvre la palette de commandes.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && !e.isComposing) { e.preventDefault(); link(); return; }
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      const s = getSelection(), at = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
      const cell = at?.closest?.('td, th');
      if (!cell || !editor.contains(cell) || cell.closest('.harfang-cite')) return;
      e.preventDefault();
      const grid = cell.closest('table'), cells = [...grid.querySelectorAll('td, th')].filter((c) => c.closest('table') === grid), i = cells.indexOf(cell);
      let next = cells[i + (e.shiftKey ? -1 : 1)];
      if (!next && !e.shiftKey) {
        const row = cell.closest('tr'), copy = row.cloneNode(true);
        for (const c of copy.cells) c.innerHTML = '<br>';
        row.after(copy);
        next = copy.cells[0];
        changed();
      }
      if (next) caretIn(next);
    });
  }
  return [
    tool(h('b', t('G')), t('Gras'), () => run('bold')), tool(h('i', 'I'), t('Italique'), () => run('italic')), tool(h('u', t('S')), t('Souligné'), () => run('underline')),
    tool(h('s.tool-strike', 'ab'), t('Barré'), () => run('strikeThrough')),
    h('span.tool-sep'),
    tool(h('span.tool-a', 'A'), t('Couleur du texte'), pick(COLORS, 'foreColor')),
    tool(h('span.tool-mark', 'ab'), t('Surligner'), pick(MARKS, 'hiliteColor')),
    tool(h('span.tool-size', 'A', h('small', 'A')), t('Taille du texte'), pick(SIZES, 'fontSize')),
    h('span.tool-sep'),
    tool(icon('list', 16), t('Liste à puces'), () => run('insertUnorderedList')), tool('1.', t('Liste numérotée'), () => run('insertOrderedList')),
    tool(icon('link', 16), t('Insérer un lien'), link),
    tool(icon('table', 16), t('Insérer un tableau'), table),
    addImages && tool(icon('image', 16), t('Insérer une image'), () => { place = keep(); chooser.click(); }), chooser,
    tool('Tx', t('Effacer la mise en forme'), () => run('removeFormat')),
  ].filter(Boolean);
}
