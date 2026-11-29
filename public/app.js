// Harfang — application : connexion, dossiers, liste, lecture, actions.
import { h, icon, ibtn, t, toast, menu, closeMenu, dialog, confirmDialog, promptDialog, prefs, savePrefs, applyPrefs,
  shortDate, fullDate, dateGroup, fmtSize, who, avatar, debounce, locale, pullPrefs, undoLabel, scopePrefs, lang } from './ui.js';
import { api, jmap, ref, blobUrl, blobText, onUnauthorized, setCaps, has, CAP, diag, trace, setAccount, mailPath } from './jmap.js';
import { L, setLocal, accountBar, navHead, refreshUnread, renderWelcome, setupFields, localSections, mountUnified, takePendingOpen, repaintBars, renderInvite, finishOauth, accountDialog, COLORS } from './local.js';
import { initRules, loadRules, rulesAvailable, addSender, isSafe, isBlocked, newId } from './rules.js';
import { openSettings as openSettingsDialog, editRule } from './settings.js';
import { mountContacts } from './contacts.js';
import { pushSupported, enablePush, reportPush, setPushLocal } from './push.js';
import { mountCalendar, parseIcs } from './calendar.js';
import { bodyOf, mailFrame } from './mailview.js';
import { createComposer, parseAddrs } from './compose.js';

const app = document.getElementById('app');
const LOGO = new URL('./logo.svg', import.meta.url).href; // le harfang, pour les grandes tailles
const ICON = new URL('./icon.svg', import.meta.url).href; // l'enveloppe au flocon, pour les petites
const PAGE = 50;
const ROLES = ['inbox', 'drafts', 'sent', 'archive', 'junk', 'trash'];
const ROLE_NAME = { inbox: 'Boîte de réception', drafts: 'Brouillons', sent: 'Éléments envoyés', archive: 'Archives', junk: 'Courrier indésirable', trash: 'Éléments supprimés' };
const ROLE_ICON = { inbox: 'inbox', drafts: 'draft', sent: 'send', archive: 'archive', junk: 'junk', trash: 'trash' };
const LIST_PROPS = ['threadId', 'mailboxIds', 'keywords', 'from', 'to', 'subject', 'receivedAt', 'preview', 'hasAttachment', 'size'];
const FULL_PROPS = ['threadId', 'mailboxIds', 'keywords', 'from', 'to', 'cc', 'bcc', 'replyTo', 'subject', 'receivedAt', 'sentAt', 'preview', 'hasAttachment',
  'messageId', 'inReplyTo', 'references', 'blobId', 'bodyValues', 'htmlBody', 'textBody', 'attachments'];

const PIN = '$pinned';
// Catégories de couleur : des mots-clés sur le serveur ; les noms se changent dans les réglages.
export const CATS = [['red', 'Rouge', '#d8453f'], ['orange', 'Orange', '#d9822b'], ['yellow', 'Jaune', '#c9a400'], ['green', 'Vert', '#2f9e5b'], ['blue', 'Bleu', '#3b7ddd'], ['purple', 'Violet', '#8a5bd6']];
const catKw = (key) => 'harfang-cat-' + key;
export const catName = (key) => prefs.catNames[key] || t(CATS.find((c) => c[0] === key)?.[1] || key);
const catColor = (key) => CATS.find((c) => c[0] === key)?.[2] || '#888';
const UNSUB = 'header:List-Unsubscribe:asURLs';
const S = {
  pos: 0, cat: null, view: 'mail', headersOk: true,
  session: null, acc: '', identities: [], boxes: new Map(), boxId: null,
  filter: 'all', search: '', searchAll: false,
  rows: [], total: 0, loading: false, sel: new Set(), openId: null, anchor: null, thread: null,
  listToken: 0, readToken: 0, imagesOk: new Set(), dragging: null, started: false,
};
const els = {};
let composer;
const mobile = matchMedia('(max-width: 860px)');
const canHover = matchMedia('(hover: hover)');
const onePane = () => mobile.matches || prefs.pane === 'off';
const darkMq = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => prefs.theme === 'dark' || (prefs.theme === 'auto' && darkMq.matches);
const fail = (e) => { trace.warn('action impossible :', e?.message || e); if (!e?.auth) toast(t(e?.message || 'Erreur'), { error: true }); };

// ---------- carnet d'adresses appris au fil des messages ----------
const contacts = (() => { try { return new Map(JSON.parse(localStorage.getItem('harfang.contacts') || '[]')); } catch { return new Map(); } })();
const saveContacts = debounce(() => { try { localStorage.setItem('harfang.contacts', JSON.stringify([...contacts].slice(-600))); } catch {} }, 1500);
function remember(list) {
  for (const a of list || []) {
    if (!a?.email) continue;
    const k = a.email.toLowerCase();
    if (!contacts.has(k) || (a.name && !contacts.get(k))) { contacts.set(k, a.name || ''); saveContacts(); }
  }
}

// ---------- dossiers ----------
const role = (name) => [...S.boxes.values()].find((b) => b.role === name);
const boxName = (b) => (b ? (ROLE_NAME[b.role] ? t(ROLE_NAME[b.role]) : b.name) : '');
const parentOf = (b) => (b.parentId && S.boxes.has(b.parentId) ? b.parentId : null);
function childrenOf(pid) {
  const rank = (b) => { const i = ROLES.indexOf(b.role); return i < 0 ? 99 : i; };
  return [...S.boxes.values()].filter((b) => parentOf(b) === pid)
    .sort((a, b) => rank(a) - rank(b) || (a.sortOrder || 0) - (b.sortOrder || 0) || boxName(a).localeCompare(boxName(b), locale()));
}
function flatBoxes() {
  const out = [];
  const walk = (pid, depth) => { for (const b of childrenOf(pid)) { out.push({ box: b, depth }); walk(b.id, depth + 1); } };
  walk(null, 0);
  return out;
}
async function loadBoxes() {
  const r = await jmap([['Mailbox/get', { accountId: S.acc }, 'm']]);
  S.boxes = new Map(r.m.list.map((b) => [b.id, b]));
  if (!S.boxes.has(S.boxId)) S.boxId = (role('inbox') || r.m.list[0])?.id || null;
  renderNav();
  setTitle();
}
// Chemin d'un dossier tel que le serveur le nomme (pour les règles Sieve) ; accepte un rôle ou un identifiant.
function boxPath(idOrRole) {
  let b = S.boxes.get(idOrRole) || role(idOrRole);
  if (!b) return null;
  if (b.role === 'inbox') return 'INBOX';
  if (b.serverPath) return b.serverPath; // serveur IMAP : son propre séparateur de dossiers
  const parts = [];
  for (; b; b = S.boxes.get(b.parentId)) parts.unshift(b.name);
  return parts.join('/');
}
const refreshBoxes = debounce(() => loadBoxes().catch(() => {}), 400);
function setTitle() {
  const n = role('inbox')?.unreadEmails || 0;
  if (L.on) refreshUnreadSoon(n);
  document.title = `${n ? `(${n}) ` : ''}${boxName(S.boxes.get(S.boxId)) || 'Harfang'} — Harfang`;
}

function renderNav() {
  const items = [];
  const walk = (pid, depth) => {
    for (const b of childrenOf(pid)) {
      const kids = childrenOf(b.id);
      const closed = prefs.closed.includes(b.id);
      items.push(folderEl(b, depth, kids.length > 0, closed));
      if (kids.length && !closed) walk(b.id, depth + 1);
    }
  };
  walk(null, 0);
  const favs = prefs.favs.map((id) => S.boxes.get(id)).filter(Boolean);
  els.nav.replaceChildren(...[
    L.on && accountBar('strip'), L.on && navHead(openSettings),
    h('button.btn.primary.compose-btn', { type: 'button', onclick: () => compose('new') }, icon('compose'), h('span', t('Nouveau message'))),
    h('div.modules', { role: 'group', 'aria-label': t('Modules') }, moduleButtons()),
    favs.length > 0 && h('div.tree', { role: 'tree', 'aria-label': t('Favoris') }, h('div.nav-title', t('Favoris')), favs.map((b) => folderEl(b, 0, false, false))),
    favs.length > 0 && h('div.nav-title', t('Dossiers')),
    h('div.tree', { role: 'tree', 'aria-label': t('Dossiers') }, items),
    h('button.navlink', { type: 'button', onclick: () => newFolder(null) }, icon('folderPlus', 16), h('span', t('Nouveau dossier')))].filter(Boolean));
}
function folderEl(b, depth, hasKids, closed) {
  const active = b.id === S.boxId && !S.searchAll;
  const count = b.role === 'drafts' ? b.totalEmails : b.unreadEmails;
  const toggle = (e) => {
    e?.stopPropagation();
    prefs.closed = closed ? prefs.closed.filter((x) => x !== b.id) : [...prefs.closed, b.id];
    savePrefs(); renderNav();
  };
  const el = h('div.folder', {
    role: 'treeitem', tabIndex: 0, 'aria-selected': String(active), 'aria-level': String(depth + 1), 'aria-expanded': hasKids ? String(!closed) : null,
    class: active ? 'is-active' : '', style: `--depth:${depth}`,
    onclick: () => selectBox(b.id),
    onkeydown: (e) => {
      if (e.target !== el) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectBox(b.id); }
      else if (hasKids && ((e.key === 'ArrowRight' && closed) || (e.key === 'ArrowLeft' && !closed))) toggle(e);
      else if (e.key === 'ArrowDown') { e.preventDefault(); el.nextElementSibling?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); el.previousElementSibling?.focus(); }
    },
    oncontextmenu: (e) => { e.preventDefault(); folderMenu(b, { x: e.clientX, y: e.clientY }); },
    ondragover: (e) => { if (S.dragging && b.id !== S.boxId) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; el.classList.add('is-drop'); } },
    ondragleave: () => el.classList.remove('is-drop'),
    ondrop: (e) => { e.preventDefault(); el.classList.remove('is-drop'); const rows = S.dragging; S.dragging = null; if (rows) moveRows(rows, b.id); },
  },
  hasKids ? h('button.twisty', { type: 'button', tabIndex: -1, 'aria-label': closed ? t('Développer') : t('Réduire'), onclick: toggle }, icon(closed ? 'chevRight' : 'chevDown', 14)) : h('span.twisty'),
  icon(ROLE_ICON[b.role] || 'folder'), h('span.folder-name', boxName(b)),
  count ? h('span.badge', { 'aria-label': b.role === 'drafts' ? t('{0} brouillons', count) : t('{0} non lus', count) }, String(count)) : null,
  ibtn('more', t('Actions du dossier « {0} »', boxName(b)), (e) => { e.stopPropagation(); folderMenu(b, e.currentTarget); }, { class: 'folder-more', tabIndex: -1 }));
  return el;
}
function folderMenu(b, anchor) {
  const emptyable = b.role === 'trash' || b.role === 'junk';
  menu(anchor, [
    { label: t('Marquer tout comme lu'), icon: 'mailOpen', disabled: !b.unreadEmails, fn: () => markAllRead(b) },
    emptyable && { label: t('Vider le dossier'), icon: 'trash', danger: true, disabled: !b.totalEmails, fn: () => emptyBox(b) },
    { label: prefs.favs.includes(b.id) ? t('Retirer des favoris') : t('Ajouter aux favoris'), icon: 'star',
      fn: () => { prefs.favs = prefs.favs.includes(b.id) ? prefs.favs.filter((x) => x !== b.id) : [...prefs.favs, b.id]; savePrefs(); renderNav(); } },
    '-',
    { label: t('Nouveau sous-dossier'), icon: 'folderPlus', fn: () => newFolder(b.id) },
    !b.role && { label: t('Renommer'), icon: 'compose', fn: () => renameFolder(b) },
    !b.role && { label: t('Supprimer le dossier'), icon: 'trash', danger: true, fn: () => deleteFolder(b) },
  ]);
}
async function newFolder(parentId) {
  const name = await promptDialog(parentId ? t('Nouveau sous-dossier') : t('Nouveau dossier'), t('Nom du dossier'));
  if (!name) return;
  try { await jmap([['Mailbox/set', { accountId: S.acc, create: { n: { name, parentId } } }, 's']]); await loadBoxes(); } catch (e) { fail(e); }
}
async function renameFolder(b) {
  const name = await promptDialog(t('Renommer'), t('Nom du dossier'), b.name);
  if (!name || name === b.name) return;
  try { await jmap([['Mailbox/set', { accountId: S.acc, update: { [b.id]: { name } } }, 's']]); await loadBoxes(); renderRows(); } catch (e) { fail(e); }
}
async function deleteFolder(b) {
  if (!(await confirmDialog(t('Supprimer « {0} » ?', b.name), t('Le dossier et tous ses messages seront supprimés définitivement.'), t('Supprimer')))) return;
  try {
    await jmap([['Mailbox/set', { accountId: S.acc, destroy: [b.id], onDestroyRemoveEmails: true }, 's']]);
    const here = b.id === S.boxId;
    await loadBoxes();
    if (here) selectBox(S.boxId);
  } catch (e) { fail(e); }
}
async function idsIn(filter) {
  const r = await jmap([['Email/query', { accountId: S.acc, filter, limit: 500 }, 'q']]);
  return r.q.ids;
}
async function markAllRead(b) {
  try {
    for (let i = 0; i < 20; i++) {
      const ids = await idsIn({ inMailbox: b.id, notKeyword: '$seen' });
      if (!ids.length) break;
      await jmap([['Email/set', { accountId: S.acc, update: Object.fromEntries(ids.map((id) => [id, { 'keywords/$seen': true }])) }, 's']]);
    }
  } catch (e) { fail(e); }
  sync();
}
async function emptyBox(b) {
  if (!(await confirmDialog(t('Vider « {0} » ?', boxName(b)), t('Tous les messages de ce dossier seront supprimés définitivement.'), t('Vider')))) return;
  try {
    for (let i = 0; i < 40; i++) {
      const ids = await idsIn({ inMailbox: b.id });
      if (!ids.length) break;
      await jmap([['Email/set', { accountId: S.acc, destroy: ids }, 's']]);
    }
  } catch (e) { fail(e); }
  if (b.id === S.boxId) { S.openId = null; S.thread = null; renderReader(); }
  sync();
}
function selectBox(id) {
  S.boxId = id; S.search = ''; S.searchAll = false; S.filter = 'all'; S.cat = null;
  if (S.view !== 'mail') setView('mail'); S.sel.clear(); S.openId = null; S.thread = null; S.anchor = null;
  els.search.value = '';
  document.body.classList.remove('nav-open');
  renderNav(); setTitle(); renderReader();
  els.rows.scrollTop = 0;
  loadList();
}

