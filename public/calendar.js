// Agenda : le mois, la semaine et la journée, en grille ou en liste (JMAP pour les calendriers, format JSCalendar).
import { h, icon, ibtn, t, dialog, locale, menu, prefs, savePrefs, toast } from './ui.js';
import { jmap, ref, CAP } from './jmap.js';
import { tidyLine } from './parts.js';
import { durationMs, icsParam, icsStamp, icsText, readInvite, ruleOf, utcToWall, wallToUtc, zoneOf } from './ical.js';
import { spread } from './recur.js';
import { newEvent, openEvent } from './event.js';
import { LOCAL_TZ, addDays, dayOf, describeRule, durationIso, spanOf, upFirst, weekOf, ymd, zoned } from './caltime.js';
export { describeRule };

// Lit l'événement d'un fichier iCalendar (invitation reçue par courriel).
export function parseIcs(text) {
  const { method, event: ev, skip, zones } = readInvite(text);
  if (!ev.DTSTART) return null;
  const point = (p) => {
    const s = icsStamp(p.value);
    if (!s) return null;
    if (s.date) return { local: s.local, tz: null, allDay: true, at: zoned(s.local, null) };
    const zone = s.utc ? { name: 'Etc/UTC' } : zoneOf(icsParam(p.params, 'TZID'), zones), ms = zone ? wallToUtc(s.local, zone) : null;
    if (ms == null) return { local: s.local, tz: LOCAL_TZ, allDay: false, at: zoned(s.local, LOCAL_TZ) };
    // Un instant universel, ou un fuseau que seul le fichier décrit : on le garde à l'heure d'ici.
    return zone.name && !s.utc ? { local: s.local, tz: zone.name, allDay: false, at: new Date(ms) } : { local: utcToWall(ms, LOCAL_TZ), tz: LOCAL_TZ, allDay: false, at: new Date(ms) };
  };
  const a = point(ev.DTSTART);
  if (!a) return null;
  const b = ev.DTEND && point(ev.DTEND);
  let ms = b ? b.at - a.at : durationMs(ev.DURATION?.value);
  if (!(ms > 0)) ms = a.allDay ? 86400e3 : 3600e3;
  const days = Math.max(1, Math.round(ms / 86400e3)), org = ev.ORGANIZER;
  const rule = ev.RRULE ? ruleOf(ev.RRULE.value, a.tz) : null;
  const excluded = skip.flatMap((p) => p.value.split(',').map((v) => point({ ...p, value: v }))).filter(Boolean).map((x) => (a.tz ? utcToWall(x.at.getTime(), a.tz) : x.local));
  return {
    method, uid: icsText(ev.UID?.value), title: tidyLine(icsText(ev.SUMMARY?.value)), location: tidyLine(icsText(ev.LOCATION?.value)), description: icsText(ev.DESCRIPTION?.value),
    start: a.local, timeZone: a.tz, allDay: a.allDay, duration: a.allDay ? `P${days}D` : durationIso(ms),
    sequence: Number(ev.SEQUENCE?.value) || 0, rid: ev['RECURRENCE-ID'] ? point(ev['RECURRENCE-ID']) : null,
    startDate: a.at, endDate: a.allDay ? addDays(a.at, days) : new Date(a.at.getTime() + ms),
    repeats: !!ev.RRULE, rule, excluded,
    organizer: org ? { name: tidyLine(icsParam(org.params, 'CN')), email: org.value.trim().replace(/^mailto:/i, '') } : null,
    online: ['CONFERENCE', 'X-GOOGLE-CONFERENCE', 'X-MICROSOFT-SKYPETEAMSMEETINGURL'].map((k) => ev[k]?.value.trim()).find((u) => /^https:/i.test(u || '')) || '',
  };
}

