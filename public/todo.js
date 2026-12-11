// « À faire » dans la page : le menu, l'étiquette d'une ligne, le bandeau, le rappel, et ce que l'agenda en montre (voir afaire.js).
import { S, dropRows, fail, openById, renderNav, renderRows, role, scope, showTodos, sync } from './app.js';
import { otherAccounts, reachAccount } from './agendas.js';
import { TODO, dueGroup, dueNow, dueOf, isTodo, readTodos, todoDone, todoSaid, todoSet, todoTold, wallNow, withWords } from './afaire.js';
import { addDays, dayOf, ymd } from './caltime.js';
import { bind, setEmails } from './jmap.js';
import { L } from './local.js';
import { notice } from './notice.js';
import { showHere } from './push.js';
import { renderThreadHead } from './reader.js';
import { reminded } from './reminders.js';
import { dialog, h, ibtn, icon, lang, locale, menu, prefs, savePrefs, t, toast, undoLabel } from './ui.js';

// Un serveur qui ne garde pas les mots-clés ne saurait pas s'en souvenir.
export const todoable = () => !S.noKeywords;
const here = () => wallNow('');
const fmt = (o) => new Intl.DateTimeFormat(locale(), o);
const asDate = (due) => { const [y, m, d, hh = 0, mm = 0] = due.split(/[-T:]/).map(Number); return new Date(y, m - 1, d, hh, mm); };
// « Aujourd'hui », « Demain, 14 h 30 », « ven. 4 déc. »
export function dueLabel(due) {
  if (!due) return t('À faire');
  const d = asDate(due), gap = Math.round((dayOf(d) - dayOf(new Date())) / 86400e3);
  const day = gap === 0 ? t('Aujourd’hui') : gap === 1 ? t('Demain') : gap === -1 ? t('Hier') : fmt({ weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }).format(d);
  return due.length > 10 ? `${day}, ${fmt({ hour: '2-digit', minute: '2-digit' }).format(d)}` : day;
}
export const groupName = (due) => ({ late: t('En retard'), today: t('Aujourd’hui'), tomorrow: t('Demain'), week: t('Cette semaine'), later: t('Plus tard'), none: t('Sans échéance') })[dueGroup(due, here())];
// Le message d'une conversation qui est à faire : le plus pressé.
export const todoIn = (list) => list.filter(isTodo).sort((a, b) => (dueOf(a) || '9999') < (dueOf(b) || '9999') ? -1 : 1)[0] || null;
export function dueTag(e) {
  const due = dueOf(e), kind = dueGroup(due, here());
  return h('span.cat.due', { class: 'is-' + kind, title: due ? t('À faire : {0}', dueLabel(due)) : t('À faire') }, icon('todo', 12), dueLabel(due));
}