// ---------- liste ----------
// Recherche : mots libres + opérateurs (de: à: objet: avant: après: pj), en français ou en anglais.
export function parseSearch(q) {
  const out = { text: '' };
  const keys = { de: 'from', from: 'from', 'à': 'to', a: 'to', to: 'to', objet: 'subject', subject: 'subject', sujet: 'subject', avant: 'before', before: 'before', 'après': 'after', apres: 'after', after: 'after' };
  const rest = [];
  for (const m of q.matchAll(/(?:([\p{L}]+):)?("[^"]*"|\S+)/gu)) {
    const key = m[1]?.toLowerCase(), val = m[2].replace(/^"|"$/g, '');
    if (!key && /^(pj|avec:pj)$/i.test(val)) out.attach = true;
    else if ((key === 'has' || key === 'avec') && /^(attachment|pj|pièce)/i.test(val)) out.attach = true;
    else if (key && keys[key] && val) out[keys[key]] = val;
    else rest.push(m[0]);
  }
  out.text = rest.join(' ').trim();
  for (const k of ['before', 'after']) if (out[k] && !/^\d{4}-\d{2}-\d{2}$/.test(out[k])) delete out[k];
  return out;
}
function buildFilter(pinnedOnly = false) {
  const c = [];
  if (S.search && S.searchAll) {
    const skip = [role('trash'), role('junk')].filter(Boolean).map((b) => b.id);
    if (skip.length) c.push({ inMailboxOtherThan: skip });
  } else c.push({ inMailbox: S.boxId });
  if (S.search) {
    const q = parseSearch(S.search);
    if (q.text) c.push({ text: q.text });
    for (const k of ['from', 'to', 'subject']) if (q[k]) c.push({ [k]: q[k] });
    if (q.before) c.push({ before: q.before + 'T00:00:00Z' });
    if (q.after) c.push({ after: q.after + 'T00:00:00Z' });
    if (q.attach) c.push({ hasAttachment: true });
  }
  if (S.filter === 'unread') c.push({ notKeyword: '$seen' });
  if (S.filter === 'flagged') c.push({ hasKeyword: '$flagged' });
  if (S.filter === 'attach') c.push({ hasAttachment: true });
  if (S.cat) c.push({ hasKeyword: catKw(S.cat) });
  if (pinnedOnly) c.push({ hasKeyword: PIN });
  return c.length === 0 ? null : c.length === 1 ? c[0] : { operator: 'AND', conditions: c };
}
const SORTS = {
  date: [{ property: 'receivedAt', isAscending: false }],
  from: [{ property: 'from', isAscending: true }, { property: 'receivedAt', isAscending: false }],
  subject: [{ property: 'subject', isAscending: true }, { property: 'receivedAt', isAscending: false }],
  size: [{ property: 'size', isAscending: false }],
};
async function queryRows(filter, position, limit) {
  const threads = prefs.threads === 'on';
  const calls = [
    ['Email/query', { accountId: S.acc, filter, sort: SORTS[prefs.sort] || SORTS.date, collapseThreads: threads, position, limit, calculateTotal: true }, 'q'],
    ['Email/get', { accountId: S.acc, '#ids': ref('q', 'Email/query', '/ids'), properties: LIST_PROPS }, 'e'],
  ];
  if (threads) calls.push(
    ['Thread/get', { accountId: S.acc, '#ids': ref('e', 'Email/get', '/list/*/threadId') }, 't'],
    ['Email/get', { accountId: S.acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: ['threadId', 'mailboxIds', 'keywords'] }, 'm']);
  const r = await jmap(calls);
  const byId = new Map(r.e.list.map((e) => [e.id, e]));
  const members = new Map();
  for (const m of r.m?.list || []) { if (!members.has(m.threadId)) members.set(m.threadId, []); members.get(m.threadId).push(m); }
  const rows = r.q.ids.map((id) => byId.get(id)).filter(Boolean).map((email) => {
    const ms = members.get(email.threadId) || [];
    const self = ms.find((m) => m.id === email.id);
    if (self) { email.keywords = self.keywords; email.mailboxIds = self.mailboxIds; }
    remember(email.from);
    return { id: email.id, email, members: ms.length ? ms : [email] };
  });
  return { rows, total: r.q.total, n: r.q.ids.length };
}
async function loadList({ append = false, silent = false } = {}) {
  if (!S.boxId) return;
  const token = ++S.listToken;
  if (!silent) {
    S.loading = true;
    if (!append) { S.rows = []; S.total = 0; S.pos = 0; }
    renderRows();
  }
  const position = append ? S.pos : 0;
  const limit = silent ? Math.min(300, Math.max(PAGE, S.pos)) : PAGE;
  try {
    // Les messages épinglés restent en tête, comme dans Outlook (seulement quand on trie par date).
    const wantPins = !append && prefs.sort === 'date';
    const [main, pins] = await Promise.all([queryRows(buildFilter(), position, limit), wantPins ? queryRows(buildFilter(true), 0, 30) : null]);
    if (token !== S.listToken) return;
    if (append) {
      const have = new Set(S.rows.map((x) => x.id));
      S.rows = S.rows.concat(main.rows.filter((x) => !have.has(x.id)));
      S.pos += main.n;
    } else {
      const pinned = pins?.rows || [];
      const ids = new Set(pinned.map((x) => x.id));
      for (const x of pinned) x.pinned = true;
      S.rows = [...pinned, ...main.rows.filter((x) => !ids.has(x.id))];
      S.pos = main.n;
    }
    S.total = main.total ?? (main.n >= limit ? S.pos + 1 : S.pos);
    if (append && !main.n) S.total = S.pos;
  } catch (e) {
    if (!silent) fail(e);
    if (token === S.listToken && append) S.total = S.pos;
  } finally {
    if (token === S.listToken) {
      S.loading = false;
      const have = new Set(S.rows.map((x) => x.id));
      for (const id of [...S.sel]) if (!have.has(id)) S.sel.delete(id);
      renderRows();
      if (silent && S.sel.size === 0 && !composer.isOpen()) refreshOpenThread();
      requestAnimationFrame(maybeMore);
    }
  }
}
function maybeMore() {
  if (S.loading || S.pos >= S.total || !els.more.isConnected) return;
  const a = els.more.getBoundingClientRect(), b = els.rows.getBoundingClientRect();
  if (a.top < b.bottom + 400) loadList({ append: true });
}
// Messages d'un fil concernés par une action faite depuis la liste : ceux qui
// partagent un dossier avec la ligne affichée (on ne touche pas aux copies envoyées).
function scope(row) {
  const mb = Object.keys(row.email.mailboxIds);
  const m = row.members.filter((x) => mb.some((id) => x.mailboxIds[id]));
  return m.length ? m : [row.email];
}
const rowUnread = (row) => scope(row).some((m) => !m.keywords.$seen);
const rowFlagged = (row) => scope(row).some((m) => m.keywords.$flagged);
const rowPinned = (row) => scope(row).some((m) => m.keywords[PIN]);
const rowCats = (row) => CATS.filter(([key]) => scope(row).some((m) => m.keywords[catKw(key)]));
const rowById = (id) => S.rows.find((r) => r.id === id);
const targets = () => (S.sel.size ? S.rows.filter((r) => S.sel.has(r.id)) : (rowById(S.openId) ? [rowById(S.openId)] : (S.thread ? [S.thread.row] : [])));
const outgoing = () => ['sent', 'drafts'].includes(S.boxes.get(S.boxId)?.role) && !S.searchAll;

function renderListHead() {
  const title = S.search ? t('Résultats pour « {0} »', S.search) : boxName(S.boxes.get(S.boxId));
  const all = S.rows.length > 0 && S.sel.size === S.rows.length;
  const chip = (key, label) => h('button.chipbtn', { type: 'button', 'aria-pressed': String(S.filter === key), onclick: () => { S.filter = key; S.sel.clear(); loadList(); } }, label);
  els.listHead.replaceChildren(
    h('div.lh-top',
      h('input.check', { type: 'checkbox', checked: all, indeterminate: S.sel.size > 0 && !all, 'aria-label': t('Tout sélectionner'), title: t('Tout sélectionner'),
        onchange: (e) => { S.sel = new Set(e.target.checked ? S.rows.map((r) => r.id) : []); afterSelect(); } }),
      h('h1', { id: 'liste', tabIndex: -1 }, title),
      S.total > 0 && h('span.lh-count', String(S.total)),
      ibtn('sort', t('Trier et filtrer'), (e) => sortMenu(e.currentTarget), { class: 'lh-sort' })),
    h('div.chips', { role: 'group', 'aria-label': t('Filtrer') },
      chip('all', t('Tous')), chip('unread', t('Non lus')), chip('flagged', t('Avec indicateur')), chip('attach', t('Pièces jointes')),
      S.cat && h('button.chipbtn', { type: 'button', 'aria-pressed': 'true', title: t('Retirer ce filtre'), onclick: () => { S.cat = null; loadList(); } },
        h('i.dot', { style: `--c:${catColor(S.cat)}` }), catName(S.cat), ' ×'),
      S.search && h('button.chipbtn.scope', { type: 'button', 'aria-pressed': String(S.searchAll), onclick: () => { S.searchAll = !S.searchAll; renderNav(); loadList(); } }, t('Tous les dossiers'))));
}
function sortMenu(anchor) {
  const pick = (key) => () => { prefs.sort = key; savePrefs(); els.rows.scrollTop = 0; loadList(); };
  menu(anchor, [
    { label: t('Trier par'), disabled: true },
    { label: t('Date'), checked: prefs.sort === 'date', fn: pick('date') },
    { label: t('Expéditeur'), checked: prefs.sort === 'from', fn: pick('from') },
    { label: t('Objet'), checked: prefs.sort === 'subject', fn: pick('subject') },
    { label: t('Taille'), checked: prefs.sort === 'size', fn: pick('size') },
    '-',
    { label: t('Regrouper par conversation'), checked: prefs.threads === 'on', fn: () => { prefs.threads = prefs.threads === 'on' ? 'off' : 'on'; savePrefs(); closeReader(); loadList(); } },
    '-',
    { label: t('Filtrer par catégorie'), disabled: true },
    ...CATS.map(([key]) => ({ label: catName(key), checked: S.cat === key, fn: () => { S.cat = S.cat === key ? null : key; loadList(); } })),
  ]);
}
function renderRows() {
  const kids = [];
  let group = null;
  for (const row of S.rows) {
    const g = row.pinned ? t('Épinglés') : prefs.sort === 'date' ? dateGroup(row.email.receivedAt) : '';
    if (g && g !== group) { group = g; kids.push(h('div.group', { role: 'presentation' }, g)); }
    kids.push(rowEl(row));
  }
  if (S.loading && !S.rows.length) for (let i = 0; i < 8; i++) kids.push(h('div.row.skel', { 'aria-hidden': 'true' }, h('span.avatar'), h('div.row-main', h('i'), h('i'), h('i'))));
  else if (!S.rows.length) kids.push(h('div.empty', icon(S.search ? 'search' : 'mailOpen', 44), h('p', S.search ? t('Aucun résultat') : S.filter !== 'all' || S.cat ? t('Rien ne correspond à ce filtre') : t('Ce dossier est vide'))));
  if (S.pos < S.total) kids.push(els.more);
  els.rows.replaceChildren(...kids);
  els.rows.setAttribute('aria-busy', String(S.loading));
  renderListHead();
  renderCmd();
}
function rowEl(row) {
  const e = row.email;
  const unread = rowUnread(row), flagged = rowFlagged(row);
  const checked = S.sel.has(row.id), open = S.openId === row.id && !S.sel.size;
  const person = outgoing() ? (e.to || []) : (e.from || []);
  const name = person.map(who).join(', ') || (outgoing() ? t('(aucun destinataire)') : t('(expéditeur inconnu)'));
  const draft = !!e.keywords.$draft;
  const pinned = rowPinned(row), cats = rowCats(row);
  const quick = (ic, label, fn) => ibtn(ic, label, (ev) => { ev.stopPropagation(); fn(); }, { tabIndex: -1 });
  const QUICK = {
    archive: () => quick('archive', t('Archiver'), () => archiveRows([row])),
    trash: () => quick('trash', t('Supprimer'), () => deleteRows([row])),
    read: () => quick(unread ? 'mailOpen' : 'mail', unread ? t('Marquer comme lu') : t('Marquer comme non lu'), () => setKeyword(scope(row), '$seen', unread)),
    flag: () => quick('flag', flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), () => setKeyword(flagged ? scope(row) : [row.email], '$flagged', !flagged)),
    pin: () => quick('pin', pinned ? t('Désépingler') : t('Épingler'), () => togglePin([row])),
    junk: () => (isJunk(row) ? quick('inbox', t('Non indésirable'), () => notJunk([row])) : quick('junk', t('Indésirable'), () => role('junk') && moveRows([row], role('junk').id))),
  };
  const el = h('div.row', {
    role: 'listitem', tabIndex: open || (!S.openId && row === S.rows[0]) ? 0 : -1, 'aria-current': open ? 'true' : null, 'data-id': row.id, draggable: canHover.matches,
    class: [unread && 'is-unread', checked && 'is-checked', open && 'is-open', pinned && 'is-pinned'].filter(Boolean).join(' '),
    onclick: (ev) => { if (el.dataset.held) { delete el.dataset.held; return; } onRowClick(ev, row); },
    onkeydown: (ev) => { if (ev.target === el && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.key === ' ' ? toggleSel(row) : openRow(row); } },
    oncontextmenu: (ev) => { ev.preventDefault(); rowMenu({ x: ev.clientX, y: ev.clientY }, S.sel.has(row.id) ? targets() : [row]); },
    ondragstart: (ev) => {
      S.dragging = S.sel.has(row.id) ? targets() : [row];
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', e.subject || '');
      document.body.classList.add('dragging');
    },
    ondragend: () => { S.dragging = null; document.body.classList.remove('dragging'); },
  },
  h('div.row-lead',
    avatar(person[0]),
    h('input.check.row-check', { type: 'checkbox', checked, tabIndex: -1, 'aria-label': t('Sélectionner'), onclick: (ev) => ev.stopPropagation(), onchange: () => toggleSel(row) })),
  h('div.row-main',
    h('div.row-l1',
      h('span.row-from', draft && h('span.draft-tag', t('Brouillon')), name),
      row.members.length > 1 && h('span.pill', { title: t('{0} messages dans la conversation', row.members.length) }, String(row.members.length)),
      h('span.row-icons',
        e.keywords.$answered && h('span', { title: t('Vous avez répondu') }, icon('reply', 14)),
        e.hasAttachment && h('span', { title: t('Pièce jointe') }, icon('clip', 14)),
        pinned && h('span.pinned', { title: t('Épinglé') }, icon('pin', 14)),
        flagged && h('span.flagged', { title: t('Avec indicateur') }, icon('flag', 14))),
      h('time.row-date', { datetime: e.receivedAt, title: fullDate(e.receivedAt) }, shortDate(e.receivedAt))),
    h('div.row-subj', h('span', e.subject || t('(sans objet)')), cats.map(([key]) => h('span.cat', { style: `--c:${catColor(key)}` }, catName(key))),
      snoozedUntil(e) && h('span.cat.snooze', { title: t('Reviendra dans la boîte de réception') }, icon('clock', 12), new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(snoozedUntil(e))))),
    h('div.row-prev', e.preview || ' ')),
  h('div.row-actions', prefs.quick.filter((k) => QUICK[k]).map((k) => QUICK[k]())));
  attachSwipe(el, row);
  return el;
}
function onRowClick(ev, row) {
  if (ev.shiftKey && S.anchor && rowById(S.anchor)) {
    const a = S.rows.findIndex((r) => r.id === S.anchor), b = S.rows.indexOf(row);
    S.sel = new Set(S.rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.id));
    getSelection()?.removeAllRanges();
    return afterSelect();
  }
  if (ev.metaKey || ev.ctrlKey) return toggleSel(row);
  S.anchor = row.id;
  openRow(row);
}
function toggleSel(row) {
  if (!S.sel.size && S.openId && S.openId !== row.id && rowById(S.openId)) S.sel.add(S.openId);
  if (S.sel.has(row.id)) S.sel.delete(row.id); else S.sel.add(row.id);
  S.anchor = row.id;
  afterSelect();
}
function afterSelect() { renderRows(); renderReader(); }
function step(delta) {
  if (!S.rows.length) return;
  const i = S.rows.findIndex((r) => r.id === S.openId);
  const next = S.rows[Math.max(0, Math.min(S.rows.length - 1, i < 0 ? 0 : i + delta))];
  if (!next || next.id === S.openId) return;
  S.anchor = next.id;
  openRow(next).then(() => {
    const el = els.rows.querySelector('.row.is-open');
    el?.scrollIntoView({ block: 'nearest' });
    if (!mobile.matches) el?.focus({ preventScroll: true });
  });
}

