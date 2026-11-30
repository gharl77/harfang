// Agenda : vue mensuelle et liste, création et modification d'événements simples
// (JMAP pour les calendriers, format JSCalendar). Les événements récurrents sont affichés, pas modifiés.
import { h, icon, ibtn, t, toast, dialog, confirmDialog, locale } from './ui.js';
import { jmap, ref, CAP } from './jmap.js';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const upFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function durationMs(iso) {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || '');
  if (!m) return 0;
  return ((((+m[1] || 0) * 7 + (+m[2] || 0)) * 24 + (+m[3] || 0)) * 60 + (+m[4] || 0)) * 60e3 + (+m[5] || 0) * 1000;
}
function durationIso(ms) {
  const min = Math.max(0, Math.round(ms / 60e3));
  const d = Math.floor(min / 1440), hh = Math.floor((min % 1440) / 60), mm = min % 60;
  return 'P' + (d ? d + 'D' : '') + (hh || mm || !d ? 'T' + (hh ? hh + 'H' : '') + (mm || !hh ? mm + 'M' : '') : '');
}
// Heure « murale » d'un fuseau → instant réel.
function zoned(local, tz) {
  const [y, mo, d, hh, mi, s] = local.split(/[-T:]/).map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, hh || 0, mi || 0, s || 0);
  if (!tz || tz === LOCAL_TZ) return new Date(y, mo - 1, d, hh || 0, mi || 0, s || 0);
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(asUtc)).map((x) => [x.type, x.value]));
    const seen = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return new Date(asUtc - (seen - asUtc));
  } catch { return new Date(y, mo - 1, d, hh || 0, mi || 0, s || 0); }
}
function spanOf(e) {
  const allDay = !!e.showWithoutTime;
  const start = e.utcStart && !allDay ? new Date(e.utcStart) : zoned(e.start, allDay ? null : e.timeZone);
  const end = new Date(start.getTime() + (durationMs(e.duration) || (allDay ? 86400e3 : 0)));
  return { start, end, allDay };
}

