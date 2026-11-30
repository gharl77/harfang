// Affichage sûr du contenu d'un courriel.
// Le HTML reçu n'entre jamais dans la page : il est rendu dans un cadre isolé, sans
// script, avec une politique qui bloque tout chargement externe tant que l'utilisateur
// n'a pas accepté les images.
import { h, t, escapeHtml } from './ui.js';
import { blobOf, blobUrl, mailPath } from './jmap.js';
import { partName } from './parts.js';
import { plainCopy } from './paste.js';

export function plainToHtml(text) {
  const html = escapeHtml(text).replace(/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g, (u) => `<a href="${u}">${u}</a>`)
    .replace(/(^|[\s(<;])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, (_, pre, m) => `${pre}<a href="mailto:${m}">${m}</a>`);
  return `<div class="plain">${html}</div>`;
}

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
// Assemble le corps affichable ; remplace les images « cid: » par leurs pièces.
export function bodyOf(e) {
  const parts = e.htmlBody?.length ? e.htmlBody : (e.textBody || []);
  const isHtml = parts.some((p) => p.type === 'text/html');
  const used = new Set(), shown = new Set();
  const picture = (p) => p.type?.startsWith('image/') && p.blobId;
  const text = new Map(parts.filter((p) => !picture(p)).map((p) => {
    const v = e.bodyValues?.[p.partId]?.value ?? '';
    return [p, p.type === 'text/html' ? withParts(v, [...(e.attachments || []), ...parts.filter(picture)], shown) : plainToHtml(v)];
  }));
  // Une image du corps que le texte place lui-même n'est pas répétée à la suite.
  const html = parts.map((p) => {
    if (!picture(p)) return text.get(p);
    used.add(p.blobId);
    return shown.has(p.blobId) ? '' : `<p><img src="${blobUrl(p.blobId, p.name, p.type)}" alt=""></p>`;
  }).join('\n');
  for (const id of shown) used.add(id);
  const hasRemote = isHtml && /(?:src|background|srcset|poster)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\//i.test(html);
  return { html, isHtml, used, hasRemote };
}

export function mailFrame(body, { showImages = false, dark = false, onMailto, foldQuotes = false, height = 0, onHeight } = {}) {
  // Du serveur Harfang, seules les pièces ; jamais une autre de ses adresses, qu'un courriel ferait demander.
  const img = `${location.origin}${mailPath('/blob/')} data:${showImages ? ' https: http:' : ''}`;
  const plainDark = !body.isHtml && dark;
  // Bien des gabarits imposent « height:100% » à la page : dans un cadre dont la hauteur suit le contenu,
  // cela coupe le message (Safari) ou l'allonge sans fin (Chrome). La page prend donc la hauteur de son contenu.
  const css = `html{color-scheme:${plainDark ? 'dark' : 'light'}}html,body{height:auto!important;min-height:0!important;max-height:none!important}
body{margin:0;padding:${body.isHtml && dark ? '16px' : '2px'};font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:${plainDark ? '#e8eaf0' : '#1b1e25'};background:${body.isHtml ? '#fff' : 'transparent'};overflow-wrap:anywhere}
img{max-width:100%;height:auto}table{max-width:100%}a{color:${plainDark ? '#9aa7ff' : '#3b4bd0'}}
blockquote{margin:.6em 0 .6em .2em;padding-left:1em;border-left:3px solid #c5c9d6;color:#555b68}
pre{white-space:pre-wrap}.plain{white-space:pre-wrap}
.harfang-impression{display:none}@media print{body{zoom:1!important}.harfang-impression{display:block!important;margin:0 0 18px;padding:0 0 12px;border-bottom:1px solid #999;color:#000;font:13px/1.5 system-ui,sans-serif}.harfang-impression h1{margin:0 0 6px;font-size:19px}.harfang-impression p{margin:0}}`;
  const srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${img}; font-src data:"><base target="_blank"><style>${css}</style></head><body>${body.html.replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi, '')}</body></html>`;
  const f = h('iframe.mailframe', { sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-modals', title: t('Contenu du message'), class: body.isHtml && dark ? 'on-paper' : '' });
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
    const tall = Math.max(320, f.closest('.rd-scroll')?.clientHeight || innerHeight), VIEW = /(-?\d*\.?\d+)[sld]?v(h|b|max|min)\b/gi;
    const still = (css) => css.replace(VIEW, (_, n, u) => { const px = `${+(n * tall / 100).toFixed(2)}px`; return /^m/i.test(u) ? `${u.toLowerCase().slice(1) === 'ax' ? 'max' : 'min'}(${n}vw, ${px})` : px; });
    for (const n of doc.querySelectorAll('[style]')) { const css = n.getAttribute('style'); if (css.search(VIEW) >= 0) n.setAttribute('style', still(css)); }
    for (const n of doc.querySelectorAll('style')) if (n.textContent.search(VIEW) >= 0) n.textContent = still(n.textContent);
    // Ajuste la hauteur du cadre à son contenu. La mesure est regroupée par image d'animation et
    // n'écrit que si la valeur change : sans cela, l'observateur de taille se relance sans fin.
    let last = -1, lastWidth = -1, zoomed = false, elastic = false, pending = 0;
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
      const narrow = innerWidth <= 860;
      if (room !== lastWidth || (narrow && page.scrollWidth > room + 4)) {
        // Sur téléphone, une infolettre plus large que l'écran est réduite pour tenir, comme dans Gmail.
        // Une image reçue après coup peut l'élargir encore : la réduction est alors recalculée.
        lastWidth = room;
        doc.body.style.zoom = '';
        const natural = page.scrollWidth;
        zoomed = narrow && natural > room + 4;
        if (zoomed) doc.body.style.zoom = String(Math.max(0.35, room / natural).toFixed(3));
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
    // Safari n'exécute aucun écouteur dans un cadre fermé aux scripts, même posé par la page. Ce qui suit s'en passe donc :
    // un lien vers une autre partie du message, qui désigne le cadre lui-même…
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
    measure();
    const watch = new ResizeObserver(fit);
    watch.observe(page); watch.observe(doc.body);
    // Chaque image reçue (ou refusée) peut changer la hauteur.
    for (const ev of ['load', 'error']) doc.addEventListener(ev, fit, true);
    doc.addEventListener('click', (ev) => {
      const a = ev.target.closest?.('a[href]');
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
      else a.rel = 'noopener noreferrer';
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
    const doc = f.contentDocument;
    if (!doc?.body || (!loaded && (doc.URL !== 'about:srcdoc' || doc.readyState === 'loading'))) return false;
    if (doc !== ready) { ready = doc; refit = setup(doc); }
    return true;
  };
  const early = () => { if (!prepare(false) && ++tries < 150) setTimeout(early, tries < 25 ? 16 : 100); };
  early();
  f.addEventListener('load', () => { if (prepare(true)) refit(); });
  return f;
}

// Nettoyage pour citer un message dans l'éditeur (qui, lui, vit dans la page).
const DROP = 'script,style,iframe,frame,frameset,object,embed,applet,form,input,button,select,textarea,link,meta,base,title,noscript,svg,math,video,audio,source,template,head';
// Une image externe citée dans une réponse garde sa place sans être chargée, tant que la personne n'a pas
// accepté les images de ce message ; son adresse est rendue au moment d'enregistrer ou d'envoyer.
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
// « images » : 'drop' (écarter), 'hold' (garder sans charger) ou 'show' (garder telles quelles).
// « own » : les pièces de ce message. Une image qui en désigne une autre n'est pas la sienne : un courriel malveillant
// s'en servirait pour faire joindre à la réponse une pièce de la personne.
export function sanitize(html, { images = 'drop', own = null } = {}) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll(DROP).forEach((n) => n.remove());
  const root = doc.body || doc.documentElement; // un courriel à cadres (« frameset ») n'a pas de corps
  for (const el of root.querySelectorAll('*')) {
    for (const at of [...el.attributes]) {
      const n = at.name.toLowerCase();
      const v = at.value.trim();
      if (n.startsWith('on') || n === 'srcset' || n === 'background' || n === 'id' || (n === 'class' && v !== 'harfang-cite') || n === 'contenteditable' || n === 'tabindex') el.removeAttribute(at.name);
      else if ((n === 'href' || n === 'action' || n === 'formaction' || n === 'xlink:href') && !/^(https?:|mailto:|#)/i.test(v)) el.removeAttribute(at.name);
      else if (n === 'style') el.setAttribute('style', v.replace(/url\s*\([^)]*\)/gi, 'none').replace(/position\s*:[^;]+;?/gi, ''));
    }
    if (el.tagName === 'IMG') {
      const src = (el.getAttribute('src') || '').trim().replace(/^\/\//, 'https://');
      const pixel = ['width', 'height'].some((k) => /^[0-2](px)?$/.test((el.getAttribute(k) || el.style[k] || '').trim())); // mouchard
      const part = blobOf(src);
      if (part ? !own || own.has(part.blobId) : /^data:image\/(png|jpeg|gif|webp);/i.test(src)) { /* pièce du message, ou image déjà mise de côté */ }
      else if (images !== 'drop' && !part && /^https?:\/\//i.test(src) && !pixel) {
        if (images === 'hold') { el.setAttribute('data-harfang-src', src); el.setAttribute('src', BLANK); } else el.setAttribute('src', src);
      } else el.replaceWith(doc.createTextNode(el.alt && !pixel ? `[${el.alt}]` : ''));
    }
    if (el.tagName === 'A') { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
  }
  return root.innerHTML;
}