// ---------- barre de commandes ----------
function cmdBtn(ic, label, fn, { disabled = false, hint = '', title = label, pressed = null } = {}) {
  return h('button.cmd', { type: 'button', disabled, 'data-k': ic, title: hint ? `${title} (${hint})` : title, 'aria-label': title, 'aria-pressed': pressed == null ? null : String(pressed), onclick: fn }, icon(ic), h('span', label));
}
function renderCmd() {
  const tg = targets();
  document.body.classList.toggle('has-sel', S.sel.size > 0);
  document.body.classList.toggle('composing', !!composer?.isOpen());
  const none = !tg.length || composer?.isOpen() && !S.sel.size;
  const single = !S.sel.size && !!S.thread && !composer?.isOpen();
  const unread = tg.some(rowUnread), flagged = tg.length > 0 && tg.every(rowFlagged);
  const inJunk = tg.length ? tg.every(isJunk) : S.boxes.get(S.boxId)?.role === 'junk';
  els.cmd.replaceChildren(
    cmdBtn('trash', t('Supprimer'), () => deleteRows(targets()), { disabled: none, hint: 'Suppr' }),
    cmdBtn('archive', t('Archiver'), () => archiveRows(targets()), { disabled: none || !role('archive') || S.boxId === role('archive')?.id, hint: 'E' }),
    cmdBtn('move', t('Déplacer'), (e) => moveMenu(e.currentTarget), { disabled: none, hint: 'V' }),
    inJunk ? cmdBtn('inbox', t('Non indésirable'), () => notJunk(targets()), { disabled: none || !role('inbox') })
      : cmdBtn('junk', t('Indésirable'), () => moveRows(targets(), role('junk').id), { disabled: none || !role('junk') }),
    h('span.cmd-sep'),
    cmdBtn(unread ? 'mailOpen' : 'mail', unread ? t('Lu') : t('Non lu'), () => toggleRead(), { disabled: none, hint: 'U', title: unread ? t('Marquer comme lu') : t('Marquer comme non lu') }),
    cmdBtn('flag', t('Indicateur'), () => toggleFlag(), { disabled: none, hint: 'S', pressed: flagged, title: flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur') }),
    cmdBtn('pin', t('Épingler'), () => togglePin(targets()), { disabled: none, pressed: tg.length > 0 && tg.every(rowPinned), title: tg.length && tg.every(rowPinned) ? t('Désépingler') : t('Épingler') }),
    cmdBtn('tag', t('Catégoriser'), (e) => catMenu(e.currentTarget, targets().flatMap(scope)), { disabled: none }),
    h('span.cmd-sep'),
    cmdBtn('reply', t('Répondre'), () => compose('reply'), { disabled: !single, hint: 'R' }),
    cmdBtn('replyAll', t('Répondre à tous'), () => compose('replyAll'), { disabled: !single, hint: 'A' }),
    cmdBtn('forward', t('Transférer'), () => compose('forward'), { disabled: !single, hint: 'F' }));
}
function toggleRead(tg = targets()) { const unread = tg.some(rowUnread); setKeyword(tg.flatMap(scope), '$seen', unread); }
function toggleFlag(tg = targets()) {
  const on = !(tg.length && tg.every(rowFlagged));
  setKeyword(on ? tg.map((r) => r.email) : tg.flatMap(scope), '$flagged', on);
}
function moveMenu(anchor, onPick = (id) => moveRows(targets(), id)) {
  menu(anchor, flatBoxes().filter(({ box }) => box.role !== 'drafts').map(({ box, depth }) => ({
    label: boxName(box), icon: ROLE_ICON[box.role] || 'folder', depth, disabled: box.id === S.boxId && !S.searchAll, fn: () => onPick(box.id) })));
}
function togglePin(rows) {
  if (!rows.length) return;
  const on = !rows.every(rowPinned);
  setKeyword(on ? rows.map((r) => r.email) : rows.flatMap(scope), PIN, on).then(() => sync());
}
function catMenu(anchor, emails) {
  if (!emails.length) return;
  menu(anchor, CATS.map(([key]) => {
    const on = emails.some((m) => m.keywords[catKw(key)]);
    return { label: catName(key), checked: on, fn: () => setKeyword(emails, catKw(key), !on) };
  }));
}
// Balayage sur écran tactile : vers la droite on archive, vers la gauche on supprime.
function attachSwipe(el, row) {
  let x0 = null, y0 = 0, dx = 0, active = false, hold = 0;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; active = false;
    // Appui long : le menu du message (iOS n'envoie pas de clic droit).
    clearTimeout(hold);
    hold = setTimeout(() => { if (x0 == null || active) return; el.dataset.held = '1'; navigator.vibrate?.(8); rowMenu({ x: x0, y: y0 }, S.sel.has(row.id) ? targets() : [row]); }, 520);
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (x0 == null) return;
    dx = e.touches[0].clientX - x0;
    const dy = e.touches[0].clientY - y0;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(hold);
    if (!active && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5) active = true;
    if (!active) return;
    el.style.transform = `translateX(${dx}px)`;
    el.classList.toggle('swipe-right', dx > 0);
    el.classList.toggle('swipe-left', dx < 0);
  }, { passive: true });
  const end = () => {
    clearTimeout(hold);
    if (x0 == null) return;
    const go = active && Math.abs(dx) > Math.min(140, el.offsetWidth * 0.35);
    el.style.transform = ''; el.classList.remove('swipe-right', 'swipe-left');
    x0 = null;
    if (go) { if (dx > 0 && role('archive')) archiveRows([row]); else if (dx < 0) deleteRows([row]); }
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}
function rowMenu(anchor, tg) {
  if (!tg.length) return;
  const unread = tg.some(rowUnread), flagged = tg.every(rowFlagged);
  menu(anchor, [
    tg.length === 1 && !tg[0].email.keywords.$draft && { label: t('Répondre'), icon: 'reply', fn: () => openRow(tg[0]).then(() => compose('reply')) },
    tg.length === 1 && !tg[0].email.keywords.$draft && { label: t('Transférer'), icon: 'forward', fn: () => openRow(tg[0]).then(() => compose('forward')) },
    tg.length === 1 && '-',
    { label: unread ? t('Marquer comme lu') : t('Marquer comme non lu'), icon: unread ? 'mailOpen' : 'mail', fn: () => toggleRead(tg) },
    { label: flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), icon: 'flag', fn: () => toggleFlag(tg) },
    { label: tg.every(rowPinned) ? t('Désépingler') : t('Épingler'), icon: 'pin', fn: () => togglePin(tg) },
    { label: t('Catégoriser'), icon: 'tag', fn: () => catMenu(anchor, tg.flatMap(scope)) },
    role('inbox') && { label: t('Reporter…'), icon: 'clock', fn: () => snoozeMenu(anchor, tg) },
    '-',
    role('archive') && { label: t('Archiver'), icon: 'archive', fn: () => archiveRows(tg) },
    { label: t('Déplacer vers…'), icon: 'move', fn: () => moveMenu(anchor, (id) => moveRows(tg, id)) },
    tg.every(isJunk) ? role('inbox') && { label: t('Non indésirable'), icon: 'inbox', fn: () => notJunk(tg) }
      : role('junk') && { label: t('Indésirable'), icon: 'junk', fn: () => moveRows(tg, role('junk').id) },
    { label: t('Supprimer'), icon: 'trash', danger: true, fn: () => deleteRows(tg) },
  ]);
}