// Lit le premier événement d'un fichier iCalendar (invitation reçue par courriel).
export function parseIcs(text) {
  const lines = String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const ev = {};
  let method = '', depth = 0, seen = false;
  for (const line of lines) {
    const m = /^([^:;]+)((?:;[^:]*)?):(.*)$/.exec(line);
    if (!m) continue;
    const name = m[1].toUpperCase(), val = m[3];
    if (name === 'METHOD') method = val.toUpperCase();
    if (name === 'BEGIN') { if (val.toUpperCase() === 'VEVENT' && !seen) { seen = true; depth = 1; } else if (depth) depth++; continue; }
    if (name === 'END') { if (depth) depth--; if (seen && !depth) break; continue; }
    if (depth === 1 && !ev[name]) ev[name] = { params: m[2], val };
  }
  if (!ev.DTSTART) return null;
  const txt = (k) => (ev[k]?.val || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
  const point = (p) => {
    const d = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(p.val.trim());
    if (!d) return null;
    if (!d[4]) return { local: `${d[1]}-${d[2]}-${d[3]}T00:00:00`, tz: null, allDay: true };
    const local = `${d[1]}-${d[2]}-${d[3]}T${d[4]}:${d[5]}:${d[6] || '00'}`;
    if (d[7]) { const u = new Date(local + 'Z'); return { local: `${ymd(u)}T${hm(u)}:00`, tz: LOCAL_TZ, allDay: false }; }
    let tz = /TZID=("?)([^;:"]+)\1/i.exec(p.params)?.[2] || LOCAL_TZ;
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = LOCAL_TZ; }
    return { local, tz, allDay: false };
  };
  const a = point(ev.DTSTART);
  if (!a) return null;
  const startDate = zoned(a.local, a.tz);
  const b = ev.DTEND && point(ev.DTEND);
  let ms = b ? zoned(b.local, b.tz) - startDate : durationMs(ev.DURATION?.val);
  if (!(ms > 0)) ms = a.allDay ? 86400e3 : 3600e3;
  const org = ev.ORGANIZER;
  return {
    method, uid: txt('UID'), title: txt('SUMMARY'), location: txt('LOCATION'), description: txt('DESCRIPTION'),
    start: a.local, timeZone: a.tz, allDay: a.allDay, duration: a.allDay ? `P${Math.max(1, Math.round(ms / 86400e3))}D` : durationIso(ms),
    startDate, endDate: new Date(startDate.getTime() + ms),
    organizer: org ? { name: (/CN=("?)([^;:"]+)\1/i.exec(org.params)?.[2] || '').trim(), email: org.val.replace(/^mailto:/i, '') } : null,
  };
}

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
  const modeBtn = (key, label) => h('button.chipbtn', { type: 'button', 'aria-pressed': String(st.mode === key), onclick: () => { st.mode = key; if (key === 'week') st.week = addDays(st.month.getMonth() === new Date().getMonth() ? today0() : st.month, 0), st.week = addDays(st.week, -st.week.getDay()); modes.replaceChildren(modeBtn('month', t('Mois')), modeBtn('week', t('Semaine'))); load(); } }, label);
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

  async function load() {
    const m = st.mode === 'week' ? `${fmtShort.format(st.week)} – ${fmtShort.format(addDays(st.week, 6))}` : fmtMonth.format(st.month);
    title.textContent = m.charAt(0).toUpperCase() + m.slice(1);
    document.title = `${t('Agenda')} — Harfang`;
    const from = first(), to = addDays(from, span());
    const query = (expand) => jmap([
      ['Calendar/get', { accountId: ctx.accountId(), ids: null }, 'c'],
      ['CalendarEvent/query', { accountId: ctx.accountId(), filter: { after: from.toISOString().slice(0, 19) + 'Z', before: to.toISOString().slice(0, 19) + 'Z' }, ...(expand ? { expandRecurrences: true, timeZone: LOCAL_TZ } : {}), limit: 500 }, 'q'],
      ['CalendarEvent/get', { accountId: ctx.accountId(), '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e'],
    ], [CAP.calendars]);
    try {
      let r;
      try { r = await query(true); } catch { r = await query(false); }
      st.cals = r.c.list;
      st.events = r.e.list.map((e) => ({ e, ...spanOf(e) })).sort((a, b) => a.start - b.start);
    } catch (e) { ctx.fail(e); st.events = []; }
    paint();
  }
  const eventsOn = (day) => { const a = day.getTime(), b = addDays(day, 1).getTime(); return st.events.filter((x) => x.start.getTime() < b && x.end.getTime() > a && !(x.allDay && x.end.getTime() === a)); };
  const chip = (x) => h('button.cal-ev', { type: 'button', style: `--c:${colorOf(x.e)}`, class: x.allDay ? 'is-allday' : '', title: x.e.title || '',
    onclick: (ev) => { ev.stopPropagation(); edit(x); } }, !x.allDay && h('time', fmtTime.format(x.start)), h('span', x.e.title || t('(sans titre)')));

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
        'aria-label': fmtDay.format(day), onclick: () => edit(null, day), onkeydown: (ev) => { if (ev.key === 'Enter') edit(null, day); } },
      h('span.cal-num', String(day.getDate())), evs.slice(0, weekly ? 40 : 3).map(chip), !weekly && evs.length > 3 && h('span.cal-more', t('+{0} autres', evs.length - 3))));
    }
    grid.replaceChildren(...cells);
    agenda.replaceChildren(...(days.length ? days.map(([day, evs]) => h('section.cal-agenda-day', { class: ymd(day) === today ? 'is-today' : '' }, h('h3', upFirst(fmtDay.format(day))), evs.map(chip)))
      : [h('div.empty', icon('calendar', 44), h('p', weekly ? t('Aucun événement cette semaine') : t('Aucun événement ce mois-ci')))]));
  }

  async function edit(x, day) {
    const e = x?.e;
    const recurring = !!(e && (e.recurrenceRules?.length || e.recurrenceRule || e.recurrenceId || e.baseEventId));
    const s0 = x ? x.start : new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.min(23, new Date().getHours() + 1), 0);
    const e0 = x ? (x.allDay ? addDays(x.end, -1) : x.end) : new Date(s0.getTime() + 3600e3);
    const f = (type, value = '') => h('input.field', { type, value, disabled: recurring });
    const name = f('text', e?.title || ''), d1 = f('date', ymd(s0)), t1 = f('time', hm(s0)), d2 = f('date', ymd(e0)), t2 = f('time', hm(e0)), place = f('text', Object.values(e?.locations || {})[0]?.name || '');
    const allDay = h('input.check', { type: 'checkbox', checked: !!x?.allDay, disabled: recurring, onchange: () => { t1.hidden = t2.hidden = allDay.checked; } });
    t1.hidden = t2.hidden = allDay.checked;
    const desc = h('textarea.field', { rows: 3, disabled: recurring }, e?.description || '');
    const cal = h('select.field', { disabled: recurring }, st.cals.map((c) => h('option', { value: c.id, selected: e ? !!e.calendarIds?.[c.id] : !!c.isDefault }, c.name)));
    const when = () => JSON.stringify([allDay.checked, d1.value, d2.value, ...(allDay.checked ? [] : [t1.value, t2.value])]), asOpened = when();
    name.required = true; name.placeholder = t('Ajouter un titre');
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
        row(t('Début'), d1, t1), row(t('Fin'), d2, t2), h('label.stack', h('span', t('Lieu')), place),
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
    };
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
      await jmap([['CalendarEvent/set', { accountId: ctx.accountId(), ...(e ? { update: { [e.id]: props } } : { create: { n: { '@type': 'Event', ...props } } }) }, 's']], [CAP.calendars]);
      toast(t('Événement enregistré'));
      load();
    } catch (err) { ctx.fail(err); }
  }
  await load();
}
