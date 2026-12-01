// Agenda : vue mensuelle et liste, création et modification d'événements simples
// (JMAP pour les calendriers, format JSCalendar). Les événements récurrents sont affichés, pas modifiés.
import { h, icon, ibtn, t, toast, dialog, confirmDialog, locale } from './ui.js';
import { jmap, ref, CAP } from './jmap.js';
import { readAlarms } from './reminders.js';
import { tidyLine } from './parts.js';
import { durationMs, icsParam, icsStamp, icsText, readInvite, ruleOf, utcToWall, wallToUtc, zoneOf } from './ical.js';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const upFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

function durationIso(ms) {
  const min = Math.max(0, Math.round(ms / 60e3));
  const d = Math.floor(min / 1440), hh = Math.floor((min % 1440) / 60), mm = min % 60;
  return 'P' + (d ? d + 'D' : '') + (hh || mm || !d ? 'T' + (hh ? hh + 'H' : '') + (mm || !hh ? mm + 'M' : '') : '');
}
// Heure « murale » d'un fuseau → instant réel. Un fuseau inconnu vaut celui d'ici.
function zoned(local, tz) {
  const zone = tz && tz !== LOCAL_TZ ? zoneOf(tz) : null, ms = zone ? wallToUtc(local, zone) : null;
  if (ms != null) return new Date(ms);
  const [y, mo, d, hh, mi, s] = local.split(/[-T:]/).map(Number);
  return new Date(y, mo - 1, d, hh || 0, mi || 0, s || 0);
}
// Une journée entière se compte en jours du calendrier : celles du changement d'heure n'ont pas vingt-quatre heures.
const daysOf = (iso) => Math.max(1, Math.round((durationMs(iso) || 86400e3) / 86400e3));
function spanOf(e) {
  const allDay = !!e.showWithoutTime;
  const start = e.utcStart && !allDay ? new Date(e.utcStart) : zoned(e.start, allDay ? null : e.timeZone);
  return { start, end: allDay ? addDays(start, daysOf(e.duration)) : new Date(start.getTime() + durationMs(e.duration)), allDay };
}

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
    startDate: a.at, endDate: a.allDay ? addDays(a.at, days) : new Date(a.at.getTime() + ms),
    repeats: !!ev.RRULE, rule, excluded,
    organizer: org ? { name: tidyLine(icsParam(org.params, 'CN')), email: org.value.trim().replace(/^mailto:/i, '') } : null,
  };
}
// « Chaque semaine (mar., jeu.), 10 fois »
export function describeRule(rule) {
  if (!rule) return t('plusieurs fois');
  const n = rule.interval || 1, every = { daily: [t('chaque jour'), t('tous les {0} jours', n)], weekly: [t('chaque semaine'), t('toutes les {0} semaines', n)], monthly: [t('chaque mois'), t('tous les {0} mois', n)], yearly: [t('chaque année'), t('tous les {0} ans', n)] }[rule.frequency][n > 1 ? 1 : 0];
  const order = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'], name = new Intl.DateTimeFormat(locale(), { weekday: 'short' }), long = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
  const days = rule.frequency === 'weekly' && rule.byDay?.length ? ` (${rule.byDay.map((d) => name.format(new Date(2026, 1, 1 + order.indexOf(d.day)))).join(', ')})` : '';
  return every + days + (rule.count ? ', ' + t('{0} fois', rule.count) : rule.until ? ', ' + t('jusqu’au {0}', long.format(zoned(rule.until, null))) : '');
}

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
export async function mountCalendar(host, ctx) {
  const st = { month: new Date(new Date().getFullYear(), new Date().getMonth(), 1), week: addDays(new Date(new Date().setHours(0, 0, 0, 0)), -new Date().getDay()), mode: 'month', cals: [], events: [] };
  const title = h('h1');
  const grid = h('div.cal-grid', { role: 'grid' });
  const agenda = h('div.cal-agenda');
  const fmtMonth = new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' });
  const fmtDow = new Intl.DateTimeFormat(locale(), { weekday: 'short' });
  const fmtShort = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtDay = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  const fmtTime = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' });
  const today0 = () => new Date(new Date().setHours(0, 0, 0, 0));
  const go = (n) => {
    if (st.mode === 'week') st.week = n === 0 ? addDays(today0(), -new Date().getDay()) : addDays(st.week, 7 * n);
    else st.month = n === 0 ? new Date(new Date().getFullYear(), new Date().getMonth(), 1) : new Date(st.month.getFullYear(), st.month.getMonth() + n, 1);
    load();
  };
  const modeBtn = (key, label) => h('button.chipbtn', { type: 'button', 'aria-pressed': String(st.mode === key), onclick: () => { setMode(key); modes.replaceChildren(modeBtn('month', t('Mois')), modeBtn('week', t('Semaine'))); load(); } }, label);
  // D'un affichage à l'autre, on reste au même moment : la semaine d'aujourd'hui si elle est de ce mois-là, sinon la première ; et le
  // mois de la semaine qu'on regardait.
  function setMode(key) {
    if (key === st.mode) return;
    const now = today0(), same = (d) => d.getFullYear() === st.month.getFullYear() && d.getMonth() === st.month.getMonth();
    if (key === 'week') { const d = same(now) ? now : st.month; st.week = addDays(d, -d.getDay()); }
    else { const mid = addDays(st.week, 3), week = now >= st.week && now < addDays(st.week, 7) ? now : mid; st.month = new Date(week.getFullYear(), week.getMonth(), 1); }
    st.mode = key;
  }
  const modes = h('div.cal-modes', { role: 'group', 'aria-label': t('Affichage') });
  modes.append(modeBtn('month', t('Mois')), modeBtn('week', t('Semaine')));
  host.replaceChildren(h('div.mod',
    h('div.mod-bar', title,
      modes,
      h('div.cal-nav', h('button.btn', { type: 'button', onclick: () => go(0) }, t('Aujourd’hui')), ibtn('chevLeft', t('Précédent'), () => go(-1)), ibtn('chevRight', t('Suivant'), () => go(1))),
      h('button.btn.primary', { type: 'button', onclick: () => edit(null, new Date()) }, icon('plus', 16), h('span', t('Nouvel événement')))),
    grid, agenda));

  const first = () => (st.mode === 'week' ? st.week : addDays(st.month, -st.month.getDay()));
  const span = () => (st.mode === 'week' ? 7 : 42);
  const calOf = (e) => st.cals.find((c) => e.calendarIds?.[c.id]) || st.cals[0];
  const colorOf = (e) => e.color || calOf(e)?.color || '#4353d6';

  let asked = 0;
  async function load() {
    const mine = ++asked;
    const m = st.mode === 'week' ? `${fmtShort.format(st.week)} – ${fmtShort.format(addDays(st.week, 6))}` : fmtMonth.format(st.month);
    title.textContent = m.charAt(0).toUpperCase() + m.slice(1);
    document.title = `${t('Agenda')} — Harfang`;
    const from = first(), to = addDays(from, span());
    const query = (expand) => jmap([
      ['Calendar/get', { accountId: ctx.accountId(), ids: null }, 'c'],
      ['CalendarEvent/query', { accountId: ctx.accountId(), filter: { after: from.toISOString().slice(0, 19) + 'Z', before: to.toISOString().slice(0, 19) + 'Z' }, ...(expand ? { expandRecurrences: true, timeZone: LOCAL_TZ } : {}), limit: 500 }, 'q'],
      ['CalendarEvent/get', { accountId: ctx.accountId(), '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e'],
    ], [CAP.calendars]);
    // La bonne page tout de suite ; ses événements, dès qu'ils arrivent. Une réponse en retard est celle d'une autre page.
    st.waiting = true; paint();
    let r = null, error = null;
    try { r = await query(true).catch((e) => (mine === asked ? query(false) : Promise.reject(e))); } catch (e) { error = e; }
    if (mine !== asked) return;
    st.waiting = false;
    if (error) { ctx.fail(error); st.events = []; } else {
      st.cals = r.c.list;
      st.events = r.e.list.map((e) => ({ e, ...spanOf(e) })).sort((a, b) => a.start - b.start);
    }
    paint();
  }
  const eventsOn = (day) => { const a = day.getTime(), b = addDays(day, 1).getTime(); return st.events.filter((x) => x.start.getTime() < b && (x.end.getTime() > a || (x.start.getTime() === x.end.getTime() && x.start.getTime() >= a))); };
  // Le premier jour, l'heure du début ; le dernier, celle de la fin ; entre les deux, aucune.
  const hourOn = (x, day) => {
    if (x.allDay) return null;
    const a = day.getTime(), b = addDays(day, 1).getTime();
    return x.start.getTime() >= a ? h('time', fmtTime.format(x.start)) : x.end.getTime() < b ? h('time', t('jusqu’à {0}', fmtTime.format(x.end))) : null;
  };
  const gone = (x) => x.e.status === 'cancelled';
  const chip = (x, day, open = () => edit(x)) => h('button.cal-ev', { type: 'button', style: `--c:${colorOf(x.e)}`, class: [x.allDay && 'is-allday', gone(x) && 'is-off'].filter(Boolean).join(' '), title: [gone(x) && t('Annulé'), x.e.title].filter(Boolean).join(' : '),
    onclick: (ev) => { ev.stopPropagation(); open(); } }, hourOn(x, day), gone(x) && h('span.sr', t('Annulé')), h('span', x.e.title || t('(sans titre)')));
  // Un jour chargé : tous ses événements.
  async function showDay(day) {
    let dlg, next = null;
    const then = (fn) => () => { next = fn; dlg.close(); };
    await dialog({ title: upFirst(fmtDay.format(day)), ok: null, cancel: t('Fermer'), onOpen: (d) => { dlg = d; },
      body: h('div.cal-list', eventsOn(day).map((x) => chip(x, day, then(() => edit(x)))), h('button.btn', { type: 'button', onclick: then(() => edit(null, day)) }, icon('plus', 16), h('span', t('Nouvel événement')))) });
    next?.();
  }

  function paint() {
    const today = ymd(new Date()), start = first();
    const cells = [];
    const weekly = st.mode === 'week';
    grid.classList.toggle('is-week', weekly);
    for (let i = 0; i < 7; i++) cells.push(h('div.cal-dow', { role: 'columnheader' }, fmtDow.format(addDays(start, i))));
    const days = [];
    for (let i = 0; i < span(); i++) {
      const day = addDays(start, i), evs = eventsOn(day);
      if ((weekly || day.getMonth() === st.month.getMonth()) && evs.length) days.push([day, evs]);
      cells.push(h('div.cal-day', { role: 'gridcell', tabIndex: 0, class: [!weekly && day.getMonth() !== st.month.getMonth() && 'is-out', ymd(day) === today && 'is-today'].filter(Boolean).join(' '),
        'aria-label': fmtDay.format(day), onclick: () => edit(null, day), onkeydown: (ev) => { if (ev.key === 'Enter' && ev.target === ev.currentTarget) edit(null, day); } },
      h('span.cal-num', String(day.getDate())), evs.slice(0, weekly ? 40 : 3).map((x) => chip(x, day)), !weekly && evs.length > 3 && h('button.cal-more', { type: 'button', 'aria-label': t('{0} : les {1} événements', fmtDay.format(day), evs.length), onclick: (ev) => { ev.stopPropagation(); showDay(day); } }, evs.length === 4 ? t('+1 autre') : t('+{0} autres', evs.length - 3))));
    }
    grid.replaceChildren(...cells);
    agenda.replaceChildren(...(days.length ? days.map(([day, evs]) => h('section.cal-agenda-day', { class: ymd(day) === today ? 'is-today' : '' }, h('h3', upFirst(fmtDay.format(day))), evs.map((x) => chip(x, day))))
      : [h('div.empty', icon('calendar', 44), h('p', st.waiting ? t('Chargement…') : weekly ? t('Aucun événement cette semaine') : t('Aucun événement ce mois-ci')))]));
  }

  async function edit(x, day) {
    const e = x?.e;
    const recurring = !!(e && (e.recurrenceRules?.length || e.recurrenceRule || e.recurrenceId || e.baseEventId));
    const s0 = x ? x.start : new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.min(23, new Date().getHours() + 1), 0);
    const e0 = x ? (x.allDay ? addDays(x.end, -1) : x.end) : new Date(s0.getTime() + 3600e3);
    const f = (type, value = '') => h('input.field', { type, value, disabled: recurring });
    const name = f('text', e?.title || ''), d1 = f('date', ymd(s0)), t1 = f('time', hm(s0)), d2 = f('date', ymd(e0)), t2 = f('time', hm(e0)), place = f('text', Object.values(e?.locations || {})[0]?.name || '');
    const allDay = h('input.check', { type: 'checkbox', checked: !!x?.allDay, disabled: recurring, onchange: () => {
      t1.hidden = t2.hidden = allDay.checked;
      if (!allDay.checked && t1.value === '00:00' && t2.value === '00:00') { t1.value = '09:00'; t2.value = '10:00'; }
      was = wall(d1, t1); check();
    } });
    t1.hidden = t2.hidden = allDay.checked;
    // Le rappel : selon que l'événement a une heure ou non, on ne propose pas les mêmes moments.
    const bell = h('select.field', { disabled: recurring, 'aria-label': t('Rappel') }), had = alertOf(e, !!x?.allDay), bells = (want) => { const all = alertNames(), keys = ['', ...(had === 'keep' ? ['keep'] : []), ...(allDay.checked ? WHOLE : TIMED)]; bell.replaceChildren(...keys.map((k) => h('option', { value: k, selected: k === want }, all[k]))); };
    bells(had);
    allDay.addEventListener('change', () => bells(bell.value === 'keep' ? 'keep' : ''));
    const desc = h('textarea.field', { rows: 3, disabled: recurring }, e?.description || '');
    const cal = h('select.field', { disabled: recurring }, st.cals.map((c) => h('option', { value: c.id, selected: e ? !!e.calendarIds?.[c.id] : !!c.isDefault }, c.name)));
    const when = () => JSON.stringify([allDay.checked, d1.value, d2.value, ...(allDay.checked ? [] : [t1.value, t2.value])]), asOpened = when();
    // La fin suit le début : déplacer un événement ne change pas sa durée.
    const wall = (d, tm) => Date.parse(`${d.value}T${(!allDay.checked && tm.value) || '00:00'}:00Z`);
    let was = wall(d1, t1);
    const check = () => {
      const [a, b] = [wall(d1, t1), wall(d2, t2)], bad = when() !== asOpened && (allDay.checked ? b < a : b <= a);
      for (const el of [d2, t2]) el.setCustomValidity(bad && el === (allDay.checked ? d2 : t2) ? t('La fin doit suivre le début.') : '');
    };
    const follow = () => {
      const at = wall(d1, t1), x = new Date(wall(d2, t2) + at - was), y = x.getUTCFullYear();
      if (y > 0 && y < 10000) { d2.value = x.toISOString().slice(0, 10); if (!allDay.checked) t2.value = x.toISOString().slice(11, 16); }
      if (!Number.isNaN(at)) was = at;
      check();
    };
    for (const el of [d1, t1]) el.addEventListener('input', follow);
    for (const el of [d2, t2]) el.addEventListener('input', check);
    name.required = d1.required = true; name.placeholder = t('Ajouter un titre');
    const row = (label, ...el) => h('label.stack', h('span', label), h('div.two', el));
    let dlg;
    const del = e && !recurring && h('button.btn.danger-text', { type: 'button', onclick: async () => {
      if (!(await confirmDialog(t('Supprimer « {0} » ?', e.title || t('(sans titre)')), t('Cette action est irréversible.'), t('Supprimer')))) return;
      try { await jmap([['CalendarEvent/set', { accountId: ctx.accountId(), destroy: [e.id] }, 's']], [CAP.calendars]); dlg.close(); toast(t('Événement supprimé')); load(); } catch (err) { ctx.fail(err); }
    } }, icon('trash', 16), t('Supprimer'));
    const ok = await dialog({ title: e ? t('Événement') : t('Nouvel événement'), ok: recurring ? null : t('Enregistrer'), cancel: recurring ? t('Fermer') : t('Annuler'),
      onOpen: (d) => { dlg = d; if (!recurring) name.focus(); },
      body: h('div.form-grid', recurring && h('p.banner', icon('info', 16), t('Événement récurrent : il s’affiche ici, mais se modifie dans votre application d’agenda.')),
        h('label.stack', h('span', t('Titre')), name), h('label.inline', allDay, h('span', t('Toute la journée'))),
        row(t('Début'), d1, t1), row(t('Fin'), d2, t2), h('label.stack', h('span', t('Rappel')), bell), h('label.stack', h('span', t('Lieu')), place),
        st.cals.length > 1 && h('label.stack', h('span', t('Calendrier')), cal), h('label.stack', h('span', t('Description')), desc), del) });
    if (!ok || recurring || !name.value.trim() || !d1.value) return;
    const full = allDay.checked;
    const start = new Date(`${d1.value}T${full ? '00:00' : t1.value || '09:00'}:00`);
    let end = new Date(`${d2.value || d1.value}T${full ? '00:00' : t2.value || t1.value || '10:00'}:00`);
    if (full) end = addDays(end, 1);
    if (end <= start) end = new Date(start.getTime() + (full ? 86400e3 : 3600e3));
    const at = place.value.trim(), [spot = 'l1'] = Object.keys(e?.locations || {}), { [spot]: here, ...others } = e?.locations || {};
    const locations = { ...(at ? { [spot]: { '@type': 'Location', ...here, name: at } } : {}), ...others };
    const props = {
      title: name.value.trim(), start: `${ymd(start)}T${full ? '00:00' : hm(start)}:00`, timeZone: full ? null : LOCAL_TZ, showWithoutTime: full,
      duration: full ? `P${Math.round((end - start) / 86400e3)}D` : durationIso(end - start), description: desc.value.trim(),
      locations: Object.keys(locations).length ? locations : null,
      calendarIds: { [cal.value || st.cals[0]?.id]: true },
      ...(bell.value === had ? {} : { alerts: bell.value ? { a1: { '@type': 'Alert', action: 'display', trigger: { '@type': 'OffsetTrigger', offset: bell.value, relativeTo: 'start' } } } : null, useDefaultAlerts: false }),
    };
    if (!e && !bell.value) { delete props.alerts; delete props.useDefaultAlerts; }
    // Un événement existant ne reçoit que ce qui a changé : son fuseau, ses lieux, ses autres détails sont gardés.
    if (e) {
      if (when() === asOpened) for (const k of ['start', 'timeZone', 'showWithoutTime', 'duration']) delete props[k];
      if (props.title === (e.title || '')) delete props.title;
      if (props.description === (e.description || '').trim()) delete props.description;
      if (at === (here?.name || '')) delete props.locations;
      if (e.calendarIds?.[cal.value || st.cals[0]?.id]) delete props.calendarIds;
      if (!Object.keys(props).length) return;
    }
    try {
      const put = (what) => jmap([['CalendarEvent/set', { accountId: ctx.accountId(), ...(e ? { update: { [e.id]: what } } : { create: { n: { '@type': 'Event', ...what } } }) }, 's']], [CAP.calendars]);
      try { await put(props); } catch (err) {
        // Tous les serveurs ne gardent pas les rappels : l'événement, lui, est enregistré quand même.
        if (!('alerts' in props) || err.auth || err.net || !(err.jmap || err.type)) throw err;
        const { alerts, useDefaultAlerts, ...rest } = props;
        if (Object.keys(rest).length) await put(rest);
        toast(t('Événement enregistré, sans son rappel : ce serveur d’agenda ne les garde pas.'), { timeout: 10000 });
        load();
        return;
      }
      toast(t('Événement enregistré'));
      load(); readAlarms(true);
    } catch (err) { ctx.fail(err); }
  }
  await load();
}
