// Report d'un message : il quitte la boîte de réception et y revient à l'heure choisie.
import { BACK, S, dropRows, fail, loadBoxes, refreshBoxes, role, scope, sync, syncSoon } from './app.js';
import { bind, ref, setEmails } from './jmap.js';
import { netDown } from './net.js';
import { dialog, fullDate, h, lang, menu, prefs, savePrefs, t, toast, undoLabel } from './ui.js';

// ---------- report d'un message ----------
// Le message quitte la boîte de réception pour un dossier « Reportés », avec l'heure de son retour notée
// dans un mot-clé. Il revient à l'heure dite si Harfang est ouvert ou si le compte est « à l'écoute » ;
// sinon, à la prochaine ouverture. Un second mot-clé le garde alors en tête de la boîte de réception, jusqu'à ce qu'on le
// classe : sa date, elle, n'a pas changé, et il se perdrait sinon parmi les messages de son âge.
const SNOOZE = 'harfang-snooze-';
// Celui qu'on a noté, même s'il a été renommé ; sinon reconnu à son nom, de préférence au premier niveau (certains
// serveurs rangent tout sous la boîte de réception), et noté.
const note = (box) => { if (box && prefs.snoozeBox !== box.id) { prefs.snoozeBox = box.id; savePrefs(); } return box; };
export const snoozeBox = () => {
  const noted = S.boxes.get(prefs.snoozeBox);
  if (noted && !noted.role) return noted;
  const all = [...S.boxes.values()].filter((b) => !b.role && /^(reportés|snoozed)$/i.test(b.name)), box = all.find((b) => !b.parentId) || all[0];
  return note(box);
};
// De quoi retirer d'un message toute trace de report.
export const unsnoozed = (m) => Object.fromEntries(Object.keys(m.keywords || {}).filter((k) => k === BACK || k.startsWith(SNOOZE)).map((k) => ['keywords/' + k, null]));
export const snoozedUntil = (e) => { const k = Object.keys(e.keywords || {}).find((x) => x.startsWith(SNOOZE)); return k ? Number(k.slice(SNOOZE.length)) * 1000 : 0; };
async function snoozeRows(rows, date) {
  if (!rows.length) return;
  if (!(date > Date.now())) return toast(t('Choisissez un moment à venir.'), { error: true });
  const run = bind({ spare: true }), acc = S.acc, gen = S.gen;
  let restore = null;
  try {
    let box = snoozeBox();
    if (!box) {
      const made = await run([['Mailbox/set', { accountId: acc, create: { n: { name: lang() === 'fr' ? 'Reportés' : 'Snoozed', parentId: null } } }, 's']]);
      await loadBoxes();
      if (gen !== S.gen) return;
      box = note(S.boxes.get(made.s.created?.n?.id)) || snoozeBox();
      if (!box) throw new Error('Le dossier des messages reportés n’a pas pu être créé');
    }
    const kw = SNOOZE + Math.floor(date.getTime() / 1000);
    const emails = rows.flatMap(scope);
    restore = dropRows(rows);
    await setEmails(run, acc, { update: Object.fromEntries(emails.map((m) => [m.id, { mailboxIds: { [box.id]: true }, ...unsnoozed(m), ['keywords/' + kw]: true }])) });
    refreshBoxes();
    const back = Object.fromEntries(emails.map((m) => [m.id, { mailboxIds: { ...m.mailboxIds }, ['keywords/' + kw]: null, ...Object.fromEntries(Object.keys(unsnoozed(m)).map((k) => [k, true])) }]));
    toast(t('Reporté : de retour {0}', fullDate(date.toISOString())), { action: { label: undoLabel(), fn: async () => { try { await setEmails(run, acc, { update: back }); if (gen === S.gen && netDown()) restore(); } catch (e) { fail(e); } if (gen === S.gen) sync(); } } });
  } catch (e) { fail(e); if (gen === S.gen) { restore?.(); sync(); } }
}
export function snoozeMenu(anchor, rows) {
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
export async function wakeSnoozed() {
  const box = snoozeBox(), inbox = role('inbox');
  if (!box || !inbox || !box.totalEmails || Date.now() - wokeAt < 45000) return;
  wokeAt = Date.now();
  const run = bind(), acc = S.acc;
  try {
    const r = await run([['Email/query', { accountId: acc, filter: { inMailbox: box.id }, limit: 200 }, 'q'], ['Email/get', { accountId: acc, '#ids': ref('q', 'Email/query', '/ids'), properties: ['keywords', 'subject'] }, 'e']]);
    const due = r.e.list.filter((e) => { const u = snoozedUntil(e); return u && u <= Date.now(); });
    if (!due.length) return;
    await run([['Email/set', { accountId: acc, update: Object.fromEntries(due.map((e) => [e.id, { mailboxIds: { [inbox.id]: true }, 'keywords/$seen': null, ['keywords/' + BACK]: true }])) }, 's']]);
    toast(due.length > 1 ? t('{0} messages reportés sont de retour dans la boîte de réception', due.length) : t('De retour : {0}', due[0].subject || t('(sans objet)')), { timeout: 10000 });
    syncSoon();
  } catch { /* on réessaiera à la prochaine actualisation */ }
}

