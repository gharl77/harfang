// Les fiches du carnet (JSContact) : leur photo, les groupes, les doublons. Rien du navigateur ici : le serveur et les essais
// s'en servent aussi.
import { plain } from './vcard.js';

const vals = (o) => Object.values(o || {});
const lower = (s) => String(s || '').trim().toLowerCase();
export const isGroup = (c) => c?.kind === 'group';
export const cardName = (c) => c?.name?.full || (c?.name?.components || []).map((x) => x.value).join(' ').trim() || '';
const emails = (c) => vals(c?.emails).map((e) => String(e?.address || '').trim()).filter(Boolean);

// ---------- photo ----------
// Une photo que la page peut montrer : jointe à la fiche. Une adresse du Web n'est jamais chargée : ce serait dire au site
// qu'on regarde cette fiche, et quand.
export const PHOTO = /^data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const photoEntry = (c) => Object.entries(c?.media || {}).find(([, m]) => m && (m.kind || 'photo') === 'photo' && (m.uri || m.blobId));
// La photo d'une fiche, telle que la page peut la montrer : une adresse « data: » ou un document du serveur ; sinon rien.
export function photoOf(c) {
  const m = photoEntry(c)?.[1];
  if (!m) return null;
  if (PHOTO.test(String(m.uri || '').replace(/\s+/g, ''))) return { uri: String(m.uri).replace(/\s+/g, '') };
  return m.blobId ? { blobId: String(m.blobId), type: /^image\/(?:jpeg|png|gif|webp)$/i.test(m.mediaType || '') ? m.mediaType : 'image/jpeg' } : null;
}
// Les médias d'une fiche, sa photo remplacée (ou retirée, si « uri » est vide) ; le reste (logo, son) ne bouge pas.
export function withPhoto(media, uri) {
  const out = Object.fromEntries(Object.entries(media || {}).filter(([, m]) => !(m && (m.kind || 'photo') === 'photo')));
  if (uri) { let n = 1; while ('p' + n in out) n++; out['p' + n] = { '@type': 'Media', kind: 'photo', uri, mediaType: /^data:(image\/[\w.+-]+);/.exec(uri)?.[1] || 'image/jpeg' }; }
  return Object.keys(out).length ? out : null;
}

// ---------- groupes ----------
// Un groupe cite ses membres par le numéro (« uid ») de leur fiche : avec « urn:uuid: » ou sans, en majuscules ou non (Apple
// écrit l'un et l'autre). Il peut aussi citer une simple adresse (« mailto: », vCard 4).
export const uidKey = (u) => String(u || '').trim().replace(/^urn:uuid:/i, '').toLowerCase();
const mailtoOf = (k) => { if (!/^mailto:/i.test(k)) return ''; try { return decodeURIComponent(k.slice(7)).trim(); } catch { return k.slice(7).trim(); } };
// Comment un groupe cite cette fiche : son numéro, sinon sa première adresse.
export const memberKey = (c) => (c?.uid ? String(c.uid) : emails(c)[0] ? 'mailto:' + emails(c)[0] : '');
// Ce groupe cite-t-il cette fiche ?
export function holds(group, c) {
  const uid = c?.uid && uidKey(c.uid), mine = new Set(emails(c).map(lower));
  return Object.entries(group?.members || {}).some(([k, on]) => on && ((uid && uidKey(k) === uid) || mine.has(lower(mailtoOf(k)))));
}
// Les membres d'un groupe, dans l'ordre de leur nom : { key, card } pour une fiche, { key, email, card? } pour une adresse.
export function membersOf(group, cards) {
  const byUid = new Map(), byMail = new Map();
  for (const c of cards || []) {
    if (c === group) continue;
    if (c.uid) byUid.set(uidKey(c.uid), c);
    if (!isGroup(c)) for (const e of emails(c)) if (!byMail.has(lower(e))) byMail.set(lower(e), c);
  }
  const out = [], listed = new Set();
  for (const [key, on] of Object.entries(group?.members || {})) {
    if (!on) continue;
    const email = mailtoOf(key), card = email ? byMail.get(lower(email)) || null : byUid.get(uidKey(key));
    if ((!email && !card) || listed.has(card || 'm:' + lower(email))) continue;
    listed.add(card || 'm:' + lower(email));
    out.push(email ? { key, email, card } : { key, card });
  }
  const label = (m) => plain(m.card ? cardName(m.card) || emails(m.card)[0] || '' : m.email);
  return out.sort((a, b) => (label(a) < label(b) ? -1 : label(a) > label(b) ? 1 : 0));
}
// À qui écrire pour écrire au groupe : la première adresse de chaque membre ; un groupe dans le groupe se déplie aussi.
export function peopleOf(group, cards, seen = new Set()) {
  if (!group || seen.has(group)) return [];
  seen.add(group);
  const out = [], have = new Set();
  const add = (name, email) => { const k = lower(email); if (k && !have.has(k)) { have.add(k); out.push({ name, email }); } };
  for (const m of membersOf(group, cards)) {
    if (m.card && isGroup(m.card)) for (const p of peopleOf(m.card, cards, seen)) add(p.name, p.email);
    else if (m.email) add(m.card ? cardName(m.card) : '', m.email);
    else if (emails(m.card)[0]) add(cardName(m.card), emails(m.card)[0]);
  }
  return out;
}

