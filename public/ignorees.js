// Conversations ignorées : reconnaître ce qui les continue. Partagé par l'interface (ignore.js) et par le serveur
// (lib/watch.js), qui les écarte aussi Harfang fermé, pour les comptes à l'écoute ; rien ici ne dépend du navigateur.
// Une conversation ignorée : { a: « compte|numéro JMAP », t: [numéros de conversation], m: [Message-ID], s: objet, at: date }.

export const IGNORE_PROPS = ['threadId', 'mailboxIds', 'keywords', 'messageId', 'inReplyTo', 'references'];

// Par son numéro de conversation, ou parce que le message répond à l'un des siens.
export function matchOf(list, m) {
  const refs = [...(m?.inReplyTo || []), ...(m?.references || [])];
  return (Array.isArray(list) ? list : []).find((x) => x && ((x.t || []).includes(m.threadId) || refs.some((r) => (x.m || []).includes(r)))) || null;
}

// L'objet d'une conversation, sans les « Re : », « TR: », « AW: »… qu'ont ajoutés les réponses et les transferts.
export const topicOf = (subject) => String(subject || '').replace(/^\s*(?:(?:re|ré|rép|aw|antw?|sv|vs|rif|odp|ynt|vá|res|tr|fw|fwd|wg|rv|enc|vl|vb|doorst|pd)\s*(?:\[\d+\])?\s*[:：]\s*)+/i, '').trim();

// Celles d'un compte JMAP : les réglages d'un compte de courriel n'ont que les siennes, mais un serveur peut en offrir plusieurs.
export const ignoredIn = (list, accountId) => (Array.isArray(list) ? list : []).filter((x) => typeof x?.a === 'string' && x.a.endsWith('|' + accountId));
