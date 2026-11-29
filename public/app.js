// Harfang — application : connexion, dossiers, liste, lecture, actions.
import { h, icon, ibtn, t, toast, menu, closeMenu, dialog, confirmDialog, promptDialog, prefs, savePrefs, applyPrefs,
  shortDate, fullDate, dateGroup, fmtSize, who, avatar, debounce, locale } from './ui.js';
import { api, jmap, ref, blobUrl, onUnauthorized } from './jmap.js';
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

const S = {
  session: null, acc: '', identities: [], boxes: new Map(), boxId: null,
  filter: 'all', search: '', searchAll: false,
  rows: [], total: 0, loading: false, sel: new Set(), openId: null, anchor: null, thread: null,
  listToken: 0, readToken: 0, imagesOk: new Set(), dragging: null, started: false,
};
const els = {};
let composer;
const mobile = matchMedia('(max-width: 860px)');
const darkMq = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => prefs.theme === 'dark' || (prefs.theme === 'auto' && darkMq.matches);
const fail = (e) => { if (!e?.auth) toast(t(e?.message || 'Erreur'), { error: true }); };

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
const refreshBoxes = debounce(() => loadBoxes().catch(() => {}), 400);
function setTitle() {
  const n = role('inbox')?.unreadEmails || 0;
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
  els.nav.replaceChildren(
    h('button.btn.primary.compose-btn', { type: 'button', onclick: () => compose('new') }, icon('compose'), h('span', t('Nouveau message'))),
    h('div.tree', { role: 'tree', 'aria-label': t('Dossiers') }, items),
    h('button.navlink', { type: 'button', onclick: () => newFolder(null) }, icon('folderPlus', 16), h('span', t('Nouveau dossier'))));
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
  S.boxId = id; S.search = ''; S.searchAll = false; S.filter = 'all'; S.sel.clear(); S.openId = null; S.thread = null; S.anchor = null;
  els.search.value = '';
  document.body.classList.remove('nav-open');
  renderNav(); setTitle(); renderReader();
  els.rows.scrollTop = 0;
  loadList();
}

