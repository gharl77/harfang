// La version en texte simple d'un message rédigé ici, pour qui ne lit pas le HTML : les lignes comme on les voit, les
// listes avec leurs marques, les liens avec leur adresse.
const BLOCK = new Set(('ADDRESS ARTICLE ASIDE BLOCKQUOTE CAPTION CENTER DD DETAILS DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION SUMMARY '
  + 'TABLE TBODY TFOOT THEAD TR UL').split(' '));
const SPACED = new Set('BLOCKQUOTE DL FIGURE H1 H2 H3 H4 H5 H6 OL P PRE UL'.split(' ')); // un espace avant et après
const SKIP = new Set('HEAD SCRIPT STYLE TEMPLATE TITLE'.split(' '));
const NB = String.fromCharCode(0xa0), EMPTY = new RegExp(`[${String.fromCharCode(0x200b, 0xfeff)}]`, 'g'); // espace insécable, caractères sans largeur
const WRITTEN = new RegExp(`(${NB}[ ${NB}]*)`);

const ZERO = /^0(px|pt|cm|in|em|rem|%)?$/;
const tight = (el) => ZERO.test(el.style.marginTop) && ZERO.test(el.style.marginBottom);
const same = (a, b) => { const bare = (s) => s.replace(/^(https?:\/\/|mailto:|tel:)/i, '').replace(/\/$/, '').toLowerCase(); return bare(a) === bare(b); };

export function plainText(root) {
  const lines = [], marks = []; // « marks » : le début de ligne de chaque liste ou citation ouverte
  let line = '', open = false, gap = null, pre = 0; // « gap » : la ligne vide à mettre avant la prochaine, s'il en faut une
  const around = () => marks.map((m) => m.rest).join('').trimEnd();
  const mark = () => marks.map((m) => { const s = m.first ?? m.rest; m.first = null; return s; }).join('');
  const push = () => {
    // « -- » suivi d'un espace annonce une signature : cet espace-là compte.
    const text = /^\s*-- $/.test(line) ? '-- ' : line.trimEnd();
    if (gap != null && lines.length && lines.at(-1).trim()) lines.push(gap);
    gap = null;
    const full = mark() + text;
    lines.push(text === '-- ' ? full : full.trimEnd());
    line = ''; open = false;
  };
  const end = () => { if (open || line.trim()) push(); else line = ''; };
  const write = (s) => { if (s) { line += s; open ||= !!s.trim(); } };
  const text = (said) => {
    const s = said.replace(EMPTY, '');
    if (pre) { s.replaceAll(NB, ' ').split(/\r?\n/).forEach((part, i) => { if (i) push(); write(part); }); return; }
    const t = s.replace(/[\t\n\r\f ]+/g, ' ');
    write(!line || /[ \t]$/.test(line) ? t.replace(/^ /, '') : t);
  };
  const walk = (node) => {
    if (node.nodeType === 3) {
      if (pre || !node.data.includes(NB)) return text(node.data);
      // Les espaces insécables alignent le texte, ou font une ligne vide : ils sont gardés. Les autres sont ceux du code.
      for (const part of node.data.split(WRITTEN)) { if (part.includes(NB)) { line += part.replaceAll(NB, ' '); open = true; } else text(part); }
      return undefined;
    }
    if (node.nodeType !== 1 || SKIP.has(node.tagName) || node.hidden || node.style?.display === 'none') return undefined;
    const tag = node.tagName;
    if (tag === 'BR') return push();
    if (tag === 'IMG') return write(node.alt ? `[${node.alt}]` : '');
    if (tag === 'HR') { end(); write('_'.repeat(40)); return push(); }
    if (tag === 'TD' || tag === 'TH') {
      if (line.trim()) line = line.trimEnd() + '\t';
      for (const n of node.childNodes) walk(n);
      return undefined;
    }
    const block = BLOCK.has(tag) || /^(block|table|list-item|flex|grid)$/.test(node.style?.display || '');
    const spaced = SPACED.has(tag) && !tight(node) && !(/^[OU]L$/.test(tag) && node.parentElement?.closest('li'));
    if (block) { end(); if (spaced) gap ??= around(); }
    const deep = marks.length, white = tag === 'PRE' || /^pre/.test(node.style?.whiteSpace || '');
    if (tag === 'BLOCKQUOTE') marks.push({ rest: '> ' });
    if (tag === 'DD') marks.push({ rest: '    ' });
    if (tag === 'LI') {
      const list = node.parentElement, n = list?.tagName === 'OL' ? (Number(list.getAttribute('start')) || 1) + [...list.children].filter((x) => x.tagName === 'LI').indexOf(node) : 0, head = n ? `${n}. ` : '- ';
      marks.push({ first: head, rest: ' '.repeat(head.length) });
    }
    if (white) pre++;
    const at = line.length, rows = lines.length;
    for (const n of node.childNodes) walk(n);
    if (white) pre--;
    if (tag === 'A') {
      const href = node.getAttribute('href') || '', said = rows === lines.length ? line.slice(at).trim() : '…';
      if (/^(https?|mailto|tel):/i.test(href) && said && !same(said, href)) { line = `${line.trimEnd()} <${href.replace(/^(mailto|tel):/i, '')}>`.trimStart(); open = true; }
    }
    if (block) { end(); marks.length = deep; if (spaced) gap = around(); }
    return undefined;
  };
  walk(root);
  end();
  return lines.join('\n').replace(/\n{4,}/g, '\n\n\n');
}