// ---------- actions ----------
function localKeyword(ids, kw, on) {
  const set = new Set(ids);
  const apply = (m) => { if (set.has(m.id)) { if (on) m.keywords[kw] = true; else delete m.keywords[kw]; } };
  for (const r of S.rows) { r.members.forEach(apply); apply(r.email); }
  S.thread?.emails.forEach(apply);
}
async function setKeyword(emails, kw, on, { quiet = false } = {}) {
  const ids = [...new Set(emails.map((e) => e.id))];
  if (!ids.length) return;
  localKeyword(ids, kw, on);
  renderRows();
  if (!quiet && S.thread && !composer.isOpen() && !S.sel.size) renderThread();
  try {
    await jmap([['Email/set', { accountId: S.acc, update: Object.fromEntries(ids.map((id) => [id, { [`keywords/${kw}`]: on ? true : null }])) }, 's']]);
    refreshBoxes();
  } catch (e) { fail(e); sync(); }
}
function dropRows(rows) {
  const ids = new Set(rows.map((r) => r.id));
  const wasOpen = ids.has(S.openId);
  const idx = S.rows.findIndex((r) => r.id === S.openId);
  S.rows = S.rows.filter((r) => !ids.has(r.id));
  S.pos = Math.max(0, S.pos - ids.size);
  S.total = Math.max(S.pos, S.total - ids.size);
  S.sel.clear();
  if (wasOpen || !rowById(S.openId)) {
    const at = prefs.afterDelete === 'prev' ? Math.max(0, idx - 1) : Math.min(idx, S.rows.length - 1);
    const next = wasOpen && !onePane() && prefs.afterDelete !== 'list' ? S.rows[at] : null;
    if (!composer.isOpen()) { S.openId = null; S.thread = null; }
    renderRows();
    if (next && !composer.isOpen()) openRow(next); else renderReader();
  } else { renderRows(); renderReader(); }
  requestAnimationFrame(maybeMore);
}
async function moveRows(rows, destId) {
  rows = rows.filter((r) => !r.email.mailboxIds[destId] || Object.keys(r.email.mailboxIds).length > 1);
  if (!rows.length || !destId) return;
  const emails = rows.flatMap(scope);
  const before = Object.fromEntries(emails.map((m) => [m.id, { mailboxIds: { ...m.mailboxIds } }]));
  dropRows(rows);
  try {
    await jmap([['Email/set', { accountId: S.acc, update: Object.fromEntries(emails.map((m) => [m.id, { mailboxIds: { [destId]: true }, ...junkPatch(m, destId) }])) }, 's']]);
    refreshBoxes();
    const label = rows.length > 1 ? t('{0} conversations déplacées vers « {1} »', rows.length, boxName(S.boxes.get(destId))) : t('Déplacé vers « {0} »', boxName(S.boxes.get(destId)));
    toast(label, { action: { label: undoLabel(), fn: async () => {
      try { await jmap([['Email/set', { accountId: S.acc, update: before }, 's']]); } catch (e) { fail(e); }
      sync();
    } } });
  } catch (e) { fail(e); sync(); }
}
// Classer ou déclasser comme indésirable : en plus du déplacement, on pose les mots-clés
// standard ($junk / $notjunk) dont le filtre antipourriel du serveur se sert pour apprendre.
const isJunk = (x) => { const j = role('junk')?.id; return !!j && !!(x.email || x).mailboxIds[j]; };
function junkPatch(m, destId) {
  const j = role('junk')?.id;
  if (!j) return {};
  if (destId === j) return { 'keywords/$junk': true, 'keywords/$notjunk': null };
  return m.mailboxIds[j] ? { 'keywords/$junk': null, 'keywords/$notjunk': true } : {};
}
const notJunk = (rows) => { const inbox = role('inbox'); if (inbox) moveRows(rows, inbox.id); };
const archiveRows = (rows) => { const a = role('archive'); if (a) moveRows(rows, a.id); };
async function deleteRows(rows) {
  if (!rows.length) return;
  const trash = role('trash');
  const emails = rows.flatMap(scope);
  if (trash && !emails.every((m) => m.mailboxIds[trash.id])) return moveRows(rows, trash.id);
  const n = rows.length;
  if (!(await confirmDialog(n > 1 ? t('Supprimer définitivement {0} conversations ?', n) : t('Supprimer définitivement ?'), t('Cette action est irréversible.'), t('Supprimer')))) return;
  dropRows(rows);
  try { await jmap([['Email/set', { accountId: S.acc, destroy: emails.map((m) => m.id) }, 's']]); refreshBoxes(); } catch (e) { fail(e); sync(); }
}

// ---------- report d'un message ----------
// Le message quitte la boîte de réception pour un dossier « Reportés », avec l'heure de son retour notée
// dans un mot-clé. Il revient à l'heure dite si Harfang est ouvert ou si le compte est « à l'écoute » ;
// sinon, à la prochaine ouverture.
const SNOOZE = 'harfang-snooze-';
const snoozeBox = () => [...S.boxes.values()].find((b) => !b.role && !b.parentId && /^(reportés|snoozed)$/i.test(b.name));
const snoozedUntil = (e) => { const k = Object.keys(e.keywords || {}).find((x) => x.startsWith(SNOOZE)); return k ? Number(k.slice(SNOOZE.length)) * 1000 : 0; };
async function snoozeRows(rows, date) {
  if (!rows.length || !(date > Date.now())) return;
  try {
    let box = snoozeBox();
    if (!box) {
      await jmap([['Mailbox/set', { accountId: S.acc, create: { n: { name: lang() === 'fr' ? 'Reportés' : 'Snoozed', parentId: null } } }, 's']]);
      await loadBoxes(); box = snoozeBox();
    }
    const kw = SNOOZE + Math.floor(date.getTime() / 1000);
    const emails = rows.flatMap(scope);
    dropRows(rows);
    await jmap([['Email/set', { accountId: S.acc, update: Object.fromEntries(emails.map((m) => [m.id, { mailboxIds: { [box.id]: true }, ['keywords/' + kw]: true }])) }, 's']]);
    refreshBoxes();
    toast(t('Reporté : de retour {0}', fullDate(date.toISOString())));
  } catch (e) { fail(e); sync(); }
}
function snoozeMenu(anchor, rows) {
  const at = (d, hh) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(hh, 0, 0, 0); return x; };
  const monday = ((8 - new Date().getDay()) % 7) || 7, evening = at(0, 18);
  menu(anchor, [
    { label: t('Dans trois heures'), fn: () => snoozeRows(rows, new Date(Date.now() + 3 * 3600e3)) },
    evening > Date.now() + 3600e3 && { label: t('Ce soir, 18 h'), fn: () => snoozeRows(rows, evening) },
    { label: t('Demain matin, 8 h'), fn: () => snoozeRows(rows, at(1, 8)) },
    monday > 1 && { label: t('Lundi matin, 8 h'), fn: () => snoozeRows(rows, at(monday, 8)) },
    '-',
    { label: t('Choisir la date et l’heure…'), fn: async () => {
      const input = h('input.field', { type: 'datetime-local', required: true });
      if (await dialog({ title: t('Reporter'), ok: t('Reporter'), body: h('label.stack', h('span', t('Date et heure du retour')), input) }) && input.value) snoozeRows(rows, new Date(input.value));
    } },
  ].filter(Boolean));
}
// Remet dans la boîte de réception, non lus, les messages dont l'heure est arrivée.
let wokeAt = 0;
async function wakeSnoozed() {
  const box = snoozeBox(), inbox = role('inbox');
  if (!box || !inbox || !box.totalEmails || Date.now() - wokeAt < 45000) return;
  wokeAt = Date.now();
  try {
    const r = await jmap([['Email/query', { accountId: S.acc, filter: { inMailbox: box.id }, limit: 200 }, 'q'], ['Email/get', { accountId: S.acc, '#ids': ref('q', 'Email/query', '/ids'), properties: ['keywords', 'subject'] }, 'e']]);
    const due = r.e.list.filter((e) => { const u = snoozedUntil(e); return u && u <= Date.now(); });
    if (!due.length) return;
    await jmap([['Email/set', { accountId: S.acc, update: Object.fromEntries(due.map((e) => [e.id, { mailboxIds: { [inbox.id]: true }, 'keywords/$seen': null, ['keywords/' + Object.keys(e.keywords).find((k) => k.startsWith(SNOOZE))]: null }])) }, 's']]);
    toast(due.length > 1 ? t('{0} messages reportés sont de retour dans la boîte de réception', due.length) : t('De retour : {0}', due[0].subject || t('(sans objet)')), { timeout: 10000 });
    syncSoon();
  } catch { /* on réessaiera à la prochaine actualisation */ }
}

// ---------- envois programmés ----------
async function scheduledDialog() {
  const box = h('div.acct-list', h('p.muted', t('Chargement…')));
  const load = async () => {
    try {
      const r = await jmap([['EmailSubmission/query', { accountId: S.acc, filter: { undoStatus: 'pending' } }, 'q'],
        ['EmailSubmission/get', { accountId: S.acc, '#ids': ref('q', 'EmailSubmission/query', '/ids'), properties: ['emailId', 'sendAt', 'undoStatus'] }, 's'],
        ['Email/get', { accountId: S.acc, '#ids': ref('s', 'EmailSubmission/get', '/list/*/emailId'), properties: ['subject', 'to'] }, 'e']]);
      const mail = new Map(r.e.list.map((e) => [e.id, e]));
      const rows = r.s.list.filter((x) => x.undoStatus === 'pending').sort((a, b) => (a.sendAt < b.sendAt ? -1 : 1));
      box.replaceChildren(...(rows.length ? rows.map((x) => h('div.acct-row', h('span.acct-row-text', h('b', mail.get(x.emailId)?.subject || t('(sans objet)')),
        h('small', `${t('Partira {0}', fullDate(x.sendAt))} · ${(mail.get(x.emailId)?.to || []).map(who).join(', ')}`)),
        h('button.btn', { type: 'button', onclick: async () => {
          try {
            await jmap([['EmailSubmission/set', { accountId: S.acc, update: { [x.id]: { undoStatus: 'canceled' } } }, 'c']]);
            // Le message redevient un brouillon, pour être corrigé ou renvoyé.
            const drafts = role('drafts');
            if (drafts && mail.get(x.emailId)) await jmap([['Email/set', { accountId: S.acc, update: { [x.emailId]: { mailboxIds: { [drafts.id]: true }, 'keywords/$draft': true } } }, 'd']]).catch(() => {});
            toast(t('Envoi annulé : le message est dans les brouillons')); load(); syncSoon();
          } catch (e) { fail(e); }
        } }, t('Annuler l’envoi')))) : [h('p.muted', t('Aucun envoi programmé.'))]));
    } catch (e) { box.replaceChildren(h('p.form-error', t(e.message))); }
  };
  load();
  await dialog({ title: t('Envois programmés'), ok: t('Fermer'), cancel: null, body: box });
}

