// Partager ses disponibilités : quelques moments libres de l'agenda, écrits dans le message qu'on rédige. C'est du texte, qu'on
// relit avant d'envoyer : l'agenda lui-même n'est montré à personne.
import { CAP, api, bind, has, ref } from './jmap.js';
import { spread } from './recur.js';
import { LOCAL_TZ, addDays, dayOf, spanOf } from './caltime.js';
import { dialog, escapeHtml, h, locale, prefs, savePrefs, t } from './ui.js';

const QUARTER = 15 * 60e3;
const up = (ms) => Math.ceil(ms / QUARTER) * QUARTER, down = (ms) => Math.floor(ms / QUARTER) * QUARTER;
const mailOf = (p) => String(p?.email || p?.sendTo?.imip || '').replace(/^mailto:/i, '').toLowerCase();

// Ce qui occupe : un événement annulé, marqué « libre », ou décliné ne compte pas ; une journée entière (un congé, un
// anniversaire) compte seulement si elle se dit occupée.
export function busy(e, me = []) {
  if (e.status === 'cancelled' || e.freeBusyStatus === 'free') return false;
  if (e.showWithoutTime && e.freeBusyStatus !== 'busy') return false;
  const mine = Object.values(e.participants || {}).find((p) => me.includes(mailOf(p)));
  return mine?.participationStatus !== 'declined';
}
// Les moments libres, jour par jour : entre « from » et « to » heures (en minutes depuis minuit), les jours de « days »
// (0 : dimanche), en morceaux d'au moins « length » ms, arrondis au quart d'heure. « taken » : les moments occupés [début, fin].
export function freeTimes(taken, { start, count, from = 540, to = 1020, days = [1, 2, 3, 4, 5], length = 3600e3, now = Date.now() }) {
  const out = [];
  for (let i = 0, d = dayOf(new Date(start)); i < count; i++, d = addDays(d, 1)) {
    if (!days.includes(d.getDay())) continue;
    const open = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, from).getTime(), close = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, to).getTime();
    let a = up(Math.max(open, now + QUARTER));
    for (const [x, y] of taken.filter(([x, y]) => y > a && x < close).sort((p, q) => p[0] - q[0])) {
      if (down(x) - a >= length) out.push([a, down(x)]);
      a = Math.max(a, up(y));
    }
    if (close - a >= length) out.push([a, close]);
  }
  return out;
}
// Les événements de la période : ceux des agendas du compte ouvert, et ceux des agendas abonnés.
async function takenBetween(from, to, me, accountId) {
  const stamp = (ms) => new Date(ms).toISOString().slice(0, 19) + 'Z', list = [];
  if (has(CAP.calendars) && accountId) {
    const run = bind();
    const query = (expand) => run([['CalendarEvent/query', { accountId, filter: { after: stamp(from), before: stamp(to) }, ...(expand ? { expandRecurrences: true, timeZone: LOCAL_TZ } : {}), limit: 1000 }, 'q'],
      ['CalendarEvent/get', { accountId, '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']], [CAP.calendars]);
    const r = await query(true).catch((e) => { if (e.auth || e.net) throw e; return query(false); });
    list.push(...spread(r.e.list, from, to, LOCAL_TZ));
  }
  try {
    const iso = (ms) => encodeURIComponent(new Date(ms).toISOString()), r = await api(`/api/feeds/events?after=${iso(from)}&before=${iso(to)}`);
    list.push(...spread(r.events || [], from, to, LOCAL_TZ));
  } catch { /* sans agendas abonnés */ }
  return list.filter((e) => e.start && busy(e, me)).map((e) => { const s = spanOf(e); return [s.start.getTime(), s.end.getTime()]; });
}

const zoneName = () => new Intl.DateTimeFormat(locale(), { timeZoneName: 'long' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value || LOCAL_TZ;
export function slotText([a, b]) {
  const day = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }), time = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' });
  return t('{0}, de {1} à {2}', day.format(a), time.format(a), time.format(b));
}
// Le texte inséré : une liste, et le fuseau des heures données.
export const slotsHtml = (slots) => `<p>${escapeHtml(t('Voici des moments où je suis libre :'))}</p><ul>${slots.map((s) => `<li>${escapeHtml(slotText(s))}</li>`).join('')}</ul>`
  + `<p>${escapeHtml(t('(Heures : {0}.)', zoneName()))}</p>`;

// La fenêtre : la durée voulue, la période, les heures ; puis les moments trouvés, à cocher. Rend le HTML à insérer, ou null.
// « me » : les adresses de la personne (une invitation qu'elle a déclinée ne l'occupe pas).
export async function pickSlots({ me = [], accountId = '' } = {}) {
  const hours = Array.from({ length: 17 }, (_, i) => i + 6), time = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' });
  const hourOpt = (sel, v) => h('option', { value: String(v * 60), selected: Number(sel) === v * 60 }, time.format(new Date(2026, 0, 1, v)));
  const choose = (key, opts, label) => h('select.field', { 'aria-label': label, onchange: (e) => { prefs[key] = e.target.value; savePrefs(); paint(); } }, opts);
  const len = choose('availLength', [['30', t('30 minutes')], ['60', t('1 heure')], ['90', t('1 h 30')], ['120', t('2 heures')]].map(([v, l]) => h('option', { value: v, selected: prefs.availLength === v }, l)), t('Durée'));
  const span = choose('availSpan', [['3', t('Les 3 prochains jours')], ['7', t('Les 7 prochains jours')], ['14', t('Les 2 prochaines semaines')]].map(([v, l]) => h('option', { value: v, selected: prefs.availSpan === v }, l)), t('Période'));
  const from = choose('availFrom', hours.map((v) => hourOpt(prefs.availFrom, v)), t('À partir de'));
  const to = choose('availTo', hours.map((v) => hourOpt(prefs.availTo, v)), t('Jusqu’à'));
  const list = h('div.avail-list', { 'aria-live': 'polite' }, h('p.muted', t('Lecture de l’agenda…')));
  let slots = [], seq = 0, taken = null, readFor = 0;
  async function paint() {
    const n = ++seq, now = Date.now(), count = Number(prefs.availSpan) || 7, end = addDays(dayOf(new Date()), count + 1).getTime();
    try {
      if (!taken || readFor < end) { taken = await takenBetween(now, end, me, accountId); readFor = end; }
    } catch (e) { if (n === seq) list.replaceChildren(h('p.muted', t('L’agenda n’a pas pu être lu : {0}', t(e.message)))); return; }
    if (n !== seq) return;
    const a = Number(prefs.availFrom) || 540, b = Math.max(a + 30, Number(prefs.availTo) || 1020);
    slots = freeTimes(taken, { start: now, count, from: a, to: b, length: (Number(prefs.availLength) || 60) * 60e3, now });
    // Cochés d'avance : les premiers, deux par jour au plus, six en tout.
    const perDay = new Map();
    const checks = slots.map((s) => { const k = new Date(s[0]).toDateString(), n2 = (perDay.get(k) || 0) + 1; perDay.set(k, n2); return n2 <= 2; });
    let left = 6;
    list.replaceChildren(...(slots.length ? slots.map((s, i) => h('label.inline.avail-slot', h('input', { type: 'checkbox', value: String(i), checked: checks[i] && left-- > 0 }), h('span', slotText(s))))
      : [h('p.muted', t('Aucun moment libre assez long dans cette période.'))]));
  }
  const ok = await dialog({
    title: t('Partager mes disponibilités'), wide: true,
    body: h('div.stackgap.avail',
      h('p.muted', t('Harfang cherche dans votre agenda les moments libres, et les écrit dans le message. Relisez-les avant d’envoyer.')),
      h('div.avail-pick', h('label.stack', h('span', t('Durée')), len), h('label.stack', h('span', t('Période')), span),
        h('label.stack', h('span', t('À partir de')), from), h('label.stack', h('span', t('Jusqu’à')), to)),
      list),
    ok: t('Insérer'),
    onOpen: () => { paint(); },
  });
  const chosen = [...list.querySelectorAll('input:checked')].map((x) => slots[Number(x.value)]).filter(Boolean);
  return ok && chosen.length ? slotsHtml(chosen) : null;
}
