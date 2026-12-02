// Les invités d'un événement : qui ils sont, comment on leur écrit, et ce que leurs réponses changent dans l'agenda.
import { CAP, bind, has, ref, upload } from './jmap.js';
import { tidyName } from './parts.js';
import { durationMs, utcToWall } from './ical.js';
import { inviteIcs, replyMime } from './rsvp.js';
import { describeRule, spanOf, whenText, LOCAL_TZ } from './caltime.js';
import { rulesOf } from './recur.js';
import { t } from './ui.js';

// Le compte dont on parle : celui du contexte, sinon celui qui est ouvert.
const runOf = (ctx) => ctx.run || bind();
const bare = (v) => String(v || '').trim().replace(/^mailto:/i, '');
const addrOf = (p) => bare(p?.email || p?.sendTo?.imip || p?.calendarAddress);
// Les deux formes de la norme (RFC 8984, et sa révision) disent la même chose autrement ; CalDAV passe par Harfang.
export function peopleOf(e) {
  const org = bare(e?.replyTo?.imip || e?.organizerCalendarAddress).toLowerCase();
  const list = Object.entries(e?.participants || {}).map(([id, p]) => ({ id, name: tidyName(p?.name || ''), email: addrOf(p), status: p?.participationStatus || 'needs-action', owner: !!p?.roles?.owner || (!!org && addrOf(p).toLowerCase() === org), attendee: !!p?.roles?.attendee || !p?.roles?.owner })).filter((p) => p.email.includes('@'));
  if (org.includes('@') && !list.some((p) => p.owner)) list.unshift({ id: '', name: '', email: org, status: 'accepted', owner: true, attendee: false });
  return list;
}
export const ownerOf = (e) => peopleOf(e).find((p) => p.owner) || null;
export const guestsOf = (e) => peopleOf(e).filter((p) => !p.owner);
// Ce qu'on range dans l'événement. Un invité déjà là garde sa réponse, sauf si l'événement change assez pour qu'on la lui redemande.
export function peopleFor(me, guests, e = null, again = false) {
  const was = new Map(Object.entries(e?.participants || {}).map(([id, p]) => [addrOf(p).toLowerCase(), [id, p]])), out = {};
  let n = 0;
  const free = () => { do n++; while (`p${n}` in out || `p${n}` in (e?.participants || {})); return 'p' + n; };
  const put = (a, roles, status) => {
    const [id, had] = was.get(a.email.toLowerCase()) || [];
    out[id || free()] = had ? { ...had, ...(again && !roles.owner ? { participationStatus: 'needs-action' } : {}) } : { '@type': 'Participant', ...(a.name ? { name: a.name } : {}), email: a.email, sendTo: { imip: 'mailto:' + a.email }, roles, participationStatus: status };
  };
  put(me, { owner: true, attendee: true }, 'accepted');
  for (const g of guests) put(g, { attendee: true }, 'needs-action');
  return { participants: out, replyTo: { imip: 'mailto:' + me.email } };
}
// La révision de la norme : un serveur suit l'une ou l'autre.
export function newerForm({ recurrenceRules, replyTo, participants, ...o }) {
  const map = (x) => x && Object.fromEntries(Object.entries(x).map(([id, p]) => { const { sendTo, ...rest } = p || {}; return [id, sendTo?.imip ? { ...rest, calendarAddress: sendTo.imip } : p]; }));
  return { ...o, ...(recurrenceRules !== undefined ? { recurrenceRule: recurrenceRules?.[0] ?? null } : {}), ...(replyTo !== undefined ? { organizerCalendarAddress: replyTo?.imip ?? null } : {}), ...(participants !== undefined ? { participants: map(participants) } : {}) };
}
// ---------- envoyer ----------
// Un courriel déjà tout écrit : il passe par les brouillons, part, et rejoint les messages envoyés (« keep » : sinon, il s'efface).
export async function sendRaw({ run, accountId, role, identityId, raw, name = 'message.eml', keep = true }) {
  const up = await upload(new File([raw], name, { type: 'message/rfc822' }), run.base), drafts = role('drafts') || role('sent') || role('inbox'), sent = keep && role('sent');
  const id = (await run([['Email/import', { accountId, emails: { r: { blobId: up.blobId, mailboxIds: { [drafts.id]: true }, keywords: { $draft: true, $seen: true } } } }, 'i']])).i.created.r.id;
  try {
    await run([['EmailSubmission/set', { accountId, create: { sub: { identityId, emailId: id } }, ...(sent ? { onSuccessUpdateEmail: { '#sub': { mailboxIds: { [sent.id]: true }, keywords: { $seen: true } } } } : { onSuccessDestroyEmail: ['#sub'] }) }, 'x']]);
  } catch (err) {
    if (err.jmap?.method === 'EmailSubmission/set') run([['Email/set', { accountId, destroy: [id] }, 'd']], [], { soft: ['d'] }).catch(() => {}); // refusé : il n'a pas à rester dans les brouillons
    throw err;
  }
}
const where = (e) => Object.values(e.locations || {})[0]?.name || '';
// Écrit aux invités. « kind » : « new », « change » ou « cancel » ; « me » : l'identité qui invite.
export async function tellGuests(ctx, e, { kind, me, guests, all }) {
  if (!guests.length) return;
  const name = me.name || me.email, title = e.title || t('(sans titre)'), rule = rulesOf(e)[0], s = spanOf(e);
  const head = { new: t('{0} vous invite : {1}', name, title), change: t('{0} a modifié cet événement : {1}', name, title), cancel: t('{0} a annulé cet événement : {1}', name, title) }[kind];
  const text = [head, '', t('Quand : {0}', whenText(s)) + (s.allDay ? '' : ` (${LOCAL_TZ})`), ...(rule ? [t('Se répète : {0}', describeRule(rule))] : []), ...(where(e) ? [t('Lieu : {0}', where(e))] : []), ...(e.description ? ['', e.description] : [])].join('\r\n') + '\r\n';
  const subject = { new: t('Invitation : {0}', title), change: t('Mise à jour : {0}', title), cancel: t('Annulé : {0}', title) }[kind], method = kind === 'cancel' ? 'CANCEL' : 'REQUEST';
  // Chacun, dans le fichier, par sa réponse ; l'organisateur en tête.
  const people = Object.fromEntries([{ ...me, owner: true, status: 'accepted' }, ...all].map((p, i) => ['p' + i, { name: p.name || '', email: p.email, roles: { attendee: true, ...(p.owner ? { owner: true } : {}) }, participationStatus: p.status || 'needs-action' }]));
  const raw = replyMime({ from: { name: me.name || '', email: me.email }, to: guests.map((g) => ({ name: g.name || '', email: g.email })), subject, text, ics: inviteIcs(e, { method, people }), method });
  await sendRaw({ run: runOf(ctx), accountId: ctx.accountId(), role: ctx.role, identityId: me.id, raw, name: 'invitation.eml' });
}
// ---------- leurs réponses ----------
// L'événement de ce numéro, tel que l'agenda le garde ; rien s'il n'y est pas.
export async function findEvent(ctx, uid) {
  if (!uid) return null;
  const r = await runOf(ctx)([['CalendarEvent/query', { accountId: ctx.accountId(), filter: { uid } }, 'q'], ['CalendarEvent/get', { accountId: ctx.accountId(), '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']], [CAP.calendars]);
  const all = (r.e.list || []).filter((x) => x.uid === uid && !x.recurrenceId);
  return all.find((x) => rulesOf(x).length) || all[0] || null;
}
const SAID = { ACCEPTED: 'accepted', DECLINED: 'declined', TENTATIVE: 'tentative' };
// Une réponse reçue par courriel se note dans l'événement, si c'est bien la personne invitée qui l'envoie. Rend vrai si c'est noté.
export async function noteAnswer(ctx, inv, from, start = null) {
  const a = inv.attendees[0], status = SAID[a?.status];
  if (!has(CAP.calendars) || !status || !inv.uid || inv.attendees.length !== 1 || a.email !== String(from?.email || '').toLowerCase() || inv.event.some((x) => x.key === 'RECURRENCE-ID')) return false;
  const e = await findEvent(ctx, inv.uid), p = e && peopleOf(e).find((x) => !x.owner && x.email.toLowerCase() === a.email), owner = e && ownerOf(e);
  if (!p || !p.id || !owner || !ctx.identities().some((i) => i.email?.toLowerCase() === owner.email.toLowerCase())) return false;
  // Une réponse à une version dépassée de l'invitation (un autre moment) ne compte plus.
  const seq = Number(inv.event.find((x) => x.key === 'SEQUENCE')?.value) || 0;
  if (seq < (Number(e.sequence) || 0) && start && start.getTime() !== spanOf(e).start.getTime()) return false;
  if (p.status !== status) await runOf(ctx)([['CalendarEvent/set', { accountId: ctx.accountId(), update: { [e.id]: { [`participants/${p.id.replace(/~/g, '~0').replace(/\//g, '~1')}/participationStatus`]: status } } }, 's']], [CAP.calendars]);
  return true;
}
// ---------- les invitations des autres ----------
// La date d'une série que vise une invitation, à l'heure murale de la série.
const dateOf = (ev, e) => (e.showWithoutTime || ev.rid.allDay ? ev.rid.local.slice(0, 11) + e.start.slice(11) : e.timeZone ? utcToWall(ev.rid.at.getTime(), e.timeZone) : ev.rid.local);
const placeIn = (e) => Object.values(e?.locations || {})[0]?.name || '';
// Ce qui change dans l'agenda : rien (elle y est déjà, ou en plus récent), une date, ou tout l'événement. « ev » : l'invitation lue.
export function inviteChange(ev, e) {
  if (ev.sequence < (Number(e.sequence) || 0)) return null;
  const zone = e.timeZone && !ev.allDay && !e.showWithoutTime ? e.timeZone : null, start = zone ? utcToWall(ev.startDate.getTime(), zone) : ev.start, base = { start, timeZone: zone || ev.timeZone, showWithoutTime: ev.allDay, duration: ev.duration, title: ev.title, description: ev.description, locations: ev.location ? { l1: { '@type': 'Location', name: ev.location } } : null };
  const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null), now = { start: e.start, timeZone: e.timeZone || null, showWithoutTime: !!e.showWithoutTime, title: e.title || '', description: (e.description || '').trim() };
  const diff = Object.fromEntries(Object.entries(base).filter(([k, v]) => (k === 'locations' ? placeIn({ locations: v }) !== placeIn(e) : k === 'duration' ? durationMs(v) !== durationMs(e.duration || '') : k === 'title' ? v && !same(v, now.title) : k === 'description' ? !same((v || '').trim(), now.description) : !same(v ?? null, now[k]))));
  if (ev.rid) {
    if (!rulesOf(e).length && !e.recurrenceOverrides) return null;
    const key = dateOf(ev, e), { timeZone, showWithoutTime, ...patch } = diff;
    if (patch.start === key) delete patch.start;
    else if (start !== key) patch.start = start;
    return same(e.recurrenceOverrides?.[key], patch) ? null : { recurrenceOverrides: { ...e.recurrenceOverrides, [key]: patch } };
  }
  if (ev.rule && !same(rulesOf(e)[0] && [rulesOf(e)[0].frequency, rulesOf(e)[0].interval || 1, rulesOf(e)[0].count, rulesOf(e)[0].until, (rulesOf(e)[0].byDay || []).map((d) => d.day + (d.nthOfPeriod || ''))], [ev.rule.frequency, ev.rule.interval || 1, ev.rule.count, ev.rule.until, (ev.rule.byDay || []).map((d) => d.day + (d.nthOfPeriod || ''))])) diff.recurrenceRules = [ev.rule];
  for (const x of ev.excluded) if (ev.rule && !e.recurrenceOverrides?.[x]?.excluded) diff.recurrenceOverrides = { ...(diff.recurrenceOverrides || e.recurrenceOverrides), [x]: { excluded: true } };
  if (!Object.keys(diff).length) return null;
  return { ...diff, ...(ev.sequence > (Number(e.sequence) || 0) ? { sequence: ev.sequence } : {}) };
}
// Applique ce changement, sous l'une ou l'autre forme de la norme.
export async function applyInvite(ctx, e, change) {
  const send = (o) => runOf(ctx)([['CalendarEvent/set', { accountId: ctx.accountId(), update: { [e.id]: o } }, 's']], [CAP.calendars]), { sequence, ...rest } = change;
  let first = null;
  for (const o of [change, newerForm(change), rest, newerForm(rest)]) { try { return await send(o); } catch (err) { if (err.auth || err.net || !(err.jmap || err.type)) throw err; first ||= err; } }
  throw first;
}
// Une annulation : toute la série, ou la seule date qu'elle vise. Rend « gone », « date », ou rien si elle n'y était pas.
export async function dropInvite(ctx, uid, ev = null) {
  const e = await findEvent(ctx, uid);
  if (!e) return '';
  if (ev?.rid && (rulesOf(e).length || e.recurrenceOverrides)) { await applyInvite(ctx, e, { recurrenceOverrides: { ...e.recurrenceOverrides, [dateOf(ev, e)]: { excluded: true } } }); return 'date'; }
  const r = await runOf(ctx)([['CalendarEvent/set', { accountId: ctx.accountId(), destroy: [e.id] }, 's']], [CAP.calendars], { soft: ['s'] });
  return (r.s?.destroyed || []).length ? 'gone' : '';
}
