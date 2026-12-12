// Harfang — application : connexion, dossiers, liste, lecture, actions.
import { h, icon, ibtn, t, toast, copyText, menu, closeMenu, dialog, escapeHtml, confirmDialog, promptDialog, prefs, savePrefs, applyPrefs, shortDate, fullDate, dateGroup, who, avatar, hueOf, skinNow, debounce, lang, locale, pullPrefs, refreshPrefs, onPrefs, ownPrefs, adoptDevice, undoLabel, scopePrefs, keepFocus, dayToUtc } from './ui.js';
import { allCards, api, early, jmap, bind, setEmails, ref, blobUrl, dropStale, hurried, onOther, onUnauthorized, setCaps, setWho, has, CAP, diag, trace, setAccount, setViewed, mailPath } from './jmap.js';
import { netDown, onNet, onWake, retryNow } from './net.js';
import { follow } from './live.js';
import { dropRescue, findRescue } from './rescue.js';
import { L, accountBar, navHead, refreshUnread, localSections, mountUnified, takePendingOpen, repaintBars, accountDialog, COLORS, copyAlert, unreadIn } from './local.js';
import { tellNewer } from './nouvelle.js';
import { tellNews, newsHooks } from './nouveautes.js';
import { alignRules, followFolders, hasRules, initRules, isSafe, ownRules } from './rules.js';
import { isAway, readAway, writeAway } from './absence.js';
import { catKw } from './ruleset.js';
import { openSettings as openSettingsDialog, settingsTabs } from './settings.js';
import { openPalette } from './palette.js';
import { dayButton, dayPanel, toggleDay } from './journee.js';
import { newStep, runStep, stepByKey, stepItems, stepKeyHint, stepsHere, stepsMenu } from './etapes.js';
import { mountContacts } from './contacts.js';
import { cardName, isGroup, peopleOf } from './fiches.js';
import { photoInto } from './photos.js';
import { applyChoices, pushSupported, enablePush, disablePush, reportPush, rules, setBadge, setKnownPeople, showHere, shownNotices } from './push.js';
import { ZONE, readAlarms, reminded, tellAlarm, watchReminders } from './reminders.js';
import { boxWanted, codeIn, fromWanted, notice, quietNow } from './notice.js';
import { mountCalendar } from './calendar.js';
import { attachPull, attachSwipe } from './gestures.js';
import { plainCopy } from './paste.js';
import { bootLocal, renderLogin, renderProblem, signInAgain, signOut, signedOut } from './login.js';
import { closeReader, imagesAllowed, newest, openRow, refreshOpenThread, renderReader, renderThreadHead } from './reader.js';
import { setRelay } from './mailview.js';
import { loadLanguages } from './traduction.js';
import { newslettersDialog } from './newsletters.js';
import { makeRoom, roomWarning } from './place.js';
import { filesDialog } from './fichiers.js';
import { screenDialog, screenNote, screening, setScreening, sweepScreen } from './trier.js';
import { shownOf } from './reagir.js';
import { canShareBox, canShareCal, shareBox, shareCal } from './partage.js';
import { media, px, say, textZoom } from './acces.js';
import { exportBox, importDialog } from './bulk.js';
import { passRows, passable } from './passage.js';
import { applyTidy, tidyDialog, tidyFor } from './menage.js';
import { scheduledDialog } from './scheduled.js';
import { checkNudges, nudgeNote, nudgeSoon, nudgeable, nudgesDialog } from './nudge.js';
import { TODO, dueKey, dueOf, isTodo } from './afaire.js';
import { checkTodos, dueLabel, dueTag, groupName, todoIn, todoMenu, todoNote, todoSoon, todoSource, todoable, watchTodos } from './todo.js';
import { mountTasks, taskFromMail, taskSource, tasksHere } from './taches.js';
import { assistantOn, askSearch, byWhom } from './assistant.js';
import { nudgeAt, nudgeDue } from './relance.js';
import { snoozeBox, snoozeMenu, snoozedUntil, unsnoozed, wakeSnoozed } from './snooze.js';
import { IMPORTANCE, PRIORITY, RECEIPT } from './mdn.js';
import { sweepIgnored } from './ignore.js';
import { backCheck, followBack } from './back.js';
import { createComposer, parseMailto, sameHouse } from './compose.js';
import { caught, keepApp, keptSince, lastingSession, notKept, noteBoxes, offline, offlineAble, offlineState, setLasting, onKept, resume, sessionOver, setOffline, settle, stockSoon } from './horsligne.js';
import { refreshWaiting, setAside, waiting, waitingDialog, waitingNote } from './attente.js';
import { wipe } from './reserve.js';
import { highlightIn, pieces, termsOf } from './find.js';
import { plain } from './vcard.js';
import { openedNow, stopwatch } from './vitesse.js';

export const app = document.getElementById('app');
export const LOGO = new URL('./logo.svg', import.meta.url).href; // le harfang, pour les grandes tailles
const ICON = new URL('./icon.svg', import.meta.url).href; // l'enveloppe au flocon, pour les petites
const PAGE = 50;
const ROLES = ['inbox', 'drafts', 'sent', 'archive', 'junk', 'trash'];
const ROLE_NAME = { inbox: 'Boîte de réception', drafts: 'Brouillons', sent: 'Éléments envoyés', archive: 'Archives', junk: 'Courrier indésirable', trash: 'Éléments supprimés' };
const ROLE_ICON = { inbox: 'inbox', drafts: 'draft', sent: 'send', archive: 'archive', junk: 'junk', trash: 'trash' };
const LIST_PROPS = ['threadId', 'mailboxIds', 'keywords', 'from', 'to', 'subject', 'receivedAt', 'preview', 'hasAttachment', 'size'];
export const FULL_PROPS = ['threadId', 'mailboxIds', 'keywords', 'from', 'sender', 'to', 'cc', 'bcc', 'replyTo', 'subject', 'receivedAt', 'sentAt', 'preview', 'hasAttachment',
  'messageId', 'inReplyTo', 'references', 'blobId', 'bodyValues', 'htmlBody', 'textBody', 'attachments'];

const PIN = '$pinned';
export const BACK = 'harfang-back'; // de retour d'un report (voir snooze.js)
const BACK_DAYS = 3;                // … lu depuis longtemps, il reprend sa place
// Catégories de couleur : des mots-clés sur le serveur ; les noms se changent dans les réglages.
export const CATS = [['red', 'Rouge', '#d8453f'], ['orange', 'Orange', '#d9822b'], ['yellow', 'Jaune', '#c9a400'], ['green', 'Vert', '#2f9e5b'], ['blue', 'Bleu', '#3b7ddd'], ['purple', 'Violet', '#8a5bd6']];
export { catKw };
export const catName = (key) => prefs.catNames[key] || t(CATS.find((c) => c[0] === key)?.[1] || key);
export const catColor = (key) => CATS.find((c) => c[0] === key)?.[2] || '#888';
export const UNSUB = 'header:List-Unsubscribe:asURLs', AUTH = 'header:Authentication-Results:all', LIST_ID = 'header:List-Id:asText';
// Ces en-têtes (désabonnement, authentification, importance, accusé de lecture) sont un plus : un serveur qui les refuse donne
// le message sans eux. « run » reçoit la liste des propriétés à demander.
const HEADS = [UNSUB, AUTH, IMPORTANCE, PRIORITY, RECEIPT, LIST_ID];
export async function withHeads(run, props = FULL_PROPS) {
  try { return await run(S.headersOk ? [...props, ...HEADS] : props); }
  catch (err) { if (!S.headersOk || err.auth || err.net || err.type === 'requestTooLarge') throw err; S.headersOk = false; return run(props); }
}
export const S = {
  pos: 0, cat: null, view: 'mail', headersOk: true,
  session: null, acc: '', identities: [], boxes: new Map(), boxId: null,
  filter: 'all', search: '', searchAll: false, gmailCat: '', // gmailCat : l'onglet de Gmail choisi (voir « gmailTabs »)
  rows: [], total: 0, loading: false, sel: new Set(), whole: false, wholeTotal: 0, wholeAt: 0, work: '', noKeywords: false, openId: null, anchor: null, thread: null,
  searching: null, skipped: 0, // recherche qui se poursuit côté serveur (IMAP), et dossiers qu'elle n'a pas pu lire
  listToken: 0, readToken: 0, imagesOk: new Set(), dragging: null, started: false,
  gen: 0, // change à chaque ouverture de compte : une réponse qui arrive trop tard est reconnue et ignorée
  frames: new Map(), // hauteur connue de chaque message affiché
  calm: null,        // messages dont on a masqué l'avertissement (voir reader.js)
  read: new Map(),   // conversations déjà lues depuis l'ouverture de la page (voir reader.js)
  cards: new Map(),  // adresse → { id, name } : les fiches du carnet
  groups: [],        // les groupes du carnet : { id, name, people : [{ name, email }] }
  away: null,        // la réponse d'absence, si elle répond en ce moment
  nudges: 0,         // messages envoyés restés sans réponse, l'heure du rappel passée
  todo: false,       // la liste montre ce qui est à faire, de tous les dossiers
  due: null,         // ce qui est à faire : { late, today, all } (voir todo.js)
  kept: false,       // la liste vient de ce que l'appareil garde (voir horsligne.js)
};
export const els = {};
export let composer;
// Une fenêtre de rédaction (voir « popOut » dans compose.js) : le brouillon qu'elle reprend, seul, sur toute la fenêtre. Elle
// ne fait rien de ce que fait déjà la fenêtre principale (rappels, notifications, tris, avis).
const ALONE = (() => { const id = new URLSearchParams(location.search).get('brouillon') || ''; return id.length <= 300 ? id : ''; })();
if (ALONE) document.body.classList.add('alone');
// Ces seuils suivent la taille du texte (voir acces.js), comme ceux de la feuille de style.
const mobile = media('(max-width: 860px)');
const low = media('(max-height: 580px)'); // téléphone couché : une petite fenêtre n'aurait pas de place pour le texte
const canHover = matchMedia('(hover: hover)');
// Le fil n'a qu'une colonne : un message s'y ouvre à la place de la liste, comme sans volet de lecture.
const onePane = () => mobile.matches || prefs.pane === 'off' || skinNow() === 'fil';
const darkMq = matchMedia('(prefers-color-scheme: dark)');
export const isDark = () => prefs.theme === 'dark' || (prefs.theme === 'auto' && darkMq.matches);
export const fail = (e) => { trace.warn('action impossible :', e?.message || e); if (!e?.auth) toast(t(e?.message || 'Erreur'), { error: true }); };

// ---------- carnet d'adresses appris ----------
// Les personnes à qui on a écrit, et celles du carnet du serveur. Surtout pas celles qui écrivent : il suffirait d'un message, même
// indésirable, signé du nom d'un proche, pour que l'adresse d'un imposteur se glisse en tête des suggestions.
// Il est à la personne connectée : une autre, sur le même navigateur, ne reçoit pas ses correspondants en suggestions.
const PEOPLE = 5000; // gardées d'une visite à l'autre
let contacts = new Map(), byName = null, learned = {};
const saveContacts = debounce(() => { if (!S.leaving) try { localStorage.setItem('harfang.contacts', JSON.stringify({ owner: prefs.owner, v: 2, learned, list: [...contacts].slice(-PEOPLE) })); } catch {} }, 1500);
function loadContacts() {
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem('harfang.contacts') || 'null'); } catch {}
  // Les anciens carnets (« v » absent) contenaient aussi les expéditeurs : ils ne sont pas repris.
  const good = kept?.owner === prefs.owner && kept.v === 2, list = good ? kept.list : [];
  learned = (good && kept.learned) || {};
  try { contacts = new Map(list); } catch { contacts = new Map(); }
  byName = null;
  if (!list.length) { try { localStorage.removeItem('harfang.contacts'); } catch {} }
}
// Les fiches du carnet : leurs adresses servent de suggestions, et l'on sait qui y est.
export const cardOf = (email) => S.cards.get(String(email || '').toLowerCase());
export function noteCard(c) {
  if (isGroup(c)) return;
  const name = c.name?.full || (c.name?.components || []).map((x) => x.value).join(' '), list = Object.values(c.emails || {}).map((e) => e.address).filter(Boolean);
  for (const email of list) S.cards.set(email.toLowerCase(), { id: c.id, name });
  remember(list.map((email) => ({ name, email })));
}
// Les groupes servent aussi à écrire : leur nom, dans « À », devient l'adresse de chacun. Les lignes déjà dessinées montrent
// ensuite la photo de qui est dans le carnet.
const noteCards = (cards) => {
  S.cards = new Map(); cards.forEach(noteCard);
  S.groups = cards.filter(isGroup).map((g) => ({ id: g.id, name: cardName(g), people: peopleOf(g, cards) })).filter((g) => g.name);
  if (S.rows.length) renderRows();
};
// L'avatar d'une personne : sa photo, si elle est dans le carnet et en a une.
export function face(a, size = '') {
  const el = avatar(a, size), card = cardOf(a?.email);
  if (card && has(CAP.contacts) && document.documentElement.dataset.avatars !== 'off') photoInto(el, homeAcc(), card.id);
  return el;
}
export const openContact = (id) => setView('contacts', false, { select: id });
// Écrire au nom d'une boîte partagée : la copie de ce qui part va à ses éléments envoyés, s'il y en a.
function sentFor(email) {
  const e = String(email || '').trim().toLowerCase(), b = e && [...S.boxes.values()].find((x) => x.shared && x.shared.toLowerCase() === e && x.sharedRole === 'sent');
  return b?.id || role('sent')?.id || '';
}
export function searchFrom(email) {
  S.searchAll = true;
  if (onePane()) closeReader();
  runSearch('de:' + email);
}
export function remember(list) {
  for (const a of list || []) {
    if (!a?.email) continue;
    const k = a.email.toLowerCase();
    if (!contacts.has(k) || (a.name && !contacts.get(k))) { contacts.set(k, a.name || ''); byName = null; saveContacts(); }
  }
}
// Un appareil neuf ne sait rien : les destinataires des messages envoyés servent de départ. La première fois, on remonte loin, par
// pages, sans presser le serveur ; on revient ensuite chaque jour aux plus récents.
const SENT_PAGE = 200, SENT_DEEP = 10;
async function learnSent() {
  const sent = role('sent'), gen = S.gen, acc = S.acc, run = bind(), key = L.active ? L.active.id + ':' + acc : acc, had = learned[key], deep = !had?.deep;
  if (!sent || (!deep && Date.now() - had.at < 86400e3)) return;
  for (let page = 0; page < (deep ? SENT_DEEP : 1); page++) {
    if (page) await new Promise((r) => setTimeout(r, 1500));
    const r = gen === S.gen && await run([['Email/query', { accountId: acc, filter: { inMailbox: sent.id }, sort: SORTS.date, position: page * SENT_PAGE, limit: SENT_PAGE }, 'q'],
      ['Email/get', { accountId: acc, '#ids': ref('q', 'Email/query', '/ids'), properties: ['to', 'cc'] }, 'e']]);
    if (!r || gen !== S.gen) return;
    // Ceux qu'on avait déjà restent les plus proches ; leur nom, lui, est celui du message le plus récent.
    const before = contacts;
    contacts = new Map();
    for (const e of r.e.list.reverse()) remember([...(e.to || []), ...(e.cc || [])].slice(0, 30));
    for (const [k, v] of before) { const name = page ? v || contacts.get(k) || '' : contacts.get(k) || v; contacts.delete(k); contacts.set(k, name); }
    byName = null;
    saveContacts();
    if (r.q.ids.length < SENT_PAGE) break;
  }
  learned[key] = { at: Date.now(), deep: true };
  saveContacts();
  // Les notifications qui ne viennent que de personnes connues suivent.
  if (deep && prefs.pushOn && prefs.notifPeople === 'known') applyChoices(S.session.vapidKey).catch(() => {});
}
// Connaît-on cette adresse ? Une des nôtres, une fiche, ou quelqu'un à qui on a déjà écrit.
export const knownAddr = (email) => { const k = String(email || '').toLowerCase(); return contacts.has(k) || S.identities.some((i) => i.email?.toLowerCase() === k) || isSafe(k); };
// Quelqu'un que l'on connaît sous ce nom, mais à une autre adresse. Un nom d'un seul mot est trop courant pour en dire quoi que ce soit.
// (Ni celui d'un service : bien des maisons ont le leur.)
const SERVICE = /\b(?:services?|support|soutien|aide|help|info|infos|client|clients|clientele|customers?|comptes?|accounts?|equipe|team|no ?reply|ne pas repondre|notifications?|alertes?|alerts?|facturation|factures?|billing|ventes?|sales|accueil|reception|secretariat|administration|admin|direction|bureau|office|centre|center|infolettres?|newsletters?|nouvelles|news|securite|security|contact|rendez vous|reservations?|boutique|store|shop|webmestre|webmaster|postmaster)\b/;
export function knownAs(a) {
  const plainName = (x) => plain(x).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), name = plainName(a?.name || '');
  if (!name.includes(' ') || SERVICE.test(name) || !a.email || knownAddr(a.email)) return '';
  if (!byName) { byName = new Map(); for (const [email, n] of contacts) { const k = n && plainName(n); if (k) byName.set(k, [...(byName.get(k) || []), email]); } }
  const usual = byName.get(name) || [];
  return usual.some((x) => sameHouse(x, a.email)) ? '' : usual[0] || '';
}

// ---------- dossiers ----------
export const role = (name) => [...S.boxes.values()].find((b) => b.role === name);
// Une boîte partagée (« info@… », sur un serveur IMAP) a ses propres dossiers : ce qu'on y archive ou y supprime y reste, si elle
// a de quoi le recevoir.
const roleOf = (b) => (b?.shared ? b.sharedRole : b?.role);
const theirRole = (name) => { const b = S.boxes.get(S.boxId); return b?.shared ? [...S.boxes.values()].find((x) => x.shared === b.shared && x.sharedRole === name) : null; };
// Où ranger ce qu'on archive : le dossier d'archives, sinon « Tous les messages » (Gmail), sinon un dossier de ce
// nom, au premier niveau (que certains serveurs rangent sous la boîte de réception). Dans une boîte partagée, ses archives à elle :
// ce qu'on y archive ne la quitte pas pour la vôtre.
const ownArchive = () => role('archive') || role('all') || [...S.boxes.values()].find((b) => !b.role && !b.shared && /^archives?$/i.test(b.name) && (!b.parentId || S.boxes.get(b.parentId)?.role === 'inbox'));
export const archiveBox = () => (S.boxes.get(S.boxId)?.shared ? theirRole('archive') : ownArchive());
// Où archiver un message précis, d'après le dossier où il est (et non celui qu'on regarde).
const archiveOf = (m) => {
  const shared = Object.keys(m?.mailboxIds || {}).map((id) => S.boxes.get(id)).find((b) => b?.shared)?.shared;
  return shared ? [...S.boxes.values()].find((x) => x.shared === shared && x.sharedRole === 'archive') : ownArchive();
};
const shortName = (b) => (ROLE_NAME[roleOf(b)] ? t(ROLE_NAME[roleOf(b)]) : b.name);
// Le nom d'un dossier ; celui d'une boîte partagée dit à qui elle est.
export const boxName = (b) => (!b ? '' : b.shared ? t('{0} ({1})', shortName(b), b.shared) : shortName(b));
const parentOf = (b) => (b.parentId && S.boxes.has(b.parentId) ? b.parentId : null);
// Les dossiers sous « pid » ; au premier niveau, ceux de la personne, ou ceux d'une boîte partagée (« owner »).
function childrenOf(pid, owner = '') {
  const rank = (b) => { const i = ROLES.indexOf(roleOf(b)); return i < 0 ? 99 : i; };
  return [...S.boxes.values()].filter((b) => parentOf(b) === pid && (pid || (b.shared || '') === owner))
    .sort((a, b) => rank(a) - rank(b) || (a.sortOrder || 0) - (b.sortOrder || 0) || shortName(a).localeCompare(shortName(b), locale()));
}
const owners = () => [...new Set([...S.boxes.values()].map((b) => b.shared).filter(Boolean))].sort((a, b) => a.localeCompare(b, locale()));
export function flatBoxes() {
  const out = [];
  const walk = (pid, depth, owner) => { for (const b of childrenOf(pid, owner)) { out.push({ box: b, depth }); walk(b.id, depth + 1, owner); } };
  walk(null, 0, '');
  for (const o of owners()) walk(null, 0, o);
  return out;
}
let boxesAsked = 0, boxesShown = 0; // une réponse en retard ne remplace pas celle d'une demande plus récente
export async function loadBoxes(ready = null) {
  const gen = S.gen, n = ready ? 0 : ++boxesAsked;
  const r = ready || await jmap([['Mailbox/get', { accountId: S.acc }, 'm']], [], { spare: true });
  if (gen !== S.gen || (n && n < boxesShown)) return;
  if (n) boxesShown = n;
  const known = S.boxes.get(S.boxId);
  S.boxes = new Map(r.m.list.map((b) => [b.id, b]));
  S.noKeywords = !!r.m.noKeywords; // ni épingles, ni catégories, ni reports (voir lib/imap.js)
  if (!r.spared) noteBoxes();
  const gone = S.started && known && !S.boxes.has(S.boxId);
  if (!S.boxes.has(S.boxId)) S.boxId = (role('inbox') || r.m.list[0])?.id || null;
  renderNav();
  setTitle();
  // Le dossier ouvert a été supprimé (ou, sur un serveur IMAP, renommé) ailleurs : on passe pour de bon à la boîte de
  // réception, au lieu d'en afficher le nom au-dessus d'une liste vide.
  if (gone && !S.searchAll) {
    toast(t('Le dossier « {0} » n’existe plus.', known.name));
    if (S.view === 'mail') selectBox(S.boxId); else loadList();
  }
}
// Relit les dossiers et leurs nombres. Un serveur qui tarde ou échoue (Gmail, une connexion à refaire) est redemandé un peu plus
// tard : sans cela, le titre gardait un nombre périmé jusqu'à l'actualisation suivante, plusieurs minutes après.
let boxesLater = 0;
function readBoxes(tries = 0) {
  clearTimeout(boxesLater);
  if (!S.started || netDown()) return;
  const gen = S.gen;
  loadBoxes().catch((e) => { if (!e?.auth && gen === S.gen && tries < 3) { clearTimeout(boxesLater); boxesLater = setTimeout(() => readBoxes(tries + 1), [3e3, 10e3, 30e3][tries]); } });
}
export const refreshBoxes = debounce(() => readBoxes(), 400);
// Le titre de la fenêtre : le nombre de non lus de la boîte de réception, puis ce qu'on regarde (le dossier, ou l'agenda…).
function setTitle() {
  const n = role('inbox')?.unreadEmails || 0;
  if (L.on) refreshUnreadSoon(n);
  badgeNow();
  if (ALONE) return;
  const here = S.view === 'mail' ? boxName(S.boxes.get(S.boxId)) : { calendar: t('Agenda'), tasks: t('Tâches'), contacts: t('Contacts'), all: t('Toutes les boîtes') }[S.view];
  document.title = `${n ? `(${n}) ` : ''}${here || 'Harfang'} — Harfang`;
}