// ---------- changer ----------
const keep = (list, words) => { const of = new Map(list.map((e) => [e.id, words(e)])), put = (m) => { if (of.has(m.id)) m.keywords = of.get(m.id); }; for (const r of S.rows) { r.members.forEach(put); put(r.email); } S.thread?.emails.forEach(put); };
function redraw() { renderRows(); if (S.thread && !S.sel.size) renderThreadHead(); }
// « make(message) » : la retouche. Ce qu'on fait se voit tout de suite, et s'annule.
async function change(emails, make, said) {
  const list = [...new Map(emails.map((e) => [e.id, e])).values()];
  if (!list.length || !S.started) return;
  const run = bind({ spare: true }), acc = S.acc, gen = S.gen, before = new Map(list.map((e) => [e.id, { ...e.keywords }])), go = Object.fromEntries(list.map((e) => [e.id, make(e)]));
  const back = Object.fromEntries(list.map((e) => { const was = before.get(e.id), now = withWords(was, go[e.id]); return [e.id, Object.fromEntries([...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => k === TODO || k.startsWith(TODO + '-')).map((k) => ['keywords/' + k, was[k] ? true : null]))]; }));
  keep(list, (e) => withWords(before.get(e.id), go[e.id]));
  // Dans la liste « À faire », ce qui est terminé s'en va.
  const gone = S.todo ? S.rows.filter((r) => !scope(r).some(isTodo)) : [], restore = gone.length ? dropRows(gone) : null;
  redraw();
  const undo = async () => { if (gen === S.gen) { keep(list, (e) => before.get(e.id)); restore?.(); redraw(); } try { await setEmails(run, acc, { update: back }); } catch (e) { fail(e); } if (gen === S.gen) { todoSoon(); sync(); } };
  try {
    await setEmails(run, acc, { update: go });
    if (gen === S.gen && Object.values(go).some((p) => p['keywords/' + TODO])) used(true);
    toast(said, { action: { label: undoLabel(), fn: undo } });
    if (gen === S.gen) checkTodos(true);
  } catch (e) { fail(e); if (gen === S.gen) { keep(list, (x) => before.get(x.id)); restore?.(); redraw(); sync(); } }
}
// Y en a-t-il dans ce compte ? Sinon, il n'y a rien à chercher.
const used = (on) => { if (!!prefs.todoOn !== on) { prefs.todoOn = on; savePrefs(); } };
export const finish = (emails) => { const list = emails.filter(isTodo); return change(list, todoDone, list.length > 1 ? t('{0} messages terminés', list.length) : t('Terminé')); };
// Pour aujourd'hui, et il est passé neuf heures : on vient de le dire, pas besoin de le rappeler aussitôt.
const plan = (emails, due) => change(emails, (e) => ({ ...todoSet(e, due), ...(dueNow(due, here()) ? todoSaid() : {}) }), due ? t('À faire : {0}', dueLabel(due)) : t('À faire, sans échéance'));
// « emails » : ceux à qui donner l'échéance ; « all » : tous ceux des conversations visées, pour « Terminé ».
export function todoMenu(anchor, emails, all = emails) {
  if (!emails.length) return;
  const now = new Date(), day = (n) => addDays(dayOf(now), n), dow = now.getDay(), friday = (5 - dow + 7) % 7, monday = ((8 - dow) % 7) || 7, say = (d) => fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  const on = (n) => () => plan(emails, ymd(day(n))), had = emails.length === 1 ? dueOf(emails[0]) : '';
  menu(anchor, [
    { title: t('À faire') },
    { label: `${t('Aujourd’hui')} — ${say(day(0))}`, fn: on(0) },
    { label: `${t('Demain')} — ${say(day(1))}`, fn: on(1) },
    friday > 1 && { label: `${t('Cette semaine')} — ${say(day(friday))}`, fn: on(friday) },
    monday > 1 && { label: `${t('Semaine prochaine')} — ${say(day(monday))}`, fn: on(monday) },
    { label: t('Sans échéance'), fn: () => plan(emails, '') },
    { label: t('Choisir la date…'), icon: 'calendar', fn: async () => {
      const date = h('input.field', { type: 'date', required: true, value: had.slice(0, 10) || ymd(day(1)) }), time = h('input.field', { type: 'time', value: had.slice(11) });
      if (await dialog({ title: t('À faire'), ok: t('Enregistrer'), body: h('div.form-grid', h('label.stack', h('span', t('Échéance')), date), h('label.stack', h('span', t('Heure (facultative)')), time)) }) && date.value) plan(emails, date.value + (time.value ? 'T' + time.value.slice(0, 5) : ''));
    } },
    ...(all.some(isTodo) ? ['-', { label: t('Terminé'), icon: 'check', fn: () => finish(all) }] : []),
  ].filter(Boolean));
}
// En tête d'une conversation ouverte : l'échéance, et de quoi la changer.
export function todoHead(emails) {
  const e = todoIn(emails);
  return e && h('span.rd-due', h('button', { type: 'button', 'data-f': 'rd-due', title: t('Changer l’échéance'), onclick: (ev) => todoMenu(ev.currentTarget, [e], emails) }, dueTag(e)), ibtn('check', t('Terminé'), () => finish(emails), { 'data-f': 'rd-done' }));
}

