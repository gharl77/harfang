// « @ » suivi des premières lettres d'un nom, dans le texte d'un message : une courte liste de contacts. Celui qu'on choisit est
// écrit (« @Léa Fortin », un lien vers son adresse, comme dans Outlook) et ajouté aux destinataires s'il n'y est pas déjà.
// Flèches pour choisir, Entrée ou Tab pour prendre, Échap pour laisser le « @ » tel quel.
import { h } from './ui.js';
import { px } from './acces.js';

const plainOf = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// « people » : les contacts ({ name, email }) ; « pick » : appelé avec celui qu'on a choisi, une fois écrit. Rend de quoi fermer
// la liste (quand la fenêtre du message se ferme).
export function mentions(editor, { people, pick }) {
  let list = null, items = [], at = 0;
  const close = () => { list?.remove(); list = null; items = []; editor.removeAttribute('aria-activedescendant'); editor.removeAttribute('aria-expanded'); };
  // Ce qu'on tape juste avant le curseur : « @Lé », précédé d'un blanc ou du début de la ligne (pas une adresse : « a@b »).
  const typed = () => {
    const sel = getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return null;
    const r = sel.getRangeAt(0), node = r.startContainer;
    if (node.nodeType !== 3 || !editor.contains(node) || node.parentElement?.closest('a')) return null;
    const m = /(?:^|[\s( ])@([\p{L}\p{N}._'’-]{1,30})$/u.exec(node.data.slice(0, r.startOffset));
    return m ? { node, start: r.startOffset - m[1].length - 1, end: r.startOffset, q: plainOf(m[1]) } : null;
  };
  const paint = () => {
    list.replaceChildren(...items.map((p, i) => h('div.mention-item', { id: 'mention-' + i, role: 'option', 'aria-selected': String(i === at),
      onpointerdown: (e) => { e.preventDefault(); choose(i); } }, h('strong', p.name || p.email), p.name ? h('small', p.email) : null)));
    editor.setAttribute('aria-activedescendant', 'mention-' + at);
  };
  function choose(i) {
    const p = items[i], here = typed();
    close();
    if (!p || !here) return;
    const r = document.createRange();
    r.setStart(here.node, here.start); r.setEnd(here.node, here.end);
    const sel = getSelection();
    sel.removeAllRanges(); sel.addRange(r);
    document.execCommand('insertHTML', false, `<a href="mailto:${esc(p.email)}">@${esc(p.name || p.email)}</a> `);
    pick(p);
  }
  editor.addEventListener('input', () => {
    const here = typed();
    if (!here) return close();
    items = people().filter((p) => plainOf(`${p.name || ''} ${p.email}`).split(/[\s@.,'’-]+/).some((w) => w.startsWith(here.q))).slice(0, 6);
    if (!items.length) return close();
    at = 0;
    if (!list) { list = h('div.mention-list', { role: 'listbox', id: 'mentions' }); document.body.append(list); editor.setAttribute('aria-controls', 'mentions'); }
    editor.setAttribute('aria-expanded', 'true');
    paint();
    const r = document.createRange();
    r.setStart(here.node, here.start); r.setEnd(here.node, here.end);
    const box = r.getBoundingClientRect(), wide = Math.min(px(320), innerWidth - 16);
    list.style.left = Math.max(8, Math.min(box.left, innerWidth - wide - 8)) + 'px';
    list.style.width = wide + 'px';
    const below = box.bottom + 4, high = list.offsetHeight;
    list.style.top = (below + high > innerHeight - 8 ? Math.max(8, box.top - high - 4) : below) + 'px';
  });
  editor.addEventListener('keydown', (e) => {
    if (!list) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; paint(); }
    else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); choose(at); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  }, true);
  editor.addEventListener('blur', () => setTimeout(close, 150));
  return close;
}
