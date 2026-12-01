// Relances : ce qu'on a envoyé et qui attend une réponse (voir relance.js).
import { FULL_PROPS, S, compose, fail, openById, renderRows, role } from './app.js';
import { bind, setEmails } from './jmap.js';
import { laterOn, nudgeAt, nudgeDue, reviewNudges, unnudged } from './relance.js';
import { dialog, fullDate, h, icon, locale, menu, t, toast, who } from './ui.js';

// Le message envoyé garde-t-il les mots-clés ? Il faut qu'il reste une copie, et que le serveur les accepte.
export const nudgeable = () => !S.noKeywords && !!role('sent');
const label = (d) => new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
export function nudgeMenu(anchor, set, now = 0) {
  const at = (days) => { const x = new Date(); x.setDate(x.getDate() + days); x.setHours(9, 0, 0, 0); return x.getTime(); };
  menu(anchor, [
    { title: t('Si personne ne répond d’ici…') },
    ...[[2, t('Deux jours')], [3, t('Trois jours')], [7, t('Une semaine')], [14, t('Deux semaines')]].map(([n, name]) => ({ label: `${name} — ${label(at(n))}`, fn: () => set(at(n)) })),
    { label: t('Choisir la date et l’heure…'), fn: async () => {
      const input = h('input.field', { type: 'datetime-local', required: true, min: new Date(Date.now() - new Date().getTimezoneOffset() * 60e3 + 5 * 60e3).toISOString().slice(0, 16) });
      if (await dialog({ title: t('Me rappeler si personne ne répond'), ok: t('Me rappeler'), body: h('label.stack', h('span', t('Date et heure')), input) }) && input.value) { const ms = new Date(input.value).getTime(); if (ms > Date.now()) set(ms); else toast(t('Choisissez un moment à venir.'), { error: true }); }
    } },
    now ? '-' : null, now ? { label: t('Ne plus me le rappeler'), icon: 'x', fn: () => set(0) } : null,
  ]);
}
export const nudgeLabel = (ms) => t('Rappel si personne ne répond : {0}', new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms));

// ---------- veille ----------
const mine = () => new Set(S.identities.map((i) => (i.email || '').toLowerCase()).filter(Boolean));
async function review(all = false) {
  const run = bind(), accountId = S.acc, box = (r) => role(r)?.id, sentId = box('sent');
  if (!sentId || S.noKeywords) return { due: [], waiting: [], fresh: [] };
  const places = S.session.backend === 'imap' ? (box('all') ? [box('all')] : [box('inbox'), box('archive'), box('trash')].filter(Boolean)) : [];
  return reviewNudges({ call: (calls) => run(calls), accountId, sentId, places, mine: mine(), all });
}
let lookedAt = 0, quietUntil = 0, looking = null; // … la page (S.gen) qu'on est en train de passer en revue
// À l'ouverture, puis de temps en temps : rien à surveiller, on regarde moins souvent.
export async function checkNudges(force = false) {
  const now = Date.now(), gen = S.gen;
  if (!S.started || (!force && (now - lookedAt < 50e3 || now < quietUntil || looking === gen))) return;
  lookedAt = now; looking = gen;
  try {
    const r = await review();
    if (gen !== S.gen) return;
    quietUntil = r.due.length + r.waiting.length ? 0 : now + 9 * 60e3;
    const before = S.nudges || 0;
    S.nudges = r.due.length;
    if (before !== S.nudges && S.view === 'mail') renderRows();
    if (r.fresh.length) toast(r.fresh.length > 1 ? t('{0} messages envoyés sont restés sans réponse.', r.fresh.length) : t('Pas de réponse à « {0} »', r.fresh[0].subject || t('(sans objet)')), { timeout: 15000, action: { label: t('Voir'), fn: () => nudgesDialog() } });
  } catch { /* à la prochaine fois */ } finally { if (looking === gen) looking = null; }
}
export const nudgeSoon = () => { quietUntil = 0; lookedAt = 0; };
export const nudgeNote = () => (S.nudges ? h('p.lh-note.is-due', icon('bell', 16), h('span', S.nudges > 1 ? t('{0} messages envoyés sont restés sans réponse.', S.nudges) : t('Un message envoyé est resté sans réponse.')), h('button.linkbtn', { type: 'button', onclick: () => nudgesDialog() }, t('Voir'))) : null);

// ---------- la liste ----------
export async function nudgesDialog() {
  const box = h('div.acct-list', h('p.muted', t('Chargement…'))), run = bind(), acc = S.acc;
  let dlg = null;
  const patch = async (e, update) => {
    try { await setEmails(run, acc, { update: { [e.id]: update } }); nudgeSoon(); await load(); checkNudges(true); } catch (err) { fail(err); }
  };
  // Relancer : une réponse à son propre message, à ceux à qui il était adressé.
  const again = async (e) => {
    try {
      const r = await run([['Email/get', { accountId: acc, ids: [e.id], properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
      if (!r.e.list[0]) throw new Error('Message introuvable');
      dlg.close();
      compose('replyAll', r.e.list[0]);
    } catch (err) { fail(err); }
  };
  const days = (e) => Math.max(0, Math.floor((Date.now() - (Date.parse(e.sentAt || e.receivedAt) || Date.now())) / 86400e3));
  const row = (e) => {
    const late = nudgeDue(e), people = [...(e.to || []), ...(e.cc || [])].map(who).slice(0, 4).join(', '), since = days(e);
    return h('div.acct-row.is-nudge', { class: late ? 'is-late' : '' },
      h('button.acct-row-text', { type: 'button', title: t('Ouvrir le message'), onclick: () => { dlg.close(); openById(e.id); } }, h('b', e.subject || t('(sans objet)')), h('small', people), h('small', late ? (since > 1 ? t('Sans réponse depuis {0} jours', since) : t('Sans réponse')) : t('Rappel prévu {0}', fullDate(new Date(nudgeAt(e)).toISOString())))),
      h('span.acct-row-acts',
        h('button.btn', { type: 'button', class: late ? 'primary' : '', onclick: () => again(e) }, t('Relancer')),
        h('button.btn', { type: 'button', onclick: (ev) => nudgeMenu(ev.currentTarget, (ms) => patch(e, ms ? laterOn(e, ms) : unnudged(e))) }, t('Plus tard')),
        h('button.btn', { type: 'button', onclick: () => patch(e, unnudged(e)) }, t('Oublier'))));
  };
  async function load() {
    try {
      const r = await review(true), all = [...r.due, ...r.waiting.sort((x, y) => nudgeAt(x) - nudgeAt(y))].map((e) => (r.fresh.includes(e) ? { ...e, keywords: { ...e.keywords, 'harfang-relance-due': true } } : e));
      S.nudges = r.due.length;
      if (S.view === 'mail') renderRows();
      box.replaceChildren(...(all.length ? all.map(row) : [h('p.muted', t('Rien n’attend de réponse. En écrivant un message, la cloche, à côté d’« Envoyer », demande un rappel.'))]));
    } catch (e) { box.replaceChildren(h('p.form-error', t(e.message))); }
  }
  load();
  await dialog({ title: t('Relances'), ok: t('Fermer'), cancel: null, wide: true, body: box, onOpen: (d) => { dlg = d; } });
}