// ---------- liste ----------
function buildFilter() {
  const c = [];
  if (S.search && S.searchAll) {
    const skip = [role('trash'), role('junk')].filter(Boolean).map((b) => b.id);
    if (skip.length) c.push({ inMailboxOtherThan: skip });
  } else c.push({ inMailbox: S.boxId });
  if (S.search) c.push({ text: S.search });
  if (S.filter === 'unread') c.push({ notKeyword: '$seen' });
  if (S.filter === 'flagged') c.push({ hasKeyword: '$flagged' });
  if (S.filter === 'attach') c.push({ hasAttachment: true });
  return c.length === 1 ? c[0] : { operator: 'AND', conditions: c };
}
async function loadList({ append = false, silent = false } = {}) {
  if (!S.boxId) return;
  const token = ++S.listToken;
  if (!silent) {
    S.loading = true;
    if (!append) { S.rows = []; S.total = 0; }
    renderRows();
  }
  const position = append ? S.rows.length : 0;
  const limit = silent ? Math.min(300, Math.max(PAGE, S.rows.length)) : PAGE;
  try {
    const r = await jmap([
      ['Email/query', { accountId: S.acc, filter: buildFilter(), sort: [{ property: 'receivedAt', isAscending: false }], collapseThreads: true, position, limit, calculateTotal: true }, 'q'],
      ['Email/get', { accountId: S.acc, '#ids': ref('q', 'Email/query', '/ids'), properties: LIST_PROPS }, 'e'],
      ['Thread/get', { accountId: S.acc, '#ids': ref('e', 'Email/get', '/list/*/threadId') }, 't'],
      ['Email/get', { accountId: S.acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: ['threadId', 'mailboxIds', 'keywords'] }, 'm'],
    ]);
    if (token !== S.listToken) return;
    const byId = new Map(r.e.list.map((e) => [e.id, e]));
    const members = new Map();
    for (const m of r.m.list) { if (!members.has(m.threadId)) members.set(m.threadId, []); members.get(m.threadId).push(m); }
    const rows = r.q.ids.map((id) => byId.get(id)).filter(Boolean).map((email) => {
      const ms = members.get(email.threadId) || [];
      const self = ms.find((m) => m.id === email.id);
      if (self) { email.keywords = self.keywords; email.mailboxIds = self.mailboxIds; }
      remember(email.from);
      return { id: email.id, email, members: ms.length ? ms : [email] };
    });
    if (append) { const have = new Set(S.rows.map((x) => x.id)); S.rows = S.rows.concat(rows.filter((x) => !have.has(x.id))); }
    else S.rows = rows;
    S.total = r.q.total ?? (r.q.ids.length >= limit ? S.rows.length + 1 : S.rows.length);
    if (append && !rows.length) S.total = S.rows.length;
  } catch (e) {
    if (!silent) fail(e);
    if (token === S.listToken && append) S.total = S.rows.length;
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
  if (S.loading || S.rows.length >= S.total || !els.more.isConnected) return;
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
      S.total > 0 && h('span.lh-count', String(S.total))),
    h('div.chips', { role: 'group', 'aria-label': t('Filtrer') },
      chip('all', t('Tous')), chip('unread', t('Non lus')), chip('flagged', t('Avec indicateur')), chip('attach', t('Pièces jointes')),
      S.search && h('button.chipbtn.scope', { type: 'button', 'aria-pressed': String(S.searchAll), onclick: () => { S.searchAll = !S.searchAll; renderNav(); loadList(); } }, t('Tous les dossiers'))));
}
function renderRows() {
  const kids = [];
  let group = null;
  for (const row of S.rows) {
    const g = dateGroup(row.email.receivedAt);
    if (g !== group) { group = g; kids.push(h('div.group', { role: 'presentation' }, g)); }
    kids.push(rowEl(row));
  }
  if (S.loading && !S.rows.length) for (let i = 0; i < 8; i++) kids.push(h('div.row.skel', { 'aria-hidden': 'true' }, h('span.avatar'), h('div.row-main', h('i'), h('i'), h('i'))));
  else if (!S.rows.length) kids.push(h('div.empty', icon(S.search ? 'search' : 'mailOpen', 44), h('p', S.search ? t('Aucun résultat') : S.filter !== 'all' ? t('Rien ne correspond à ce filtre') : t('Ce dossier est vide'))));
  if (S.rows.length < S.total) kids.push(els.more);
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
  const quick = (ic, label, fn) => ibtn(ic, label, (ev) => { ev.stopPropagation(); fn(); }, { tabIndex: -1 });
  const el = h('div.row', {
    role: 'option', tabIndex: open || (!S.openId && row === S.rows[0]) ? 0 : -1, 'aria-selected': String(checked || open), 'data-id': row.id, draggable: true,
    class: [unread && 'is-unread', checked && 'is-checked', open && 'is-open'].filter(Boolean).join(' '),
    onclick: (ev) => onRowClick(ev, row),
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
        flagged && h('span.flagged', { title: t('Avec indicateur') }, icon('flag', 14))),
      h('time.row-date', { datetime: e.receivedAt, title: fullDate(e.receivedAt) }, shortDate(e.receivedAt))),
    h('div.row-subj', e.subject || t('(sans objet)')),
    h('div.row-prev', e.preview || ' ')),
  h('div.row-actions',
    quick('archive', t('Archiver'), () => archiveRows([row])),
    quick('trash', t('Supprimer'), () => deleteRows([row])),
    quick(unread ? 'mailOpen' : 'mail', unread ? t('Marquer comme lu') : t('Marquer comme non lu'), () => setKeyword(scope(row), '$seen', unread)),
    quick('flag', flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), () => setKeyword(flagged ? scope(row) : [row.email], '$flagged', !flagged))));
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
  return h('button.cmd', { type: 'button', disabled, title: hint ? `${title} (${hint})` : title, 'aria-label': title, 'aria-pressed': pressed == null ? null : String(pressed), onclick: fn }, icon(ic), h('span', label));
}
function renderCmd() {
  const tg = targets();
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
function rowMenu(anchor, tg) {
  if (!tg.length) return;
  const unread = tg.some(rowUnread), flagged = tg.every(rowFlagged);
  menu(anchor, [
    tg.length === 1 && !tg[0].email.keywords.$draft && { label: t('Répondre'), icon: 'reply', fn: () => openRow(tg[0]).then(() => compose('reply')) },
    tg.length === 1 && !tg[0].email.keywords.$draft && { label: t('Transférer'), icon: 'forward', fn: () => openRow(tg[0]).then(() => compose('forward')) },
    tg.length === 1 && '-',
    { label: unread ? t('Marquer comme lu') : t('Marquer comme non lu'), icon: unread ? 'mailOpen' : 'mail', fn: () => toggleRead(tg) },
    { label: flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), icon: 'flag', fn: () => toggleFlag(tg) },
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
  S.total = Math.max(S.rows.length, S.total - ids.size);
  S.sel.clear();
  if (wasOpen || !rowById(S.openId)) {
    const next = wasOpen && !mobile.matches ? S.rows[Math.min(idx, S.rows.length - 1)] : null;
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
    toast(label, { action: { label: t('Annuler'), fn: async () => {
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
    S.thread = { row, emails, key: memberKey(row), expanded: keep || new Set(emails.filter((e, i) => i === 0 || !e.keywords.$seen).map((e) => e.id)) };
    renderReader();
    const unseen = emails.filter((e) => !e.keywords.$seen);
    if (unseen.length) setKeyword(unseen, '$seen', true, { quiet: true });
  } catch (e) {
    if (token !== S.readToken) return;
    fail(e);
    S.openId = null; S.thread = null; renderRows(); renderReader();
  }
}
async function fetchThread(row) {
  const r = await jmap([
    ['Thread/get', { accountId: S.acc, ids: [row.email.threadId] }, 't'],
    ['Email/get', { accountId: S.acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 }, 'e'],
  ]);
  const trash = role('trash');
  const inTrash = trash && row.email.mailboxIds[trash.id];
  let emails = r.e.list.filter((e) => !e.keywords.$draft && (inTrash || !trash || !e.mailboxIds[trash.id] || e.id === row.id));
  if (!emails.length) emails = r.e.list;
  if (!emails.length) throw new Error('Message introuvable');
  emails.sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));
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
  els.reader.replaceChildren(h('div.empty', icon('mailOpen', 56), h('p.big', t('Sélectionnez un élément à lire')), h('p', t('Rien n’est sélectionné'))));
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
      h('h2', emails[0].subject || t('(sans objet)')),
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
      open ? h('div.msg-to', recipients(e)) : h('div.msg-prev', e.preview || '')),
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
  const showImages = prefs.images === 'always' || S.imagesOk.has(e.id);
  if (body.hasRemote && !showImages) {
    card.append(h('div.banner', icon('image', 16), h('span', t('Les images externes sont bloquées pour protéger votre vie privée.')),
      h('button.linkbtn', { type: 'button', onclick: () => { S.imagesOk.add(e.id); renderThread(); } }, t('Afficher les images'))));
  }
  if (isJunk(e) && role('inbox')) {
    card.append(h('div.banner.is-junk', icon('junk', 16), h('span', t('Ce message est dans le courrier indésirable.')),
      h('button.linkbtn', { type: 'button', onclick: () => moveOne(e, role('inbox').id) }, t('Ce n’est pas un indésirable'))));
  }
  card.append(mailFrame(body, { showImages, dark: isDark(), onMailto: (href) => {
    const { ok } = parseAddrs(decodeURIComponent(href.replace(/^mailto:/i, '').split('?')[0]));
    composer.open({ mode: 'new', to: ok });
  } }));
  const atts = (e.attachments || []).filter((a) => !body.used.has(a.blobId));
  if (atts.length) {
    card.append(h('div.atts', { 'aria-label': t('Pièces jointes') }, atts.map((a) => {
      const name = a.name || t('pièce jointe');
      return h('div.att',
        h('a.att-open', { href: blobUrl(a.blobId, name, a.type), target: '_blank', rel: 'noopener', title: t('Ouvrir « {0} »', name) },
          icon(a.type?.startsWith('image/') ? 'image' : 'draft', 18), h('span.att-name', name), h('span.muted', fmtSize(a.size || 0))),
        h('a.ibtn', { href: blobUrl(a.blobId, name, a.type, true), download: name, title: t('Télécharger « {0} »', name), 'aria-label': t('Télécharger « {0} »', name) }, icon('download', 16)));
    })));
  }
  return card;
}
function msgMenu(e, anchor, card) {
  const unread = !e.keywords.$seen, flagged = !!e.keywords.$flagged;
  menu(anchor, [
    { label: t('Marquer comme non lu'), icon: 'mail', disabled: unread, fn: async () => { await setKeyword([e], '$seen', false, { quiet: true }); closeReader(); } },
    { label: flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), icon: 'flag', fn: () => setKeyword([e], '$flagged', !flagged) },
    '-',
    { label: t('Déplacer vers…'), icon: 'move', fn: () => moveMenu(anchor, (id) => moveOne(e, id)) },
    isJunk(e) ? role('inbox') && { label: t('Non indésirable'), icon: 'inbox', fn: () => moveOne(e, role('inbox').id) }
      : role('junk') && { label: t('Indésirable'), icon: 'junk', fn: () => moveOne(e, role('junk').id) },
    { label: t('Supprimer ce message'), icon: 'trash', danger: true, fn: () => deleteOne(e) },
    '-',
    { label: t('Imprimer'), icon: 'print', fn: () => card.querySelector('iframe')?.contentWindow?.print() },
    e.blobId && { label: t('Télécharger le message (.eml)'), icon: 'download', fn: () => { h('a', { href: blobUrl(e.blobId, (e.subject || 'message').slice(0, 80) + '.eml', 'message/rfc822', true), download: '' }).click(); } },
  ]);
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
  if (S.thread.emails.length) { S.thread.expanded.add(S.thread.emails[0].id); renderThread(); } else closeReader();
  sync();
}
function compose(mode, email) {
  if (mode === 'new') return composer.open({ mode });
  const target = email || S.thread?.emails[0];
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
    const inbox = role('inbox');
    if (inbox && inbox.unreadEmails > before && document.hidden && prefs.notify && globalThis.Notification?.permission === 'granted') {
      const first = S.boxId === inbox.id ? S.rows.find(rowUnread) : null;
      new Notification(first ? who(first.email.from?.[0]) : t('Nouveau courriel'), { body: first ? first.email.subject : t('Vous avez {0} messages non lus', inbox.unreadEmails), icon: LOGO, tag: 'harfang' });
    }
  } catch {}
  syncing = false;
  if (syncAgain) { syncAgain = false; sync(); }
}
const syncSoon = debounce(sync, 600);
function connectEvents() {
  let es;
  const open = () => {
    if (!S.session.push || !S.started) return;
    es = new EventSource('/api/events');
    es.addEventListener('state', syncSoon);
    es.onerror = () => { if (es.readyState === EventSource.CLOSED) setTimeout(open, 30000); };
  };
  open();
  setInterval(() => { if (!document.hidden) sync(); }, S.session.push ? 5 * 60e3 : 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncSoon(); });
}

