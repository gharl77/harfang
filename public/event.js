// Un événement de l'agenda : sa fiche, son formulaire, ses répétitions, ses invités, sa suppression.
import { h, icon, t, toast, dialog, undoLabel, who } from './ui.js';
import { CAP, ref } from './jmap.js';
import { parseAddrs } from './compose.js';
import { durationMs, icsStamp, utcToWall, wall, wallToUtc, zoneOf } from './ical.js';
import { meetingOf } from './meet.js';
import { plain } from './vcard.js';
import { plainText } from './plaintext.js';
import { choiceOf, isSeries, occurrences, patched, ruleFrom, rulesOf } from './recur.js';
import { readAlarms } from './reminders.js';
import { findEvent, guestsOf, newerForm, ownerOf, peopleFor, tellGuests } from './guests.js';
import { DOW, LOCAL_TZ, addDays, dayOf, describeRule, dowName, durationIso, hm, nthName, spanOf, upFirst, weekStart, whenText, ymd } from './caltime.js';

// Le rappel d'un événement, quand il n'en a qu'un, d'un des moments proposés. « keep » : autre chose, qu'on laisse tel quel.
const TIMED = ['PT0S', '-PT5M', '-PT10M', '-PT15M', '-PT30M', '-PT1H', '-PT2H', '-P1D'], WHOLE = ['PT9H', '-PT6H', '-PT15H'];
const alertOf = (e, allDay) => {
  const list = Object.values(e?.alerts || {});
  if (!list.length) return '';
  const tr = list.length === 1 && list[0].trigger, ms = (x) => durationMs(x.replace(/^[+-]/, '')) * (x.startsWith('-') ? -1 : 1);
  return (tr?.offset && tr.relativeTo !== 'end' && (allDay ? WHOLE : TIMED).find((x) => ms(x) === ms(tr.offset))) || 'keep';
};
const alertNames = () => ({ PT0S: t('À l’heure dite'), '-PT5M': t('5 minutes avant'), '-PT10M': t('10 minutes avant'), '-PT15M': t('15 minutes avant'), '-PT30M': t('30 minutes avant'), '-PT1H': t('1 heure avant'), '-PT2H': t('2 heures avant'), '-P1D': t('1 jour avant'),
  PT9H: t('Le jour même, à 9 h'), '-PT6H': t('La veille, à 18 h'), '-PT15H': t('La veille, à 9 h'), keep: t('Personnalisé (inchangé)'), '': t('Aucun') });
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const placeOf = (e) => Object.values(e?.locations || {})[0]?.name || '';
const titleOf = (e) => e?.title || t('(sans titre)');
const statusWord = (s) => ({ accepted: t('a accepté'), declined: t('a décliné'), tentative: t('viendra peut-être'), delegated: t('a confié l’invitation à quelqu’un d’autre') })[s] || t('n’a pas encore répondu');
const statusIcon = (s) => ({ accepted: 'check', declined: 'x', tentative: 'info' })[s] || 'clock';
// Une description peut être écrite en HTML : on n'en lit que le texte.
const words = (text) => (/<(?:br|p|a|b|i|u|ul|ol|li|div|span|html)\b[^>]*>/i.test(text) ? plainText(new DOMParser().parseFromString(text, 'text/html').body) : text);
// Un texte dont les adresses se cliquent.
const linked = (text) => String(text).split(/(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]»])/).map((x, i) => (i % 2 ? h('a', { href: x, target: '_blank', rel: 'noopener noreferrer' }, x) : x));
export const joinButton = (m, cls = 'btn primary') => h('a', { class: cls, href: m.url, target: '_blank', rel: 'noopener noreferrer', title: m.host }, icon('video', 16), h('span', m.name ? t('Rejoindre ({0})', m.name) : t('Rejoindre ({0})', m.host)));

// « cal » : { ctx, cals(), reload(), spots() : les calendriers où l'on peut écrire, de tous les comptes }. « x » : { e, start, end,
// allDay }. « cal.ctx.run » parle au compte du calendrier, ouvert ou non.
export const partOfSeries = (e) => !!(e && (e.recurrenceId || isSeries(e) || (e.baseEventId && e.baseEventId !== e.id)));
const calOf = (cal, e) => cal.cals().find((c) => e.calendarIds?.[c.id]);
export const writable = (c) => !c?.myRights || ['mayWriteAll', 'mayWriteOwn', 'mayUpdateAll', 'mayUpdateOwn', 'mayAddItems'].some((k) => c.myRights[k]) || !Object.keys(c.myRights).some((k) => /^may(?:Write|Update|Add)/.test(k));
const mineToo = (cal, p) => (cal.ctx.identities?.() || []).some((i) => i.email?.toLowerCase() === p.email.toLowerCase());
const foreign = (cal, e) => { const o = ownerOf(e); return !!o && !mineToo(cal, o); };
const inviter = (cal, e) => { const ids = cal.ctx.canSubmit?.() ? cal.ctx.identities().filter((i) => i.id && i.email) : [], o = ownerOf(e); return ids.find((i) => i.email.toLowerCase() === o?.email.toLowerCase()) || ids[0] || null; };

