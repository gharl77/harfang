// Réponse d'absence : celle du serveur JMAP, sinon celle qu'un script Sieve envoie, sinon celle que Harfang envoie lui-même (comptes
// sans règles). La page n'y voit pas de différence : { on, subject, text, from, to }, les jours étant ceux d'ici.
import { CAP, bind, has } from './jmap.js';
import { loadRules, ownRules, rules, rulesAvailable, saveAway } from './rules.js';
import { awayNow } from './ruleset.js';

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const awayKind = () => (has(CAP.vacation) ? 'jmap' : !rulesAvailable() ? '' : ownRules() ? 'harfang' : 'sieve');
const NONE = { on: false, subject: '', text: '', from: '', to: '' };
// Le serveur compte en temps universel. (Une date gardée par une version d'avant l'était déjà.)
const edge = (day, time) => (day ? new Date(`${day}T${time}`).toISOString().replace(/\.\d+/, '') : null), two = (n) => String(n).padStart(2, '0');
const dayOf = (iso) => { const d = new Date(iso); return !iso ? '' : /T(?:00:00:00|23:59:59)Z$/.test(iso) ? iso.slice(0, 10) : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export async function readAway(accountId) {
  const kind = awayKind();
  if (!kind) return NONE;
  if (kind !== 'jmap') { await loadRules(); return { ...NONE, ...rules().vacation }; }
  const v = (await bind()([['VacationResponse/get', { accountId, ids: ['singleton'] }, 'v']], [CAP.vacation])).v.list[0] || {};
  return { on: !!v.isEnabled, subject: v.subject || '', text: v.textBody || '', from: dayOf(v.fromDate), to: dayOf(v.toDate) };
}
export async function writeAway(accountId, a) {
  if (awayKind() !== 'jmap') return saveAway({ ...a, zone: ZONE });
  await bind()([['VacationResponse/set', { accountId, update: { singleton: { isEnabled: a.on, subject: a.subject || null, textBody: a.text || null, fromDate: edge(a.from, '00:00:00'), toDate: edge(a.to, '23:59:59') } } }, 'v']], [CAP.vacation]);
  return true;
}
// Répond-elle, en ce moment ?
export const isAway = (a) => awayNow({ ...a, zone: ZONE });