// ---------- paramètres, aide, compte ----------
function applyLayout() {
  applyPrefs();
  const main = app.querySelector('.main');
  if (main) { main.dataset.pane = prefs.pane; main.style.setProperty('--list-w', prefs.listWidth + 'px'); }
  document.body.classList.toggle('nav-closed', !prefs.navOpen);
}
function openSettings() {
  const field = (label, control, help) => h('label.setting', h('span.setting-label', label, help && h('small', help)), control);
  const select = (key, options, after) => h('select.field', { onchange: (e) => { prefs[key] = e.target.value; savePrefs(); applyLayout(); after?.(); } },
    options.map(([v, l]) => h('option', { value: v, selected: prefs[key] === v }, l)));
  const notify = h('input.switch', { type: 'checkbox', role: 'switch', checked: prefs.notify && globalThis.Notification?.permission === 'granted', disabled: !globalThis.Notification,
    onchange: async () => {
      if (notify.checked && Notification.permission !== 'granted') notify.checked = (await Notification.requestPermission()) === 'granted';
      prefs.notify = notify.checked; savePrefs();
    } });
  const sig = h('textarea.field', { rows: 4, placeholder: t('Ajoutée à la fin de vos nouveaux messages'), oninput: () => { prefs.signature = sig.value; savePrefs(); } }, prefs.signature);
  dialog({ title: t('Paramètres'), ok: t('Fermer'), cancel: null, wide: true, body: h('div.settings',
    h('h3', t('Apparence')),
    field(t('Thème'), select('theme', [['auto', t('Selon le système')], ['light', t('Clair')], ['dark', t('Sombre')]], () => S.thread && renderReader())),
    field(t('Densité de la liste'), select('density', [['roomy', t('Aérée')], ['cozy', t('Confortable')], ['compact', t('Compacte')]])),
    field(t('Volet de lecture'), select('pane', [['right', t('À droite')], ['bottom', t('En bas')]])),
    field(t('Langue'), select('lang', [['', t('Selon le navigateur')], ['fr', 'Français'], ['en', 'English']], () => location.reload())),
    h('h3', t('Lecture')),
    field(t('Images externes'), select('images', [['ask', t('Demander avant d’afficher')], ['always', t('Toujours afficher')]], () => S.thread && renderReader()),
      t('Les images externes peuvent indiquer à l’expéditeur que vous avez ouvert son message.')),
    field(t('Notifications de nouveaux courriels'), notify, t('Quand la fenêtre est en arrière-plan.')),
    h('h3', t('Rédaction')),
    h('label.setting.col', h('span.setting-label', t('Signature')), sig),
    h('p.muted.about', `Harfang ${S.session.version} · ${S.session.username}`)) });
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
  if (document.querySelector('dialog[open], .menu')) return;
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
    r: () => !composer.isOpen() && compose('reply'), a: () => !composer.isOpen() && compose('replyAll'), f: () => !composer.isOpen() && compose('forward'),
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

// ---------- structure de la page ----------
function buildShell() {
  els.search = h('input', { type: 'search', placeholder: t('Rechercher'), 'aria-label': t('Rechercher dans le courrier'), enterkeyhint: 'search', autocomplete: 'off' });
  els.search.addEventListener('search', () => { if (!els.search.value && S.search) runSearch(''); });
  els.nav = h('nav.nav', { 'aria-label': t('Dossiers') });
  els.cmd = h('div.cmdbar', { role: 'toolbar', 'aria-label': t('Actions sur les messages') });
  els.listHead = h('div.list-head');
  els.rows = h('div.rows', { role: 'listbox', 'aria-label': t('Messages'), 'aria-multiselectable': 'true' });
  els.more = h('div.more', { 'aria-hidden': 'true' }, h('span.spin'));
  els.reader = h('section.reader', { 'aria-label': t('Volet de lecture') });
  els.rows.addEventListener('scroll', () => maybeMore(), { passive: true });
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
      { label: me.name ? `${me.name} — ${me.email}` : me.email, disabled: true },
      '-',
      { label: t('Paramètres'), icon: 'settings', fn: openSettings },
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
      h('form.search', { role: 'search', onsubmit: (e) => { e.preventDefault(); runSearch(els.search.value); els.search.blur(); } }, icon('search'), els.search),
      h('div.top-actions',
        ibtn('refresh', t('Actualiser'), () => { sync(); toast(t('Courrier actualisé'), { timeout: 1800 }); }),
        ibtn('settings', t('Paramètres'), openSettings),
        account)),
    h('div.body',
      els.nav,
      h('div.scrim', { onclick: () => document.body.classList.remove('nav-open') }),
      h('main.main', els.cmd,
        h('div.panes', h('section.list', { 'aria-label': t('Liste des messages') }, els.listHead, els.rows), split, els.reader)),
      h('button.fab', { type: 'button', 'aria-label': t('Nouveau message'), onclick: () => compose('new') }, icon('compose', 22))));
  app.removeAttribute('aria-busy');
  applyLayout();
}