export function renderNav() {
  if (!els.nav) return;
  const items = [];
  const walk = (pid, depth, owner = '', into = items) => {
    for (const b of childrenOf(pid, owner)) {
      const kids = childrenOf(b.id, owner);
      const closed = prefs.closed.includes(b.id);
      into.push(folderEl(b, depth, kids.length > 0, closed));
      if (kids.length && !closed) walk(b.id, depth + 1, owner, into);
    }
  };
  walk(null, 0);
  // Les boîtes partagées : celles d'un serveur JMAP s'ouvrent à la place de la vôtre ; celles d'un serveur IMAP montrent leurs dossiers.
  const shared = [], viewing = S.session.viewing;
  if (viewing) shared.push(ownerEl(t('Ma boîte'), 'inbox', 'home', () => openShared(null)));
  for (const x of sharedAccounts()) if (x.id !== S.acc) shared.push(ownerEl(x.name, 'users', 'acc:' + x.id, () => openShared(x.id)));
  for (const o of owners()) {
    const key = 'shared:' + o, closed = prefs.closed.includes(key), inbox = [...S.boxes.values()].find((b) => b.shared === o && b.sharedRole === 'inbox');
    const toggle = () => { prefs.closed = closed ? prefs.closed.filter((x) => x !== key) : [...prefs.closed, key]; savePrefs(); renderNav(); };
    shared.push(ownerEl(o, 'users', key, toggle, { closed, count: closed ? inbox?.unreadEmails || 0 : 0 }));
    if (!closed) walk(null, 1, o, shared);
  }
  const favs = prefs.favs.map((id) => S.boxes.get(id)).filter(Boolean), saved = savedSearches();
  keepFocus(els.nav, () => els.nav.replaceChildren(...[
    L.on && accountBar('strip'), L.on && navHead(openSettings),
    todoable() && h('div.tree', { role: 'tree', 'aria-label': t('À faire') }, todoEl()),
    favs.length > 0 && h('div.tree', { role: 'tree', 'aria-label': t('Favoris') }, h('div.nav-title', t('Favoris')), favs.map((b) => folderEl(b, 0, false, false, true))),
    saved.length > 0 && h('div.tree', { role: 'tree', 'aria-label': t('Recherches enregistrées') }, h('div.nav-title', t('Recherches')), saved.map(searchEl)),
    (favs.length > 0 || saved.length > 0 || viewing) && h('div.nav-title', viewing ? t('Boîte partagée : {0}', viewing.name) : t('Dossiers')),
    h('div.tree', { role: 'tree', 'aria-label': viewing ? t('Boîte partagée : {0}', viewing.name) : t('Dossiers') }, items),
    h('button.navlink', { type: 'button', onclick: () => newFolder(null) }, icon('folderPlus', 16), h('span', t('Nouveau dossier'))),
    shared.length > 0 && h('div.nav-title', t('Boîtes partagées')),
    shared.length > 0 && h('div.tree', { role: 'tree', 'aria-label': t('Boîtes partagées') }, shared)].filter(Boolean)));
  // Les modules se redessinent eux aussi : le clavier reste sur celui qu'on vient de choisir.
  if (els.mods) keepFocus(els.mods, () => els.mods.replaceChildren(...moduleButtons().filter(Boolean)));
  renderTabs();
}
// ----- onglets des dossiers -----
// Au-dessus de la liste : la réception, « À faire », les favoris, les dossiers de tous les jours, et celui qui est ouvert s'il
// n'en est pas. Tous les autres sont dans le tiroir « Tous les dossiers », qui s'ouvre aussi quand on y amène un message.
const TAB_NAME = { inbox: 'Réception', drafts: 'Brouillons', sent: 'Envoyés', archive: 'Archives', junk: 'Indésirables', trash: 'Corbeille' };
function tabBoxes() {
  const out = [], seen = new Set(), add = (b) => { if (b && !seen.has(b.id)) { seen.add(b.id); out.push(b); } };
  add(role('inbox'));
  for (const id of prefs.favs) add(S.boxes.get(id));
  for (const r of ['drafts', 'sent', 'archive', 'junk', 'trash']) add(role(r));
  if (!S.searchAll) add(S.boxes.get(S.boxId));
  return out;
}
function tabEl(b) {
  const active = b.id === S.boxId && !S.searchAll, r = roleOf(b), count = r === 'drafts' ? b.totalEmails : b.unreadEmails;
  const el = h('button.ftab', {
    type: 'button', 'aria-current': active ? 'page' : null, 'data-f': 'tab:' + b.id, title: boxName(b),
    onclick: () => selectBox(b.id),
    oncontextmenu: (e) => { e.preventDefault(); folderMenu(b, { x: e.clientX, y: e.clientY }); },
    ondragover: (e) => { if (S.dragging && b.id !== S.boxId) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; el.classList.add('is-drop'); } },
    ondragleave: () => el.classList.remove('is-drop'),
    ondrop: (e) => { e.preventDefault(); el.classList.remove('is-drop'); const rows = S.dragging; S.dragging = null; if (rows) moveRows(rows, b.id); },
  }, icon(ROLE_ICON[r] || 'folder', 16), h('span.ftab-name', TAB_NAME[r] && !b.shared ? t(TAB_NAME[r]) : shortName(b)),
  count ? h('span.ftab-n', { 'aria-label': r === 'drafts' ? (count > 1 ? t('{0} brouillons', count) : t('1 brouillon')) : count > 1 ? t('{0} non lus', count) : t('1 non lu') }, count > 999 ? '999+' : String(count)) : null);
  return el;
}
// ----- le tiroir « Tous les dossiers » -----
// Il s'ouvre par l'onglet « Tous les dossiers » ou, sur téléphone, par ☰. En se fermant, il ne perd pas le clavier qui s'y trouvait :
// après un choix, celui-ci va à l'onglet de ce qu'on vient d'ouvrir ; sinon, au bouton qui avait ouvert le tiroir.
let navFrom = null;
const navOpen = () => document.body.classList.contains('nav-open');
function navAria() { for (const b of document.querySelectorAll('.ftab-all, .top-menu')) b.setAttribute('aria-expanded', String(navOpen())); }
function toggleNav(e) {
  if (navOpen()) return closeNav();
  navFrom = e?.currentTarget || null;
  document.body.classList.add('nav-open'); navAria();
}
function closeNav(chose = false) {
  if (!navOpen()) return;
  const inside = !!els.nav?.contains(document.activeElement), from = navFrom;
  document.body.classList.remove('nav-open'); navFrom = null; navAria();
  if (!inside) return;
  // Après un choix, les onglets se redessinent d'abord (renderNav) ; le clavier s'y pose ensuite.
  queueMicrotask(() => {
    const seen = (x) => !!x?.isConnected && x.getClientRects().length > 0;
    // (☰ avant l'onglet : sur téléphone, c'est lui qui ouvre le tiroir, et il reste en vue.)
    [chose && els.tabs?.querySelector('.ftab[aria-current="page"]'), from, document.querySelector('.top-menu'), els.tabs?.querySelector('.ftab-all'), els.mods?.querySelector('[aria-pressed="true"]')]
      .find(seen)?.focus();
  });
}
// Les onglets défilent (téléphone, fenêtre basse) : celui qui vient de s'ouvrir se montre, sans contrarier ensuite qui les fait défiler.
let tabShown = '';
function showCurrentTab() {
  const cur = els.tabs.querySelector('.ftab[aria-current="page"]'), key = cur?.dataset.f || '';
  if (key === tabShown || !els.tabs.getClientRects().length) return; // (cachés hors du courriel : on verra au retour)
  tabShown = key;
  if (!cur || els.tabs.scrollWidth <= els.tabs.clientWidth + 1) return;
  const a = cur.getBoundingClientRect(), b = els.tabs.getBoundingClientRect();
  if (a.left < b.left || a.right > b.right) els.tabs.scrollLeft += a.left < b.left ? a.left - b.left - 12 : a.right - b.right + 12;
}
function renderTabs() {
  if (!els.tabs) return;
  const n = (S.due?.late || 0) + (S.due?.today || 0), boxes = tabBoxes();
  const todo = todoable() && h('button.ftab.is-todo', { type: 'button', 'aria-current': S.todo ? 'page' : null, 'data-f': 'tab:todo', onclick: () => showTodos() },
    icon('todo', 16), h('span.ftab-name', t('À faire')), n ? h('span.ftab-n', { class: S.due.late ? 'is-late' : '', 'aria-label': n > 1 ? t('{0} pour aujourd’hui ou en retard', n) : t('1 pour aujourd’hui ou en retard') }, String(n)) : null);
  const all = h('button.ftab.ftab-all', { type: 'button', 'data-f': 'tab:all', 'aria-controls': 'dossiers', 'aria-expanded': String(navOpen()), onclick: toggleNav,
    ondragenter: (e) => { if (S.dragging && !navOpen()) toggleNav(e); } }, icon('folder', 16), h('span.ftab-name', t('Tous les dossiers')), icon('chevDown', 14));
  keepFocus(els.tabs, () => els.tabs.replaceChildren(...[boxes[0] && tabEl(boxes[0]), todo, ...boxes.slice(1).map(tabEl), all].filter(Boolean)));
  showCurrentTab();
}
// Une boîte partagée, dans le tiroir des dossiers : un clic l'ouvre (JMAP), ou montre et cache ses dossiers (IMAP).
function ownerEl(name, ic, key, fn, { closed = null, count = 0 } = {}) {
  const twisty = closed == null ? h('span.twisty') : h('button.twisty', { type: 'button', tabIndex: -1, 'aria-label': closed ? t('Développer') : t('Réduire'), onclick: (e) => { e.stopPropagation(); fn(); } }, icon(closed ? 'chevRight' : 'chevDown', 14));
  const el = h('div.folder.is-owner', {
    role: 'treeitem', tabIndex: 0, 'aria-level': '1', 'aria-expanded': closed == null ? null : String(!closed), style: '--depth:0', 'data-f': key, title: name,
    onclick: fn,
    onkeydown: (e) => {
      if (e.target !== el) return;
      if (e.key === 'Enter' || e.key === ' ' || (closed != null && ((e.key === 'ArrowRight' && closed) || (e.key === 'ArrowLeft' && !closed)))) { e.preventDefault(); fn(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); el.nextElementSibling?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); el.previousElementSibling?.focus(); }
    },
  }, twisty, icon(ic), h('span.folder-name', name), count ? h('span.badge', { 'aria-label': count > 1 ? t('{0} non lus', count) : t('1 non lu') }, String(count)) : null);
  return el;
}
// ----- recherches enregistrées -----
// Une recherche qu'on refait souvent se garde comme un dossier : un clic la relance, dans le même dossier ou dans tous.
const savedSearches = () => (prefs.searches || []).filter((x) => x?.q);
const sameSearch = (x) => x.q === S.search && !!x.all === !!S.searchAll && (x.all || !x.box || x.box === S.boxId);
function openSearch(x) {
  Object.assign(S, { todo: false, cat: null, openId: null, thread: null, anchor: null });
  if (!x.all && x.box && S.boxes.has(x.box)) S.boxId = x.box;
  S.searchAll = !!x.all;
  if (S.view !== 'mail') setView('mail');
  closeNav(true);
  setTitle(); renderReader();
  runSearch(x.q);
}
function searchEl(x) {
  const active = !S.todo && !!S.search && sameSearch(x), name = x.name || x.q;
  const el = h('div.folder.is-search', {
    role: 'treeitem', tabIndex: 0, 'aria-selected': String(active), 'aria-level': '1', class: active ? 'is-active' : '', style: '--depth:0', 'data-f': 'search:' + x.id,
    title: x.all ? t('« {0} », dans tous les dossiers', x.q) : t('« {0} », dans « {1} »', x.q, boxName(S.boxes.get(x.box)) || t('le dossier ouvert')),
    onclick: () => openSearch(x),
    onkeydown: (e) => {
      if (e.target !== el) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSearch(x); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); el.nextElementSibling?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); el.previousElementSibling?.focus(); }
    },
    oncontextmenu: (e) => { e.preventDefault(); searchMenu(x, { x: e.clientX, y: e.clientY }); },
  }, h('span.twisty'), icon('search'), h('span.folder-name', name),
  ibtn('more', t('Actions de la recherche « {0} »', name), (e) => { e.stopPropagation(); searchMenu(x, e.currentTarget); }, { class: 'folder-more', tabIndex: -1 }));
  return el;
}
function searchMenu(x, anchor) {
  menu(anchor, [
    { label: t('Renommer'), icon: 'compose', fn: async () => {
      const name = (await promptDialog(t('Renommer la recherche'), t('Nom'), x.name || x.q))?.trim();
      if (!name) return;
      prefs.searches = savedSearches().map((y) => (y.id === x.id ? { ...y, name: name.slice(0, 80) } : y)); savePrefs(); renderNav();
    } },
    { label: t('Retirer'), icon: 'trash', danger: true, fn: () => { prefs.searches = savedSearches().filter((y) => y.id !== x.id); savePrefs(); renderNav(); renderListHead(); } },
  ]);
}
async function keepSearch() {
  const was = savedSearches().find(sameSearch);
  if (was) { prefs.searches = savedSearches().filter((y) => y !== was); savePrefs(); renderNav(); renderListHead(); return toast(t('Recherche retirée du tiroir des dossiers')); }
  const q = S.search, all = !!S.searchAll, box = all ? '' : S.boxId;
  const name = (await promptDialog(t('Enregistrer la recherche'), t('Nom'), q))?.trim();
  if (!name || q !== S.search) return;
  prefs.searches = [...savedSearches(), { id: Date.now().toString(36), name: name.slice(0, 80), q, all, box }].slice(-30);
  savePrefs(); renderNav(); renderListHead();
  toast(t('Recherche enregistrée : elle se relance depuis le tiroir « Tous les dossiers ».'));
}
// Ce qui est à faire, de tous les dossiers.
function todoEl() {
  const n = (S.due?.late || 0) + (S.due?.today || 0);
  return h('div.folder.is-todo', { role: 'treeitem', tabIndex: 0, 'aria-selected': String(S.todo), class: S.todo ? 'is-active' : '', style: '--depth:0', 'data-f': 'todo', onclick: () => showTodos(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showTodos(); } } },
    h('span.twisty'), icon('todo'), h('span.folder-name', t('À faire')), n ? h('span.badge', { class: S.due.late ? 'is-late' : '', 'aria-label': n > 1 ? t('{0} pour aujourd’hui ou en retard', n) : t('1 pour aujourd’hui ou en retard') }, String(n)) : null);
}
export function showTodos() {
  Object.assign(S, { todo: true, search: '', searchAll: true, filter: 'all', cat: null, whole: false, openId: null, thread: null, anchor: null });
  S.sel.clear();
  if (S.view !== 'mail') setView('mail');
  els.search.value = '';
  closeNav(true);
  renderNav(); setTitle(); renderReader();
  els.rows.scrollTop = 0;
  loadList();
  backCheck();
}
function folderEl(b, depth, hasKids, closed, full = false) {
  const active = b.id === S.boxId && !S.searchAll, r = roleOf(b);
  const count = r === 'drafts' ? b.totalEmails : b.unreadEmails;
  const toggle = (e) => {
    e?.stopPropagation();
    prefs.closed = closed ? prefs.closed.filter((x) => x !== b.id) : [...prefs.closed, b.id];
    savePrefs(); renderNav();
  };
  const el = h('div.folder', {
    role: 'treeitem', tabIndex: 0, 'aria-selected': String(active), 'aria-level': String(depth + 1), 'aria-expanded': hasKids ? String(!closed) : null,
    class: active ? 'is-active' : '', style: `--depth:${depth}`, 'data-f': 'box:' + b.id, title: b.shared ? boxName(b) : null,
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
  icon(ROLE_ICON[r] || 'folder'), h('span.folder-name', full ? boxName(b) : shortName(b)),
  count ? h('span.badge', { 'aria-label': r === 'drafts' ? (count > 1 ? t('{0} brouillons', count) : t('1 brouillon')) : count > 1 ? t('{0} non lus', count) : t('1 non lu') }, String(count)) : null,
  ibtn('more', t('Actions du dossier « {0} »', boxName(b)), (e) => { e.stopPropagation(); folderMenu(b, e.currentTarget); }, { class: 'folder-more', tabIndex: -1 }));
  return el;
}
function folderMenu(b, anchor) {
  const emptyable = roleOf(b) === 'trash' || roleOf(b) === 'junk', mine = !b.role && b.sharedRole !== 'inbox';
  menu(anchor, [
    { label: t('Marquer tout comme lu'), icon: 'mailOpen', disabled: !b.unreadEmails, fn: () => markAllRead(b) },
    emptyable && { label: t('Vider le dossier'), icon: 'trash', danger: true, disabled: !b.totalEmails, fn: () => emptyBox(b) },
    { label: prefs.favs.includes(b.id) ? t('Retirer des favoris') : t('Ajouter aux favoris'), icon: 'star',
      fn: () => { prefs.favs = prefs.favs.includes(b.id) ? prefs.favs.filter((x) => x !== b.id) : [...prefs.favs, b.id]; savePrefs(); renderNav(); } },
    canShareBox(b) && { label: t('Partager…'), icon: 'users', fn: () => shareBox(b) },
    '-',
    { label: t('Exporter (.mbox)'), icon: 'upload', disabled: !b.totalEmails, fn: () => exportBox(b) },
    { label: t('Importer des messages…'), icon: 'download', fn: () => importDialog(b) },
    '-',
    { label: t('Nouveau sous-dossier'), icon: 'folderPlus', fn: () => newFolder(b.id) },
    mine && b.myRights?.mayRename !== false && { label: t('Renommer'), icon: 'compose', fn: () => renameFolder(b) },
    mine && b.myRights?.mayDelete !== false && { label: t('Supprimer le dossier'), icon: 'trash', danger: true, fn: () => deleteFolder(b) },
  ]);
}
async function newFolder(parentId) {
  const name = await promptDialog(parentId ? t('Nouveau sous-dossier') : t('Nouveau dossier'), t('Nom du dossier'));
  if (!name) return;
  try { await jmap([['Mailbox/set', { accountId: S.acc, create: { n: { name, parentId } } }, 's']]); await loadBoxes(); } catch (e) { fail(e); }
}
async function renameFolder(b) {
  const name = await promptDialog(t('Renommer'), t('Nom du dossier'), b.name);
  if (!name || name === b.name || !S.started) return;
  const run = bind(), acc = S.acc, gen = S.gen, follow = followFolders();
  try {
    const moved = (await run([['Mailbox/set', { accountId: acc, update: { [b.id]: { name } } }, 's']])).s.moved || {};
    if (gen === S.gen) await folderMoved(moved);
    await keepRules(follow, moved);
  } catch (e) { fail(e); }
}
// Un serveur IMAP tire l'identifiant d'un dossier (et de ses messages) de son nom : après un renommage, favoris,
// dossiers repliés, dossier ouvert et liste affichée suivent le nouveau.
async function folderMoved(moved) {
  const to = (list) => list.map((id) => moved[id] || id);
  if ([...prefs.favs, ...prefs.closed, prefs.snoozeBox].some((id) => moved[id])) { prefs.favs = to(prefs.favs); prefs.closed = to(prefs.closed); [prefs.snoozeBox] = to([prefs.snoozeBox]); savePrefs(); }
  const stale = moved[S.boxId] || S.rows.some((r) => Object.keys(r.email.mailboxIds).some((id) => moved[id]));
  S.boxId = moved[S.boxId] || S.boxId;
  await loadBoxes();
  if (stale) { S.sel.clear(); closeReader(); loadList(); } else renderRows();
}
// Les règles qui rangent dans ce dossier suivent son nouveau nom ; s'il a disparu, on le dit.
async function keepRules(follow, moved) {
  try {
    const lost = await follow(moved);
    if (lost.length) toast(lost.length > 1 ? t('{0} règles rangeaient des messages dans ce dossier : ils resteront maintenant dans la boîte de réception.', lost.length) : t('La règle « {0} » rangeait des messages dans ce dossier : ils resteront maintenant dans la boîte de réception.', lost[0].name), { timeout: 15000 });
  } catch (e) { if (!e.auth) toast(t('Le dossier a changé, mais les règles qui s’en servent n’ont pas pu être mises à jour : {0}', t(e.message)), { error: true }); }
}
async function deleteFolder(b) {
  if (!(await confirmDialog(t('Supprimer « {0} » ?', b.name), t('Le dossier et tous ses messages seront supprimés définitivement.'), t('Supprimer'))) || !S.started) return;
  const run = bind(), acc = S.acc, gen = S.gen, follow = followFolders();
  try {
    await run([['Mailbox/set', { accountId: acc, destroy: [b.id], onDestroyRemoveEmails: true }, 's']]);
    if (gen === S.gen) {
      const here = b.id === S.boxId;
      if (here) S.boxId = role('inbox')?.id;
      await loadBoxes();
      if (here) selectBox(S.boxId);
    }
    await keepRules(follow);
  } catch (e) { fail(e); }
}
// Traite tous les messages d'un dossier, par lots, dans le compte où l'action a commencé.
async function eachLot(filter, change) {
  const run = bind(), acc = S.acc;
  let first = '';
  for (let i = 0; i < 400; i++) {
    const { ids } = (await run([['Email/query', { accountId: acc, filter, limit: 500 }, 'q']])).q;
    if (!ids.length || ids[0] === first) return; // terminé, ou plus rien ne change : on n'insiste pas
    first = ids[0];
    await setEmails(run, acc, change(ids));
  }
}
// Agir sur tout un dossier ne se fait pas d'ici : l'appareil n'en garde qu'une partie.
const needsNet = () => { if (netDown()) toast(t('Hors ligne : cette action demande le réseau.'), { error: true }); return netDown(); };
async function markAllRead(b) {
  if (needsNet()) return;
  const gen = S.gen;
  try { await eachLot({ inMailbox: b.id, notKeyword: '$seen' }, (ids) => ({ update: Object.fromEntries(ids.map((id) => [id, { 'keywords/$seen': true }])) })); } catch (e) { fail(e); }
  if (gen === S.gen) sync();
}
export async function emptyBox(b) {
  if (needsNet()) return;
  if (!(await confirmDialog(t('Vider « {0} » ?', boxName(b)), t('Tous les messages de ce dossier seront supprimés définitivement.'), t('Vider')))) return;
  const gen = S.gen;
  try { await eachLot({ inMailbox: b.id }, (ids) => ({ destroy: ids })); } catch (e) { fail(e); }
  if (gen !== S.gen) return;
  if (b.id === S.boxId) { S.openId = null; S.thread = null; renderReader(); }
  sync();
}
function selectBox(id) {
  S.boxId = id; S.todo = false; S.search = ''; S.searchAll = false; S.filter = 'all'; S.cat = null; S.gmailCat = '';
  if (S.view !== 'mail') setView('mail'); S.sel.clear(); S.whole = false; S.openId = null; S.thread = null; S.anchor = null;
  els.search.value = '';
  closeNav(true);
  renderNav(); setTitle(); renderReader();
  els.rows.scrollTop = 0;
  loadList();
  backCheck();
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
function buildFilter(only = '') {
  const c = [];
  if (S.todo || (S.search && S.searchAll)) {
    const skip = [role('trash'), role('junk')].filter(Boolean).map((b) => b.id);
    if (skip.length) c.push({ inMailboxOtherThan: skip });
  } else c.push({ inMailbox: S.boxId });
  if (S.todo) c.push({ hasKeyword: TODO });
  if (S.search) {
    const q = parseSearch(S.search);
    if (q.text) c.push({ text: q.text });
    for (const k of ['from', 'to', 'subject']) if (q[k]) c.push({ [k]: q[k] });
    if (q.before) c.push({ before: dayToUtc(q.before) });
    if (q.after) c.push({ after: dayToUtc(q.after) });
    if (q.attach) c.push({ hasAttachment: true });
  }
  if (S.filter === 'unread') c.push({ notKeyword: '$seen' });
  if (S.filter === 'flagged') c.push({ hasKeyword: '$flagged' });
  if (S.filter === 'attach') c.push({ hasAttachment: true });
  // Infolettres : ce qui vient d'une liste de diffusion (List-Id, List-Unsubscribe) ; Personnes : le reste.
  if (S.filter === 'lists') c.push({ operator: 'OR', conditions: LISTED });
  if (S.filter === 'people') c.push({ operator: 'NOT', conditions: LISTED });
  if (S.cat) c.push({ hasKeyword: catKw(S.cat) });
  if (S.gmailCat && gmailTabs()) c.push({ gmailCategory: S.gmailCat });
  if (only) c.push({ hasKeyword: only });
  return c.length === 0 ? null : c.length === 1 ? c[0] : { operator: 'AND', conditions: c };
}
const LISTED = [{ header: ['List-Id'] }, { header: ['List-Unsubscribe'] }];
// Les onglets de la boîte de réception de Gmail (ses catégories, que le serveur cherche ; voir « plan » dans lib/imap.js), au-dessus
// des filtres. « Updates » s'appelle « Notifications » dans le Gmail français, un mot qui sert déjà ailleurs : d'où le cas à part.
const gmailTabs = () => !!S.session?.gmail && prefs.gmailCats !== 'off' && S.boxes.get(S.boxId)?.role === 'inbox' && !S.search && !S.todo;
const GMAIL_TABS = () => [['', t('Toutes')], ['primary', t('Principale')], ['promotions', t('Promotions')], ['social', t('Réseaux sociaux')],
  ['updates', lang() === 'en' ? 'Updates' : 'Notifications'], ['forums', t('Forums')]];
const SORTS = {
  date: [{ property: 'receivedAt', isAscending: false }],
  from: [{ property: 'from', isAscending: true }, { property: 'receivedAt', isAscending: false }],
  subject: [{ property: 'subject', isAscending: true }, { property: 'receivedAt', isAscending: false }],
  size: [{ property: 'size', isAscending: false }],
};
// Un serveur IMAP peut montrer un même message en plusieurs copies (étiquettes de Gmail, message à soi-même) : on
// garde celles qui partagent un dossier avec « email », à défaut une seule.
export function unique(list, email) {
  if (S.session.backend !== 'imap') return list;
  const by = new Map(), key = (m) => m.messageId?.[0] || m.id, near = (m) => Object.keys(email.mailboxIds).some((id) => m.mailboxIds[id]);
  for (const m of list) { if (!by.has(key(m))) by.set(key(m), []); by.get(key(m)).push(m); }
  return list.filter((m) => { const copies = by.get(key(m)); return copies.some(near) ? near(m) : m === copies[0]; });
}
// « kept » : seulement ce que l'appareil garde (l'ouverture instantanée, voir « start »).
async function queryRows(filter, position, limit, measure = '', kept = false) {
  const threads = prefs.threads === 'on', acc = S.acc, run = bind({ spare: true, kept });
  const MEMBER_PROPS = ['threadId', 'mailboxIds', 'keywords', ...(S.session.backend === 'imap' ? ['messageId'] : [])];
  const calls = [
    ['Email/query', { accountId: acc, filter, sort: SORTS[prefs.sort] || SORTS.date, collapseThreads: threads, position, limit, calculateTotal: true }, 'q'],
    ['Email/get', { accountId: acc, '#ids': ref('q', 'Email/query', '/ids'), properties: LIST_PROPS }, 'e'],
  ];
  const byThread = ['Thread/get', { accountId: acc, '#ids': ref('e', 'Email/get', '/list/*/threadId') }, 't'];
  let r;
  if (threads && limit <= PAGE) {
    // D'ordinaire, tout tient dans une seule demande. Si les conversations sont si longues que le serveur
    // refuse d'en lire autant d'un coup, on recommence par lots.
    try { r = await run([...calls, byThread, ['Email/get', { accountId: acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: MEMBER_PROPS }, 'm']], [], { measure }); } catch (e) { if (e.auth || !e.type) throw e; }
  }
  r ||= await run(threads ? [...calls, byThread] : calls, [], { measure });
  const byId = new Map(r.e.list.map((e) => [e.id, e]));
  let list = r.m?.list || [];
  if (threads && !r.m) {
    const ids = r.t.list.flatMap((x) => x.emailIds).filter((id) => !byId.has(id));
    list = r.e.list.map(({ id, threadId, mailboxIds, keywords, messageId }) => ({ id, threadId, mailboxIds, keywords, messageId }));
    for (let i = 0; i < ids.length; i += 1000) {
      const lots = [0, 1, 2, 3].map((k) => ids.slice(i + k * 250, i + (k + 1) * 250)).filter((x) => x.length);
      const got = await run(lots.map((x, k) => ['Email/get', { accountId: acc, ids: x, properties: MEMBER_PROPS }, 'm' + k]));
      list = list.concat(...Object.values(got).map((x) => x.list));
    }
  }
  const members = new Map();
  for (const m of list) { if (!members.has(m.threadId)) members.set(m.threadId, []); members.get(m.threadId).push(m); }
  const rows = r.q.ids.map((id) => byId.get(id)).filter(Boolean).map((email) => {
    const ms = unique(members.get(email.threadId) || [], email);
    const self = ms.find((m) => m.id === email.id);
    if (self) { email.keywords = self.keywords; email.mailboxIds = self.mailboxIds; }
    return { id: email.id, email, members: ms.length ? ms : [email] };
  });
  return { rows, total: r.q.total, n: r.q.ids.length, searching: r.q.searching || null, skipped: r.q.skipped || 0, spared: !!r.spared };
}
// Relit ce qui est déjà déroulé, par tranches que tous les serveurs acceptent.
const SLICE = 250, REFRESH = 500;
async function queryMany(filter, want, measure = '', kept = false) {
  const out = { rows: [], total: undefined, n: 0 };
  for (let pos = 0; pos < want; pos += SLICE) {
    const size = Math.min(SLICE, want - pos), r = await queryRows(filter, pos, size, pos ? '' : measure, kept);
    const have = new Set(out.rows.map((x) => x.id));
    out.rows.push(...r.rows.filter((x) => !have.has(x.id)));
    out.n += r.n; out.total = r.total ?? out.total; out.searching = r.searching; out.skipped = r.skipped; out.spared = r.spared;
    if (r.n < size) break;
  }
  return out;
}
async function loadList({ append = false, silent = false, ready = null } = {}) {
  if (!S.boxId) return;
  const token = ++S.listToken;
  if (!silent) {
    S.loading = true;
    if (!append) { S.rows = []; S.total = 0; S.pos = 0; S.searching = null; S.skipped = 0; }
    renderRows();
  }
  const position = append ? S.pos : 0, shown = S.pos, old = S.rows.filter((x) => !x.pinned && !x.back);
  let broke = false, spared = false;
  // Ce que la personne attend (voir vitesse.js) : une liste ou une recherche qu'elle a demandée, pas une actualisation de fond.
  const kind = silent || append || ready ? '' : S.search ? 'recherche' : 'liste', stop = kind ? stopwatch(kind) : null;
  const limit = S.todo ? REFRESH : silent ? Math.min(REFRESH, Math.max(PAGE, S.pos)) : PAGE;
  try {
    // Les messages épinglés restent en tête, comme dans Outlook (seulement quand on trie par date).
    // (Pas dans une recherche sur un serveur IMAP, qui devrait refaire tout le travail pour elles.)
    const wantPins = !append && !S.todo && !S.noKeywords && prefs.sort === 'date' && !(S.search && S.session.backend === 'imap');
    // De même, dans la boîte de réception, ceux qui reviennent d'un report.
    const wantBack = wantPins && !S.search && S.boxes.get(S.boxId)?.role === 'inbox' && !!snoozeBox();
    const [main, pins, backs] = ready || await Promise.all([append ? queryRows(buildFilter(), position, limit) : queryMany(buildFilter(), limit, kind), wantPins ? queryRows(buildFilter(PIN), 0, 30) : null, wantBack ? queryRows(buildFilter(BACK), 0, 30) : null]);
    if (token !== S.listToken) return;
    // Une actualisation de fond : ce que l'appareil garde ne remplace pas une liste plus complète, déjà sous les yeux.
    if (silent && main.spared && !S.kept && S.rows.length) return;
    S.kept = spared = main.spared;
    if (append) {
      const have = new Set(S.rows.map((x) => x.id));
      S.rows = S.rows.concat(main.rows.filter((x) => !have.has(x.id)));
      S.pos += main.n;
    } else {
      const back = settleBack(backs?.rows || []), ids = new Set(back.map((x) => x.id));
      const pinned = (pins?.rows || []).filter((x) => !ids.has(x.id));
      for (const x of back) x.back = true;
      for (const x of pinned) { x.pinned = true; ids.add(x.id); }
      S.rows = [...back, ...pinned, ...main.rows.filter((x) => !ids.has(x.id))];
      S.pos = main.n;
      // Très loin dans la liste : on ne relit que le début ; la suite, déjà affichée, reste en place.
      if (silent && shown > main.n && main.n >= limit) {
        const at = old.findIndex((x) => x.id === main.rows.at(-1)?.id), have = new Set(S.rows.map((x) => x.id));
        const rest = at < 0 ? [] : old.slice(at + 1).filter((x) => !have.has(x.id));
        S.rows.push(...rest); S.pos += rest.length;
      }
    }
    S.total = main.total ?? (main.n >= limit ? S.pos + 1 : S.pos);
    if (append && !main.n) S.total = S.pos;
    S.searching = main.searching; S.skipped = main.skipped;
    // Le plus pressé d'abord ; le compte du dossier « À faire » suit ce qu'on voit.
    if (S.todo && !silent && !main.spared) checkTodos(true);
    if (S.todo) S.rows.sort((a, b) => { const x = dueKey(dueOf(a.email)), y = dueKey(dueOf(b.email)); return x < y ? -1 : x > y ? 1 : receivedOn(b.email) - receivedOn(a.email); });
  } catch (e) {
    broke = true;
    if (!silent || (token === S.listToken && S.searching)) fail(e);
    if (token === S.listToken) { S.searching = null; if (append) S.total = S.pos; }
  } finally {
    if (token === S.listToken) {
      S.loading = false;
      if (!S.search) S.told = '';
      else if (!S.searching && !append && !broke && S.view === 'mail') {
        const key = S.boxId + '\n' + JSON.stringify(S.search);
        if (key !== S.told) {
          S.told = key;
          say(!S.total ? t('Aucun résultat') : S.total > S.pos ? t('Au moins {0} résultats', S.pos) : S.total === 1 ? t('Un résultat') : t('{0} résultats', S.total), prefs);
        }
      }
      // La recherche se poursuit côté serveur : la liste se complète d'elle-même.
      if (S.searching) setTimeout(() => { if (token === S.listToken && S.started) loadList({ silent: true }); }, 350);
      const have = new Set(S.rows.map((x) => x.id));
      for (const id of [...S.sel]) if (!have.has(id)) S.sel.delete(id);
      if (S.whole) { if (S.sel.size) S.sel = new Set(S.rows.filter((x) => receivedOn(x.email) <= S.wholeAt).map((x) => x.id)); else S.whole = false; }
      renderRows();
      stop?.(!broke && !spared);
      if (silent && S.sel.size === 0 && !composer.isOpen()) refreshOpenThread();
      requestAnimationFrame(maybeMore);
    }
  }
}
// La première page de la boîte de réception, avant même de connaître les dossiers (voir « start »).
const INBOX_KEY = 'harfang.boite';
const inboxSeen = () => { try { const x = JSON.parse(localStorage.getItem(INBOX_KEY) || '{}'); return x.owner === prefs.owner && x[S.acc] || ''; } catch { return ''; } };
function noteInbox(id) {
  if (!id || inboxSeen() === id) return;
  let x = {};
  try { x = JSON.parse(localStorage.getItem(INBOX_KEY) || '{}'); } catch {}
  if (x.owner !== prefs.owner) x = { owner: prefs.owner };
  try { localStorage.setItem(INBOX_KEY, JSON.stringify({ ...x, [S.acc]: id })); } catch {}
}
function firstPage(id, kept = false) {
  const only = (kw) => ({ operator: 'AND', conditions: [{ inMailbox: id }, { hasKeyword: kw }] }), dated = prefs.sort === 'date';
  return Promise.all([queryMany({ inMailbox: id }, PAGE, '', kept), dated ? queryRows(only(PIN), 0, 30, '', kept) : null, dated && prefs.snoozeBox ? queryRows(only(BACK), 0, 30, '', kept) : null]);
}
// L'ouverture instantanée (voir « start ») : la réponse du serveur si elle vient vite ; sinon, ce que l'appareil garde s'il en garde, et
// la réponse du serveur suivra (« later »).
const SOON = 250, KEPT_FRESH = 7 * 86400e3;
async function soonOr(net, kept) {
  const late = Symbol('tard');
  const first = await Promise.race([net.then((v) => ({ v }), (e) => ({ e })), new Promise((r) => setTimeout(() => r(late), SOON))]);
  if (first !== late) { kept.catch(() => {}); if (first.e) throw first.e; return { value: first.v, later: null }; }
  const k = await kept.catch(() => null);
  return k ? { value: k, later: net } : { value: await net, later: null };
}
// Ceux qui reviennent d'un report, le plus récent d'abord. Lus, et de retour depuis quelques jours : ils reprennent leur place.
const backSince = (row) => Math.max(0, ...scope(row).map((m) => (m.keywords[BACK] ? snoozedUntil(m) : 0)));
function settleBack(rows) {
  const old = rows.filter((r) => !rowUnread(r) && backSince(r) < Date.now() - BACK_DAYS * 86400e3);
  const update = Object.fromEntries(old.flatMap(scope).filter((m) => m.keywords[BACK]).map((m) => [m.id, unsnoozed(m)]));
  if (old.length) bind()([['Email/set', { accountId: S.acc, update }, 's']], [], { soft: ['s'] }).catch(() => {});
  return rows.filter((r) => !old.includes(r)).sort((x, y) => backSince(y) - backSince(x));
}
function maybeMore() {
  if (S.loading || S.pos >= S.total || !els.more.isConnected) return;
  const a = els.more.getBoundingClientRect(), b = els.rows.getBoundingClientRect();
  if (a.top < b.bottom + 400) loadList({ append: true });
}
// Messages d'un fil concernés par une action faite depuis la liste : ceux qui
// partagent un dossier avec la ligne affichée (on ne touche pas aux copies envoyées).
export function scope(row) {
  const mb = Object.keys(row.email.mailboxIds);
  const m = row.members.filter((x) => mb.some((id) => x.mailboxIds[id]));
  return m.length ? m : [row.email];
}
const rowUnread = (row) => scope(row).some((m) => !m.keywords.$seen);
const rowFlagged = (row) => scope(row).some((m) => m.keywords.$flagged);
const rowPinned = (row) => scope(row).some((m) => m.keywords[PIN]);
const rowCats = (row) => CATS.filter(([key]) => scope(row).some((m) => m.keywords[catKw(key)]));
export const rowById = (id) => S.rows.find((r) => r.id === id);
export const targets = () => (S.sel.size ? S.rows.filter((r) => S.sel.has(r.id)) : (rowById(S.openId) ? [rowById(S.openId)] : (S.thread ? [S.thread.row] : [])));
const outgoing = () => ['sent', 'drafts'].includes(S.boxes.get(S.boxId)?.role) && !S.searchAll;

function renderListHead() {
  const title = S.search ? t('Résultats pour « {0} »', S.search) : S.todo ? t('À faire') : boxName(S.boxes.get(S.boxId)), atInbox = S.boxes.get(S.boxId)?.role === 'inbox' && !S.search && !S.todo;
  const all = S.rows.length > 0 && S.sel.size === S.rows.length, mineBox = !S.search && ['sent', 'drafts'].includes(S.boxes.get(S.boxId)?.role);
  const chip = (key, label) => h('button.chipbtn', { type: 'button', 'data-f': 'chip:' + key, 'aria-pressed': String(S.filter === key), onclick: () => { S.filter = key; S.sel.clear(); S.whole = false; loadList(); } }, label);
  els.listHead.replaceChildren(
    h('div.lh-top',
      h('input.check', { type: 'checkbox', checked: all, indeterminate: S.sel.size > 0 && !all, 'aria-label': t('Tout sélectionner'), title: t('Tout sélectionner'),
        onchange: (e) => { S.sel = new Set(e.target.checked ? S.rows.map((r) => r.id) : []); afterSelect(); } }),
      h('h1', { id: 'liste', tabIndex: -1 }, title),
      S.total > 0 && h('span.lh-count', String(S.total)),
      ibtn('sort', t('Trier et filtrer'), (e) => sortMenu(e.currentTarget), { class: 'lh-sort' })),
    ...(S.away && atInbox ? [h('p.lh-note.is-away', icon('send', 16), h('span', S.away.to ? t('Réponse automatique active jusqu’au {0}', dayLabel(S.away.to)) : t('Réponse automatique active')),
      h('button.linkbtn', { type: 'button', onclick: awayOff }, t('Désactiver')), h('button.linkbtn', { type: 'button', onclick: () => openSettings('account') }, t('Régler…')))] : []),
    ...[waitingNote()].filter(Boolean),
    ...(atInbox ? [screenNote(), todoNote(), nudgeNote()].filter(Boolean) : []),
    ...(S.kept && netDown() && S.search ? [h('p.lh-note', t('Hors ligne : recherche parmi les messages gardés sur cet appareil.'))] : []),
    ...(S.kept && S.quick && !netDown() ? [h('p.lh-note.is-quick', { role: 'status' }, h('span.spin'), h('span', t('Ce que garde cet appareil ; mise à jour…')))] : []),
    ...(S.work ? [h('p.lh-note', { role: 'status' }, h('span.spin'), h('span', S.work), S.workStop && h('button.linkbtn', { type: 'button', onclick: (e) => { e.currentTarget.disabled = true; S.workStop?.(); } }, t('Arrêter')))] : []),
    ...((S.whole || (all && S.pos < S.total && !S.searching)) && !S.work ? [h('p.lh-note.is-whole', { role: 'status' }, S.whole ? h('span', t('Les {0} éléments sont sélectionnés, y compris ceux qui ne sont pas affichés.', S.wholeTotal)) : h('span', t('Les {0} éléments affichés sont sélectionnés.', S.rows.length)),
      S.whole ? h('button.linkbtn', { type: 'button', onclick: () => { S.sel.clear(); afterSelect(); } }, t('Annuler la sélection')) : h('button.linkbtn', { type: 'button', onclick: selectWhole }, t('Sélectionner les {0}', S.total)))] : []),
    ...(S.searching ? [h('p.lh-note', { role: 'status' }, h('span.spin'), h('span', t('Recherche en cours : {0} sur {1} dossiers', S.searching.done, S.searching.total)))]
      : S.skipped ? [h('p.lh-note', t('Dossiers qui n’ont pas pu être fouillés : {0}', S.skipped))] : []),
    ...(gmailTabs() ? [h('div.chips.gm-tabs', { role: 'group', 'aria-label': t('Catégories de Gmail') },
      ...GMAIL_TABS().map(([key, label]) => h('button.chipbtn', { type: 'button', 'data-f': 'gm:' + (key || 'toutes'), 'aria-pressed': String(S.gmailCat === key),
        onclick: () => { if (S.gmailCat === key) return; S.gmailCat = key; S.sel.clear(); S.whole = false; loadList(); } }, label)))] : []),
    h('div.chips', { role: 'group', 'aria-label': t('Filtrer') },
      chip('all', t('Tous')), chip('unread', t('Non lus')), !mineBox && chip('people', t('Personnes')), !mineBox && chip('lists', t('Infolettres')), chip('flagged', t('Avec indicateur')), chip('attach', t('Pièces jointes')),
      S.cat && h('button.chipbtn', { type: 'button', 'aria-pressed': 'true', title: t('Retirer ce filtre'), onclick: () => { S.cat = null; loadList(); } },
        h('i.dot', { style: `--c:${catColor(S.cat)}` }), catName(S.cat), ' ×'),
      S.search && h('button.chipbtn.scope', { type: 'button', 'aria-pressed': String(S.searchAll), onclick: () => { S.searchAll = !S.searchAll; renderNav(); loadList(); } }, t('Tous les dossiers')),
      S.search && !S.todo && h('button.chipbtn', { type: 'button', 'data-f': 'garder', 'aria-pressed': String(savedSearches().some(sameSearch)), title: savedSearches().some(sameSearch) ? t('Retirer du tiroir des dossiers') : t('La garder dans le tiroir des dossiers, comme un dossier'), onclick: keepSearch },
        icon('star', 14), savedSearches().some(sameSearch) ? t('Recherche enregistrée') : t('Enregistrer la recherche'))));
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
    ...(S.session?.gmail ? [{ label: t('Catégories de Gmail'), checked: prefs.gmailCats !== 'off', fn: () => {
      prefs.gmailCats = prefs.gmailCats === 'off' ? 'on' : 'off'; savePrefs();
      const had = S.gmailCat; S.gmailCat = ''; if (had) loadList(); else renderListHead();
    } }] : []),
    '-', { label: t('Afficher'), disabled: true },
    ...[['all', t('Tous')], ['unread', t('Non lus')], ['people', t('Personnes')], ['lists', t('Infolettres')], ['flagged', t('Avec indicateur')], ['attach', t('Pièces jointes')]]
      .map(([key, label]) => ({ label, checked: S.filter === key, fn: () => { S.filter = key; S.sel.clear(); S.whole = false; loadList(); } })),
    ...(S.noKeywords ? [] : ['-', { label: t('Filtrer par catégorie'), disabled: true },
      ...CATS.map(([key]) => ({ label: catName(key), checked: S.cat === key, fn: () => { S.cat = S.cat === key ? null : key; loadList(); } }))]),
  ]);
}
// Une ligne inchangée garde son élément : sur une longue liste, tout refaire à chaque geste se sent. Ce qui dépend d'autre
// chose que d'elle (la langue, les gestes choisis, le jour…) refait tout.
const made = new Map(); // ligne, ou titre de groupe → { key, el, box }
let madeFor = '';
function kept(id, key, make) {
  const was = made.get(id);
  if (was?.key === key) return was;
  const now = { key, ...make() };
  made.set(id, now);
  return now;
}
// Les mots qu'on cherche, là où ils paraissent.
export const searchTerms = () => { if (!S.search || S.view !== 'mail') return []; const q = parseSearch(S.search); return termsOf([q.text, q.from, q.to, q.subject]); };
const marked = (text) => { const list = searchTerms(); return list.length ? pieces(text, list).map(([x, hit]) => (hit ? h('mark', x) : x)) : text; };
const names = (o) => Object.keys(o).sort();
function lineOf(row) {
  const e = row.email, first = !S.openId && row === S.rows[0], open = S.openId === row.id && !S.sel.size;
  const card = cardOf(((outgoing() ? e.to : e.from) || [])[0]?.email)?.id || ''; // la fiche de qui paraît : sa photo
  const one = kept(row.id, JSON.stringify([e.subject, e.preview, e.receivedAt, e.hasAttachment, e.from, e.to, names(e.keywords), names(e.mailboxIds), row.members.map((m) => JSON.stringify([m.id, names(m.keywords), names(m.mailboxIds)])).sort(), S.sel.has(row.id), open, first, card]),
    () => { const box = { row }; return { box, el: rowEl(box) }; });
  one.box.row = row;
  return one.el;
}
// Met « kids » dans « host » sans toucher à ce qui y est déjà, à sa place.
function place(host, kids) {
  const stay = new Set(kids);
  let at = host.firstChild;
  const skip = () => { while (at && !stay.has(at)) { const next = at.nextSibling; at.remove(); at = next; } };
  for (const k of kids) { skip(); if (k === at) at = at.nextSibling; else host.insertBefore(k, at); }
  skip();
}
// Ce qu'on a sous les yeux ne bouge pas quand la liste change au-dessus. (Tout en haut, ce qui arrive doit se voir.)
function steady(box, draw) {
  const b = box.getBoundingClientRect(), el = box.scrollTop > 8 ? document.elementFromPoint(b.left + 80, b.top + 60)?.closest?.('.row') : null;
  if (!el || !box.contains(el)) return draw();
  const top = el.getBoundingClientRect().top;
  draw();
  const same = el.isConnected ? el : box.querySelector(`.row[data-id="${CSS.escape(el.dataset.id)}"]`), by = same ? same.getBoundingClientRect().top - top : 0;
  if (Math.abs(by) > 1) box.scrollTop += by;
  return undefined;
}
// La hauteur d'une ligne, pour celles qui ne sont pas encore dessinées (« content-visibility ») : sans elle, la liste sauterait.
// Mesurée une fois par disposition, sur quelques lignes : la changer ferait sauter la liste aussi.
let sizedFor = '';
function sizeRows() {
  const how = [prefs.density, prefs.preview, prefs.avatars, mobile.matches, skinNow()].join();
  if (how === sizedFor) return;
  const few = [...els.rows.querySelectorAll('.row:not(.skel)')].slice(0, 9).map((x) => x.offsetHeight).filter((n) => n > 20).sort((a, b) => a - b);
  if (few.length < 5) return;
  sizedFor = how;
  els.rows.style.setProperty('--row-h', few[few.length >> 1] + 'px');
}
export function renderRows() {
  const kids = [], live = new Set(), common = JSON.stringify([lang(), S.search, S.noKeywords, prefs.quick, prefs.catNames, prefs.avatars, outgoing(), role('junk')?.id, canHover.matches, new Date().toDateString()]);
  if (common !== madeFor) { made.clear(); madeFor = common; }
  let group = null;
  for (const row of S.rows) {
    live.add(row.id);
    const g = S.todo ? groupName(dueOf(row.email)) : row.back ? t('De retour') : row.pinned ? t('Épinglés') : prefs.sort === 'date' ? dateGroup(row.email.receivedAt) : '';
    if (g && g !== group) { group = g; live.add('=' + g); kids.push(kept('=' + g, g, () => ({ el: h('div.group', { role: 'presentation' }, g) })).el); }
    kids.push(lineOf(row));
  }
  for (const id of made.keys()) if (!live.has(id)) made.delete(id);
  if ((S.loading || S.searching) && !S.rows.length) kids.push(...skeleton());
  else if (!S.rows.length) kids.push(h('div.empty', icon(S.search ? 'search' : 'mailOpen', 44), h('p', S.search ? t('Aucun résultat') : S.filter !== 'all' || S.cat ? t('Rien ne correspond à ce filtre') : S.todo ? t('Rien à faire pour l’instant') : S.kept && netDown() ? t('Hors ligne : rien de ce dossier n’est gardé sur cet appareil.') : t('Ce dossier est vide'))));
  if (S.pos < S.total) kids.push(els.more);
  keepFocus(els.rows, () => steady(els.rows, () => place(els.rows, kids)));
  sizeRows();
  els.rows.setAttribute('aria-busy', String(S.loading));
  keepFocus(els.listHead, renderListHead);
  keepFocus(els.cmd, renderCmd);
}
const skeleton = () => Array.from({ length: 8 }, () => h('div.row.skel', { 'aria-hidden': 'true' }, h('span.avatar'), h('div.row-main', h('i'), h('i'), h('i'))));
// « box.row » : la ligne telle qu'elle est au moment du geste (une actualisation en fait une autre, toute pareille).
function rowEl(box) {
  const { row } = box, e = row.email, now = () => box.row;
  const unread = rowUnread(row), flagged = rowFlagged(row);
  const checked = S.sel.has(row.id), open = S.openId === row.id && !S.sel.size;
  const person = outgoing() ? (e.to || []) : (e.from || []);
  const name = person.map(who).join(', ') || (outgoing() ? t('(aucun destinataire)') : t('(expéditeur inconnu)'));
  const draft = !!e.keywords.$draft;
  const pinned = rowPinned(row), cats = rowCats(row), todo = todoIn(scope(row));
  // « Nouveau ! » : pas encore lu, et arrivé depuis moins d'un jour. Jamais aux indésirables ni à la corbeille : on n'y attire pas l'œil.
  const binned = Object.keys(e.mailboxIds || {}).some((id) => ['junk', 'trash'].includes(roleOf(S.boxes.get(id))));
  const fresh = unread && !draft && !outgoing() && !binned && Date.now() - Date.parse(e.receivedAt) < 864e5;
  const quick = (ic, label, fn) => ibtn(ic, label, (ev) => { ev.stopPropagation(); fn(); }, { tabIndex: -1 });
  const QUICK = {
    archive: () => quick('archive', t('Archiver'), () => archiveRows([now()])),
    trash: () => quick('trash', t('Supprimer'), () => deleteRows([now()])),
    read: () => quick(unread ? 'mailOpen' : 'mail', unread ? t('Marquer comme lu') : t('Marquer comme non lu'), () => setKeyword(scope(now()), '$seen', unread)),
    flag: () => quick('flag', flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), () => setKeyword(flagged ? scope(now()) : [now().email], '$flagged', !flagged)),
    pin: () => quick('pin', pinned ? t('Désépingler') : t('Épingler'), () => togglePin([now()])),
    todo: () => ibtn('todo', t('À faire'), (ev) => { ev.stopPropagation(); todoMenu(ev.currentTarget, [now().email], scope(now())); }, { tabIndex: -1 }),
    junk: () => (isJunk(row) ? quick('inbox', t('Non indésirable'), () => notJunk([now()])) : quick('junk', t('Indésirable'), () => role('junk') && moveRows([now()], role('junk').id))),
  };
  // Ce qu'un lecteur d'écran en dit, dans l'ordre où on le lirait.
  const said = [unread && t('Non lu'), draft && t('Brouillon'), name, e.subject || t('(sans objet)'), fullDate(e.receivedAt), row.members.length > 1 && t('{0} messages dans la conversation', row.members.length), e.hasAttachment && t('Pièce jointe'),
    flagged && t('Avec indicateur'), pinned && t('Épinglé'), todo && (dueOf(todo) ? t('À faire : {0}', dueLabel(dueOf(todo))) : t('À faire')), e.keywords.$answered && t('Vous avez répondu'), ...cats.map(([key]) => catName(key))].filter(Boolean).join(', ');
  const el = h('div.row', {
    role: 'listitem', 'aria-label': said, tabIndex: open || (!S.openId && row === S.rows[0]) ? 0 : -1, 'aria-current': open ? 'true' : null, 'data-id': row.id, draggable: canHover.matches,
    class: [unread && 'is-unread', fresh && 'is-new', checked && 'is-checked', open && 'is-open', pinned && 'is-pinned'].filter(Boolean).join(' '), style: `--hue:${hueOf(person[0])}`,
    onclick: (ev) => { if (el.dataset.held) { delete el.dataset.held; return; } onRowClick(ev, now()); },
    onkeydown: (ev) => { if (ev.target === el && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.key === ' ' ? toggleSel(now()) : openRow(now()); } },
    oncontextmenu: (ev) => { ev.preventDefault(); rowMenu({ x: ev.clientX, y: ev.clientY }, S.sel.has(row.id) ? targets() : [now()]); },
    ondragstart: (ev) => {
      S.dragging = S.sel.has(row.id) ? targets() : [now()];
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', e.subject || '');
      document.body.classList.add('dragging');
    },
    ondragend: () => { S.dragging = null; document.body.classList.remove('dragging'); },
  },
  h('div.row-lead',
    face(person[0]),
    h('input.check.row-check', { type: 'checkbox', checked, tabIndex: -1, 'aria-label': t('Sélectionner « {0} », de {1}', e.subject || t('(sans objet)'), name), onclick: (ev) => ev.stopPropagation(), onchange: () => toggleSel(now()) })),
  h('div.row-main',
    h('div.row-l1',
      h('span.row-from', draft && h('span.draft-tag', t('Brouillon')), marked(name)),
      row.members.length > 1 && h('span.pill', { title: t('{0} messages dans la conversation', row.members.length) }, String(row.members.length)),
      h('span.row-icons',
        e.keywords.$answered && h('span', { title: t('Vous avez répondu') }, icon('reply', 14)),
        (nudgeAt(e) || nudgeDue(e)) && h('span', { title: nudgeDue(e) ? t('Sans réponse') : t('Rappel si personne ne répond') }, icon('bell', 14)),
        e.hasAttachment && h('span', { title: t('Pièce jointe') }, icon('clip', 14)),
        pinned && h('span.pinned', { title: t('Épinglé') }, icon('pin', 14)),
        flagged && h('span.flagged', { title: t('Avec indicateur') }, icon('flag', 14))),
      fresh && h('span.new-star', { 'aria-hidden': 'true' }, t('Nouveau !')),
      h('time.row-date', { datetime: e.receivedAt, title: fullDate(e.receivedAt) }, shortDate(e.receivedAt))),
    h('div.row-subj', h('span', marked(e.subject || t('(sans objet)'))), todo && dueTag(todo), cats.map(([key]) => h('span.cat', { style: `--c:${catColor(key)}` }, catName(key))),
      snoozedUntil(e) > 0 && !e.keywords[BACK] && h('span.cat.snooze', { title: t('Reviendra dans la boîte de réception') }, icon('clock', 12), new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(snoozedUntil(e))))),
    h('div.row-prev', marked(e.preview || ' '))),
  h('div.row-actions', prefs.quick.filter((k) => QUICK[k] && !(['pin', 'todo'].includes(k) && S.noKeywords)).map((k) => QUICK[k]())));
  attachSwipe(el, { pick: (dir) => swipeFor(dir, now), hold: (at) => rowMenu(at, S.sel.has(now().id) ? targets() : [now()]) });
  return el;
}
// Balayer une ligne au doigt : l'action choisie pour ce sens (Paramètres → Liste des messages), si elle a un sens ici.
// « now » : rend la ligne telle qu'elle est au moment où l'on agit.
function swipeFor(dir, now) {
  const row = now(), key = prefs[dir > 0 ? 'swipeRight' : 'swipeLeft'], words = !S.noKeywords && !S.whole;
  const unread = rowUnread(row), flagged = rowFlagged(row), pinned = rowPinned(row);
  const A = {
    archive: S.boxId !== archiveBox()?.id && [t('Archiver'), 'archive', () => archiveRows([now()])],
    trash: [t('Supprimer'), 'trash', () => deleteRows([now()])],
    read: [unread ? t('Marquer comme lu') : t('Marquer comme non lu'), unread ? 'mailOpen' : 'mail', () => toggleRead([now()])],
    flag: [flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), 'flag', () => toggleFlag([now()])],
    move: [t('Déplacer vers…'), 'move', (el) => moveMenu(el, (id) => moveRows([now()], id), () => passTo([now()]))],
    snooze: words && role('inbox') && [t('Reporter…'), 'clock', (el) => snoozeMenu(el, [now()])],
    todo: words && [t('À faire…'), 'todo', (el) => todoMenu(el, [now().email], scope(now()))],
    pin: words && [pinned ? t('Désépingler') : t('Épingler'), 'pin', () => togglePin([now()])],
    junk: isJunk(row) ? role('inbox') && [t('Non indésirable'), 'inbox', () => notJunk([now()])] : role('junk') && [t('Indésirable'), 'junk', () => moveRows([now()], role('junk').id)],
  };
  const a = A[key];
  return a ? { key, label: a[0], icon: a[1], run: a[2] } : null;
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
export function afterSelect() { S.whole = false; renderRows(); renderReader(); }
// Tout ce que la liste compte en ce moment, affiché ou non : ce qui arrive ensuite n'en fait pas partie. Dans l'ordre des dates,
// le plus récent est à l'écran ; sinon, on le demande.
const receivedOn = (e) => Date.parse(e.receivedAt) || 0;
async function selectWhole() {
  const token = S.listToken, total = S.total;
  let at = Math.max(...S.rows.map((x) => receivedOn(x.email)));
  if (prefs.sort !== 'date') {
    try {
      const r = await jmap([['Email/query', { accountId: S.acc, filter: buildFilter(), sort: SORTS.date, limit: 1 }, 'q'], ['Email/get', { accountId: S.acc, '#ids': ref('q', 'Email/query', '/ids'), properties: ['receivedAt'] }, 'e']]);
      at = Math.max(at, ...r.e.list.map(receivedOn));
    } catch (e) { return fail(e); }
    if (token !== S.listToken || !S.sel.size) return;
  }
  S.whole = true; S.wholeTotal = total; S.wholeAt = at;
  renderRows(); renderReader();
}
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
function cmdBtn(ic, label, fn, { disabled = false, hint = '', title = label, pressed = null, id = ic } = {}) {
  return h('button.cmd', { type: 'button', disabled, 'data-k': ic, 'data-f': 'cmd:' + id, title: hint ? `${title} (${hint})` : title, 'aria-label': title, 'aria-pressed': pressed == null ? null : String(pressed), onclick: fn }, icon(ic), h('span', label));
}
export function renderCmd() {
  const tg = targets();
  document.body.classList.toggle('has-sel', S.sel.size > 0);
  document.body.classList.toggle('composing', !!composer?.isOpen());
  const none = !tg.length || composer?.isOpen() && !S.sel.size;
  const single = !S.sel.size && !!S.thread && !composer?.isOpen();
  const unread = tg.some(rowUnread), flagged = tg.length > 0 && tg.every(rowFlagged);
  const inJunk = tg.length ? tg.every(isJunk) : S.boxes.get(S.boxId)?.role === 'junk';
  els.cmd.replaceChildren(...[
    cmdBtn('trash', t('Supprimer'), () => deleteRows(targets()), { disabled: none, hint: t('Suppr') }),
    cmdBtn('archive', t('Archiver'), () => archiveRows(targets()), { disabled: none || (S.boxId && S.boxId === archiveBox()?.id), hint: 'E' }),
    cmdBtn('move', t('Déplacer'), (e) => moveMenu(e.currentTarget), { disabled: none, hint: 'V' }),
    inJunk ? cmdBtn('inbox', t('Non indésirable'), () => notJunk(targets()), { disabled: none || !role('inbox'), id: 'junk' })
      : cmdBtn('junk', t('Indésirable'), () => moveRows(targets(), role('junk').id), { disabled: none || !role('junk') }),
    h('span.cmd-sep'),
    cmdBtn(unread ? 'mailOpen' : 'mail', unread ? t('Lu') : t('Non lu'), () => toggleRead(), { disabled: none, hint: 'U', id: 'read', title: unread ? t('Marquer comme lu') : t('Marquer comme non lu') }),
    cmdBtn('flag', t('Indicateur'), () => toggleFlag(), { disabled: none, hint: 'S', pressed: flagged, title: flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur') }),
    !S.noKeywords && cmdBtn('todo', t('À faire'), (e) => todoMenu(e.currentTarget, targets().map((r) => r.email), targets().flatMap(scope)), { disabled: none || S.whole, hint: 'T', pressed: tg.length > 0 && tg.every((r) => scope(r).some(isTodo)) }),
    !S.noKeywords && cmdBtn('pin', t('Épingler'), () => togglePin(targets()), { disabled: none || S.whole, pressed: tg.length > 0 && tg.every(rowPinned), title: tg.length && tg.every(rowPinned) ? t('Désépingler') : t('Épingler') }),
    !S.noKeywords && cmdBtn('tag', t('Catégoriser'), (e) => catMenu(e.currentTarget, targets().flatMap(scope)), { disabled: none || S.whole }),
    cmdBtn('bolt', t('Étapes rapides'), (e) => stepsMenu(e.currentTarget, targets()), { disabled: none || S.whole, hint: t('Ctrl+Maj+1…9'), id: 'etapes' }),
    h('span.cmd-sep'),
    cmdBtn('reply', t('Répondre'), () => compose('reply'), { disabled: !single, hint: 'R' }),
    cmdBtn('replyAll', t('Répondre à tous'), () => compose('replyAll'), { disabled: !single, hint: 'A' }),
    cmdBtn('forward', t('Transférer'), () => compose('forward'), { disabled: !single, hint: 'F' })].filter(Boolean));
}
export function toggleRead(tg = targets()) { const unread = tg.some(rowUnread); if (isWhole(tg)) return wholeKeyword('$seen', unread); setKeyword(tg.flatMap(scope), '$seen', unread); }
function toggleFlag(tg = targets()) {
  const on = !(tg.length && tg.every(rowFlagged));
  if (isWhole(tg)) return wholeKeyword('$flagged', on);
  setKeyword(on ? tg.map((r) => r.email) : tg.flatMap(scope), '$flagged', on);
}
// Des messages, vers un autre compte de la personne.
const passTo = (rows, to = null) => passRows(rows, isWhole(rows) ? (() => { const run = bind(), acc = S.acc, filter = buildFilter(), upto = S.wholeAt; return () => wholeList(run, acc, filter, upto, 'Lecture de la liste : {0} sur {1}', (text) => working(text)); })() : null, to);
// « pass » : ce que fait « Vers un autre compte… ».
export function moveMenu(anchor, onPick = (id) => moveRows(targets(), id), pass = () => passTo(targets())) {
  menu(anchor, flatBoxes().filter(({ box }) => box.role !== 'drafts').map(({ box, depth }) => ({
    label: boxName(box), icon: ROLE_ICON[box.role] || 'folder', depth, disabled: box.id === S.boxId && !S.searchAll, fn: () => onPick(box.id) })).concat(passable() ? ['-', { label: t('Vers un autre compte…'), icon: 'users', fn: pass }] : []));
}
function togglePin(rows) {
  if (!rows.length) return;
  const on = !rows.every(rowPinned);
  setKeyword(on ? rows.map((r) => r.email) : rows.flatMap(scope), PIN, on).then(() => sync());
}
export function catMenu(anchor, emails) {
  if (!emails.length) return;
  menu(anchor, CATS.map(([key]) => {
    const on = emails.some((m) => m.keywords[catKw(key)]);
    return { label: catName(key), checked: on, fn: () => setKeyword(emails, catKw(key), !on) };
  }));
}
// Le menu d'une ligne : clic droit, ou appui long au doigt.
export function rowMenu(anchor, tg) {
  if (!tg.length) return;
  const unread = tg.some(rowUnread), flagged = tg.every(rowFlagged);
  menu(anchor, [
    tg.length === 1 && !tg[0].email.keywords.$draft && { label: t('Répondre'), icon: 'reply', fn: () => openRow(tg[0]).then(() => compose('reply')) },
    tg.length === 1 && !tg[0].email.keywords.$draft && { label: t('Transférer'), icon: 'forward', fn: () => openRow(tg[0]).then(() => compose('forward')) },
    tg.length === 1 && '-',
    { label: unread ? t('Marquer comme lu') : t('Marquer comme non lu'), icon: unread ? 'mailOpen' : 'mail', fn: () => toggleRead(tg) },
    { label: flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), icon: 'flag', fn: () => toggleFlag(tg) },
    !S.noKeywords && !S.whole && { label: t('À faire…'), icon: 'todo', fn: () => todoMenu(anchor, tg.map((r) => r.email), tg.flatMap(scope)) },
    tg.length === 1 && !S.whole && tasksHere() && !tg[0].email.keywords.$draft && { label: t('Créer une tâche…'), icon: 'tasks',
      fn: () => taskFromMail(tg[0].email, { text: tg[0].email.preview || '', link: mailLink(tg[0].email), accountId: homeAcc(), fail, open: () => setView('tasks') }) },
    !S.noKeywords && !S.whole && { label: tg.every(rowPinned) ? t('Désépingler') : t('Épingler'), icon: 'pin', fn: () => togglePin(tg) },
    !S.noKeywords && !S.whole && { label: t('Catégoriser'), icon: 'tag', fn: () => catMenu(anchor, tg.flatMap(scope)) },
    !S.noKeywords && !S.whole && role('inbox') && { label: t('Reporter…'), icon: 'clock', fn: () => snoozeMenu(anchor, tg) },
    ...quickSteps(anchor, tg),
    '-',
    S.boxId !== archiveBox()?.id && { label: t('Archiver'), icon: 'archive', fn: () => archiveRows(tg) },
    { label: t('Déplacer vers…'), icon: 'move', fn: () => moveMenu(anchor, (id) => moveRows(tg, id), () => passTo(tg)) },
    tg.length === 1 && !S.whole && tidyFor(tg[0].email) && { label: t('Faire le ménage…'), icon: 'broom', fn: () => tidyDialog(tg[0].email) },
    tg.every(isJunk) ? role('inbox') && { label: t('Non indésirable'), icon: 'inbox', fn: () => notJunk(tg) }
      : role('junk') && { label: t('Indésirable'), icon: 'junk', fn: () => moveRows(tg, role('junk').id) },
    { label: t('Supprimer'), icon: 'trash', danger: true, fn: () => deleteRows(tg) },
  ]);
}

// Les étapes rapides, au clic droit : quatre au plus, sinon un renvoi vers leur menu.
function quickSteps(anchor, tg) {
  const items = S.whole ? [] : stepItems(tg);
  return !items.length ? [] : items.length <= 4 ? ['-', ...items] : ['-', { label: t('Étapes rapides…'), icon: 'bolt', fn: () => stepsMenu(anchor, tg) }];
}

// ---------- actions ----------
function localKeyword(ids, kw, on) {
  const set = new Set(ids);
  const apply = (m) => { if (set.has(m.id)) { if (on) m.keywords[kw] = true; else delete m.keywords[kw]; } };
  for (const r of S.rows) { r.members.forEach(apply); apply(r.email); }
  S.thread?.emails.forEach(apply);
}
export async function setKeyword(emails, kw, on, { quiet = false } = {}) {
  const ids = [...new Set(emails.map((e) => e.id))];
  if (!ids.length || !S.started) return;
  const run = bind({ spare: true }), acc = S.acc, gen = S.gen, changed = [...new Set(emails.filter((e) => !!e.keywords[kw] !== on).map((e) => e.id))];
  localKeyword(ids, kw, on);
  renderRows();
  // Seul l'en-tête de la conversation dépend des drapeaux : les messages ne bougent pas.
  if (!quiet && S.thread && !composer.isOpen() && !S.sel.size) renderThreadHead();
  if (kw === '$seen' && on) tidyNotices();
  try {
    await setEmails(run, acc, { update: Object.fromEntries(ids.map((id) => [id, { [`keywords/${kw}`]: on ? true : null }])) });
    refreshBoxes();
  } catch (e) {
    fail(e);
    if (gen !== S.gen) return;
    // Pas faite, ou on ne sait pas : on montre l'état d'avant ; le serveur dira le vrai dès qu'il répondra.
    localKeyword(changed, kw, !on);
    renderRows();
    if (S.thread && !composer.isOpen() && !S.sel.size) renderThreadHead();
    sync();
  }
}
const listKey = () => JSON.stringify([S.gen, S.todo, S.boxId, S.search, S.searchAll, S.filter, S.cat, prefs.sort, prefs.threads]);
// Retire des lignes de la liste. Rend de quoi les y remettre, à leur place, si l'action échoue.
export function dropRows(rows) {
  const ids = new Set(rows.map((r) => r.id)), order = S.rows, key = listKey();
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
  return () => {
    if (key !== listKey()) return;
    const now = new Map(S.rows.map((r) => [r.id, r])), known = new Set(order.map((r) => r.id)), back = rows.filter((r) => !now.has(r.id));
    if (!back.length) return;
    S.rows = [...S.rows.filter((r) => !known.has(r.id)), ...order.filter((r) => now.has(r.id) || ids.has(r.id)).map((r) => now.get(r.id) || r)];
    S.pos += back.length; S.total += back.length;
    renderRows();
  };
}
// ----- tout ce que montre la liste, affiché ou non -----
const isWhole = (rows) => S.whole && rows.length > 1 && rows.length === S.sel.size;
// Les messages visés, avec leurs dossiers (pour « Annuler »), lus par pages. « upto » : la date du plus récent d'entre eux.
async function wholeList(run, acc, filter, upto, what, say) {
  const list = new Map();
  for (let position = 0; position < 200000;) {
    const r = await run([['Email/query', { accountId: acc, filter, sort: SORTS.date, position, limit: 250, calculateTotal: true }, 'q'], ['Email/get', { accountId: acc, '#ids': ref('q', 'Email/query', '/ids'), properties: ['mailboxIds', 'keywords', 'receivedAt'] }, 'e']]);
    for (const e of r.e.list) if (receivedOn(e) <= upto) list.set(e.id, e);
    if (!r.q.ids.length) break;
    position += r.q.ids.length;
    say(t(what, list.size, r.q.total ?? list.size));
  }
  return [...list.values()];
}
// « stop » : de quoi l'arrêter.
export const working = (text, stop = null) => { S.work = text; S.workStop = stop; keepFocus(els.listHead, renderListHead); };
const work = working;
// « change(message) » : la modification ; « undo(message) » : de quoi revenir en arrière.
async function wholeDo({ ask, change, undo, destroy = false, done }) {
  if (needsNet()) return;
  const run = bind(), acc = S.acc, gen = S.gen, filter = buildFilter(), upto = S.wholeAt;
  if (S.work || !(await confirmDialog(...ask)) || gen !== S.gen) return;
  let list = [], n = 0;
  const here = (text) => { if (gen === S.gen) work(text); };
  try {
    list = await wholeList(run, acc, filter, upto, 'Lecture de la liste : {0} sur {1}', here);
    for (let i = 0; i < list.length; i += 500) {
      const lot = list.slice(i, i + 500);
      await setEmails(run, acc, destroy ? { destroy: lot.map((m) => m.id) } : { update: Object.fromEntries(lot.map((m) => [m.id, change(m)])) });
      n += lot.length;
      here(t('{0} sur {1} traités', n, list.length));
    }
  } catch (e) { fail(e); }
  if (gen === S.gen) { S.work = ''; S.sel.clear(); S.whole = false; S.openId = null; S.thread = null; renderReader(); loadList(); refreshBoxes(); }
  if (!n) return;
  toast(done(n), { timeout: 12000, ...(undo ? { action: { label: undoLabel(), fn: async () => {
    const back = list.slice(0, n);
    try { for (let i = 0; i < back.length; i += 500) await setEmails(run, acc, { update: Object.fromEntries(back.slice(i, i + 500).map((m) => [m.id, undo(m)])) }); } catch (e) { fail(e); }
    if (gen === S.gen) sync();
  } } } : {}) });
}
function wholeMove(destId) {
  const name = boxName(S.boxes.get(destId)), marks = (m) => ({ ...junkPatch(m, destId), ...(m.keywords[BACK] ? unsnoozed(m) : {}) });
  return wholeDo({ ask: [t('Déplacer {0} éléments vers « {1} » ?', S.wholeTotal, name), t('Cela comprend ceux qui ne sont pas affichés.'), t('Déplacer'), false],
    change: (m) => ({ mailboxIds: { [destId]: true }, ...marks(m) }), undo: (m) => ({ mailboxIds: { ...m.mailboxIds }, ...Object.fromEntries(Object.keys(marks(m)).map((k) => [k, m.keywords[k.slice(9)] ? true : null])) }),
    done: (n) => t('{0} messages déplacés vers « {1} »', n, name) });
}
const wholeKeyword = (kw, on) => wholeDo({ ask: [kw === '$seen' ? (on ? t('Marquer {0} éléments comme lus ?', S.wholeTotal) : t('Marquer {0} éléments comme non lus ?', S.wholeTotal)) : on ? t('Ajouter un indicateur à {0} éléments ?', S.wholeTotal) : t('Retirer l’indicateur de {0} éléments ?', S.wholeTotal), t('Cela comprend ceux qui ne sont pas affichés.'), t('Continuer'), false],
  change: () => ({ ['keywords/' + kw]: on ? true : null }), undo: (m) => ({ ['keywords/' + kw]: m.keywords[kw] ? true : null }), done: (n) => t('{0} messages modifiés', n) });
export async function moveRows(rows, destId) {
  if (isWhole(rows)) return wholeMove(destId);
  rows = rows.filter((r) => !r.email.mailboxIds[destId] || Object.keys(r.email.mailboxIds).length > 1);
  if (!rows.length || !destId || !S.started) return;
  // Tout, « Annuler » compris, s'adresse au compte où l'action a commencé.
  const run = bind({ spare: true }), acc = S.acc, gen = S.gen, name = boxName(S.boxes.get(destId));
  const { go, back } = moveSets(rows.flatMap(scope), destId);
  const restore = dropRows(rows);
  try {
    await setEmails(run, acc, { update: go });
    refreshBoxes();
    toast(rows.length > 1 ? t('{0} conversations déplacées vers « {1} »', rows.length, name) : t('Déplacé vers « {0} »', name), { action: { label: undoLabel(), fn: async () => {
      try { await setEmails(run, acc, { update: back }); if (gen === S.gen && netDown()) restore(); } catch (e) { fail(e); }
      if (gen === S.gen) sync();
    } } });
  } catch (e) { fail(e); if (gen === S.gen) { restore(); sync(); } }
}
// Ce qui range ces messages dans « destId » (« go »), et ce qui les remet où ils étaient (« back », pour « Annuler »).
function moveSets(list, destId) {
  const go = {}, back = {};
  for (const m of list) {
    const marks = { ...junkPatch(m, destId), ...(m.keywords[BACK] ? unsnoozed(m) : {}) }; // classé : il n'est plus « de retour »
    go[m.id] = { mailboxIds: { [destId]: true }, ...marks };
    back[m.id] = { mailboxIds: { ...m.mailboxIds }, ...Object.fromEntries(Object.keys(marks).map((k) => [k, m.keywords[k.slice(9)] ? true : null])) };
  }
  return { go, back };
}
// Envoyer et archiver (voir compose.js) : seulement en réponse à un message de ce compte, qui a des archives où aller et n'y est
// pas déjà.
function canArchiveReply(c) {
  const m = c.orig;
  if (prefs.sendArchive === 'off' || c.mode === 'draft' || !m?.mailboxIds || c.acc !== S.acc) return false;
  const a = archiveOf(m);
  return !!a && !m.mailboxIds[a.id];
}
// Le message auquel on vient de répondre quitte son dossier pour les archives, avec, si la liste montre des conversations, les
// messages de sa conversation qui sont dans ce même dossier. Rend de quoi les y remettre, ou null s'il n'y avait rien à faire.
async function archiveReplied(c) {
  if (!canArchiveReply(c)) return null;
  const run = bind({ spare: true }), acc = c.acc, gen = S.gen;
  let m = c.orig, list = null;
  try {
    // Lu de nouveau : le message a pu changer de dossier depuis qu'on a commencé à répondre.
    const r = await run([['Email/get', { accountId: acc, ids: [m.id], properties: ['threadId', 'mailboxIds', 'keywords'] }, 'e'],
      ...(prefs.threads !== 'off' ? [['Thread/get', { accountId: acc, '#ids': ref('e', 'Email/get', '/list/*/threadId') }, 't'],
        ['Email/get', { accountId: acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: ['mailboxIds', 'keywords'] }, 'm']] : [])]);
    m = r.e.list[0];
    if (!m) return null;
    list = r.m?.list || null;
  } catch { /* sans réseau ni copie : ce qu'on en savait en ouvrant la réponse */ }
  const dest = archiveOf(m);
  if (!dest || m.mailboxIds[dest.id]) return null;
  const home = Object.keys(m.mailboxIds);
  list = (list || [m]).filter((x) => x.id === m.id || (!x.keywords.$draft && home.some((id) => x.mailboxIds[id])));
  if (!list.some((x) => x.id === m.id)) list.push(m);
  const { go, back } = moveSets(list, dest.id), ids = new Set(list.map((x) => x.id));
  const restore = gen === S.gen ? dropRows(S.rows.filter((x) => ids.has(x.email.id) || x.members?.some((y) => ids.has(y.id)))) : () => {};
  try { await setEmails(run, acc, { update: go }); } catch (e) { if (gen === S.gen) { restore(); sync(); } throw e; }
  refreshBoxes();
  return async () => {
    await setEmails(run, acc, { update: back });
    if (gen === S.gen) { if (netDown()) restore(); sync(); }
  };
}
// Classer ou déclasser comme indésirable : en plus du déplacement, on pose les mots-clés
// standard ($junk / $notjunk) dont le filtre antipourriel du serveur se sert pour apprendre.
export const isJunk = (x) => { const j = role('junk')?.id; return !!j && !!(x.email || x).mailboxIds[j]; };
export function junkPatch(m, destId) {
  const j = role('junk')?.id;
  if (!j) return {};
  if (destId === j) return { 'keywords/$junk': true, 'keywords/$notjunk': null };
  return m.mailboxIds[j] ? { 'keywords/$junk': null, 'keywords/$notjunk': true } : {};
}
const notJunk = (rows) => { const inbox = role('inbox'); if (inbox) moveRows(rows, inbox.id); };
// Sans dossier d'archives sur ce compte, on propose de le créer la première fois.
export async function archiveRows(rows) {
  if (!rows.length || !S.started) return;
  const a = archiveBox();
  if (a) return moveRows(rows, a.id);
  if (S.boxes.get(S.boxId)?.shared) return toast(t('Cette boîte partagée n’a pas de dossier d’archives : déplacez le message vers l’un de ses dossiers.'), { error: true });
  if (!(await confirmDialog(t('Créer un dossier « Archives » ?'), t('Ce compte n’a pas de dossier d’archives. Harfang peut en créer un, puis y ranger ce que vous archivez.'), t('Créer'), false))) return;
  try {
    const made = (extra) => jmap([['Mailbox/set', { accountId: S.acc, create: { n: { name: t('Archives'), parentId: null, ...extra } } }, 's']]);
    // Tous les serveurs ne laissent pas fixer le rôle d'un dossier : à défaut, son nom suffit.
    await made({ role: 'archive' }).catch(() => made({}));
    await loadBoxes();
    if (archiveBox()) moveRows(rows, archiveBox().id);
  } catch (e) { fail(e); }
}
export async function deleteRows(rows) {
  if (!rows.length || !S.started) return;
  const run = bind({ spare: true }), acc = S.acc, gen = S.gen;
  const trash = theirRole('trash') || role('trash');
  const emails = rows.flatMap(scope);
  if (trash && !emails.every((m) => m.mailboxIds[trash.id])) return moveRows(rows, trash.id);
  if (isWhole(rows)) return wholeDo({ ask: [t('Supprimer définitivement {0} éléments ?', S.wholeTotal), t('Cette action est irréversible, et comprend ceux qui ne sont pas affichés.'), t('Supprimer')], destroy: true, done: (n2) => t('{0} messages supprimés', n2) });
  const n = rows.length;
  if (!(await confirmDialog(n > 1 ? t('Supprimer définitivement {0} conversations ?', n) : t('Supprimer définitivement ?'), t('Cette action est irréversible.'), t('Supprimer')))) return;
  const restore = dropRows(rows);
  try { await setEmails(run, acc, { destroy: emails.map((m) => m.id) }); refreshBoxes(); } catch (e) { fail(e); if (gen === S.gen) { restore(); sync(); } }
}

// Rend ce que rend l'ouverture de la rédaction : faux si celle qui était ouverte n'a pas voulu se fermer.
// « more » : des destinataires déjà choisis, par exemple (étapes rapides).
export function compose(mode, email, more = {}) {
  if (!S.started) return; // un autre compte est en train de s'ouvrir
  if (S.view !== 'mail') setView('mail');
  if (mode === 'new') return composer.open({ mode, ...more });
  if (mode === 'replyDefault') mode = prefs.replyAll === 'on' ? 'replyAll' : 'reply';
  const target = email || (S.thread && newest(shownOf(S.thread.emails)));
  if (target) return composer.open({ mode, email: target, ...more });
}

// ---------- synchronisation ----------
let syncing = false, syncAgain = false;
export async function sync() {
  if (!S.started || netDown()) return; // de retour, le réseau le dira
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  await Promise.race([caught(), new Promise((r) => setTimeout(r, 8000))]);
  await applyOwnRules();
  await applyTidy();
  const before = role('inbox')?.unreadEmails || 0, had = new Set(S.rows.map((r) => r.id)), gen = S.gen, listed = !S.loading && S.view === 'mail' && !S.search, box = S.boxId;
  try {
    await Promise.all([loadBoxes().catch((e) => { if (gen === S.gen && !e?.auth) boxesSoon(); throw e; }), loadList({ silent: true })]);
    if (gen === S.gen && !ALONE) { wakeSnoozed(); checkNudges(); checkTodos(); tidyNotices(); stockSoon(); sweepIgnored(); sweepScreen(); }
    if (gen === S.gen && !ALONE && listed && box === S.boxId && !S.search && S.view === 'mail' && !document.hidden) {
      const fresh = S.rows.filter((x) => !had.has(x.id) && !x.back && rowUnread(x));
      if (fresh.length) say(fresh.length > 1 ? t('{0} nouveaux messages', fresh.length) : t('Nouveau message de {0} : {1}', who(fresh[0].email.from?.[0]), fresh[0].email.subject || t('(sans objet)')), prefs);
    }
    const inbox = gen === S.gen && role('inbox');
    const r = rules(), here = L.on ? L.active?.id || '' : '';
    if (!ALONE && inbox && inbox.unreadEmails > before && document.hidden && prefs.notify && !prefs.pushOn && globalThis.Notification?.permission === 'granted' && !quietNow(r) && boxWanted(r, here, inbox.id, inbox.id)) {
      const said = { account: accountName(), detail: prefs.notifDetail, lang: lang() };
      const news = S.boxId === inbox.id && !S.search ? S.rows.filter((x) => !had.has(x.id) && !x.back && rowUnread(x)).slice(0, 3).reverse() : [];
      for (const { email: e } of news.filter((x) => fromWanted(r, x.email.from?.[0]))) {
        const code = ['none', 'sender'].includes(said.detail) ? '' : codeIn({ subject: e.subject, text: e.preview });
        showHere(notice({ ...said, from: e.from?.[0], subject: e.subject, text: e.preview, code }), e.id, () => openById(e.id), { account: here, mail: true, code });
      }
      if (!news.length && r.people === 'all') showHere(notice({ ...said, detail: 'none' }), 'arrivee');
    }
  } catch {}
  syncing = false;
  if (syncAgain) { syncAgain = false; sync(); }
}
export const syncSoon = debounce(sync, 600);
// Seuls des dossiers ont changé, leurs nombres le plus souvent (voir live.js) : la liste reste telle quelle.
const boxesSoon = debounce(() => readBoxes(), 600);
// On revient sur la page : les nombres d'abord, tout de suite. « sync » attend les règles et le ménage, parfois plusieurs secondes.
const boxesNow = debounce(() => readBoxes(), 30);
// Page sous les yeux, entre deux actualisations complètes : si le nombre a bougé sans que le flux l'ait dit, la liste est relue aussi.
async function glance() {
  if (!S.started || netDown()) return;
  const of = () => { const b = role('inbox'); return `${b?.totalEmails} ${b?.unreadEmails}`; }, gen = S.gen, was = of();
  try { await loadBoxes(); if (gen === S.gen && of() !== was) syncSoon(); } catch (e) { if (gen === S.gen && !e?.auth) syncSoon(); } // la liste avec les nombres
}
// Les règles que Harfang applique lui-même : à ce qui vient d'arriver, avant de le montrer.
let ruling = null;
async function applyOwnRules() {
  if (!S.started || !ownRules() || !(S.session.rulesActive || hasRules())) return;
  ruling ||= api(mailPath('/rules/run'), { method: 'POST', body: '{}' }).catch(() => null).finally(() => { ruling = null; });
  await Promise.race([ruling, new Promise((r) => setTimeout(r, 4000))]);
}
// La réponse d'absence : tant qu'elle répond, la boîte de réception le dit.
const dayLabel = (day) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
async function refreshAway() {
  const gen = S.gen, a = await readAway(S.acc).catch(() => null);
  if (gen !== S.gen || !a) return;
  S.away = isAway(a) ? a : null;
  if (S.view === 'mail') renderRows();
}
async function awayOff() {
  const a = S.away;
  if (!a) return;
  try { await writeAway(S.acc, { ...a, on: false }); S.away = null; renderRows(); toast(t('Réponse automatique désactivée'), { action: { label: undoLabel(), fn: () => writeAway(S.acc, a).then(refreshAway, fail) } }); } catch (e) { fail(e); }
}
// Le compte, dans une notification : s'il n'y en a qu'un, le nommer n'apprendrait rien.
const accountName = () => (L.on && L.accounts.length > 1 ? L.active?.title || '' : '');
// Les notifications des messages lus depuis, ici ou ailleurs, n'ont plus lieu d'être ; et l'icône dit combien il en reste.
export const tidyNotices = debounce(async () => {
  if (!S.started) return;
  badgeNow();
  const acc = L.on ? L.active?.id : '', gen = S.gen, shown = (await shownNotices()).filter((n) => n.data?.email && !n.data.kind); // un rappel reste
  const list = shown.filter((n) => (n.data.account || acc) === acc);
  // Celles des autres comptes : lues ailleurs (ou ici, dans « Toutes les boîtes »), elles ne restent pas non plus.
  if (L.on) {
    const by = new Map();
    for (const n of shown) if (n.data.account && n.data.account !== acc) by.set(n.data.account, [...(by.get(n.data.account) || []), n]);
    for (const [id, ns] of by) unreadIn(id, ns.map((n) => n.data.email)).then((left) => { if (left) for (const n of ns) if (!left.has(n.data.email)) n.close(); });
  }
  if (!list.length) return;
  try {
    const r = await jmap([['Email/get', { accountId: S.acc, ids: list.map((n) => n.data.email), properties: ['keywords'] }, 'e']]);
    if (gen !== S.gen) return;
    const left = new Set(r.e.list.filter((e) => !e.keywords.$seen).map((e) => e.id));
    for (const n of list) if (!left.has(n.data.email)) n.close();
  } catch { /* à la prochaine fois */ }
}, 700);
// Les non-lus des comptes qui préviennent cet appareil ; de tous, si aucun ne le fait.
function badgeNow() {
  // Avant que les autres comptes aient été relus, une somme partielle effacerait le bon nombre posé par une notification.
  if (L.on && !L.unreadKnown) return;
  const told = L.on && L.accounts.some((a) => a.watch) ? L.accounts.filter((a) => a.watch) : L.accounts;
  setBadge(L.on ? told.reduce((n, a) => n + (L.unread.get(a.id) || 0), 0) : role('inbox')?.unreadEmails || 0);
}
// Une notification cliquée : le message lui-même, dans le compte qui l'a reçu.
let clicked = null; // … avant que la page soit prête
let lastAsked = null; // le dernier message demandé ainsi, et quand : une mise à jour qui recharge la page le rouvre
async function openNotified({ compte = '', message = '', agenda = false, taches = false, ecrire = null, partage = '', brouillon = '', reglages = '', journee = false }) {
  if (!S.started) { clicked = { compte, message, agenda, taches, ecrire, partage, brouillon, reglages, journee }; return; }
  if (message) lastAsked = { compte, message, at: Date.now() };
  if (reglages === 'appareils') return showDevices();
  // Le résumé du matin : « Ma journée ».
  if (journee) { document.querySelectorAll('dialog[open]').forEach((d) => { if (!d.classList.contains('relogin')) d.close(); }); return toggleDay(true); }
  // La fenêtre de rédaction : son brouillon. S'il n'est plus là, elle devient Harfang, le temps de le dire.
  if (brouillon) { if (S.view !== 'mail') await setView('mail'); await openDraft(brouillon); if (!composer.isActive()) setTimeout(() => location.replace('/'), 2500); return; }
  if (ecrire || partage) history.replaceState(null, '', '/');
  if (partage && !(ecrire = partage === '1' ? await fromShare() : null)) { if (partage !== '1') toast(t('Le partage n’a pas pu être reçu. Réessayez.'), { error: true }); return; }
  if (ecrire) { if (S.view !== 'mail') await setView('mail'); composer.open({ mode: 'new', ...ecrire }); return; }
  if (L.on && compte && compte !== L.active?.id) { if (L.accounts.some((a) => a.id === compte)) await switchAccount(compte, () => (agenda ? setView('calendar') : taches ? setView('tasks') : message && openById(message))); return; }
  document.querySelectorAll('dialog[open]').forEach((d) => { if (!d.classList.contains('relogin')) d.close(); });
  if (agenda) { if (agendaHere()) setView('calendar'); return; }
  if (taches) { if (tasksHere()) setView('tasks'); return; }
  if (S.view !== 'mail') await setView('mail');
  if (message) openById(message);
}
// Les appareils connectés, dans les paramètres : « Compte » avec un seul serveur, « Profil et sécurité » avec les comptes locaux.
function showDevices() {
  if (location.search) history.replaceState(null, '', '/');
  document.querySelectorAll('dialog[open]').forEach((d) => { if (!d.classList.contains('relogin')) d.close(); });
  openSettings(L.on ? 'profile' : 'account');
  setTimeout(() => { const box = document.getElementById('appareils'); box?.scrollIntoView({ block: 'start' }); box?.querySelector('.set-alert input')?.focus({ preventScroll: true }); }, 300);
}
// Une arrivée pendant qu'on a Harfang sous les yeux : la liste la montre, si c'est elle qu'on regarde ; sinon, un mot.
// Un code à usage unique s'annonce toujours, avec de quoi le copier.
function arrived({ title, body, compte = '', message = '', rappel = '', reunion = '', code = '', ouvrir = '' }) {
  if (ouvrir === 'appareils') return toast([title, String(body || '').split('\n')[0]].filter(Boolean).join(' — '), { timeout: 30000, action: { label: t('Voir les appareils'), fn: showDevices } });
  if (!S.started || ALONE) return; // la fenêtre principale l'annonce
  if (rappel) { if (!reminded(rappel)) tellAlarm({ title, body }, rappel, () => openNotified({ compte, agenda: ouvrir !== 'taches', taches: ouvrir === 'taches' }), reunion ? { url: reunion } : null, ouvrir === 'taches'); return; }
  const here = !L.on || !compte || compte === L.active?.id, inbox = S.boxes.get(S.boxId)?.role === 'inbox' && !S.search && S.view === 'mail' && !composer.isOpen();
  if (here) syncSoon();
  if (L.on) refreshUnread().then(badgeNow, () => {});
  const acts = [code && { label: t('Copier le code'), fn: () => copyText(code, t('Code copié : {0}', code)) }, message && { label: t('Ouvrir'), fn: () => openNotified({ compte, message }) }].filter(Boolean);
  if (code || !(here && inbox && !(mobile.matches && document.body.classList.contains('reading')))) toast([title, body?.split('\n')[0]].filter(Boolean).join(' — '), { timeout: code ? 60000 : 9000, action: acts });
}
// « Copier le code », choisi dans une notification : copié si le navigateur le permet sans geste ; sinon, un mot pour le faire.
async function copyNotified(code) {
  if (await copyText(code, t('Code copié : {0}', code), true)) return;
  toast(t('Code : {0}', code), { timeout: 60000, action: { label: t('Copier'), fn: () => copyText(code, t('Code copié : {0}', code)) } });
}
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.arrivee) arrived(e.data.arrivee);
  else if (typeof e.data?.copie === 'string') copyNotified(e.data.copie);
  else if (e.data?.reglages) openNotified({ reglages: e.data.reglages });
  else if (e.data?.journee) openNotified({ journee: true });
  else if (e.data?.compte != null || e.data?.message || e.data?.agenda || e.data?.taches) openNotified(e.data);
});
// Une mise à jour du serveur doit atteindre les pages déjà ouvertes : on compare la version servie
// à celle qui tourne ici, et on recharge dès que cela ne dérange pas.
let updateSeen = false;
const BUILD = /\/v\/([\w-]+)\//.exec(import.meta.url)?.[1] || ''; // celle qui tourne : hors ligne, la session peut en dire une autre
async function checkUpdate() {
  try {
    const about = await fetch('/api/about', { cache: 'no-store' }).then((r) => r.json());
    if (!about.build || about.build === (BUILD || S.session.build)) return;
    if (offline()) await keepApp().catch(() => {}); // sur un réseau lent, c'est celle-là qui s'ouvrira
    const busy = composer?.isActive() || composer?.isWaiting() || document.querySelector('dialog[open], .menu');
    if (!busy) return reloadKeeping();
    if (!updateSeen) { updateSeen = true; toast(t('Une nouvelle version de Harfang est prête.'), { timeout: 600000, action: { label: t('Recharger'), fn: () => location.reload() } }); }
  } catch {}
}
// Recharger sans perdre le message qu'on vient de demander (une notification cliquée réveille la page, et c'est souvent
// là qu'elle voit la nouvelle version) ni celui qui est ouvert : son adresse le rouvre, dans son compte.
function reloadKeeping() {
  const asked = lastAsked && Date.now() - lastAsked.at < 60e3 ? lastAsked : null;
  const message = asked?.message || (S.view === 'mail' && S.openId) || '';
  const compte = L.on ? asked?.compte || L.active?.id || '' : '';
  if (!message || ALONE) return location.reload();
  location.replace('/?' + new URLSearchParams({ ...(compte ? { compte } : {}), message }).toString());
}
let live = null, liveWired = false, liveTimer = 0;
function connectEvents() {
  live?.close();
  // Repris après une coupure (« back »), le flux ne dit pas ce qui s'est passé entre-temps : on va voir.
  live = S.session.push && S.started ? follow(`${mailPath('/events')}?p=${prefs.owner || ''}`, (what) => { trace.debug('flux en direct :', what); if (what === 'boxes') boxesSoon(); else syncSoon(); }) : null;
  clearInterval(liveTimer);
  // Cachée, la page relit au moins les nombres de ses dossiers : un message lu ailleurs ne se dit pas toujours par le flux,
  // et le titre de l'onglet (« (3) Boîte de réception ») resterait faux tant qu'on ne revient pas sur elle.
  // Toutes les minutes sans flux ; avec, toutes les cinq, et les seuls nombres chaque minute. Cachée, toutes les deux minutes.
  let tick = 0;
  liveTimer = setInterval(() => {
    tick++;
    if (document.hidden) { if (tick % 2 === 0) boxesSoon(); } else if (!S.session.push || tick % 5 === 0) { sync(); checkUpdate(); refreshPrefs(); } else glance();
  }, 60e3);
  // Les écouteurs de la page ne sont posés qu'une fois, même si on change de compte de courriel.
  if (liveWired) return;
  liveWired = true;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { boxesNow(); syncSoon(); checkUpdate(); refreshPrefs(); } });
  addEventListener('focus', checkUpdate);
  // Le réseau a changé, l'appareil sort de veille : les demandes d'avant sont sans doute perdues, et le flux avec elles.
  onWake((why) => { dropStale(); live?.check(why !== 'retour'); if (S.started) { boxesNow(); syncSoon(); refreshPrefs(); } });
}
// Le lien avec Harfang est coupé : un bandeau le dit. Une coupure d'un instant (page rechargée, réseau qui change) ne se voit pas.
let netTimer = 0;
onNet((down) => {
  clearTimeout(netTimer);
  if (!down) { paintNet(false); if (S.started) { live?.check(true); syncSoon(); checkUpdate(); } return; }
  netTimer = setTimeout(() => paintNet(true), 1200);
});
onKept(() => { if (document.body.classList.contains('net-down')) paintNet(netDown()); });
function paintNet(down) {
  document.body.classList.toggle('net-down', down);
  if (!els.net) return;
  const since = offline() && keptSince(), today = since && new Date(since).toDateString() === new Date().toDateString();
  const what = since && today ? t('Hors ligne : messages gardés sur cet appareil à {0}.', new Date(since).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })) : since ? t('Hors ligne : messages gardés sur cet appareil le {0}.', new Date(since).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }))
    : navigator.onLine === false ? t('Hors ligne : ce que vous voyez date d’avant la coupure.') : t('Harfang ne répond pas. Nouvel essai en cours…');
  els.net.replaceChildren(...(down ? [h('span.spin'), h('span', what)] : []));
}

