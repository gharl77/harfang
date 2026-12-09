// Affichage sûr du contenu d'un courriel.
// Le HTML reçu n'entre jamais dans la page : il est rendu dans un cadre isolé, sans
// script, avec une politique qui bloque tout chargement externe tant que l'utilisateur
// n'a pas accepté les images.
import { h, t, escapeHtml } from './ui.js';
import { BLOB_PATH, blobOf, blobUrl, mailPath } from './jmap.js';
import { isAside, partName, unnamed } from './parts.js';
import { plainCopy } from './paste.js';
import { highlightIn } from './find.js';
import { cleanLink } from './liens.js';
import { textZoom } from './acces.js';

const linked = (text) => escapeHtml(text).replace(/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g, (u) => `<a href="${u}">${u}</a>`)
  .replace(/(^|[\s(<;])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, (_, pre, m) => `${pre}<a href="mailto:${m}">${m}</a>`);
export const plainToHtml = (text) => `<div class="plain">${linked(text)}</div>`;
// Dans l'éditeur (message cité, brouillon rouvert), les retours à la ligne et les espaces sont écrits : ce qu'on envoie
// n'emporte pas nos styles.
export const plainToEdit = (text) => `<div>${linked(String(text).replace(/\t/g, '    ')).replace(/\r\n?|\n/g, '<br>').replace(/ (?= )/g, '&nbsp;').replace(/(^|<br>) /g, '$1&nbsp;')}</div>`;

// Le nom sous lequel montrer une pièce et l'enregistrer.
export const attName = (a) => partName(a.name, a.type, a.type === 'message/rfc822' ? t('message joint') : a.type === 'text/calendar' ? 'invitation' : t('pièce jointe'));

// Remplace chaque « cid:… » d'un texte HTML par l'adresse de la pièce qu'il désigne. Le nom doit être entier :
// « cid:image1 » n'est pas le début de « cid:image10 ». Il peut être écrit tel quel, encodé comme une adresse, ou
// avec ses « & » échappés. Une seule passe : ce qui est remplacé n'est pas relu, et le texte visible reste intact.
function withParts(html, parts, used) {
  const by = new Map(), list = parts.map((a) => [a.cid?.trim().replace(/^<|>$/g, ''), a]).filter(([cid, a]) => cid && a.blobId);
  const know = (name, a) => { for (const v of [name, name.replace(/&/g, '&amp;')]) if (!by.has(v)) by.set(v, a); };
  for (const [cid, a] of list) know(cid, a);
  for (const [cid, a] of list) for (const form of [decodeURIComponent, encodeURI, encodeURIComponent]) {
    try { know(form(cid), a); } catch { /* un « % » ordinaire, par exemple : cette forme n'existe pas */ }
  }
  if (!by.size || !/cid:/i.test(html)) return html;
  const names = [...by.keys()].sort((x, y) => y.length - x.length).map((k) => k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
  return html.replace(new RegExp(`(["'=(;,]\\s*)cid:(${names.join('|')})(?=["'\\s<>)&,;]|$)`, 'gi'), (found, before, name) => {
    const a = by.get(name);
    if (!a) return found; // même nom à la casse près : ce n'est pas lui
    used.add(a.blobId);
    return before + blobUrl(a.blobId, a.name, a.type);
  });
}
// Toute recherche de texte faite ici l'est sur ce qu'un inconnu a écrit : elle doit rester rapide quoi qu'il contienne
// (une suite de chiffres ou d'espaces ne doit pas figer la page).
const REMOTE = /(?:src|background|srcset|poster)\s*=\s*(?:["']\s*)?(?:https?:)?\/\/|url\(\s*(?:["']\s*)?(?:https?:)?\/\//i;
// Assemble le corps affichable ; remplace les images « cid: » par leurs pièces. « edit » : pour l'éditeur.
export function bodyOf(e, { edit = false } = {}) {
  const parts = e.htmlBody?.length ? e.htmlBody : (e.textBody || []);
  const isHtml = parts.some((p) => p.type === 'text/html');
  const used = new Set(), shown = new Set();
  const picture = (p) => p.type?.startsWith('image/') && p.blobId;
  const text = new Map(parts.filter((p) => !picture(p)).map((p) => {
    const v = e.bodyValues?.[p.partId]?.value ?? '';
    return [p, p.type === 'text/html' ? withParts(v, [...(e.attachments || []), ...parts.filter(picture)], shown) : (edit ? plainToEdit : plainToHtml)(v)];
  }));
  // Une image du corps que le texte place lui-même n'est pas répétée à la suite.
  const html = parts.map((p) => {
    if (!picture(p)) return text.get(p);
    used.add(p.blobId);
    return shown.has(p.blobId) ? '' : `<p><img src="${blobUrl(p.blobId, p.name, p.type)}" alt=""></p>`;
  }).join('\n');
  for (const id of shown) used.add(id);
  const hasRemote = isHtml && REMOTE.test(html);
  // Un son ou une vidéo que le courriel place dans son texte : ils paraissent avec les pièces jointes.
  const media = parts.filter((p) => /^(?:audio|video)\//.test(p.type || '') && p.blobId && !(e.attachments || []).some((a) => a.blobId === p.blobId));
  return { html, isHtml, used, hasRemote, media };
}
// Les pièces à montrer : ni celles que le texte contient déjà, ni celles qui ne servent qu'aux logiciels.
export const filesOf = (e, body) => [...(e.attachments || []), ...body.media].filter((a) => !body.used.has(a.blobId) && !isAside(a));
// Un message qui ne montre rien : ni texte, ni image.
const SEEN = 'img, svg, picture, video, audio, hr, input, button, select, textarea, object, embed, canvas, [background], [style*="url("]';
export function isBlank(body) {
  if (body.html.length > 20000) return false;
  const doc = unnamed(new DOMParser().parseFromString(`<!doctype html><body>${body.html}`, 'text/html'));
  if (doc.body.querySelector(SEEN)) return false;
  for (const n of doc.querySelectorAll('style, script, title, template')) n.remove();
  return !doc.body.textContent.replace(/[\s\u00ad\u034f\u200b-\u200f\u2060\ufeff]/g, '');
}

// Les mesures « vh », « vmin »… d'un style, en pixels. On part de l'unité et on remonte au nombre.
const VIEW = /[sld]?v(h|b|max|min)\b/i, VIEWS = new RegExp(VIEW, 'gi');
function still(css, tall) {
  let out = '', from = 0;
  for (const m of css.matchAll(VIEWS)) {
    let i = m.index;
    const digits = () => { const at = i; while (i > from && css[i - 1] >= '0' && css[i - 1] <= '9') i--; return at - i; };
    if (!digits()) continue;
    if (i > from && css[i - 1] === '.') { i--; digits(); }
    if (i > from && css[i - 1] === '-') i--;
    if (i > from && /[\w-]/.test(css[i - 1])) continue; // la fin d'un nom (« .h-100vh »), pas une mesure
    const n = Number(css.slice(i, m.index)), px = `${+(n * tall / 100).toFixed(2)}px`;
    out += css.slice(from, i) + (m[1].length > 1 ? `${m[1].toLowerCase()}(${n}vw, ${px})` : px);
    from = m.index + m[0].length;
  }
  return out + css.slice(from);
}
// Images bloquées, un courriel ne doit rien demander au réseau. La politique du cadre y suffit presque : il reste ce que le
// navigateur fait d'avance, sans elle (« prerender », « preconnect », l'ouverture d'un cadre), ce qui rétablirait ces
// avances, et ce qui donnerait l'adresse de Harfang à l'expéditeur. Ces balises deviennent des balises sans effet, lues de
// la même façon ; rien d'autre du message n'est touché.
const INERT = { link: 'param', meta: 'param', iframe: 'noembed', noscript: 'x-noscript' };
const TELLS = ['referrerpolicy', 'crossorigin', 'attributionsrc', 'autofocus'];
const inert = (html) => {
  const out = html.replace(listens() ? /<(\/?)(link|meta|iframe)(?=[\s/>])/gi : /<(\/?)(link|meta|iframe|noscript)(?=[\s/>])/gi, (_, end, tag) => `<${end}${INERT[tag.toLowerCase()]}`);
  if (!/referrerpolicy|crossorigin|attributionsrc|autofocus/i.test(out.replace(/<param\b[^>]*(?:>|$)/gi, ''))) return out;
  const doc = unnamed(new DOMParser().parseFromString(`<!doctype html><body>${out}`, 'text/html'));
  for (const n of doc.querySelectorAll(TELLS.map((a) => `[${a}]`).join())) for (const a of TELLS) n.removeAttribute(a);
  return serialize(doc);
};
// Le HTML d'un document lu par DOMParser, tel qu'il était : les attributs de <html> et de <body> sont repris (le cadre les donne
// à son propre corps, comme le message le faisait), et le premier retour à la ligne d'un texte préformaté, que la relecture
// mangerait, est doublé.
export function serialize(doc) {
  for (const n of doc.querySelectorAll('pre, textarea, listing')) if (n.firstChild?.nodeValue?.startsWith('\n')) n.prepend('\n');
  const tag = (name, el) => (el?.attributes.length ? `<${name}${[...el.attributes].map((a) => ` ${a.name}="${a.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('')}>` : '');
  return tag('html', doc.documentElement) + tag('body', doc.body) + doc.body.innerHTML;
}

// ---------- images externes ----------
// Le serveur les relaie (voir lib/relais.js) : l'expéditeur voit le serveur Harfang, pas l'appareil. Sans relais (IMAGE_PROXY=off),
// l'appareil les demande lui-même.
let relayOn = false;
export const setRelay = (on) => { relayOn = !!on; };
export const relaying = () => relayOn;
const RELAY = '/api/img';
export const relayUrl = (src) => `${location.origin}${RELAY}?u=${encodeURIComponent(src)}`;
// L'adresse d'origine d'une image relayée : c'est elle qui part avec un envoi, jamais celle du relais.
export function unrelay(src) {
  try { const u = new URL(src, location.origin); if (u.origin === location.origin && u.pathname === RELAY) return u.searchParams.get('u') || ''; } catch { /* pas une adresse */ }
  return src;
}
// Un mouchard : une image d'au plus deux pixels de large (et autant de haut, si elle le dit), ou cachée. Elle n'est pas
// chargée ; une image vide, de la même taille, garde sa place.
function tracker(el) {
  const size = (k) => { const m = /^(\d+(?:\.\d+)?)(?:px)?$/i.exec(String(el.style?.[k] || el.getAttribute(k) || '').trim()); return m ? Number(m[1]) : null; };
  const w = size('width'), tall = size('height');
  return (w !== null && w <= 2 && (tall === null || tall <= 2)) || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(el.getAttribute('style') || '');
}
// « srcset » : des adresses, chacune suivie de sa taille. Une virgule dans une adresse (« w_600,h_400 ») en fait partie.
function srcset(v, map) {
  const s = String(v || ''), out = [];
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /[\s,]/.test(s[i])) i++;
    if (i >= s.length) break;
    let j = i;
    while (j < s.length && !/\s/.test(s[j])) j++;
    let url = s.slice(i, j), size = '';
    i = j;
    if (/,$/.test(url)) url = url.replace(/,+$/, '');
    else { while (j < s.length && s[j] !== ',') j++; size = s.slice(i, j).trim(); i = j; }
    out.push(map(url) + (size ? ' ' + size : ''));
  }
  return out.join(', ');
}
const CSS_URL = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi;
// Les images d'un message qu'on affiche : sans les mouchards, et par le relais quand le serveur en a un. Le reste du message
// ne change pas.
function shown(html) {
  if (!REMOTE.test(html)) return html;
  const doc = unnamed(new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html'));
  let base = null;
  try { const b = doc.querySelector('base[href]')?.getAttribute('href')?.trim(); if (b && /^https?:\/\//i.test(b)) base = new URL(b); } catch { /* illisible */ }
  // L'adresse entière d'une image d'ailleurs, ou rien : « //hôte/… » se lit en https ; une adresse relative, d'après la base que
  // le message donne. Les pièces du message, que Harfang sert lui-même, restent ce qu'elles sont.
  const full = (src) => {
    const s = String(src || '').trim();
    let u = null;
    try {
      if (/^\/\//.test(s)) u = new URL('https:' + s);
      else if (/^https?:\/\//i.test(s)) u = new URL(s);
      else if (base && s && !/^[a-z][a-z0-9+.-]*:/i.test(s) && !s.startsWith('#') && !BLOB_PATH.test(s)) u = new URL(s, base);
    } catch { return ''; }
    return u && /^https?:$/.test(u.protocol) && u.origin !== location.origin ? u.href : '';
  };
  const via = (src) => { const f = relayOn ? full(src) : ''; return f ? relayUrl(f) : src; };
  const css = (text) => text.replace(CSS_URL, (m, q, src, at, all) => (/@import\s*$/i.test(all.slice(Math.max(0, at - 16), at)) || !full(src) ? m : `url("${via(src)}")`));
  for (const img of doc.querySelectorAll('img')) if (full(img.getAttribute('src')) && tracker(img)) { img.setAttribute('src', BLANK); img.removeAttribute('srcset'); }
  if (relayOn) {
    for (const el of doc.querySelectorAll('img[src], input[src]')) el.setAttribute('src', via(el.getAttribute('src')));
    for (const el of doc.querySelectorAll('img[srcset], source[srcset]')) el.setAttribute('srcset', srcset(el.getAttribute('srcset'), via));
    for (const el of doc.querySelectorAll('[background]')) el.setAttribute('background', via(el.getAttribute('background')));
    for (const el of doc.querySelectorAll('image, feImage')) for (const k of ['href', 'xlink:href']) if (el.hasAttribute(k)) el.setAttribute(k, via(el.getAttribute(k)));
    for (const el of doc.querySelectorAll('[style]')) el.setAttribute('style', css(el.getAttribute('style')));
    for (const el of doc.querySelectorAll('style')) el.textContent = css(el.textContent);
  }
  return serialize(doc);
}

// Safari n'exécute aucun écouteur dans un cadre fermé aux scripts, même posé par la page : une adresse touchée y ouvrait une autre
// application, et les raccourcis s'y perdaient. Là seulement, le cadre n'est pas fermé aux scripts ; ceux d'un courriel n'y
// tournent pas davantage : sa politique (« default-src 'none' ») et celle de la page les refusent toutes les deux.
let hears = null;
function listens() {
  if (hears === null) {
    const f = h('iframe', { sandbox: 'allow-same-origin', hidden: true });
    document.body.append(f);
    try { f.contentDocument.addEventListener('harfang', () => { hears = true; }); f.contentDocument.dispatchEvent(new Event('harfang')); hears ??= false; } catch { hears = true; }
    f.remove();
  }
  return hears;
}

// « cleanLinks » : un lien qu'on ouvre perd ses paramètres de suivi (voir liens.js) ; le message garde les siens.
export function mailFrame(body, { showImages = false, dark = false, onMailto, foldQuotes = false, height = 0, onHeight, terms = [], cleanLinks = false } = {}) {
  // Du serveur Harfang, seules les pièces ; jamais une autre de ses adresses, qu'un courriel ferait demander.
  const img = `${location.origin}${mailPath('/blob/')} data:${showImages ? (relayOn ? ` ${location.origin}${RELAY}` : ' https: http:') : ''}`;
  const plainDark = !body.isHtml && dark;
  // Bien des gabarits imposent « height:100% » à la page : dans un cadre dont la hauteur suit le contenu,
  // cela coupe le message (Safari) ou l'allonge sans fin (Chrome). La page prend donc la hauteur de son contenu.
  const css = `html{color-scheme:${plainDark ? 'dark' : 'light'}}html,body{height:auto!important;min-height:0!important;max-height:none!important}
body{margin:0;padding:${body.isHtml && dark ? '16px' : '2px'};font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:${plainDark ? '#e8eaf0' : '#1b1e25'};background:${body.isHtml ? '#fff' : 'transparent'};overflow-wrap:anywhere}
img{max-width:100%;height:auto}table{max-width:100%}a{color:${plainDark ? '#9aa7ff' : '#3b4bd0'}}
blockquote{margin:.6em 0 .6em .2em;padding-left:1em;border-left:3px solid #c5c9d6;color:#555b68}
pre{white-space:pre-wrap}.plain{white-space:pre-wrap}${terms.length ? '::highlight(harfang-cherche){background-color:#ffe27a;color:#1b1e25}@media print{::highlight(harfang-cherche){background-color:transparent}}' : ''}
.harfang-impression{display:none}@media print{body{zoom:1!important}.harfang-impression{display:block!important;margin:0 0 18px;padding:0 0 12px;border-bottom:1px solid #999;color:#000;font:13px/1.5 system-ui,sans-serif}.harfang-impression h1{margin:0 0 6px;font-size:19px}.harfang-impression p{margin:0}}`;
  const srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${img}; font-src data:"><meta http-equiv="x-dns-prefetch-control" content="off"><meta name="referrer" content="no-referrer"><base target="_blank"><style>${css}</style></head><body>${body.isHtml ? (showImages ? shown(inert(body.html)) : inert(body.html)) : body.html}</body></html>`;
  const f = h('iframe.mailframe', { sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-modals' + (listens() ? '' : ' allow-scripts'), title: t('Contenu du message'), class: body.isHtml && dark ? 'on-paper' : '' });
  f.srcdoc = srcdoc;
  // Message déjà affiché : il retrouve d'emblée sa hauteur, et la page sa position de lecture.
  if (height) f.style.height = height + 'px';
  const setup = (doc) => {
    const page = doc.documentElement;
    // Une image qui désigne une pièce d'un autre message n'a rien à faire dans celui-ci.
    for (const img of doc.images) { const p = blobOf(img.getAttribute('src') || ''); if (p && !body.used.has(p.blobId)) img.removeAttribute('src'); }
    // Un gabarit peut imposer sa hauteur avec « !important », jusque dans ses balises : seule une règle posée
    // ici, en ligne, passe devant. La page garde la hauteur de son contenu.
    for (const n of [page, doc.body]) for (const [k, v] of [['height', 'auto'], ['min-height', '0'], ['max-height', 'none']]) n.style.setProperty(k, v, 'important');
    // Dans un courriel, « 100vh » veut dire la hauteur de l'écran. Ici, ce serait celle du cadre, qui suit le message :
    // il grandirait sans fin, ou couperait la suite. Ces mesures reçoivent donc la hauteur visible du volet de lecture.
    const tall = Math.max(320, f.closest('.rd-scroll')?.clientHeight || innerHeight);
    for (const n of doc.querySelectorAll('[style]')) { const css = n.getAttribute('style'); if (VIEW.test(css)) n.setAttribute('style', still(css, tall)); }
    for (const n of doc.querySelectorAll('style')) if (VIEW.test(n.textContent)) n.textContent = still(n.textContent, tall);
    // Ajuste la hauteur du cadre à son contenu. La mesure est regroupée par image d'animation et
    // n'écrit que si la valeur change : sans cela, l'observateur de taille se relance sans fin.
    let last = -1, lastWidth = -1, lastZoom = 1, zoomed = false, elastic = false, pending = 0;
    const set = (n) => { if (Math.abs(n - last) > 1) { last = n; f.style.height = n + 'px'; } };
    const restart = () => { last = -1; f.style.height = ''; };
    // Place pour la barre de défilement horizontale, quand le message est plus large que le cadre.
    const bar = () => (page.scrollWidth > page.clientWidth + 1 ? 18 : 0);
    // Sous zoom, la hauteur du corps est exprimée dans son propre repère : on lit celle de la page.
    const box = () => Math.ceil(zoomed ? page.offsetHeight : Math.max(doc.body.scrollHeight, page.offsetHeight)) + bar();
    const measure = () => {
      pending = 0;
      const room = page.clientWidth;
      if (!room) return; // cadre masqué : il sera mesuré en paraissant
      // La taille du texte choisie (voir acces.js) agrandit le message comme une loupe ; la disposition du téléphone vient plus tôt.
      const z = textZoom(), narrow = innerWidth <= 860 * z;
      if (room !== lastWidth || z !== lastZoom || (narrow && page.scrollWidth > room + 4)) {
        // Sur téléphone, une infolettre plus large que l'écran est réduite pour tenir, comme dans Gmail.
        // Une image reçue après coup peut l'élargir encore : la réduction est alors recalculée.
        lastWidth = room; lastZoom = z;
        doc.body.style.zoom = z === 1 ? '' : String(z);
        const natural = page.scrollWidth, shrink = narrow && natural > room + 4;
        zoomed = z !== 1 || shrink;
        if (shrink) doc.body.style.zoom = String(Math.max(0.35, z * room / natural).toFixed(3));
      }
      const scroller = elastic ? f.closest('.rd-scroll') : null, top = scroller?.scrollTop;
      if (elastic) restart();
      set(box());
      // Une barre de défilement qui disparaît change un peu la mesure : quelques reprises suffisent. Si la
      // page grandit à chaque fois, c'est qu'elle suit la hauteur du cadre (« 100vh ») : elle s'allongerait
      // sans fin. On s'en tient alors à ce qu'elle demande dans un cadre à sa hauteur de départ.
      for (let i = 0; !elastic && Math.abs(box() - last) > 1; i++) {
        if (i === 4) { elastic = true; restart(); }
        set(box());
      }
      // Contenu flottant ou positionné, qui sort de la page sans l'agrandir.
      if (!elastic && page.scrollHeight > page.clientHeight + 1) set(page.scrollHeight + bar());
      if (scroller && scroller.scrollTop !== top) scroller.scrollTop = top;
      onHeight?.(last);
    };
    const fit = () => { if (!pending) pending = requestAnimationFrame(measure); };
    f.dataset.taille = '';
    f.addEventListener('taille', fit);
    // Un lien vers une autre partie du message désigne le cadre lui-même…
    for (const a of doc.querySelectorAll('a[href^="#"]')) { a.setAttribute('href', 'about:srcdoc' + a.getAttribute('href')); a.target = '_self'; }
    // … et, facultatif, l'historique cité replié, comme les « … » de Gmail : une case à cocher et son étiquette. Rien n'est
    // retiré ni déplacé du message.
    if (foldQuotes) {
      const sel = 'blockquote[type="cite"], .gmail_quote, .yahoo_quoted, #divRplyFwdMsg, .moz-cite-prefix', rules = [];
      for (const q of doc.querySelectorAll(sel)) {
        if (q.parentElement?.closest(sel)) continue;
        const hidden = [q], n = rules.length + 1, box = doc.createElement('input'), label = doc.createElement('label');
        if (q.matches('#divRplyFwdMsg, .moz-cite-prefix')) for (let x = q.nextElementSibling; x; x = x.nextElementSibling) hidden.push(x);
        box.type = 'checkbox'; box.id = label.htmlFor = 'harfang-pli-' + n; box.setAttribute('aria-label', t('Afficher ou masquer le texte cité')); label.textContent = '•••'; label.title = t('Afficher ou masquer le texte cité');
        box.style.cssText = 'position:absolute!important;width:1px!important;height:1px!important;margin:0!important;opacity:0!important';
        label.style.cssText = 'display:table!important;margin:8px 0;padding:0 10px;height:18px;line-height:14px;border:1px solid #c5c9d6;border-radius:10px;background:#eef0f5;color:#555b68;font:12px/14px system-ui,sans-serif;cursor:pointer;user-select:none;-webkit-user-select:none';
        for (const x of hidden) x.setAttribute('data-harfang-pli', n);
        rules.push(`#harfang-pli-${n}:not(:checked)~[data-harfang-pli="${n}"]{display:none!important}#harfang-pli-${n}:focus-visible+label{outline:2px solid #3b4bd0}`);
        q.before(box, label);
      }
      doc.head.append(Object.assign(doc.createElement('style'), { textContent: rules.join('') }));
    }
    // Les mots qu'on a cherchés sont surlignés par-dessus : rien ne change dans le message.
    try { highlightIn(doc, f.contentWindow, terms); } catch { /* sans surlignage */ }
    measure();
    const watch = new ResizeObserver(fit);
    watch.observe(page); watch.observe(doc.body);
    // Chaque image reçue (ou refusée) peut changer la hauteur.
    for (const ev of ['load', 'error']) doc.addEventListener(ev, fit, true);
    // Le lien est nettoyé le temps qu'il s'ouvre (clic, clic du milieu, menu du lien), puis redevient celui du message.
    const clean = (ev) => {
      const a = cleanLinks && ev.target.closest?.('a[href], area[href]'), href = a ? (a.getAttribute('href') || '').trim() : '';
      if (!/^https?:/i.test(href)) return;
      const to = cleanLink(href);
      if (to === href) return;
      a.setAttribute('href', to);
      const back = () => a.setAttribute('href', href);
      if (ev.type === 'contextmenu') { doc.addEventListener('pointerdown', back, { once: true, capture: true }); setTimeout(back, 60e3); } else setTimeout(back);
    };
    doc.addEventListener('auxclick', clean);
    doc.addEventListener('contextmenu', clean);
    doc.addEventListener('click', (ev) => {
      // (Une zone d'image cliquable, « area », est un lien comme un autre.)
      const a = ev.target.closest?.('a[href], area[href]');
      if (!a) return;
      const href = (a.getAttribute('href') || '').trim();
      if (/^mailto:/i.test(href)) { ev.preventDefault(); onMailto?.(href); }
      // Un numéro de téléphone s'ouvre dans l'application de l'appareil, qui demande confirmation.
      else if (/^(tel|sms):/i.test(href)) { ev.preventDefault(); location.href = href; }
      // Lien vers une autre partie du même message (table des matières d'une infolettre).
      else if (/^(about:srcdoc)?#/i.test(href)) {
        ev.preventDefault();
        let id = href.slice(href.indexOf('#') + 1);
        try { id = decodeURIComponent(id); } catch { /* ancre mal encodée : telle quelle */ }
        (id ? doc.getElementById(id) || doc.getElementsByName(id)[0] : doc.body)?.scrollIntoView({ block: 'start' });
      }
      else if (!/^https?:/i.test(href)) ev.preventDefault();
      else { a.rel = 'noopener noreferrer'; clean(ev); }
    });
    // Un courriel en texte simple se copie en texte simple : sa couleur est celle de Harfang, pas la sienne.
    if (!body.isHtml) plainCopy(doc);
    // Les raccourcis clavier doivent fonctionner même quand le cadre a le focus.
    doc.addEventListener('keydown', (ev) => { document.dispatchEvent(new KeyboardEvent('keydown', { key: ev.key, shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, altKey: ev.altKey, bubbles: true })); });
    return () => { lastWidth = -1; measure(); };
  };
  // Le message est préparé dès que son texte est là. L'événement « load » n'arrive qu'une fois toutes les
  // images reçues : une seule image externe lente ou muette le laisserait coupé à la hauteur de départ.
  let ready = null, refit = null, tries = 0;
  const prepare = (loaded) => {
    const doc = f.contentDocument && unnamed(f.contentDocument);
    if (!doc?.body || (!loaded && (doc.URL !== 'about:srcdoc' || doc.readyState === 'loading'))) return false;
    if (doc !== ready) { ready = doc; refit = setup(doc); }
    return true;
  };
  const early = () => { if (!prepare(false) && ++tries < 150) setTimeout(early, tries < 25 ? 16 : 100); };
  early();
  f.addEventListener('load', () => { if (prepare(true)) refit(); });
  return f;
}

// Les règles d'un courriel (« <style> »), posées sur chaque élément : la citation vit dans la page, et le message envoyé n'a
// pas d'en-tête où les mettre. Celles qui dépendent de l'écran (« @media ») ou de la souris n'ont pas de sens ici.
const SCREEN = /^\s*(?:all|(?:only\s+)?screen)?\s*$/i;
const weigh = (sel) => (sel.match(/#[\w-]+/g) || []).length * 1e6 + (sel.match(/\.[\w-]+|\[[^\]]*\]|:[\w-]+/g) || []).length * 1e3 + (sel.match(/(?:^|[\s>+~(])[a-z][\w-]*/gi) || []).length;
function selectors(text) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth <= 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  return [...out, cur.trim()].filter((x) => x && x.length < 300 && !x.includes(':has('));
}
function inlineRules(doc) {
  const rules = [], found = new Map(), limit = performance.now() + 400; // un courriel fabriqué ne doit pas figer la page
  const walk = (list) => {
    for (const r of list) {
      if (r.selectorText && r.style) { if (r.style.length) rules.push(r); } else if (r.cssRules && r.containerQuery === undefined && SCREEN.test(r.media?.mediaText || '')) walk(r.cssRules);
    }
  };
  for (const st of doc.querySelectorAll('style')) {
    if (!SCREEN.test(st.getAttribute('media') || '')) continue;
    try { const sheet = new CSSStyleSheet(); sheet.replaceSync(st.textContent); walk(sheet.cssRules); } catch { /* vieux navigateur : sans ces règles */ }
  }
  let n = 0;
  all: for (const r of rules) {
    const css = r.style.cssText;
    for (const sel of selectors(r.selectorText)) {
      if (n > 50000 || performance.now() > limit) break all;
      let hits = [];
      try { hits = doc.querySelectorAll(sel); } catch { /* sélecteur d'un autre logiciel */ }
      for (const el of hits) { if (!found.has(el)) found.set(el, []); found.get(el).push([weigh(sel), n++, css]); }
    }
  }
  // Dans un même bloc, la dernière valeur l'emporte, et « !important » avant tout : c'est l'ordre des règles.
  const box = doc.createElement('i');
  for (const [el, list] of found) {
    box.style.cssText = list.sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[2]).join(';');
    el.setAttribute('style', `${box.style.cssText} ${el.getAttribute('style') || ''}`.trim());
  }
}
// Rien, dans un style cité, ne doit faire demander quoi que ce soit (« url(…) », « image-set(…) »…) ni sortir le texte de sa
// place. On demande au navigateur ce qu'il comprend : le texte, lui, peut être écrit de bien des façons (« u\72l(…) »).
const LOADS = /(?:url|src|image|image-set|cross-fade|element|paint)\(/i;
const DOUBT = new RegExp('\\\\|position|--|' + LOADS.source, 'i');
function cleanStyle(el) {
  if (!DOUBT.test(el.getAttribute('style') || '')) return;
  for (const k of [...el.style]) {
    const v = el.style.getPropertyValue(k);
    if (k === 'position' || LOADS.test(v) || (k.startsWith('--') && v.includes('\\'))) el.style.removeProperty(k);
  }
  if (!el.getAttribute('style')) el.removeAttribute('style');
}
// Nettoyage pour citer un message dans l'éditeur (qui, lui, vit dans la page). Les balises qui n'ont rien à y faire s'en vont
// avec leur contenu, ou le laissent ; des attributs, on ne garde que ceux de la mise en forme : un nom d'image, par exemple,
// prendrait la place d'une fonction de la page (« document.createElement »).
const DROP = 'script,style,iframe,frame,frameset,object,embed,applet,input,select,textarea,link,meta,base,title,svg,math,video,audio,source,template,head,param,noembed,noframes,dialog:not([open])';
const UNWRAP = 'form,button,noscript,dialog,marquee';
const ATTRS = new Set(('href src alt title width height align valign bgcolor color face size border bordercolor cellpadding cellspacing colspan rowspan span nowrap hidden style dir lang type start value reversed cite '
  + 'usemap shape coords hspace vspace noshade compact clear frame rules scope abbr datetime data-harfang-src').split(' '));
const keeps = (el, n, v) => ATTRS.has(n) || (n === 'class' && v === 'harfang-cite') || (n === 'name' && (el.tagName === 'A' || el.tagName === 'MAP')) || (n === 'role' && /^(presentation|none)$/i.test(v));
const LOOK = ['color', 'background-color', 'font-family', 'font-size', 'font-style', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'direction', 'white-space'];
// Une image externe citée dans une réponse garde sa place sans être chargée, tant que la personne n'a pas
// accepté les images de ce message ; son adresse est rendue au moment d'enregistrer ou d'envoyer.
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
// « images » : 'drop' (écarter), 'hold' (garder sans charger), 'show' (garder telles quelles) ou 'relay' (les montrer par le
// relais du serveur ; l'adresse d'origine reste notée, pour l'envoi). Une image déjà relayée le reste.
// « own » : les pièces de ce message. Une image qui en désigne une autre n'est pas la sienne : un courriel malveillant
// s'en servirait pour faire joindre à la réponse une pièce de la personne.
// « held » : ce texte vient de l'éditeur de Harfang lui-même (sauvegarde de secours, modèle) ; ses images gardées sans être chargées y
// portent leur adresse d'origine (« data-harfang-src »). Venue d'ailleurs, cette marque est retirée : un courriel s'en servirait pour
// glisser dans la réponse ou le transfert l'image de son choix, chargée chez les destinataires.
export function sanitize(html, { images = 'drop', own = null, held = false } = {}) {
  const doc = unnamed(new DOMParser().parseFromString(String(html || ''), 'text/html'));
  if (!held) doc.querySelectorAll('[data-harfang-src]').forEach((n) => n.removeAttribute('data-harfang-src'));
  inlineRules(doc);
  doc.querySelectorAll(DROP).forEach((n) => n.remove());
  doc.querySelectorAll(UNWRAP).forEach((n) => n.replaceWith(...n.childNodes));
  doc.querySelectorAll('plaintext').forEach((n) => { const pre = doc.createElement('pre'); pre.append(...n.childNodes); n.replaceWith(pre); });
  const root = doc.body || doc.documentElement; // un courriel à cadres (« frameset ») n'a pas de corps
  for (const el of root.querySelectorAll('*')) {
    for (const at of [...el.attributes]) {
      const n = at.name.toLowerCase();
      const v = at.value.trim();
      if (!keeps(el, n, v) || (n === 'href' && !/^(https?:|mailto:|#)/i.test(v))) el.removeAttribute(at.name);
    }
    cleanStyle(el);
    if (el.tagName === 'IMG') {
      const raw = (el.getAttribute('src') || '').trim().replace(/^\/\//, 'https://'), src = unrelay(raw).replace(/^\/\//, 'https://'), mode = images === 'show' && src !== raw && relayOn ? 'relay' : images;
      const pixel = ['width', 'height'].some((k) => /^[0-2](px)?$/.test((el.getAttribute(k) || el.style[k] || '').trim())); // mouchard
      const part = blobOf(src);
      if (part ? !own || own.has(part.blobId) : /^data:image\/(png|jpeg|gif|webp);/i.test(src)) { /* pièce du message, ou image déjà mise de côté */ }
      else if (images !== 'drop' && !part && /^https?:\/\//i.test(src) && !pixel) {
        if (mode === 'hold' || mode === 'relay') { el.setAttribute('data-harfang-src', src); el.setAttribute('src', mode === 'hold' ? BLANK : relayUrl(src)); } else el.setAttribute('src', src);
      } else el.replaceWith(doc.createTextNode(el.alt && !pixel ? `[${el.alt}]` : ''));
    } else el.removeAttribute('src');
    if (el.tagName === 'A') { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
  }
  // Ce qu'un courriel donne à toute sa page (police, couleurs…) va à un bloc qui la remplace.
  const look = doc.createElement('div');
  for (const k of root === doc.body ? LOOK : []) if (root.style.getPropertyValue(k)) look.style.setProperty(k, root.style.getPropertyValue(k), root.style.getPropertyPriority(k));
  for (const [k, n] of [['bgcolor', 'background-color'], ['text', 'color']]) if (root.getAttribute?.(k) && !look.style.getPropertyValue(n)) look.style.setProperty(n, root.getAttribute(k));
  if (!look.getAttribute('style')) return root.innerHTML;
  if (root.dir) look.dir = root.dir;
  cleanStyle(look);
  look.append(...root.childNodes);
  return look.outerHTML;
}