// ---------- lecture ----------
async function openRow(row) {
  if (composer.isOpen()) await composer.close();
  S.openId = row.id; S.sel.clear();
  const token = ++S.readToken;
  renderRows();
  document.body.classList.add('reading');
  if (!S.thread || S.thread.row.id !== row.id) {
    S.thread = null;
    els.reader.replaceChildren(h('div.rd-skel', { 'aria-busy': 'true' }, h('i'), h('i'), h('i'), h('i')));
  }
  try {
    if (row.email.keywords.$draft) {
      const r = await jmap([['Email/get', { accountId: S.acc, ids: [row.id], properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
      if (token !== S.readToken) return;
      if (!r.e.list[0]) throw new Error('Message introuvable');
      return composer.open({ mode: 'draft', email: r.e.list[0] });
    }
    const emails = await fetchThread(row);
    if (token !== S.readToken) return;
    const keep = S.thread?.row.id === row.id ? S.thread.expanded : null;
    const last = newest(emails);
    S.thread = { row, emails, key: memberKey(row), expanded: keep || new Set(emails.filter((e) => e === last || !e.keywords.$seen).map((e) => e.id)) };
    renderReader();
    const unseen = emails.filter((e) => !e.keywords.$seen);
    const mark = () => { if (token === S.readToken && unseen.length) setKeyword(unseen, '$seen', true, { quiet: true }); };
    if (prefs.markRead === 'now') mark(); else if (prefs.markRead === 'delay') setTimeout(mark, 3000);
  } catch (e) {
    if (token !== S.readToken) return;
    fail(e);
    S.openId = null; S.thread = null; renderRows(); renderReader();
  }
}
const newest = (emails) => (prefs.convOrder === 'oldest' ? emails[emails.length - 1] : emails[0]);
async function fetchThread(row) {
  const run = (properties) => {
    const body = { properties, fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 };
    return prefs.threads === 'on' ? jmap([
      ['Thread/get', { accountId: S.acc, ids: [row.email.threadId] }, 't'],
      ['Email/get', { accountId: S.acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), ...body }, 'e'],
    ]) : jmap([['Email/get', { accountId: S.acc, ids: [row.id], ...body }, 'e']]);
  };
  // L'en-tête de désabonnement est un plus : si le serveur le refuse, on lit le message sans lui.
  let r;
  try { r = await run(S.headersOk ? [...FULL_PROPS, UNSUB] : FULL_PROPS); }
  catch (err) { if (!S.headersOk || err.auth) throw err; S.headersOk = false; r = await run(FULL_PROPS); }
  const trash = role('trash');
  const inTrash = trash && row.email.mailboxIds[trash.id];
  // Si la conversation n'est plus connue du serveur (index reconstruit), on lit au moins le message demandé.
  if (!r.e.list.length && prefs.threads === 'on') r = await jmap([['Email/get', { accountId: S.acc, ids: [row.id], properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 }, 'e']]);
  let emails = r.e.list.filter((e) => !e.keywords.$draft && (inTrash || !trash || !e.mailboxIds[trash.id] || e.id === row.id));
  if (!emails.length) emails = r.e.list;
  if (!emails.length) throw new Error('Message introuvable');
  emails.sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1) * (prefs.convOrder === 'oldest' ? -1 : 1));
  for (const e of emails) { remember(e.from); remember(e.to); remember(e.cc); }
  return emails;
}
const memberKey = (row) => row.members.map((m) => m.id).sort().join();
function refreshOpenThread() {
  const row = rowById(S.openId);
  if (!row || !S.thread || S.thread.row.id !== row.id) return;
  S.thread.row = row;
  if (memberKey(row) !== S.thread.key) openRow(row);
}
function closeReader() {
  S.openId = null; S.thread = null; S.readToken++;
  renderRows(); renderReader();
}
function renderReader() {
  document.body.classList.toggle('reading', composer.isOpen() || !!S.thread || (!!S.openId && !S.sel.size));
  if (composer.isOpen()) return;
  if (S.sel.size) {
    const n = S.sel.size;
    return els.reader.replaceChildren(h('div.empty',
      icon('mail', 52), h('p.big', n > 1 ? t('{0} conversations sélectionnées', n) : t('1 conversation sélectionnée')),
      h('div.empty-actions',
        h('button.btn', { type: 'button', onclick: () => deleteRows(targets()) }, icon('trash', 16), t('Supprimer')),
        h('button.btn', { type: 'button', onclick: (e) => moveMenu(e.currentTarget) }, icon('move', 16), t('Déplacer')),
        h('button.btn', { type: 'button', onclick: () => toggleRead() }, icon('mailOpen', 16), t('Lu / non lu')),
        h('button.btn', { type: 'button', onclick: () => { S.sel.clear(); afterSelect(); } }, t('Annuler la sélection')))));
  }
  if (S.thread) return renderThread();
  if (S.openId) return;
  els.reader.replaceChildren(h('div.empty', h('img.logo', { src: LOGO, alt: '' }), h('p.big', t('Sélectionnez un élément à lire')), h('p', t('Rien n’est sélectionné'))));
}
function renderThread() {
  const { emails, row } = S.thread;
  const flagged = emails.some((e) => e.keywords.$flagged);
  const scroller = els.reader.querySelector('.rd-scroll');
  const top = scroller?.dataset.row === row.id ? scroller.scrollTop : 0;
  const next = h('div.rd-scroll', { 'data-row': row.id }, emails.map(msgCard));
  els.reader.replaceChildren(
    h('div.rd-head',
      ibtn('back', t('Retour à la liste'), closeReader, { class: 'only-mobile' }),
      h('h2', newest(emails).subject || t('(sans objet)')),
      CATS.filter(([key]) => emails.some((m) => m.keywords[catKw(key)])).map(([key]) => h('span.cat', { style: `--c:${catColor(key)}` }, catName(key))),
      emails.length > 1 && h('span.pill', { title: t('{0} messages dans la conversation', emails.length) }, String(emails.length)),
      ibtn('flag', flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), () => setKeyword(flagged ? emails : [emails[0]], '$flagged', !flagged), { class: flagged ? 'flagged' : '', 'aria-pressed': String(flagged) })),
    next);
  next.scrollTop = top;
}
function recipients(e) {
  const part = (label, l) => (l?.length ? `${label} ${l.map(who).join(', ')}` : '');
  return [part(t('À :'), e.to), part(t('Cc :'), e.cc), part(t('Cci :'), e.bcc)].filter(Boolean).join(' · ');
}
function msgCard(e) {
  const multi = S.thread.emails.length > 1;
  const open = S.thread.expanded.has(e.id);
  const from = e.from?.[0];
  const toggle = (ev) => {
    if (!multi || ev.target.closest('button, a')) return;
    if (open) S.thread.expanded.delete(e.id); else S.thread.expanded.add(e.id);
    renderThread();
  };
  const head = h('header.msg-head', { onclick: toggle, class: multi ? 'is-toggle' : '' },
    avatar(from, 'lg'),
    h('div.msg-who',
      h('div.msg-from', h('strong', who(from) || t('(expéditeur inconnu)')), open && from?.name && h('span.muted', `<${from.email}>`)),
      open ? h('div.msg-to', recipients(e), e[UNSUB]?.length > 0 && h('button.linkbtn.unsub', { type: 'button', onclick: () => unsubscribe(e) }, t('Se désabonner')))
        : h('div.msg-prev', e.preview || '')),
    h('div.msg-meta',
      h('time', { datetime: e.receivedAt, title: fullDate(e.receivedAt) }, open ? fullDate(e.receivedAt) : shortDate(e.receivedAt)),
      open && h('div.msg-actions',
        ibtn('reply', t('Répondre'), () => compose('reply', e)),
        ibtn('replyAll', t('Répondre à tous'), () => compose('replyAll', e)),
        ibtn('forward', t('Transférer'), () => compose('forward', e)),
        ibtn('more', t('Autres actions'), (ev) => msgMenu(e, ev.currentTarget, card)))));
  const card = h('article.msg', { class: open ? 'is-open' : '', 'data-id': e.id }, head);
  if (!open) return card;
  const body = bodyOf(e);
  const showImages = prefs.images === 'always' || S.imagesOk.has(e.id) || isSafe(from?.email);
  if (body.hasRemote && !showImages) {
    card.append(h('div.banner', icon('image', 16), h('span', t('Les images externes sont bloquées pour protéger votre vie privée.')),
      h('button.linkbtn', { type: 'button', onclick: () => { S.imagesOk.add(e.id); renderThread(); } }, t('Afficher les images'))));
  }
  if (isJunk(e) && role('inbox')) {
    card.append(h('div.banner.is-junk', icon('junk', 16), h('span', t('Ce message est dans le courrier indésirable.')),
      h('button.linkbtn', { type: 'button', onclick: () => moveOne(e, role('inbox').id) }, t('Ce n’est pas un indésirable'))));
  }
  const ics = (e.attachments || []).find((a) => a.type === 'text/calendar' || /\.ics$/i.test(a.name || ''));
  if (ics) card.append(inviteCard(ics));
  card.append(mailFrame(body, { showImages, dark: isDark(), foldQuotes: prefs.quotes === 'fold', onMailto: (href) => {
    const { ok } = parseAddrs(decodeURIComponent(href.replace(/^mailto:/i, '').split('?')[0]));
    composer.open({ mode: 'new', to: ok });
  } }));
  const atts = (e.attachments || []).filter((a) => !body.used.has(a.blobId));
  if (atts.length) {
    card.append(h('div.atts', { 'aria-label': t('Pièces jointes') }, atts.map((a) => {
      const name = a.name || t('pièce jointe');
      return h('div.att',
        h('a.att-open', { href: blobUrl(a.blobId, name, a.type), target: '_blank', rel: 'noopener', title: t('Ouvrir « {0} »', name),
          onclick: (ev) => { if (canPreview(a) && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); viewAttachment(a); } } },
          icon(a.type?.startsWith('image/') ? 'image' : 'draft', 18), h('span.att-name', name), h('span.muted', fmtSize(a.size || 0))),
        h('a.ibtn', { href: blobUrl(a.blobId, name, a.type, true), download: name, title: t('Télécharger « {0} »', name), 'aria-label': t('Télécharger « {0} »', name) }, icon('download', 16)));
    }), atts.length > 1 && h('button.linkbtn', { type: 'button', onclick: () => downloadAll(atts) }, t('Tout télécharger ({0})', atts.length))));
  }
  return card;
}
function msgMenu(e, anchor, card) {
  const unread = !e.keywords.$seen, flagged = !!e.keywords.$flagged;
  const sender = e.from?.[0]?.email;
  menu(anchor, [
    { label: t('Marquer comme non lu'), icon: 'mail', disabled: unread, fn: async () => { await setKeyword([e], '$seen', false, { quiet: true }); closeReader(); } },
    { label: flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), icon: 'flag', fn: () => setKeyword([e], '$flagged', !flagged) },
    '-',
    { label: t('Déplacer vers…'), icon: 'move', fn: () => moveMenu(anchor, (id) => moveOne(e, id)) },
    isJunk(e) ? role('inbox') && { label: t('Non indésirable'), icon: 'inbox', fn: () => moveOne(e, role('inbox').id) }
      : role('junk') && { label: t('Indésirable'), icon: 'junk', fn: () => moveOne(e, role('junk').id) },
    { label: t('Supprimer ce message'), icon: 'trash', danger: true, fn: () => deleteOne(e) },
    role('junk') && !isJunk(e) && { label: t('Signaler un hameçonnage'), icon: 'hook', danger: true, fn: () => reportPhishing(e) },
    '-',
    { label: t('Catégoriser'), icon: 'tag', fn: () => catMenu(anchor, [e]) },
    sender && rulesAvailable() && (isBlocked(sender) ? null : { label: t('Bloquer {0}', sender), icon: 'junk', fn: () => blockSender(e) }),
    sender && rulesAvailable() && !isSafe(sender) && { label: t('Approuver {0}', sender), icon: 'shield', fn: () => senderRule('safe', sender) },
    sender && rulesAvailable() && { label: t('Créer une règle…'), icon: 'move', fn: () => editRule(settingsCtx(), { id: newId(), name: who(e.from[0]), enabled: true, match: 'all', conds: [{ field: 'from', op: 'is', value: sender }], stop: true }, true) },
    '-',
    { label: t('Imprimer'), icon: 'print', fn: () => card.querySelector('iframe')?.contentWindow?.print() },
    e.blobId && { label: t('Télécharger le message (.eml)'), icon: 'download', fn: () => { h('a', { href: blobUrl(e.blobId, (e.subject || 'message').slice(0, 80) + '.eml', 'message/rfc822', true), download: '' }).click(); } },
  ]);
}
async function senderRule(kind, addr) {
  try {
    if (await addSender(kind, addr)) { toast(kind === 'safe' ? t('{0} est maintenant un expéditeur approuvé', addr) : t('{0} est bloqué', addr)); if (S.thread) renderThread(); return true; }
  } catch (err) { fail(err); }
  return false;
}
async function blockSender(e) {
  const addr = e.from?.[0]?.email;
  if (await senderRule('blocked', addr) && role('junk') && !isJunk(e)) moveOne(e, role('junk').id);
}
async function reportPhishing(e) {
  await setKeyword([e], '$phishing', true, { quiet: true });
  moveOne(e, role('junk').id);
}
// ----- pièces jointes : aperçu sur place, téléchargement groupé -----
const canPreview = (a) => /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|text\/plain)$/.test(a.type || '');
function viewAttachment(a) {
  const name = a.name || t('pièce jointe');
  const url = blobUrl(a.blobId, name, a.type);
  dialog({ title: name, ok: null, cancel: t('Fermer'), wide: true, body: h('div.viewer',
    a.type.startsWith('image/') ? h('img.viewer-img', { src: url, alt: name }) : h('iframe.viewer-frame', { src: url, title: name }),
    h('div', h('a.btn', { href: blobUrl(a.blobId, name, a.type, true), download: name }, icon('download', 16), t('Télécharger')))) });
}
async function downloadAll(atts) {
  for (const a of atts) {
    const name = a.name || 'fichier';
    const link = h('a', { href: blobUrl(a.blobId, name, a.type, true), download: name, hidden: true });
    document.body.append(link); link.click(); link.remove();
    await new Promise((r) => setTimeout(r, 450));
  }
}
// ----- invitation de calendrier reçue par courriel -----
function inviteCard(att) {
  const box = h('div.invite', icon('calendar', 20), h('span.muted', t('Lecture de l’invitation…')));
  blobText(att.blobId).then((text) => {
    const ev = parseIcs(text);
    if (!ev) return box.remove();
    const day = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const time = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' });
    const lastDay = new Date(ev.endDate.getTime() - (ev.allDay ? 86400e3 : 0));
    const sameDay = day.format(ev.startDate) === day.format(lastDay);
    const when = ev.allDay ? (sameDay ? day.format(ev.startDate) : `${day.format(ev.startDate)} – ${day.format(lastDay)}`)
      : `${day.format(ev.startDate)}, ${time.format(ev.startDate)} – ${sameDay ? time.format(ev.endDate) : `${day.format(ev.endDate)}, ${time.format(ev.endDate)}`}`;
    const cancelled = ev.method === 'CANCEL';
    const add = has(CAP.calendars) && !cancelled && h('button.btn.primary', { type: 'button', onclick: async () => {
      add.disabled = true;
      try {
        const c = await jmap([['Calendar/get', { accountId: S.acc, ids: null }, 'c']], [CAP.calendars]);
        const cal = c.c.list.find((x) => x.isDefault) || c.c.list[0];
        if (!cal) throw new Error('Aucun calendrier sur le serveur');
        await jmap([['CalendarEvent/set', { accountId: S.acc, create: { n: { '@type': 'Event', calendarIds: { [cal.id]: true }, ...(ev.uid ? { uid: ev.uid } : {}), title: ev.title || t('(sans titre)'),
          start: ev.start, timeZone: ev.timeZone, showWithoutTime: ev.allDay, duration: ev.duration, description: ev.description,
          ...(ev.location ? { locations: { l1: { '@type': 'Location', name: ev.location } } } : {}) } } }, 's']], [CAP.calendars]);
        add.replaceWith(h('span.muted', t('Ajouté à votre agenda')));
        toast(t('Événement enregistré'));
      } catch (err) { add.disabled = false; fail(err); }
    } }, icon('plus', 16), h('span', t('Ajouter à l’agenda')));
    box.replaceChildren(icon('calendar', 22), h('div.invite-main',
      h('strong', cancelled ? t('Annulé : {0}', ev.title) : ev.title || t('(sans titre)')), h('span', when),
      ev.location && h('span.muted', ev.location), ev.organizer && h('span.muted', t('Organisé par {0}', ev.organizer.name || ev.organizer.email))), add);
  }).catch(() => box.remove());
  return box;
}
// ----- désabonnement d'une liste de diffusion -----
async function unsubscribe(e) {
  const urls = e[UNSUB] || [];
  const web = urls.find((u) => /^https:/i.test(u)), mail = urls.find((u) => /^mailto:/i.test(u));
  const name = who(e.from?.[0]);
  if (web) {
    if (await confirmDialog(t('Se désabonner de {0} ?', name), t('La page de désabonnement de l’expéditeur s’ouvrira dans un nouvel onglet.'), t('Ouvrir la page'), false)) window.open(web, '_blank', 'noopener,noreferrer');
  } else if (mail) {
    const [addr, query = ''] = mail.replace(/^mailto:/i, '').split('?');
    const subject = new URLSearchParams(query).get('subject') || 'unsubscribe';
    if (await confirmDialog(t('Se désabonner de {0} ?', name), t('Un message de désabonnement sera préparé ; il vous restera à l’envoyer.'), t('Préparer le message'), false))
      composer.open({ mode: 'new', to: [{ name: '', email: decodeURIComponent(addr) }], subject });
  }
}
// Action sur un seul message d'une conversation ouverte.
async function moveOne(e, destId) {
  if (S.thread.emails.length <= 1 && rowById(S.thread.row.id)) return moveRows([S.thread.row], destId);
  try {
    await jmap([['Email/set', { accountId: S.acc, update: { [e.id]: { mailboxIds: { [destId]: true }, ...junkPatch(e, destId) } } }, 's']]);
    afterOne(e);
    toast(t('Déplacé vers « {0} »', boxName(S.boxes.get(destId))));
  } catch (err) { fail(err); }
}
async function deleteOne(e) {
  const trash = role('trash');
  if (S.thread.emails.length <= 1 && rowById(S.thread.row.id)) return deleteRows([S.thread.row]);
  if (trash && !e.mailboxIds[trash.id]) return moveOne(e, trash.id);
  if (!(await confirmDialog(t('Supprimer définitivement ?'), t('Cette action est irréversible.'), t('Supprimer')))) return;
  try { await jmap([['Email/set', { accountId: S.acc, destroy: [e.id] }, 's']]); afterOne(e); } catch (err) { fail(err); }
}
function afterOne(e) {
  S.thread.emails = S.thread.emails.filter((x) => x.id !== e.id);
  if (S.thread.emails.length) { S.thread.expanded.add(newest(S.thread.emails).id); renderThread(); } else closeReader();
  sync();
}
function compose(mode, email) {
  if (S.view !== 'mail') setView('mail');
  if (mode === 'new') return composer.open({ mode });
  if (mode === 'replyDefault') mode = prefs.replyAll === 'on' ? 'replyAll' : 'reply';
  const target = email || (S.thread && newest(S.thread.emails));
  if (target) composer.open({ mode, email: target });
}