// ---------- paramètres, aide, compte ----------
function applyLayout() {
  applyPrefs();
  // Un filet à la couleur du compte ouvert, pour savoir d'un coup d'œil où l'on est.
  document.documentElement.style.setProperty('--acct', L.on && L.active ? COLORS[L.active.color] || 'transparent' : 'transparent');
  const main = app.querySelector('.main');
  if (main) { main.dataset.pane = skinNow() === 'fil' ? 'off' : prefs.pane; main.style.setProperty('--list-w', px(prefs.listWidth) + 'px'); }
  app.querySelector('.split')?.setAttribute('aria-valuenow', String(prefs.listWidth));
  document.body.dataset.view = S.view;
}
// Un compte qui s'ouvre repart de rien : aucun geste ne peut viser l'ancien.
function blank() {
  Object.assign(S, { pos: 0, cat: null, view: 'mail', headersOk: true, identities: [], boxes: new Map(), boxId: null, filter: 'all', search: '', searchAll: false,
    rows: [], nudges: 0, todo: false, due: null, total: 0, loading: false, searching: null, skipped: 0, sel: new Set(), whole: false, work: '', noKeywords: false, openId: null, anchor: null, thread: null, imagesOk: new Set(), dragging: null, started: false, frames: new Map(), cards: new Map(), groups: [], away: null });
  S.listToken++; S.readToken++;
}
// ----- boîtes partagées (JMAP) -----
// Sur un serveur JMAP, une boîte partagée avec la personne (« info@… ») est un autre compte que le serveur lui ouvre : on l'ouvre
// à la place de la sienne, le temps d'y travailler, et l'on revient de même. Ce que l'appareil garde hors ligne, les règles tenues
// par Harfang et la réponse d'absence restent ceux de la boîte de la personne.
export const sharedAccounts = () => S.session?.shared || [];
// Le compte de la personne, même quand une boîte partagée est ouverte : son carnet, son agenda, ses photos.
export const homeAcc = () => S.session?.home?.accountId || S.acc;
// L'adresse d'un message dans Harfang : elle l'ouvre, dans son compte (voir askedView, et setLocal dans local.js).
export const mailLink = (e) => `${location.origin}/?${L.on && L.active ? `compte=${encodeURIComponent(L.active.id)}&` : ''}message=${encodeURIComponent(e.id)}`;
export async function openShared(id) {
  const home = S.session.home || { accountId: S.session.accountId, accountName: S.session.accountName, canSubmit: S.session.canSubmit };
  const to = id || home.accountId, sh = sharedAccounts().find((x) => x.id === to);
  if (to === S.acc || (to !== home.accountId && !sh)) return false;
  const parked = composer?.isActive() ? await composer.park() : null;
  if (parked === false) return false;
  await composer?.flush();
  const gen = ++S.gen, name = sh?.name || home.accountName || S.session.username;
  live?.close(); live = null;
  S.session = sh ? { ...S.session, home, accountId: sh.id, accountName: sh.name, canSubmit: sh.canSubmit && !sh.readOnly, viewing: { id: sh.id, name: sh.name } } : { ...S.session, ...home, home: null, viewing: null };
  blank();
  if (els.nav) renderOpening({ title: name });
  try { if (!(await start(gen))) return false; } catch (e) { if (gen !== S.gen) return false; fail(e); if (sh) return openShared(null); return false; }
  toast(sh ? t('Boîte partagée « {0} » ouverte', sh.name) : t('De retour dans votre boîte'));
  return true;
}
// Passe à un autre compte de courriel sans recharger la page : on repart d'un état vierge pour ce compte.
// Renvoie true une fois le compte ouvert, false si on est resté (ou revenu) ailleurs.
let opened = null; // dernier compte ouvert pour de bon : c'est là qu'on revient si le suivant est en panne
export async function switchAccount(id, then) {
  const acc = L.accounts.find((a) => a.id === id);
  if (!acc) return false;
  const parked = composer?.isActive() ? await composer.park() : null, left = L.active;
  if (parked === false) return false;
  await composer?.flush();
  const gen = ++S.gen;
  // La rédaction tient à son compte : elle y attend, dans les brouillons.
  if (parked && left) toast(t('« {0} » attend dans les brouillons de « {1} ».', parked.subject || t('Nouveau message'), left.title), { timeout: 20000, action: { label: t('Reprendre'), fn: () => (L.active?.id === left.id && S.started ? openDraft(parked.draftId) : switchAccount(left.id, () => openDraft(parked.draftId))) } });
  try { localStorage.setItem('harfang.account', id); } catch {}
  live?.close(); live = null;
  L.active = acc; L.allOn = false;
  setAccount(id); scopePrefs(mailPath('/prefs'));
  blank();
  if (els.nav) renderOpening(acc);
  try {
    const session = await api(mailPath('/session'));
    if (gen !== S.gen) return false; // on a choisi un autre compte entre-temps
    S.session = { ...session, vapidKey: L.pushKey };
    if (!(await start(gen))) return false;
    await then?.();
    return true;
  } catch (e) {
    if (gen !== S.gen) return false;
    if (e.auth) { location.reload(); return false; } // session Harfang expirée : retour à la connexion
    // Compte en panne (serveur absent, mot de passe changé) : on le dit sur place, avec de quoi le régler,
    // et on revient au compte d'où l'on venait plutôt que de laisser un écran vide.
    const lost = e.unsure && !e.status; // Harfang lui-même ne répond pas : aucun compte n'y pourrait rien
    if ((!lost || offline()) && opened && opened !== id) {
      if (lost) toast(t('Hors ligne : « {0} » n’est pas gardé sur cet appareil.', acc.title), { error: true });
      else toast(`${acc.title} : ${t(e.message)}`, { error: true, timeout: 12000, action: { label: t('Régler'), fn: () => accountDialog(acc) } });
      await switchAccount(opened);
    } else {
      // … ou celui d'où l'on venait est en panne aussi : l'écran qui le dit et permet de réessayer. Sans recharger la page,
      // dont il ne resterait rien hors ligne.
      S.started = false;
      await boot();
    }
    return false;
  }
}
// Pendant qu'un compte s'ouvre, le courrier du précédent disparaît aussitôt : aucun geste ne peut viser le
// mauvais compte, et on voit ce qui se passe. On peut aussi choisir un autre compte sans attendre.
function renderOpening(acc) {
  const label = t('Ouverture de « {0} »…', acc.title);
  document.body.classList.remove('reading', 'composing', 'has-sel');
  applyLayout();
  els.search.value = '';
  els.alt.replaceChildren();
  els.nav.replaceChildren(...[L.on && accountBar('strip'), L.on && navHead(openSettings), h('p.muted.pad', label)].filter(Boolean));
  els.listHead.replaceChildren(h('div.lh-top', h('h1', { id: 'liste', tabIndex: -1 }, label)));
  els.rows.replaceChildren(...skeleton());
  els.rows.setAttribute('aria-busy', 'true');
  els.cmd.replaceChildren();
  els.reader.replaceChildren(h('div.empty', { role: 'status' }, h('span.spin'), h('p.big', label)));
  repaintBars();
}
// Dans un nouveau message : choisir le compte d'où il part. Ce qui est déjà saisi suit.
function fromAccounts(c) {
  if (!L.on || L.accounts.length < 2 || c.mode !== 'new') return null;
  return h('div.comp-row', h('span.comp-label', t('De')),
    h('select.comp-from', { 'aria-label': t('Compte d’envoi'), onchange: async (e) => {
      const id = e.target.value, whole = await composer.peek();
      if (!whole) return;
      const { atts, ...kept } = whole;
      // Les pièces déjà jointes sont rapatriées pour être déposées sur le nouveau compte.
      const files = (await Promise.all(atts.map(async (a) => {
        if (a.file) return a.file;
        try { const r = await fetch(blobUrl(a.blobId, a.name, a.type, true)); if (r.ok) return new File([await r.blob()], a.name, { type: a.type }); } catch {}
        toast(t('La pièce « {0} » n’a pas pu être reprise.', a.name), { error: true });
        return null;
      })));
      const old = await composer.detach();
      if (!old) return;
      const done = await switchAccount(id, async () => {
        // Le brouillon du premier compte n'est retiré qu'une fois le texte enregistré dans l'autre, avec toutes ses pièces.
        await composer.open({ mode: 'new', ...kept, moved: old.draftId && !files.includes(null) ? old : null });
        if (files.some(Boolean)) composer.attach(files.filter(Boolean));
        await composer.adoptImages();
      });
      // Compte en panne : on est revenu au premier, et le message se rouvre là où il en était.
      if (!done && S.started && !composer.isActive()) composer.open({ mode: 'new', ...kept, atts, draftId: old.draftId }).then(() => composer.adoptImages());
    } }, L.accounts.filter((a) => !a.needsPassword).map((a) => h('option', { value: a.id, selected: a.id === L.active.id }, `${a.title} — ${a.email || a.username}`))));
}
// Ouvre un message désigné par son identifiant, qu'il soit ou non dans la liste affichée.
export async function openById(id) {
  let row = rowById(id);
  if (!row) {
    try {
      const r = await jmap([['Email/get', { accountId: S.acc, ids: [id], properties: LIST_PROPS }, 'e']], [], { spare: true });
      const email = r.e.list[0];
      if (email) row = { id: email.id, email, members: [email] };
      else toast(t('Ce message n’est plus là : il a été supprimé ou déplacé.'));
    } catch (e) { return fail(e.net && offline() ? notKept(e) : e); }
  }
  if (row) openRow(row);
}
export function settingsCtx(section) {
  return {
    section, session: S.session, identities: S.identities, setIdentities: (list) => { S.identities = list; }, extraSections: L.on ? localSections(S.session) : null, person: L.on ? L.user.display || L.user.name : '',
    account: accountName(), accountId: L.on ? L.active?.id || '' : '', noKeywords: S.noKeywords, calendars: has(CAP.calendars) || !!S.session.feeds, alarms: readAlarms, badgeNow, pushElsewhere: false, applyLayout, flatBoxes, boxName, box: (id) => S.boxes.get(id), CATS, catName,
    refresh: () => { applyLayout(); renderNav(); renderRows(); if (S.thread && !composer.isOpen()) renderReader(); },
    reload: () => { closeReader(); loadList(); }, boxes: S.boxes, role, sync, away: refreshAway, goHome: () => openShared(null), makeRoom, setScreening, shortcuts: showShortcuts,
  };
}
export const openSettings = (section) => { if (S.started) openSettingsDialog(settingsCtx(section)); };
// « Quoi de neuf » (voir nouveautes.js) : à qui parle chaque nouveauté, et ce que fait « Essayer ».
Object.assign(newsHooks, {
  fits: (k) => (k === 'admin' ? L.on && L.user?.role === 'admin' : k === 'gmail' ? !!S.session?.gmail : k === 'imap' ? S.session?.backend === 'imap' : k === 'offline' ? !!S.session?.offline : k === 'agenda' ? agendaHere() || tasksHere() : k === 'spell' ? !!S.session?.spellcheck : k === 'local' ? L.on : k === 'home' ? L.on && !!S.session?.home : true),
  act(go) {
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    if (go.startsWith('settings:')) return openSettings(go.slice(9));
    if (go === 'journee') return toggleDay(true);
    // L'ajout rapide : dans l'agenda, sinon dans les tâches ; le curseur dans son champ.
    if (go === 'agenda') {
      const view = agendaHere() ? 'calendar' : 'tasks';
      if (view === 'calendar' && prefs.calQuick !== 'on') { prefs.calQuick = 'on'; savePrefs(); }
      Promise.resolve(S.view === view || setView(view)).then(() => setTimeout(() => els.alt.querySelector('.qa input')?.focus(), 300));
      return undefined;
    }
    if (go === 'gmail') {
      const inbox = role('inbox');
      if (inbox && (S.boxId !== inbox.id || S.search || S.todo)) selectBox(inbox.id);
      setTimeout(() => els.listHead.querySelector('.gm-tabs .chipbtn')?.focus(), 600);
    }
    return undefined;
  },
});
// ---------- modules : courriel, contacts, agenda ----------
const contactList = () => [...contacts].reverse().map(([email, name]) => ({ name, email }));
// De quoi tenir l'agenda et le carnet. Tout y reste au compte ouvert en ce moment, même si l'on en change ensuite.
export function moduleCtx() {
  const acc = homeAcc(), viewing = !!S.session.viewing;
  return { accountId: () => acc, compose: (to) => { setView('mail').then(() => composer.open({ mode: 'new', to })); }, note: noteCards, own: !!S.session.ownBook, fail, imap: () => S.session.backend === 'imap', identities: () => S.identities, canSubmit: () => !viewing && !!S.session.canSubmit, role, contacts: contactList,
    run: bind(), feeds: !!S.session.feeds, openContact, openMessage: (compte, message) => openNotified({ compte, message }),
    // Partager un de ses calendriers (voir partage.js) ; pas ceux d'une boîte partagée qu'on regarde.
    share: !viewing && { can: canShareCal, open: (c) => shareCal(c, acc) } };
}
// Un compte sans agenda montre quand même ceux auxquels on s'abonne, et ceux des autres comptes.
const agendaHere = () => has(CAP.calendars) || !!S.session.feeds;
function moduleButtons() {
  const btn = (view, ic, label) => h('button.module', { type: 'button', 'aria-pressed': String(S.view === view), title: label, 'aria-label': label, onclick: () => setView(view) }, icon(ic), h('span', label));
  return [btn('mail', 'mail', t('Courriel')), has(CAP.contacts) && btn('contacts', 'users', t('Contacts')), agendaHere() && btn('calendar', 'calendar', t('Agenda')), tasksHere() && btn('tasks', 'tasks', t('Tâches'))];
}
export async function setView(view, whole = false, more = {}) {
  if (view === S.view || !S.started) return;
  // Le carnet et l'agenda sont ceux de la personne : on quitte d'abord la boîte partagée.
  if (view !== 'mail' && S.session.viewing && !(await openShared(null))) return;
  // Une rédaction en cours reste sous la main, rangée ; s'il n'y a rien d'écrit, elle se ferme. (« whole » : on la reprend en grand.)
  if (!whole && composer.isActive() && !(await composer.aside())) return;
  S.view = view;
  closeNav(true);
  applyLayout(); renderNav();
  const base = moduleCtx(), ctx = { ...base, extra: [todoable() && todoSource((compte, message) => openNotified({ compte, message })), tasksHere() && taskSource(base)].filter(Boolean), ...more };
  L.allOn = view === 'all';
  if (L.on) repaintBars();
  if (view === 'all') mountUnified(els.alt, async (id) => { await setView('mail'); openById(id); }, parseSearch);
  else if (view === 'contacts') mountContacts(els.alt, ctx);
  else if (view === 'calendar') mountCalendar(els.alt, ctx);
  else if (view === 'tasks') mountTasks(els.alt, ctx);
  // De retour au courriel : ses nombres ont pu changer pendant qu'on regardait ailleurs.
  else { els.alt.replaceChildren(); setTitle(); refreshBoxes(); }
}
async function advancedSearch({ ask: said = false } = {}) {
  const q = parseSearch(els.search.value || S.search);
  const f = (type, value = '') => h('input.field', { type, value });
  const from = f('text', q.from), to = f('text', q.to), subject = f('text', q.subject), words = f('text', q.text), after = f('date', q.after), before = f('date', q.before);
  const attach = h('input.check', { type: 'checkbox', checked: !!q.attach }), everywhere = h('input.check', { type: 'checkbox', checked: S.searchAll });
  const row = (label, el) => h('label.stack', h('span', label), el);
  // Avec l'assistant : la recherche se dit en mots de tous les jours, et remplit les champs, qu'on relit avant de chercher.
  let ac = null;
  const smart = assistantOn(S.session), phrase = smart && h('input.field', { type: 'text', maxlength: '300', autocomplete: 'off', enterkeyhint: 'go', 'aria-label': t('Décrivez ce que vous cherchez'),
    placeholder: t('Ex. : les factures reçues de Paul depuis septembre'), onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); understand(); } } });
  const go = smart && h('button.btn', { type: 'button', onclick: () => understand() }, icon('sparkle', 16), h('span', t('Remplir')));
  const note = smart && h('p.muted.ai-search-note', { 'aria-live': 'polite' }, t('Seule cette phrase est envoyée à l’assistant. Vous voyez la recherche avant de la lancer.'));
  async function understand() {
    const text = phrase.value.trim();
    if (!text) { phrase.focus(); return; }
    ac?.abort(); ac = new AbortController();
    go.disabled = true; note.textContent = t('L’assistant lit votre demande…');
    try {
      const o = await askSearch(text, { signal: ac.signal });
      from.value = o.from; to.value = o.to; subject.value = o.subject; words.value = o.text; after.value = o.after; before.value = o.before; attach.checked = o.attach;
      note.textContent = t('Relisez la recherche ci-dessous, puis lancez-la.') + ' ' + byWhom(S.session);
    } catch (e) { if (!e.aborted) note.textContent = t(e.message); }
    go.disabled = false;
  }
  const ok = await dialog({ title: t('Recherche avancée'), ok: t('Rechercher'), onOpen: () => { if (said && phrase) phrase.focus(); }, body: h('div.form-grid',
    smart && h('div.stack.ai-search', h('label.stack', h('span', t('Décrivez ce que vous cherchez')), h('div.ai-search-row', phrase, go)), note),
    row(t('De'), from), row(t('À'), to), row(t('Objet'), subject), row(t('Contient les mots'), words), row(t('Reçu après le'), after), row(t('Reçu avant le'), before),
    h('label.inline', attach, h('span', t('Avec pièce jointe'))), h('label.inline', everywhere, h('span', t('Chercher dans tous les dossiers')))) });
  ac?.abort();
  if (!ok) return;
  const quote = (v) => (/\s/.test(v) ? `"${v}"` : v);
  const parts = [words.value.trim(), from.value.trim() && 'de:' + quote(from.value.trim()), to.value.trim() && 'à:' + quote(to.value.trim()), subject.value.trim() && 'objet:' + quote(subject.value.trim()),
    after.value && 'après:' + after.value, before.value && 'avant:' + before.value, attach.checked && 'pj'].filter(Boolean);
  S.searchAll = everywhere.checked && parts.length > 0;
  runSearch(parts.join(' '));
}
function showShortcuts() {
  const rows = [['J / ↓', t('Message suivant')], ['K / ↑', t('Message précédent')], ['N', t('Nouveau message')], ['R', t('Répondre')], ['A', t('Répondre à tous')], ['F', t('Transférer')],
    ['E', t('Archiver')], [t('Suppr'), t('Supprimer')], ['V', t('Déplacer')], ['U', t('Lu / non lu')], ['S', t('Indicateur')], ['T', t('À faire')], ['X', t('Sélectionner')], ['D', t('Ma journée')],
    ['/', t('Rechercher')], [t('Ctrl + K'), t('Palette de commandes')], [t('Ctrl + Maj + 1…9'), t('Étapes rapides')], [t('Ctrl + Entrée'), t('Envoyer le message')], [t('Ctrl + Maj + Entrée'), t('Envoyer et archiver (en réponse)')],
    ...(S.session?.spellcheck ? [['F7', t('La faute suivante, dans la rédaction')]] : []), [t('Échap'), t('Fermer ou annuler')], ['?', t('Afficher cette aide')]];
  dialog({ title: t('Raccourcis clavier'), ok: t('Fermer'), cancel: null, body: h('dl.keys', rows.map(([k, l]) => [h('dt', h('kbd', k)), h('dd', l)])) });
}
const refreshNow = () => { if (netDown()) { retryNow(); toast(t('Harfang ne répond pas. Nouvel essai en cours…'), { timeout: 2500 }); } else { sync(); toast(t('Courrier actualisé'), { timeout: 1800 }); } };
async function logout() {
  if (composer.isActive() && !(await composer.close())) return;
  if (waiting() && !(await confirmDialog(t('Se déconnecter sans les envoyer ?'), waiting() > 1 ? t('{0} messages attendent le réseau sur cet appareil : ils seront perdus.', waiting()) : t('Un message attend le réseau sur cet appareil : il sera perdu.'), t('Se déconnecter')))) return;
  // Ce que le délai d'annulation retenait encore part avant de fermer la session ; en cas d'échec, on reste pour le dire.
  if (!(await composer.flush())) return;
  await signOut();
}
function onKey(e) {
  if (e.defaultPrevented || !S.started || e.ctrlKey || e.metaKey || e.altKey || ALONE) return;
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
  // Pendant une rédaction, aucune touche n'agit sur les messages : le curseur est peut-être juste sorti du texte.
  if ((composer.isOpen() && !S.sel.size || composer.holds(document.activeElement)) && !['/', '?', 'Escape'].includes(key)) return;
  const map = {
    j: () => step(1), k: () => step(-1),
    ArrowDown: () => inList && step(1), ArrowUp: () => inList && step(-1),
    n: () => compose('new'), c: () => compose('new'),
    r: () => !composer.isOpen() && compose('replyDefault'), a: () => !composer.isOpen() && compose('replyAll'), f: () => !composer.isOpen() && compose('forward'),
    e: () => archiveRows(tg), Delete: () => deleteRows(tg), Backspace: () => deleteRows(tg), '#': () => deleteRows(tg),
    v: () => tg.length && moveMenu(els.cmd.children[2]),
    u: () => tg.length && toggleRead(), s: () => tg.length && toggleFlag(),
    t: () => tg.length && todoable() && !S.whole && todoMenu(els.cmd.querySelector('[data-k=todo]') || els.cmd, tg.map((r) => r.email), tg.flatMap(scope)),
    x: () => rowById(S.openId) && toggleSel(rowById(S.openId)),
    '/': () => els.search.focus(), '?': showShortcuts, d: () => { toggleDay(); },
    Escape: () => { if (document.body.classList.contains('day-sheet')) toggleDay(false); else if (S.sel.size) { S.sel.clear(); afterSelect(); } else if (navOpen()) closeNav(); else if (S.openId && !composer.isOpen()) closeReader(); },
  };
  const fn = map[key];
  if (!fn) return;
  if (fn() !== false) e.preventDefault();
}
function runSearch(q) {
  S.todo = false;
  S.search = q.trim(); if (!S.search) S.searchAll = false;
  els.search.value = S.search;
  S.sel.clear(); S.whole = false; S.filter = 'all';
  // Le message ouvert ne garde pas les mots de la recherche d'avant.
  for (const f of els.reader.querySelectorAll('.mailframe')) highlightIn(null, f.contentWindow, []);
  els.rows.scrollTop = 0;
  renderNav(); loadList();
  backCheck();
}
// Ce que le bouton Retour referme, du dessous vers le dessus (voir back.js).
function layersOpen() {
  if (!S.started) return [];
  const list = [], on = (cond, close) => { if (cond) list.push(close); }, phone = mobile.matches, inbox = role('inbox')?.id;
  on(phone && S.view === 'mail' && inbox && S.boxId !== inbox, () => selectBox(inbox));
  on(S.view !== 'mail', () => setView('mail'));
  const card = phone && S.view === 'contacts' && els.alt.querySelector('.mod.is-detail');
  on(card, () => card.classList.remove('is-detail'));
  on(S.search && S.view === 'mail', () => runSearch(''));
  on(S.todo && S.view === 'mail' && inbox, () => selectBox(inbox));
  on(onePane() && S.view === 'mail' && (S.thread || (S.openId && !composer.isOpen())) && !S.sel.size, closeReader);
  on(phone && S.sel.size, () => { S.sel.clear(); afterSelect(); });
  on(composer.isOpen(), () => composer.close());
  on(navOpen(), () => closeNav());
  return list;
}

