// Réagir d'un emoji à un message, et voir les réactions des autres (le format de Gmail, voir reaction.js). Une réaction ne se
// montre pas comme un message de plus : elle se lit sous le message auquel elle répond, avec qui l'a envoyée. Elle part comme
// un courriel ordinaire, à tous, avec un texte pour les logiciels qui ne la comprennent pas.
import { LIST_ID, S, UNSUB, fail, isJunk, role, syncSoon } from './app.js';
import { bind, blobText } from './jmap.js';
import { sendRaw } from './guests.js';
import { reactionMime } from './rsvp.js';
import { PICKS, audience, gather, parseReaction, reactable, reactionPart, reactsTo } from './reaction.js';
import { closeMenu, escapeHtml, h, menu, t, toast, who } from './ui.js';

const low = (a) => String(a?.email ?? a ?? '').trim().toLowerCase();
const mine = () => (S.identities || []).map((i) => i.email);
// L'emoji de chaque réaction : connu (une chaîne), pas valable (null), ou en route (absent). Une partie ne se lit qu'une fois.
const seen = new Map();
// Celles qu'on vient d'envoyer, par message visé, en attendant de les retrouver dans la conversation.
const sent = new Map();
const NAMES = { '👍': 'J’aime', '❤️': 'Cœur', '😂': 'Rire', '😮': 'Surprise', '😢': 'Tristesse', '🙏': 'Merci', '🎉': 'Fête', '👏': 'Bravo' };

export function emojiOf(m) {
  const p = reactionPart(m);
  if (!p) return null;
  const v = seen.get(p.blobId);
  if (v === undefined) {
    seen.set(p.blobId, blobText(p.blobId, undefined, p.charset || '').then((text) => { const x = parseReaction(text); seen.set(p.blobId, x); return x; },
      () => { seen.delete(p.blobId); return undefined; })); // le réseau : on réessaiera
    return undefined;
  }
  return v instanceof Promise ? undefined : v;
}
// Les messages d'une conversation qui ne sont que des réactions à un autre de ses messages : ils ne se montrent pas comme des
// messages. Une réaction qui se révèle non valable redevient un message, comme chez Gmail.
export function asReactions(emails) {
  const ids = new Set((emails || []).flatMap((m) => m.messageId || []));
  return new Set((emails || []).filter((m) => reactionPart(m) && ids.has(reactsTo(m)) && emojiOf(m) !== null));
}
export const shownOf = (emails) => { const r = asReactions(emails); return r.size ? emails.filter((m) => !r.has(m)) : emails; };

// Peut-on réagir à ce message, ici ? (Voir « reactable ».)
export function canReact(e) {
  if (!S.session?.canSubmit || S.session.viewing || isJunk(e) || !S.thread) return false;
  const given = (S.thread.emails || []).filter((m) => reactsTo(m) === e.messageId?.[0] && mine().some((x) => low(x) === low(m.from?.[0]))).length;
  return reactable(e, { mine: mine(), list: !!(e[UNSUB]?.length || e[LIST_ID]), given });
}

// Sous un message : ses réactions, par emoji ; la sienne se distingue. Un clic sur celle d'un autre la reprend à son compte.
// « card » redessine ce message ; « thread », toute la conversation (une réaction qui n'était pas valable y redevient un message).
export function reactsRow(e, emails, { card, thread }) {
  const id = e.messageId?.[0];
  if (!id) return null;
  const groups = gather(e, emails, emojiOf, mine());
  const me = (S.identities || [])[0];
  // Envoyée d'ici, pas encore revenue du serveur.
  const gone = (sent.get(id) || []).filter((x) => !groups.some((g) => g.emoji === x && g.mine));
  if (!gone.length) sent.delete(id);
  for (const x of gone) {
    const g = groups.find((y) => y.emoji === x) || (groups.push({ emoji: x, people: [], mine: false }), groups.at(-1));
    g.people.push({ name: me?.name || '', email: me?.email || '' }); g.mine = true;
  }
  const can = canReact(e);
  const row = h('div.reacts', { hidden: !groups.length, role: 'group', 'aria-label': t('Réactions') }, groups.map((g) => {
    const names = g.people.map((p) => (g.mine && mine().some((x) => low(x) === low(p)) ? t('vous') : who(p))).join(', ');
    return h('button.react', { type: 'button', 'aria-pressed': String(g.mine), title: `${g.emoji} ${names}`, 'aria-label': t('{0} : {1}', g.emoji, names), disabled: g.mine || !can,
      onclick: () => react(e, g.emoji, card) }, h('span.react-emoji', g.emoji), g.people.length > 1 && h('span.react-n', String(g.people.length)));
  }));
  const pending = emails.filter((m) => reactsTo(m) === id && reactionPart(m) && emojiOf(m) === undefined).map((m) => seen.get(reactionPart(m).blobId));
  if (pending.length) {
    Promise.all(pending).then((list) => {
      if (list.some((x) => x === null)) return thread();
      if (row.isConnected) row.replaceWith(reactsRow(e, emails, { card, thread }) || h('div.reacts', { hidden: true }));
    });
  }
  return row;
}

// Le choix d'un emoji.
export function pickReaction(e, anchor, redraw) {
  menu(anchor, [], h('div.react-picks', PICKS.map((x) => h('button.menu-item.react-pick', { type: 'button', role: 'menuitem', title: t(NAMES[x]), 'aria-label': t(NAMES[x]),
    onclick: () => { closeMenu(); react(e, x, redraw); } }, x))));
}

const reSubject = (s) => { const x = String(s || '').trim(); return /^(re|ré|rép|aw|antw?|sv|vs|rif|odp|ynt|vá|res)\s*(\[\d+\])?\s*:/i.test(x) ? x : `RE: ${x}`; };
// Elle part tout de suite, à tous (comme « Répondre à tous »), depuis l'adresse qui a reçu le message.
export async function react(e, emoji, redraw) {
  if (!canReact(e)) return;
  const ids = S.identities || [], lists = new Set([...(e.to || []), ...(e.cc || [])].map(low));
  const me = ids.find((i) => lists.has(low(i))) || ids[0];
  if (!me?.id) return fail(new Error('Aucune identité d’envoi n’existe sur le serveur pour ce compte.'));
  const { to, cc } = audience(e, ids.map((i) => i.email));
  if (!to.length && !cc.length) return;
  const id = e.messageId[0], said = t('{0} a réagi à votre message « {1} ».', me.name || me.email, e.subject || t('(sans objet)'));
  const raw = reactionMime({ from: { name: me.name || '', email: me.email }, to: to.length ? to : cc, cc: to.length ? cc : [], subject: reSubject(e.subject), emoji, inReplyTo: id, references: e.references || [],
    text: `${emoji}\r\n\r\n${said}\r\n`, html: `<p style="font-size:32px;line-height:1.2;margin:0 0 8px">${escapeHtml(emoji)}</p><p>${escapeHtml(said)}</p>` });
  (sent.get(id) || sent.set(id, []).get(id)).push(emoji);
  redraw();
  try {
    await sendRaw({ run: bind(), accountId: S.acc, role, identityId: me.id, raw, name: 'reaction.eml' });
    toast(t('Réaction envoyée : {0}', emoji));
    syncSoon();
  } catch (err) {
    sent.set(id, (sent.get(id) || []).filter((x) => x !== emoji));
    redraw();
    fail(err);
  }
}