// ---------- synchronisation ----------
let syncing = false, syncAgain = false;
async function sync() {
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  const before = role('inbox')?.unreadEmails || 0;
  try {
    await Promise.all([loadBoxes(), loadList({ silent: true })]);
    wakeSnoozed();
    const inbox = role('inbox');
    if (inbox && inbox.unreadEmails > before && document.hidden && prefs.notify && !prefs.pushOn && globalThis.Notification?.permission === 'granted') {
      const first = S.boxId === inbox.id ? S.rows.find(rowUnread) : null;
      new Notification(first ? who(first.email.from?.[0]) : t('Nouveau courriel'), { body: first ? first.email.subject : t('Vous avez {0} messages non lus', inbox.unreadEmails), icon: LOGO, tag: 'harfang' });
    }
  } catch {}
  syncing = false;
  if (syncAgain) { syncAgain = false; sync(); }
}
const syncSoon = debounce(sync, 600);
// Une mise à jour du serveur doit atteindre les pages déjà ouvertes : on compare la version servie
// à celle qui tourne ici, et on recharge dès que cela ne dérange pas.
let updateSeen = false;
async function checkUpdate() {
  try {
    const about = await fetch('/api/about', { cache: 'no-store' }).then((r) => r.json());
    if (!about.build || about.build === S.session.build) return;
    const busy = composer?.isOpen() || document.querySelector('dialog[open], .menu');
    if (!busy) return location.reload();
    if (!updateSeen) { updateSeen = true; toast(t('Une nouvelle version de Harfang est prête.'), { timeout: 600000, action: { label: t('Recharger'), fn: () => location.reload() } }); }
  } catch {}
}
let liveEs = null, liveWired = false, liveTimer = 0;
function connectEvents() {
  let es;
  liveEs?.close();
  const open = () => {
    if (!S.session.push || !S.started) return;
    es = liveEs = new EventSource(mailPath('/events'));
    es.onopen = () => trace.debug('flux en direct : connecté');
    es.addEventListener('state', () => { trace.debug('flux en direct : changement signalé'); syncSoon(); });
    es.onerror = () => { trace.debug('flux en direct : coupé, nouvelle tentative'); if (es.readyState === EventSource.CLOSED) setTimeout(() => { if (liveEs === es) open(); }, 30000); };
  };
  open();
  clearInterval(liveTimer);
  liveTimer = setInterval(() => { if (!document.hidden) { sync(); checkUpdate(); } }, S.session.push ? 5 * 60e3 : 60e3);
  // Les écouteurs de la page ne sont posés qu'une fois, même si on change de compte de courriel.
  if (liveWired) return;
  liveWired = true;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { syncSoon(); checkUpdate(); } });
  addEventListener('focus', checkUpdate);
}