// Tirer la liste vers le bas pour actualiser, comme dans les applications de courriel sur téléphone.
// ---------- structure de la page ----------
function buildShell() {
  els.search = h('input', { type: 'search', placeholder: t('Rechercher'), 'aria-label': t('Rechercher dans le courrier'), enterkeyhint: 'search', autocomplete: 'off' });
  els.search.addEventListener('search', () => { if (!els.search.value && S.search) runSearch(''); });
  els.nav = h('nav.nav', { id: 'dossiers', 'aria-label': t('Dossiers') });
  els.mods = h('div.modules', { role: 'group', 'aria-label': t('Modules') });
  els.tabs = h('nav.ftabs', { 'aria-label': t('Dossiers principaux') });
  els.write = h('button.btn.primary.compose-btn', { type: 'button', 'data-hint': t('Écrire à quelqu’un…'), onclick: () => compose('new') }, icon('compose'), h('span', t('Écrire !')));
  els.cmd = h('div.cmdbar', { role: 'toolbar', 'aria-label': t('Actions sur les messages') });
  els.listHead = h('div.list-head');
  els.rows = h('div.rows', { role: 'list', 'aria-label': t('Messages') });
  els.more = h('div.more', { 'aria-hidden': 'true' }, h('span.spin'));
  els.reader = h('section.reader', { 'aria-label': t('Volet de lecture') });
  els.compose = h('section.compose-host', { 'aria-label': t('Rédaction') }, ALONE && h('div.alone-wait', h('span.spin')));
  els.alt = h('main.alt');
  els.rows.addEventListener('scroll', () => maybeMore(), { passive: true });
  els.pull = h('div.pull', { 'aria-hidden': 'true' }, h('span.spin'));
  attachPull(els.rows, els.pull);
  const split = h('div.split', { role: 'separator', 'aria-orientation': 'vertical', 'aria-label': t('Redimensionner la liste'), tabIndex: 0,
    'aria-valuemin': '280', 'aria-valuemax': '720', 'aria-valuenow': String(prefs.listWidth),
    onpointerdown: (e) => {
      const left = els.rows.getBoundingClientRect().left;
      split.setPointerCapture(e.pointerId);
      const move = (ev) => { prefs.listWidth = Math.round(Math.max(280, Math.min(720, (ev.clientX - left) / textZoom()))); applyLayout(); };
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
      { label: t('Actualiser'), icon: 'refresh', fn: refreshNow },
      waiting() > 0 && { label: t('En attente du réseau') + ` (${waiting()})`, icon: 'clock', fn: waitingDialog },
      S.session.maxDelayedSend > 0 && { label: t('Envois programmés'), icon: 'clock', fn: scheduledDialog },
      nudgeable() && { label: t('Relances') + (S.nudges ? ` (${S.nudges})` : ''), icon: 'bell', fn: nudgesDialog },
      role('inbox') && { label: t('Infolettres'), icon: 'list', fn: newslettersDialog },
      { label: t('Pièces jointes'), icon: 'clip', fn: filesDialog },
      { label: t('Paramètres'), icon: 'settings', fn: () => openSettings() },
      { label: t('Raccourcis clavier'), icon: 'keyboard', fn: showShortcuts, hint: '?' },
      { label: t('Se déconnecter'), icon: 'logout', fn: logout },
    ]) }, avatar(me));
  app.replaceChildren(
    h('header.top',
      // Les dossiers sont dans un tiroir, sur tous les écrans (voir aussi l'onglet « Tous les dossiers »).
      ibtn('menu', t('Afficher ou masquer les dossiers'), toggleNav, { class: 'top-menu', 'aria-controls': 'dossiers', 'aria-expanded': String(navOpen()) }),
      h('a.brand', { href: '/', 'aria-label': 'Harfang' }, h('img.brand-icon', { src: ICON, alt: '', width: '28', height: '28' }), h('img.brand-owl', { src: LOGO, alt: '', width: '52', height: '52' }), h('span', 'Harfang')),
      els.mods,
      h('form.search', { role: 'search', onsubmit: (e) => { e.preventDefault(); if (S.view !== 'mail') setView('mail'); runSearch(els.search.value); els.search.blur(); } }, icon('search'), els.search,
        ibtn('sort', t('Recherche avancée'), () => advancedSearch(), { class: 'search-adv' })),
      h('div.top-actions',
        ibtn('refresh', t('Actualiser'), refreshNow),
        ibtn('settings', t('Paramètres'), () => openSettings()),
        dayButton(),
        account)),
    els.net = h('div.netbar', { role: 'status' }),
    h('div.body', { class: L.on ? 'has-rail' : '' },
      els.write,
      L.on && accountBar('rail'),
      els.tabs,
      els.nav,
      h('div.scrim', { onclick: () => closeNav() }),
      h('main.main', els.cmd,
        h('div.panes', h('section.list', { 'aria-label': t('Liste des messages') }, els.listHead, els.pull, els.rows), split, els.reader, els.compose, dayPanel())),
      els.alt,
      h('button.fab', { type: 'button', 'aria-label': t('Nouveau message'), onclick: () => compose('new') }, icon('compose', 22))));
  app.removeAttribute('aria-busy');
  applyLayout();
}

