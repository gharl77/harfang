// Retrouver dans un texte les mots qu'on a cherchés, sans égard aux accents ni aux majuscules.
const bare = (ch) => ch.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');

// Les mots d'une recherche : « "deux mots" » ne fait qu'un.
export function termsOf(parts) {
  const out = [];
  for (const part of parts.filter(Boolean)) for (const m of String(part).matchAll(/"([^"]+)"|(\S+)/g)) { const x = [...(m[1] ?? m[2])].map(bare).join('').trim(); if (x.length > 1) out.push(x); }
  return [...new Set(out)].slice(0, 12);
}
// Les endroits où ils paraissent : [début, fin], dans l'ordre et sans chevauchement.
export function spots(text, terms, most = 200) {
  if (!terms.length || !text) return [];
  let flat = '';
  const at = []; // position dans le texte de chaque caractère de « flat »
  let i = 0;
  for (const ch of text) { for (const c of bare(ch)) { flat += c; at.push(i); } i += ch.length; }
  at.push(text.length);
  const found = [];
  for (const term of terms) for (let k = flat.indexOf(term); k >= 0 && found.length < most; k = flat.indexOf(term, k + term.length)) found.push([at[k], at[k + term.length]]);
  found.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
  const out = [];
  for (const [a, b] of found) { const last = out.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); }
  return out;
}
// Le texte en morceaux : [texte, trouvé].
export function pieces(text, terms) {
  const out = [];
  let from = 0;
  for (const [a, b] of spots(String(text), terms)) { if (a > from) out.push([text.slice(from, a), false]); out.push([text.slice(a, b), true]); from = b; }
  if (from < text.length) out.push([text.slice(from), false]);
  return out;
}
// Dans un message affiché : le navigateur surligne par-dessus, rien n'est changé du message lui-même. Sans cette possibilité
// (vieux navigateur), rien n'est surligné.
export function highlightIn(doc, win, terms) {
  if (!win?.CSS?.highlights || !win.Highlight) return 0;
  win.CSS.highlights.delete('harfang-cherche');
  if (!terms.length) return 0;
  const ranges = [], walk = doc.createTreeWalker(doc.body, win.NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && ranges.length < 600; n = walk.nextNode()) {
    if (n.data.length > 200000 || /^(STYLE|SCRIPT|TITLE)$/.test(n.parentElement?.tagName || '')) continue;
    for (const [a, b] of spots(n.data, terms)) { const r = doc.createRange(); r.setStart(n, a); r.setEnd(n, b); ranges.push(r); }
  }
  if (ranges.length) win.CSS.highlights.set('harfang-cherche', new win.Highlight(...ranges));
  return ranges.length;
}
