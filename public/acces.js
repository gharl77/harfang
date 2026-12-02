// Accessibilité (Réglages → Accessibilité) : la taille du texte jusqu'à 200 %, une police plus lisible ou pensée pour la
// dyslexie, moins de mouvement, plus de contraste, et des annonces pour le lecteur d'écran. Rien ne change dans un courriel
// reçu : il grandit seulement avec le reste, comme sous une loupe.
//
// La taille agrandit toute l'interface, comme le zoom du navigateur : chaque mesure de la feuille de style est multipliée, et
// les seuils de la mise en page aussi (une fenêtre trop étroite pour un texte agrandi prend la disposition du téléphone). La
// propriété « zoom » de CSS ferait de même à l'œil, mais les positions que lit le code (menus, glisser-déposer) n'y suivent pas
// la même règle d'un navigateur à l'autre. Elle ne sert qu'aux courriels, chacun dans son cadre, et aux icônes.

export const SIZES = ['100', '125', '150', '175', '200'];
// « 150 » → 1,5 ; ce qui sort de 100 à 200 % revient à la taille normale. Sur un écran étroit, la taille s'arrête là où
// l'interface aurait moins de 320 points de large : au-delà, plus rien n'y tiendrait (un téléphone de 390 points va jusqu'à 120 %).
export const zoomOf = (v, width = Infinity) => {
  const n = Math.round(Number(v)) / 100, room = Math.floor((width / 320) * 20) / 20;
  return n > 1 && n <= 2 ? Math.max(1, Math.min(n, room)) : 1;
};

// Les pixels d'une feuille de style, ou d'une condition de mise en page, multipliés ; rien dans une chaîne ni une adresse. Les
// seuils d'une condition restent jointifs : « (max-width: 860px) » devient 860 × z, « (min-width: 861px) » 860 × z + 1.
const PX = /(url\([^)]*\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\((min|max)-(width|height)\s*:\s*(\d*\.?\d+)px\s*\)|(?<![\w.#-])(-?\d*\.?\d+)px\b/g;
const num = (x) => String(Math.round(x * 100) / 100);
export const scaleCss = (css, z) => (z === 1 ? css : css.replace(PX, (all, keep, side, dim, edge, n) => keep
  ?? (edge !== undefined ? `(${side}-${dim}: ${side === 'min' ? Math.round((edge - 1) * z) + 1 : Math.round(edge * z)}px)` : num(n * z) + 'px')));

let zoom = 1, copy = null, source = '';
export const textZoom = () => zoom;
// Une mesure posée par le code (largeur d'une fenêtre, retrait d'un menu), à la taille du texte.
export const px = (n) => Math.round(n * zoom * 100) / 100;

// La feuille de l'interface, remplacée par sa copie agrandie ; ses adresses (les polices) restent les siennes.
const appSheet = () => [...document.styleSheets].find((s) => /\/app\.css(?:[?#]|$)/.test(s.href || ''));
function scaleSheet(z) {
  const sheet = appSheet();
  if (!sheet) return;
  if (z === 1) {
    sheet.disabled = false;
    if (copy) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== copy);
    return;
  }
  try {
    source ||= [...sheet.cssRules].map((r) => r.cssText).join('\n')
      .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, u) => { try { return `url("${new URL(u, sheet.href).href}")`; } catch { return all; } });
  } catch { return; } // pas encore chargée : la taille viendra au prochain passage
  copy ||= new CSSStyleSheet();
  copy.replaceSync(scaleCss(source, z));
  if (!document.adoptedStyleSheets.includes(copy)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, copy];
  sheet.disabled = true;
}

// Une condition de mise en page lue par le code, qui suit la taille du texte comme celles de la feuille de style.
const watched = new Set();
export function media(query) {
  const fns = new Set(), fire = (e) => { for (const fn of fns) fn(e); };
  const m = {
    list: null,
    get matches() { return m.list.matches; },
    addEventListener: (type, fn) => fns.add(fn),
    removeEventListener: (type, fn) => fns.delete(fn),
    bind() { m.list?.removeEventListener('change', fire); m.list = matchMedia(scaleCss(query, zoom)); m.list.addEventListener('change', fire); },
    fire,
  };
  m.bind();
  watched.add(m);
  return m;
}

// Les réglages, sur la page : attributs de la racine (voir app.css) et feuille agrandie.
let last = {};
export function applyAccess(p) {
  last = p;
  const r = document.documentElement, z = zoomOf(p.textSize, innerWidth);
  r.dataset.font = ['legible', 'dyslexia'].includes(p.uiFont) ? p.uiFont : 'style';
  r.dataset.motion = p.motion === 'reduce' ? 'reduce' : 'auto';
  r.dataset.contrast = p.contrast === 'more' ? 'more' : 'auto';
  if (z === zoom && (z === 1 || copy)) return;
  zoom = z;
  r.style.setProperty('--z', String(z));
  if (z === 1) delete r.dataset.zoom; else r.dataset.zoom = String(Math.round(z * 100));
  scaleSheet(z);
  for (const m of watched) { const was = m.matches; m.bind(); if (m.matches !== was) m.fire({ matches: m.matches }); }
  // Les courriels ouverts et la rédaction se remesurent (voir mailview.js et compose.js).
  for (const el of document.querySelectorAll('[data-taille]')) el.dispatchEvent(new Event('taille'));
}
// Une fenêtre qui change de largeur (un téléphone qu'on tourne) peut permettre plus, ou moins.
let resized = 0;
if (typeof addEventListener === 'function') addEventListener('resize', () => {
  clearTimeout(resized);
  resized = setTimeout(() => { if (zoomOf(last.textSize, innerWidth) !== zoom) applyAccess(last); }, 250);
});

// Ce que le lecteur d'écran annonce de lui-même (un nouveau message, le nombre de résultats), sans rien montrer. Le même texte
// redit plus tard s'annonce de nouveau.
let host = null, timer = 0;
export function say(text, p) {
  if (!text || p?.announce === 'off') return;
  if (!host) { host = document.createElement('div'); host.className = 'sr'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); }
  if (!host.isConnected) document.body.append(host);
  host.textContent = '';
  clearTimeout(timer);
  timer = setTimeout(() => { host.textContent = text; }, 120);
}
