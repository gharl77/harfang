// Ce que l'agenda réunit : les calendriers du compte ouvert, ceux des autres comptes, les agendas abonnés, les anniversaires des
// contacts. Chaque source se lit à part : celle qui tarde, ou qui manque, n'arrête pas les autres.
import { CAP, allCards, api, bind, has, jmap, ref } from './jmap.js';
import { L } from './local.js';
import { spread } from './recur.js';
import { LOCAL_TZ } from './caltime.js';
import { t } from './ui.js';

const STALE = 10 * 60e3;
const stamp = (d) => new Date(d).toISOString().slice(0, 19) + 'Z';
// Une source : { key, title, cals, ctx (de quoi y écrire ; rien : on ne fait que la lire), read(de, à) → événements, all(de, à) → les
// mêmes sans déplier les séries, open(x) : ce que fait un clic, s'il ne s'agit pas d'un événement ordinaire }.
function accountSource(key, title, ctx) {
  const src = { key, title, ctx, cals: [] }, ask = (calls) => ctx.run(calls, [CAP.calendars]);
  const query = (from, to, expand, limit) => { const accountId = ctx.accountId(); return ask([
    ['Calendar/get', { accountId, ids: null }, 'c'],
    ['CalendarEvent/query', { accountId, filter: { after: stamp(from), before: stamp(to) }, ...(expand ? { expandRecurrences: true, timeZone: LOCAL_TZ } : expand === false ? { expandRecurrences: false } : {}), limit }, 'q'],
    ['CalendarEvent/get', { accountId, '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']]); };
  // Un serveur peut refuser qu'on lui dise de déplier les séries, ou de ne pas le faire.
  const either = async (one, other) => { try { return await one(); } catch (e) { if (e.auth || e.net) throw e; return other(); } };
  src.read = async (from, to) => {
    const r = await either(() => query(from, to, true, 1000), () => query(from, to, null, 1000));
    src.cals = r.c.list;
    // Un serveur qui ne déplie pas les séries : on le fait ici.
    return spread(r.e.list, from.getTime(), to.getTime(), LOCAL_TZ);
  };
  src.all = async (from, to) => { const r = await either(() => query(from, to, false, 3000), () => query(from, to, null, 3000)); src.cals = r.c.list; return r.e.list; };
  return src;
}
// Le compte ouvert. « key » : le compte, avec des comptes locaux ; rien, s'il n'y en a qu'un.
export const mainSource = (ctx) => (has(CAP.calendars) ? accountSource(L.on ? L.active?.id || '' : '', L.on ? L.active?.title || '' : '', ctx) : null);

// Les autres comptes de la personne : ce qu'il faut pour leur parler sans les ouvrir.
const reached = new Map(); // compte → { at, c }
export async function reachAccount(a) {
  const had = reached.get(a.id);
  if (had && Date.now() - had.at < STALE) return had.c;
  const base = `/api/a/${a.id}`, s = await api(base + '/session'), caps = new Set(s.caps), run = Object.assign((calls, extra, opts) => jmap(calls, extra, { base, caps, ...opts }), { base });
  const r = await run([['Identity/get', { accountId: s.accountId }, 'i'], ['Mailbox/get', { accountId: s.accountId }, 'm']], [], { soft: ['i', 'm'] });
  const boxes = r.m?.list || [], ids = r.i?.list?.length ? r.i.list : [{ id: null, name: '', email: s.username }];
  const c = { a, s, caps, run, accountId: s.accountId, boxes, noKeywords: !!r.m?.noKeywords, identities: ids, role: (name) => boxes.find((b) => b.role === name) };
  reached.set(a.id, { at: Date.now(), c });
  return c;
}
export const forgetAccounts = () => reached.clear();
export const otherAccounts = () => (L.on ? L.accounts.filter((a) => a.id !== L.active?.id && !a.needsPassword) : []);
// « base » : le contexte du compte ouvert ; ce qui tient à la personne (son carnet de suggestions…) en vient.
export async function otherSource(a, base) {
  const c = await reachAccount(a);
  if (!c.caps.has(CAP.calendars)) return null;
  return accountSource(a.id, a.title, { ...base, accountId: () => c.accountId, run: c.run, identities: () => c.identities, canSubmit: () => !!c.s.canSubmit, role: c.role });
}

// Les agendas abonnés (voir feeds.js). « later » : ils sont en train d'être relus.
export function feedSource(later = () => {}) {
  const src = { key: 'feeds', title: t('Agendas abonnés'), ctx: null, cals: [], feeds: [] };
  const ask = async (from, to) => {
    const r = await api(`/api/feeds/events?after=${stamp(from)}&before=${stamp(to)}`);
    src.feeds = r.feeds;
    src.cals = r.feeds.map((f) => ({ id: f.id, name: f.name, color: f.color, feed: f, myRights: { mayReadItems: true, mayWriteAll: false } }));
    if (r.refreshing) later();
    return r.events;
  };
  src.read = async (from, to) => spread(await ask(from, to), from.getTime(), to.getTime(), LOCAL_TZ);
  src.all = ask;
  return src;
}

// Les anniversaires, d'après les fiches du carnet. Chaque année a le sien.
const known = new Map(); // compte → { at, list }
export const forgetBirths = () => known.clear();
const two = (n) => String(n).padStart(2, '0');
const bornOn = (d) => { if (d?.utc) { const x = new Date(d.utc); return Number.isNaN(x.getTime()) ? null : { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() }; } return d?.month && d.day ? { year: d.year || 0, month: d.month, day: d.day } : null; };
async function birthsIn(key, run, accountId) {
  const had = known.get(key);
  if (had && Date.now() - had.at < STALE) return had.list;
  const list = (await allCards(run, accountId, ['name', 'emails', 'anniversaries'])).flatMap((c) => {
    const born = Object.values(c.anniversaries || {}).filter((x) => x?.kind === 'birth').map((x) => bornOn(x.date)).find(Boolean);
    return born ? [{ ...born, card: c.id, here: key === '', name: c.name?.full || (c.name?.components || []).map((x) => x.value).join(' ') || Object.values(c.emails || {})[0]?.address || '', email: Object.values(c.emails || {})[0]?.address || '' }] : [];
  });
  known.set(key, { at: Date.now(), list });
  return list;
}
export function birthSource(open) {
  const src = { key: 'births', title: t('Anniversaires'), icon: 'cake', ctx: null, cals: [], open };
  src.read = async (from, to) => {
    const run = bind(), mine = has(CAP.contacts) ? birthsIn('', run, src.accountId()).catch(() => []) : [];
    const lists = await Promise.all([mine, ...otherAccounts().map(async (a) => { try { const c = await reachAccount(a); return c.caps.has(CAP.contacts) ? await birthsIn(a.id, c.run, c.accountId) : []; } catch { return []; } })]);
    const seen = new Set(), people = lists.flat().filter((p) => { const k = `${p.name.toLowerCase()}|${p.month}|${p.day}`; return p.name && !seen.has(k) && seen.add(k); }), out = [];
    src.cals = people.length ? [{ id: 'births', name: t('Anniversaires'), color: '#c2578f', myRights: { mayReadItems: true, mayWriteAll: false } }] : [];
    for (const p of people) for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
      if (p.year && y < p.year) continue;
      // Né un 29 février : le 28, les autres années.
      const day = p.month === 2 && p.day === 29 && new Date(y, 2, 0).getDate() < 29 ? 28 : p.day, start = `${y}-${two(p.month)}-${two(day)}T00:00:00`, at = new Date(y, p.month - 1, day);
      if (at < to && at >= new Date(from.getFullYear(), from.getMonth(), from.getDate())) out.push({ id: `naissance-${p.card}-${y}`, calendarIds: { births: true }, title: p.year && y > p.year ? t('{0}, {1} ans', p.name, y - p.year) : p.name, start, timeZone: null, showWithoutTime: true, duration: 'P1D', person: { ...p, age: p.year ? y - p.year : 0 } });
    }
    return out;
  };
  src.all = async () => { const y = new Date().getFullYear(); return src.read(new Date(y, 0, 1), new Date(y + 1, 11, 31)); };
  return src;
}