async function baseOf(cal, e) {
  const accountId = cal.ctx.accountId(), get = async (id) => (await cal.ctx.run([['CalendarEvent/get', { accountId, ids: [id] }, 'e']], [CAP.calendars])).e.list[0];
  const id = e.baseEventId || (isSeries(e) ? e.id : '');
  let b = id ? await get(id) : null;
  if (!b && e.uid) {
    const r = await cal.ctx.run([['CalendarEvent/query', { accountId, filter: { uid: e.uid } }, 'q'], ['CalendarEvent/get', { accountId, '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']], [CAP.calendars]);
    b = r.e.list.find((x) => x.uid === e.uid && isSeries(x)) || null;
  }
  if (!b) throw new Error(t('Cet événement n’est plus dans l’agenda.'));
  return b;
}
// La série telle qu'elle est à l'instant d'enregistrer : un autre appareil a pu en ôter une date pendant que la fiche était ouverte. Si
// ses heures ou sa règle ont changé, ce qu'on s'apprêtait à écrire n'a plus cours.
async function freshOf(cal, base, next = null) {
  const now = await baseOf(cal, base);
  const as = (e) => ['start', 'timeZone', 'showWithoutTime'].every((k) => same(now[k] || null, e[k] || null)) && same(rulesOf(now), rulesOf(e));
  // « next » : ce qu'on écrit. La série le dit déjà ? Le premier essai avait abouti, sa réponse s'est perdue.
  if (!as(base)) { if (next && as(next)) return { ...now, done: true }; throw new Error(t('Cet élément a été modifié ailleurs entre-temps : rechargez et recommencez')); }
  return now;
}
// La date d'une série que désigne cette occurrence, à l'heure murale de la série : « 20261209T150000Z » (CalDAV) ou déjà écrite ainsi.
function keyOf(e, base) {
  const rid = String(e.recurrenceId || e.start), raw = !rid.includes('-') && icsStamp(rid);
  if (!raw) return rid;
  if (raw.date || base.showWithoutTime) return raw.local.slice(0, 11) + (base.showWithoutTime ? '00:00:00' : base.start.slice(11));
  return raw.utc && base.timeZone ? utcToWall(wall(raw.local), base.timeZone) : raw.local;
}
// Enregistre, sous l'une ou l'autre forme de la norme ; au besoin, sans ce que le serveur ne garde pas. Rend l'identifiant et ce qui
// manque.
async function put(cal, id, what) {
  const accountId = cal.ctx.accountId(), tries = [];
  const send = (o) => cal.ctx.run([['CalendarEvent/set', { accountId, ...(id ? { update: { [id]: o } } : { create: { n: { '@type': 'Event', ...o } } }) }, 's']], [CAP.calendars]);
  for (const lost of [[], ['alerts'], ['people'], ['alerts', 'people']]) {
    const { alerts, useDefaultAlerts, participants, replyTo, sequence, ...rest } = what;
    if ((lost.includes('alerts') && !('alerts' in what)) || (lost.includes('people') && !('participants' in what))) continue;
    const o = { ...rest, ...(!lost.includes('alerts') && 'alerts' in what ? { alerts, useDefaultAlerts } : {}), ...(!lost.includes('people') && 'participants' in what ? { participants, replyTo } : {}) };
    // Un serveur peut aussi tenir lui-même le numéro de version.
    for (const form of [...(sequence ? [{ ...o, sequence }, { ...newerForm(o), sequence }] : []), o, newerForm(o)]) if (!tries.some(([, x]) => same(x, form))) tries.push([lost, form]);
  }
  let first = null;
  for (const [lost, o] of tries) {
    if (!Object.keys(o).length) return { id, lost };
    try { const r = await send(o); return { id: id || r.s.created.n.id, lost }; } catch (err) {
      if (err.auth || err.net || !(err.jmap || err.type) || /^(?:forbidden|notFound|stateMismatch|overQuota|tooLarge|rateLimit)$/.test(err.jmap?.type || err.type || '')) throw err;
      first ||= err;
    }
  }
  throw first;
}
const told = (lost) => toast(lost.includes('people') ? t('Événement enregistré, sans ses invités : ce serveur d’agenda ne les garde pas.') : lost.includes('alerts') ? t('Événement enregistré, sans son rappel : ce serveur d’agenda ne les garde pas.') : t('Événement enregistré'), lost.length ? { timeout: 10000 } : {});

// ---------- ouvrir ----------
export async function openEvent(cal, x) {
  const { e } = x;
  if (!cal.ctx) return card(cal, x, null); // un agenda abonné ne fait que se lire
  if (!partOfSeries(e)) return foreign(cal, e) || !writable(calOf(cal, e)) ? card(cal, x, null) : form(cal, { mode: 'one', e, x });
  let base;
  try { base = await baseOf(cal, e); } catch (err) { return cal.ctx.fail(err); }
  return card(cal, x, base);
}
export const newEvent = (cal, start, opts = {}) => form(cal, { mode: 'new', start, ...opts });

// La fiche : ce qui se lit, et ce qu'on peut faire d'un événement qui se répète ou qu'un autre organise.
async function card(cal, x, base) {
  const { e } = x, join = meetingOf(e) || meetingOf(base), rule = rulesOf(base || e)[0], people = guestsOf(base || e), owner = ownerOf(base || e), c = calOf(cal, e) || calOf(cal, base || {}), free = !!cal.ctx && writable(c), mine = free && !foreign(cal, base || e);
  const line = (ic, ...kids) => h('div.ev-line', icon(ic, 17), h('div', kids));
  let next = null, dlg = null;
  const act = (ic, label, fn, cls = '') => h('button.btn', { type: 'button', class: cls, onclick: () => { next = fn; dlg.close(); } }, icon(ic, 16), h('span', label));
  const unreadable = rule?.unreadable || (rule && rulesOf(base || e).length > 1);
  await dialog({ title: titleOf(e), ok: null, cancel: t('Fermer'), onOpen: (d) => { dlg = d; }, body: h('div.ev-card',
    e.status === 'cancelled' && h('p.banner.is-warn', icon('info', 16), t('Annulé')),
    line('calendar', h('span', upFirst(whenText(x))), rule && h('span.muted', t('Se répète : {0}', describeRule(unreadable ? null : rule)))),
    placeOf(e) && line('place', h('span', linked(placeOf(e)))),
    owner && line('users', h('span', t('Organisé par {0}', owner.name ? `${owner.name} <${owner.email}>` : owner.email)), people.length > 0 && guestList(people)),
    !owner && people.length > 0 && line('users', guestList(people)),
    e.description && line('template', h('div.ev-text', linked(words(e.description)))),
    c && line('tag', h('span', h('i.dot', { style: `--c:${c.color || '#4353d6'}` }), ' ', c.name)),
    free && !mine && line('bell', bellOf(cal, base || e)),
    h('div.ev-acts', join && joinButton(join),
      mine && base && act('compose', t('Modifier cette date'), () => form(cal, { mode: 'date', e, x, base })),
      mine && base && act('refresh', t('Modifier la série'), () => form(cal, { mode: 'series', e: base, x: { e: base, ...spanOf(base) }, base })),
      free && act('trash', t('Supprimer…'), () => remove(cal, x, base), 'danger-text'))) });
  return next?.();
}
// Le rappel reste le sien, même pour ce qu'un autre organise.
function bellOf(cal, e) {
  const had = alertOf(e, !!e.showWithoutTime), all = alertNames();
  const pick = h('select.field', { 'aria-label': t('Rappel'), onchange: async () => {
    try { told((await put(cal, e.id, { alerts: pick.value ? { a1: { '@type': 'Alert', action: 'display', trigger: { '@type': 'OffsetTrigger', offset: pick.value, relativeTo: 'start' } } } : null, useDefaultAlerts: false })).lost); readAlarms(true); } catch (err) { pick.value = had; cal.ctx.fail(err); }
  } }, ['', ...(had === 'keep' ? ['keep'] : []), ...(e.showWithoutTime ? WHOLE : TIMED)].map((k) => h('option', { value: k, selected: k === had }, k ? all[k] : t('Aucun rappel'))));
  return pick;
}
const guestList = (people) => h('ul.ev-guests', people.map((p) => h('li', { class: 'is-' + p.status, title: p.email }, icon(statusIcon(p.status), 14), h('span', p.name || p.email), h('span.muted', statusWord(p.status)))));

// ---------- supprimer ----------
// « done » : ce qui suit une suppression faite (fermer le formulaire d'où elle vient, resté ouvert derrière la question).
async function remove(cal, x, base, done = null) {
  const { e } = x, accountId = cal.ctx.accountId(), whole = base || e, guests = guestsOf(whole), me = !foreign(cal, whole) && guests.length ? inviter(cal, whole) : null;
  const key = base ? keyOf(e, base) : '', firstKey = base ? base.start : '', limited = base && !rulesOf(base).some((r) => r.unreadable);
  const pick = h('div.stack.thin', base && [['date', t('Cette date seulement')], ...(limited && key > firstKey ? [['next', t('Cette date et les suivantes')]] : []), ['series', t('Toute la série')]].map(([v, label], i) => h('label.inline', h('input', { type: 'radio', name: 'ev-del', value: v, checked: !i }), h('span', label))));
  const tell = h('input.check', { type: 'checkbox', checked: true });
  const ok = await dialog({ title: t('Supprimer « {0} » ?', titleOf(e)), ok: t('Supprimer'), danger: true, body: h('div.stack', base ? pick : h('p', t('Cette action est irréversible.')), me && h('label.inline', tell, h('span', t('Prévenir les invités par courriel')))) });
  if (!ok) return;
  const what = base ? pick.querySelector('input:checked')?.value || 'date' : 'series';
  try {
    if (what === 'series') await cal.ctx.run([['CalendarEvent/set', { accountId, destroy: [whole.id] }, 's']], [CAP.calendars]);
    else {
      const over = { ...(await freshOf(cal, base)).recurrenceOverrides };
      let patch;
      if (what === 'date') { over[key] = { excluded: true }; patch = { recurrenceOverrides: over }; } else {
        for (const k of Object.keys(over)) if (k >= key) delete over[k];
        const { count, ...rule } = rulesOf(base)[0], until = new Date(wall(key.slice(0, 10)) - 1000).toISOString().slice(0, 19);
        patch = { recurrenceRules: [{ ...rule, until }], recurrenceOverrides: Object.keys(over).length ? over : null };
      }
      if (me && tell.checked) patch.sequence = (Number(base.sequence) || 0) + 1;
      await put(cal, base.id, patch);
      if (me && tell.checked) await tellGuests(cal.ctx, clean(patched(base, patch)), { kind: 'change', me, guests, all: guests }).catch(unheard);
    }
    done?.();
    toast(t('Événement supprimé'));
    cal.reload(); readAlarms(true);
    if (what === 'series' && me && tell.checked) await tellGuests(cal.ctx, clean({ ...whole, sequence: (Number(whole.sequence) || 0) + 1 }), { kind: 'cancel', me, guests, all: guests }).catch(unheard);
  } catch (err) { cal.ctx.fail(err); }
}
// L'événement, prêt à être écrit dans une invitation.
const clean = (e) => ({ ...e, recurrenceRules: rulesOf(e).filter((r) => !r.unreadable), recurrenceRule: undefined, uid: e.uid || e.id });

// ---------- formulaire ----------
function guestField(arr, contacts, changed) {
  const list = h('datalist', { id: 'harfang-guests' }), input = h('input', { type: 'text', list: 'harfang-guests', 'aria-label': t('Ajouter un invité'), placeholder: t('Ajouter une adresse'), autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none' });
  const box = h('div.recips.ev-recips', { onclick: (ev) => { if (ev.target === box) input.focus(); } }, input, list);
  const paint = () => {
    box.querySelectorAll('.chip').forEach((n) => n.remove());
    input.before(...arr.map((a, i) => h('span.chip', { title: `${a.email} — ${statusWord(a.status)}`, class: 'is-' + (a.status || 'needs-action') }, icon(statusIcon(a.status), 13), h('span', who(a)), h('button', { type: 'button', 'aria-label': t('Retirer {0}', who(a)), onclick: () => { arr.splice(i, 1); paint(); changed(); input.focus(); } }, icon('x', 12)))));
  };
  const commit = () => {
    const { ok, bad } = parseAddrs(input.value), fresh = ok.filter((a) => !arr.some((b) => b.email.toLowerCase() === a.email.toLowerCase()));
    if (ok.length) { arr.push(...fresh); paint(); changed(); }
    input.value = bad.join('; ');
    input.setCustomValidity(bad.length ? t('Cette adresse n’est pas complète.') : '');
    return !bad.length;
  };
  const done = () => { const { ok, bad } = parseAddrs(input.value); return ok.length > 0 && !bad.length; };
  input.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' && input.value.trim()) || ev.key === ';' || (ev.key === ',' && done())) { ev.preventDefault(); commit(); } else if (ev.key === 'Backspace' && !input.value && arr.length) { arr.pop(); paint(); changed(); }
  });
  input.addEventListener('input', () => {
    input.setCustomValidity('');
    if (/<[^<>\s]+@[^<>\s]+>\s*$/.test(input.value)) return void commit();
    const q = plain(input.value).trim();
    list.replaceChildren(...(q ? contacts().filter((a) => plain(`${a.name} ${a.email}`).includes(q)).slice(0, 40).map((a) => h('option', { value: a.name ? `${a.name.replace(/[",;<>@]/g, '')} <${a.email}>` : a.email })) : []));
  });
  input.addEventListener('blur', () => { if (done()) commit(); });
  paint();
  return { box, commit };
}
// « mode » : « new », « one » (un événement simple), « date » (une date d'une série), « series » (toute la série).
// « fill » : de quoi remplir un nouvel événement (title, place, description, allDay, end, rule : sa répétition).
async function form(cal, { mode, e = null, x = null, base = null, start = null, guest = null, fill = null }) {
  const { ctx } = cal, at = start || new Date(), alone = mode === 'date';
  // Un nouvel événement va dans le calendrier qu'on veut, de n'importe quel compte ; un autre reste dans son compte.
  const spots = e ? cal.cals().filter((c) => writable(c) || e.calendarIds?.[c.id]).map((c) => ({ c, cal })) : cal.spots(), first0 = Math.max(0, spots.findIndex((s) => (e ? e.calendarIds?.[s.c.id] : s.c.isDefault)));
  const s0 = x ? x.start : at, e0 = x ? (x.allDay ? addDays(x.end, -1) : x.end) : fill?.end || new Date(s0.getTime() + (fill?.allDay ? 0 : 3600e3));
  const f = (type, value = '') => h('input.field', { type, value });
  const name = f('text', e?.title || fill?.title || ''), d1 = f('date', ymd(s0)), t1 = f('time', hm(s0)), d2 = f('date', ymd(e0)), t2 = f('time', hm(e0)), place = f('text', placeOf(e) || fill?.place || '');
  const allDay = h('input.check', { type: 'checkbox', checked: !!(x ? x.allDay : fill?.allDay), onchange: () => {
    t1.hidden = t2.hidden = allDay.checked;
    if (!allDay.checked && t1.value === '00:00' && t2.value === '00:00') { t1.value = '09:00'; t2.value = '10:00'; }
    was = moment(d1, t1); check();
  } });
  t1.hidden = t2.hidden = allDay.checked;
  t1.setAttribute('aria-label', t('Heure de début')); t2.setAttribute('aria-label', t('Heure de fin'));
  // Le rappel : selon que l'événement a une heure ou non, on ne propose pas les mêmes moments.
  const bell = h('select.field', { 'aria-label': t('Rappel') }), had = alertOf(e, allDay.checked), bells = (want) => { const all = alertNames(), keys = ['', ...(had === 'keep' ? ['keep'] : []), ...(allDay.checked ? WHOLE : TIMED)]; bell.replaceChildren(...keys.map((k) => h('option', { value: k, selected: k === want }, all[k]))); };
  bells(had);
  allDay.addEventListener('change', () => bells(bell.value === 'keep' ? 'keep' : ''));
  const desc = h('textarea.field', { rows: 3 }, e?.description || fill?.description || '');
  const several = new Set(spots.map((s) => s.cal)).size > 1, option = (s) => h('option', { selected: spots.indexOf(s) === first0 }, s.c.name);
  const pick = h('select.field', { 'aria-label': t('Calendrier') }, several ? [...new Set(spots.map((s) => s.cal))].map((k) => h('optgroup', { label: k.title }, spots.filter((s) => s.cal === k).map(option))) : spots.map(option));
  const chosen = () => spots[pick.selectedIndex] || spots[0];
  const when = () => JSON.stringify([allDay.checked, d1.value, d2.value, ...(allDay.checked ? [] : [t1.value, t2.value])]), asOpened = when();
  // La fin suit le début : déplacer un événement ne change pas sa durée.
  const moment = (d, tm) => Date.parse(`${d.value}T${(!allDay.checked && tm.value) || '00:00'}:00Z`);
  let was = moment(d1, t1);
  const check = () => {
    const [a, b] = [moment(d1, t1), moment(d2, t2)], bad = when() !== asOpened && (allDay.checked ? b < a : b <= a);
    for (const el of [d2, t2]) el.setCustomValidity(bad && el === (allDay.checked ? d2 : t2) ? t('La fin doit suivre le début.') : '');
  };
  const follow = () => {
    const to = moment(d1, t1), y = new Date(moment(d2, t2) + to - was), n = y.getUTCFullYear();
    if (n > 0 && n < 10000) { d2.value = y.toISOString().slice(0, 10); if (!allDay.checked) t2.value = y.toISOString().slice(11, 16); }
    if (!Number.isNaN(to)) was = to;
    check(); repeats.moved();
  };
  for (const el of [d1, t1]) el.addEventListener('input', follow);
  for (const el of [d2, t2]) el.addEventListener('input', check);
  name.required = d1.required = true; name.placeholder = t('Ajouter un titre');
  const repeats = repeatField(alone ? null : rulesOf(e)[0] || (!e && fill?.rule) || null, d1);
  // Les invités : ceux d'un événement qu'on organise.
  const canInvite = !alone && (e ? !!inviter(cal, e) : spots.some((s) => inviter(s.cal, null))), guests = e ? guestsOf(e).map((g) => ({ ...g })) : guest ? [guest] : [], before = JSON.stringify(guests.map((g) => g.email.toLowerCase()).sort());
  const tell = h('input.check', { type: 'checkbox', checked: true, onchange: () => name2() }), tellRow = h('label.inline', tell, h('span', t('Prévenir les invités par courriel')));
  let dlg = null;
  const name2 = () => { tellRow.hidden = !guests.length && before === '[]'; const b = dlg?.querySelector('.dlg-actions .btn.primary'); if (b) b.textContent = !tellRow.hidden && tell.checked && guests.length ? (before === '[]' ? t('Enregistrer et inviter') : t('Enregistrer et prévenir')) : t('Enregistrer'); };
  const people = canInvite && guestField(guests, () => ctx.contacts(), name2);
  const row = (label, ...el) => h('label.stack', h('span', label), h('div.two', el)), join = meetingOf(e);
  const del = e && !alone && h('button.btn.danger-text', { type: 'button', onclick: () => remove(cal, x, null, () => dlg.close()) }, icon('trash', 16), t('Supprimer'));
  // Si l'enregistrement échoue, la fenêtre reste ouverte : rien n'est à refaire.
  const uid = e ? '' : randomUid();
  let unsure = false;
  const save = async () => {
    if (!name.value.trim() || !d1.value || !chosen()) return false;
    const { cal: home, c: dest } = chosen(), me = canInvite ? inviter(home, e) : null;
    if (guests.length && !e && !me) { toast(t('Ce compte ne peut pas envoyer d’invitations : choisissez un autre calendrier, ou retirez les invités.'), { error: true }); return false; }
    // La réponse du premier essai s'est perdue : il a peut-être abouti.
    if (unsure && !e) { const there = await findEvent(home.ctx, uid).catch(() => null); if (there) { told([]); home.reload(); readAlarms(true); return true; } }
    const full = allDay.checked;
    let first = new Date(`${d1.value}T${full ? '00:00' : t1.value || '09:00'}:00`), end = new Date(`${d2.value || d1.value}T${full ? '00:00' : t2.value || t1.value || '10:00'}:00`);
    if (full) end = addDays(end, 1);
    if (end <= first) end = new Date(first.getTime() + (full ? 86400e3 : 3600e3));
    // Une répétition certains jours de la semaine commence le premier d'entre eux.
    const rule = alone ? undefined : repeats.value(), days = rule && repeats.changed() && rule.frequency === 'weekly' ? (rule.byDay || []).map((d) => DOW.indexOf(d.day)) : [];
    if (days.length && !days.includes(first.getDay())) { const n = [1, 2, 3, 4, 5, 6].find((k) => days.includes((first.getDay() + k) % 7)) || 0; first = addDays(first, n); end = addDays(end, n); }
    const spot = placeText(e, place.value.trim()), newRule = rule !== undefined && (repeats.changed() || (!e && !!rule));
    const props = {
      title: name.value.trim(), start: `${ymd(first)}T${full ? '00:00' : hm(first)}:00`, timeZone: full ? null : LOCAL_TZ, showWithoutTime: full,
      duration: full ? `P${Math.round((dayOf(end) - dayOf(first)) / 86400e3)}D` : durationIso(end - first), description: desc.value.trim(), locations: spot.locations,
      calendarIds: { [dest.id]: true },
      ...(bell.value === had ? {} : { alerts: bell.value ? { a1: { '@type': 'Alert', action: 'display', trigger: { '@type': 'OffsetTrigger', offset: bell.value, relativeTo: 'start' } } } : null, useDefaultAlerts: false }),
      ...(newRule ? { recurrenceRules: rule ? [rule] : null } : {}),
    };
    if (!e) props.uid = uid;
    if (!e && !bell.value) { delete props.alerts; delete props.useDefaultAlerts; }
    if (!e && props.recurrenceRules === null) delete props.recurrenceRules;
    const moved = when() !== asOpened || !!days.length;
    // Un événement existant ne reçoit que ce qui a changé : son fuseau, ses lieux, ses autres détails sont gardés.
    if (e) {
      // L'heure se dit dans le fuseau de l'événement ; une répétition choisie ici, dans celui d'ici : elle y reste à la même heure.
      const zone = alone ? base.timeZone : e.timeZone, there = !full && !e.showWithoutTime && zone !== LOCAL_TZ && !(newRule && rule);
      if (there && zone) Object.assign(props, inZone(first, zone)); else if (there && moved) props.timeZone = null;
      if (!moved && (!newRule || !rule || full || zone === LOCAL_TZ)) for (const k of ['start', 'timeZone', 'showWithoutTime', 'duration']) delete props[k];
      if (props.title === (e.title || '')) delete props.title;
      if (props.description === (e.description || '').trim()) delete props.description;
      if (!spot.changed) delete props.locations;
      if (alone || e.calendarIds?.[dest.id]) delete props.calendarIds;
    }
    if (me) for (let i = guests.length - 1; i >= 0; i--) if (guests[i].email.toLowerCase() === me.email.toLowerCase()) guests.splice(i, 1);
    const changedPeople = !!people && JSON.stringify(guests.map((g) => g.email.toLowerCase()).sort()) !== before;
    if (e && !Object.keys(props).length && !changedPeople) return true;
    try {
      // Les invités sont prévenus ensuite, la fenêtre refermée.
      const after = alone ? await saveDate(cal, { e, base, props }) : await saveWhole(home, { mode, e, props, guests, me: people ? me : null, changedPeople, tell: tell.checked, moved });
      after?.();
      return true;
    } catch (err) { unsure ||= !!(err.net || err.unsure); ctx.fail(err); return false; }
  };
  await dialog({ title: { new: t('Nouvel événement'), one: t('Événement'), date: t('Cette date seulement'), series: t('Toute la série') }[mode], ok: t('Enregistrer'), save,
    onOpen: (d) => { dlg = d; name2(); name.focus(); d.querySelector('form').addEventListener('submit', (ev) => { if (people && !people.commit()) { ev.preventDefault(); ev.stopImmediatePropagation(); people.box.querySelector('input').reportValidity(); } }, true); },
    body: h('div.form-grid', join && h('div.ev-acts', joinButton(join)),
      h('label.stack', h('span', t('Titre')), name), h('label.inline', allDay, h('span', t('Toute la journée'))),
      row(t('Début'), d1, t1), row(t('Fin'), d2, t2), !alone && repeats.el, h('label.stack', h('span', t('Rappel')), bell), h('label.stack', h('span', t('Lieu')), place),
      people && h('div.stack', h('span', t('Invités')), people.box, tellRow), !people && guests.length > 0 && h('div.stack', h('span', t('Invités')), guestList(guests)),
      !alone && spots.length > 1 && h('label.stack', h('span', t('Calendrier')), pick), h('label.stack', h('span', t('Description')), desc), del) });
}
// Le même instant, dit dans le fuseau de l'événement.
const inZone = (d, zone) => ({ start: utcToWall(d.getTime(), zone), timeZone: zone });
function placeText(e, at) {
  const [spot = 'l1'] = Object.keys(e?.locations || {}), { [spot]: here, ...others } = e?.locations || {};
  const locations = { ...(at ? { [spot]: { '@type': 'Location', ...here, name: at } } : {}), ...others };
  return { locations: Object.keys(locations).length ? locations : null, changed: at !== (here?.name || '') };
}
// Une date d'une série : ce qui la distingue des autres.
// « tell » : prévenir les invités ; si l'on n'en a pas décidé, on le demande.
async function saveDate(cal, { e, base: opened, props, tell: asked = null, quiet = false }) {
  const base = await freshOf(cal, opened);
  if (base.recurrenceOverrides?.[keyOf(e, base)]?.excluded) throw new Error(t('Cette date a été supprimée ailleurs entre-temps.'));
  const key = keyOf(e, base), { useDefaultAlerts, ...patch } = props, old = base.recurrenceOverrides?.[key] || {};
  const next = { ...old, ...patch };
  if (next.start === key) delete next.start;
  for (const k of ['timeZone', 'showWithoutTime']) if (k in next && same(next[k], base[k])) delete next[k];
  const over = { ...base.recurrenceOverrides, [key]: next }, added = key in (base.recurrenceOverrides || {}) && !Object.keys(old).length;
  if (!Object.keys(next).length && !added) delete over[key];
  const guests = guestsOf(base), me = guests.length && !foreign(cal, base) ? inviter(cal, base) : null;
  const tell = me && (asked ?? await dialog({ title: t('Prévenir les invités ?'), ok: t('Prévenir'), cancel: t('Non merci'), body: h('p', t('Cette date a changé : ils en seront avertis par courriel.')) }));
  const all = { recurrenceOverrides: Object.keys(over).length ? over : null, ...(tell ? { sequence: (Number(base.sequence) || 0) + 1 } : {}) };
  const { lost } = await put(cal, base.id, all);
  if (!quiet) told(lost);
  cal.reload(); readAlarms(true);
  return () => tell && tellGuests(cal.ctx, clean(patched(base, all)), { kind: 'change', me, guests, all: guests }).then(() => toast(t('Invités prévenus')), unheard);
}
const unheard = (err) => toast(t('Agenda mis à jour, mais les invités n’ont pas pu être prévenus : {0}', t(err.message)), { error: true });
// L'ajout rapide (voir enmots.js et ajout.js) : l'événement tel que la ligne le dit, dans le calendrier par défaut, sans invités ni
// rappel. « r » : { title, place, start, end (le dernier jour, compris, de journées entières), allDay, rule }. Rend de quoi l'annuler.
export async function quickEvent(cal, r) {
  const spots = cal.spots(), spot = spots.find((s) => s.c.isDefault) || spots[0];
  if (!spot) throw new Error(t('Aucun calendrier sur le serveur'));
  const home = spot.cal, full = !!r.allDay, accountId = home.ctx.accountId();
  const props = {
    uid: randomUid(), title: r.title, start: `${ymd(r.start)}T${full ? '00:00' : hm(r.start)}:00`, timeZone: full ? null : LOCAL_TZ, showWithoutTime: full,
    duration: full ? `P${Math.max(1, Math.round((addDays(dayOf(r.end), 1) - dayOf(r.start)) / 86400e3))}D` : durationIso(r.end - r.start), description: '',
    locations: placeText(null, (r.place || '').trim()).locations, calendarIds: { [spot.c.id]: true }, ...(r.rule ? { recurrenceRules: [r.rule] } : {}),
  };
  const { id } = await put(home, null, props);
  home.reload(); readAlarms(true);
  return { id, undo: async () => { await home.ctx.run([['CalendarEvent/set', { accountId, destroy: [id] }, 's']], [CAP.calendars]); home.reload(); readAlarms(true); } };
}
const randomUid = () => { const x = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`; };
async function saveWhole(cal, { mode, e, props, guests, me, changedPeople, tell, moved, quiet = false }) {
  const gone = e ? guestsOf(e).filter((g) => !guests.some((x) => x.email.toLowerCase() === g.email.toLowerCase())) : [], fresh = e ? guests.filter((g) => !guestsOf(e).some((x) => x.email.toLowerCase() === g.email.toLowerCase())) : guests;
  const other = !e || ['title', 'start', 'duration', 'timeZone', 'showWithoutTime', 'locations', 'description', 'recurrenceRules'].some((k) => k in props);
  const speak = !!me && tell && (guests.length > 0 || gone.length > 0) && (other || changedPeople), again = speak && (moved || 'recurrenceRules' in props);
  if (me && (changedPeople || (again && guests.length))) Object.assign(props, guests.length ? peopleFor({ name: me.name || '', email: me.email }, guests, e, again) : { participants: null, replyTo: null });
  if (speak && e) props.sequence = (Number(e.sequence) || 0) + 1;
  // Son heure change, sa règle non : la fin de celle-ci suit.
  if (e && mode === 'series' && props.start && !props.recurrenceRules && !('recurrenceRules' in props) && !e.showWithoutTime && !props.showWithoutTime && (!('timeZone' in props) || same(props.timeZone, e.timeZone))) {
    const [rule, ...more] = rulesOf(e), next = more.length || rule?.unreadable ? null : laterEnd(rule, wall(props.start) - wall(e.start), 0);
    if (next && next.until !== rule.until) props.recurrenceRules = [next];
  }
  const now = e && mode === 'series' && ['start', 'timeZone', 'showWithoutTime', 'recurrenceRules'].some((k) => k in props) ? await freshOf(cal, e, { ...e, ...props }) : null;
  if (now) e.recurrenceOverrides = now.recurrenceOverrides;
  // Toute la série se déplace : ses exceptions suivent ; celles d'une règle qui a changé n'ont plus cours.
  if (e && mode === 'series' && e.recurrenceOverrides && !now?.done) {
    const over = shifted(e, props);
    if (!same(over, e.recurrenceOverrides)) props.recurrenceOverrides = over;
  }
  if (e && 'recurrenceRules' in props && !props.recurrenceRules) props.recurrenceOverrides = null;
  const { id, lost } = await put(cal, e?.id || null, props);
  if (!quiet) told(lost);
  cal.reload(); readAlarms(true);
  if (!speak || lost.includes('people')) return null;
  const written = clean({ ...(e ? patched(e, props) : props), id, uid: e?.uid || props.uid }), list = guestsOf(written);
  const old = e ? guests.filter((g) => !fresh.includes(g)) : [];
  return async () => {
    try {
      await tellGuests(cal.ctx, written, { kind: 'new', me, guests: fresh, all: list });
      if (e && other) await tellGuests(cal.ctx, written, { kind: 'change', me, guests: old, all: list });
      if (gone.length) await tellGuests(cal.ctx, written, { kind: 'cancel', me, guests: gone, all: gone });
      if (fresh.length || (other && old.length) || gone.length) toast(fresh.length ? t('Invitations envoyées') : t('Invités prévenus'));
    } catch (err) { unheard(err); }
  };
}
// ---------- déplacer, allonger ----------
// D'un geste, dans la grille. Ce qui est à un autre, ou dans un agenda qu'on ne fait que lire, ne bouge pas.
export const movable = (cal, e) => !!cal.ctx && e.status !== 'cancelled' && writable(calOf(cal, e)) && !foreign(cal, e);
// Ce que devient la série quand une de ses dates se déplace ; rien, si sa règle ne s'y prête pas (« le deuxième mardi »).
// Une fin à une heure dite (Outlook donne celle de la dernière fois) suit l'heure de la série, sans quoi elle perdrait cette dernière
// fois ; une fin de journée ne suit que les jours.
const laterEnd = (rule, gap, days) => (rule?.until ? { ...rule, until: new Date(rule.until.length > 10 && !/T23:59:59/.test(rule.until) ? wall(rule.until) + gap : wall(rule.until.slice(0, 10) + 'T23:59:59') + days * 86400e3).toISOString().slice(0, 19) } : rule);
function shiftSeries(base, gap, days) {
  const [rule, ...more] = rulesOf(base), start = new Date(wall(base.start) + gap).toISOString().slice(0, 19);
  if (more.length || rule?.unreadable) return null;
  if (!rule || !days) { const timed = laterEnd(rule, gap, 0); return { start, ...(rule?.until && timed.until !== rule.until ? { recurrenceRules: [timed] } : {}) }; }
  const next = laterEnd(rule, gap, days), extra = ['byMonth', 'byYearDay', 'byWeekNo', 'bySetPosition'].some((k) => rule[k]?.length);
  if (extra) return null;
  if (rule.frequency === 'weekly' && !(rule.byDay || []).some((d) => d.nthOfPeriod)) { if (rule.byDay?.length) next.byDay = rule.byDay.map((d) => ({ ...d, day: DOW[(((DOW.indexOf(d.day) + days) % 7) + 7) % 7] })); } else if (rule.byDay?.length) return null;
  else if (rule.byMonthDay?.length) { if (rule.byMonthDay.length > 1 || rule.byMonthDay[0] < 0) return null; next.byMonthDay = [new Date(wall(start)).getUTCDate()]; }
  return { start, recurrenceRules: [next] };
}
// « to » : { start, end }, à l'heure d'ici. Rend vrai si c'est fait.
export async function moveEvent(cal, x, to) {
  const { e } = x, full = x.allDay;
  let base = null;
  try { if (partOfSeries(e)) base = await baseOf(cal, e); } catch (err) { cal.ctx.fail(err); return false; }
  const whole = base || e, home = full ? null : whole.timeZone || null, guests = guestsOf(whole), me = guests.length ? inviter(cal, whole) : null;
  // L'heure murale, dans le fuseau de l'événement ; sans fuseau, celle d'ici.
  const there = (d, zone = home) => (full ? `${ymd(d)}T00:00:00` : zone && zone !== LOCAL_TZ ? utcToWall(d.getTime(), zone) : `${ymd(d)}T${hm(d)}:00`);
  const from = there(x.start), dest = there(to.start), span = to.end - to.start, was = x.end - x.start, when = { start: to.start, end: to.end, allDay: full };
  const size = full ? `P${Math.max(1, Math.round((dayOf(to.end) - dayOf(to.start)) / 86400e3))}D` : durationIso(span), longer = full ? size !== `P${Math.max(1, Math.round((dayOf(x.end) - dayOf(x.start)) / 86400e3))}D` : span !== was;
  const days = Math.round((wall(dest.slice(0, 10)) - wall(from.slice(0, 10))) / 86400e3), gap = wall(dest) - wall(from), series = base && shiftSeries(base, gap, days);
  let what = base ? 'date' : 'one', tell = false;
  if (base || me) {
    const pick = base && h('div.stack.thin', [['date', t('Cette date seulement')], ...(series ? [['series', t('Toute la série')]] : [])].map(([v, label], i) => h('label.inline', h('input', { type: 'radio', name: 'ev-move', value: v, checked: !i }), h('span', label)))), box = h('input.check', { type: 'checkbox', checked: true });
    if (!(await dialog({ title: t('Déplacer « {0} » ?', titleOf(e)), ok: t('Déplacer'), body: h('div.stack', h('p', upFirst(whenText(when))), pick, base && !series && h('p.muted', t('La série entière se modifie dans sa fiche.')), me && h('label.inline', box, h('span', t('Prévenir les invités par courriel')))) }))) return false;
    if (base) what = pick.querySelector('input:checked')?.value || 'date';
    tell = !!me && box.checked;
  }
  const size2 = longer ? { duration: size } : {}, own = base?.recurrenceOverrides?.[keyOf(e, base)],
    // Une date qui a son propre fuseau le garde : son heure s'y dit.
    props = what === 'series' ? { ...series, ...size2 } : { start: own && 'timeZone' in own ? there(to.start, own.timeZone) : dest, ...size2 };
  try {
    let after = null, undo = null;
    if (what === 'date') {
      const key = keyOf(e, base), had = base.recurrenceOverrides?.[key];
      after = await saveDate(cal, { e, base, props, tell, quiet: true });
      undo = async () => {
        const { [key]: moved, ...over } = (await baseOf(cal, base)).recurrenceOverrides || {};
        if (had) over[key] = had;
        await put(cal, base.id, { recurrenceOverrides: Object.keys(over).length ? over : null });
      };
    } else {
      after = await saveWhole(cal, { mode: what, e: whole, props, guests: guests.map((g) => ({ ...g })), me, changedPeople: false, tell, moved: true, quiet: true });
      const old = Object.fromEntries(Object.keys(props).map((k) => [k, whole[k] ?? null]));
      undo = () => put(cal, whole.id, old);
    }
    after?.();
    toast(t('Déplacé : {0}', whenText(when)), { timeout: 9000, ...(tell ? {} : { action: { label: undoLabel(), fn: async () => { try { await undo(); } catch (err) { cal.ctx.fail(err); } cal.reload(); readAlarms(true); } } }) });
    return true;
  } catch (err) { cal.ctx.fail(err); return false; }
}
function shifted(e, props) {
  const gap = props.start ? wall(props.start) - wall(e.start) : 0, next = { ...e, ...props, recurrenceOverrides: undefined }, out = {};
  const zone = zoneOf(next.timeZone || LOCAL_TZ), kept = rulesOf(e)[0];
  // Une règle dont seule la fin a suivi l'heure n'a pas changé.
  const rules = 'recurrenceRules' in props && !(kept && props.recurrenceRules?.length === 1 && same(props.recurrenceRules[0], laterEnd(kept, gap, 0)));
  // La série change de fuseau : l'heure d'une date déplacée se dit dans le nouveau, au même instant.
  const from = zoneOf(e.timeZone || LOCAL_TZ), other = !e.showWithoutTime && !next.showWithoutTime && from?.name && zone?.name && from.name !== zone.name;
  const said = (at) => { const ms = other ? wallToUtc(at, from) : null; return ms == null ? at : utcToWall(ms, zone.name); };
  // En jours du calendrier : de 9 h à 21 h le même jour, aucun.
  const days = props.start ? wall(props.start.slice(0, 10)) - wall(said(e.start).slice(0, 10)) : 0;
  for (const [k, v] of Object.entries(e.recurrenceOverrides)) {
    const key = new Date(wall(k) + gap).toISOString().slice(0, 19), ms = wallToUtc(key, zone) ?? wall(key);
    if (rules && !(v && !v.excluded && !Object.keys(v).length) && !occurrences(next, ms, ms + 1000, LOCAL_TZ).some((o) => o.recurrenceId === key)) continue;
    // Une date qu'on avait déplacée suit la série d'un jour à l'autre, mais garde son heure.
    out[key] = (days || other) && v?.start && !v.excluded ? { ...v, start: new Date(wall('timeZone' in v ? v.start : said(v.start)) + days).toISOString().slice(0, 19) } : v;
  }
  return Object.keys(out).length ? out : null;
}
// Répéter : les choix courants ; une règle plus savante est gardée telle quelle.
export function repeatField(rule, d1) {
  const day = () => (d1.value ? new Date(d1.value + 'T00:00:00') : new Date()), had = known(rule, day()), local = () => `${d1.value || ymd(new Date())}T00:00:00`;
  const choice = h('select.field', { 'aria-label': t('Répéter') }), order = Array.from({ length: 7 }, (_, i) => DOW[(weekStart() + i) % 7]);
  const picked = new Set(rule?.byDay?.length && ['weekly', 'biweekly'].includes(had) ? rule.byDay.map((x) => x.day) : [DOW[day().getDay()]]);
  let own = !!rule?.byDay?.length && rule.byDay.length > 1, opened = '', last = DOW[day().getDay()];
  const days = h('div.ev-days', { role: 'group', 'aria-label': t('Jours') }), paintDays = () => days.replaceChildren(...order.map((k) => h('button.chipbtn', { type: 'button', title: dowName(k), 'aria-pressed': String(picked.has(k)), onclick: () => { own = true; if (picked.has(k) && picked.size > 1) picked.delete(k); else picked.add(k); paintDays(); } }, dowName(k, 'short'))));
  const end = h('select.field', { 'aria-label': t('Fin de la répétition') }, [['', t('Sans fin')], ['until', t('Jusqu’au')], ['count', t('Un nombre de fois')]].map(([v, l]) => h('option', { value: v, selected: v === (rule?.until ? 'until' : rule?.count ? 'count' : '') }, l)));
  const until = h('input.field', { type: 'date', 'aria-label': t('Jusqu’au'), value: rule?.until ? rule.until.slice(0, 10) : '' }), count = h('input.field', { type: 'number', min: 1, max: 999, 'aria-label': t('Un nombre de fois'), value: String(rule?.count || 10) });
  const names = () => {
    const n = Math.ceil(day().getDate() / 7), last = n > 3 && day().getDate() + 7 > new Date(day().getFullYear(), day().getMonth() + 1, 0).getDate() ? -1 : n;
    return [['never', t('Jamais')], ['daily', t('Chaque jour')], ['weekly', t('Chaque semaine')], ['biweekly', t('Toutes les deux semaines')], ['monthly', t('Chaque mois, le {0}', day().getDate())], ['nth', t('Chaque mois, le {0} {1}', nthName(last), dowName(DOW[day().getDay()]))], ['yearly', t('Chaque année')], ...(had === 'keep' ? [['keep', t('Personnalisé (inchangé)')]] : [])];
  };
  const paint = (want) => choice.replaceChildren(...names().map(([v, l]) => h('option', { value: v, selected: v === want }, l)));
  const show = () => {
    const c = choice.value, on = c !== 'never' && c !== 'keep';
    days.hidden = !['weekly', 'biweekly'].includes(c); endRow.hidden = !on; until.hidden = end.value !== 'until'; count.hidden = end.value !== 'count';
    until.required = on && end.value === 'until'; count.required = on && end.value === 'count'; until.min = d1.value;
    if (until.required && !until.value) until.value = ymd(addDays(day(), c === 'daily' ? 30 : c === 'yearly' ? 5 * 365 : 180));
  };
  const endRow = h('div.two', end, until, count), state = () => JSON.stringify([choice.value, ['weekly', 'biweekly'].includes(choice.value) ? [...picked].sort() : '', end.value, end.value === 'until' ? until.value : '', end.value === 'count' ? count.value : '']);
  choice.addEventListener('change', show); end.addEventListener('change', show);
  const turns = () => JSON.stringify(shape(ruleFrom(choice.value, local(), { days: [...picked] })));
  paint(had); paintDays(); show(); opened = state();
  const openedTurns = turns();
  return {
    el: h('div.stack', h('label.stack', h('span', t('Répéter')), choice), days, endRow),
    moved: () => {
      const now = DOW[day().getDay()];
      if (!own || (picked.size === 1 && picked.has(last))) { picked.clear(); picked.add(now); paintDays(); }
      last = now;
      paint(choice.value); show();
    },
    // Le jour du mois, ou de la semaine, suit le début : un changement de date change alors la règle.
    changed: () => state() !== opened || (!!rule && turns() !== openedTurns),
    // Le premier jour de la semaine compte pour « toutes les deux semaines » : sans lui, les dates se décalent.
    value: () => (choice.value === 'keep' ? rule : withWeek(ruleFrom(choice.value, local(), { days: [...picked], end: end.value === 'until' ? { until: until.value } : end.value === 'count' ? { count: Number(count.value) } : {} }), rule)),
  };
}
const withWeek = (next, rule) => (next?.frequency === 'weekly' && rule?.firstDayOfWeek ? { ...next, firstDayOfWeek: rule.firstDayOfWeek } : next);
const shape = (r) => [(r?.byDay || []).map((x) => (x.nthOfPeriod || '') + x.day).sort(), r?.byMonthDay || []];
// Le choix que fait une règle ; « keep » si elle dit autre chose que le jour de son début (« le 15 », alors qu'elle commence le 12).
function known(rule, day) {
  const c = choiceOf(rule?.unreadable ? { frequency: 'x' } : rule), own = { monthly: rule?.byMonthDay?.length && rule.byMonthDay[0] !== day.getDate(), nth: rule?.byDay?.[0]?.day !== DOW[day.getDay()] }[c];
  return own ? 'keep' : c;
}
