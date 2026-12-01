// Couleurs de ce qu'on colle. Un passage copié d'une page sombre (Harfang de nuit, par exemple) arrive en presque blanc :
// illisible sur le fond blanc de qui reçoit le message. Le texte prend alors la couleur du message, comme ce qui est
// presque noir, ou posé sur un fond blanc : c'est déjà ce que verra le destinataire.
const rgb = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
const luminance = ({ r, g, b }) => { const [x, y, z] = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
const PALE = 0.5, BLACK = 0.02, WHITE = 0.93;

function settle(editor, before) {
  const fresh = [...editor.querySelectorAll('*')].filter((e) => !before.has(e)), bare = (e) => { if (!e.getAttribute('style')) e.removeAttribute('style'); };
  let some = false;
  // Les noms et les classes d'une autre page n'ont rien à faire dans celle-ci : une classe y prendrait nos couleurs, un nom
  // d'image la place d'une fonction.
  for (const e of fresh) for (const k of ['id', 'name', 'class', 'contenteditable', 'tabindex']) if (e.hasAttribute(k) && !(k === 'class' && e.className === 'harfang-cite') && !(k === 'name' && e.tagName === 'A')) e.removeAttribute(k);
  // Le fond posé par le texte collé lui-même ; celui de la page ne compte pas.
  const ground = (e) => { for (let n = e; n && n !== editor; n = n.parentElement) { const c = !before.has(n) && n.style.backgroundColor && rgb(getComputedStyle(n).backgroundColor); if (c && c.a > 0.5) return luminance(c); } return null; };
  for (const e of fresh) {
    if (!e.style.color && !e.hasAttribute('color')) continue;
    const c = rgb(getComputedStyle(e).color), under = ground(e);
    if (!c) continue;
    const l = luminance(c), white = under != null && under > WHITE;
    if (!(under == null ? l > PALE || l < BLACK : white && (l < BLACK || l > PALE))) continue;
    e.style.removeProperty('color'); e.removeAttribute('color'); bare(e); some = true;
  }
  for (const e of fresh) {
    const c = e.style.backgroundColor && rgb(getComputedStyle(e).backgroundColor);
    if (!c || (c.a > 0.5 && luminance(c) <= WHITE)) continue;
    e.style.removeProperty('background-color'); e.style.removeProperty('background'); bare(e); some = true;
  }
  return some;
}
export function watchPaste(editor, changed) {
  for (const type of ['paste', 'drop']) editor.addEventListener(type, () => {
    const before = new Set(editor.querySelectorAll('*'));
    setTimeout(() => { if (editor.isConnected && settle(editor, before)) changed(); });
  });
}
// Copier un passage de l'interface n'emporte que son texte : ni ses couleurs de nuit, ni ses polices. « doc » : la page,
// ou le cadre d'un courriel en texte simple.
export function plainCopy(doc) {
  const text = (e) => {
    const s = doc.getSelection(), at = s && !s.isCollapsed && (s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement);
    return at && !at.closest('[contenteditable="true"]') && !e.target?.closest?.('input, textarea, [contenteditable="true"]') ? s.toString() : '';
  };
  doc.addEventListener('copy', (e) => { const s = text(e); if (!s || e.defaultPrevented) return; e.clipboardData.setData('text/plain', s); e.preventDefault(); });
  doc.addEventListener('dragstart', (e) => { const s = text(e); if (!s || e.target?.nodeType === 1 && e.target.closest('[draggable="true"], img, a')) return; try { e.dataTransfer.clearData(); e.dataTransfer.setData('text/plain', s); } catch {} });
}
