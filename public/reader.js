// Volet de lecture : ouverture d'une conversation, affichage des messages, actions sur un message.
import { CATS, FULL_PROPS, LOGO, S, UNSUB, afterSelect, boxName, catColor, catKw, catMenu, catName, compose, composer, deleteRows, els, fail, isDark, isJunk, junkPatch, moveMenu, moveRows, remember, renderRows, role, rowById, setKeyword, settingsCtx, sync, targets, toggleRead, unique } from './app.js';
import { describeRule, parseIcs } from './calendar.js';
import { parseMailto } from './compose.js';
import { CAP, bind, blobText, blobUrl, has, jmap, ref } from './jmap.js';
import { attName, bodyOf, mailFrame } from './mailview.js';
import { flowedOf, tidyName, unflow } from './parts.js';
import { addSender, isBlocked, isSafe, newId, rulesAvailable } from './rules.js';
import { editRule } from './settings.js';
import { avatar, confirmDialog, dialog, fmtSize, fullDate, h, ibtn, icon, keepFocus, locale, menu, prefs, shortDate, t, toast, who } from './ui.js';

// ---------- lecture ----------
// Les images externes de ce message peuvent-elles être chargées ? Aussi pour le citer dans une réponse.
export const imagesAllowed = (e) => prefs.images === 'always' || S.imagesOk.has(e.id) || isSafe(e.from?.[0]?.email);
export async function openRow(row) {
  if (!S.started || (composer.isOpen() && !(await composer.close()))) return;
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
export const newest = (emails) => (prefs.convOrder === 'oldest' ? emails[emails.length - 1] : emails[0]);
const LONG = 100; // conversation plus longue que ce que le serveur rend d'un coup : ses messages les plus récents
async function fetchThread(row) {
  let only = prefs.threads === 'on' ? null : [row.id];
  const run = (properties) => {
    const body = { properties, fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 };
    return !only ? jmap([
      ['Thread/get', { accountId: S.acc, ids: [row.email.threadId] }, 't'],
      ['Email/get', { accountId: S.acc, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), ...body }, 'e'],
    ]) : jmap([['Email/get', { accountId: S.acc, ids: only, ...body }, 'e']]);
  };
  // L'en-tête de désabonnement est un plus : si le serveur le refuse, on lit le message sans lui.
  const read = async () => {
    try { return await run(S.headersOk ? [...FULL_PROPS, UNSUB] : FULL_PROPS); }
    catch (err) { if (!S.headersOk || err.auth || err.type === 'requestTooLarge') throw err; S.headersOk = false; return run(FULL_PROPS); }
  };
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
  if (!r.e.list.length && prefs.threads === 'on') r = await jmap([['Email/get', { accountId: S.acc, ids: [row.id], properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: 3000000 }, 'e']]);
  let emails = r.e.list.filter((e) => !e.keywords.$draft && (inTrash || !trash || !e.mailboxIds[trash.id] || e.id === row.id));
  if (!emails.length) emails = r.e.list;
  if (!emails.length) throw new Error('Message introuvable');
  emails = unique(emails, row.email);
  await joinLines(emails);
  emails.sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1) * (prefs.convOrder === 'oldest' ? -1 : 1));
  for (const e of emails) { remember(e.from); remember(e.to); remember(e.cc); }
  return emails;
}
// Un texte « coulant » (format=flowed) arrive coupé en lignes courtes : on les recolle. Il faut l'en-tête de la partie,
// qu'on ne demande que pour un texte simple dont des lignes finissent par un espace. (En mode IMAP, c'est déjà fait.)
async function joinLines(emails) {
  if (S.session.backend === 'imap') return;
  const plain = (e) => ((e.htmlBody?.length ? e.htmlBody : e.textBody) || []).filter((p) => p.type === 'text/plain' && / \r?\n/.test(e.bodyValues?.[p.partId]?.value || ''));
  const soft = emails.filter((e) => plain(e).length);
  if (!soft.length) return;
  try {
    const r = await jmap([['Email/get', { accountId: S.acc, ids: soft.map((e) => e.id), properties: ['textBody'], bodyProperties: ['partId', 'header:Content-Type'] }, 'f']]);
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
export function renderThread() {
  const { emails, row } = S.thread;
  const scroller = els.reader.querySelector('.rd-scroll');
  const top = scroller?.dataset.row === row.id ? scroller.scrollTop : 0;
  const next = h('div.rd-scroll', { 'data-row': row.id }, emails.map(msgCard));
  keepFocus(els.reader, () => els.reader.replaceChildren(threadHead(), next));
  next.scrollTop = top;
}
function threadHead() {
  const { emails } = S.thread;
  const flagged = emails.some((e) => e.keywords.$flagged);
  return h('div.rd-head',
    ibtn('back', t('Retour à la liste'), closeReader, { class: 'only-mobile' }),
    h('h2', { title: newest(emails).subject || null }, newest(emails).subject || t('(sans objet)')),
    CATS.filter(([key]) => emails.some((m) => m.keywords[catKw(key)])).map(([key]) => h('span.cat', { style: `--c:${catColor(key)}` }, catName(key))),
    emails.length > 1 && h('span.pill', { title: t('{0} messages dans la conversation', emails.length) }, String(emails.length)),
    ibtn('flag', flagged ? t('Retirer l’indicateur') : t('Ajouter un indicateur'), () => setKeyword(flagged ? emails : [emails[0]], '$flagged', !flagged), { class: flagged ? 'flagged' : '', 'data-f': 'rd-flag', 'aria-pressed': String(flagged) }));
}
// Un indicateur ou une catégorie ne change que l'en-tête : les messages, eux, ne sont pas rechargés, et la
// position de lecture ne bouge pas.
export function renderThreadHead() {
  const old = els.reader.querySelector('.rd-head');
  if (!old || !S.thread) return renderThread();
  keepFocus(els.reader, () => old.replaceWith(threadHead()));
}
const LISTS = (e) => [[t('À :'), e.to], [t('Cc :'), e.cc], [t('Cci :'), e.bcc]].filter(([, l]) => l?.length);
const recipients = (e) => LISTS(e).map(([label, l]) => `${label} ${l.map(who).join(', ')}`).join(' · ');
// À l'écran, une longue liste se déplie : sinon le message commencerait trois pages plus bas.
const FEW = 5;
function recipientList(e) {
  return LISTS(e).flatMap(([label, l], i) => {
    const names = h('span', `${label} ${(l.length > FEW + 1 ? l.slice(0, FEW) : l).map(who).join(', ')}`), rest = l.length - FEW;
    return [i > 0 && ' · ', names, l.length > FEW + 1 && ' ', l.length > FEW + 1 && h('button.linkbtn.more-names', { type: 'button', title: t('Afficher tous les destinataires'),
      onclick: (ev) => { names.textContent = `${label} ${l.map((a) => (a.name ? `${who(a)} <${a.email}>` : a.email)).join(', ')}`; ev.currentTarget.remove(); } }, t('et {0} autres', rest))];
  });
}
function msgCard(e) {
  const multi = S.thread.emails.length > 1;
  const open = S.thread.expanded.has(e.id);
  const from = e.from?.[0];
  const toggle = (ev) => {
    if (!multi || ev.target.closest('button, a')) return;
    if (open) S.thread.expanded.delete(e.id); else S.thread.expanded.add(e.id);
    redraw();
  };
  // Seul ce message est redessiné : les autres gardent leur contenu et leur place.
  const redraw = () => { if (card.isConnected && S.thread) card.replaceWith(msgCard(e)); else renderThread(); };
  const head = h('header.msg-head', { onclick: toggle, class: multi ? 'is-toggle' : '' },
    avatar(from, 'lg'),
    h('div.msg-who',
      h('div.msg-from', h('strong', h('bdi', who(from) || t('(expéditeur inconnu)'))), open && from?.name && h('span.muted', who(from) === from.email && from.name !== from.email ? t('se présente comme « {0} »', from.name) : `<${from.email}>`)),
      open ? h('div.msg-to', recipientList(e), e[UNSUB]?.length > 0 && h('button.linkbtn.unsub', { type: 'button', onclick: () => unsubscribe(e) }, t('Se désabonner')))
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
  const showImages = imagesAllowed(e);
  if (body.hasRemote && !showImages) {
    card.append(h('div.banner', icon('image', 16), h('span', t('Les images externes sont bloquées pour protéger votre vie privée.')),
      h('button.linkbtn', { type: 'button', onclick: () => { S.imagesOk.add(e.id); redraw(); } }, t('Afficher les images'))));
  }
  if (isJunk(e) && role('inbox')) {
    card.append(h('div.banner.is-junk', icon('junk', 16), h('span', t('Ce message est dans le courrier indésirable.')),
      h('button.linkbtn', { type: 'button', onclick: () => moveOne(e, role('inbox').id) }, t('Ce n’est pas un indésirable'))));
  }
  const ics = (e.attachments || []).find((a) => a.type === 'text/calendar' || /\.ics$/i.test(a.name || ''));
  if (ics) card.append(inviteCard(ics));
  card.append(mailFrame(body, { showImages, dark: isDark(), foldQuotes: prefs.quotes === 'fold', height: S.frames.get(e.id), onHeight: (px) => { if (S.frames.size > 400) S.frames.clear(); S.frames.set(e.id, px); },
    onMailto: (href) => composer.open({ mode: 'new', ...parseMailto(href) }) }));
  const atts = (e.attachments || []).filter((a) => !body.used.has(a.blobId));
  if (atts.length) {
    card.append(h('div.atts', { 'aria-label': t('Pièces jointes') }, atts.map((a) => {
      const name = attName(a);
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
    { label: t('Imprimer'), icon: 'print', fn: () => printMessage(e, card) },
    e.blobId && { label: t('Télécharger le message (.eml)'), icon: 'download', fn: () => { h('a', { href: blobUrl(e.blobId, (tidyName(e.subject) || 'message').slice(0, 80) + '.eml', 'message/rfc822', true), download: '' }).click(); } },
  ]);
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
  const name = attName(a);
  const url = blobUrl(a.blobId, name, a.type);
  dialog({ title: name, ok: null, cancel: t('Fermer'), wide: true, body: h('div.viewer',
    a.type.startsWith('image/') ? h('img.viewer-img', { src: url, alt: name }) : h('iframe.viewer-frame', { src: url, title: name }),
    h('div', h('a.btn', { href: blobUrl(a.blobId, name, a.type, true), download: name }, icon('download', 16), t('Télécharger')))) });
}
async function downloadAll(atts) {
  for (const a of atts) {
    const name = attName(a);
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
    const lastDay = new Date(ev.endDate);
    if (ev.allDay) lastDay.setDate(lastDay.getDate() - 1);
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
        const whole = await addInvite(cal, ev, att, text);
        add.replaceWith(h('span.muted', t('Ajouté à votre agenda')));
        toast(whole ? t('Événement enregistré') : t('Seule la première date a pu être ajoutée : ce serveur d’agenda ne prend pas cette répétition.'), { timeout: whole ? 6000 : 12000 });
      } catch (err) { add.disabled = false; fail(err); }
    } }, icon('plus', 16), h('span', t('Ajouter à l’agenda')));
    box.replaceChildren(icon('calendar', 22), h('div.invite-main',
      h('strong', cancelled ? t('Annulé : {0}', ev.title) : ev.title || t('(sans titre)')), h('span', when),
      ev.repeats && h('span.muted', t('Se répète : {0}', describeRule(ev.rule))),
      ev.location && h('span.muted', ev.location), ev.organizer && h('span.muted', t('Organisé par {0}', ev.organizer.name || ev.organizer.email))), ...(add ? [add] : []));
  }).catch(() => box.remove());
  return box;
}
// Range l'invitation dans l'agenda, répétitions comprises. Un serveur JMAP qui sait lire le fichier le fait mieux que nous ;
// sinon, on lui décrit la répétition, dans l'une ou l'autre forme de la norme. Rend faux si seule la première date a été prise.
const KEPT = ['@type', 'uid', 'title', 'description', 'descriptionContentType', 'start', 'timeZone', 'duration', 'showWithoutTime', 'locations', 'virtualLocations', 'links', 'recurrenceRules', 'recurrenceRule', 'recurrenceOverrides', 'excludedRecurrenceRules', 'timeZones'];
async function addInvite(cal, ev, att, text) {
  const calendarIds = { [cal.id]: true };
  const base = { '@type': 'Event', calendarIds, ...(ev.uid ? { uid: ev.uid } : {}), title: ev.title || t('(sans titre)'),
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
      await jmap([['CalendarEvent/set', { accountId: S.acc, create: { n: one } }, 's']], [CAP.calendars]);
      return !ev.repeats || one !== base;
    } catch (e) { if (one === tries.at(-1) || !(e.jmap || e.type)) throw e; }
  }
  return false;
}
// ----- désabonnement d'une liste de diffusion -----
async function unsubscribe(e) {
  const urls = e[UNSUB] || [];
  const web = urls.find((u) => /^https:/i.test(u)), mail = urls.find((u) => /^mailto:/i.test(u));
  const name = who(e.from?.[0]);
  if (web) {
    if (await confirmDialog(t('Se désabonner de {0} ?', name), t('La page de désabonnement de l’expéditeur s’ouvrira dans un nouvel onglet.'), t('Ouvrir la page'), false)) window.open(web, '_blank', 'noopener,noreferrer');
  } else if (mail) {
    const m = parseMailto(mail);
    if (await confirmDialog(t('Se désabonner de {0} ?', name), t('Un message de désabonnement sera préparé ; il vous restera à l’envoyer.'), t('Préparer le message'), false))
      composer.open({ mode: 'new', ...m, subject: m.subject || 'unsubscribe' });
  }
}
// Action sur un seul message d'une conversation ouverte.
async function moveOne(e, destId) {
  if (!S.thread) return;
  if (S.thread.emails.length <= 1 && rowById(S.thread.row.id)) return moveRows([S.thread.row], destId);
  try {
    await bind()([['Email/set', { accountId: S.acc, update: { [e.id]: { mailboxIds: { [destId]: true }, ...junkPatch(e, destId) } } }, 's']]);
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
  try { await jmap([['Email/set', { accountId: S.acc, destroy: [e.id] }, 's']]); afterOne(e); } catch (err) { fail(err); }
}
function afterOne(e) {
  if (!S.thread) return sync();
  S.thread.emails = S.thread.emails.filter((x) => x.id !== e.id);
  if (S.thread.emails.length) { S.thread.expanded.add(newest(S.thread.emails).id); renderThread(); } else closeReader();
  sync();
}