// ---------- paramètres, aide, compte ----------
function applyLayout() {
  applyPrefs();
  // Un filet à la couleur du compte ouvert, pour savoir d'un coup d'œil où l'on est.
  document.documentElement.style.setProperty('--acct', L.on && L.active ? COLORS[L.active.color] || 'transparent' : 'transparent');
  const main = app.querySelector('.main');
  if (main) { main.dataset.pane = prefs.pane; main.style.setProperty('--list-w', prefs.listWidth + 'px'); }
  document.body.dataset.view = S.view;
  document.body.classList.toggle('nav-closed', !prefs.navOpen);
}
// Passe à un autre compte de courriel sans recharger la page : on repart d'un état vierge pour ce compte.
let switching = false;
async function switchAccount(id, then) {
  const acc = L.accounts.find((a) => a.id === id), previous = L.active;
  if (!acc || switching) return;
  if (composer?.isOpen()) await composer.close();
  switching = true;
  try { localStorage.setItem('harfang.account', id); } catch {}
  liveEs?.close();
  L.active = acc; L.allOn = false;
  setAccount(id); scopePrefs(mailPath('/prefs'));
  Object.assign(S, { pos: 0, cat: null, view: 'mail', headersOk: true, identities: [], boxes: new Map(), boxId: null, filter: 'all', search: '', searchAll: false,
    rows: [], total: 0, loading: false, sel: new Set(), openId: null, anchor: null, thread: null, imagesOk: new Set(), dragging: null, started: false });
  S.listToken++; S.readToken++;
  if (els.search) els.search.value = '';
  try {
    S.session = { ...(await api(mailPath('/session'))), vapidKey: L.pushKey };
    await start();
    await then?.();
  } catch (e) {
    switching = false;
    if (e.auth) return;
    // Compte en panne (serveur absent, mot de passe changé) : on le dit sur place, avec de quoi le régler,
    // et on revient au compte d'où l'on venait plutôt que de laisser un écran vide.
    toast(`${acc.title} : ${t(e.message)}`, { error: true, timeout: 12000, action: { label: t('Régler'), fn: () => accountDialog(acc) } });
    if (previous && previous.id !== id) return switchAccount(previous.id);
    location.reload();
  } finally { switching = false; }
}
// Dans un nouveau message : choisir le compte d'où il part. Ce qui est déjà saisi suit.
function fromAccounts(c) {
  if (!L.on || L.accounts.length < 2 || c.mode !== 'new') return null;
  return h('div.comp-row', h('span.comp-label', t('De')),
    h('select.comp-from', { 'aria-label': t('Compte d’envoi'), onchange: async (e) => {
      const id = e.target.value, kept = composer.peek();
      // Les pièces déjà jointes sont rapatriées pour être déposées sur le nouveau compte.
      const files = (await Promise.all((kept.atts || []).map(async (a) => {
        try { const r = await fetch(blobUrl(a.blobId, a.name, a.type, true)); return r.ok ? new File([await r.blob()], a.name, { type: a.type }) : null; } catch { return null; }
      }))).filter(Boolean);
      await composer.abandon();
      switchAccount(id, async () => { await composer.open({ mode: 'new', ...kept }); if (files.length) composer.attach(files); });
    } }, L.accounts.filter((a) => !a.needsPassword).map((a) => h('option', { value: a.id, selected: a.id === L.active.id }, `${a.title} — ${a.email || a.username}`))));
}
// Ouvre un message désigné par son identifiant, qu'il soit ou non dans la liste affichée.
async function openById(id) {
  let row = rowById(id);
  if (!row) {
    try {
      const r = await jmap([['Email/get', { accountId: S.acc, ids: [id], properties: LIST_PROPS }, 'e']]);
      const email = r.e.list[0];
      if (email) row = { id: email.id, email, members: [email] };
    } catch (e) { return fail(e); }
  }
  if (row) openRow(row);
}
function settingsCtx(section) {
  return {
    section, session: S.session, identities: S.identities, extraSections: L.on ? localSections() : null,
    pushElsewhere: false, applyLayout, flatBoxes, boxName, box: (id) => S.boxes.get(id), CATS, catName,
    refresh: () => { applyLayout(); renderNav(); renderRows(); if (S.thread && !composer.isOpen()) renderReader(); },
    reload: () => { closeReader(); loadList(); },
  };
}
const openSettings = (section) => openSettingsDialog(settingsCtx(section));
// ---------- modules : courriel, contacts, agenda ----------
function moduleButtons() {
  const btn = (view, ic, label) => h('button.module', { type: 'button', 'aria-pressed': String(S.view === view), title: label, 'aria-label': label, onclick: () => setView(view) }, icon(ic), h('span', label));
  return [btn('mail', 'mail', t('Courriel')), has(CAP.contacts) && btn('contacts', 'users', t('Contacts')), has(CAP.calendars) && btn('calendar', 'calendar', t('Agenda'))];
}
async function setView(view) {
  if (view === S.view) return;
  if (composer.isOpen()) await composer.close();
  S.view = view;
  document.body.classList.remove('nav-open');
  applyLayout(); renderNav();
  const ctx = { accountId: () => S.acc, compose: (to) => { setView('mail').then(() => composer.open({ mode: 'new', to })); }, remember, fail };
  L.allOn = view === 'all';
  if (L.on) repaintBars();
  if (view === 'all') mountUnified(els.alt, async (id) => { await setView('mail'); openById(id); }, parseSearch);
  else if (view === 'contacts') mountContacts(els.alt, ctx);
  else if (view === 'calendar') mountCalendar(els.alt, ctx);
  else { els.alt.replaceChildren(); setTitle(); }
}
async function advancedSearch() {
  const q = parseSearch(els.search.value || S.search);
  const f = (type, value = '') => h('input.field', { type, value });
  const from = f('text', q.from), to = f('text', q.to), subject = f('text', q.subject), words = f('text', q.text), after = f('date', q.after), before = f('date', q.before);
  const attach = h('input.check', { type: 'checkbox', checked: !!q.attach }), everywhere = h('input.check', { type: 'checkbox', checked: S.searchAll });
  const row = (label, el) => h('label.stack', h('span', label), el);
  const ok = await dialog({ title: t('Recherche avancée'), ok: t('Rechercher'), body: h('div.form-grid',
    row(t('De'), from), row(t('À'), to), row(t('Objet'), subject), row(t('Contient les mots'), words), row(t('Reçu après le'), after), row(t('Reçu avant le'), before),
    h('label.inline', attach, h('span', t('Avec pièce jointe'))), h('label.inline', everywhere, h('span', t('Chercher dans tous les dossiers')))) });
  if (!ok) return;
  const quote = (v) => (/\s/.test(v) ? `"${v}"` : v);
  const parts = [words.value.trim(), from.value.trim() && 'de:' + quote(from.value.trim()), to.value.trim() && 'à:' + quote(to.value.trim()), subject.value.trim() && 'objet:' + quote(subject.value.trim()),
    after.value && 'après:' + after.value, before.value && 'avant:' + before.value, attach.checked && 'pj'].filter(Boolean);
  S.searchAll = everywhere.checked && parts.length > 0;
  runSearch(parts.join(' '));
}
function showShortcuts() {
  const rows = [['J / ↓', t('Message suivant')], ['K / ↑', t('Message précédent')], ['N', t('Nouveau message')], ['R', t('Répondre')], ['A', t('Répondre à tous')], ['F', t('Transférer')],
    ['E', t('Archiver')], ['Suppr', t('Supprimer')], ['V', t('Déplacer')], ['U', t('Lu / non lu')], ['S', t('Indicateur')], ['X', t('Sélectionner')],
    ['/', t('Rechercher')], ['Ctrl + Entrée', t('Envoyer le message')], ['Échap', t('Fermer ou annuler')], ['?', t('Afficher cette aide')]];
  dialog({ title: t('Raccourcis clavier'), ok: t('Fermer'), cancel: null, body: h('dl.keys', rows.map(([k, l]) => [h('dt', h('kbd', k)), h('dd', l)])) });
}
async function logout() {
  if (composer.isOpen()) await composer.close();
  try { await api('/api/logout', { method: 'POST' }); } catch {}
  location.reload();
}
function onKey(e) {
  if (e.defaultPrevented || !S.started || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = e.target;
  if (document.querySelector('dialog[open], .menu') || S.view !== 'mail') return;
  // Les raccourcis à une seule touche peuvent être désactivés (ils gênent certaines aides techniques).
  if (prefs.keys === 'off' && e.key.length === 1) return;
  if (el.closest?.('input, textarea, select, [contenteditable]')) {
    if (e.key === 'Escape' && el === els.search) { el.blur(); if (S.search) runSearch(''); }
    return;
  }
  const inList = !el.closest || el === document.body || els.rows.contains(el);
  const tg = targets();
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const map = {
    j: () => step(1), k: () => step(-1),
    ArrowDown: () => inList && step(1), ArrowUp: () => inList && step(-1),
    n: () => compose('new'), c: () => compose('new'),
    r: () => !composer.isOpen() && compose('replyDefault'), a: () => !composer.isOpen() && compose('replyAll'), f: () => !composer.isOpen() && compose('forward'),
    e: () => archiveRows(tg), Delete: () => deleteRows(tg), Backspace: () => deleteRows(tg), '#': () => deleteRows(tg),
    v: () => tg.length && moveMenu(els.cmd.children[2]),
    u: () => tg.length && toggleRead(), s: () => tg.length && toggleFlag(),
    x: () => rowById(S.openId) && toggleSel(rowById(S.openId)),
    '/': () => els.search.focus(), '?': showShortcuts,
    Escape: () => { if (S.sel.size) { S.sel.clear(); afterSelect(); } else if (document.body.classList.contains('nav-open')) document.body.classList.remove('nav-open'); else if (S.openId && !composer.isOpen()) closeReader(); },
  };
  const fn = map[key];
  if (!fn) return;
  if (fn() !== false) e.preventDefault();
}
function runSearch(q) {
  S.search = q.trim(); if (!S.search) S.searchAll = false;
  els.search.value = S.search;
  S.sel.clear(); S.filter = 'all';
  els.rows.scrollTop = 0;
  renderNav(); loadList();
}

// Tirer la liste vers le bas pour actualiser, comme dans les applications de courriel sur téléphone.
function attachPull(list, tip) {
  const READY = 60;
  let y0 = null, pull = 0, busy = false;
  const set = (px, smooth) => { tip.style.transition = smooth ? 'height .18s ease' : 'none'; tip.style.height = px + 'px'; tip.classList.toggle('is-ready', px >= READY); };
  list.addEventListener('touchstart', (e) => { y0 = !busy && e.touches.length === 1 && list.scrollTop <= 0 ? e.touches[0].clientY : null; pull = 0; }, { passive: true });
  list.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    const dy = e.touches[0].clientY - y0;
    if (dy <= 0 || list.scrollTop > 0) { pull = 0; set(0, false); return; }
    pull = Math.min(96, dy * 0.5);
    set(pull, false);
  }, { passive: true });
  const end = async () => {
    if (y0 == null) return;
    y0 = null;
    if (pull < READY) return set(0, true);
    busy = true; tip.classList.add('is-loading'); set(48, true);
    try { await sync(); } finally { busy = false; tip.classList.remove('is-loading'); set(0, true); }
  };
  list.addEventListener('touchend', end);
  list.addEventListener('touchcancel', end);
}

// ---------- structure de la page ----------
function buildShell() {
  els.search = h('input', { type: 'search', placeholder: t('Rechercher'), 'aria-label': t('Rechercher dans le courrier'), enterkeyhint: 'search', autocomplete: 'off' });
  els.search.addEventListener('search', () => { if (!els.search.value && S.search) runSearch(''); });
  els.nav = h('nav.nav', { 'aria-label': t('Dossiers') });
  els.cmd = h('div.cmdbar', { role: 'toolbar', 'aria-label': t('Actions sur les messages') });
  els.listHead = h('div.list-head');
  els.rows = h('div.rows', { role: 'list', 'aria-label': t('Messages') });
  els.more = h('div.more', { 'aria-hidden': 'true' }, h('span.spin'));
  els.reader = h('section.reader', { 'aria-label': t('Volet de lecture') });
  els.alt = h('main.alt');
  els.rows.addEventListener('scroll', () => maybeMore(), { passive: true });
  els.pull = h('div.pull', { 'aria-hidden': 'true' }, h('span.spin'));
  attachPull(els.rows, els.pull);
  const split = h('div.split', { role: 'separator', 'aria-orientation': 'vertical', 'aria-label': t('Redimensionner la liste'), tabIndex: 0,
    onpointerdown: (e) => {
      const left = els.rows.getBoundingClientRect().left;
      split.setPointerCapture(e.pointerId);
      const move = (ev) => { prefs.listWidth = Math.round(Math.max(280, Math.min(720, ev.clientX - left))); applyLayout(); };
      const up = () => { split.removeEventListener('pointermove', move); split.removeEventListener('pointerup', up); savePrefs(); };
      split.addEventListener('pointermove', move); split.addEventListener('pointerup', up);
    },
    onkeydown: (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      prefs.listWidth = Math.max(280, Math.min(720, prefs.listWidth + (e.key === 'ArrowLeft' ? -24 : 24))); savePrefs(); applyLayout();
    } });
  const me = S.identities[0] || { name: S.session.accountName, email: S.session.username };
  const account = h('button.account', { type: 'button', 'aria-label': t('Compte : {0}', me.email), title: me.email, 'aria-haspopup': 'menu',
    onclick: (e) => menu(e.currentTarget, [
      { label: L.on ? t('Harfang : {0}', L.user.display || L.user.name) : me.name ? `${me.name} — ${me.email}` : me.email, disabled: true },
      // Les comptes sont aussi à portée d'ici, sans ouvrir le tiroir des dossiers.
      ...(L.on ? [...L.accounts.filter((a) => a.id !== L.active?.id).map((a) => ({ label: t('Ouvrir « {0} »', a.title) + (L.unread.get(a.id) ? ` (${L.unread.get(a.id)})` : ''), icon: 'inbox', fn: () => switchAccount(a.id) })),
        { label: t('Comptes de courriel'), icon: 'mail', fn: () => openSettings('accounts') }] : []),
      '-',
      { label: t('Actualiser'), icon: 'refresh', fn: () => { sync(); toast(t('Courrier actualisé'), { timeout: 1800 }); } },
      S.session.maxDelayedSend > 0 && { label: t('Envois programmés'), icon: 'clock', fn: scheduledDialog },
      { label: t('Paramètres'), icon: 'settings', fn: () => openSettings() },
      { label: t('Raccourcis clavier'), icon: 'keyboard', fn: showShortcuts, hint: '?' },
      { label: t('Se déconnecter'), icon: 'logout', fn: logout },
    ]) }, avatar(me));
  app.replaceChildren(
    h('header.top',
      ibtn('menu', t('Afficher ou masquer les dossiers'), () => {
        if (mobile.matches) document.body.classList.toggle('nav-open');
        else { prefs.navOpen = !prefs.navOpen; savePrefs(); applyLayout(); }
      }),
      h('a.brand', { href: '/', 'aria-label': 'Harfang' }, h('img', { src: ICON, alt: '', width: '28', height: '28' }), h('span', 'Harfang')),
      h('form.search', { role: 'search', onsubmit: (e) => { e.preventDefault(); if (S.view !== 'mail') setView('mail'); runSearch(els.search.value); els.search.blur(); } }, icon('search'), els.search,
        ibtn('sort', t('Recherche avancée'), advancedSearch, { class: 'search-adv' })),
      h('div.top-actions',
        ibtn('refresh', t('Actualiser'), () => { sync(); toast(t('Courrier actualisé'), { timeout: 1800 }); }),
        ibtn('settings', t('Paramètres'), () => openSettings()),
        account)),
    h('div.body', { class: L.on ? 'has-rail' : '' },
      L.on && accountBar('rail'),
      els.nav,
      h('div.scrim', { onclick: () => document.body.classList.remove('nav-open') }),
      h('main.main', els.cmd,
        h('div.panes', h('section.list', { 'aria-label': t('Liste des messages') }, els.listHead, els.pull, els.rows), split, els.reader)),
      els.alt,
      h('button.fab', { type: 'button', 'aria-label': t('Nouveau message'), onclick: () => compose('new') }, icon('compose', 22))));
  app.removeAttribute('aria-busy');
  applyLayout();
}

