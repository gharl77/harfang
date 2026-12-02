// Réactions d'un emoji, au format de Gmail (https://developers.google.com/workspace/gmail/reactions/format) : un courriel qui
// porte une partie « text/vnd.google.email-reaction+json », {"version":1,"emoji":"👍"}, et dont « In-Reply-To » désigne le
// message auquel il réagit. Ce qui le lit, le vérifie et choisit à qui il va ; rien ici ne dépend du navigateur.
export const REACTION = 'text/vnd.google.email-reaction+json';
// Celles qu'on propose.
export const PICKS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉', '👏'];
const RGI = (() => { try { return new RegExp('^\\p{RGI_Emoji}$', 'v'); } catch { return null; } })();
const low = (a) => String(a?.email ?? a ?? '').trim().toLowerCase();

// Exactement un emoji (Unicode TS 51) : teint de peau, drapeaux et familles compris ; pas une lettre, pas deux emoji. Un emoji
// écrit sans son sélecteur de présentation (« ❤ » plutôt que « ❤️ ») compte aussi.
export function oneEmoji(s) {
  if (typeof s !== 'string' || !s || s.length > 40) return false;
  if (RGI) return RGI.test(s) || /^\p{Extended_Pictographic}\uFE0F?$/u.test(s);
  const parts = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)];
  return parts.length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(s);
}
// Le contenu d'une partie de réaction : son emoji, ou null si elle n'est pas valable (le message se lit alors comme un autre).
// « version » doit être le nombre 1 ; « emoji », un seul emoji.
export function parseReaction(text) {
  let o;
  try { o = JSON.parse(String(text ?? '').replace(/^﻿/, '')); } catch { return null; }
  return o && typeof o === 'object' && !Array.isArray(o) && o.version === 1 && oneEmoji(o.emoji) ? o.emoji : null;
}
// La partie de réaction d'un message, si elle n'est pas une pièce jointe.
export const reactionPart = (e) => (e?.attachments || []).find((a) => String(a?.type || '').toLowerCase() === REACTION && a.disposition !== 'attachment') || null;
// Le message auquel il réagit : un seul identifiant, sinon aucun.
export const reactsTo = (e) => (Array.isArray(e?.inReplyTo) && e.inReplyTo.length === 1 ? e.inReplyTo[0] : '');

// Peut-on réagir à ce message ? Ce que Gmail recommande : pas un message de liste de diffusion, pas plus de 20 destinataires
// (À et Cc), pas un message reçu en copie cachée (il faut être dans À ou Cc), pas plus de 20 réactions de sa part. Ni le sien,
// ni un brouillon, ni un message sans identifiant.
export function reactable(e, { mine = [], list = false, given = 0 } = {}) {
  const me = new Set(mine.map(low));
  if (!e?.messageId?.[0] || list || e.keywords?.$draft || (e.from || []).some((a) => me.has(low(a)))) return false;
  const people = new Set([...(e.to || []), ...(e.cc || [])].map(low).filter(Boolean));
  return people.size <= 20 && [...people].some((a) => me.has(a)) && given < 20;
}
// À qui va une réaction : comme « Répondre à tous », sans soi.
export function audience(e, mine = []) {
  const me = new Set(mine.map(low)), seen = new Set();
  const pick = (l) => (l || []).filter((a) => a?.email && !me.has(low(a)) && !seen.has(low(a)) && seen.add(low(a))).map((a) => ({ name: a.name || '', email: a.email }));
  const to = pick(e?.replyTo?.length ? e.replyTo : e?.from);
  return { to, cc: pick([...(e?.to || []), ...(e?.cc || [])]) };
}
// Les réactions à un message, par emoji, dans l'ordre où elles sont arrivées. « emojiOf(m) » : l'emoji d'une réaction, s'il est
// connu. Une personne ne compte qu'une fois par emoji.
export function gather(target, emails, emojiOf, mine = []) {
  const id = target?.messageId?.[0], me = new Set(mine.map(low)), out = new Map();
  if (!id) return [];
  const list = (emails || []).filter((m) => m !== target && reactsTo(m) === id && reactionPart(m)).sort((x, y) => String(x.receivedAt).localeCompare(String(y.receivedAt)));
  for (const m of list) {
    const emoji = emojiOf(m), from = m.from?.[0];
    if (!emoji || !from?.email) continue;
    const g = out.get(emoji) || out.set(emoji, { emoji, people: [], mine: false }).get(emoji);
    if (!g.people.some((p) => low(p) === low(from))) g.people.push({ name: from.name || '', email: from.email });
    if (me.has(low(from))) g.mine = true;
  }
  return [...out.values()];
}