// ---------- démarrage ----------
async function start() {
  S.acc = S.session.accountId;
  const me = { id: null, name: '', email: S.session.username };
  try {
    const r = await jmap([['Identity/get', { accountId: S.acc }, 'i']]);
    S.identities = r.i.list.length ? r.i.list : [me];
  } catch { S.identities = [me]; }
  composer = createComposer({
    get host() { return els.reader; },
    accountId: () => S.acc, identities: () => S.identities, role, maxUpload: () => S.session.maxSizeUpload,
    contacts: () => [...contacts].reverse().map(([email, name]) => ({ name, email })),
    remember,
    opened: () => { document.body.classList.add('reading'); renderCmd(); },
    closed: () => { if (rowById(S.openId)?.email.keywords.$draft) S.openId = null; els.reader.replaceChildren(); renderRows(); renderReader(); },
    sent: () => sync(),
  });
  buildShell();
  S.started = true;
  await loadBoxes();
  renderReader();
  await loadList();
  connectEvents();
}
function renderLogin(about, message = '') {
  document.title = 'Harfang';
  const err = h('p.form-error', { role: 'alert' }, message);
  const user = h('input.field', { type: 'text', name: 'username', autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false', inputmode: 'email' });
  const pass = h('input.field', { type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const remember30 = h('input.check', { type: 'checkbox', checked: true });
  const btn = h('button.btn.primary.block', { type: 'submit' }, t('Se connecter'));
  const form = h('form.login-card', { onsubmit: async (e) => {
    e.preventDefault();
    btn.disabled = true; err.textContent = '';
    try {
      S.session = await api('/api/login', { method: 'POST', body: JSON.stringify({ username: user.value, password: pass.value, remember: remember30.checked }) });
      await start();
    } catch (ex) {
      err.textContent = t(ex.message);
      btn.disabled = false; pass.select();
    }
  } },
  h('img', { src: LOGO, alt: '', width: '96', height: '96' }),
  h('h1', 'Harfang'), h('p.muted', t('Connectez-vous à votre boîte de courriel')),
  about.configured ? [
    h('label.stack', h('span', t('Adresse courriel ou nom d’utilisateur')), user),
    h('label.stack', h('span', t('Mot de passe')), pass),
    h('label.inline', remember30, h('span', t('Rester connecté sur cet appareil'))),
    err, btn,
  ] : h('p.form-error', { role: 'alert' }, t('Le serveur n’est pas configuré : définissez la variable JMAP_URL avec l’adresse de votre serveur Stalwart.')));
  app.replaceChildren(h('main.login', form));
  app.removeAttribute('aria-busy');
  if (about.configured) user.focus();
}
async function boot() {
  applyPrefs();
  let about = { configured: true };
  try { about = await fetch('/api/about').then((r) => r.json()); } catch {}
  try { S.session = await api('/api/session'); } catch (e) { return renderLogin(about, e.auth ? '' : t(e.message)); }
  try { await start(); } catch (e) { renderLogin(about, t(e.message)); }
}
onUnauthorized(() => { if (S.started) location.reload(); });
document.addEventListener('keydown', onKey);
darkMq.addEventListener('change', () => { if (S.thread && prefs.theme === 'auto') renderReader(); });
addEventListener('beforeunload', (e) => { if (composer?.isDirty()) { e.preventDefault(); e.returnValue = ''; } });
boot();
