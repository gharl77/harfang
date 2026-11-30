// Barre de mise en forme partagée par la rédaction et l'éditeur de signature.
import { h, icon, t, menu, promptDialog, escapeHtml } from './ui.js';
import { ACCEPT } from './images.js';

const COLORS = [['#1b1e25', 'Noir'], ['#5b6272', 'Gris'], ['#c2362b', 'Rouge'], ['#c9400f', 'Orange'], ['#2f7d4f', 'Vert'], ['#2f5a9e', 'Bleu'], ['#6b3fb5', 'Violet']];
const SIZES = [['2', 'Petit'], ['3', 'Normal'], ['4', 'Grand'], ['5', 'Très grand']];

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
  const pick = (items, command) => (e) => {
    const range = keep();
    menu(e.currentTarget, items.map(([val, label]) => ({ label: t(label), fn: () => { restore(range); document.execCommand(command, false, val); changed(); },
      ...(command === 'foreColor' ? { swatch: val } : {}) })));
  };
  return [
    tool(h('b', t('G')), t('Gras'), () => run('bold')), tool(h('i', 'I'), t('Italique'), () => run('italic')), tool(h('u', t('S')), t('Souligné'), () => run('underline')),
    h('span.tool-sep'),
    tool(h('span.tool-a', 'A'), t('Couleur du texte'), pick(COLORS, 'foreColor')),
    tool(h('span.tool-size', 'A', h('small', 'A')), t('Taille du texte'), pick(SIZES, 'fontSize')),
    h('span.tool-sep'),
    tool(icon('list', 16), t('Liste à puces'), () => run('insertUnorderedList')), tool('1.', t('Liste numérotée'), () => run('insertOrderedList')),
    tool(icon('link', 16), t('Insérer un lien'), link),
    addImages && tool(icon('image', 16), t('Insérer une image'), () => { place = keep(); chooser.click(); }), chooser,
    tool('Tx', t('Effacer la mise en forme'), () => run('removeFormat')),
  ].filter(Boolean);
}
