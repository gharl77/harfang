// Mode comptes locaux : la personne se connecte à Harfang, puis passe d'un compte de courriel à l'autre.
// Barre de comptes (pastilles), ajout et réglage d'un compte, profil, administration.
import { homeSetting } from './maison.js';
import { h, t, icon, toast, dialog, placeToasts, confirmDialog, copyText, fullDate, shortDate, who, undoLabel, prefs, keepFocus, dayToUtc, fmtSize, locale, whenShown, markSaved } from './ui.js';
import { api, jmap, ref, setEmails } from './jmap.js';
import { currentEndpoint } from './push.js';
import { devicesSetting } from './appareils.js';
import { newerLine } from './nouvelle.js';
import { qrSvg } from './qr.js';
import { keysSetting } from './cles.js';
import { publishedAt } from './ical.js';
import { attachSwipe } from './gestures.js';

export const COLORS = { gold: '#f0b840', coral: '#f0997b', teal: '#5dcaa5', purple: '#afa9ec', green: '#97c459', blue: '#85b7eb', pink: '#ed93b1', gray: '#b4b2a9' };
const COLOR_NAMES = { gold: 'Or', coral: 'Corail', teal: 'Turquoise', purple: 'Violet', green: 'Vert', blue: 'Bleu', pink: 'Rose', gray: 'Gris' };
export const L = { on: false, user: null, accounts: [], active: null, unread: new Map(), showAll: null, switch: null, allOn: false, drop: null, carrying: () => false, onUnread: null, boxesChanged: null, unreadKnown: false };
const OPEN = 'harfang.ouvrir';
const KEY = 'harfang.account';

export function setLocal(sess) {
  L.on = true; L.user = sess.user; L.accounts = sess.accounts; L.pushKey = sess.pushKey || ''; L.oauth = sess.oauth || [];
  // Lien d'une notification : ouvrir le compte qui a reçu le message. Une fenêtre de rédaction (voir « alone » dans app.js)
  // s'ouvre dans son compte sans changer celui que Harfang rouvrira, et garde son adresse, pour qu'on puisse la recharger.
  const link = new URLSearchParams(location.search), asked = link.get('compte'), message = link.get('message'), alone = link.has('brouillon');
  if (asked && L.accounts.some((a) => a.id === asked) && !alone) {
    try { localStorage.setItem(KEY, asked); if (message) sessionStorage.setItem(OPEN, JSON.stringify({ a: asked, id: message })); } catch {}
    history.replaceState(null, '', '/');
  }
  let want = alone ? asked : null;
  if (!want) { try { want = localStorage.getItem(KEY); } catch {} }
  L.active = L.accounts.find((a) => a.id === want) || L.accounts[0] || null;
  if (L.active && want !== L.active.id && !alone) { try { localStorage.setItem(KEY, L.active.id); } catch {} } // ouvert d'avance la prochaine fois (voir boot.js)
  return L.active;
}
// L'application fournit « L.switch » une fois démarrée ; avant (écrans d'accueil), on recharge simplement.
export function switchTo(id, then) {
  if (L.switch && L.active) return L.switch(id, then);
  try { localStorage.setItem(KEY, id); } catch {}
  location.reload();
}
const fail = (e) => toast(t(e.message), { error: true });
const initial = (a) => (a.title || a.username || '?').trim().charAt(0).toUpperCase();