// ---------- démarrage ----------
async function start() {
  S.acc = S.session.accountId;
  setCaps(S.session.caps);
  initRules({ accountId: () => S.acc, boxPath, catKeyword: catKw });
  const me = { id: null, name: '', email: S.session.username };
  try {
    const r = await jmap([['Identity/get', { accountId: S.acc }, 'i']]);
    S.identities = r.i.list.length ? r.i.list : [me];
  } catch { S.identities = [me]; }
  composer ||= createComposer({
    fromAccounts,
    get host() { return els.reader; },
    accountId: () => S.acc, identities: () => S.identities, role, maxUpload: () => S.session.maxSizeUpload, maxDelay: () => S.session.maxDelayedSend || 0,
    contacts: () => [...contacts].reverse().map(([email, name]) => ({ name, email })),
    remember,
    opened: () => { document.body.classList.add('reading'); renderCmd(); },
    closed: () => { if (rowById(S.openId)?.email.keywords.$draft) S.openId = null; els.reader.replaceChildren(); renderRows(); renderReader(); },
    sent: () => sync(),
    // Sans identité d'envoi, le serveur refuse la soumission : on relit la liste, puis on en crée une au besoin.
    ensureIdentity: async () => {
      try {
        const r = await jmap([['Identity/get', { accountId: S.acc }, 'i']]);
        if (r.i.list.length) { S.identities = r.i.list; return r.i.list[0].id; }
        if (!S.session.username.includes('@')) return null;
        const c = await jmap([['Identity/set', { accountId: S.acc, create: { n: { name: S.session.accountName || '', email: S.session.username } } }, 's']]);
        const id = c.s.created?.n?.id;
        if (id) S.identities = [{ id, name: S.session.accountName || '', email: S.session.username }];
        return id || null;
      } catch { return null; }
    },
    reopenDraft: async (id) => {
      const r = await jmap([['Email/get', { accountId: S.acc, ids: [id], properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
      if (r.e.list[0]) composer.open({ mode: 'draft', email: r.e.list[0] });
    },
  });
  await pullPrefs();
  trace.info(`version ${S.session.version} (${S.session.build}), compte ${S.session.username}`);
  trace.debug('capacités du serveur :', S.session.caps.map((c) => c.split(':').pop()).join(', '));
  buildShell();
  S.started = true;
  await loadBoxes();
  renderReader();
  await loadList();
  connectEvents();
  // Les adresses du carnet du serveur servent de suggestions dès la rédaction.
  if (has(CAP.contacts)) jmap([['ContactCard/query', { accountId: S.acc }, 'q'], ['ContactCard/get', { accountId: S.acc, '#ids': ref('q', 'ContactCard/query', '/ids'), properties: ['name', 'emails'] }, 'c']], [CAP.contacts])
    .then((r) => remember(r.c.list.flatMap((c) => Object.values(c.emails || {}).map((e) => ({ name: c.name?.full || (c.name?.components || []).map((x) => x.value).join(' '), email: e.address })))))
    .catch(() => {});
  // Si les notifications sont voulues et autorisées, on s'assure que l'abonnement existe et reste valable.
  // Avec plusieurs comptes, un seul prévient l'appareil quand Harfang est fermé : celui où on l'a demandé.
  const pushHere = true;
  if (prefs.notify && pushHere && globalThis.Notification?.permission === 'granted' && pushSupported(S.session.vapidKey)) {
    enablePush(S.session.vapidKey).then(() => { if (!prefs.pushOn) { prefs.pushOn = true; savePrefs(); } })
      .catch((e) => { diag('push-erreur', e.message); if (prefs.pushOn) { prefs.pushOn = false; savePrefs(); } })
      .finally(() => setTimeout(() => reportPush(S.session.vapidKey, prefs.notify), 4000));
  } else reportPush(S.session.vapidKey, prefs.notify);
  loadRules().then(() => { if (S.thread && !composer.isOpen()) renderReader(); }).catch(() => {});
  if (L.on) {
    // Les pastilles des autres comptes sont tenues à jour toutes les 45 secondes tant que la page est visible.
    clearInterval(unreadTimer);
    unreadTimer = setInterval(() => { if (!document.hidden && L.accounts.length > 1) { unreadAt = Date.now(); refreshUnread().catch(() => {}); } }, 45000);
    L.showAll = (on = true) => setView(on ? 'all' : 'mail');
    L.switch = switchAccount;
    const pending = takePendingOpen();
    if (pending) openById(pending);
  }
  // Un serveur IMAP ne connaît pas le nom de la personne : on l'invite une fois à l'indiquer.
  if (S.session.backend === 'imap' && S.identities[0]?.id && (!S.identities[0].name || !S.identities[0].email.includes('@')) && !prefs.nameAsked) {
    prefs.nameAsked = true; savePrefs();
    toast(t('Indiquez votre nom pour qu’il accompagne vos messages.'), { timeout: 12000, action: { label: t('Paramètres'), fn: () => openSettings('account') } });
  }
}
// Les non-lus des autres comptes : au plus une fois par minute, et quand le compte ouvert change de compte.
let unreadAt = 0, unreadTimer = 0;
function refreshUnreadSoon(n) {
  L.unread.set(L.active.id, n);
  if (Date.now() - unreadAt < 20000) return;
  unreadAt = Date.now();
  refreshUnread(n).catch(() => {});
}
function renderLogin(about, message = '') {
  document.title = 'Harfang';
  const err = h('p.form-error', { role: 'alert' }, message);
  const user = h('input.field', { type: 'text', name: 'username', autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false', inputmode: 'email' });
  const pass = h('input.field', { type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const remember30 = h('input.check', { type: 'checkbox', checked: true });
  const code = h('input.field', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '12' });
  const codeRow = h('label.stack', { hidden: true }, h('span', t('Code de validation (ou code de secours)')), code);
  const local = about.mode === 'local', setup = local && about.setup;
  const first = setup ? setupFields() : null;
  const btn = h('button.btn.primary.block', { type: 'submit' }, setup ? t('Créer le compte administrateur') : t('Se connecter'));
  const form = h('form.login-card', { onsubmit: async (e) => {
    e.preventDefault();
    btn.disabled = true; err.textContent = '';
    try {
      if (setup) {
        if (first.pass.value !== first.again.value) throw new Error('Les deux mots de passe ne sont pas identiques');
        await api('/api/setup', { method: 'POST', body: JSON.stringify({ username: first.user.value, display: first.display.value, password: first.pass.value, remember: remember30.checked }) });
        return location.reload();
      }
      if (local) { await api('/api/login', { method: 'POST', body: JSON.stringify({ username: user.value, password: pass.value, remember: remember30.checked, ...(code.value ? { code: code.value.trim() } : {}) }) }); return location.reload(); }
      S.session = await api('/api/login', { method: 'POST', body: JSON.stringify({ username: user.value, password: pass.value, remember: remember30.checked }) });
      await start();
    } catch (ex) {
      // Validation en deux étapes : le serveur demande le code ; le champ apparaît alors.
      if (ex.data?.totp) { const first2 = codeRow.hidden; codeRow.hidden = false; err.textContent = first2 ? '' : t(ex.message); btn.disabled = false; code.focus(); code.select(); return; }
      err.textContent = t(ex.message);
      btn.disabled = false; pass.select();
    }
  } },
  h('img', { src: LOGO, alt: '', width: '96', height: '96' }),
  h('h1', 'Harfang'), h('p.muted', setup ? t('Premier lancement : créez le compte administrateur de Harfang. Il pourra ensuite créer d’autres personnes.') : local ? t('Connectez-vous à Harfang') : t('Connectez-vous à votre boîte de courriel')),
  about.configured ? [
    setup ? first.els : [h('label.stack', h('span', local ? t('Nom d’utilisateur') : t('Adresse courriel ou nom d’utilisateur')), user),
      h('label.stack', h('span', t('Mot de passe')), pass), codeRow],
    h('label.inline', remember30, h('span', t('Rester connecté sur cet appareil'))),
    err, btn,
  ] : h('p.form-error', { role: 'alert' }, t('Le serveur n’est pas configuré : définissez JMAP_URL (serveur JMAP) ou IMAP_HOST (serveur IMAP) avec l’adresse de votre serveur de courriel.')));
  app.replaceChildren(h('main.login', form));
  app.removeAttribute('aria-busy');
  if (about.configured) (setup ? first.user : user).focus();
}
// Mode comptes locaux : la personne est connectée à Harfang ; on ouvre son compte de courriel choisi.
async function bootLocal(about) {
  const invitation = new URLSearchParams(location.search).get('invitation');
  if (invitation) return renderInvite(app, LOGO, invitation);
  if (about.setup) return renderLogin(about);
  // Retour d'une connexion chez Microsoft ou Google : on termine l'ajout du compte avant d'ouvrir la boîte.
  const oauthError = await finishOauth().catch(() => null);
  if (oauthError) setTimeout(() => toast(oauthError, { error: true, timeout: 15000 }), 1500);
  let sess;
  try { sess = await api('/api/session'); } catch (e) { return renderLogin(about, e.auth ? '' : t(e.message)); }
  const acc = setLocal(sess);
  const bye = async () => { try { await api('/api/logout', { method: 'POST' }); } catch {} location.reload(); };
  if (!acc) return renderWelcome(app, LOGO, bye);
  setAccount(acc.id);
  try {
    scopePrefs(mailPath('/prefs')); setPushLocal(true);
    S.session = { ...(await api(mailPath('/session'))), vapidKey: sess.pushKey };
    // Une notification cliquée demande d'ouvrir un compte précis.
    navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.compte && e.data.compte !== L.active?.id) switchAccount(e.data.compte); });
    await start();
  } catch (e) {
    if (e.auth) return renderLogin(about);
    renderWelcome(app, LOGO, bye, { account: acc, message: t(e.message) });
  }
}
async function boot() {
  applyPrefs();
  let about = { configured: true };
  try { about = await fetch('/api/about').then((r) => r.json()); } catch {}
  if (about.mode === 'local') return bootLocal(about);
  try { S.session = await api('/api/session'); } catch (e) { return renderLogin(about, e.auth ? '' : t(e.message)); }
  try { await start(); } catch (e) { renderLogin(about, t(e.message)); }
}
onUnauthorized(() => { if (S.started) location.reload(); });
// Une erreur de programme imprévue est écrite dans la console et signalée au journal du serveur.
addEventListener('error', (e) => { if (/ResizeObserver loop/.test(e.message || '')) return; trace.error('erreur imprévue :', e.message, `${(e.filename || '').split('/').pop()}:${e.lineno}`); if (S.started) diag('erreur-js', `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`, 'error'); });
addEventListener('unhandledrejection', (e) => { const m = e.reason?.message || String(e.reason); if (e.reason?.auth) return; trace.error('promesse rejetée :', m); if (S.started) diag('erreur-js', 'promesse : ' + m, 'error'); });
document.addEventListener('keydown', onKey);
darkMq.addEventListener('change', () => { if (S.thread && prefs.theme === 'auto') renderReader(); });
addEventListener('beforeunload', (e) => { if (composer?.isDirty()) { e.preventDefault(); e.returnValue = ''; } });
boot();
