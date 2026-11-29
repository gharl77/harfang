// Briques d'interface : préférences, traduction, éléments, icônes, menus, dialogues, formats.
import { EN } from './i18n.js';

// ---------- préférences (par appareil) ----------
const DEFAULTS = { theme: 'auto', density: 'cozy', pane: 'right', lang: '', images: 'ask', signature: '', notify: false, listWidth: 400, navOpen: true, closed: [] };
export const prefs = (() => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('harfang.prefs') || '{}') }; } catch { return { ...DEFAULTS }; }
})();
export function savePrefs() {
  try { localStorage.setItem('harfang.prefs', JSON.stringify(prefs)); } catch {}
}
export const lang = () => prefs.lang || ((navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en');
export const locale = () => (lang() === 'fr' ? 'fr-CA' : 'en-CA');
// Les chaînes françaises servent de clés ; i18n.js contient l'anglais.
export function t(s, ...args) {
  const out = lang() === 'fr' ? s : (EN[s] ?? s);
  return args.length ? out.replace(/\{(\d)\}/g, (_, i) => args[i]) : out;
}
export function applyPrefs() {
  const r = document.documentElement;
  r.lang = lang();
  r.dataset.theme = prefs.theme;
  r.dataset.density = prefs.density;
}

// ---------- éléments ----------
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { kids.unshift(props); props = null; }
  const [tag, ...cls] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = (el.className + ' ' + v).trim();
    else if (k === 'html') el.innerHTML = v;
    else if (typeof v !== 'string' && k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((k) => k != null && k !== false && k !== ''));
  return el;
}

const P = (d) => `<path d="${d}"/>`;
const ICONS = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/>' + P('m3 7 9 6 9-6'),
  mailOpen: P('M3 10.5 12 4l9 6.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z') + P('m3 10.5 9 5.5 9-5.5'),
  inbox: P('M3 13h5l1.5 3h5L16 13h5') + P('M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z'),
  send: P('M21 3 10 14') + P('m21 3-7 18-4-7-7-4z'),
  draft: P('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z') + P('M14 3v5h5'),
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/>' + P('M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9') + P('M10 13h4'),
  trash: P('M4 7h16') + P('M9 7V4h6v3') + P('m6 7 1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12') + P('M10 11v6M14 11v6'),
  junk: '<circle cx="12" cy="12" r="9"/>' + P('m5.6 5.6 12.8 12.8'),
  folder: P('M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'),
  folderPlus: P('M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z') + P('M12 11v5M9.5 13.5h5'),
  move: P('M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z') + P('M9 13.5h6m-2.5-2.5 2.5 2.5-2.5 2.5'),
  flag: P('M5 21V4') + P('M5 4h12l-2.5 4 2.5 4H5'),
  search: '<circle cx="11" cy="11" r="7"/>' + P('m20 20-3.5-3.5'),
  settings: P('M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12') + '<circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  compose: P('M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6') + P('M18.4 2.6a2 2 0 0 1 3 3L12 15l-4 1 1-4z'),
  reply: P('M9 14 4 9l5-5') + P('M4 9h9a7 7 0 0 1 7 7v3'),
  replyAll: P('m7 14-5-5 5-5') + P('M12 14 7 9l5-5') + P('M7 9h7a7 7 0 0 1 7 7v3'),
  forward: P('m15 14 5-5-5-5') + P('M20 9h-9a7 7 0 0 0-7 7v3'),
  clip: P('m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7'),
  x: P('M6 6l12 12M18 6 6 18'),
  chevDown: P('m6 9 6 6 6-6'),
  chevRight: P('m9 6 6 6-6 6'),
  check: P('m5 12 5 5 9-10'),
  more: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',
  menu: P('M4 6h16M4 12h16M4 18h16'),
  back: P('M19 12H5') + P('m11 6-6 6 6 6'),
  download: P('M12 4v11') + P('m7 11 5 5 5-5') + P('M5 20h14'),
  refresh: P('M20 11a8 8 0 0 0-14.9-3M4 4v4h4') + P('M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4'),
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/>' + P('m4 18 5-5 4 4 3-3 4 4'),
  list: P('M9 6h11M9 12h11M9 18h11') + '<circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
  link: P('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1') + P('M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  logout: P('M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4') + P('m15 8 4 4-4 4M19 12H9'),
  info: '<circle cx="12" cy="12" r="9"/>' + P('M12 11v5M12 8v.01'),
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/>' + P('M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10'),
  print: P('M7 9V4h10v5') + '<rect x="4" y="9" width="16" height="8" rx="2"/>' + P('M7 15h10v5H7z'),
};
export function icon(name, size = 18) {
  const span = document.createElement('span');
  span.className = 'ico';
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return span;
}
// Bouton à icône : toujours un nom accessible et une infobulle.
export function ibtn(name, label, onclick, extra = {}) {
  return h('button.ibtn', { type: 'button', title: label, 'aria-label': label, onclick, ...extra }, icon(name));
}

// ---------- messages éphémères ----------
let toastHost;
export function toast(msg, { action, timeout = 6000, error = false } = {}) {
  toastHost ||= document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const close = () => el.remove();
  const el = h('div.toast', { class: error ? 'is-error' : '' }, h('span', msg),
    action && h('button.linkbtn', { type: 'button', onclick: () => { close(); action.fn(); } }, action.label),
    ibtn('x', t('Fermer'), close));
  toastHost.append(el);
  while (toastHost.children.length > 3) toastHost.firstChild.remove();
  setTimeout(close, error ? 9000 : timeout);
}

// ---------- menu contextuel ----------
let openMenu;
export function closeMenu() { openMenu?.(); }
export function menu(anchor, items) {
  closeMenu();
  const prevFocus = document.activeElement;
  const el = h('div.menu', { role: 'menu', tabIndex: -1 }, items.filter(Boolean).map((it) => (it === '-'
    ? h('div.menu-sep', { role: 'separator' })
    : h('button.menu-item', { type: 'button', role: 'menuitem', disabled: !!it.disabled, class: it.danger ? 'is-danger' : '',
        style: it.depth ? `padding-inline-start:${12 + it.depth * 16}px` : null,
        onclick: () => { done(); it.fn?.(); } },
      it.checked != null ? h('span.menu-check', it.checked ? icon('check', 16) : null) : (it.icon ? icon(it.icon, 16) : null),
      h('span.menu-label', it.label), it.hint && h('kbd', it.hint)))));
  document.body.append(el);
  const r = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const { offsetWidth: w, offsetHeight: ht } = el;
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  el.style.top = (r.bottom + ht + 8 > innerHeight && r.top - ht > 8 ? r.top - ht - 4 : Math.min(r.bottom + 4, Math.max(8, innerHeight - ht - 8))) + 'px';
  const btns = () => [...el.querySelectorAll('.menu-item:not(:disabled)')];
  const onKey = (e) => {
    const list = btns();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); done(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else return;
    e.stopPropagation();
  };
  const onDown = (e) => { if (!el.contains(e.target)) done(); };
  function done(refocus) {
    el.remove();
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('blur', done);
    openMenu = null;
    if (refocus && prevFocus?.isConnected) prevFocus.focus();
  }
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  addEventListener('blur', done);
  openMenu = done;
  (btns()[0] || el).focus();
}

// ---------- dialogues ----------
export function dialog({ title, body, ok = t('OK'), cancel = t('Annuler'), danger = false, wide = false, onOpen }) {
  return new Promise((resolve) => {
    let result = null;
    const form = h('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); result = true; dlg.close(); } },
      h('h2', title), h('div.dlg-body', body),
      h('div.dlg-actions',
        cancel && h('button.btn', { type: 'button', onclick: () => dlg.close() }, cancel),
        ok && h('button.btn.primary', { type: 'submit', class: danger ? 'danger' : '' }, ok)));
    const dlg = h('dialog.dlg', { class: wide ? 'wide' : '', onclose: () => { dlg.remove(); resolve(result); } }, form);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    dlg.showModal();
    onOpen?.(dlg);
  });
}
export const confirmDialog = (title, text, ok, danger = true) => dialog({ title, body: h('p', text), ok, danger });
export async function promptDialog(title, label, value = '') {
  const input = h('input.field', { type: 'text', value, required: true, maxlength: '120', autocomplete: 'off' });
  const okd = await dialog({ title, body: h('label.stack', h('span', label), input), onOpen: () => input.select() });
  return okd ? input.value.trim() : null;
}

// ---------- formats ----------
const fmt = (opts) => new Intl.DateTimeFormat(locale(), opts);
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function shortDate(iso) {
  const d = new Date(iso), now = new Date();
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400e3);
  if (days <= 0) return fmt({ hour: '2-digit', minute: '2-digit' }).format(d);
  if (days < 7) return fmt({ weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
  if (d.getFullYear() === now.getFullYear()) return fmt({ day: 'numeric', month: 'short' }).format(d);
  return fmt({ year: 'numeric', month: 'short', day: 'numeric' }).format(d);
}
export const fullDate = (iso) => fmt({ weekday: 'short', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export function dateGroup(iso) {
  const d = new Date(iso), now = new Date();
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400e3);
  if (days <= 0) return t('Aujourd’hui');
  if (days === 1) return t('Hier');
  const dow = (now.getDay() + 6) % 7; // lundi = 0
  if (days <= dow) return t('Cette semaine');
  if (days <= dow + 7) return t('La semaine dernière');
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return t('Ce mois-ci');
  const m = fmt({ month: 'long', year: 'numeric' }).format(d);
  return m.charAt(0).toUpperCase() + m.slice(1);
}
export function fmtSize(n) {
  if (n < 1024) return n + ' o';
  if (n < 1048576) return Math.round(n / 1024) + ' ko';
  return (n / 1048576).toFixed(1).replace('.', lang() === 'fr' ? ',' : '.') + ' Mo';
}
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const who = (a) => a?.name?.trim() || a?.email || '';
export function initials(a) {
  const s = who(a).replace(/[^\p{L}\p{N} .@_-]/gu, '').trim();
  const parts = s.split(/[\s._@-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}
export function avatar(a, size = '') {
  let hue = 0;
  for (const c of (a?.email || who(a) || '?').toLowerCase()) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  return h('span.avatar', { class: size, style: `--hue:${hue}`, 'aria-hidden': 'true' }, initials(a));
}
export const debounce = (fn, ms) => { let tm; return (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; };