// La pastille d'un compte : sa couleur, l'initiale de son titre, et le nombre de non lus s'il y en a.
export function pastille(a, { size = '', count = true } = {}) {
  const n = count ? L.unread.get(a.id) || 0 : 0;
  return h('span.pastille', { class: size, style: `--pc:${COLORS[a.color] || COLORS.gray}`, 'aria-hidden': 'true' }, initial(a),
    n > 0 && h('span.pastille-n', n > 99 ? '99+' : String(n)));
}
function accountButton(a) {
  const on = L.active?.id === a.id && !L.allOn;
  const n = L.unread.get(a.id) || 0;
  const label = n ? t('{0} — {1} non lus', a.title, n) : a.title;
  // Un message qu'on y dépose passe dans ce compte (voir passage.js).
  const takes = () => L.drop && L.carrying() && L.active?.id !== a.id && !a.needsPassword;
  return h('button.acct', { type: 'button', title: label, 'aria-label': label, 'aria-current': on ? 'true' : null,
    ondragover: (e) => { if (takes()) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; e.currentTarget.classList.add('is-drop'); } }, ondragleave: (e) => e.currentTarget.classList.remove('is-drop'), ondrop: (e) => { e.currentTarget.classList.remove('is-drop'); if (takes()) { e.preventDefault(); L.drop(a); } },
    onclick: () => { if (L.active?.id === a.id) L.showAll?.(false); else switchTo(a.id); } }, pastille(a), h('span.acct-name', a.title));
}
// Barre verticale (grand écran) et rangée dans le tiroir des dossiers (téléphone) : même contenu.
export function accountBar(kind) {
  const el = h(kind === 'rail' ? 'nav.rail' : 'div.acct-strip', { 'aria-label': t('Comptes de courriel') });
  const total = () => [...L.unread.values()].reduce((a, b) => a + b, 0);
  // L'anneau de « Toutes les boîtes » : une part égale par compte, à la couleur de sa pastille.
  const ring = () => { const n = L.accounts.length; return `conic-gradient(${L.accounts.map((x, i) => `${COLORS[x.color] || COLORS.gray} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(', ')})`; };
  const all = () => L.accounts.length > 1 && h('button.acct', { type: 'button', title: t('Toutes les boîtes'), 'aria-label': t('Toutes les boîtes'), 'aria-current': L.allOn ? 'true' : null, onclick: () => L.showAll?.() },
    h('span.pastille.ring', { 'aria-hidden': 'true', style: `--ring:${ring()}` }, h('span.pastille-hole'), total() > 0 && h('span.pastille-n', total() > 99 ? '99+' : String(total()))), h('span.acct-name', t('Toutes')));
  const paint = () => el.replaceChildren(...[all(), ...L.accounts.map(accountButton)].filter(Boolean),
    h('button.acct.add', { type: 'button', title: t('Ajouter un compte de courriel'), 'aria-label': t('Ajouter un compte de courriel'), onclick: () => accountDialog() }, h('span.pastille.plus', icon('plus', 16)), h('span.acct-name', t('Ajouter'))));
  paint();
  bars.set(kind, paint); // une barre de chaque sorte à la fois : la plus récente remplace l'ancienne
  return el;
}
const bars = new Map();
export const repaintBars = () => bars.forEach((fn) => fn());
// En-tête du volet des dossiers : pastille, titre et adresse du compte ouvert.
export function navHead(openSettings) {
  const a = L.active;
  if (!a) return null;
  return h('button.acct-head', { type: 'button', title: t('Régler ce compte'), onclick: () => openSettings('accounts') },
    pastille(a, { count: false }), h('span.acct-head-text', h('b', a.title), h('small', a.email || a.username)));
}
// Non lus des autres comptes, pour leur pastille. Le compte ouvert fournit le sien lui-même.
export async function refreshUnread(activeCount) {
  if (L.active && activeCount != null) L.unread.set(L.active.id, activeCount);
  await Promise.all(L.accounts.filter((a) => a.id !== L.active?.id && !a.needsPassword).map(async (a) => {
    try {
      const s = await api(`/api/a/${a.id}/session`);
      const r = await jmap([['Mailbox/get', { accountId: s.accountId, properties: ['role', 'unreadEmails'] }, 'm']], [], { base: `/api/a/${a.id}`, caps: NO_CAPS, spare: true });
      L.unread.set(a.id, r.m.list.find((b) => b.role === 'inbox')?.unreadEmails || 0);
    } catch {}
  }));
  repaintBars();
  L.unreadKnown = true;
  L.onUnread?.();
}

// ---------- toutes les boîtes ----------
// Les arrivées récentes de tous les comptes, mêlées par date. Un clic ouvre le message dans son compte.
export function takePendingOpen() {
  try {
    const o = JSON.parse(sessionStorage.getItem(OPEN) || 'null');
    sessionStorage.removeItem(OPEN);
    return o && o.a === L.active?.id ? o.id : null;
  } catch { return null; }
}
const NO_CAPS = new Set(['courriel']); // ni envoi ni autre capacité : seulement la lecture et le classement
// Ce qu'il faut pour interroger un compte sans l'ouvrir : son adresse d'API, son identifiant, ses dossiers.
// Un refus du serveur (message disparu, dossier absent…) lève une erreur, comme dans une boîte.
// Parmi ces messages d'un autre compte, ceux qui restent non lus (pour retirer les notifications des autres). Rend null si l'on ne
// peut pas le savoir.
export async function unreadIn(id, ids) {
  const a = L.accounts.find((x) => x.id === id);
  if (!a || a.needsPassword || !ids.length) return null;
  try {
    const base = `/api/a/${a.id}`, s = await api(base + '/session');
    const r = await jmap([['Email/get', { accountId: s.accountId, ids, properties: ['keywords'] }, 'e']], [], { base, caps: NO_CAPS });
    return new Set(r.e.list.filter((e) => !e.keywords?.$seen).map((e) => e.id));
  } catch { return null; }
}
async function reach(a) {
  const base = `/api/a/${a.id}`;
  const s = await api(base + '/session');
  const run = (calls, extra = [], opts = {}) => jmap(calls, extra, { base, caps: NO_CAPS, spare: true, ...opts });
  const boxes = (await run([['Mailbox/get', { accountId: s.accountId, properties: ['name', 'parentId', 'role', 'unreadEmails'] }, 'm']])).m.list;
  const role = (r) => boxes.find((b) => b.role === r);
  if (role('inbox')) { L.unread.set(a.id, role('inbox').unreadEmails || 0); L.onUnread?.(); }
  return { a, accountId: s.accountId, run, role, snooze: boxes.some((b) => !b.role && /^(reportés|snoozed)$/i.test(b.name)), archive: role('archive') || role('all') || boxes.find((b) => !b.role && /^archives?$/i.test(b.name) && (!b.parentId || b.parentId === role('inbox')?.id)) };
}
// « want » : combien de conversations. « part » reçoit les résultats déjà connus d'une recherche qui se poursuit ; « alive » dit si
// on les attend encore. Rend les lignes, et s'il en reste.
const STEP = 40, SLICE = 200, FAR = 2000;
async function listOf(a, query, parse, want, part, alive) {
  const c = await reach(a);
  const inbox = c.role('inbox');
  if (!inbox) return { rows: [], more: false };
  const skip = ['trash', 'junk'].map((r) => c.role(r)?.id).filter(Boolean);
  // Mêmes opérateurs que dans une boîte : de:, à:, objet:, avant:, après:, pj.
  const conds = [];
  if (query) {
    const q = parse(query);
    if (q.text) conds.push({ text: q.text });
    for (const k of ['from', 'to', 'subject']) if (q[k]) conds.push({ [k]: q[k] });
    if (q.before) conds.push({ before: dayToUtc(q.before) });
    if (q.after) conds.push({ after: dayToUtc(q.after) });
    if (q.attach) conds.push({ hasAttachment: true });
  }
  const filter = query ? { operator: 'AND', conditions: [...(skip.length ? [{ inMailboxOtherThan: skip }] : []), ...conds] } : { inMailbox: inbox.id };
  const threads = prefs.threads === 'on';
  const ask = (position, limit) => c.run([
    ['Email/query', { accountId: c.accountId, filter, sort: [{ property: 'receivedAt', isAscending: false }], collapseThreads: threads, position, limit }, 'q'],
    ['Email/get', { accountId: c.accountId, '#ids': ref('q', 'Email/query', '/ids'), properties: ['threadId', 'from', 'subject', 'receivedAt', 'preview', 'keywords', 'hasAttachment', 'mailboxIds'] }, 'e'],
    ...(threads ? [['Thread/get', { accountId: c.accountId, '#ids': ref('e', 'Email/get', '/list/*/threadId') }, 't'],
      ['Email/get', { accountId: c.accountId, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: ['threadId', 'keywords', 'mailboxIds'] }, 'm']] : [])], [], { soft: ['t', 'm'] });
  // Une ligne vaut pour les messages de la conversation qui partagent un dossier avec elle, comme dans une boîte.
  let back = [];
  const rowsOf = (r) => (r.e.list || []).map((e) => {
    const mates = (r.m?.list || []).filter((m) => m.threadId === e.threadId && Object.keys(e.mailboxIds).some((id) => m.mailboxIds[id]));
    return { a, c, e, members: mates.length ? mates : [e] };
  });
  // Ceux qui reviennent d'un report restent en tête, comme dans leur boîte.
  if (c.snooze && !query) {
    const r = await c.run([
      ['Email/query', { accountId: c.accountId, filter: { operator: 'AND', conditions: [{ inMailbox: inbox.id }, { hasKeyword: 'harfang-back' }] }, sort: [{ property: 'receivedAt', isAscending: false }], collapseThreads: threads, limit: 20 }, 'q'],
      ['Email/get', { accountId: c.accountId, '#ids': ref('q', 'Email/query', '/ids'), properties: ['threadId', 'from', 'subject', 'receivedAt', 'preview', 'keywords', 'hasAttachment', 'mailboxIds'] }, 'e']]).catch(() => null);
    back = rowsOf(r || { e: {} }).map((x) => ({ ...x, back: true }));
  }
  const rows = [...back], known = new Set(back.map((x) => x.e.id));
  let more = true;
  for (let at = 0; at < want && more && alive();) {
    const size = Math.min(SLICE, want - at);
    let r = await ask(at, size);
    const fresh = () => rowsOf(r).filter((x) => !known.has(x.e.id));
    while (r.q.searching && alive()) {
      part([...rows, ...fresh()]);
      await new Promise((next) => setTimeout(next, 350));
      if (alive()) r = await ask(at, size);
    }
    for (const x of fresh()) { known.add(x.e.id); rows.push(x); }
    at += r.q.ids.length; more = r.q.ids.length >= size;
  }
  return { rows, more };
}
export function mountUnified(host, openHere, parse = (q) => ({ text: q })) {
  const list = h('div.all-rows', { role: 'list', 'aria-label': t('Toutes les boîtes') }, h('p.muted.pad', t('Chargement…')));
  const search = h('input.field.all-search', { type: 'search', placeholder: t('Rechercher dans tous les comptes'), 'aria-label': t('Rechercher dans tous les comptes'), enterkeyhint: 'search' });
  let query = '';
  const title = h('h2', t('Toutes les boîtes'));
  host.replaceChildren(h('div.all', h('div.all-head', title,
    h('form.all-form', { role: 'search', onsubmit: (e) => { e.preventDefault(); query = search.value.trim(); load(); } }, search),
    ibtn2('refresh', t('Actualiser'), () => load())), list));
  search.addEventListener('search', () => { if (!search.value && query) { query = ''; load(); } });
  // Une action sur une ligne s'adresse au compte du message, sans l'ouvrir, et à toute la conversation.
  const unread = (x) => x.members.some((m) => !m.keywords?.$seen);
  const act = async (x, patch, gone) => {
    const all = (value) => Object.fromEntries(x.members.map((m) => [m.id, value(m)]));
    const before = all((m) => ({ mailboxIds: { ...m.mailboxIds } }));
    try {
      await setEmails(x.c.run, x.c.accountId, { update: all(() => patch) });
      if (gone) {
        const mine = results.get(x.a.id);
        if (mine?.rows) mine.rows = mine.rows.filter((y) => y !== x);
        paint();
        // Comme dans une boîte : quelques secondes pour revenir en arrière.
        toast(gone, { action: { label: undoLabel(), fn: async () => { try { await setEmails(x.c.run, x.c.accountId, { update: before }); } catch (e) { fail(e); } load(true); if (x.a.id === L.active?.id) L.boxesChanged?.(); } } });
      } else { for (const m of x.members) m.keywords = { ...m.keywords, $seen: patch['keywords/$seen'] || undefined }; paint(); }
      // Le compte ouvert tient ses nombres de ses dossiers (le titre, sa pastille) : on les relit ; les autres, ici.
      if (x.a.id === L.active?.id) L.boxesChanged?.();
      refreshUnread().catch(() => {});
    } catch (e) { fail(e); load(true); }
  };
  const row = (x) => {
    const { a, c, e } = x;
    const open = () => { if (a.id === L.active?.id) return openHere(e.id); try { sessionStorage.setItem(OPEN, JSON.stringify({ a: a.id, id: e.id })); } catch {} switchTo(a.id); };
    const archive = c.archive, trash = c.role('trash'), f = a.id + ':' + e.id;
    const doArchive = () => act(x, { mailboxIds: { [archive.id]: true } }, x.members.length > 1 ? t('Conversation archivée') : t('Message archivé'));
    const doTrash = () => act(x, { mailboxIds: { [trash.id]: true } }, x.members.length > 1 ? t('Conversation supprimée') : t('Message supprimé'));
    const doRead = () => act(x, { 'keywords/$seen': unread(x) ? true : null }, '');
    // Au doigt, ici aussi : archiver, supprimer, lu ou non lu ; les autres actions demandent d'ouvrir la boîte du message.
    const swipe = (dir) => {
      const key = prefs[dir > 0 ? 'swipeRight' : 'swipeLeft'];
      if (key === 'archive' && archive) return { key, label: t('Archiver'), icon: 'archive', run: doArchive };
      if (key === 'trash' && trash) return { key, label: t('Supprimer'), icon: 'trash', run: doTrash };
      if (key === 'read') return { key, label: unread(x) ? t('Marquer comme lu') : t('Marquer comme non lu'), icon: unread(x) ? 'mailOpen' : 'mail', run: doRead };
      return null;
    };
    const el = h('div.all-row', { role: 'listitem', class: unread(x) ? 'is-unread' : '', 'data-id': f },
      h('button.all-open', { type: 'button', 'data-f': f, onclick: open }, pastille(a, { count: false }),
        h('span.all-text', h('span.all-top', h('b', who(e.from?.[0]) || t('(expéditeur inconnu)')), x.members.length > 1 && h('span.pill', { title: t('{0} messages dans la conversation', x.members.length) }, String(x.members.length)), h('small', a.title), e.hasAttachment && icon('clip', 14), x.members.some((m) => m.keywords?.$flagged) && h('span.all-flag', { title: t('Avec indicateur') }, icon('flag', 14)), h('time', shortDate(e.receivedAt))),
          h('span.all-subject', e.subject || t('(sans objet)')), h('span.all-preview', e.preview || ''))),
      h('span.all-actions',
        ibtn2('mailOpen', t('Lu / non lu'), doRead),
        archive && ibtn2('archive', t('Archiver'), doArchive),
        trash && ibtn2('trash', t('Supprimer'), doTrash)));
    attachSwipe(el, { pick: swipe });
    return el;
  };
  // La vue se tient à jour seule tant qu'elle est à l'écran ; une actualisation silencieuse ne vide pas la liste.
  const timer = setInterval(() => { if (!list.isConnected) return clearInterval(timer); if (!document.hidden && !query && !document.body.classList.contains('locked')) load(true); }, 60000);
  // Chaque compte s'affiche dès qu'il répond : un serveur lent ou en panne ne retient pas les autres.
  const results = new Map(); // compte → { rows, more } ou { error }
  let turn = 0, want = STEP, busy = false;
  // La suite vient quand on arrive au bas de la liste, ou d'un clic.
  const further = h('button.btn.all-more', { type: 'button', onclick: () => next() }, t('Afficher la suite'));
  const sight = new IntersectionObserver((seen) => { if (seen.some((x) => x.isIntersecting)) next(); }, { rootMargin: '400px' });
  async function next() {
    if (busy || want >= FAR) return;
    busy = true; want += STEP;
    further.disabled = true;
    await load(true).catch(() => {});
    busy = false; further.disabled = false;
  }
  function paint(waiting = []) {
    const items = [...results.values()], oldest = (x) => x.rows.filter((y) => !y.back).reduce((low, y) => (y.e.receivedAt < low ? y.e.receivedAt : low), '9');
    // Un compte bavard remonte moins loin que les autres : on s'arrête là où l'on sait encore tout.
    const edge = items.filter((x) => x.more).map(oldest).sort().pop() || '', left = !!edge && want < FAR;
    const rows = items.flatMap((x) => x.rows || []).filter((x) => x.back || x.e.receivedAt >= edge).sort((x, y) => !!y.back - !!x.back || (x.e.receivedAt < y.e.receivedAt ? 1 : -1));
    keepFocus(list, () => list.replaceChildren(
      ...items.filter((x) => x.error).map((x) => h('p.form-error.pad', `${x.a.title} : ${x.error}`)),
      ...waiting.map((a) => h('p.muted.pad', t('{0} : chargement…', a.title))),
      ...(rows.length || waiting.length ? rows.map(row) : [h('p.muted.pad', query ? t('Aucun résultat') : t('Aucun message dans vos boîtes de réception.'))]), ...(left ? [further] : [])));
    sight.disconnect(); if (left) sight.observe(further);
  }
  async function load(quiet = false) {
    const mine = ++turn, accounts = L.accounts.filter((a) => !a.needsPassword), left = new Set(accounts);
    title.textContent = query ? t('Résultats pour « {0} »', query) : t('Toutes les boîtes');
    if (!quiet) { want = STEP; results.clear(); paint([...left]); }
    await Promise.all(accounts.map(async (a) => {
      const alive = () => mine === turn && list.isConnected;
      const part = (rows) => { if (alive()) { results.set(a.id, { a, rows }); paint(quiet ? [] : [...left]); } };
      const r = await listOf(a, query, parse, want, part, alive).then((x) => ({ a, ...x }), (e) => ({ a, error: t(e.message) }));
      if (!alive()) return; // une recherche plus récente a pris le relais
      left.delete(a); results.set(a.id, r);
      paint(quiet ? [] : [...left]);
      repaintBars();
    }));
  }
  load();
}
const ibtn2 = (name, label, onclick) => h('button.ibtn', { type: 'button', title: label, 'aria-label': label, onclick }, icon(name));

// ---------- ajout et réglage d'un compte de courriel ----------
const PRESETS = [
  ['jmap', 'Stalwart ou autre serveur JMAP', { kind: 'jmap' }, ''],
  ['gmail', 'Gmail', { kind: 'imap', imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com' }, 'Gmail demande un mot de passe d’application, créé dans votre compte Google (validation en deux étapes requise).'],
  ['icloud', 'iCloud Mail', { kind: 'imap', imapHost: 'imap.mail.me.com', smtpHost: 'smtp.mail.me.com', cardUrl: 'https://contacts.icloud.com', calUrl: 'https://caldav.icloud.com' }, 'iCloud demande un mot de passe pour application, créé sur account.apple.com.'],
  ['fastmail', 'Fastmail', { kind: 'jmap', url: 'https://api.fastmail.com/jmap/session' }, 'Fastmail demande un jeton d’API à la place du mot de passe (Privacy & Security → API tokens).'],
  ['imap', 'Autre serveur IMAP', { kind: 'imap' }, ''],
];
function swatches(value) {
  const box = h('div.swatches', { role: 'radiogroup', 'aria-label': t('Couleur de la pastille') });
  let cur = value;
  const keys = Object.keys(COLORS);
  const paint = () => box.replaceChildren(...Object.entries(COLORS).map(([k, c]) => h('button.swatch-btn', { type: 'button', role: 'radio', 'aria-checked': String(k === cur), tabIndex: k === cur ? 0 : -1, 'aria-label': t(COLOR_NAMES[k]), title: t(COLOR_NAMES[k]), style: `--pc:${c}`, onclick: () => { cur = k; paint(); } })));
  // Un groupe de boutons radio se parcourt aux flèches ; Tab en sort.
  box.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); cur = keys[(keys.indexOf(cur) + d + keys.length) % keys.length]; paint(); box.querySelector('[aria-checked="true"]').focus();
  });
  paint();
  return { el: box, get value() { return cur; } };
}
function modal(title, body, okLabel, onOk, extra = []) {
  const err = h('p.form-error', { role: 'alert' });
  const ok = h('button.btn.primary', { type: 'submit' }, okLabel);
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    ok.disabled = true; err.textContent = '';
    try { await onOk(); dlg.close(); } catch (ex) { err.textContent = t(ex.message); ok.disabled = false; }
  } }, h('h2', title), h('div.dlg-body', body, err),
  h('div.dlg-actions', extra, h('button.btn', { type: 'button', onclick: () => dlg.close() }, t('Annuler')), ok));
  // Les messages montrés pendant qu'elle est ouverte lui survivent, comme avec dialog().
  const dlg = h('dialog.dlg', { 'aria-label': title, onclose: () => { placeToasts(dlg); dlg.remove(); } }, form);
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
// Chez le fournisseur (OAuth) : pour ajouter un compte, ou s'y reconnecter. La page s'en va.
async function startOauth(body) {
  const r = await api('/api/oauth/start', { method: 'POST', body: JSON.stringify(body) });
  location.href = r.url;
  return new Promise(() => {});
}
export function accountDialog(existing = null, after = () => location.reload()) {
  const f = (attrs) => h('input.field', attrs);
  const title = f({ type: 'text', maxlength: '60', value: existing?.title || '', placeholder: t('Maison, Travail, Gmail…'), required: true });
  const color = swatches(existing?.color || Object.keys(COLORS)[L.accounts.length % 8]);
  const user = f({ type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', value: existing?.username || '', required: true, disabled: !!existing });
  const pass = f({ type: 'password', autocomplete: 'new-password', required: !existing, placeholder: existing ? t('Inchangé') : '' });
  const name = f({ type: 'text', maxlength: '200', value: existing?.name || '', placeholder: t('Prénom Nom') });
  const email = f({ type: 'email', maxlength: '320', value: existing?.email || '' });
  const url = f({ type: 'url', placeholder: 'https://mail.example.com' });
  const imapHost = f({ type: 'text', placeholder: 'imap.example.com', autocapitalize: 'none' }), imapPort = f({ type: 'number', value: '993', min: '1', max: '65535' });
  const smtpHost = f({ type: 'text', placeholder: 'smtp.example.com', autocapitalize: 'none' }), smtpPort = f({ type: 'number', value: '587', min: '1', max: '65535' });
  const watch = h('input.check', { type: 'checkbox', checked: !!existing?.watch });
  const cardUrl = f({ type: 'text', placeholder: 'https://mail.example.com', autocapitalize: 'none', spellcheck: 'false' }), calUrl = f({ type: 'text', placeholder: 'https://mail.example.com', autocapitalize: 'none', spellcheck: 'false' });
  const hint = h('p.muted');
  const server = h('div.stackgap');
  // Les fournisseurs à connexion OAuth n'apparaissent que si l'administrateur les a configurés.
  const all = [...(L.oauth || []).map((o) => ['oauth:' + o.id, o.label, { kind: 'oauth', provider: o.id }, 'Vous serez dirigé vers ce fournisseur pour vous identifier ; Harfang ne voit pas votre mot de passe.']), ...PRESETS];
  const preset = h('select.field', all.map(([k, label]) => h('option', { value: k }, t(label))));
  if (!existing) preset.value = 'jmap';
  const creds = h('div.stackgap');
  const paint = () => {
    const [, , p, note] = all.find((x) => x[0] === preset.value);
    const viaProvider = p.kind === 'oauth';
    user.required = pass.required = !viaProvider;
    creds.hidden = viaProvider;
    hint.textContent = note ? t(note) : '';
    hint.hidden = !note;
    if (p.url) url.value = p.url;
    if (p.imapHost) { imapHost.value = p.imapHost; smtpHost.value = p.smtpHost; }
    cardUrl.value = p.cardUrl || ''; calUrl.value = p.calUrl || '';
    const fixed = !!(p.url || p.imapHost);
    server.replaceChildren(...(fixed ? [] : p.kind === 'jmap'
      ? [h('label.stack', h('span', t('Adresse du serveur')), url)]
      : [h('div.two', h('label.stack', h('span', t('Serveur de réception (IMAP)')), imapHost), h('label.stack', h('span', t('Port')), imapPort)),
        h('div.two', h('label.stack', h('span', t('Serveur d’envoi (SMTP)')), smtpHost), h('label.stack', h('span', t('Port')), smtpPort)),
        h('div.two', h('label.stack', h('span', t('Contacts (CardDAV), facultatif')), cardUrl), h('label.stack', h('span', t('Agenda (CalDAV), facultatif')), calUrl))]));
    url.required = !fixed && p.kind === 'jmap'; imapHost.required = !fixed && p.kind === 'imap';
  };
  creds.append(h('label.stack', h('span', t('Adresse courriel ou nom d’utilisateur')), user),
    h('label.stack', h('span', existing ? t('Nouveau mot de passe du compte de courriel') : t('Mot de passe du compte de courriel')), pass));
  preset.onchange = paint;
  if (!existing) paint(); else { cardUrl.value = existing.cardUrl || ''; calUrl.value = existing.calUrl || ''; }
  // Google ne laisse pas lire son agenda ni ses contacts avec un mot de passe d'application : ses champs CalDAV et CardDAV ne servent
  // qu'à se tromper. Son agenda s'ajoute plutôt par son adresse secrète au format iCal, ou par une connexion Google qui le relie.
  const google = existing?.kind === 'imap' && /(^|\.)(gmail|googlemail)\.com$/i.test(existing.imapHost || '');
  const prov = existing?.oauth && (L.oauth || []).find((o) => o.id === existing.oauth);
  const davFields = existing?.kind === 'imap' && !existing.oauth && !(google && !existing.cardUrl && !existing.calUrl);
  const body = [
    !existing && h('label.stack', h('span', t('Fournisseur')), preset),
    h('div.two', h('label.stack', h('span', t('Titre du compte')), title), h('div.stack', h('span', t('Pastille')), color.el)),
    !existing && hint, !existing && server,
    !existing?.oauth && h('div.stackgap', { hidden: false }, creds),
    (!existing || existing.kind === 'imap') && h('div.two', h('label.stack', h('span', t('Nom affiché')), name), h('label.stack', h('span', t('Adresse d’envoi')), email)),
    davFields && h('div.two', h('label.stack', h('span', t('Contacts (CardDAV), facultatif')), cardUrl), h('label.stack', h('span', t('Agenda (CalDAV), facultatif')), calUrl)),
    prov && h('div.stack', h('p.muted', prov.dav && !(existing.calUrl && existing.cardUrl) ? t('Reconnectez-vous pour relier aussi l’agenda et les contacts de ce compte : le fournisseur vous demandera de les permettre.') : t('Si le fournisseur ne laisse plus Harfang entrer dans ce compte, reconnectez-vous : ses réglages restent.')),
      h('div', h('button.btn', { type: 'button', onclick: () => startOauth({ provider: existing.oauth, account: existing.id }).catch(fail) }, t('Se reconnecter')))),
    google && !existing.calUrl && h('div.stack', h('p.muted', (existing.oauth ? '' : t('Google ne laisse pas lire son agenda ni ses contacts avec un mot de passe d’application.') + ' ') + t('Votre Google Agenda peut s’afficher ici, en lecture seule, par son adresse secrète au format iCal (dans Google Agenda : paramètres de votre agenda → Intégrer l’agenda).')),
      h('div', h('button.btn', { type: 'button', onclick: async () => { try { await (await import('./feeds.js')).subscribe(); } catch (e) { fail(e); } } }, icon('calendar', 16), t('Ajouter mon Google Agenda')))),
    h('p.muted', t('Le mot de passe est enregistré chiffré ; seul votre mot de passe Harfang permet de le relire.')),
    h('label.inline', watch, h('span', t('Me prévenir des nouveaux courriels de ce compte quand Harfang est fermé'))),
    h('p.muted', t('Harfang reste alors à l’écoute de ce compte en votre absence. Il doit pour cela garder une seconde copie de son mot de passe, chiffrée avec une clé du serveur : quelqu’un qui copierait tout le volume de données pourrait la lire. Activez aussi les notifications sur chaque appareil, dans Réglages → Notifications.')),
  ];
  const remove = existing && h('button.btn.danger.left', { type: 'button', onclick: async () => {
    if (!(await confirmDialog(t('Retirer « {0} » de Harfang ?', existing.title), t('Les courriels restent sur le serveur de courriel ; seul le lien avec Harfang est retiré.'), t('Retirer')))) return;
    try { await api(`/api/accounts/${existing.id}`, { method: 'DELETE' }); location.reload(); } catch (e) { fail(e); }
  } }, t('Retirer ce compte'));
  // Une adresse d'agenda publié (.ics, Google Agenda) n'est pas celle d'un serveur CalDAV : Harfang s'y abonne, comme depuis l'agenda.
  // Il le dit dans une fenêtre, pas un message passager : la page se recharge aussitôt le compte enregistré.
  const subscribeInstead = async () => {
    let n = 0;
    for (const field of [calUrl, cardUrl]) {
      if (!publishedAt(field.value)) continue;
      await api('/api/feeds', { method: 'POST', body: JSON.stringify({ url: field.value.trim() }) }).catch((e) => { if (!(e.status === 409 && /déjà abonné/.test(e.message))) throw e; });
      field.value = ''; n++;
    }
    if (n) await dialog({ title: t('Agendas abonnés'), cancel: null, body: h('p', t('C’est l’adresse d’un agenda publié : Harfang s’y est abonné (Agenda → Agendas abonnés).')) });
  };
  modal(existing ? t('Régler le compte') : t('Ajouter un compte de courriel'), body, existing ? t('Enregistrer') : t('Ajouter'), async () => {
    if (existing ? existing.kind === 'imap' && !existing.oauth : all.find((x) => x[0] === preset.value)?.[2]?.kind === 'imap') await subscribeInstead();
    if (existing) {
      const b = { title: title.value, color: color.value, ...(pass.value ? { password: pass.value } : {}), ...(existing.kind === 'imap' ? { name: name.value, email: email.value } : {}),
        ...(davFields && (cardUrl.value !== (existing.cardUrl || '') || calUrl.value !== (existing.calUrl || '')) ? { cardUrl: cardUrl.value, calUrl: calUrl.value } : {}), ...(watch.checked !== !!existing.watch ? { watch: watch.checked } : {}) };
      await api(`/api/accounts/${existing.id}`, { method: 'PATCH', body: JSON.stringify(b) });
      return after();
    }
    const p = all.find((x) => x[0] === preset.value)[2];
    if (p.kind === 'oauth') return startOauth({ provider: p.provider, title: title.value, color: color.value, name: name.value });
    const b = { kind: p.kind, title: title.value, color: color.value, username: user.value, password: pass.value, name: name.value, email: email.value,
      ...(p.kind === 'jmap' ? { url: url.value } : { imapHost: imapHost.value, imapPort: Number(imapPort.value), smtpHost: smtpHost.value, smtpPort: Number(smtpPort.value), cardUrl: cardUrl.value, calUrl: calUrl.value }) };
    const r = await api('/api/accounts', { method: 'POST', body: JSON.stringify(b) });
    if (watch.checked) await api(`/api/accounts/${r.account.id}`, { method: 'PATCH', body: JSON.stringify({ watch: true }) }).catch(() => {});
    try { localStorage.setItem(KEY, r.account.id); } catch {}
    location.reload();
  }, remove ? [remove] : []);
}

// ---------- écrans hors boîte : installation, bienvenue, compte en panne ----------
// « code » : Harfang demande son code d'installation (installation faite depuis Internet).
export function setupFields(code = false) {
  const user = h('input.field', { type: 'text', name: 'username', autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false', minlength: '2', maxlength: '64' });
  const display = h('input.field', { type: 'text', autocomplete: 'name', maxlength: '120' });
  const pass = h('input.field', { type: 'password', autocomplete: 'new-password', required: true, minlength: '10' });
  const again = h('input.field', { type: 'password', autocomplete: 'new-password', required: true, minlength: '10' });
  const setup = code ? h('input.field', { type: 'text', name: 'setup-code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', required: true, maxlength: '100' }) : null;
  return { user, display, pass, again, code: setup, els: [
    setup && h('label.stack', h('span', t('Code d’installation')), h('small.muted', t('Il est écrit dans le journal de Harfang (docker logs harfang), à la ligne « installation.code ».')), setup),
    h('label.stack', h('span', t('Nom d’utilisateur')), user), h('label.stack', h('span', t('Votre nom')), display),
    h('label.stack', h('span', t('Mot de passe (10 caractères ou plus)')), pass), h('label.stack', h('span', t('Confirmez le mot de passe')), again)] };
}
export async function renderInvite(app, logo, token) {
  try { await api(`/api/invite/${encodeURIComponent(token)}`); } catch (e) {
    app.replaceChildren(h('main.login', h('div.login-card', h('img', { src: logo, alt: '', width: '96', height: '96' }), h('h1', 'Harfang'), h('p.form-error', { role: 'alert' }, t(e.message)), h('a.btn', { href: '/' }, t('Aller à la connexion')))));
    return app.removeAttribute('aria-busy');
  }
  const f = setupFields(), err = h('p.form-error', { role: 'alert' });
  app.replaceChildren(h('main.login', h('form.login-card', { onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    try {
      if (f.pass.value !== f.again.value) throw new Error('Les deux mots de passe ne sont pas identiques');
      await api(`/api/invite/${encodeURIComponent(token)}`, { method: 'POST', body: JSON.stringify({ username: f.user.value, display: f.display.value, password: f.pass.value }) });
      location.href = '/';
    } catch (ex) { err.textContent = t(ex.message); }
  } }, h('img', { src: logo, alt: '', width: '96', height: '96' }), h('h1', 'Harfang'), h('p.muted', t('Vous êtes invité à utiliser Harfang. Choisissez votre nom d’utilisateur et votre mot de passe.')),
  f.els, err, h('button.btn.primary.block', { type: 'submit' }, t('Créer mon compte')))));
  app.removeAttribute('aria-busy');
  f.user.focus();
}
// Retour d'un fournisseur OAuth : l'adresse porte le code à échanger. Renvoie un message d'erreur, ou rien.
export async function finishOauth() {
  const q = new URLSearchParams(location.search);
  if (!q.has('oauth_state') && !q.has('oauth_error')) return null;
  history.replaceState(null, '', '/');
  if (q.get('oauth_error')) return t('Le fournisseur a refusé la connexion') + ' : ' + (q.get('oauth_error_description') || q.get('oauth_error'));
  try {
    const r = await api('/api/oauth/finish', { method: 'POST', body: JSON.stringify({ state: q.get('oauth_state'), code: q.get('oauth_code') }) });
    try { localStorage.setItem(KEY, r.account.id); } catch {}
    if (r.again) setTimeout(() => toast(t('Compte reconnecté')), 1500);
    return '';
  } catch (e) { return t(e.message); }
}
// Accueil sans boîte ouverte : aucun compte encore, ou un compte qui ne s'ouvre pas. Dans ce cas, on distingue un
// mot de passe refusé (il suffit de le saisir) d'une panne (il suffit d'attendre), et on peut toujours régler ou
// retirer ce compte, en ouvrir un autre, en ajouter un.
export function renderWelcome(app, logo, logout, problem = null) {
  const a = problem?.account, denied = problem?.status === 409;
  // Un compte relié par un fournisseur n'a pas de mot de passe à saisir : on s'y reconnecte.
  const renew = denied && a?.oauth && (L.oauth || []).some((o) => o.id === a.oauth), typed = denied && !a?.oauth;
  const pass = h('input.field', { type: 'password', autocomplete: 'off', required: true });
  const err = h('p.form-error', { role: 'alert' }, renew ? t('Le fournisseur ne laisse plus Harfang entrer dans ce compte : reconnectez-vous.') : problem?.message || '');
  app.replaceChildren(h('main.login', h('form.login-card', { onsubmit: async (e) => {
    e.preventDefault();
    if (!a) return accountDialog();
    if (renew) return startOauth({ provider: a.oauth, account: a.id }).catch((ex) => { err.textContent = t(ex.message); });
    if (!typed) return problem.retry();
    try { await api(`/api/accounts/${a.id}`, { method: 'PATCH', body: JSON.stringify({ password: pass.value }) }); location.reload(); } catch (ex) { err.textContent = t(ex.message); }
  } },
  h('img', { src: logo, alt: '', width: '96', height: '96' }),
  a ? [h('h1', a.title), err, typed && h('label.stack', h('span', t('Mot de passe du compte de courriel')), pass),
    h('button.btn.primary.block', { type: 'submit' }, renew ? t('Se reconnecter') : typed ? t('Enregistrer et ouvrir') : t('Réessayer')),
    h('div.btn-row', h('button.btn', { type: 'button', onclick: () => accountDialog(a) }, t('Régler ce compte')), h('button.btn', { type: 'button', onclick: () => accountDialog() }, t('Ajouter un autre compte')))]
    : [h('h1', t('Bienvenue, {0}', L.user.display || L.user.name)), h('p.muted', t('Ajoutez un premier compte de courriel pour commencer. Vous pourrez en ajouter d’autres ensuite.')),
      h('button.btn.primary.block', { type: 'submit' }, t('Ajouter un compte de courriel'))],
  L.accounts.length > (a ? 1 : 0) && h('div.acct-strip.always', L.accounts.filter((x) => x.id !== a?.id).map(accountButton)),
  h('button.linkbtn', { type: 'button', onclick: logout }, t('Se déconnecter')))));
  app.removeAttribute('aria-busy');
}

// ---------- sections de réglages : comptes de courriel, profil, administration ----------
export function localSections(session = {}) {
  const out = {
    accounts: [t('Comptes de courriel'), 'mail', () => [
      h('p.muted', t('Chaque compte a un titre et une pastille de couleur, que vous choisissez.')),
      accountList(),
      h('div', h('button.btn.primary', { type: 'button', onclick: () => accountDialog() }, icon('plus', 16), t('Ajouter un compte de courriel'))),
    ]],
    profile: [t('Profil et sécurité'), 'shield', () => {
      const display = h('input.field', { type: 'text', id: 'set-display', maxlength: '120', autocomplete: 'name', value: L.user.display || '' });
      const cur = h('input.field', { type: 'password', autocomplete: 'current-password' }), next = h('input.field', { type: 'password', autocomplete: 'new-password', minlength: '10' });
      return [
        h('p.muted.about', t('Connecté à Harfang en tant que {0}', L.user.name) + (L.user.role === 'admin' ? ' · ' + t('administrateur') : '')),
        h('div.setting.col', { 'data-save': '' }, h('label.setting-label', { for: 'set-display' }, t('Votre nom')), display, h('div', h('button.btn', { type: 'button', onclick: async (e) => {
          const b = e.currentTarget;
          try { L.user = (await api('/api/me', { method: 'PATCH', body: JSON.stringify({ display: display.value }) })).user; markSaved(b); toast(t('Nom enregistré')); } catch (ex) { fail(ex); }
        } }, t('Enregistrer')))),
        h('div.setting.col', { 'data-save': '' }, h('span.setting-label', t('Mot de passe Harfang'), h('small', t('Il protège aussi les mots de passe de vos comptes de courriel. Ne l’oubliez pas : s’il doit être réinitialisé, ceux-ci devront être saisis de nouveau.'))),
          h('div.two', h('label.stack', h('span', t('Mot de passe actuel')), cur), h('label.stack', h('span', t('Nouveau mot de passe')), next)),
          h('div', h('button.btn', { type: 'button', onclick: async (e) => {
            const b = e.currentTarget;
            try { await api('/api/me/password', { method: 'POST', body: JSON.stringify({ current: cur.value, next: next.value, endpoint: await currentEndpoint() }) }); cur.value = next.value = ''; markSaved(b); toast(t('Mot de passe changé')); } catch (ex) { fail(ex); }
          } }, t('Changer le mot de passe')))),
        totpSetting(),
        keysSetting(),
        devicesSetting(),
      ];
    }],
  };
  // Home Assistant (voir maison.js), si l'administrateur ne l'a pas fermé (HOME_ASSISTANT=off).
  if (session.home) out.maison = ['Home Assistant', 'bolt', homeSetting];
  if (L.user.role === 'admin') out.admin = [t('Administration'), 'settings', adminSection];
  return out;
}
// Liste des comptes de courriel, avec flèches pour changer leur ordre dans la barre.
function accountList() {
  const box = h('div.acct-list');
  const move = async (i, d) => {
    const j = i + d;
    if (j < 0 || j >= L.accounts.length) return;
    [L.accounts[i], L.accounts[j]] = [L.accounts[j], L.accounts[i]];
    paint(); repaintBars();
    try { await Promise.all(L.accounts.map((a, k) => api(`/api/accounts/${a.id}`, { method: 'PATCH', body: JSON.stringify({ position: k }) }))); } catch (e) { fail(e); }
  };
  const place = async (from, to) => {
    if (from === to || from < 0 || to < 0) return;
    L.accounts.splice(to, 0, L.accounts.splice(from, 1)[0]);
    paint(); repaintBars();
    try { await Promise.all(L.accounts.map((a, k) => api(`/api/accounts/${a.id}`, { method: 'PATCH', body: JSON.stringify({ position: k }) }))); } catch (e) { fail(e); }
  };
  let dragged = -1;
  const paint = () => box.replaceChildren(...L.accounts.map((a, i) => h('div.acct-row', { draggable: L.accounts.length > 1 ? 'true' : null, title: L.accounts.length > 1 ? t('Glissez pour changer l’ordre') : null,
    ondragstart: (e) => { dragged = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', a.id); },
    ondragover: (e) => { if (dragged >= 0) { e.preventDefault(); e.currentTarget.classList.add('is-over'); } }, ondragleave: (e) => e.currentTarget.classList.remove('is-over'),
    ondrop: (e) => { e.preventDefault(); const from = dragged; dragged = -1; place(from, i); }, ondragend: () => { dragged = -1; } }, pastille(a, { count: false }),
    h('span.acct-row-text', h('b', a.title), h('small', `${a.email || a.username} · ${a.kind === 'imap' ? 'IMAP' : 'JMAP'} · ${a.server || ''}`),
      a.needsPassword && h('small.warn', t('Mot de passe à saisir de nouveau')), a.watch && h('small', t('À l’écoute quand Harfang est fermé'))),
    L.accounts.length > 1 && h('span.acct-order', ibtn2('up', t('Monter'), () => move(i, -1)), ibtn2('down', t('Descendre'), () => move(i, 1))),
    h('button.btn', { type: 'button', onclick: () => accountDialog(a) }, t('Régler')))));
  paint();
  return box;
}
// Validation en deux étapes : activation en trois temps (secret, code, codes de secours), ou retrait.
function totpSetting() {
  const box = h('div.setting.col');
  const paint = () => {
    const head = h('span.setting-label', t('Validation en deux étapes'), h('small', t('En plus du mot de passe, Harfang demande un code à 6 chiffres donné par une application d’authentification sur votre téléphone.')));
    if (L.user.totp) {
      const pw = h('input.field', { type: 'password', autocomplete: 'current-password', placeholder: t('Mot de passe actuel') });
      return box.replaceChildren(head, h('p', t('Activée sur ce compte.')), h('div.two', pw, h('button.btn', { type: 'button', onclick: async () => {
        try { await api('/api/me/totp', { method: 'POST', body: JSON.stringify({ action: 'disable', password: pw.value }) }); L.user.totp = false; paint(); toast(t('Validation en deux étapes retirée')); } catch (e) { fail(e); }
      } }, t('Retirer'))));
    }
    // Le mot de passe est redemandé, comme pour retirer la protection.
    const pw = h('input.field', { type: 'password', autocomplete: 'current-password', placeholder: t('Mot de passe actuel'), 'aria-label': t('Mot de passe actuel') });
    box.replaceChildren(head, h('div.two', pw, h('button.btn', { type: 'button', onclick: async () => {
      try {
        if (!pw.value) { pw.focus(); return toast(t('Saisissez votre mot de passe actuel.'), { error: true }); }
        const r = await api('/api/me/totp', { method: 'POST', body: JSON.stringify({ action: 'start', password: pw.value }) });
        const code = h('input.field', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', placeholder: '000000' });
        box.replaceChildren(head,
          h('p', t('1. Dans votre application d’authentification, lisez ce code avec l’appareil photo, ou saisissez la clé :')),
          h('div.qr', { 'aria-label': t('Code QR de la clé') }, qrSvg(r.uri)),
          h('p.totp-key', r.secret.match(/.{4}/g).join(' ')),
          h('p', h('a', { href: r.uri }, t('Ou ouvrez ce lien sur l’appareil où se trouve l’application.'))),
          h('p', t('2. Saisissez le code à 6 chiffres qu’elle affiche :')),
          h('div.two', code, h('button.btn.primary', { type: 'button', onclick: async () => {
            try {
              const done = await api('/api/me/totp', { method: 'POST', body: JSON.stringify({ action: 'confirm', code: code.value }) });
              L.user.totp = true;
              box.replaceChildren(head, h('p', t('Activée. Notez ces codes de secours : chacun remplace une fois le code de l’application, si vous perdez votre téléphone.')),
                h('p.totp-key', done.recovery.join('  ')), h('div', h('button.btn', { type: 'button', onclick: paint }, t('C’est noté'))));
            } catch (e) { fail(e); }
          } }, t('Activer'))));
        code.focus();
      } catch (e) { fail(e); }
    } }, t('Activer la validation en deux étapes'))));
  };
  paint();
  return box;
}
function adminSection() {
  const list = h('div.acct-list', h('p.muted', t('Chargement…')));
  const load = async () => {
    try {
      const { users } = await api('/api/admin/users');
      list.replaceChildren(...users.map((u) => h('div.acct-row', { class: u.disabled ? 'is-off' : '' },
        h('span.pastille', { style: '--pc:#b4b2a9', 'aria-hidden': 'true' }, (u.display || u.name).charAt(0).toUpperCase()),
        h('span.acct-row-text', h('b', u.display ? `${u.display} (${u.name})` : u.name),
          h('small', [u.role === 'admin' ? t('Administrateur') : t('Personne'), u.disabled ? t('désactivé') : null, t('{0} compte(s) de courriel', u.accounts), u.seen ? t('vu le {0}', fullDate(new Date(u.seen).toISOString())) : t('jamais connecté')].filter(Boolean).join(' · '))),
        h('button.btn', { type: 'button', onclick: () => userDialog(u, load) }, t('Régler')))));
    } catch (e) { list.replaceChildren(h('p.form-error', t(e.message))); }
  };
  whenShown(list, load);
  // Quels serveurs de courriel les autres personnes peuvent-elles ajouter ?
  const mode = h('select.field', h('option', { value: 'any' }, t('N’importe quel serveur')), h('option', { value: 'list' }, t('Seulement les serveurs de la liste')));
  const hosts = h('textarea.field', { rows: 4, placeholder: 'mail.example.com\nimap.gmail.com\nsmtp.gmail.com', spellcheck: 'false' });
  const save = h('button.btn', { type: 'button', disabled: true, onclick: async () => {
    try { const r = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ servers: mode.value, allowed: hosts.value.split(/[\s,;]+/).filter(Boolean) }) }); hosts.value = r.allowed.join('\n'); markSaved(save); toast(t('Réglage enregistré')); } catch (e) { fail(e); }
  } }, t('Enregistrer'));
  const sync = () => { hosts.disabled = mode.value !== 'list'; };
  mode.onchange = sync;
  whenShown(mode, () => api('/api/admin/settings').then((r) => { mode.value = r.servers; hosts.value = r.allowed.join('\n'); save.disabled = false; sync(); }).catch(fail));
  return [
    statusPanel(),
    h('p.muted', t('Vous créez les personnes qui peuvent se connecter à Harfang. Chacune ajoute ensuite ses propres comptes de courriel, que vous ne pouvez pas lire.')),
    list,
    h('div', h('button.btn.primary', { type: 'button', onclick: () => userDialog(null, load) }, icon('plus', 16), t('Créer une personne'))),
    inviteSetting(load),
    h('div.setting.col', { 'data-save': '' }, h('span.setting-label', t('Serveurs de courriel permis'), h('small', t('S’applique aux personnes qui ne sont pas administrateurs. Un nom de serveur par ligne ; pour Gmail ou iCloud, indiquez le serveur de réception et celui d’envoi.'))),
      mode, hosts, h('div', save)),
    h('div.setting.col', h('span.setting-label', t('Sauvegarde'), h('small', t('Une copie de la base de Harfang : personnes, comptes de courriel et réglages de sécurité. Les mots de passe y restent chiffrés. « Restaurer » remplace la base actuelle par celle d’un fichier.'))),
      h('div.btn-row', h('a.btn', { href: '/api/admin/backup', download: '' }, icon('download', 16), t('Télécharger la sauvegarde')),
        h('button.btn', { type: 'button', onclick: restoreDialog }, t('Restaurer une sauvegarde…')))),
    backupList(),
    copySetting(),
    loginLog(),
  ];
}
// État du service, pour l'administrateur : tout va-t-il bien, sans lire les journaux du conteneur ?
function statusPanel() {
  const box = h('div.setting.col', h('span.setting-label', t('État du service')), h('p.muted', t('Chargement…')));
  const since = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 60 ? t('{0} min', m) : m < 2880 ? t('{0} h', Math.round(m / 60)) : t('{0} jours', Math.round(m / 1440)); };
  whenShown(box, () => api('/api/admin/status').then((s) => {
    const tile = (label, value) => h('div.stat', h('small', label), h('b', String(value)));
    box.replaceChildren(h('span.setting-label', t('État du service')),
      h('div.stats', tile(t('Version'), s.version), tile(t('En marche depuis'), since(s.started)), tile(t('Mémoire'), fmtSize(s.memory)),
        tile(t('Personnes'), s.people), tile(t('Comptes à l’écoute'), s.listening), tile(t('Appareils abonnés'), s.devices)),
      ...(s.newer ? [newerLine(s.newer)] : []),
      h('details', h('summary', t('Dernières notifications envoyées ({0})', s.pushes.length)),
        h('div.log-list', s.pushes.length ? s.pushes.map((p) => h('div.log-row', h('time', fullDate(new Date(p.at).toISOString())), h('b', p.who), h('span', t('{0} appareil(s)', p.devices)), h('small', ''))) : h('p.muted', t('Aucune depuis le démarrage.')))),
      h('details', { open: s.issues.length > 0 && s.issues.length < 6 ? '' : null }, h('summary', t('Avertissements récents ({0})', s.issues.length)),
        h('div.log-list', s.issues.length ? s.issues.map((i) => h('div.log-row', { class: i.level === 'error' ? 'is-bad' : '' }, h('time', fullDate(new Date(i.at).toISOString())), h('b', i.event), h('span', i.detail), h('small', i.who))) : h('p.muted', t('Aucun depuis le démarrage.')))),
      speedBlock(s.speed || []));
  }).catch((e) => box.replaceChildren(h('p.form-error', t(e.message)))));
  return box;
}
// La vitesse que vivent les personnes, par serveur de courriel (voir lib/vitesse.js) : le temps habituel, et celui des mauvais
// jours ; entre parenthèses, la part de Harfang et du serveur de courriel.
const SPEED_NAMES = { demarrage: 'Ouvrir Harfang', liste: 'Afficher une liste', ouverture: 'Ouvrir un courriel', recherche: 'Chercher', envoi: 'Envoyer' };
function speedBlock(list) {
  const sec = (ms) => t('{0} s', new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ms / 1000));
  const cell = (k, q) => h('td', k.page ? sec(k.page[q]) : '', k.server ? h('small', (k.page ? ' ' : '') + '(' + sec(k.server[q]) + ')') : '');
  return h('details.speed', { open: list.length ? '' : null }, h('summary', t('Vitesse, dernières 24 heures')),
    list.length ? h('p.muted', t('Ce que les personnes attendent, mesuré dans leur navigateur ; entre parenthèses, la part de Harfang et du serveur de courriel. « Lent » : neuf fois sur dix, on attend moins que cela.')) : h('p.muted', t('Rien de mesuré encore.')),
    ...list.map((x) => h('div.speed-host', h('b', x.host),
      x.kinds.length ? h('table.speed-table', h('thead', h('tr', h('th', { scope: 'col' }, h('span.sr', t('Demande'))), h('th', { scope: 'col' }, t('Habituel')), h('th', { scope: 'col' }, t('Lent')), h('th', { scope: 'col' }, t('Fois')))),
        h('tbody', x.kinds.map((k) => h('tr', h('th', { scope: 'row' }, t(SPEED_NAMES[k.kind] || k.kind)), cell(k, 'med'), cell(k, 'p90'), h('td', String((k.page || k.server).n)))))) : null,
      x.cold ? h('p.muted', t('Première liste après le démarrage de Harfang : {0}, le {1}.', sec(x.cold.ms), fullDate(new Date(x.cold.at).toISOString()))) : null)));
}
// Restauration : remplace toute la base. On redemande le mot de passe, et tout le monde devra se reconnecter.
function restoreDialog() {
  const file = h('input.field', { type: 'file', accept: '.db', required: true });
  const pass = h('input.field', { type: 'password', autocomplete: 'current-password', required: true });
  modal(t('Restaurer une sauvegarde'), [
    h('p', t('La base actuelle — personnes, comptes de courriel, réglages de sécurité — sera remplacée par celle du fichier. Tout le monde devra se reconnecter. L’ancienne base est gardée dans le volume, sous le nom harfang.db.avant-restauration.')),
    h('label.stack', h('span', t('Fichier de sauvegarde')), file), h('label.stack', h('span', t('Votre mot de passe Harfang')), pass),
  ], t('Restaurer'), async () => {
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(pass.value))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await api('/api/admin/restore', { method: 'POST', body: file.files[0], headers: { 'Content-Type': 'application/octet-stream', 'X-Harfang-Password': b64 } });
    location.reload();
  });
}
// Les sauvegardes que Harfang fait de lui-même, chaque nuit.
function backupList() {
  const box = h('div.acct-list', h('p.muted', t('Chargement…')));
  const day = (d) => new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d + 'T12:00:00'));
  const paint = ({ list, off, error }) => box.replaceChildren(...[
    off && h('p.muted', t('La sauvegarde automatique est désactivée (BACKUP=off).')),
    error && h('p.form-error', t('La dernière sauvegarde a échoué : {0}', error)),
    ...list.map((x) => h('div.acct-row', h('span.acct-row-text', h('b', day(x.day)), h('small', fmtSize(x.size))),
      h('a.btn', { href: '/api/admin/backups/' + x.name, download: '', 'aria-label': t('Télécharger la sauvegarde du {0}', day(x.day)) }, icon('download', 16)),
      h('button.btn', { type: 'button', onclick: () => restoreKept(x, day(x.day)) }, t('Y revenir…')))),
    !list.length && h('p.muted', t('Aucune pour l’instant : la première se fera cette nuit.')),
  ].filter(Boolean));
  const ask = (method = 'GET') => api('/api/admin/backups', { method }).then(paint);
  whenShown(box, () => ask().catch((e) => box.replaceChildren(h('p.form-error', t(e.message)))));
  const now = h('button.btn', { type: 'button', onclick: async () => { now.disabled = true; try { await ask('POST'); toast(t('Sauvegarde faite')); } catch (e) { fail(e); } now.disabled = false; } }, icon('plus', 16), t('Sauvegarder maintenant'));
  return h('div.setting.col', h('span.setting-label', t('Sauvegardes automatiques'), h('small', t('Chaque nuit, dans le dossier de données (« sauvegardes ») : la base et les réglages de chacun. Les sept derniers jours et quatre dimanches sont gardés. Pour survivre à une panne de disque, faites-les copier ailleurs (ci-dessous).'))), box, h('div', now));
}
// La copie des sauvegardes ailleurs : un dossier (un autre disque, un partage du réseau monté dans le conteneur) ou un serveur
// WebDAV, chiffrée au besoin d'une phrase de passe (voir lib/backup.js). Ni le mot de passe WebDAV ni la phrase ne reviennent ici.
function copySetting() {
  const box = h('div.setting.col', h('span.setting-label', t('Copie ailleurs')), h('p.muted', t('Chargement…')));
  const paint = (c) => {
    const to = h('input.field', { type: 'text', value: c.to, maxlength: '500', spellcheck: 'false', autocomplete: 'off', 'aria-label': t('Où copier'), placeholder: t('/copies, ou https://… pour un serveur WebDAV') });
    const user = h('input.field', { type: 'text', value: c.user, maxlength: '200', autocomplete: 'off', 'aria-label': t('Nom d’utilisateur WebDAV'), placeholder: t('Nom d’utilisateur WebDAV') });
    const pass = h('input.field', { type: 'password', autocomplete: 'new-password', 'aria-label': t('Mot de passe WebDAV'), placeholder: c.hasPassword ? t('Mot de passe WebDAV (inchangé)') : t('Mot de passe WebDAV') });
    const phrase = h('input.field', { type: 'password', autocomplete: 'new-password', 'aria-label': t('Phrase de passe'), placeholder: c.encrypted ? t('Phrase de passe (inchangée)') : t('Phrase de passe, 12 caractères ou plus (facultative)') });
    const drop = c.encrypted ? h('input.check', { type: 'checkbox' }) : null;
    const confirm = h('input.field', { type: 'password', autocomplete: 'current-password', 'aria-label': t('Votre mot de passe Harfang'), placeholder: t('Votre mot de passe Harfang, pour confirmer') });
    const dav = h('div.two', user, pass);
    const sync = () => { dav.hidden = !/^https?:\/\//i.test(to.value.trim()); };
    to.addEventListener('input', sync); sync();
    const send = async (btn, body) => {
      btn.disabled = true;
      try { paint(await api('/api/admin/backup-copy', { method: 'PUT', body: JSON.stringify({ ...body, confirm: confirm.value }) })); toast(t('Réglage enregistré')); } catch (e) { fail(e); btn.disabled = false; }
    };
    const save = h('button.btn.primary', { type: 'button', onclick: () => send(save, { to: to.value, user: user.value, ...(pass.value ? { password: pass.value } : {}), ...(phrase.value ? { passphrase: phrase.value } : {}), ...(drop?.checked ? { dropPassphrase: true } : {}) }) }, t('Enregistrer'));
    const stop = c.set && c.editable ? h('button.btn', { type: 'button', onclick: () => send(stop, { to: '' }) }, t('Ne plus copier')) : null;
    const now = c.set ? h('button.btn', { type: 'button', onclick: async () => {
      now.disabled = true;
      try { const r = await api('/api/admin/backup-copy', { method: 'POST' }); paint(r); if (r.last?.error) toast(t('La copie a échoué : {0}.', t(r.last.error)), { error: true }); else toast(t('Copie faite')); } catch (e) { fail(e); now.disabled = false; }
    } }, t('Copier maintenant')) : null;
    const last = c.last || {};
    box.replaceChildren(...[
      h('span.setting-label', t('Copie ailleurs'), h('small', t('Chaque nuit, la sauvegarde part aussi ailleurs — un autre disque, un partage du réseau ou un autre serveur — et survit ainsi à la perte de celui-ci. Un chemin (/copies) est un dossier monté dans le conteneur (voir la documentation) ; une adresse https:// est un serveur WebDAV (Nextcloud, un NAS…). Avec une phrase de passe, les copies sont chiffrées et ne s’ouvrent pas sans elle : gardez-la ailleurs.'))),
      c.env ? h('p.muted', t('Réglée par l’environnement (BACKUP_COPY) : {0}.', c.where || c.to)) : null,
      c.broken ? h('p.form-error', t('Ce réglage ne s’ouvre plus (la clé du serveur a changé) : refaites-le.')) : null,
      last.error ? h('p.form-error', t('La dernière copie a échoué : {0}. Harfang réessaie toutes les heures.', t(last.error)))
        : last.at ? h('p.muted', t('Dernière copie : {0}, {1}, vers {2}.', fullDate(new Date(last.at).toISOString()), fmtSize(last.size), last.where) + (last.encrypted ? ' ' + t('Chiffrée.') : ''))
          : c.set ? h('p.muted', t('Aucune copie encore.')) : null,
      ...(c.editable ? [to, dav, phrase, drop && h('label.inline', drop, h('span', t('Ne plus chiffrer les copies'))), confirm, h('div.btn-row', save, now, stop)] : [now && h('div.btn-row', now)]),
    ].filter(Boolean));
  };
  whenShown(box, () => api('/api/admin/backup-copy').then(paint).catch((e) => box.replaceChildren(h('p.form-error', t(e.message)))));
  return box;
}
// L'administrateur apprend, en ouvrant Harfang, qu'une copie ailleurs a échoué : une fois par jour d'échec.
export async function copyAlert(open) {
  let c;
  try { c = await api('/api/admin/backup-copy'); } catch { return; }
  const last = c?.last || {};
  if (!last.error || !last.failed) return;
  let seen = '';
  try { seen = localStorage.getItem('harfang.copie-vue') || ''; } catch { /* sans mémoire : on le redira */ }
  if (seen === last.failed) return;
  try { localStorage.setItem('harfang.copie-vue', last.failed); } catch { /* idem */ }
  toast(t('La copie des sauvegardes a échoué : {0}.', t(last.error)), { error: true, timeout: 15000, action: { label: t('Voir'), fn: open } });
}
function restoreKept(x, label) {
  const pass = h('input.field', { type: 'password', autocomplete: 'current-password', required: true });
  modal(t('Revenir à cette sauvegarde'), [
    h('p', t('La base actuelle sera remplacée par celle du {0}. Tout le monde devra se reconnecter. L’ancienne base est gardée dans le volume, sous le nom harfang.db.avant-restauration.', label)),
    h('label.stack', h('span', t('Votre mot de passe Harfang')), pass),
  ], t('Y revenir'), async () => {
    await api(`/api/admin/backups/${x.name}/restore`, { method: 'POST', body: JSON.stringify({ password: pass.value }) });
    location.reload();
  });
}
function inviteSetting() {
  const list = h('div.acct-list');
  const load = async () => {
    try {
      const { invites } = await api('/api/admin/invites');
      list.replaceChildren(...invites.map((i) => h('div.acct-row', h('span.acct-row-text', h('b', i.note || t('Invitation')), h('small', t('valable jusqu’au {0}', fullDate(new Date(i.expires).toISOString())))),
        h('button.btn', { type: 'button', onclick: async () => { try { await api(`/api/admin/invites/${i.id}`, { method: 'DELETE' }); load(); } catch (e) { fail(e); } } }, t('Annuler l’invitation')))));
    } catch {}
  };
  whenShown(list, load);
  const note = h('input.field', { type: 'text', maxlength: '120', placeholder: t('Pour qui ? (facultatif)') });
  const out = h('p.totp-key', { hidden: true });
  return h('div.setting.col', h('span.setting-label', t('Inviter par lien'), h('small', t('La personne invitée choisit elle-même son nom d’utilisateur et son mot de passe. Le lien sert une fois et expire après sept jours.'))),
    h('div.two', note, h('button.btn', { type: 'button', onclick: async () => {
      try {
        const r = await api('/api/admin/invites', { method: 'POST', body: JSON.stringify({ role: 'user', note: note.value }) });
        const link = location.origin + r.path;
        out.hidden = false; out.textContent = link; note.value = '';
        copyText(link, t('Lien copié'), true); // il est aussi affiché
        load();
      } catch (e) { fail(e); }
    } }, t('Créer un lien d’invitation'))), out, list);
}
function loginLog() {
  const body = h('div.log-list', h('p.muted', t('Chargement…')));
  const box = h('details.setting.col', { ontoggle: async () => {
    if (!box.open) return;
    try {
      const { logins } = await api('/api/admin/logins');
      body.replaceChildren(...(logins.length ? logins.map((l) => h('div.log-row', { class: l.ok ? '' : 'is-bad' }, h('time', fullDate(new Date(l.at).toISOString())), h('b', l.name), h('span', l.ok ? t('connexion réussie') : t('connexion refusée')), h('small', l.ip))) : [h('p.muted', t('Aucune connexion enregistrée.'))]));
    } catch (e) { body.replaceChildren(h('p.form-error', t(e.message))); }
  } }, h('summary.setting-label', t('Journal des connexions')), body);
  return box;
}
function userDialog(u, done) {
  const self = u?.id === L.user.id;
  const name = h('input.field', { type: 'text', value: u?.name || '', required: true, disabled: !!u, autocapitalize: 'none', spellcheck: 'false', minlength: '2', maxlength: '64' });
  const display = h('input.field', { type: 'text', value: u?.display || '', maxlength: '120' });
  const pass = h('input.field', { type: 'password', autocomplete: 'new-password', minlength: '10', required: !u, placeholder: u ? t('Inchangé') : '' });
  const role = h('select.field', { disabled: self }, h('option', { value: 'user' }, t('Personne')), h('option', { value: 'admin' }, t('Administrateur')));
  role.value = u?.role || 'user';
  const off = h('input.check', { type: 'checkbox', checked: !!u?.disabled, disabled: self });
  const noTotp = h('input.check', { type: 'checkbox' });
  const remove = u && !self && h('button.btn.danger.left', { type: 'button', onclick: async () => {
    if (!(await confirmDialog(t('Supprimer {0} ?', u.name), t('Son accès à Harfang et ses comptes de courriel enregistrés ici sont supprimés. Ses courriels restent sur leurs serveurs.'), t('Supprimer')))) return;
    try { await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }); dlg.close(); done(); } catch (e) { fail(e); }
  } }, t('Supprimer'));
  const dlg = modal(u ? t('Régler la personne') : t('Créer une personne'), [
    h('div.two', h('label.stack', h('span', t('Nom d’utilisateur')), name), h('label.stack', h('span', t('Nom')), display)),
    h('label.stack', h('span', u ? t('Nouveau mot de passe (réinitialisation)') : t('Mot de passe (10 caractères ou plus)')), pass),
    u && !self && h('p.muted', t('Réinitialiser le mot de passe efface les mots de passe de courriel de cette personne : elle devra les saisir de nouveau.')),
    h('div.two', h('label.stack', h('span', t('Rôle')), role), u && h('label.inline', off, h('span', t('Compte désactivé')))),
    u?.totp && !self && h('label.inline', noTotp, h('span', t('Retirer sa validation en deux étapes (téléphone perdu)'))),
  ], u ? t('Enregistrer') : t('Créer'), async () => {
    if (u) await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ display: display.value, ...(noTotp.checked ? { totp: false } : {}), ...(self ? {} : { role: role.value, disabled: off.checked }), ...(pass.value && !self ? { password: pass.value } : {}) }) });
    else await api('/api/admin/users', { method: 'POST', body: JSON.stringify({ username: name.value, display: display.value, password: pass.value, role: role.value }) });
    done();
  }, remove ? [remove] : []);
  if (self) pass.disabled = true;
}
