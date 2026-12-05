// Volet de lecture : ouverture d'une conversation, affichage des messages, actions sur un message.
import { AUTH, CATS, FULL_PROPS, LOGO, S, UNSUB, afterSelect, boxName, catColor, catKw, catMenu, catName, compose, composer, deleteRows, els, face, fail, homeAcc, isDark, isJunk, junkPatch, knownAddr, mailLink, knownAs, moduleCtx, moveMenu, moveRows, renderCmd, renderRows, role, rowById, searchTerms, setKeyword, setView, settingsCtx, sync, syncSoon, targets, toggleRead, unique, withHeads } from './app.js';
import { authOf, imageHouse, listedFor, oddLinks } from './alerts.js';
import { bounceCard } from './bounce.js';
import { importanceOf } from './mdn.js';
import { ignoreThread, isIgnored, unignoreThread } from './ignore.js';
import { receiptAsk, receiptCard } from './receipts.js';
import { otherAccounts } from './agendas.js';
import { describeRule, makeEvent, parseIcs } from './calendar.js';
import { applyInvite, dropInvite, findEvent, inviteChange, noteAnswer, sendRaw } from './guests.js';
import { meetingIn, meetingOf } from './meet.js';
import { nudgeLabel, nudgeMenu, nudgeSoon, nudgeable } from './nudge.js';
import { laterOn, nudgeAt, nudgeDue, unnudged } from './relance.js';
import { todoHead, todoMenu } from './todo.js';
import { joinButton, writable } from './event.js';
import { taskFromMail } from './taches.js';
import { inviteOf, replyIcs, replyMime } from './rsvp.js';
import { parseMailto } from './compose.js';
import { passOne } from './passage.js';
import { tidyDialog, tidyFor } from './menage.js';
import { CAP, bind, blobText, blobUrl, has, jmap, mailPath, ref, setEmails } from './jmap.js';
import { stopwatch } from './vitesse.js';
import { keepRead, notKept, offline } from './horsligne.js';
import { netDown } from './net.js';
import { attName, bodyOf, filesOf, isBlank, mailFrame } from './mailview.js';
import { findMoment } from './moment.js';
import { plainText } from './plaintext.js';
import { aloneOf, flowedOf, shapeOf, tidyName, unflow } from './parts.js';
import { codeIn, fromHtml } from './notice.js';
import { subIn, subRule } from './sousadresse.js';
import { cardsOf, jsonLdIn, microdataIn } from './resa.js';
import { addCardFile, isCardFile, personCard } from './person.js';
import { addSender, isBlocked, isSafe, newId, rulesAvailable } from './rules.js';
import { quickReply } from './rapide.js';
import { shownBody, translateBanner, translateItems } from './traduction.js';
import { assistantOn, draftReply, summarize, summaryBox } from './assistant.js';
import { canReact, pickReaction, reactsRow, shownOf } from './reagir.js';
import { editRule } from './settings.js';
import { confirmDialog, copyText, dialog, fmtSize, fullDate, h, ibtn, icon, keepFocus, lang, locale, menu, prefs, putPhoto, savePrefs, shortDate, t, toast, undoLabel, who } from './ui.js';

