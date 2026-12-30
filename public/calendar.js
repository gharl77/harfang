// Agenda : le mois, la semaine et la journée, en grille ou en liste (JMAP pour les calendriers, format JSCalendar). Il réunit plusieurs
// sources (voir agendas.js).
import { debounce, h, icon, ibtn, t, dialog, locale, menu, prefs, savePrefs, toast, undoLabel } from './ui.js';
import { birthSource, feedSource, mainSource, otherAccounts, otherSource } from './agendas.js';
import { attachDrag } from './caldrag.js';
import { CAP, bind } from './jmap.js';
import { tidyLine } from './parts.js';
import { durationMs, icsParam, icsStamp, icsText, readInvite, ruleOf, utcToWall, wallToUtc, zoneOf } from './ical.js';
import { isSeries, occurrences } from './recur.js';
import { movable, moveEvent, newEvent, openEvent, quickEvent, writable } from './event.js';
import { quickField } from './ajout.js';
import { feedsDialog, subscribe } from './feeds.js';
import { guestsOf } from './guests.js';
import { LOCAL_TZ, addDays, dayOf, describeRule, durationIso, spanOf, upFirst, weekOf, whenText, ymd, zoned } from './caltime.js';
import { plain } from './vcard.js';
export { describeRule };
// Un nouvel événement, sans ouvrir l'agenda : dans un calendrier du compte ouvert, ou d'un autre. Rend faux s'il n'y en a aucun.
export async function makeEvent(ctx, start, fill) {
  const list = (await Promise.all([mainSource(ctx), ...otherAccounts().map((a) => otherSource(a, ctx).catch(() => null))])).filter(Boolean);
  await Promise.all(list.map(async (s) => { try { s.cals = (await s.ctx.run([['Calendar/get', { accountId: s.ctx.accountId(), ids: null }, 'c']], [CAP.calendars])).c.list; } catch (e) { if (e.auth) throw e; } }));
  const asCal = new Map(list.map((s) => [s, { ctx: s.ctx, title: s.title, cals: () => s.cals, reload: () => {}, spots: () => spots }])), spots = list.flatMap((s) => s.cals.filter(writable).map((c) => ({ c, cal: asCal.get(s) })));
  if (!spots.length) return false;
  await newEvent(spots[0].cal, start, { fill });
  return true;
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
  const rule = ev.RRULE ? ruleOf(ev.RRULE.value, a.tz, icsStamp(ev.DTSTART.value)?.local) : null;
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
// « ctx » : { accountId(), run, identities(), canSubmit(), contacts(), role(), fail, feeds : peut-on s'abonner, openContact(id), compose(à),
// openMessage(compte, id), extra : autres sources }.
export async function mountCalendar(host, ctx) {
  ctx.run ||= bind(); // le compte ouvert, jusqu'au bout
  const st = { day: dayOf(new Date()), mode: MODES.includes(prefs.calMode) ? prefs.calMode : 'month', lists: new Map(), waiting: new Set(), failed: new Set() };
  const title = h('h1'), grid = h('div.cal-grid', { role: 'grid' }), hours = h('div.cal-time'), agenda = h('div.cal-agenda'), note = h('p.cal-note', { role: 'status', hidden: true });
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
  // L'ajout rapide : « Dentiste mardi 14 h 30 » (voir ajout.js). Ce qu'il a compris se lit sous le champ avant Entrée.
  const quick = quickField({ kind: 'event', cls: 'cal-quick', placeholder: t('Ajouter : Dentiste mardi 14 h 30'), label: t('Ajouter un événement en mots simples'),
    submit: (r) => quickAdd(r), more: (r) => create(r.start, { title: r.title, place: r.place, allDay: r.allDay, end: r.end, rule: r.rule }) });
  // Sur un téléphone, la barre reste sur deux lignes : le champ n'y paraît que si on le demande (options de l'agenda ; « is-auto » :
  // personne n'a choisi, la largeur décide).
  const quickOn = () => (prefs.calQuick ? prefs.calQuick !== 'off' : !matchMedia('(max-width: 860px)').matches);
  const paintQuick = () => { quick.el.hidden = prefs.calQuick === 'off'; quick.el.classList.toggle('is-auto', !prefs.calQuick); };
  paintQuick();
  const make = h('button.btn.primary', { type: 'button', title: t('Nouvel événement'), 'aria-label': t('Nouvel événement'), onclick: () => create(soon(st.mode === 'month' ? new Date() : st.day)) }, icon('plus', 16), h('span', t('Nouvel événement')));
  const root = h('div.mod.cal',
    h('div.mod-bar', title, quick.el, modes,
      h('div.cal-nav', h('button.btn', { type: 'button', onclick: () => go(0) }, t('Aujourd’hui')), ibtn('chevLeft', t('Précédent'), () => go(-1)), ibtn('chevRight', t('Suivant'), () => go(1)), ibtn('search', t('Chercher dans l’agenda'), () => search()), ibtn('settings', t('Options de l’agenda'), (ev) => options(ev.currentTarget))),
      make),
    note, grid, hours, agenda);
  host.replaceChildren(root);

  // ---------- les sources ----------
  // Le compte ouvert d'abord ; les autres comptes se joignent à lui dès qu'ils répondent.
  const main = mainSource(ctx), feeds = ctx.feeds ? feedSource(() => later()) : null, births = birthSource(openBirth), sources = [main, feeds, births, ...(ctx.extra || [])].filter(Boolean);
  births.accountId = ctx.accountId;
  const asCal = new Map(); // source → de quoi ouvrir, modifier et créer ses événements
  const spots = () => sources.filter((s) => s.ctx).flatMap((s) => s.cals.filter(writable).map((c) => ({ c, cal: calFor(s) })));
  const calFor = (src) => { if (!asCal.has(src)) asCal.set(src, { ctx: src.ctx, title: src.title, cals: () => src.cals, reload: () => { if (root.isConnected) loadOne(src); }, spots }); return asCal.get(src); };
  // Relus par le serveur en ce moment : on redemande un peu plus tard, quelques fois.
  let tries = 0;
  const later = debounce(() => { if (feeds && root.isConnected && tries++ < 4) loadOne(feeds); }, 2500);

  const first = () => (st.mode === 'day' ? st.day : weekOf(st.mode === 'week' ? st.day : monthOf()));
  const span = () => ({ month: 42, week: 7, day: 1 })[st.mode];
  const calOf = (x) => x.src.cals.find((c) => x.e.calendarIds?.[c.id]) || x.src.cals[0];
  const colorOf = (x) => x.e.color || calOf(x)?.color || '#4353d6';
  // Les calendriers qu'on ne veut pas voir. (« hiddenCals » : ceux d'avant, propres au compte ouvert.)
  const keyOf = (src, id) => `${src.key}|${id}`, off = (src, id) => prefs.agendasOff.includes(keyOf(src, id)) || (src === main && prefs.hiddenCals.includes(id));
  const hidden = (x) => { const ids = Object.keys(x.e.calendarIds || {}); return ids.length > 0 && ids.every((id) => off(x.src, id)); };
  function toggle(src, id) {
    if (off(src, id)) { prefs.agendasOff = prefs.agendasOff.filter((k) => k !== keyOf(src, id)); if (src === main) prefs.hiddenCals = prefs.hiddenCals.filter((k) => k !== id); } else prefs.agendasOff = [...prefs.agendasOff, keyOf(src, id)];
    savePrefs(); paint();
  }
  // Une heure ronde, bientôt : celle qu'on propose à un nouvel événement.
  const soon = (day) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.min(23, new Date().getHours() + 1), 0);
  // Un nouvel événement a besoin de savoir dans quel calendrier aller : sur un serveur lent, on attend qu'ils soient lus.
  async function create(at, fill = null) {
    if (!spots().length) { await (st.waiting.size ? st.loading : load()); if (!root.isConnected || (main && st.failed.has(main) && !spots().length)) return; }
    if (!spots().length) return void toast(t('Aucun calendrier sur le serveur'), { error: true });
    newEvent(calFor(sources.find((s) => s.ctx)), at, { fill });
  }
  // Ce que dit la ligne s'enregistre tel quel (on l'a vu sous le champ), puis l'agenda montre ce jour-là ; « Annuler » le retire.
  // Sans moment compris, le formulaire s'ouvre, rempli de ce qui est écrit.
  async function quickAdd(r) {
    if (!r.start) { create(soon(st.mode === 'month' ? new Date() : st.day), { title: r.title, place: r.place }); return true; }
    if (!spots().length) { await (st.waiting.size ? st.loading : load()); if (!root.isConnected) return false; }
    if (!spots().length) { toast(t('Aucun calendrier sur le serveur'), { error: true }); return false; }
    try {
      const made = await quickEvent(calFor(sources.find((s) => s.ctx)), r);
      toast(t('Ajouté à l’agenda : {0}', upFirst(whenText(r))), { timeout: 10000, action: { label: undoLabel(), fn: async () => { try { await made.undo(); toast(t('Événement supprimé')); } catch (e) { ctx.fail(e); } } } });
      const from = first();
      if (root.isConnected && (r.start < from || r.start >= addDays(from, span()))) { st.day = dayOf(r.start); load(); }
      return true;
    } catch (e) { ctx.fail(e); return false; }
  }
  function options(anchor) {
    const pick = (v) => { prefs.weekStart = v; savePrefs(); load(); }, cur = String(prefs.weekStart ?? 'auto');
    const line = (s) => (c) => ({ label: c.name, swatch: c.color || '#4353d6', checked: !off(s, c.id), fn: () => toggle(s, c.id) });
    const accounts = sources.filter((s) => s.ctx && s.cals.length), more = sources.filter((s) => !s.ctx && s !== feeds && s.cals.length);
    // Partager un de ses calendriers, sur un serveur qui le permet (voir partage.js).
    const shares = accounts.filter((s) => s.ctx.share).flatMap((s) => s.cals.filter((c) => s.ctx.share.can(c)).map((c) => ({ label: t('Partager « {0} »…', c.name), icon: 'users', fn: () => s.ctx.share.open(c) })));
    menu(anchor, [
      ...accounts.flatMap((s) => [{ title: accounts.length > 1 ? s.title : t('Calendriers affichés') }, ...s.cals.map(line(s))]),
      ...(more.length ? [{ title: accounts.length ? t('Autres calendriers') : t('Calendriers affichés') }, ...more.flatMap((s) => s.cals.map(line(s)))] : []),
      ...(feeds?.cals.length ? [{ title: t('Agendas abonnés') }, ...feeds.cals.map(line(feeds))] : []),
      accounts.length || more.length || feeds?.cals.length ? '-' : null,
      feeds && { label: t('S’abonner à un agenda…'), icon: 'plus', fn: async () => { if (await subscribe()) { tries = 0; loadOne(feeds); } } },
      feeds?.cals.length > 0 && { label: t('Agendas abonnés…'), icon: 'settings', fn: () => feedsDialog(() => { tries = 0; if (root.isConnected) loadOne(feeds); }) },
      feeds && '-',
      ...(shares.length ? [{ title: t('Partager un calendrier') }, ...shares, '-'] : []),
      { label: t('Ajout rapide en mots simples'), checked: quickOn(), fn: () => { prefs.calQuick = quickOn() ? 'off' : 'on'; savePrefs(); paintQuick(); if (quickOn()) quick.focus(); } },
      '-',
      { title: t('La semaine commence') },
      ...[['auto', t('Selon la région')], ['0', t('Le dimanche')], ['1', t('Le lundi')], ['6', t('Le samedi')]].map(([v, label]) => ({ label, checked: cur === v, fn: () => pick(v) })),
    ]);
  }

  // ---------- lire ----------
  let asked = 0;
  function load() {
    const mine = ++asked, from = first(), to = addDays(from, span());
    tries = 0;
    title.textContent = upFirst(st.mode === 'month' ? fmtMonth.format(monthOf()) : st.mode === 'week' ? `${(from.getFullYear() === addDays(from, 6).getFullYear() ? fmtDayMonth : fmtShort).format(from)} – ${fmtShort.format(addDays(from, 6))}` : fmtFull.format(st.day));
    document.title = `${t('Agenda')} — Harfang`;
    // La bonne page tout de suite ; ses événements, dès qu'ils arrivent. Une réponse en retard est celle d'une autre page.
    st.waiting = new Set(sources); paint();
    const all = sources.map((src) => readOne(src, mine, from, to));
    // Ce qu'il faut pour savoir où écrire ; le reste vient à son rythme.
    st.loading = main ? all[sources.indexOf(main)] : Promise.all(all);
    return st.loading;
  }
  const loadOne = (src) => { st.waiting.add(src); return readOne(src, asked, first(), addDays(first(), span())); };
  async function readOne(src, mine, from, to) {
    const page = st.mode + ymd(from);
    try {
      const list = await src.read(from, to);
      if (mine !== asked) return;
      st.lists.set(src, { page, list: list.map((e) => ({ e, src, ...spanOf(e) })) });
      st.failed.delete(src);
    } catch (error) {
      if (mine !== asked) return;
      st.failed.add(src);
      if (src === main) ctx.fail(error);
      // Une panne n'efface pas la page qu'on relisait.
      if (st.lists.get(src)?.page !== page) st.lists.delete(src);
    }
    st.waiting.delete(src);
    if (root.isConnected) paint();
  }
  let shown = [];
  const eventsOn = (day) => { const a = day.getTime(), b = addDays(day, 1).getTime(); return shown.filter((x) => x.start.getTime() < b && (x.end.getTime() > a || (x.start.getTime() === x.end.getTime() && x.start.getTime() >= a))); };
  // Le premier jour, l'heure du début ; le dernier, celle de la fin ; entre les deux, aucune.
  const hourOn = (x, day) => {
    if (x.allDay) return null;
    const a = day.getTime(), b = addDays(day, 1).getTime();
    return x.start.getTime() >= a ? h('time', fmtTime.format(x.start)) : x.end.getTime() < b ? h('time', t('jusqu’à {0}', fmtTime.format(x.end))) : null;
  };
  const gone = (x) => x.e.status === 'cancelled';
  const series = (x) => !!(x.e.recurrenceId || x.e.recurrenceRules?.length || x.e.recurrenceRule);
  // La marque de la source (tâche, anniversaire) : devant le titre, jamais par-dessus l'heure.
  const mark = (x) => { if (!x.src.icon) return null; const m = icon(x.src.icon, 12); m.classList.add('cal-mark'); return m; };
  let opening = false;
  // Ce qu'une autre source ouvre (une tâche, un courriel à faire) : si elle dit l'avoir changé, on la relit.
  const open = async (x) => { if (opening) return; opening = true; try { if (!x.src.open) await openEvent(calFor(x.src), x); else if ((await x.src.open(x)) === true && root.isConnected) loadOne(x.src); } finally { opening = false; } };
  const owner = new WeakMap(); // élément → l'événement qu'il montre
  const chip = (x, day, fn = () => open(x), more = {}) => {
    const el = h('button.cal-ev', { type: 'button', style: `--c:${colorOf(x)}`, class: [x.allDay && 'is-allday', gone(x) && 'is-off', x.e.done && 'is-off', more.cls].filter(Boolean).join(' '), title: [gone(x) && t('Annulé'), x.e.title].filter(Boolean).join(' : '),
      onclick: (ev) => { ev.stopPropagation(); fn(); } }, mark(x), hourOn(x, day), gone(x) && h('span.sr', t('Annulé')), h('span', x.e.title || t('(sans titre)')), series(x) && icon('refresh', 11), more.grip && h('i.cal-grip', { 'aria-hidden': 'true' }));
    owner.set(el, x);
    return el;
  };
  const can = (x) => !!x.src.ctx && movable(calFor(x.src), x.e);
  // L'événement suit le geste aussitôt ; si rien n'est enregistré, il retourne à sa place.
  async function move(x, to) {
    const list = st.lists.get(x.src)?.list, was = { start: x.start, end: x.end };
    if (list?.includes(x)) { Object.assign(x, to); paint(); }
    const ok = await moveEvent(calFor(x.src), { ...x, ...was }, to);
    if (!ok && list?.includes(x)) { Object.assign(x, was); paint(); }
  }
  const drag = attachDrag(root, { hours, eventOf: (el) => owner.get(el), can, move, make: (a, b) => create(a, { end: b }), rest: () => { if (st.dirty) paint(); } });

  // Un jour chargé : tous ses événements.
  async function showDay(day) {
    let dlg, next = null;
    const then = (fn) => () => { next = fn; dlg.close(); };
    await dialog({ title: upFirst(fmtDay.format(day)), ok: null, cancel: t('Fermer'), onOpen: (d) => { dlg = d; },
      body: h('div.cal-list', eventsOn(day).map((x) => chip(x, day, then(() => open(x)))), h('button.btn', { type: 'button', onclick: then(() => create(soon(day))) }, icon('plus', 16), h('span', t('Nouvel événement')))) });
    next?.();
  }
  async function openBirth(x) {
    const p = x.e.person, act = (ic, label, fn) => h('button.btn', { type: 'button', onclick: () => { next = fn; dlg.close(); } }, icon(ic, 16), h('span', label));
    let next = null, dlg = null;
    await dialog({ title: t('Anniversaire de {0}', p.name), ok: null, cancel: t('Fermer'), onOpen: (d) => { dlg = d; }, body: h('div.ev-card',
      h('div.ev-line', icon('calendar', 17), h('div', h('span', upFirst(fmtFull.format(x.start))), p.age > 0 && h('span.muted', t('{0} ans', p.age)))),
      h('div.ev-acts', p.email && act('compose', t('Écrire'), () => ctx.compose([{ name: p.name, email: p.email }])), p.here && act('users', t('Voir sa fiche'), () => ctx.openContact(p.card)))) });
    next?.();
  }
  const today = () => ymd(new Date());

  // ---------- montrer ----------
  function paint() {
    // Pendant qu'on déplace un événement, la grille ne bouge pas sous le pointeur.
    st.dirty = drag.busy();
    if (st.dirty) return;
    for (const m of MODES) root.classList.toggle('is-' + m, m === st.mode);
    shown = [...st.lists.values()].flatMap((v) => v.list).filter((x) => !hidden(x)).sort((a, b) => a.start - b.start);
    const sick = [...st.failed].filter((s) => s !== main && sources.includes(s)).map((s) => s.title);
    note.hidden = !sick.length; note.textContent = sick.length ? t('N’a pas pu être lu : {0}', sick.join(', ')) : '';
    make.hidden = !main && !spots().length && !st.waiting.size;
    const start = first(), list = [];
    for (let i = 0; i < span(); i++) { const day = addDays(start, i), evs = eventsOn(day); if ((st.mode !== 'month' || day.getMonth() === st.day.getMonth()) && evs.length) list.push([day, evs]); }
    if (st.mode === 'month') { paintMonth(start); hours.replaceChildren(); } else { grid.replaceChildren(); paintHours(start); }
    const none = !sources.some((s) => s.cals.length) && !st.waiting.size && !st.failed.size;
    agenda.replaceChildren(...(list.length ? list.map(([day, evs]) => h('section.cal-agenda-day', { class: ymd(day) === today() ? 'is-today' : '' }, h('h3', upFirst(fmtDay.format(day))), evs.map((x) => chip(x, day))))
      : [h('div.empty', icon('calendar', 44), h('p', st.waiting.size ? t('Chargement…') : none ? t('Aucun calendrier. Abonnez-vous à un agenda par les options.') : st.mode === 'month' ? t('Aucun événement ce mois-ci') : t('Aucun événement cette semaine')))]));
  }
  function paintMonth(start) {
    const cells = [];
    for (let i = 0; i < 7; i++) cells.push(h('div.cal-dow', { role: 'columnheader' }, fmtDow.format(addDays(start, i))));
    for (let i = 0; i < 42; i++) {
      const day = addDays(start, i), evs = eventsOn(day);
      cells.push(h('div.cal-day', { role: 'gridcell', tabIndex: 0, 'data-day': ymd(day), class: [day.getMonth() !== st.day.getMonth() && 'is-out', ymd(day) === today() && 'is-today'].filter(Boolean).join(' '),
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
      return h('div.cal-time-col', { class: ymd(day) === today() ? 'is-today' : '', 'data-day': ymd(day), 'aria-label': upFirst(fmtDay.format(day)), role: 'group',
        onclick: (ev) => { if (ev.target !== ev.currentTarget) return; const half = Math.max(0, Math.min(47, Math.floor((ev.clientY - ev.currentTarget.getBoundingClientRect().top) / ev.currentTarget.offsetHeight * 48))); create(new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(half / 2), (half % 2) * 30)); } },
      evs.map(({ x, a, b, col, n: many }) => {
        const el = chip(x, day, undefined, { cls: [b - a < 0.8 ? 'is-block is-short' : 'is-block', can(x) && 'is-free'].filter(Boolean).join(' '), grip: can(x) && x.end <= addDays(day, 1) });
        for (const [k, v] of Object.entries({ '--t': a, '--d': Math.min(b, 24) - a, '--x': col / many, '--w': 1 / many })) el.style.setProperty(k, String(v));
        return el;
      }), ymd(day) === today() && h('i.cal-now', { 'aria-hidden': 'true' }));
    });
    const tops = days.map((day) => eventsOn(day).filter(whole));
    hours.style.setProperty('--n', String(n));
    hours.replaceChildren(
      h('div.cal-time-top', h('span'), days.map((day) => h('button.cal-time-day', { type: 'button', class: ymd(day) === today() ? 'is-today' : '', disabled: n === 1, title: n > 1 ? t('Voir cette journée') : null, onclick: () => setMode('day', day) }, h('span', fmtDow.format(day)), h('b.cal-num', String(day.getDate())))),
        tops.some((x) => x.length) && [h('span.cal-time-all', t('Journée')), tops.map((evs, i) => h('div.cal-time-all', { 'data-day': ymd(days[i]) }, evs.map((x) => chip(x, days[i]))))]),
      h('div.cal-time-body', h('div.cal-time-hours', { 'aria-hidden': 'true' }, Array.from({ length: 23 }, (_, i) => h('span', { style: `--t:${i + 1}` }, fmtHour.format(new Date(2026, 0, 1, i + 1))))), cols));
    tick();
    // Le début de la journée d'abord ; ensuite, là où on en était.
    const key = st.mode + ymd(start);
    if (shownFor.slice(0, 4) !== key.slice(0, 4) || !keep) { const now = new Date(), here = days.some((d) => ymd(d) === today()), from = here && (now.getHours() < 7 || now.getHours() > 17) ? now.getHours() - 1 : 7; hours.scrollTop = Math.max(0, from) * hourPx() - 8; } else hours.scrollTop = keep;
    shownFor = key;
  }
  const hourPx = () => (hours.querySelector('.cal-time-body')?.offsetHeight || 1152) / 24;
  function tick() { const line = hours.querySelector('.cal-now'), now = new Date(); if (line) line.style.setProperty('--t', String(now.getHours() + now.getMinutes() / 60)); }

  // ---------- chercher ----------
  // Tout ce que l'agenda réunit, d'un an en arrière à deux ans devant ; une série n'y paraît qu'une fois, à sa prochaine date.
  async function search() {
    const now = Date.now(), from = addDays(dayOf(new Date()), -366), to = addDays(dayOf(new Date()), 731), input = h('input.field', { type: 'search', 'aria-label': t('Chercher dans l’agenda'), placeholder: t('Titre, lieu, invité…'), enterkeyhint: 'search', autocomplete: 'off' }), out = h('div.cal-list.cal-found', { 'aria-live': 'polite' });
    let dlg = null, next = null, all = null;
    const text = (e) => plain([e.title, e.description, ...Object.values(e.locations || {}).map((l) => l?.name), ...guestsOf(e).map((g) => `${g.name} ${g.email}`), e.person?.name].filter(Boolean).join(' '));
    const nextDate = (e) => { if (!isSeries(e) || e.recurrenceId) return e; const list = occurrences(e, from.getTime(), to.getTime(), LOCAL_TZ); return list.find((o) => spanOf(o).end.getTime() >= now) || list.at(-1) || null; };
    const show = () => {
      const q = plain(input.value).trim().split(/\s+/).filter(Boolean);
      if (!q.length) return out.replaceChildren();
      if (!all) return out.replaceChildren(h('p.muted', t('Recherche…')));
      const hits = all.filter((x) => q.every((w) => x.text.includes(w))), ahead = hits.filter((x) => x.end.getTime() >= now).sort((a, b) => a.start - b.start), past = hits.filter((x) => x.end.getTime() < now).sort((a, b) => b.start - a.start);
      const line = (x) => { const day = dayOf(x.start), el = chip(x, day, () => { next = () => { setMode('day', day); open(x); }; dlg.close(); }); el.prepend(h('span.cal-when', fmtShort.format(x.start))); return el; };
      return out.replaceChildren(...(hits.length ? [ahead.length > 0 && h('h3', t('À venir')), ...ahead.slice(0, 40).map(line), past.length > 0 && h('h3', t('Passés')), ...past.slice(0, 40).map(line)].filter(Boolean) : [h('p.muted', t('Aucun résultat'))]));
    };
    input.addEventListener('input', debounce(show, 150));
    Promise.all(sources.map(async (src) => { try { return (await src.all(from, to)).map((e) => ({ src, text: text(e), one: nextDate(e) })); } catch { return []; } })).then((lists) => {
      all = lists.flat().filter((x) => x.one).map(({ src, text: words, one }) => ({ e: one, src, text: words, ...spanOf(one) })).filter((x) => !hidden(x));
      show();
    });
    await dialog({ title: t('Chercher dans l’agenda'), ok: null, cancel: t('Fermer'), onOpen: (d) => { dlg = d; input.focus(); }, body: h('div.stackgap', input, out) });
    next?.();
  }

  // Minuit passé, « aujourd'hui » a changé.
  let shownDay = today();
  const clock = setInterval(() => { if (!root.isConnected) return clearInterval(clock); if (shownDay !== today()) { shownDay = today(); load(); } else tick(); return undefined; }, 60e3);
  // Les autres comptes : chacun dès qu'il répond. Celui qui ne répond pas est nommé.
  for (const a of otherAccounts()) {
    otherSource(a, ctx).then((src) => { if (!src || !root.isConnected) return; sources.push(src); loadOne(src); }, (e) => { if (e.auth || !root.isConnected) return; const dead = { key: a.id, title: a.title, cals: [], ctx: null, read: async () => { throw e; }, all: async () => [] }; sources.push(dead); st.failed.add(dead); paint(); });
  }
  await load();
}