// ---------- veille ----------
let known = [], readAt = 0, busy = null, timer = 0;
const skipped = () => ['trash', 'junk'].map((r) => role(r)?.id).filter(Boolean);
export const todoSoon = () => { readAt = 0; };
// Chercher un mot-clé dans tous les dossiers d'un serveur IMAP lui demande du travail : moins souvent.
export async function checkTodos(force = false) {
  const gen = S.gen, every = S.session?.backend === 'imap' ? 12 * 60e3 : 4 * 60e3;
  if (!S.started || !todoable() || (!force && (!prefs.todoOn || Date.now() - readAt < every)) || busy === gen) return;
  readAt = Date.now(); busy = gen;
  const run = bind(), acc = S.acc;
  try {
    const list = await readTodos({ call: (calls) => run(calls), accountId: acc, skip: skipped() });
    if (gen !== S.gen) return;
    known = list;
    used(list.length > 0);
    count(); tick();
  } catch { /* à la prochaine fois */ } finally { if (busy === gen) busy = null; }
}
function count() {
  const now = here(), kinds = known.map((e) => dueGroup(dueOf(e), now)), next = { late: kinds.filter((k) => k === 'late').length, today: kinds.filter((k) => k === 'today').length, all: known.length };
  if (JSON.stringify(next) === JSON.stringify(S.due)) return;
  S.due = next;
  if (S.view === 'mail') renderRows();
  renderNav();
}
// Le moment venu : un mot dans la page, ou une notification si elle n'est pas sous les yeux ; sauf si le serveur s'en charge.
function tick() {
  if (!S.started) return;
  count();
  if (L.on && prefs.pushOn && L.active?.watch) return;
  const now = here();
  for (const e of known) {
    const due = dueOf(e), key = `afaire|${e.id}|${due}`;
    if (todoTold(e) || !dueNow(due, now) || reminded(key)) continue;
    const name = e.subject || t('(sans objet)');
    if (!document.hidden) toast(t('À faire : {0}', name), { timeout: 15 * 60e3, action: { label: t('Voir'), fn: () => openById(e.id) } });
    else if (prefs.notify && globalThis.Notification?.permission === 'granted') showHere(notice({ from: e.from?.[0], subject: e.subject, todo: true, account: L.on && L.accounts.length > 1 ? L.active?.title : '', detail: prefs.notifDetail, lang: lang() }), e.id, () => openById(e.id), { account: L.on ? L.active?.id || '' : '', kind: 'afaire' });
  }
}
export function watchTodos() {
  known = []; readAt = 0; S.due = { late: 0, today: 0, all: 0 };
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden) checkTodos(); tick(); }, 30e3);
  setTimeout(() => checkTodos(), 4000);
}
export const todoNote = () => {
  const { late = 0, today = 0 } = S.due || {}, n = late + today;
  return n ? h('p.lh-note.is-due', icon('todo', 16), h('span', [today > 1 ? t('{0} messages à faire aujourd’hui', today) : today ? t('1 message à faire aujourd’hui') : '', late > 1 ? t('{0} en retard', late) : late ? t('1 en retard') : ''].filter(Boolean).join(', ')), h('button.linkbtn', { type: 'button', onclick: () => showTodos() }, t('Voir'))) : null;
};

// ---------- l'agenda ----------
// Les échéances y paraissent à leur jour ; un clic ouvre le message, dans son compte.
export function todoSource(open) {
  const src = { key: 'todo', title: t('À faire'), icon: 'todo', ctx: null, cals: [], open: (x) => open(x.e.account, x.e.mail) };
  const all = async () => {
    const run = bind(), mine = prefs.todoOn && todoable() ? readTodos({ call: (calls) => run(calls), accountId: S.acc, skip: skipped() }).then((list) => list.map((e) => [L.on ? L.active?.id || '' : '', e])) : [];
    const rest = otherAccounts().map(async (a) => { try { const c = await reachAccount(a); return c.s.backend === 'imap' || c.noKeywords ? [] : (await readTodos({ call: (calls) => c.run(calls), accountId: c.accountId, skip: ['trash', 'junk'].map((r) => c.role(r)?.id).filter(Boolean) })).map((e) => [a.id, e]); } catch { return []; } });
    const list = (await Promise.all([mine, ...rest])).flat().filter(([, e]) => dueOf(e));
    src.cals = list.length ? [{ id: 'todo', name: t('À faire'), color: '#d9a22b', myRights: { mayReadItems: true, mayWriteAll: false } }] : [];
    return list.map(([account, e]) => { const due = dueOf(e), timed = due.length > 10; return { id: 'afaire-' + e.id, calendarIds: { todo: true }, title: e.subject || t('(sans objet)'), start: timed ? due + ':00' : due + 'T00:00:00', timeZone: null, showWithoutTime: !timed, duration: timed ? 'PT30M' : 'P1D', account, mail: e.id }; });
  };
  src.read = async (from, to) => (await all()).filter((e) => { const d = asDate(e.start.slice(0, 16)); return d < to && d >= addDays(from, -1); });
  src.all = all;
  return src;
}