// ---------- lecture ----------
// Les images externes d'un message : à montrer d'emblée, ou à demander. « why » dit pourquoi l'on demande : 'junk' (il est dans
// les indésirables), 'forged' (l'expéditeur est de confiance, mais rien ne prouve que le message vient de lui), '' (on ne le
// connaît pas). Une personne connue : le carnet, quelqu'un à qui on a écrit, une de nos adresses, un expéditeur approuvé.
export function pictures(e) {
  if (S.imagesOk.has(e.id)) return { show: true, why: '' };
  if (isJunk(e)) return { show: false, why: 'junk' };
  if (prefs.images === 'always') return { show: true, why: '' };
  const a = String(e.from?.[0]?.email || '').toLowerCase();
  // Sa propre adresse est la plus empruntée de toutes (« j'ai piraté votre compte ») : hors de ce qu'on a soi-même envoyé ou
  // rédigé, elle ne suffit que si le serveur a confirmé le message.
  const mine = S.identities.some((i) => i.email?.toLowerCase() === a), ours = e.keywords?.$draft || ['sent', 'drafts'].some((r) => e.mailboxIds?.[role(r)?.id]);
  const known = prefs.images === 'known' && knownAddr(a) && (!mine || ours || authOf(e[AUTH]) === 'pass');
  if (!a || !(listedFor(prefs.imagesFrom, a) || isSafe(a) || known)) return { show: false, why: '' };
  // Un imposteur peut emprunter l'adresse d'un proche : la confiance ne vaut que si le serveur n'a pas vu de faux.
  if (authOf(e[AUTH]) === 'fail' && (prefs.trusted[a] || 0) < 2) return { show: false, why: 'forged' };
  return { show: true, why: '' };
}
// Aussi pour citer le message dans une réponse.
export const imagesAllowed = (e) => pictures(e).show;
function pictureBanner(e, pic, redraw) {
  const a = String(e.from?.[0]?.email || '').toLowerCase(), house = pic.why ? '' : imageHouse(a);
  const text = pic.why === 'junk' ? t('Les images ne s’affichent jamais d’elles-mêmes dans les indésirables.')
    : pic.why === 'forged' ? t('Images bloquées : votre serveur n’a pas pu confirmer que ce message vient de {0}.', a)
      : t('Les images externes sont bloquées pour protéger votre vie privée.');
  return h('div.banner.is-pictures', icon('image', 16), h('span', text),
    h('button.linkbtn', { type: 'button', onclick: () => { S.imagesOk.add(e.id); redraw(); } }, t('Afficher les images')),
    !pic.why && a && h('button.linkbtn', { type: 'button', 'data-always': a, onclick: () => allowImages(a) }, t('Toujours pour {0}', a)),
    house && h('button.linkbtn', { type: 'button', 'data-always': '@' + house, onclick: () => allowImages('@' + house) }, t('Toujours pour {0}', house)));
}
// « entry » : une adresse, ou « @domaine ». La liste suit la personne d'un appareil à l'autre.
function allowImages(entry) {
  const keep = (list) => { prefs.imagesFrom = list; savePrefs(); if (S.thread) renderThread(); };
  keep([...(prefs.imagesFrom || []).filter((x) => x !== entry), entry].slice(-1000));
  toast(t('Les images de {0} s’afficheront désormais. Cela se change dans Réglages → Lecture.', entry.replace(/^@/, '')),
    { action: { label: undoLabel(), fn: () => keep((prefs.imagesFrom || []).filter((x) => x !== entry)) } });
}
export async function openRow(row) {
  if (row.email.keywords.$draft && composer.resume(row.id)) return;
  // Une rédaction en cours laisse lire un message ; un autre brouillon, lui, prend sa place.
  if (!S.started || (composer.isActive() && !(await (row.email.keywords.$draft ? composer.close() : composer.aside())))) return;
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
      const r = await withHeads((properties) => jmap([['Email/get', { accountId: S.acc, ids: [row.id], properties, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']], [], { spare: true }));
      if (token !== S.readToken) return;
      if (!r.e.list[0]) throw new Error('Message introuvable');
      return composer.open({ mode: 'draft', email: r.e.list[0] });
    }
    const stop = stopwatch('ouverture'), how = {};
    const emails = await readThread(row, how);
    if (token !== S.readToken) return;
    const keep = S.thread?.row.id === row.id ? S.thread.expanded : null;
    const last = newest(shownOf(emails)); // pas une réaction (voir reagir.js)
    S.thread = { row, emails, key: memberKey(row), expanded: keep || new Set(emails.filter((e) => e === last || !e.keywords.$seen).map((e) => e.id)) };
    renderReader(); renderCmd();
    stop(how.asked && !how.spared);
    const unseen = emails.filter((e) => !e.keywords.$seen);
    const mark = () => { if (token === S.readToken && unseen.length) setKeyword(unseen, '$seen', true, { quiet: true }); };
    if (prefs.markRead === 'now') mark(); else if (prefs.markRead === 'delay') setTimeout(mark, 3000);
  } catch (e) {
    if (token !== S.readToken) return;
    fail(e);
    S.openId = null; S.thread = null; renderRows(); renderReader();
  }
}
export const newest = (emails) => (prefs.convOrder === 'oldest' ? emails[emails.length - 1] : emails[0]);
// Hors ligne, ce qu'on a déjà lu depuis l'ouverture de la page se relit.
const REREAD = 40;
// « how » : ce que la page en apprend pour la mesure de vitesse (voir vitesse.js) : demandé au serveur, ou pris dans ce que l'appareil garde.
async function readThread(row, how = {}) {
  const key = `${S.acc} ${prefs.threads} ${row.id}`;
  if (netDown() && S.read.has(key)) return S.read.get(key); // tout entière : l'appareil n'en garde peut-être qu'une partie
  try {
    const emails = await fetchThread(row, how);
    S.read.delete(key);
    // (Pas les très longs : ils prendraient trop de mémoire.)
    if (emails.reduce((n, e) => n + Object.values(e.bodyValues || {}).reduce((m, v) => m + (v?.value?.length || 0), 0), 0) < 8e5) S.read.set(key, emails);
    while (S.read.size > REREAD) S.read.delete(S.read.keys().next().value);
    return emails;
  } catch (e) { if (e.net && S.read.has(key)) return S.read.get(key); if (e.net && offline()) throw notKept(e); throw e; }
}
const LONG = 100; // conversation plus longue que ce que le serveur rend d'un coup : ses messages les plus récents
async function fetchThread(row, how = {}) {
  const base = mailPath(''); // on peut changer de compte pendant que la conversation arrive
  let only = prefs.threads === 'on' ? null : [row.id];
  const run = (properties) => {
    const body = { properties, fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 };
    const first = !how.asked;
    how.asked = true;
    return !only ? jmap([
      ['Thread/get', { accountId: S.acc, ids: [row.email.threadId] }, 't'],
      ['Email/get', { accountId: S.acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), ...body }, 'e'],
    ], [], { spare: true, measure: first ? 'ouverture' : '' }) : jmap([['Email/get', { accountId: S.acc, ids: only, ...body }, 'e']], [], { spare: true, measure: first ? 'ouverture' : '' });
  };
  const read = () => withHeads(run);
  let r;
  try { r = await read(); } catch (err) {
    if (err.type !== 'requestTooLarge' || only) throw err;
    const ids = (await jmap([['Thread/get', { accountId: S.acc, ids: [row.email.threadId] }, 't']])).t.list[0]?.emailIds || [];
    only = [...new Set([...ids.slice(-LONG), row.id])];
    r = await read();
    toast(t('Conversation très longue : ses {0} messages les plus récents sont affichés.', LONG));
  }
  const trash = role('trash');
  const inTrash = trash && row.email.mailboxIds[trash.id];
  // Si la conversation n'est plus connue du serveur (index reconstruit), on lit au moins le message demandé.
  if (!r.e.list.length && prefs.threads === 'on') r = await jmap([['Email/get', { accountId: S.acc, ids: [row.id], properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 }, 'e']], [], { spare: true });
  const spared = r.spared;
  how.spared = !!spared;
  let emails = r.e.list.filter((e) => !e.keywords.$draft && (inTrash || !trash || !e.mailboxIds[trash.id] || e.id === row.id));
  if (!emails.length) emails = r.e.list;
  if (!emails.length) throw new Error('Message introuvable');
  emails = unique(emails, row.email);
  await joinLines(emails);
  if (!spared) keepRead(base, emails);
  emails.sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1) * (prefs.convOrder === 'oldest' ? -1 : 1));
  return emails;
}
// Un texte « coulant » (format=flowed) arrive coupé en lignes courtes : on les recolle. Il faut l'en-tête de la partie,
// qu'on ne demande que pour un texte simple dont des lignes finissent par un espace. (En mode IMAP, c'est déjà fait.)
// « c » : un autre compte que celui qui est ouvert (voir horsligne.js).
export async function joinLines(emails, c = null) {
  if (c ? c.imap : S.session.backend === 'imap') return;
  const plain = (e) => ((e.htmlBody?.length ? e.htmlBody : e.textBody) || []).filter((p) => p.type === 'text/plain' && / \r?\n/.test(e.bodyValues?.[p.partId]?.value || ''));
  const soft = emails.filter((e) => plain(e).length);
  if (!soft.length) return;
  try {
    const r = await (c?.run || jmap)([['Email/get', { accountId: c?.accountId || S.acc, ids: soft.map((e) => e.id), properties: ['textBody'], bodyProperties: ['partId', 'header:Content-Type'] }, 'f']]);
    for (const x of r.f.list) {
      const e = soft.find((y) => y.id === x.id);
      for (const p of e ? plain(e) : []) {
        const how = flowedOf(x.textBody?.find((y) => y.partId === p.partId)?.['header:Content-Type']);
        if (how) e.bodyValues[p.partId].value = unflow(e.bodyValues[p.partId].value, how.delsp);
      }
    }
  } catch (err) { if (err.auth) throw err; /* le texte reste tel qu'il est écrit */ }
}
const memberKey = (row) => row.members.map((m) => m.id).sort().join();
export function refreshOpenThread() {
  const row = rowById(S.openId);
  if (!row || !S.thread || S.thread.row.id !== row.id) return;
  S.thread.row = row;
  if (memberKey(row) !== S.thread.key) openRow(row);
}
export function closeReader() {
  S.openId = null; S.thread = null; S.readToken++;
  renderRows(); renderReader();
}
export function renderReader() {
  document.body.classList.toggle('reading', composer.isOpen() || !!S.thread || (!!S.openId && !S.sel.size));
  if (composer.isOpen()) return;
  if (S.sel.size) {
    const n = S.sel.size;
    return els.reader.replaceChildren(h('div.empty',
      icon('mail', 52), h('p.big', S.whole ? t('{0} éléments sélectionnés', S.wholeTotal) : n > 1 ? t('{0} conversations sélectionnées', n) : t('1 conversation sélectionnée')),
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
export function renderThread() {
  const { emails, row } = S.thread;
  const scroller = els.reader.querySelector('.rd-scroll');
  const top = scroller?.dataset.row === row.id ? scroller.scrollTop : 0;
  // La réponse rapide suit le plus récent message : au bas de la conversation, ou sous le premier si le plus récent est en haut.
  // Une réaction ne se montre pas comme un message, mais sous celui auquel elle répond (voir reagir.js).
  const shown = shownOf(emails), cards = shown.map(msgCard), last = newest(shown);
  const quick = quickReply(last, row.id, assistantOn(S.session) ? (start, use) => replyDraft(last, { start, use }) : null);
  if (quick) cards.splice(prefs.convOrder === 'oldest' ? cards.length : 1, 0, quick);
  // Un résumé demandé à l'assistant se lit en tête (voir assistant.js).
  const next = h('div.rd-scroll', { 'data-row': row.id }, summaryBox(mailPath('/') + row.id), cards);
  keepFocus(els.reader, () => els.reader.replaceChildren(threadHead(), next));
  next.scrollTop = top;
}
function threadHead() {
  const { emails } = S.thread, shown = shownOf(emails), count = shown.length, top = newest(shown); // une réaction n'en est pas l'objet
  const flagged = emails.some((e) => e.keywords.$flagged);
  return h('div.rd-head',
    ibtn('back', t('Retour à la liste'), closeReader, { class: 'only-mobile' }),
    h('h2', { title: top.subject || null }, top.subject || t('(sans objet)')),
    CATS.filter(([key]) => emails.some((m) => m.keywords[catKw(key)])).map(([key]) => h('span.cat', { style: `--c:${catColor(key)}` }, catName(key))),
    count > 1 && h('span.pill', { title: t('{0} messages dans la conversation', count) }, String(count)), todoHead(emails),
    assistantOn(S.session) && ibtn('sparkle', count > 1 ? t('Résumer la conversation') : t('Résumer ce message'), summarizeThread, { class: 'not-mobile', 'data-f': 'rd-assist' }),
    ibtn('flag', flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), () => setKeyword(flagged ? emails : [emails[0]], '$flagged', !flagged), { class: flagged ? 'flagged' : '', 'data-f': 'rd-flag', 'aria-pressed': String(flagged) }));
}
// L'assistant (voir assistant.js) : la conversation ouverte, résumée en tête de ses messages.
function summarizeThread() {
  const row = S.thread?.row;
  if (!row) return;
  // Un résumé par conversation et par compte : deux comptes peuvent donner le même numéro à deux conversations.
  summarize(mailPath('/') + row.id, { session: S.session, mine: mineOf, subject: newest(shownOf(S.thread.emails))?.subject || '',
    emails: () => (S.thread?.row?.id === row.id ? shownOf(S.thread.emails) : []),
    scroller: () => [...els.reader.querySelectorAll('.rd-scroll')].find((x) => x.dataset.row === row.id) });
}
// Un brouillon de réponse à ce message, d'après la conversation jusqu'à lui. Il s'ouvre dans la rédaction ; « use » le met
// ailleurs (la réponse rapide). « start » : ce que la personne veut répondre, déjà écrit.
async function replyDraft(e, { start = '', use = null } = {}) {
  const upTo = shownOf(S.thread?.emails || [e]).filter((m) => m.id === e.id || new Date(m.receivedAt) <= new Date(e.receivedAt));
  const text = await draftReply({ emails: upTo, session: S.session, mine: mineOf, me: S.identities?.[0]?.name || '', subject: e.subject || '', start });
  if (!text) return;
  if (use) use(text);
  else composer.open({ mode: prefs.replyAll === 'on' ? 'replyAll' : 'reply', email: e, quick: { text, send: false } });
}
// Un indicateur ou une catégorie ne change que l'en-tête : les messages, eux, ne sont pas rechargés, et la
// position de lecture ne bouge pas.
export function renderThreadHead() {
  const old = els.reader.querySelector('.rd-head');
  if (!old || !S.thread) return renderThread();
  const scroller = els.reader.querySelector('.rd-scroll'), top = scroller?.scrollTop;
  keepFocus(els.reader, () => old.replaceWith(threadHead()));
  if (scroller && scroller.scrollTop !== top) scroller.scrollTop = top; // Safari, au bas d'un message
}
const LISTS = (e) => [[t('À :'), e.to], [t('Cc :'), e.cc], [t('Cci :'), e.bcc]].filter(([, l]) => l?.length);
const recipients = (e) => LISTS(e).map(([label, l]) => `${label} ${l.map(who).join(', ')}`).join(' · ');
// À l'écran, une longue liste se déplie : sinon le message commencerait trois pages plus bas.
const FEW = 5;
function recipientList(e) {
  return LISTS(e).flatMap(([label, l], i) => {
    // Chaque nom mène à la fiche de la personne.
    const each = (list, text) => list.flatMap((a, k) => [k > 0 && ', ', a.email ? h('button.msg-name', { type: 'button', title: a.email, onclick: (ev) => personCard(ev.currentTarget, a) }, h('bdi', text(a))) : who(a)]);
    const names = h('span', label, ' ', each(l.length > FEW + 1 ? l.slice(0, FEW) : l, who)), rest = l.length - FEW;
    return [i > 0 && ' · ', names, l.length > FEW + 1 && ' ', l.length > FEW + 1 && h('button.linkbtn.more-names', { type: 'button', title: t('Afficher tous les destinataires'),
      onclick: (ev) => { names.replaceChildren(label, ' ', ...each(l, (a) => (a.name ? `${who(a)} <${a.email}>` : a.email)).filter(Boolean)); ev.currentTarget.remove(); } }, t('et {0} autres', rest))];
  });
}
function msgCard(e) {
  const multi = shownOf(S.thread.emails).length > 1;
  const open = S.thread.expanded.has(e.id);
  const from = e.from?.[0];
  const toggle = (ev) => {
    if (!multi || ev.target.closest('button, a')) return;
    if (open) S.thread.expanded.delete(e.id); else S.thread.expanded.add(e.id);
    redraw();
  };
  // Seul ce message est redessiné : les autres gardent leur contenu et leur place.
  const redraw = () => { if (card.isConnected && S.thread) card.replaceWith(msgCard(e)); else renderThread(); };
  const imp = importanceOf(e);
  // Un message dont le domaine de l'expéditeur a signé l'envoi (DMARC) : ce domaine se lit à côté du nom, et son logo (BIMI),
  // s'il en publie un, remplace les initiales. Une photo du carnet passe devant.
  const domain = authOf(e[AUTH]) === 'pass' ? (from?.email || '').split('@')[1]?.toLowerCase() || '' : '', avatarEl = face(from, 'lg'), by = senderOf(e);
  if (domain && S.session.bimi && prefs.bimi !== 'off' && !avatarEl.classList.contains('has-photo')) putPhoto(avatarEl, '/api/bimi?d=' + encodeURIComponent(domain));
  const head = h('header.msg-head', { onclick: toggle, class: multi ? 'is-toggle' : '' },
    avatarEl,
    h('div.msg-who',
      h('div.msg-from', open && from?.email ? h('button.msg-name', { type: 'button', title: t('Voir qui c’est'), onclick: (ev) => personCard(ev.currentTarget, from) }, h('strong', h('bdi', who(from)))) : h('strong', h('bdi', who(from) || t('(expéditeur inconnu)'))), open && from?.name && h('span.muted', who(from) === from.email && from.name !== from.email ? t('se présente comme « {0} »', from.name) : `<${from.email}>`),
        open && domain && h('span.auth-ok', { title: t('Ce message vient bien de {0} : ce domaine a signé son envoi (DMARC).', domain) }, icon('check', 12), h('bdi', domain)),
        open && by && h('span.msg-by', { title: t('{0} a envoyé ce message au nom de {1} (en-tête « Sender »).', by.name ? `${by.name} <${by.email}>` : by.email, from.email) },
          t('envoyé par {0}', ''), h('bdi', by.email))),
      open ? h('div.msg-to', recipientList(e), e[UNSUB]?.length > 0 && h('button.linkbtn.unsub', { type: 'button', onclick: () => unsubscribe(e) }, t('Se désabonner')))
        : h('div.msg-prev', e.preview || '')),
    h('div.msg-meta',
      imp && h('span.imp', { class: 'is-' + imp, role: 'img', title: imp === 'high' ? t('Importance haute') : t('Importance basse'), 'aria-label': imp === 'high' ? t('Importance haute') : t('Importance basse') }, imp === 'high' ? '!' : '↓'),
      h('time', { datetime: e.receivedAt, title: fullDate(e.receivedAt) }, open ? fullDate(e.receivedAt) : shortDate(e.receivedAt)),
      open && h('div.msg-actions',
        ibtn('reply', t('Répondre'), () => compose('reply', e)),
        ibtn('replyAll', t('Répondre à tous'), () => compose('replyAll', e)),
        ibtn('forward', t('Transférer'), () => compose('forward', e)),
        canReact(e) && ibtn('smile', t('Réagir'), (ev) => pickReaction(e, ev.currentTarget, redraw), { class: 'msg-react' }),
        ibtn('more', t('Autres actions'), (ev) => msgMenu(e, ev.currentTarget, card, redraw)))));
  const card = h('article.msg', { class: open ? 'is-open' : '', 'data-id': e.id }, head);
  if (!open) return card;
  const alone = aloneOf(e), waiting = alone && !readAlone(e, alone, redraw);
  const body = bodyOf(e), shape = shapeOf(e);
  const pic = pictures(e), showImages = pic.show;
  if (body.hasRemote && !showImages) card.append(pictureBanner(e, pic, redraw));
  if (isJunk(e) && role('inbox')) {
    card.append(h('div.banner.is-junk', icon('junk', 16), h('span', t('Ce message est dans le courrier indésirable.')),
      h('button.linkbtn', { type: 'button', onclick: () => moveOne(e, role('inbox').id) }, t('Ce n’est pas un indésirable'))));
  }
  const sub = subIn(e, S.identities.map((i) => i.email));
  if (sub) card.append(subNote(sub));
  const bounce = bounceCard(e); // un avis de non-remise, dit en clair
  if (bounce) card.append(bounce);
  const asked = receiptAsk(e), back = receiptCard(e); // un accusé de lecture demandé, ou reçu
  if (asked) card.append(asked);
  if (back) card.append(back);
  const odd = alertsOf(e, body);
  if (odd.length) {
    card.append(h('div.banner.is-warn.is-alert', { role: 'note' }, icon('shield', 18), h('div.alert-text', h('strong', t('Prudence avec ce message')), odd.map((x) => h('p', tight(x)))),
      h('div.alert-acts', role('junk') && !isJunk(e) && h('button.linkbtn', { type: 'button', onclick: () => reportPhishing(e) }, t('Signaler un hameçonnage')), h('button.linkbtn', { type: 'button', onclick: () => { calm().add(e.id); keepCalm(); redraw(); } }, t('Masquer')),
        h('button.linkbtn', { type: 'button', onclick: () => trust(e, redraw) }, t('Ne plus avertir pour {0}', e.from[0].email)))));
  }
  const code = !odd.length && !isJunk(e) && !shape.sealed ? codeOf(e) : '';
  if (code) card.append(codeCard(code));
  for (const c of !odd.length && !isJunk(e) && !shape.sealed ? resaOf(e) : []) card.append(resaCard(c, e));
  const ics = (e.attachments || []).find((a) => a.type === 'text/calendar' || /\.ics$/i.test(a.name || ''));
  if (ics) card.append(inviteCard(ics, e));
  const atts = filesOf(e, body), note = (...kids) => card.append(h('p.msg-note', kids)), blank = !shape.sealed && !waiting && !ics && isBlank(body);
  if (shape.sealed) {
    card.append(h('div.banner', icon('shield', 16), h('span', shape.sealed === 'PGP' ? tight(t('Ce message est chiffré (PGP) : Harfang ne peut pas le lire.')) : t('Ce message est chiffré ou signé d’une façon que Harfang ne sait pas lire (S/MIME).'),
      shape.part && ' ' + tight(t('Son contenu se trouve dans « {0} ».', attName(shape.part))))));
  } else if (waiting) note(h('span.spin'), t('Chargement…'));
  else if (blank) {
    const odd = !e.htmlBody?.length && !e.textBody?.length && atts.length === 1 && atts[0].disposition !== 'attachment' && !atts[0].name;
    note(odd ? tight(t('Le texte de ce message est d’un genre que Harfang n’affiche pas ({0}) : il se trouve dans la pièce jointe.', atts[0].type)) : t('Ce message n’a pas de texte.'));
  }
  // Un message dans une autre langue : de quoi le traduire, et sa traduction à la place de son texte (voir traduction.js).
  const told = !shape.sealed && !waiting && !blank && translateBanner(e, body, { session: S.session, mine: !!mineOf(e), redraw });
  if (told) card.append(told);
  const seen = shownBody(e, body), spot = seen === body ? e.id : e.id + '\ttraduit';
  card.append(mailFrame(seen, { showImages, dark: isDark(), foldQuotes: prefs.quotes === 'fold', terms: searchTerms(), cleanLinks: prefs.cleanLinks !== 'off', height: S.frames.get(spot), onHeight: (px) => { if (S.frames.size > 400) S.frames.clear(); S.frames.set(spot, px); },
    onMailto: (href) => composer.open({ mode: 'new', ...parseMailto(href) }) }));
  if (shape.signed) note(icon('shield', 14), t('Message signé ({0}). Harfang ne vérifie pas cette signature.', shape.signed));
  if (Object.values(e.bodyValues || {}).some((v) => v?.isTruncated)) note(t('Ce message est très long : seul le début est affiché.'));
  if (atts.length) {
    card.append(h('div.atts', { 'aria-label': t('Pièces jointes') }, atts.map(attChip),
      atts.length > 1 && h('button.linkbtn', { type: 'button', onclick: () => downloadAll(atts) }, t('Tout télécharger ({0})', atts.length))));
    for (const a of atts) if (isTnef(a)) card.append(tnefCard(a));
  }
  const reacts = reactsRow(e, S.thread.emails, { card: redraw, thread: renderThread });
  if (reacts) card.append(reacts);
  return card;
}
// L'adresse d'une pièce ; celle qui sort d'un winmail.dat porte son rang (voir tnef.js).
export const attUrl = (a, dl = false) => blobUrl(a.blobId, attName(a), a.type, dl) + (a.inner != null ? '&tnef=' + a.inner : '');
function attChip(a) {
  const name = attName(a);
  return h('div.att',
    h('a.att-open', { href: attUrl(a), target: '_blank', rel: 'noopener', title: t('Ouvrir « {0} »', name),
      onclick: (ev) => { if (canPreview(a) && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); viewAttachment(a); } } },
      icon(a.type?.startsWith('image/') ? 'image' : 'draft', 18), h('span.att-name', name), h('span.muted', fmtSize(a.size || 0))),
    a.inner == null && isCardFile(a) && has(CAP.contacts) && ibtn('userPlus', t('Ajouter aux contacts'), () => addCardFile(a)),
    h('a.ibtn', { href: attUrl(a, true), download: name, title: t('Télécharger « {0} »', name), 'aria-label': t('Télécharger « {0} »', name) }, icon('download', 16)));
}
// winmail.dat : ce qu'Outlook joint quand il garde pour lui la mise en forme. Les pièces qu'il enferme, sorties par le serveur,
// s'ouvrent comme les autres ; le fichier lui-même reste là, tel qu'il est arrivé.
const TNEF = /^application\/(?:vnd\.)?ms-tnef$/i;
const isTnef = (a) => a.inner == null && (TNEF.test(a.type || '') || /^winmail\.dat$/i.test(a.name || ''));
const inside = new Map();
function tnefCard(a) {
  const name = attName(a), key = attUrl(a), box = h('div.atts.is-inner', { 'aria-label': t('Pièces de « {0} »', name) }, h('p.att-from.muted', t('Ouverture de « {0} »…', name)));
  let got = inside.get(key);
  if (!got) {
    got = fetch(key + '&tnef=list', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    inside.set(key, got);
    if (inside.size > 40) inside.delete(inside.keys().next().value);
    got.catch(() => inside.delete(key));
  }
  got.then(({ files = [], skipped = 0 }) => {
    const kids = files.map((f, i) => ({ blobId: a.blobId, name: f.name, type: f.type, size: f.size, inner: i }));
    const lost = !skipped ? '' : ' ' + (skipped === 1 ? t('Une pièce n’a pas pu en être sortie (un message joint ou un objet).') : t('{0} pièces n’ont pas pu en être sorties (des messages joints ou des objets).', skipped));
    const said = !kids.length ? t('« {0} » ne contient que la mise en forme du message, faite par Outlook.', name)
      : files[0].body ? t('« {0} » ne contient que le texte du message, mis en forme par Outlook :', name) : t('Dans « {0} », envoyé par Outlook :', name);
    box.replaceChildren(h('p.att-from.muted', said + lost), ...kids.map(attChip),
      kids.length > 1 && h('button.linkbtn', { type: 'button', onclick: () => downloadAll(kids) }, t('Tout télécharger ({0})', kids.length)));
  }).catch(() => box.replaceChildren(h('p.att-from.muted', t('« {0} » n’a pas pu être ouvert ici : téléchargez-le pour l’ouvrir dans Outlook.', name))));
  return box;
}
// Le code à usage unique que donne un message (validation, connexion), à copier d'un geste. Le message lui-même reste tel quel ; un
// message douteux ou indésirable n'en propose pas.
const codes = new WeakMap();
export function codeOf(e) {
  if (codes.has(e)) return codes.get(e);
  const value = (p) => e.bodyValues?.[p.partId]?.value;
  const plain = (e.textBody || []).filter((p) => p.type === 'text/plain' && value(p) != null);
  const parts = plain.length ? plain : (e.htmlBody || []).filter((p) => /^text\//.test(p.type || '') && value(p) != null);
  const code = codeIn({ subject: e.subject, text: parts.map((p) => (p.type === 'text/html' ? fromHtml(value(p).slice(0, 80000)) : value(p))).join('\n') });
  codes.set(e, code);
  return code;
}
const copyCode = (code) => copyText(code, t('Code copié : {0}', code));
function codeCard(code) {
  return h('div.banner.is-code', icon('key', 16), h('span', t('Code à usage unique :'), ' ', h('strong.otp', { translate: 'no' }, code)),
    h('button.linkbtn', { type: 'button', onclick: () => copyCode(code) }, t('Copier le code')));
}
// Le texte d'un courriel qui n'est ni du texte simple, ni du HTML : lu comme une pièce, il devient celui du message. Faux tant qu'on
// l'attend ; s'il ne se laisse pas lire, il reste en pièce jointe.
const alones = new Map(), unread = new WeakSet();
function readAlone(e, part, redraw) {
  const text = alones.get(part.blobId);
  if (text === undefined) {
    if (unread.has(e)) return true;
    blobText(part.blobId, undefined, part.charset || '').then((v) => { if (alones.size > 50) alones.clear(); alones.set(part.blobId, v); }, () => unread.add(e)).then(redraw);
    return false;
  }
  const body = { ...part, partId: part.partId || 'seul', type: 'text/plain' };
  e.bodyValues = { ...e.bodyValues, [body.partId]: { value: text, isTruncated: false } };
  e.textBody = e.htmlBody = [body];
  if (!part.name) e.attachments = e.attachments.filter((x) => x !== part);
  return true;
}
// En français, un guillemet ou un deux-points reste sur la ligne du mot qu'il accompagne.
const tight = (text) => text.replace(/« /g, '«\u00a0').replace(/ ([»:;!?])/g, '\u00a0$1');
// Les messages dont on a masqué l'avertissement : on s'en souvient sur cet appareil.
const CALM = 'harfang.calme';
function calm() {
  if (S.calm) return S.calm;
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(CALM) || 'null'); } catch { /* abîmé */ }
  return (S.calm = new Set(kept?.owner === prefs.owner && Array.isArray(kept.ids) ? kept.ids : []));
}
const keepCalm = () => { try { localStorage.setItem(CALM, JSON.stringify({ owner: prefs.owner, ids: [...calm()].slice(-300) })); } catch { /* sans mémoire */ } };
// Les expéditeurs dont on ne veut plus être averti : ceux-là suivent la personne. Si le serveur ne peut plus confirmer que c'est bien
// lui, on le dit quand même, sauf si c'est de cela aussi qu'on ne voulait plus entendre parler (2).
function trust(e, redraw) {
  const addr = e.from[0].email.toLowerCase(), before = prefs.trusted, keep = (map) => { prefs.trusted = map; savePrefs(); redraw(); };
  keep(Object.fromEntries([...Object.entries(before).filter(([x]) => x !== addr), [addr, oddities.get(e)?.auth === 'fail' ? 2 : before[addr] || 1]].slice(-300)));
  toast(t('Plus d’avertissement pour {0}. Cela se change dans Réglages → Lecture.', addr), { action: { label: undoLabel(), fn: () => keep(Object.fromEntries(Object.entries(prefs.trusted).filter(([x]) => x !== addr).concat(before[addr] ? [[addr, before[addr]]] : []))) } });
}
// « De la part de » : le message dit avoir été envoyé par quelqu'un d'autre que son auteur (en-tête « Sender » : une assistante,
// un service d'envoi, une liste de diffusion). L'en-tête de Harfang le dit ; le message lui-même n'est pas touché.
function senderOf(e) {
  const s = e.sender?.[0], f = e.from?.[0];
  return s?.email && f?.email && s.email.toLowerCase() !== f.email.toLowerCase() ? s : null;
}
// Ce qui mérite qu'on se méfie d'un message (voir alerts.js). Le calcul est fait une fois par message.
const oddities = new WeakMap();
function alertsOf(e, body) {
  const from = e.from?.[0], mine = (email) => S.identities.some((i) => i.email?.toLowerCase() === String(email).toLowerCase());
  if (!from?.email || calm().has(e.id) || e.keywords.$draft || (mine(from.email) && ['sent', 'drafts'].some((r) => e.mailboxIds[role(r)?.id]))) return [];
  if (!oddities.has(e)) oddities.set(e, { auth: authOf(e[AUTH]), links: body.isHtml ? oddLinks(body.html, from.email) : [] });
  const { auth, links } = oddities.get(e), calmed = prefs.trusted[from.email.toLowerCase()] || 0, doubt = auth === 'fail' && calmed < 2, usual = calmed ? '' : knownAs(from), out = [];
  if (doubt) out.push(mine(from.email) ? t('Ce message porte votre propre adresse, mais votre serveur n’a pas pu confirmer qu’il vient de vous.') : t('Votre serveur n’a pas pu confirmer que ce message vient bien de « {0} ».', from.email.split('@').pop()));
  if (usual) out.push(t('« {0} » vous écrit d’ordinaire depuis {1}. Cette adresse-ci est différente : {2}.', from.name, usual, from.email));
  if (doubt || (!calmed && !isSafe(from.email))) for (const l of links) out.push(t('Un lien affiche « {0} », mais mène à « {1} ».', l.shown, l.real));
  return out;
}
// Un message qu'on a soi-même envoyé : rangé dans les éléments envoyés, ou parti d'une de nos adresses.
const mineOf = (e) => !!(role('sent') && e.mailboxIds?.[role('sent').id]) || (e.from || []).some((a) => (S.identities || []).some((i) => i.email?.toLowerCase() === a.email?.toLowerCase()));
function msgMenu(e, anchor, card, redraw) {
  const unread = !e.keywords.$seen, flagged = !!e.keywords.$flagged;
  const sender = e.from?.[0]?.email;
  menu(anchor, [
    { label: t('Marquer comme non lu'), icon: 'mail', disabled: unread, fn: async () => { await setKeyword([e], '$seen', false, { quiet: true }); closeReader(); } },
    { label: flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), icon: 'flag', fn: () => setKeyword([e], '$flagged', !flagged) },
    !S.noKeywords && { label: t('À faire…'), icon: 'todo', fn: () => todoMenu(anchor, [e]) },
    '-',
    { label: t('Déplacer vers…'), icon: 'move', fn: () => moveMenu(anchor, (id) => moveOne(e, id), () => passOne(e)) },
    isJunk(e) ? role('inbox') && { label: t('Non indésirable'), icon: 'inbox', fn: () => moveOne(e, role('inbox').id) }
      : role('junk') && { label: t('Indésirable'), icon: 'junk', fn: () => moveOne(e, role('junk').id) },
    { label: t('Supprimer ce message'), icon: 'trash', danger: true, fn: () => deleteOne(e) },
    role('trash') && (isIgnored(e) ? { label: t('Ne plus ignorer la conversation'), icon: 'inbox', fn: () => unignoreThread(e).then(() => closeReader(), fail) }
      : { label: t('Ignorer la conversation'), icon: 'trash', danger: true, fn: () => ignoreThread(e).then(() => closeReader(), fail) }),
    role('junk') && !isJunk(e) && { label: t('Signaler un hameçonnage'), icon: 'hook', danger: true, fn: () => reportPhishing(e) },
    '-',
    !S.noKeywords && { label: t('Catégoriser'), icon: 'tag', fn: () => catMenu(anchor, [e]) },
    (has(CAP.calendars) || otherAccounts().length > 0) && { label: t('Créer un événement…'), icon: 'calendar', fn: () => eventFrom(e) },
    has(CAP.tasks) && !e.keywords.$draft && { label: t('Créer une tâche…'), icon: 'tasks', fn: () => taskFrom(e) },
    nudgeable() && e.mailboxIds[role('sent')?.id] && { label: t('Me rappeler si personne ne répond…'), icon: 'bell', fn: () => nudgeMenu(anchor, (ms) => nudgeSent(e, ms), nudgeAt(e) || nudgeDue(e)) },
    sender && rulesAvailable() && (isBlocked(sender) ? null : { label: t('Bloquer {0}', sender), icon: 'junk', fn: () => blockSender(e) }),
    sender && rulesAvailable() && !isSafe(sender) && { label: t('Approuver {0}', sender), icon: 'shield', fn: () => senderRule('safe', sender) },
    sender && rulesAvailable() && { label: t('Créer une règle…'), icon: 'move', fn: () => editRule(settingsCtx(), { id: newId(), name: who(e.from[0]), enabled: true, match: 'all', conds: [{ field: 'from', op: 'is', value: sender }], stop: true }, true) },
    tidyFor(e) && { label: t('Faire le ménage…'), icon: 'broom', fn: () => tidyDialog(e) },
    '-',
    e.blobId && { label: t('Transférer en pièce jointe'), icon: 'forward', fn: () => composer.open({ mode: 'forward', email: e, attach: true }) },
    mineOf(e) && { label: t('Renvoyer ce message'), icon: 'send', fn: () => composer.open({ mode: 'again', email: e }) },
    ...(redraw && !shapeOf(e).sealed ? translateItems(e, () => bodyOf(e), { session: S.session, redraw }) : []),
    ...(redraw && S.thread && assistantOn(S.session) && !shapeOf(e).sealed ? [
      { label: shownOf(S.thread.emails).length > 1 ? t('Résumer la conversation') : t('Résumer ce message'), icon: 'sparkle', fn: summarizeThread },
      S.session.canSubmit && !e.keywords.$draft && { label: t('Proposer une réponse…'), icon: 'sparkle', fn: () => replyDraft(e) },
    ] : []),
    { label: t('Imprimer'), icon: 'print', fn: () => printMessage(e, card) },
    e.blobId && { label: t('Télécharger le message (.eml)'), icon: 'download', fn: () => { h('a', { href: blobUrl(e.blobId, (tidyName(e.subject) || 'message').slice(0, 80) + '.eml', 'message/rfc822', true), download: '' }).click(); } },
  ]);
}
// Un événement d'après ce message : son objet, la date dont il parle, la réunion en ligne s'il y en a une. Tout se change avant
// d'enregistrer.
export async function eventFrom(e) {
  const doc = new DOMParser().parseFromString(bodyOf(e, { edit: true }).html.slice(0, 400000), 'text/html');
  for (const n of doc.querySelectorAll('style, script, blockquote, .gmail_quote')) n.remove();
  const text = plainText(doc.body).replace(/\n{3,}/g, '\n\n').trim(), said = findMoment(`${e.subject || ''}\n${text}`, new Date(e.receivedAt), lang() === 'en'), soon = new Date(Date.now() + 3600e3), from = e.from?.[0];
  soon.setMinutes(0, 0, 0);
  const about = t('D’après un message de {0}, {1}.', from ? who(from) : t('(expéditeur inconnu)'), fullDate(e.receivedAt)), title = (e.subject || '').replace(/^(?:(?:re|ré|rép|tr|fw|fwd|aw|wg)\s*:\s*)+/i, '').trim();
  try {
    const done = await makeEvent(moduleCtx(), said?.start || soon, { title, allDay: !!said?.allDay, end: said?.end || null, place: meetingIn(text)?.url || '', description: [text.length > 1500 ? text.slice(0, 1500).trimEnd() + '…' : text, about].filter(Boolean).join('\n\n') });
    if (!done) toast(t('Aucun calendrier sur le serveur'), { error: true });
  } catch (err) { fail(err); }
}
// Une tâche d'après ce message (voir taches.js) : la date dont il parle est cherchée dans son texte, sans les citations.
export function taskFrom(e) {
  const doc = new DOMParser().parseFromString(bodyOf(e, { edit: true }).html.slice(0, 400000), 'text/html');
  for (const n of doc.querySelectorAll('style, script, blockquote, .gmail_quote')) n.remove();
  return taskFromMail(e, { text: plainText(doc.body), link: mailLink(e), accountId: homeAcc(), fail, open: () => setView('tasks') });
}
// Imprime le message seul, précédé de son objet, de son expéditeur, de ses destinataires et de sa date.
// Cet en-tête n'existe qu'à l'impression : rien ne change à l'écran.
function printMessage(e, card) {
  const win = card.querySelector('iframe')?.contentWindow, doc = win?.document;
  if (!doc?.body) return;
  doc.querySelector('.harfang-impression')?.remove();
  const head = doc.createElement('div');
  head.className = 'harfang-impression';
  const line = (tag, text) => { if (!text) return; const n = doc.createElement(tag); n.textContent = text; head.append(n); };
  const from = e.from?.[0];
  line('h1', e.subject || t('(sans objet)'));
  line('p', `${t('De :')} ${from?.name ? `${from.name} <${from.email}>` : from?.email || ''}`);
  line('p', recipients(e));
  line('p', fullDate(e.receivedAt));
  doc.body.prepend(head);
  win.focus();
  win.print();
}
export async function senderRule(kind, addr) {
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
// Une réservation ou un colis que le message décrit pour les machines (schema.org, voir resa.js) : une carte au-dessus de lui.
const resas = new WeakMap();
function resaOf(e) {
  if (resas.has(e)) return resas.get(e);
  const html = (e.htmlBody || []).filter((p) => p.type === 'text/html').map((p) => e.bodyValues?.[p.partId]?.value || '').join('\n');
  let found = [];
  if (/application\/ld\+json/i.test(html)) found = jsonLdIn(html);
  if (!found.length && /itemtype\s*=\s*["']?https?:\/\/schema\.org/i.test(html)) found = microdataIn(new DOMParser().parseFromString(html.slice(0, 1_000_000), 'text/html'));
  const cards = cardsOf(found);
  resas.set(e, cards);
  return cards;
}
const RESA_ICON = { flight: 'plane', hotel: 'bed', food: 'utensils', event: 'ticket', car: 'car', train: 'train', bus: 'train', parcel: 'parcel' };
// L'heure du lieu, telle qu'écrite (l'arrivée d'un vol se lit à l'heure d'arrivée) ; l'instant, pour l'agenda.
const wall = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; };
const instant = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? wall(s) : new Date(s));
const resaTitle = (c) => ({ flight: t('Vol {0}', c.name), train: t('Train {0}', c.name), bus: t('Autobus {0}', c.name), car: t('Location de voiture : {0}', c.name), parcel: t('Colis : {0}', c.name || c.carrier) })[c.kind] ?? c.name;
function resaCard(c, e) {
  const fmt = (s, o) => { const d = wall(s); return d ? new Intl.DateTimeFormat(locale(), o).format(d) : ''; };
  const day = { dateStyle: 'full' }, at = { dateStyle: 'full', timeStyle: 'short' }, hour = { timeStyle: 'short' };
  let span = '';
  if (c.kind === 'parcel') span = c.start ? t('Livraison prévue : {0}', fmt(c.start, day)) : '';
  else if (c.allDay) span = [fmt(c.start, day), fmt(c.end, day)].filter(Boolean).join(' → ');
  else if (c.start) span = fmt(c.start, at) + (c.end ? ' → ' + fmt(c.end, c.end.slice(0, 10) === c.start.slice(0, 10) ? hour : at) : '');
  const route = c.from && c.to ? `${c.from} → ${c.to}` : '', about = [resaTitle(c), route, c.party ? t('{0} personnes', c.party) : ''].filter(Boolean).join(' · ');
  const ref = c.kind === 'parcel' ? c.tracking : c.ref, copy = (v) => h('button.linkbtn', { type: 'button', onclick: () => copyText(v, t('Copié : {0}', v)) }, t('Copier'));
  return h('div.resa', { class: c.cancelled ? 'is-cancelled' : '' }, icon(RESA_ICON[c.kind] || 'calendar', 20),
    h('div.resa-main',
      h('strong', { translate: 'no' }, about), c.cancelled && h('span.resa-off', t('Annulée')),
      span && h('span.muted', span), !route && c.where && c.kind !== 'parcel' && h('span.muted', c.where),
      ref && h('span.muted', c.kind === 'parcel' ? t('N° de suivi : {0}', ref) + (c.carrier ? ` (${c.carrier})` : '') : t('Réservation : {0}', ref), ' ', copy(ref)),
      h('div.resa-acts',
        has(CAP.calendars) && c.kind !== 'parcel' && !c.cancelled && wall(c.start) && h('button.btn', { type: 'button', onclick: () => addResa(c, e) }, icon('plus', 16), h('span', t('Ajouter à l’agenda'))),
        c.kind === 'parcel' && c.url && h('a.btn', { href: c.url, target: '_blank', rel: 'noopener noreferrer', title: c.url }, icon('link', 16), h('span', t('Suivre le colis'))))));
}
async function addResa(c, e) {
  const route = ['flight', 'train', 'bus'].includes(c.kind) && c.from && c.to ? `${c.from} → ${c.to}` : '', from = e.from?.[0];
  const start = c.allDay ? wall(c.start) : instant(c.start), end = c.allDay ? wall(c.end) || start : c.end ? instant(c.end) : c.kind === 'food' ? new Date(start.getTime() + 2 * 3600e3) : null;
  const description = [c.ref && t('Réservation : {0}', c.ref), t('D’après un message de {0}, {1}.', from ? who(from) : t('(expéditeur inconnu)'), fullDate(e.receivedAt))].filter(Boolean).join('\n');
  try {
    const done = await makeEvent(moduleCtx(), start, { title: [resaTitle(c), route].filter(Boolean).join(' : '), allDay: !!c.allDay, end: end && !Number.isNaN(end.getTime()) ? end : null, place: c.where || '', description });
    if (!done) toast(t('Aucun calendrier sur le serveur'), { error: true });
  } catch (err) { fail(err); }
}
// Reçu à une sous-adresse (vous+boutique@…) : on la montre, avec de quoi ranger — ou jeter — ce qui y arrive.
function subNote(sub) {
  return h('p.msg-note.subaddr', icon('at', 14), h('span', t('Reçu à'), ' ', h('strong', { translate: 'no' }, h('bdi', sub.address))),
    rulesAvailable() && h('button.linkbtn', { type: 'button', onclick: () => editRule(settingsCtx(), subRule(sub.address, newId()), true) }, t('Ranger ce qui y arrive…')),
    h('button.linkbtn', { type: 'button', onclick: () => copyText(sub.address, t('Adresse copiée : {0}', sub.address)) }, t('Copier')));
}
// ----- pièces jointes : aperçu sur place, téléchargement groupé -----
export const canPreview = (a) => /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|text\/plain)$/.test(a.type || '');
export function viewAttachment(a) {
  const name = attName(a);
  const url = attUrl(a);
  dialog({ title: name, ok: null, cancel: t('Fermer'), wide: true, body: h('div.viewer',
    a.type.startsWith('image/') ? h('img.viewer-img', { src: url, alt: name }) : h('iframe.viewer-frame', { src: url, title: name }),
    h('div', h('a.btn', { href: attUrl(a, true), download: name }, icon('download', 16), t('Télécharger')))) });
}
async function downloadAll(atts) {
  for (const a of atts) {
    const name = attName(a);
    const link = h('a', { href: attUrl(a, true), download: name, hidden: true });
    document.body.append(link); link.click(); link.remove();
    await new Promise((r) => setTimeout(r, 450));
  }
}
// ----- invitation de calendrier reçue par courriel -----
// On y répond sur place : l'organisateur reçoit la réponse comme de n'importe quel agenda. Ce qu'on a répondu se garde dans un
// mot-clé du message.
const RSVP = 'harfang-rsvp-';
const answered = (e) => ['accepted', 'tentative', 'declined'].find((k) => e.keywords[RSVP + k]) || '';
function inviteCard(att, e) {
  const box = h('div.invite', icon('calendar', 20), h('span.muted', t('Lecture de l’invitation…')));
  blobText(att.blobId).then((text) => {
    const ev = parseIcs(text), inv = inviteOf(text);
    if (!ev) return box.remove();
    const day = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const time = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' });
    const lastDay = new Date(ev.endDate);
    if (ev.allDay) lastDay.setDate(lastDay.getDate() - 1);
    const sameDay = day.format(ev.startDate) === day.format(lastDay);
    const when = ev.allDay ? (sameDay ? day.format(ev.startDate) : `${day.format(ev.startDate)} – ${day.format(lastDay)}`)
      : `${day.format(ev.startDate)}, ${time.format(ev.startDate)} – ${sameDay ? time.format(ev.endDate) : `${day.format(ev.endDate)}, ${time.format(ev.endDate)}`}`;
    const cancelled = ev.method === 'CANCEL', reply = ['REPLY', 'COUNTER', 'REFRESH'].includes(ev.method);
    const who1 = inv.attendees[0], told = { ACCEPTED: t('{0} a accepté l’invitation.', who(who1)), DECLINED: t('{0} a décliné l’invitation.', who(who1)), TENTATIVE: t('{0} viendra peut-être.', who(who1)), DELEGATED: t('{0} a confié l’invitation à quelqu’un d’autre.', who(who1)) };
    const acts = h('div.invite-acts', { role: 'group', 'aria-label': t('Répondre à l’invitation') });
    const paint = () => {
      const now = answered(e), answer = (k, ic, label) => h('button.btn', { type: 'button', 'data-k': k, 'aria-pressed': String(now === k), class: now === k ? 'primary' : '', onclick: () => respond(k) }, icon(ic, 16), h('span', label));
      const mine = S.identities.some((i) => i.email?.toLowerCase() === inv.organizer?.email.toLowerCase()), asked = ev.method === 'REQUEST' && !!inv.organizer?.email && !mine && S.session.canSubmit;
      acts.replaceChildren(...[
        ...(asked ? [answer('accepted', 'check', t('Accepter')), answer('tentative', 'info', t('Peut-être')), answer('declined', 'x', t('Refuser'))] : []),
        // … ou l'ajouter sans répondre.
        kept && !reply && !cancelled && !['accepted', 'tentative'].includes(now) && h('span.muted', t('Dans votre agenda')),
        has(CAP.calendars) && !kept && !reply && !cancelled && (late || !['accepted', 'tentative'].includes(now)) && h('button.btn', { type: 'button', class: asked && !late ? '' : 'primary', onclick: (c) => add(c.currentTarget) }, icon(late ? 'refresh' : 'plus', 16), h('span', late ? t('Mettre à jour l’agenda') : t('Ajouter à l’agenda'))),
        has(CAP.calendars) && cancelled && h('button.btn', { type: 'button', onclick: (c) => drop(c.currentTarget) }, icon('trash', 16), h('span', t('Retirer de l’agenda'))),
      ].filter(Boolean));
      note.textContent = { accepted: t('Vous avez accepté.'), tentative: t('Vous avez répondu « peut-être ».'), declined: t('Vous avez décliné.') }[now] || '';
    };
    const note = h('span.muted.invite-said', { role: 'status' });
    // L'agenda a-t-il une version dépassée de cette invitation ?
    let late = false, kept = false;
    if (has(CAP.calendars) && !reply && !cancelled && ev.uid) findEvent(calCtx(), ev.uid).then((there) => { if (there) { late = !!inviteChange(ev, there); kept = !late; paint(); } }).catch(() => {});
    const respond = async (k) => {
      if (answered(e) === k) return;
      for (const b of acts.children) b.disabled = true;
      note.textContent = t('Envoi de la réponse…');
      try {
        await sendAnswer(e, inv, text, k);
        toast(t('Réponse envoyée à {0}', inv.organizer.name || inv.organizer.email));
        if (has(CAP.calendars)) await (k === 'declined' ? dropInvite(calCtx(), inv.uid, ev) : keepInvite(ev, att, text)).then(() => { late = false; kept = k !== 'declined'; }).catch((err) => { if (!err.auth) toast(t('Réponse envoyée, mais l’agenda n’a pas pu être mis à jour : {0}', t(err.message)), { error: true }); });
      } catch (err) { fail(err); }
      paint();
    };
    const add = async (btn) => {
      btn.disabled = true;
      try {
        const how = await keepInvite(ev, att, text);
        late = false; kept = true;
        btn.replaceWith(h('span.muted', how === 'changed' ? t('Agenda mis à jour') : t('Ajouté à votre agenda')));
        toast(how === 'part' ? t('Seule la première date a pu être ajoutée : ce serveur d’agenda ne prend pas cette répétition.') : how === 'changed' ? t('Agenda mis à jour') : t('Événement enregistré'), { timeout: how === 'part' ? 12000 : 6000 });
      } catch (err) { btn.disabled = false; fail(err); }
    };
    const drop = async (btn) => {
      btn.disabled = true;
      try { const gone = await dropInvite(calCtx(), inv.uid, ev); btn.replaceWith(h('span.muted', gone === 'date' ? t('Cette date est retirée de votre agenda.') : gone ? t('Retiré de votre agenda') : t('Cet événement n’est pas dans votre agenda.'))); } catch (err) { btn.disabled = false; fail(err); }
    };
    paint();
    // Une réponse à une de nos invitations se note toute seule dans l'agenda.
    if (ev.method === 'REPLY') noteAnswer(calCtx(), inv, e.from?.[0], ev.startDate).then((ok) => { if (ok) note.textContent = t('Noté dans votre agenda.'); }).catch(() => {});
    const join = cancelled || reply ? null : meetingOf({ locations: { l: { name: ev.location } }, description: ev.description, virtualLocations: ev.online ? { v: { uri: ev.online } } : null });
    if (join) acts.after(joinButton(join, 'btn'));
    box.replaceChildren(icon('calendar', 22), h('div.invite-main',
      h('strong', cancelled ? t('Annulé : {0}', ev.title) : ev.title || t('(sans titre)')), reply && h('span', (ev.method === 'COUNTER' ? t('{0} propose un autre moment.', who(who1)) : told[who1?.status]) || t('Réponse à une invitation')), h('span', when),
      ev.repeats && h('span.muted', t('Se répète : {0}', describeRule(ev.rule))),
      ev.location && h('span.muted', ev.location), ev.organizer && !reply && h('span.muted', t('Organisé par {0}', organizerOf(ev.organizer, e))), note), acts);
  }).catch(() => box.remove());
  return box;
}
// L'organisateur, à qui ira la réponse : son adresse se lit, si ce n'est pas celle de l'expéditeur.
const organizerOf = (o, e) => (!o.name ? o.email : o.email.toLowerCase() === e.from?.[0]?.email?.toLowerCase() ? o.name : `${o.name} <${o.email}>`);
async function sendAnswer(e, inv, text, k) {
  const run = bind(), acc = S.acc, lists = new Set([...(e.to || []), ...(e.cc || [])].map((a) => a.email?.toLowerCase())), ids = S.identities;
  // On répond de l'adresse invitée ; à défaut, de celle qui a reçu le message.
  const mine = ids.find((i) => inv.attendees.some((a) => a.email === i.email?.toLowerCase())) || ids.find((i) => lists.has(i.email?.toLowerCase())) || ids[0];
  if (!mine?.id) throw new Error('Aucune identité d’envoi n’existe sur le serveur pour ce compte.');
  const me = { name: mine.name || '', email: mine.email }, name = me.name || me.email;
  const said = { accepted: [t('Accepté'), t('{0} a accepté l’invitation.', name)], tentative: [t('Peut-être'), t('{0} viendra peut-être.', name)], declined: [t('Refusé'), t('{0} a décliné l’invitation.', name)] }[k];
  const raw = replyMime({ from: me, to: inv.organizer, subject: `${said[0]} : ${inv.title || e.subject || t('(sans titre)')}`, text: said[1] + '\r\n', ics: replyIcs(text, { ...me, answer: k }), inReplyTo: e.messageId || [] });
  await sendRaw({ run, accountId: acc, role, identityId: mine.id, raw, name: 'reponse.eml' });
  for (const x of ['accepted', 'tentative', 'declined']) if (x === k) e.keywords[RSVP + x] = true; else delete e.keywords[RSVP + x];
  if (!S.noKeywords) setEmails(run, acc, { update: { [e.id]: Object.fromEntries(['accepted', 'tentative', 'declined'].map((x) => ['keywords/' + RSVP + x, x === k ? true : null])) } }).catch(() => {});
}
// Met l'invitation dans l'agenda, ou l'y met à jour. Rend « new », « part » (la première date seulement), « changed » ou « same ».
async function keepInvite(ev, att, text) {
  const there = ev.uid ? await findEvent(calCtx(), ev.uid) : null;
  if (there) {
    const change = inviteChange(ev, there);
    if (!change) return 'same';
    await applyInvite(calCtx(), there, change);
    return 'changed';
  }
  const c = await jmap([['Calendar/get', { accountId: homeAcc(), ids: null }, 'c']], [CAP.calendars]), free = c.c.list.filter(writable), cal = free.find((x) => x.isDefault) || free[0];
  if (!cal) throw new Error('Aucun calendrier sur le serveur');
  try { return (await addInvite(cal, ev, att, text)) ? 'new' : 'part'; } catch (err) { if (/existe déjà/.test(err.message)) return 'same'; throw err; }
}
// L'agenda de la personne, pour ce qui s'y note depuis un message (même lu dans une boîte partagée).
const calCtx = () => ({ accountId: homeAcc, imap: () => S.session.backend === 'imap', identities: () => S.identities, role });
// Range l'invitation dans l'agenda, répétitions comprises. Un serveur JMAP qui sait lire le fichier le fait mieux que nous ;
// sinon, on lui décrit la répétition, dans l'une ou l'autre forme de la norme. Rend faux si seule la première date a été prise.
const KEPT = ['@type', 'uid', 'sequence', 'title', 'description', 'descriptionContentType', 'start', 'timeZone', 'duration', 'showWithoutTime', 'locations', 'virtualLocations', 'links', 'recurrenceRules', 'recurrenceRule', 'recurrenceOverrides', 'excludedRecurrenceRules', 'timeZones'];
async function addInvite(cal, ev, att, text) {
  const calendarIds = { [cal.id]: true };
  const base = { '@type': 'Event', calendarIds, ...(ev.uid ? { uid: ev.uid } : {}), ...(ev.sequence ? { sequence: ev.sequence } : {}), title: ev.title || t('(sans titre)'),
    start: ev.start, timeZone: ev.timeZone, showWithoutTime: ev.allDay, duration: ev.duration, description: ev.description,
    ...(ev.location ? { locations: { l1: { '@type': 'Location', name: ev.location } } } : {}) };
  const tries = [];
  if (S.session.backend === 'imap') tries.push({ ...base, icalendar: text });
  else {
    if (has(CAP.calParse)) {
      const r = await jmap([['CalendarEvent/parse', { accountId: S.acc, blobIds: [att.blobId] }, 'p']], [CAP.calendars, CAP.calParse]).catch(() => null);
      const got = [].concat(r?.p?.parsed?.[att.blobId] || [])[0];
      if (got?.start) tries.push({ ...Object.fromEntries(KEPT.filter((k) => got[k] != null).map((k) => [k, got[k]])), calendarIds });
    }
    if (ev.rule) {
      const over = ev.excluded.length ? { recurrenceOverrides: Object.fromEntries(ev.excluded.map((x) => [x, { excluded: true }])) } : {};
      tries.push({ ...base, recurrenceRules: [ev.rule], ...over }, { ...base, recurrenceRule: ev.rule, ...over });
    }
    tries.push(base);
  }
  for (const one of tries) {
    try {
      await jmap([['CalendarEvent/set', { accountId: homeAcc(), create: { n: one } }, 's']], [CAP.calendars]);
      return !ev.repeats || one !== base;
    } catch (e) { if (one === tries.at(-1) || !(e.jmap || e.type)) throw e; }
  }
  return false;
}
// Un message déjà envoyé : le rappel s'y note après coup.
async function nudgeSent(e, ms) {
  const patch = ms ? laterOn(e, ms) : unnudged(e);
  if (!Object.keys(patch).length) return;
  try {
    await setEmails(bind(), S.acc, { update: { [e.id]: patch } });
    for (const [k, v] of Object.entries(patch)) if (v) e.keywords[k.slice(9)] = true; else delete e.keywords[k.slice(9)];
    nudgeSoon(); syncSoon();
    toast(ms ? nudgeLabel(ms) : t('Ce message ne sera plus rappelé.'));
  } catch (err) { fail(err); }
}
// ----- désabonnement d'une liste de diffusion -----
// Rend vrai si la démarche est lancée. « before » : avant d'ouvrir une rédaction (fermer la fenêtre d'où l'on vient).
export async function unsubscribe(e, before = () => {}) {
  const urls = e[UNSUB] || [];
  const web = urls.find((u) => /^https:/i.test(u)), mail = urls.find((u) => /^mailto:/i.test(u));
  const name = who(e.from?.[0]);
  if (web) {
    if (!(await confirmDialog(t('Se désabonner de {0} ?', name), t('La page de désabonnement de l’expéditeur s’ouvrira dans un nouvel onglet.'), t('Ouvrir la page'), false))) return false;
    window.open(web, '_blank', 'noopener,noreferrer');
    return true;
  } else if (mail) {
    const m = parseMailto(mail);
    if (!(await confirmDialog(t('Se désabonner de {0} ?', name), t('Un message de désabonnement sera préparé ; il vous restera à l’envoyer.'), t('Préparer le message'), false))) return false;
    before();
    composer.open({ mode: 'new', ...m, subject: m.subject || 'unsubscribe' });
    return true;
  }
  return false;
}
// Action sur un seul message d'une conversation ouverte.
async function moveOne(e, destId) {
  if (!S.thread) return;
  if (S.thread.emails.length <= 1 && rowById(S.thread.row.id)) return moveRows([S.thread.row], destId);
  try {
    await bind({ spare: true })([['Email/set', { accountId: S.acc, update: { [e.id]: { mailboxIds: { [destId]: true }, ...junkPatch(e, destId) } } }, 's']]);
    afterOne(e);
    toast(t('Déplacé vers « {0} »', boxName(S.boxes.get(destId))));
  } catch (err) { fail(err); }
}
async function deleteOne(e) {
  const trash = role('trash');
  if (!S.thread) return;
  if (S.thread.emails.length <= 1 && rowById(S.thread.row.id)) return deleteRows([S.thread.row]);
  if (trash && !e.mailboxIds[trash.id]) return moveOne(e, trash.id);
  if (!(await confirmDialog(t('Supprimer définitivement ?'), t('Cette action est irréversible.'), t('Supprimer')))) return;
  try { await jmap([['Email/set', { accountId: S.acc, destroy: [e.id] }, 's']], [], { spare: true }); afterOne(e); } catch (err) { fail(err); }
}
function afterOne(e) {
  if (!S.thread) return sync();
  S.thread.emails = S.thread.emails.filter((x) => x.id !== e.id);
  if (S.thread.emails.length) { S.thread.expanded.add(newest(shownOf(S.thread.emails)).id); renderThread(); } else closeReader();
  sync();
}
