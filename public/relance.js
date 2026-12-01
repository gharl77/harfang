// « Me rappeler si personne ne répond » : c'est noté sur le message envoyé, dans des mots-clés. La page et le serveur (comptes à
// l'écoute) s'en servent de la même façon. Rien ici ne dépend du navigateur.
export const NUDGE = 'harfang-relance';
const DUE = NUDGE + '-due', AT = /^harfang-relance-(\d{9,11})$/;
// Le moment demandé (0 : aucun), et s'il est passé sans réponse.
export const nudgeAt = (e) => { for (const k of Object.keys(e?.keywords || {})) { const m = AT.exec(k); if (m) return Number(m[1]) * 1000; } return 0; };
export const nudgeDue = (e) => !!e?.keywords?.[DUE];
export const nudgeWords = (ms) => ({ [NUDGE]: true, [`${NUDGE}-${Math.floor(ms / 1000)}`]: true });
// Retouches d'un message : ne plus rien rappeler ; c'est le moment ; à plus tard.
export const unnudged = (e) => Object.fromEntries(Object.keys(e?.keywords || {}).filter((k) => k === NUDGE || k.startsWith(NUDGE + '-')).map((k) => ['keywords/' + k, null]));
const set = (words) => Object.fromEntries(Object.keys(words).map((k) => ['keywords/' + k, true]));
export const dueNow = (e) => ({ ...unnudged(e), ...set({ [NUDGE]: true, [DUE]: true }) });
export const laterOn = (e, ms) => ({ ...unnudged(e), ...set(nudgeWords(ms)) });

const time = (e) => Date.parse(e?.sentAt || e?.receivedAt || '') || 0;
const mid = (e) => e?.messageId?.[0] || '';
// Une réponse, ou une relance qu'on a déjà écrite soi-même : un message de la conversation, plus récent, qu'aucune machine n'a écrit.
export function isAnswer(m, e, mine) {
  if (m.id === e.id || m.keywords?.$draft || (mid(m) && mid(m) === mid(e))) return false;
  // Ce à quoi l'on répondait, même une minute plus tôt, n'est pas une réponse.
  if (mid(m) && [...(e.references || []), ...(e.inReplyTo || [])].includes(mid(m))) return false;
  const auto = String(m['header:Auto-Submitted:asText'] || '').trim().toLowerCase();
  if ((auto && auto !== 'no') || /^(?:mailer-daemon|postmaster)@/i.test(m.from?.[0]?.email || '')) return false;
  const own = mine.has((m.from?.[0]?.email || '').toLowerCase());
  return own ? time(m) > time(e) + 60e3 : (Date.parse(m.receivedAt || '') || time(m)) > time(e) - 120e3;
}
const ref = (resultOf, name, path) => ({ resultOf, name, path });
const LIST = ['id', 'threadId', 'keywords', 'subject', 'from', 'to', 'cc', 'receivedAt', 'sentAt', 'messageId', 'inReplyTo', 'references', 'mailboxIds'], ANSWER = ['id', 'threadId', 'from', 'receivedAt', 'sentAt', 'keywords', 'messageId', 'header:Auto-Submitted:asText'];
// Passe en revue ce qui attend une réponse. « call » : un appel JMAP qui rend ses réponses par étiquette ; « places » : les dossiers où
// chercher une réponse hors de la conversation (serveurs IMAP) ; « all » : regarder aussi ce dont l'heure n'est pas venue.
// Rend { due, waiting, fresh } : l'heure est passée, elle ne l'est pas encore, elle vient de l'être.
export async function reviewNudges({ call, accountId, sentId, places = [], mine, now = Date.now(), all = false }) {
  const r = await call([['Email/query', { accountId, filter: { inMailbox: sentId, hasKeyword: NUDGE }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 100 }, 'q'], ['Email/get', { accountId, '#ids': ref('q', 'Email/query', '/ids'), properties: LIST }, 'e']]);
  const list = r.e.list.filter((e) => e.keywords?.[NUDGE]), late = list.filter((e) => !nudgeDue(e) && nudgeAt(e) <= now), look = all ? list : list.filter((e) => nudgeDue(e) || late.includes(e)), done = new Set();
  if (look.length) {
    const t = await call([['Thread/get', { accountId, ids: [...new Set(look.map((e) => e.threadId))] }, 't'], ['Email/get', { accountId, '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: ANSWER }, 'm']]);
    for (const e of look) if (t.m.list.some((m) => m.threadId === e.threadId && isAnswer(m, e, mine))) done.add(e);
    // Un serveur IMAP ne relie que ce qu'on y a déjà lu : au moment de prévenir, on cherche la réponse elle-même.
    for (const e of late.filter((x) => !done.has(x) && mid(x)).slice(0, 10)) for (const box of places) for (let turn = 0, more = !done.has(e); more && turn < 20; turn++) {
      const x = await call([['Email/query', { accountId, filter: { operator: 'AND', conditions: [{ inMailbox: box }, { after: new Date(time(e) - 86400e3).toISOString().slice(0, 19) + 'Z' }, { header: ['In-Reply-To', `<${mid(e)}>`] }] }, limit: 5 }, 'q'], ['Email/get', { accountId, '#ids': ref('q', 'Email/query', '/ids'), properties: ANSWER }, 'm']]).catch(() => null);
      if (x?.m?.list?.some((m) => isAnswer(m, e, mine))) done.add(e);
      more = !done.has(e) && !!x?.q?.searching; // un gros dossier : la recherche se poursuit, on la suit jusqu'au bout
    }
  }
  const fresh = late.filter((e) => !done.has(e)), update = Object.fromEntries([...[...done].map((e) => [e.id, unnudged(e)]), ...fresh.map((e) => [e.id, dueNow(e)])]);
  if (Object.keys(update).length) await call([['Email/set', { accountId, update }, 's']]);
  const left = list.filter((e) => !done.has(e));
  return { due: left.filter((e) => nudgeDue(e) || fresh.includes(e)), waiting: left.filter((e) => !nudgeDue(e) && !fresh.includes(e)), fresh };
}