// Où se place chaque événement d'une journée, en heures ; ceux qui se chevauchent se partagent la largeur.
export function layout(list) {
  const all = list.map((x) => ({ ...x, b: Math.max(x.b, x.a + 0.45) })).sort((p, q) => p.a - q.a || q.b - p.b);
  let group = [], end = -1;
  const flush = () => {
    const cols = [];
    for (const s of group) { let c = cols.findIndex((z) => z <= s.a); if (c < 0) c = cols.push(0) - 1; cols[c] = s.b; s.col = c; }
    for (const s of group) s.n = cols.length;
    group = []; end = -1;
  };
  for (const s of all) { if (group.length && s.a >= end) flush(); group.push(s); end = Math.max(end, s.b); }
  flush();
  return all;
}
const MODES = ['month', 'week', 'day'];
export async function mountCalendar(host, ctx) {
  const st = { day: dayOf(new Date()), mode: MODES.includes(prefs.calMode) ? prefs.calMode : 'month', cals: [], events: [] };
  const title = h('h1'), grid = h('div.cal-grid', { role: 'grid' }), hours = h('div.cal-time'), agenda = h('div.cal-agenda');
  const fmt = (o) => new Intl.DateTimeFormat(locale(), o);
  const fmtMonth = fmt({ month: 'long', year: 'numeric' }), fmtDow = fmt({ weekday: 'short' }), fmtShort = fmt({ day: 'numeric', month: 'short', year: 'numeric' }), fmtDayMonth = fmt({ day: 'numeric', month: 'short' }), fmtDay = fmt({ weekday: 'long', day: 'numeric', month: 'long' }), fmtFull = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), fmtTime = fmt({ hour: '2-digit', minute: '2-digit' }), fmtHour = fmt({ hour: 'numeric' });
  const monthOf = () => new Date(st.day.getFullYear(), st.day.getMonth(), 1);
  const go = (n) => {
    if (n === 0) st.day = dayOf(new Date());
    else if (st.mode === 'month') st.day = new Date(st.day.getFullYear(), st.day.getMonth() + n, 1);
    else st.day = addDays(st.day, (st.mode === 'week' ? 7 : 1) * n);
    load();
  };
  // D'un affichage à l'autre, on reste au même moment : celui d'aujourd'hui s'il est dans ce qu'on regardait, sinon le premier jour du
  // mois, ou le milieu de la semaine.
  function setMode(key, day = null) {
    const now = dayOf(new Date()), same = (d) => d.getFullYear() === st.day.getFullYear() && d.getMonth() === st.day.getMonth();
    if (day) st.day = day;
    else if (st.mode === 'month' && key !== 'month') st.day = same(now) ? now : monthOf();
    else if (st.mode === 'week' && key !== 'week') { const w = weekOf(st.day); st.day = now >= w && now < addDays(w, 7) ? now : key === 'day' ? w : addDays(w, 3); }
    st.mode = key;
    if (prefs.calMode !== key) { prefs.calMode = key; savePrefs(); }
    paintModes(); load();
  }
  const modes = h('div.cal-modes', { role: 'group', 'aria-label': t('Affichage') });
  const paintModes = () => modes.replaceChildren(...[['month', t('Mois')], ['week', t('Semaine')], ['day', t('Jour')]].map(([key, label]) => h('button.chipbtn', { type: 'button', 'aria-pressed': String(st.mode === key), onclick: () => { if (key !== st.mode) setMode(key); } }, label)));
  paintModes();
  const root = h('div.mod.cal',
    h('div.mod-bar', title, modes,
      h('div.cal-nav', h('button.btn', { type: 'button', onclick: () => go(0) }, t('Aujourd’hui')), ibtn('chevLeft', t('Précédent'), () => go(-1)), ibtn('chevRight', t('Suivant'), () => go(1)), ibtn('settings', t('Options de l’agenda'), (ev) => options(ev.currentTarget))),
      h('button.btn.primary', { type: 'button', title: t('Nouvel événement'), 'aria-label': t('Nouvel événement'), onclick: () => create(soon(st.mode === 'month' ? new Date() : st.day)) }, icon('plus', 16), h('span', t('Nouvel événement')))),
    grid, hours, agenda);
  host.replaceChildren(root);

  const first = () => (st.mode === 'day' ? st.day : weekOf(st.mode === 'week' ? st.day : monthOf()));
  const span = () => ({ month: 42, week: 7, day: 1 })[st.mode];
  const calOf = (e) => st.cals.find((c) => e.calendarIds?.[c.id]) || st.cals[0];
  const colorOf = (e) => e.color || calOf(e)?.color || '#4353d6';
  const hidden = (e) => { const ids = Object.keys(e.calendarIds || {}); return ids.length > 0 && ids.every((id) => prefs.hiddenCals.includes(id)); };
  const cal = { ctx, cals: () => st.cals, reload: () => { if (root.isConnected) load(); } };
  // Une heure ronde, bientôt : celle qu'on propose à un nouvel événement.
  const soon = (day) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.min(23, new Date().getHours() + 1), 0);
  // Un nouvel événement a besoin de savoir dans quel calendrier aller : sur un serveur lent, on attend qu'ils soient lus.
  async function create(at) {
    if (!st.cals.length) { await (st.waiting ? st.loading : load()); if (!root.isConnected || st.failed) return; }
    if (!st.cals.length) return void toast(t('Aucun calendrier sur le serveur'), { error: true });
    newEvent(cal, at);
  }
  function options(anchor) {
    const pick = (v) => { prefs.weekStart = v; savePrefs(); load(); }, cur = String(prefs.weekStart ?? 'auto');
    menu(anchor, [
      ...(st.cals.length ? [{ title: t('Calendriers affichés') }, ...st.cals.map((c) => ({ label: c.name, swatch: c.color || '#4353d6', checked: !prefs.hiddenCals.includes(c.id), fn: () => { prefs.hiddenCals = prefs.hiddenCals.includes(c.id) ? prefs.hiddenCals.filter((x) => x !== c.id) : [...prefs.hiddenCals, c.id]; savePrefs(); paint(); } })), '-'] : []),
      { title: t('La semaine commence') },
      ...[['auto', t('Selon la région')], ['0', t('Le dimanche')], ['1', t('Le lundi')], ['6', t('Le samedi')]].map(([v, label]) => ({ label, checked: cur === v, fn: () => pick(v) })),
    ]);
  }

  let asked = 0;
  const load = () => (st.loading = read());
  async function read() {
    const mine = ++asked, from = first(), to = addDays(from, span());
    title.textContent = upFirst(st.mode === 'month' ? fmtMonth.format(monthOf()) : st.mode === 'week' ? `${(from.getFullYear() === addDays(from, 6).getFullYear() ? fmtDayMonth : fmtShort).format(from)} – ${fmtShort.format(addDays(from, 6))}` : fmtFull.format(st.day));
    document.title = `${t('Agenda')} — Harfang`;
    const query = (expand) => jmap([
      ['Calendar/get', { accountId: ctx.accountId(), ids: null }, 'c'],
      ['CalendarEvent/query', { accountId: ctx.accountId(), filter: { after: from.toISOString().slice(0, 19) + 'Z', before: to.toISOString().slice(0, 19) + 'Z' }, ...(expand ? { expandRecurrences: true, timeZone: LOCAL_TZ } : {}), limit: 1000 }, 'q'],
      ['CalendarEvent/get', { accountId: ctx.accountId(), '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e'],
    ], [CAP.calendars]);
    // La bonne page tout de suite ; ses événements, dès qu'ils arrivent. Une réponse en retard est celle d'une autre page.
    st.waiting = true; paint();
    let r = null, error = null;
    try { r = await query(true).catch((e) => (mine === asked ? query(false) : Promise.reject(e))); } catch (e) { error = e; }
    if (mine !== asked) return;
    st.waiting = false; st.failed = !!error;
    // Une panne n'efface pas la page qu'on relisait.
    if (error) { ctx.fail(error); if (st.page !== st.mode + ymd(from)) st.events = []; } else {
      st.page = st.mode + ymd(from);
      st.cals = r.c.list;
      // Un serveur qui ne déplie pas les séries : on le fait ici.
      st.events = spread(r.e.list, from.getTime(), to.getTime(), LOCAL_TZ).map((e) => ({ e, ...spanOf(e) })).sort((a, b) => a.start - b.start);
    }
    paint();
  }
  const eventsOn = (day) => { const a = day.getTime(), b = addDays(day, 1).getTime(); return st.events.filter((x) => !hidden(x.e) && x.start.getTime() < b && (x.end.getTime() > a || (x.start.getTime() === x.end.getTime() && x.start.getTime() >= a))); };
  // Le premier jour, l'heure du début ; le dernier, celle de la fin ; entre les deux, aucune.
  const hourOn = (x, day) => {
    if (x.allDay) return null;
    const a = day.getTime(), b = addDays(day, 1).getTime();
    return x.start.getTime() >= a ? h('time', fmtTime.format(x.start)) : x.end.getTime() < b ? h('time', t('jusqu’à {0}', fmtTime.format(x.end))) : null;
  };
  const gone = (x) => x.e.status === 'cancelled';
  const series = (x) => !!(x.e.recurrenceId || x.e.recurrenceRules?.length || x.e.recurrenceRule);
  let opening = false;
  const open = async (x) => { if (opening) return; opening = true; try { await openEvent(cal, x); } finally { opening = false; } };
  const chip = (x, day, fn = () => open(x), more = {}) => h('button.cal-ev', { type: 'button', style: `--c:${colorOf(x.e)}`, class: [x.allDay && 'is-allday', gone(x) && 'is-off', more.cls].filter(Boolean).join(' '), title: [gone(x) && t('Annulé'), x.e.title].filter(Boolean).join(' : '),
    onclick: (ev) => { ev.stopPropagation(); fn(); } }, hourOn(x, day), gone(x) && h('span.sr', t('Annulé')), h('span', x.e.title || t('(sans titre)')), series(x) && icon('refresh', 11));
  // Un jour chargé : tous ses événements.
  async function showDay(day) {
    let dlg, next = null;
    const then = (fn) => () => { next = fn; dlg.close(); };
    await dialog({ title: upFirst(fmtDay.format(day)), ok: null, cancel: t('Fermer'), onOpen: (d) => { dlg = d; },
      body: h('div.cal-list', eventsOn(day).map((x) => chip(x, day, then(() => open(x)))), h('button.btn', { type: 'button', onclick: then(() => create(soon(day))) }, icon('plus', 16), h('span', t('Nouvel événement')))) });
    next?.();
  }
  const today = () => ymd(new Date());

  function paint() {
    for (const m of MODES) root.classList.toggle('is-' + m, m === st.mode);
    const start = first(), list = [];
    for (let i = 0; i < span(); i++) { const day = addDays(start, i), evs = eventsOn(day); if ((st.mode !== 'month' || day.getMonth() === st.day.getMonth()) && evs.length) list.push([day, evs]); }
    if (st.mode === 'month') { paintMonth(start); hours.replaceChildren(); } else { grid.replaceChildren(); paintHours(start); }
    agenda.replaceChildren(...(list.length ? list.map(([day, evs]) => h('section.cal-agenda-day', { class: ymd(day) === today() ? 'is-today' : '' }, h('h3', upFirst(fmtDay.format(day))), evs.map((x) => chip(x, day))))
      : [h('div.empty', icon('calendar', 44), h('p', st.waiting ? t('Chargement…') : st.mode === 'month' ? t('Aucun événement ce mois-ci') : t('Aucun événement cette semaine')))]));
  }
  function paintMonth(start) {
    const cells = [];
    for (let i = 0; i < 7; i++) cells.push(h('div.cal-dow', { role: 'columnheader' }, fmtDow.format(addDays(start, i))));
    for (let i = 0; i < 42; i++) {
      const day = addDays(start, i), evs = eventsOn(day);
      cells.push(h('div.cal-day', { role: 'gridcell', tabIndex: 0, class: [day.getMonth() !== st.day.getMonth() && 'is-out', ymd(day) === today() && 'is-today'].filter(Boolean).join(' '),
        'aria-label': fmtDay.format(day), onclick: () => create(soon(day)), onkeydown: (ev) => { if (ev.key === 'Enter' && ev.target === ev.currentTarget) create(soon(day)); } },
      h('button.cal-num', { type: 'button', tabIndex: -1, title: t('Voir cette journée'), 'aria-label': fmtDay.format(day), onclick: (ev) => { ev.stopPropagation(); setMode('day', day); } }, String(day.getDate())), evs.slice(0, 3).map((x) => chip(x, day)), evs.length > 3 && h('button.cal-more', { type: 'button', 'aria-label': t('{0} : les {1} événements', fmtDay.format(day), evs.length), onclick: (ev) => { ev.stopPropagation(); showDay(day); } }, evs.length === 4 ? t('+1 autre') : t('+{0} autres', evs.length - 3))));
    }
    grid.replaceChildren(...cells);
  }
  // Les heures d'une journée, ou d'une semaine : la position d'un événement dit quand il a lieu.
  let shownFor = '';
  function paintHours(start) {
    const n = span(), days = Array.from({ length: n }, (_, i) => addDays(start, i)), keep = hours.scrollTop;
    const whole = (x) => x.allDay || x.end - x.start >= 86400e3, at = (d, day) => (d <= day ? 0 : d >= addDays(day, 1) ? 24 : d.getHours() + d.getMinutes() / 60);
    const cols = days.map((day) => {
      const evs = layout(eventsOn(day).filter((x) => !whole(x)).map((x) => ({ x, a: at(x.start, day), b: at(x.end, day) })));
      return h('div.cal-time-col', { class: ymd(day) === today() ? 'is-today' : '', 'aria-label': upFirst(fmtDay.format(day)), role: 'group',
        onclick: (ev) => { if (ev.target !== ev.currentTarget) return; const half = Math.max(0, Math.min(47, Math.floor((ev.clientY - ev.currentTarget.getBoundingClientRect().top) / ev.currentTarget.offsetHeight * 48))); create(new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(half / 2), (half % 2) * 30)); } },
      evs.map(({ x, a, b, col, n: many }) => {
        const el = chip(x, day, undefined, { cls: b - a < 0.8 ? 'is-block is-short' : 'is-block' });
        for (const [k, v] of Object.entries({ '--t': a, '--d': Math.min(b, 24) - a, '--x': col / many, '--w': 1 / many })) el.style.setProperty(k, String(v));
        return el;
      }), ymd(day) === today() && h('i.cal-now', { 'aria-hidden': 'true' }));
    });
    const tops = days.map((day) => eventsOn(day).filter(whole));
    hours.style.setProperty('--n', String(n));
    hours.replaceChildren(
      h('div.cal-time-top', h('span'), days.map((day) => h('button.cal-time-day', { type: 'button', class: ymd(day) === today() ? 'is-today' : '', disabled: n === 1, title: n > 1 ? t('Voir cette journée') : null, onclick: () => setMode('day', day) }, h('span', fmtDow.format(day)), h('b.cal-num', String(day.getDate())))),
        tops.some((x) => x.length) && [h('span.cal-time-all', t('Journée')), tops.map((evs, i) => h('div.cal-time-all', evs.map((x) => chip(x, days[i]))))]),
      h('div.cal-time-body', h('div.cal-time-hours', { 'aria-hidden': 'true' }, Array.from({ length: 23 }, (_, i) => h('span', { style: `--t:${i + 1}` }, fmtHour.format(new Date(2026, 0, 1, i + 1))))), cols));
    tick();
    // Le début de la journée d'abord ; ensuite, là où on en était.
    const key = st.mode + ymd(start);
    if (shownFor.slice(0, 4) !== key.slice(0, 4) || !keep) { const now = new Date(), shown = days.some((d) => ymd(d) === today()), from = shown && (now.getHours() < 7 || now.getHours() > 17) ? now.getHours() - 1 : 7; hours.scrollTop = Math.max(0, from) * hourPx() - 8; } else hours.scrollTop = keep;
    shownFor = key;
  }
  const hourPx = () => (hours.querySelector('.cal-time-body')?.offsetHeight || 1152) / 24;
  function tick() { const line = hours.querySelector('.cal-now'), now = new Date(); if (line) line.style.setProperty('--t', String(now.getHours() + now.getMinutes() / 60)); }
  // Minuit passé, « aujourd'hui » a changé.
  let shownDay = today();
  const clock = setInterval(() => { if (!root.isConnected) return clearInterval(clock); if (shownDay !== today()) { shownDay = today(); load(); } else tick(); return undefined; }, 60e3);
  await load();
}
