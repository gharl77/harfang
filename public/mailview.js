// Affichage sûr du contenu d'un courriel.
// Le HTML reçu n'entre jamais dans la page : il est rendu dans un cadre isolé, sans
// script, avec une politique qui bloque tout chargement externe tant que l'utilisateur
// n'a pas accepté les images.
import { h, t, escapeHtml } from './ui.js';
import { blobUrl, BLOB_PATH } from './jmap.js';

export function plainToHtml(text) {
  const html = escapeHtml(text).replace(/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g, (u) => `<a href="${u}">${u}</a>`)
    .replace(/(^|[\s(<;])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, (_, pre, m) => `${pre}<a href="mailto:${m}">${m}</a>`);
  return `<div class="plain">${html}</div>`;
}

// Assemble le corps affichable ; remplace les images « cid: » par leurs pièces.
export function bodyOf(e) {
  const parts = e.htmlBody?.length ? e.htmlBody : (e.textBody || []);
  let isHtml = false;
  const used = new Set();
  let html = parts.map((p) => {
    const v = e.bodyValues?.[p.partId]?.value ?? '';
    if (p.type === 'text/html') { isHtml = true; return v; }
    if (p.type?.startsWith('image/') && p.blobId) { used.add(p.blobId); return `<p><img src="${blobUrl(p.blobId, p.name, p.type)}" alt=""></p>`; }
    return plainToHtml(v);
  }).join('\n');
  for (const a of e.attachments || []) {
    const cid = a.cid?.replace(/^<|>$/g, '');
    if (cid && html.includes('cid:' + cid)) {
      html = html.split('cid:' + cid).join(blobUrl(a.blobId, a.name, a.type));
      used.add(a.blobId);
    }
  }
  const hasRemote = isHtml && /(?:src|background|srcset|poster)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\//i.test(html);
  return { html, isHtml, used, hasRemote };
}

export function mailFrame(body, { showImages = false, dark = false, onMailto, foldQuotes = false } = {}) {
  const img = `${location.origin} data:${showImages ? ' https: http:' : ''}`;
  const plainDark = !body.isHtml && dark;
  // Bien des gabarits imposent « height:100% » à la page : dans un cadre dont la hauteur suit le contenu,
  // cela coupe le message (Safari) ou l'allonge sans fin (Chrome). La page prend donc la hauteur de son contenu.
  const css = `html{color-scheme:${plainDark ? 'dark' : 'light'}}html,body{height:auto!important;min-height:0!important;max-height:none!important}
body{margin:0;padding:${body.isHtml && dark ? '16px' : '2px'};font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:${plainDark ? '#e8eaf0' : '#1b1e25'};background:${body.isHtml ? '#fff' : 'transparent'};overflow-wrap:anywhere}
img{max-width:100%;height:auto}table{max-width:100%}a{color:${plainDark ? '#9aa7ff' : '#3b4bd0'}}
blockquote{margin:.6em 0 .6em .2em;padding-left:1em;border-left:3px solid #c5c9d6;color:#555b68}
pre{white-space:pre-wrap}.plain{white-space:pre-wrap}`;
  const srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${img}; font-src data:"><base target="_blank"><style>${css}</style></head><body>${body.html.replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi, '')}</body></html>`;
  const f = h('iframe.mailframe', { sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox', title: t('Contenu du message'), class: body.isHtml && dark ? 'on-paper' : '' });
  f.srcdoc = srcdoc;
  f.addEventListener('load', () => {
    const doc = f.contentDocument;
    if (!doc?.body) return;
    // Ajuste la hauteur du cadre à son contenu. La mesure est regroupée par image d'animation et
    // n'écrit que si la valeur change : sans cela, l'observateur de taille se relance sans fin.
    let lastHeight = -1, lastWidth = -1, zoomed = false, pending = 0;
    const measure = () => {
      pending = 0;
      const room = doc.documentElement.clientWidth;
      if (room !== lastWidth) {
        // Sur téléphone, une infolettre plus large que l'écran est réduite pour tenir, comme dans Gmail.
        lastWidth = room;
        doc.body.style.zoom = '';
        const natural = doc.documentElement.scrollWidth;
        zoomed = innerWidth <= 860 && natural > room + 4 && room > 0;
        if (zoomed) doc.body.style.zoom = String(Math.max(0.35, room / natural).toFixed(3));
      }
      const wide = doc.documentElement.scrollWidth > doc.documentElement.clientWidth + 1;
      // Sous zoom, la hauteur du corps est exprimée dans son propre repère : on lit celle de la page.
      const height = Math.ceil(zoomed ? doc.documentElement.offsetHeight : Math.max(doc.body.scrollHeight, doc.documentElement.offsetHeight)) + (wide ? 18 : 0);
      if (Math.abs(height - lastHeight) > 1) { lastHeight = height; f.style.height = height + 'px'; }
    };
    const fit = () => { if (!pending) pending = requestAnimationFrame(measure); };
    // Facultatif : replier l'historique cité, comme les « … » de Gmail. Rien n'est retiré du message.
    if (foldQuotes) {
      const sel = 'blockquote[type="cite"], .gmail_quote, .yahoo_quoted, #divRplyFwdMsg, .moz-cite-prefix';
      for (const q of doc.querySelectorAll(sel)) {
        if (q.parentElement?.closest(sel)) continue;
        const hidden = [q];
        if (q.matches('#divRplyFwdMsg, .moz-cite-prefix')) for (let n = q.nextElementSibling; n; n = n.nextElementSibling) hidden.push(n);
        const btn = doc.createElement('button');
        btn.type = 'button'; btn.textContent = '•••'; btn.title = t('Afficher ou masquer le texte cité');
        btn.style.cssText = 'display:block;margin:8px 0;padding:0 10px;height:20px;line-height:14px;border:1px solid #c5c9d6;border-radius:10px;background:#eef0f5;color:#555b68;font-size:12px;cursor:pointer';
        let open = false;
        const apply = () => { for (const n of hidden) n.style.display = open ? '' : 'none'; };
        btn.addEventListener('click', () => { open = !open; apply(); fit(); });
        q.before(btn); apply();
      }
    }
    measure();
    new ResizeObserver(fit).observe(doc.body);
    doc.addEventListener('click', (ev) => {
      const a = ev.target.closest?.('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (/^mailto:/i.test(href)) { ev.preventDefault(); onMailto?.(href); }
      else if (!/^https?:/i.test(href)) ev.preventDefault();
      else a.rel = 'noopener noreferrer';
    });
    // Les raccourcis clavier doivent fonctionner même quand le cadre a le focus.
    doc.addEventListener('keydown', (ev) => { document.dispatchEvent(new KeyboardEvent('keydown', { key: ev.key, shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, altKey: ev.altKey, bubbles: true })); });
  });
  return f;
}

// Nettoyage pour citer un message dans l'éditeur (qui, lui, vit dans la page).
const DROP = 'script,style,iframe,frame,frameset,object,embed,applet,form,input,button,select,textarea,link,meta,base,title,noscript,svg,math,video,audio,source,template,head';
export function sanitize(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll(DROP).forEach((n) => n.remove());
  for (const el of doc.body.querySelectorAll('*')) {
    for (const at of [...el.attributes]) {
      const n = at.name.toLowerCase();
      const v = at.value.trim();
      if (n.startsWith('on') || n === 'srcset' || n === 'background' || n === 'id' || n === 'class' || n === 'contenteditable' || n === 'tabindex') el.removeAttribute(at.name);
      else if ((n === 'href' || n === 'action' || n === 'formaction' || n === 'xlink:href') && !/^(https?:|mailto:|#)/i.test(v)) el.removeAttribute(at.name);
      else if (n === 'style') el.setAttribute('style', v.replace(/url\s*\([^)]*\)/gi, 'none').replace(/position\s*:[^;]+;?/gi, ''));
    }
    if (el.tagName === 'IMG') {
      const src = el.getAttribute('src') || '';
      if (!BLOB_PATH.test(src) && !/^data:image\/(png|jpeg|gif|webp);/i.test(src)) el.replaceWith(doc.createTextNode(el.alt ? `[${el.alt}]` : ''));
    }
    if (el.tagName === 'A') { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
  }
  return doc.body.innerHTML;
}
