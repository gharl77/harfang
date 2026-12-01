// Les invités d'un événement : qui ils sont, comment on leur écrit, et ce que leurs réponses changent dans l'agenda.
import { CAP, bind, has, jmap, ref, upload } from './jmap.js';
import { tidyName } from './parts.js';
import { inviteIcs, replyMime } from './rsvp.js';
import { describeRule, spanOf, whenText, LOCAL_TZ } from './caltime.js';
import { rulesOf } from './recur.js';
import { t } from './ui.js';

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
// Un courriel déjà tout écrit : il passe par les brouillons, part, et rejoint les messages envoyés.
export async function sendRaw({ run, accountId, role, identityId, raw, name = 'message.eml' }) {
  const up = await upload(new File([raw], name, { type: 'message/rfc822' }), run.base), drafts = role('drafts') || role('sent') || role('inbox'), sent = role('sent');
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
  await sendRaw({ run: bind(), accountId: ctx.accountId(), role: ctx.role, identityId: me.id, raw, name: 'invitation.eml' });
}
// ---------- leurs réponses ----------
// L'événement de ce numéro, dans l'agenda. (CalDAV : là où Harfang l'aurait rangé.)
export async function eventIds(ctx, uid) {
  const accountId = ctx.accountId();
  if (ctx.imap()) {
    const c = await jmap([['Calendar/get', { accountId, ids: null }, 'c']], [CAP.calendars]), b64 = (x) => btoa(String.fromCharCode(...new TextEncoder().encode(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), un = (x) => new TextDecoder().decode(Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0)));
    return c.c.list.map((x) => b64(un(x.id).replace(/\/?$/, '/') + encodeURIComponent(uid) + '.ics'));
  }
  const r = await jmap([['CalendarEvent/query', { accountId, filter: { uid } }, 'q'], ['CalendarEvent/get', { accountId, '#ids': ref('q', 'CalendarEvent/query', '/ids'), properties: ['id', 'uid'] }, 'e']], [CAP.calendars]).catch(() => null);
  return (r?.e.list || []).filter((x) => x.uid === uid).map((x) => x.id);
}
const SAID = { ACCEPTED: 'accepted', DECLINED: 'declined', TENTATIVE: 'tentative' };
// Une réponse reçue par courriel se note dans l'événement, si c'est bien la personne invitée qui l'envoie. Rend vrai si c'est noté.
export async function noteAnswer(ctx, inv, from, start = null) {
  const a = inv.attendees[0], status = SAID[a?.status];
  if (!has(CAP.calendars) || !status || !inv.uid || inv.attendees.length !== 1 || a.email !== String(from?.email || '').toLowerCase() || inv.event.some((x) => x.key === 'RECURRENCE-ID')) return false;
  for (const id of await eventIds(ctx, inv.uid)) {
    const e = (await jmap([['CalendarEvent/get', { accountId: ctx.accountId(), ids: [id] }, 'e']], [CAP.calendars]).catch(() => null))?.e.list[0];
    const p = e && peopleOf(e).find((x) => !x.owner && x.email.toLowerCase() === a.email), owner = e && ownerOf(e);
    if (!p || !p.id || !owner || !ctx.identities().some((i) => i.email?.toLowerCase() === owner.email.toLowerCase())) continue;
    // Une réponse à une version dépassée de l'invitation (un autre moment) ne compte plus.
    const seq = Number(inv.event.find((x) => x.key === 'SEQUENCE')?.value) || 0;
    if (seq < (Number(e.sequence) || 0) && start && start.getTime() !== spanOf(e).start.getTime()) return false;
    if (p.status !== status) await jmap([['CalendarEvent/set', { accountId: ctx.accountId(), update: { [id]: { [`participants/${p.id.replace(/~/g, '~0').replace(/\//g, '~1')}/participationStatus`]: status } } }, 's']], [CAP.calendars]);
    return true;
  }
  return false;
}
