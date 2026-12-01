// « À faire » : un message à traiter, avec son échéance s'il en a une. C'est noté sur lui, dans des mots-clés : le jour, et l'heure si
// on l'a dite, sans fuseau (« le 4 à 14 h » reste le 4 à 14 h, où qu'on soit). La page et le serveur s'en servent de la même façon.
// Rien ici ne dépend du navigateur.
export const TODO = 'harfang-afaire', TOLD = TODO + '-dit';
const AT = /^harfang-afaire-(\d{4})(\d{2})(\d{2})(?:t(\d{2})(\d{2}))?$/, HOUR = 9; // une échéance sans heure se rappelle à neuf heures
export const isTodo = (e) => !!e?.keywords?.[TODO];
export const todoTold = (e) => !!e?.keywords?.[TOLD];
// « 2026-12-04 », « 2026-12-04T14:30 » ; vide : sans échéance.
export function dueOf(e) {
  for (const k of Object.keys(e?.keywords || {})) { const m = AT.exec(k); if (m) return `${m[1]}-${m[2]}-${m[3]}${m[4] ? `T${m[4]}:${m[5]}` : ''}`; }
  return '';
}
const wordFor = (due) => `${TODO}-${due.replace(/[-:]/g, '').toLowerCase()}`;
export const todoWords = (due = '') => ({ [TODO]: true, ...(/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?$/.test(due) ? { [wordFor(due)]: true } : {}) });
// Retouches d'un message : ce n'est plus à faire ; c'est à faire, pour tel moment ; on l'a rappelé.
export const todoDone = (e) => Object.fromEntries(Object.keys(e?.keywords || {}).filter((k) => k === TODO || k.startsWith(TODO + '-')).map((k) => ['keywords/' + k, null]));
export const todoSet = (e, due = '') => ({ ...todoDone(e), ...Object.fromEntries(Object.keys(todoWords(due)).map((k) => ['keywords/' + k, true])) });
export const todoSaid = () => ({ ['keywords/' + TOLD]: true });
// Ce que donnent les mots-clés d'un message, retouchés ainsi.
export function withWords(keywords, patch) {
  const out = { ...keywords };
  for (const [k, v] of Object.entries(patch)) { const w = k.replace(/^keywords\//, ''); if (v) out[w] = true; else delete out[w]; }
  return out;
}
// « now » : l'heure qu'il est ici, « 2026-12-04T14:30 ». Rend « late », « today », « tomorrow », « week » (sept jours), « later » ou « none ».
export function dueGroup(due, now) {
  if (!due) return 'none';
  const today = now.slice(0, 10), day = due.slice(0, 10), gap = Math.round((Date.parse(day) - Date.parse(today)) / 86400e3);
  if (gap < 0 || (due.length > 10 && due < now)) return 'late';
  return gap === 0 ? 'today' : gap === 1 ? 'tomorrow' : gap < 7 ? 'week' : 'later';
}
// Faut-il le rappeler maintenant ? (Pas un moment passé depuis plus d'un jour.)
export function dueNow(due, now) {
  const at = due && (due.length > 10 ? due : `${due}T${String(HOUR).padStart(2, '0')}:00`);
  return !!at && at <= now && Date.parse(now + ':00Z') - Date.parse(at + ':00Z') < 86400e3;
}
// De quoi ranger : le plus pressé d'abord ; ce qui n'a pas d'échéance à la fin. (Dans une journée, ce qui n'a pas d'heure passe devant.)
export const dueKey = (due) => due || '9999';
// L'heure qu'il est dans un fuseau, dite ainsi.
export function wallNow(zone, ms = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone || undefined, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
// Tout ce qui est à faire dans un compte. « call » : un appel JMAP qui rend ses réponses par étiquette. Une recherche longue (IMAP) est
// suivie jusqu'au bout.
export async function readTodos({ call, accountId, skip = [], limit = 500 }) {
  const filter = { operator: 'AND', conditions: [{ hasKeyword: TODO }, ...(skip.length ? [{ inMailboxOtherThan: skip }] : [])] };
  for (let turn = 0; ; turn++) {
    const r = await call([['Email/query', { accountId, filter, sort: [{ property: 'receivedAt', isAscending: false }], limit }, 'q'],
      ['Email/get', { accountId, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['id', 'threadId', 'keywords', 'mailboxIds', 'subject', 'from', 'to', 'receivedAt'] }, 'e']]);
    if (!r.q.searching || turn > 40) return (r.e.list || []).filter(isTodo);
    await new Promise((go) => setTimeout(go, 300));
  }
}