// ---------- doublons ----------
// Un numéro se compare par ses chiffres ; « 1 » devant un numéro nord-américain n'y change rien. Trop court, il ne prouve rien.
const phoneKey = (n) => { const d = String(n || '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-10) : ''; };
// Un nom se compare sans accents, ni majuscules, ni ordre : « Fortin, Léa » est « Léa Fortin ».
const nameKey = (c) => { const words = plain(cardName(c)).replace(/[^\p{L}\p{N}@.]+/gu, ' ').trim().split(' ').filter(Boolean); return words.length && !words.some((w) => w.includes('@')) && words.join('').length >= 3 ? words.sort().join(' ') : ''; };
// Les fiches qui semblent être la même personne, par paquets : même adresse, même numéro ou même nom.
export function duplicates(cards) {
  const people = (cards || []).filter((c) => c && !isGroup(c)), up = people.map((_, i) => i), why = people.map(() => new Set());
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const seen = new Map();
  const join = (key, i, reason) => {
    if (!key) return;
    if (!seen.has(key)) return void seen.set(key, i);
    const a = top(seen.get(key)), b = top(i);
    if (a !== b) { up[b] = a; for (const r of why[b]) why[a].add(r); }
    why[a].add(reason);
  };
  people.forEach((c, i) => {
    for (const e of new Set(emails(c).map(lower))) join('e:' + e, i, 'email');
    for (const p of new Set(vals(c.phones).map((x) => phoneKey(x?.number)))) join(p && 'p:' + p, i, 'phone');
    join(nameKey(c) && 'n:' + nameKey(c), i, 'name');
  });
  const sets = new Map();
  people.forEach((c, i) => { const r = top(i); sets.set(r, [...(sets.get(r) || []), c]); });
  return [...sets].filter(([, list]) => list.length > 1).map(([r, list]) => ({ cards: list, reasons: ['email', 'phone', 'name'].filter((x) => why[r].has(x)) }))
    .sort((a, b) => plain(cardName(a.cards[0])).localeCompare(plain(cardName(b.cards[0]))));
}
// Ce qu'une fiche a de rempli : celle qui en a le plus reçoit le reste. (La photo n'y compte pas : la liste ne l'a pas, et le
// choix montré avant la fusion doit être celui qu'elle fera.)
const fullness = (c) => vals(c.emails).length + vals(c.phones).length + vals(c.addresses).length + vals(c.organizations).length + vals(c.titles).length + vals(c.links).length + vals(c.notes).length
  + vals(c.anniversaries).length + ((c.name?.components || []).length ? 1 : 0);
const ranked = (list) => [...list].sort((a, b) => fullness(b) - fullness(a) || String(b.updated || '').localeCompare(String(a.updated || '')) || String(a.id).localeCompare(String(b.id)));
// La fiche qui restera.
export const keeperOf = (list) => ranked(list)[0];
const NOT_COPIED = new Set(['id', 'uid', 'addressBookIds', 'created', 'updated', '@type', 'version', 'kind', 'members', 'prodId']);
// Réunit des fiches en une seule. Rend la fiche gardée, ce qui y change, et celles qui disparaissent.
export function mergeCards(list) {
  const order = ranked(list), [keep, ...rest] = order, patch = {};
  // « better » : entre deux valeurs pareilles, celle à garder (une adresse en minuscules plutôt qu'en majuscules).
  const add = (prop, prefix, same, better = null) => {
    const out = { ...(keep[prop] || {}) };
    let changed = false;
    for (const c of rest) for (const v of vals(c[prop])) {
      if (!v) continue;
      const hit = Object.entries(out).find(([, x]) => same(x, v));
      if (hit) { const now = better?.(hit[1], v); if (now) { out[hit[0]] = now; changed = true; } continue; }
      let n = Object.keys(out).length + 1;
      while (prefix + n in out) n++;
      out[prefix + n] = v; changed = true;
    }
    if (changed) patch[prop] = out;
  };
  const text = (x) => plain(x?.name || x?.full || (x?.components || []).map((y) => y.value).join(' ') || '').trim();
  add('emails', 'e', (a, b) => lower(a.address) === lower(b.address), (was, v) => (v.address === lower(v.address) && was.address !== v.address ? { ...was, address: v.address } : null));
  add('phones', 'p', (a, b) => (phoneKey(a.number) || plain(a.number)) === (phoneKey(b.number) || plain(b.number)));
  add('addresses', 'a', (a, b) => text(a) === text(b));
  add('organizations', 'o', (a, b) => text(a) === text(b));
  add('titles', 't', (a, b) => text(a) === text(b));
  add('nicknames', 'k', (a, b) => text(a) === text(b));
  add('links', 'l', (a, b) => a.uri === b.uri);
  add('onlineServices', 's', (a, b) => JSON.stringify(a) === JSON.stringify(b));
  // Un seul anniversaire de naissance ; les autres dates s'ajoutent.
  add('anniversaries', 'b', (a, b) => JSON.stringify(a) === JSON.stringify(b) || (a.kind === 'birth' && b.kind === 'birth'));
  // Les notes, bout à bout, dans la première.
  const notes = [...new Set(order.flatMap((c) => vals(c.notes).map((n) => String(n?.note || '').trim())).filter(Boolean))];
  if (notes.length > vals(keep.notes).filter((n) => String(n?.note || '').trim()).length) {
    const [key = 'n1', first = {}] = Object.entries(keep.notes || {})[0] || [];
    patch.notes = { [key]: { ...first, note: notes.join('\n\n') } };
  }
  // Un nom qui n'est qu'une adresse cède la place à un vrai nom.
  if ((!cardName(keep) || cardName(keep).includes('@')) && rest.some((c) => cardName(c) && !cardName(c).includes('@'))) patch.name = rest.find((c) => cardName(c) && !cardName(c).includes('@')).name;
  const other = !photoEntry(keep) && rest.map(photoEntry).find(Boolean);
  if (other) { const media = { ...(keep.media || {}) }; let key = other[0]; for (let n = 1; key in media; n++) key = 'p' + n; media[key] = other[1]; patch.media = media; }
  // Les catégories, réunies.
  const words = Object.assign({}, ...order.map((c) => c.keywords || {}));
  if (Object.keys(words).length > Object.keys(keep.keywords || {}).length) patch.keywords = words;
  // Ce que la fiche gardée n'a pas du tout.
  for (const c of rest) for (const [k, v] of Object.entries(c)) if (!NOT_COPIED.has(k) && v != null && keep[k] == null && !(k in patch)) patch[k] = v;
  return { keep, patch, gone: rest };
}
// Les groupes qui citaient une fiche disparue citent désormais celle qui reste.
export function regroup(groups, merges) {
  const to = new Map();
  for (const m of merges) for (const c of m.gone) {
    const target = memberKey({ ...m.keep, ...m.patch, uid: m.keep.uid });
    if (c.uid) to.set('u:' + uidKey(c.uid), target);
    for (const e of emails(c)) to.set('m:' + lower(e), target);
  }
  const out = {}, norm = (k) => (mailtoOf(k) ? 'm:' + lower(mailtoOf(k)) : 'u:' + uidKey(k));
  for (const g of groups || []) {
    const next = {}, have = new Set();
    let changed = false;
    for (const [k, on] of Object.entries(g.members || {})) {
      const repl = to.get(norm(k)), key = repl || k;
      if (repl) changed = true;
      if (on && !have.has(norm(key))) { have.add(norm(key)); next[key] = true; }
    }
    if (changed) out[g.id] = { members: next };
  }
  return out;
}
// Un numéro pour une nouvelle fiche, même là où le navigateur n'en fournit pas (page sans HTTPS).
export function newUid() {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((n) => n.toString(16).padStart(2, '0')).join('');
  return `urn:uuid:${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