// ---------- démarrage ----------
export async function start(gen = S.gen) {
  S.acc = S.session.accountId;
  setViewed(S.session.viewing?.id || '');
  setWho(L.on ? L.user.id : S.session.username);
  if (!L.on) setLasting(S.session.lasting);
  setCaps(S.session.caps);
  setRelay(S.session.relay);
  loadLanguages(S.session);
  initRules({ accountId: () => S.acc, boxes: () => S.boxes, catKeyword: catKw });
  // Réglages et adresses apprises de cette personne. Si une autre était connectée avant, sur ce navigateur, rien ne lui
  // en reste, notifications comprises.
  const viewing = !!S.session.viewing; // une boîte partagée, ouverte à la place de la sienne
  const other = ownPrefs(L.on ? L.user.id : S.session.home?.accountId || S.session.accountId);
  if (other || !contacts.size) loadContacts();
  if (other) { disablePush().catch(() => {}); await wipe().catch(() => {}); }
  // Ce que l'appareil garde est à cette personne ; ce qu'elle a fait hors ligne l'est d'abord sur le serveur.
  if (!viewing) await settle();
  if (prefs.offline && !viewing) { await Promise.race([resume(), new Promise((r) => setTimeout(r, 5000))]); refreshWaiting(); }
  // L'administrateur ne le permet plus, ou la session n'est pas faite pour durer : ce que l'appareil garde s'efface, une fois parti
  // ce qui attendait.
  if (prefs.offline && !viewing && offlineAble() && (!S.session.offline || lastingSession() === false) && !netDown()) { const st = await offlineState().catch(() => null); if (st && !st.waiting && !st.changes) await setOffline('').catch(() => {}); }
  if (gen !== S.gen) return false;
  // Tout ce qu'il faut pour commencer est demandé ensemble : identités et dossiers, réglages, et la première page de la boîte de
  // réception, si l'on sait déjà laquelle c'est.
  const guess = other ? '' : inboxSeen(), how = prefs.sort + prefs.threads, head = guess ? firstPage(guess).catch(() => null) : null;
  const calls = [['Identity/get', { accountId: S.acc }, 'i'], ['Mailbox/get', { accountId: S.acc }, 'm']];
  const pulled = pullPrefs(), both = jmap(calls, [], { soft: ['i'], spare: true });
  both.catch(() => {});
  // L'ouverture instantanée : un appareil qui garde le courrier (mode hors ligne, relu depuis peu) montre ce qu'il en garde si le
  // serveur tarde ; ses réponses prennent la place dès qu'elles arrivent.
  const quick = !ALONE && !viewing && !other && offline() && !netDown() && Date.now() - keptSince() < KEPT_FRESH;
  let first, fresh = null;
  try { ({ value: first, later: fresh } = quick ? await soonOr(both, jmap(calls, [], { soft: ['i'], kept: true })) : { value: await both, later: null }); } catch (e) { if (e.auth || e.net || gen !== S.gen) throw e; first = null; } // un serveur qui n'a pas d'identités
  if (gen !== S.gen) return false;
  S.identities = first?.i?.list?.length ? first.i.list : [{ id: null, name: '', email: S.session.username }]; // sans identité annoncée, l'adresse de connexion suffit
  composer ||= createComposer({
    fromAccounts, canWait: offline, wait: setAside,
    get host() { return els.compose; },
    accountId: () => S.acc, identities: () => S.identities, role, maxUpload: () => S.session.maxSizeUpload, fileLinks: () => S.session.fileLinks || null, calendars: () => has(CAP.calendars) || !!S.session.feeds, maxDelay: () => S.session.maxDelayedSend || 0, canNudge: nudgeable, nudged: nudgeSoon,
    contacts: contactList, groups: () => S.groups,
    remember, imagesAllowed, known: knownAddr, phone: () => mobile.matches || low.matches, spellcheck: () => !!S.session?.spellcheck,
    opened: () => { document.body.classList.add('reading'); renderCmd(); },
    // Dans sa propre fenêtre (pas sur un téléphone, ni dans la boîte partagée de quelqu'un d'autre) ; son titre suit l'objet.
    canPop: () => !ALONE && !S.session.viewing && !(mobile.matches || low.matches) && !netDown(),
    popUrl: (id) => `/?brouillon=${encodeURIComponent(id)}${L.on && L.active ? `&compte=${encodeURIComponent(L.active.id)}` : ''}`,
    titled: (s) => { if (ALONE) document.title = `${String(s || '').trim() || t('Nouveau message')} — Harfang`; },
    // Rangée, elle rend le volet ; reprise en grand, elle le reprend.
    docked: (to) => { if (to) { renderRows(); renderReader(); } else { if (S.view !== 'mail') setView('mail', true); document.body.classList.add('reading'); renderCmd(); } backCheck(); },
    closed: (docked) => {
      els.compose.replaceChildren();
      if (ALONE) { els.compose.append(h('div.alone-wait', h('span.spin'))); aloneEnd(); }
      if (rowById(S.openId)?.email.keywords.$draft) S.openId = null;
      renderRows();
      // Rangée, elle ne cachait rien : le message qu'on lit reste comme il est.
      if (!docked || !S.thread) renderReader();
    },
    sent: () => sync(),
    // Sans identité d'envoi, le serveur refuse la soumission : on relit la liste, puis on en crée une au besoin (jamais dans une
    // boîte partagée : ce n'est pas la sienne).
    ensureIdentity: async () => {
      try {
        const r = await jmap([['Identity/get', { accountId: S.acc }, 'i']]);
        if (r.i.list.length) { S.identities = r.i.list; return r.i.list[0].id; }
        if (!S.session.username.includes('@') || S.session.viewing) return null;
        const c = await jmap([['Identity/set', { accountId: S.acc, create: { n: { name: S.session.accountName || '', email: S.session.username } } }, 's']]);
        const id = c.s.created?.n?.id;
        if (id) S.identities = [{ id, name: S.session.accountName || '', email: S.session.username }];
        return id || null;
      } catch { return null; }
    },
    reopenDraft: openDraft,
    sentFor,
    canArchive: canArchiveReply, archiveReplied,
  });
  await pulled;
  if (gen !== S.gen) return false;
  let order = prefs.sort + prefs.threads;
  onPrefs(() => {
    if (!S.started) return;
    applyLayout(); renderNav(); renderRows();
    if (S.thread && !composer.isOpen() && !S.sel.size) renderThreadHead();
    if (order !== prefs.sort + prefs.threads) { order = prefs.sort + prefs.threads; loadList({ silent: true }); }
  });
  trace.info(`version ${S.session.version} (${S.session.build}), compte ${S.session.username}`);
  trace.debug('capacités du serveur :', S.session.caps.map((c) => c.split(':').pop()).join(', '));
  buildShell();
  sizedFor = '';
  S.started = true;
  followBack(layersOpen);
  // Une nouvelle version publiée : dit une fois (avec les comptes locaux, aux administrateurs seulement).
  if (!ALONE && (!L.on || L.user?.role === 'admin')) setTimeout(() => tellNewer(S.session.newer), 2500);
  if (!ALONE && L.on && L.user?.role === 'admin') setTimeout(() => copyAlert(() => openSettings('admin')), 3500);
  if (!ALONE && !viewing) setTimeout(() => { if (gen === S.gen) tellNews(S.session.version); }, 4500);
  await loadBoxes(first);
  if (gen !== S.gen) return false;
  fresh?.then((r) => { if (gen !== S.gen || !r || r.spared) return; if (r.i?.list?.length) S.identities = r.i.list; loadBoxes(r); }).catch(() => {});
  opened = L.active?.id || null;
  renderReader();
  const inbox = role('inbox')?.id;
  noteInbox(inbox);
  // Elle vaut si c'est bien elle, et si rien de ce qui l'ordonne n'a changé entre-temps.
  const fit = guess && guess === inbox && S.boxId === inbox && how === prefs.sort + prefs.threads;
  let page = null, later = null;
  if (fit && quick) ({ value: page, later } = await soonOr(head, firstPage(guess, true)));
  else if (fit) page = await head;
  S.quick = !!later;
  await loadList({ ready: page });
  if (gen !== S.gen) return false;
  // La réponse du serveur, une fois là, prend la place de ce que l'appareil gardait, si rien n'a changé entre-temps (un autre dossier,
  // un filtre, une recherche) ; sinon, la liste du moment est redemandée.
  const shown = S.listToken;
  later?.then((p) => {
    if (gen !== S.gen || !S.quick) return;
    S.quick = false;
    (p && S.listToken === shown && how === prefs.sort + prefs.threads ? loadList({ ready: p, silent: true }) : loadList({ silent: true })).catch(() => {});
  });
  if (!ALONE && !S.kept) openedNow();
  if (page && !prefs.snoozeBox && snoozeBox()) loadList({ silent: true });
  connectEvents();
  if (!ALONE) {
    wakeSnoozed(); // ceux dont l'heure est passée pendant que Harfang était fermé
    nudgeSoon();
    setTimeout(() => { if (gen === S.gen) checkNudges(); }, 2500);
    todoSoon(); watchTodos();
    if (((ownRules() && S.session.rulesActive) || S.session.sweeps) && !viewing) syncSoon(); // ce qui est arrivé pendant ce temps-là attend ses règles, et le ménage
    if (!viewing) setTimeout(() => { if (gen === S.gen) refreshAway(); }, 1200);
    setTimeout(() => { if (gen === S.gen) { sweepIgnored(); sweepScreen(true); } }, 3000); // ce qui est arrivé, Harfang fermé : conversations ignorées, nouveaux expéditeurs
  }
  // Les adresses du carnet du serveur servent de suggestions dès la rédaction.
  if (has(CAP.contacts)) allCards(bind(), homeAcc(), ['name', 'emails', 'uid', 'kind', 'members']).then((list) => { if (gen === S.gen) noteCards(list); }).catch(() => {});
  setTimeout(() => { if (gen === S.gen) learnSent().catch(() => {}); }, 4000);
  setKnownPeople(() => [...contacts.keys()].slice(-PEOPLE));
  // Le travailleur de service : pour les notifications, et pour la page qui paraît hors ligne.
  if (isSecureContext) navigator.serviceWorker?.register('/sw', { scope: '/' }).catch(() => {});
  // Si les notifications sont voulues et autorisées, on s'assure que l'abonnement existe et reste valable.
  if (netDown() || ALONE) { /* au prochain démarrage ; la fenêtre principale s'en charge */ } else if (prefs.notify && globalThis.Notification?.permission === 'granted' && pushSupported(S.session.vapidKey)) {
    enablePush(S.session.vapidKey).then(() => { if (!prefs.pushOn) { prefs.pushOn = true; savePrefs(); } })
      .catch((e) => { diag('push-erreur', e.message); if (prefs.pushOn) { prefs.pushOn = false; savePrefs(); } })
      .finally(() => setTimeout(() => reportPush(S.session.vapidKey, prefs.notify), 4000));
  } else reportPush(S.session.vapidKey, prefs.notify);
  alignRules().then(() => { if (S.thread && !composer.isOpen()) renderReader(); }).catch(() => {});
  if (L.on) {
    // Les pastilles des autres comptes sont tenues à jour toutes les 45 secondes tant que la page est visible.
    clearInterval(unreadTimer);
    unreadTimer = setInterval(() => { if (!document.hidden && L.accounts.length > 1 && !locked()) { unreadAt = Date.now(); refreshUnread().catch(() => {}); } }, 45000);
    L.showAll = (on = true) => setView(on ? 'all' : 'mail');
    L.switch = switchAccount;
    // Les non-lus des comptes viennent d'être relus : l'icône le dit. Un message du compte ouvert a changé ailleurs
    // (« Toutes les boîtes ») : ses dossiers, son titre aussi.
    L.onUnread = badgeNow; L.boxesChanged = refreshBoxes;
    // Un message déposé sur la pastille d'un autre compte.
    L.drop = (a) => { const rows = S.dragging; S.dragging = null; if (rows && !S.session.viewing) passTo(rows, a); };
    L.carrying = () => !!S.dragging;
    const pending = takePendingOpen();
    if (pending) openById(pending);
  }
  if (clicked) { const c = clicked; clicked = null; openNotified(c); }
  // Le fuseau de la personne : le serveur en a besoin pour ses rappels d'agenda.
  if (prefs.zone !== ZONE) { prefs.zone = ZONE; savePrefs(); }
  if (ALONE) return true;
  watchReminders({ accountId: homeAcc, open: () => setView('calendar'), openTasks: () => setView('tasks'), elsewhere: (a = L.active) => L.on && prefs.pushOn && !!a?.watch,
    // Les agendas abonnés : le serveur les rappelle quand l'un des comptes de la personne est à l'écoute.
    feedsElsewhere: () => L.on && prefs.pushOn && L.accounts.some((a) => a.watch),
    notify: (text, key, join, task) => { if (prefs.notify && globalThis.Notification?.permission === 'granted') showHere(text, 'rappel-' + key, () => setView(task ? 'tasks' : 'calendar'), { remind: true, join: join?.url || '', go: task ? 'taches' : '' }); } });
  for (const u of S.session.unsent || []) tellUnsent(u);
  if (L.active) L.active.unsent = false;
  // Dans un autre compte, on l'apprend aussi ; l'ouvrir en dit plus.
  for (const a of L.on ? L.accounts : []) if (a.unsent) { a.unsent = false; toast(t('« {0} » : un message n’est pas parti.', a.title), { error: true, timeout: 15 * 60e3, action: { label: t('Ouvrir'), fn: () => switchAccount(a.id) } }); }
  offerRescue().catch(() => {});
  stockSoon(5000);
  // Une boîte presque pleine le dit, une fois par jour au plus, avec de quoi y remédier.
  if (!viewing) setTimeout(() => { if (gen === S.gen && !netDown()) roomWarning(bind(), S.acc).then((pct) => { if (pct && gen === S.gen) toast(t('Votre boîte est pleine à {0} %.', pct), { timeout: 20000, action: { label: t('Faire de la place'), fn: makeRoom } }); }).catch(() => {}); }, 6000);
  // Un serveur IMAP ne connaît pas le nom de la personne : on l'invite une fois à l'indiquer.
  if (S.session.backend === 'imap' && S.identities[0]?.id && (!S.identities[0].name || !S.identities[0].email.includes('@')) && !prefs.nameAsked) {
    prefs.nameAsked = true; savePrefs();
    toast(t('Indiquez votre nom pour qu’il accompagne vos messages.'), { timeout: 12000, action: { label: t('Paramètres'), fn: () => openSettings('account') } });
  }
  return true;
}
// Un envoi que Harfang a fait en l'absence de la page, et qui a échoué.
function tellUnsent({ id, emailId, why }) {
  api(mailPath(`/hold/${id}/seen`), { method: 'POST', body: '{}' }).catch(() => {});
  const partial = /^Le serveur d’envoi a refusé ces adresses/.test(why);
  toast(partial ? t(why) : `${t('Un message n’est pas parti : {0}', t(why))} ${t('Le message est resté dans les brouillons.')}`, { error: true, timeout: 15 * 60e3, ...(emailId && !partial ? { action: { label: t('Ouvrir'), fn: () => openDraft(emailId) } } : {}) });
}
// La fenêtre de rédaction se ferme avec la rédaction, une fois parti ce qui attendait (« Annuler l'envoi » compris). Ouverte
// autrement que par Harfang, le navigateur ne la ferme pas : elle devient Harfang.
async function aloneEnd() {
  while (composer.isWaiting()) { await new Promise((r) => setTimeout(r, 400)); if (composer.isActive()) return; }
  setTimeout(() => {
    if (composer.isActive()) return;
    window.close();
    setTimeout(() => { if (!window.closed) location.replace('/'); }, 400);
  }, 1500);
}
export async function openDraft(id) {
  if (composer.resume(id)) return;
  const r = await withHeads((properties) => jmap([['Email/get', { accountId: S.acc, ids: [id], properties, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']], [], { spare: true })).catch(fail);
  if (r?.e.list[0]) composer.open({ mode: 'draft', email: r.e.list[0] });
  else if (r) toast(t('Ce message n’est plus là : il a été supprimé ou déplacé.'));
}
// Un texte que le serveur n'avait pas pu enregistrer avant que la page se ferme.
async function offerRescue() {
  const gen = S.gen;
  for (const d of await findRescue(mailPath(''))) {
    if (gen !== S.gen || composer.isActive()) return;
    let drop = false;
    const when = fullDate(new Date(d.at).toISOString()), about = h('p.rescue', h('strong', d.subject || t('(sans objet)')), h('span.muted', new DOMParser().parseFromString(d.html || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim().slice(0, 160)));
    const ok = await dialog({ title: t('Reprendre votre message ?'), ok: t('Reprendre'), cancel: t('Plus tard'), body: h('div.stackgap', h('p', t('Ce texte, écrit le {0}, n’a pas pu être enregistré avant que Harfang se ferme.', when)), about,
      (d.missing?.length || d.cut) > 0 && h('p.muted', d.missing?.length ? t('À joindre de nouveau : {0}', d.missing.join(', ')) : t('Le message cité, trop long, n’a pas été gardé.')),
      h('button.linkbtn', { type: 'button', onclick: (e) => { drop = true; e.currentTarget.closest('dialog').close(); } }, t('Abandonner ce texte'))) });
    if (drop) { dropRescue(d.id, true); continue; }
    if (ok && S.started && gen === S.gen) { if (S.view !== 'mail') await setView('mail'); composer.open({ mode: 'new', rescue: d }); return; }
  }
}
// Les non-lus des autres comptes : au plus une fois par minute, et quand le compte ouvert change de compte.
let unreadAt = 0, unreadTimer = 0;
const locked = () => document.body.classList.contains('locked'); // session expirée, reconnexion demandée
function refreshUnreadSoon(n) {
  L.unread.set(L.active.id, n);
  if (Date.now() - unreadAt < 20000) return;
  unreadAt = Date.now();
  refreshUnread(n).catch(() => {});
}
// Ouvert par une adresse d'un autre site (« mailto: »), par un partage (Android) ou par un rappel d'agenda.
function askedView() {
  const q = new URLSearchParams(location.search), mail = q.get('mailto'), share = q.get('partage');
  if (ALONE) { clicked = { brouillon: ALONE }; return; }
  if (q.get('reglages') === 'appareils') { clicked = { reglages: 'appareils' }; return; }
  // L'adresse reste telle quelle jusqu'à ce que la page démarre : se connecter à Harfang (comptes locaux) la recharge.
  if (mail != null || share != null) { clicked = mail != null ? { ecrire: parseMailto(mail) } : { partage: share || 'non' }; return; }
  const vue = q.get('vue');
  if (vue === 'journee') { clicked = { journee: true }; history.replaceState(null, '', '/'); return; }
  if (vue !== 'agenda' && vue !== 'taches') return;
  clicked = { compte: q.get('compte') || '', agenda: vue === 'agenda', taches: vue === 'taches' };
  if (!q.get('compte')) history.replaceState(null, '', '/');
}
// Ce que le travailleur de service a gardé d'un partage (voir sw.js) : lu une fois, puis effacé.
async function fromShare() {
  try {
    const c = await caches.open('harfang-partage'), what = await (await c.match('/partage/quoi'))?.json();
    if (!what || Date.now() - what.at > 3600e3) return null;
    const atts = (await Promise.all(what.files.map(async (f, i) => { const blob = await (await c.match('/partage/' + i))?.blob(); return blob ? new File([blob], f.name || 'fichier', { type: f.type || blob.type }) : null; }))).filter(Boolean);
    const text = [what.text, what.url && !what.text.includes(what.url) ? what.url : ''].filter(Boolean).join('\n');
    return { subject: what.title.replace(/[\r\n]+/g, ' ').slice(0, 300), body: text ? `<div>${escapeHtml(text).replace(/\r?\n/g, '<br>')}</div>` : '', atts: atts.map((file) => ({ name: file.name, type: file.type, size: file.size, file })) };
  } catch { return null; } finally { globalThis.caches?.delete('harfang-partage').catch(() => {}); }
}
async function boot() {
  applyPrefs();
  // Déconnecté sans réseau : le serveur l'apprend d'abord.
  if (!(await signedOut())) return renderProblem(t('Connexion au serveur impossible'), boot, { signed: false });
  // Une panne (Harfang ou le serveur de courriel ne répond pas) n'est pas une déconnexion : on le dit et on réessaie.
  let about;
  // Un réseau à moitié mort ne répond jamais : au bout d'un moment, on le dit, et on réessaie ; ou l'on s'ouvre sans lui.
  try { about = await api('/api/about', { send: early('about'), patience: hurried(25e3) }); } catch { return renderProblem(t('Connexion au serveur impossible'), boot); }
  if (about.mode === 'local') { askedView(); return bootLocal(about); }
  // Ouvert par une notification : le message à montrer.
  askedView();
  const asked = new URLSearchParams(location.search).get('message');
  if (asked) { clicked = { message: asked }; history.replaceState(null, '', '/'); }
  try {
    S.session = await api('/api/session', { send: early('session'), patience: hurried(150e3) });
    await start();
  } catch (e) {
    if (e.auth) sessionOver().catch(() => {});
    if (e.auth || !about.configured) return renderLogin(about);
    S.started = false;
    renderProblem(t(e.message), boot, { logout: true });
  }
}
// Session expirée. Rien en cours : retour à l'écran de connexion. Une rédaction, un envoi qui attend ou une fenêtre
// ouverte : on se reconnecte sur place, sans rien perdre, et l'appel refusé repart (voir « api »).
onUnauthorized((path) => {
  if (!S.started || path === '/api/login' || path === '/api/cles/connexion') return false;
  if (composer?.isActive() || composer?.isWaiting() || document.querySelector('dialog[open]')) return signInAgain(() => { connectEvents(); syncSoon(); });
  location.reload();
  return false;
});
// Une autre personne s'est connectée, dans un autre onglet de ce navigateur : cette page n'est plus à la bonne. De même,
// une déconnexion faite ailleurs ferme la session ici aussi.
const leave = () => { if (!S.leaving) { S.leaving = true; location.reload(); } };
onOther(leave);
addEventListener('storage', (e) => {
  if (!S.started) return;
  if (e.key === 'harfang.sortie') { if (netDown()) leave(); else api('/api/session').catch(() => {}); }
  if (e.key !== 'harfang.prefs' || !e.newValue) return;
  let theirs = {};
  try { theirs = JSON.parse(e.newValue) || {}; } catch {}
  if (theirs.owner && theirs.owner !== prefs.owner) leave(); else { adoptDevice(theirs); prefs.offline = theirs.offline || ''; }
});
// Une erreur de programme imprévue est écrite dans la console et signalée au journal du serveur.
addEventListener('error', (e) => { if (/ResizeObserver loop/.test(e.message || '')) return; trace.error('erreur imprévue :', e.message, `${(e.filename || '').split('/').pop()}:${e.lineno}`); if (S.started) diag('erreur-js', `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`, 'error'); });
addEventListener('unhandledrejection', (e) => { const m = e.reason?.message || String(e.reason); if (e.reason?.auth) return; trace.error('promesse rejetée :', m); if (S.started) diag('erreur-js', 'promesse : ' + m, 'error'); });
document.addEventListener('keydown', onKey);
document.addEventListener('keydown', onCommandKey);

// Ctrl+K (⌘K sur Mac) : la palette de commandes, d'où qu'on soit, même dans un champ (dans le texte d'un message, ce raccourci
// insère un lien). Ctrl+Maj+1 à 9 : l'étape rapide qui a ce raccourci, sur les messages choisis, comme dans Outlook.
function onCommandKey(e) {
  if (e.defaultPrevented || !S.started || e.isComposing || e.altKey || ALONE) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
    if (document.querySelector('dialog[open]:not(.palette)')) return;
    e.preventDefault();
    closeMenu();
    openCommands();
  } else if (e.ctrlKey && !e.metaKey && e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
    if (document.querySelector('dialog[open], .menu') || S.view !== 'mail' || composer.holds(document.activeElement)) return;
    const st = stepByKey(e.code.slice(5));
    if (!st) return;
    e.preventDefault();
    runStep(st, targets());
  }
}
// Tout ce que la palette propose, d'après ce qui est ouvert et choisi en ce moment.
function openCommands() {
  const mail = S.view === 'mail', tg = mail ? targets() : [], some = tg.length > 0 && !(composer.isOpen() && !S.sel.size), one = some && !S.sel.size && !!S.thread && !composer.isOpen();
  const it = (label, ic, run, more = {}) => ({ label, icon: ic, run, ...more });
  const G = { msg: t('Message'), go: t('Aller à'), move: t('Déplacer'), cat: t('Catégoriser'), steps: t('Étapes rapides'), saved: t('Recherches'), app: 'Harfang', set: t('Paramètres'), acc: t('Compte') };
  const unread = tg.some(rowUnread), emails = () => targets().flatMap(scope);
  const items = [
    it(t('Nouveau message'), 'compose', () => compose('new'), { hint: 'N', top: true, group: t('Courriel'), words: t('écrire') }),
    it(t('Ma journée'), 'sun', () => toggleDay(true), { hint: 'D', group: t('Courriel'), words: t('aujourd’hui agenda tâches') }),
    ...(some ? [
      one && it(t('Répondre'), 'reply', () => compose('reply'), { hint: 'R', top: true, group: G.msg }),
      one && it(t('Répondre à tous'), 'replyAll', () => compose('replyAll'), { hint: 'A', top: true, group: G.msg }),
      one && it(t('Transférer'), 'forward', () => compose('forward'), { hint: 'F', top: true, group: G.msg }),
      S.boxId !== archiveBox()?.id && it(t('Archiver'), 'archive', () => archiveRows(targets()), { hint: 'E', top: true, group: G.msg }),
      it(t('Supprimer'), 'trash', () => deleteRows(targets()), { hint: t('Suppr'), top: true, group: G.msg }),
      it(unread ? t('Marquer comme lu') : t('Marquer comme non lu'), unread ? 'mailOpen' : 'mail', () => toggleRead(targets()), { hint: 'U', top: true, group: G.msg }),
      it(tg.every(rowFlagged) ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), 'flag', () => toggleFlag(targets()), { hint: 'S', group: G.msg }),
      !S.noKeywords && !S.whole && it(tg.every(rowPinned) ? t('Désépingler') : t('Épingler'), 'pin', () => togglePin(targets()), { group: G.msg }),
      tg.every(isJunk) ? role('inbox') && it(t('Non indésirable'), 'inbox', () => notJunk(targets()), { group: G.msg })
        : role('junk') && it(t('Indésirable'), 'junk', () => moveRows(targets(), role('junk').id), { group: G.msg, words: t('pourriel') }),
      ...(!S.whole ? stepsHere().map((st) => it(st.name, 'bolt', () => runStep(st, targets()), { hint: stepKeyHint(st), top: true, group: G.steps })) : []),
      ...flatBoxes().filter(({ box }) => box.role !== 'drafts' && (box.id !== S.boxId || S.searchAll)).map(({ box }) => it(t('Déplacer vers « {0} »', boxName(box)), 'move', () => moveRows(targets(), box.id), { group: G.move })),
      ...(!S.noKeywords && !S.whole ? CATS.map(([k]) => it(t('Catégorie « {0} »', catName(k)), 'tag', () => { const list = emails(); setKeyword(list, catKw(k), !list.some((m) => m.keywords[catKw(k)])); }, { group: G.cat })) : []),
    ] : []),
    ...flatBoxes().map(({ box }) => it(boxName(box), ROLE_ICON[box.role] || 'folder', () => selectBox(box.id), { group: G.go, top: ['inbox', 'drafts', 'sent'].includes(box.role), words: t('dossier') })),
    ...savedSearches().map((x) => it(x.name || x.q, 'search', () => openSearch(x), { group: G.saved })),
    !mail && it(t('Courriel'), 'mail', () => setView('mail'), { group: G.go, top: true }),
    agendaHere() && S.view !== 'calendar' && it(t('Agenda'), 'calendar', () => setView('calendar'), { group: G.go, top: true, words: t('calendrier') }),
    has(CAP.contacts) && S.view !== 'contacts' && it(t('Contacts'), 'users', () => setView('contacts'), { group: G.go, top: true, words: t('carnet d’adresses') }),
    tasksHere() && S.view !== 'tasks' && it(t('Tâches'), 'tasks', () => setView('tasks'), { group: G.go, top: true, words: t('liste à faire') }),
    todoable() && it(t('À faire'), 'todo', () => showTodos(), { group: G.go }),
    ...(L.on ? L.accounts.filter((a) => a.id !== L.active?.id).map((a) => it(t('Ouvrir « {0} »', a.title), 'inbox', () => switchAccount(a.id), { group: G.acc })) : []),
    it(t('Actualiser'), 'refresh', refreshNow, { group: G.app }),
    it(t('Recherche avancée'), 'search', () => advancedSearch(), { group: G.app }),
    assistantOn(S.session) && it(t('Chercher en le disant…'), 'sparkle', () => advancedSearch({ ask: true }), { group: G.app, words: t('recherche assistant langage naturel') }),
    role('inbox') && it(t('Infolettres'), 'list', newslettersDialog, { group: G.app, words: t('désabonner') }),
    !S.session.viewing && it(t('Faire de la place'), 'trash', makeRoom, { group: G.app, words: t('espace stockage quota gros messages') }),
    it(t('Toutes les pièces jointes'), 'clip', filesDialog, { group: G.app, words: t('fichiers documents photos PDF') }),
    screening() && it(t('Nouveaux expéditeurs'), 'users', screenDialog, { group: G.app, words: t('à trier accepter refuser') }),
    S.session.maxDelayedSend > 0 && it(t('Envois programmés'), 'clock', scheduledDialog, { group: G.app }),
    nudgeable() && it(t('Relances'), 'bell', nudgesDialog, { group: G.app }),
    waiting() > 0 && it(t('En attente du réseau'), 'clock', waitingDialog, { group: G.app }),
    it(t('Nouvelle étape rapide…'), 'bolt', () => newStep({ x: Math.max(8, innerWidth / 2 - 160), y: 96 }), { group: G.steps }),
    it(t('Raccourcis clavier'), 'keyboard', showShortcuts, { group: G.app, hint: '?' }),
    ...settingsTabs(settingsCtx()).map(([key, label, ic]) => it(t('Paramètres : {0}', label), ic, () => openSettings(key), { group: G.set, words: t('réglages') })),
    ...[['dark', t('BD nocturne (sombre)')], ['light', t('Ligne claire (clair)')], ['auto', t('Selon le système')]].filter(([v]) => prefs.theme !== v)
      .map(([v, label]) => it(t('Style : {0}', label), 'image', () => { prefs.theme = v; savePrefs(); applyPrefs(); }, { group: G.app, words: t('thème') })),
    it(t('Se déconnecter'), 'logout', logout, { group: G.acc }),
  ].filter(Boolean);
  const find = (q, all) => () => { if (S.view !== 'mail') setView('mail'); S.searchAll = all; runSearch(q); };
  openPalette({ items, more: (q) => (q ? [it(t('Rechercher « {0} »', q), 'search', find(q, false), { group: t('Courriel') }), it(t('Rechercher « {0} » dans tous les dossiers', q), 'search', find(q, true), { group: t('Courriel') })] : []) });
}
plainCopy(document);
for (const q of [mobile, low]) q.addEventListener('change', () => composer?.dockFor(mobile.matches || low.matches));
darkMq.addEventListener('change', () => { if (S.thread && prefs.theme === 'auto') renderReader(); });
addEventListener('beforeunload', (e) => { if (!S.leaving && (composer?.isDirty() || composer?.isSending() || S.work)) { e.preventDefault(); e.returnValue = ''; } });
boot();
