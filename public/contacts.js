// Contacts : le carnet d'adresses du serveur, ou celui que Harfang tient pour qui n'en a pas (JMAP pour les contacts, format JSContact).
// Des personnes, avec leur photo, et des groupes de personnes.
import { forgetBirths } from './agendas.js';
import { h, icon, ibtn, t, toast, dialog, confirmDialog, avatar, groupAvatar, locale, menu, putPhoto } from './ui.js';
import { backCheck } from './back.js';
import { allCards, bind, jmap, CAP } from './jmap.js';
import { textOf } from './parts.js';
import { cardKey, plain, readCards, writeCards } from './vcard.js';
import { cardName, duplicates, holds, isGroup, keeperOf, memberKey, membersOf, mergeCards, newUid, peopleOf, regroup, uidKey, withPhoto } from './fiches.js';
import { forgetPhotos, lighten, notePhoto, photoInto, photoUrl, shrinkPhoto } from './photos.js';

const vals = (o) => Object.values(o || {});
export const nameOf = (c) => c.name?.full || (c.name?.components || []).map((x) => x.value).join(' ').trim() || vals(c.emails)[0]?.address || t('(sans nom)');
export const emailsOf = (c) => vals(c.emails).map((e) => e.address).filter(Boolean);
const phonesOf = (c) => vals(c.phones).map((p) => p.number).filter(Boolean);
// De quoi composer un numéro : le poste ne se colle pas au numéro, il se compose après une pause.
export function telOf(n) {
  const m = /^(.*?\d)\s*(?:,+|;\s*ext=|;|(?:poste|post|ext(?:ension)?|p|x|#)\.?(?=\s*\d)|#)\s*(\d[\d#*]*)\s*$/i.exec(n) || [null, n, ''];
  return 'tel:' + m[1].replace(/[^\d+]/g, '') + (m[2] ? ',' + m[2].replace(/#/g, '%23') : '');
}
// Un numéro se cherche avec ou sans ses tirets.
const digits = (s) => String(s).replace(/\D/g, '');
// « Léa Fortin », « Fortin, Léa » : le prénom et le nom.
export function nameParts(full) {
  const name = String(full || '').trim().replace(/\s+/g, ' '), comma = /^([^,]+),\s*([^,]+)$/.exec(name), words = name.split(' ');
  const [given, surname] = comma ? [comma[2], comma[1]] : words.length > 1 ? [words.slice(0, -1).join(' '), words.at(-1)] : [name, ''];
  const components = [['given', given], ['surname', surname]].filter(([, v]) => v).map(([kind, value]) => ({ kind, value }));
  return { full: components.map((x) => x.value).join(' '), ...(components.length ? { components } : {}) };
}
// Ce qu'une fiche dit d'autre, et qui se lit ici sans se modifier.
const addressOf = (a) => a?.full || (a?.components || []).map((x) => x.value).join(' ') || [a?.street, a?.locality, a?.region, a?.postcode, a?.country].filter(Boolean).join(', ');
function birthOf(c) {
  const d = vals(c.anniversaries).find((x) => x.kind === 'birth')?.date;
  if (!d?.month || !d.day) return '';
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', ...(d.year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(Date.UTC(d.year || 2000, d.month - 1, d.day));
}
const linksOf = (c) => vals(c.links).map((x) => x.uri).filter((u) => /^https?:\/\//i.test(u || ''));
const groupSize = (n) => (n > 1 ? t('Groupe · {0} membres', n) : n ? t('Groupe · 1 membre') : t('Groupe vide'));
// Ce que la liste demande de chaque fiche : tout ce qu'elle montre, sauf la photo, qui vient à part (voir photos.js).
export const LISTED = ['id', 'uid', 'kind', 'name', 'emails', 'phones', 'organizations', 'titles', 'nicknames', 'addresses', 'anniversaries', 'links', 'notes', 'members', 'keywords', 'addressBookIds', 'updated'];

const bookId = async (run, accountId) => { const l = (await run([['AddressBook/get', { accountId, ids: null }, 'b']], [CAP.contacts])).b.list; return (l.find((b) => b.isDefault) || l[0])?.id || null; };
// Enregistre ces fiches, sauf celles que le carnet a déjà : un import interrompu peut être repris. Les personnes d'abord : les
// groupes les citent par le numéro de leur fiche, qui peut changer en route (une fiche déjà là, un numéro déjà pris). Un groupe
// qui existe déjà, au même nom, reçoit ses nouveaux membres.
export async function importCards(ctx, found, { have, book, said } = {}) {
  const run = bind(), accountId = ctx.accountId();
  have ||= await allCards(run, accountId, LISTED);
  book ??= await bookId(run, accountId);
  await lighten(found);
  const byKey = new Map(have.filter((c) => !isGroup(c)).map((c) => [cardKey(c), c])), taken = new Set(have.map((c) => uidKey(c.uid)).filter(Boolean)), to = new Map(), cards = [];
  const fresh = (uid) => { const n = uid && !taken.has(uidKey(uid)) ? uid : newUid(); taken.add(uidKey(n)); return n; };
  for (const c of found.filter((x) => !isGroup(x))) {
    const there = byKey.get(cardKey(c));
    if (there) { if (c.uid && there.uid) to.set(uidKey(c.uid), there.uid); continue; }
    const card = { ...c, uid: fresh(c.uid) };
    if (c.uid && card.uid !== c.uid) to.set(uidKey(c.uid), card.uid);
    byKey.set(cardKey(c), card); cards.push(card);
  }
  const named = new Map(have.filter(isGroup).map((g) => [plain(cardName(g)).trim(), g])), update = {};
  for (const g of found.filter(isGroup)) {
    const members = Object.fromEntries(Object.entries(g.members || {}).filter(([, on]) => on).map(([k]) => [to.get(uidKey(k)) || k, true])), same = named.get(plain(cardName(g)).trim());
    if (same && !same.id) { Object.assign(same.members ||= {}, members); continue; }
    if (same) {
      const next = { ...(update[same.id]?.members || same.members || {}) }, there = new Set(Object.keys(next).map(uidKey));
      for (const k of Object.keys(members)) if (!there.has(uidKey(k))) { next[k] = true; there.add(uidKey(k)); }
      if (Object.keys(next).length > Object.keys(same.members || {}).length) update[same.id] = { members: next };
      continue;
    }
    const card = { ...g, uid: fresh(g.uid), members };
    named.set(plain(cardName(g)).trim(), card); cards.push(card);
  }
  const out = { wanted: cards.length, already: found.length - cards.length, grown: 0, refused: '', broken: null };
  for (let i = 0; i < cards.length && !out.broken; i += 50) {
    said?.(i, cards.length);
    const create = Object.fromEntries(cards.slice(i, i + 50).map((c, n) => ['c' + n, { ...c, ...(book ? { addressBookIds: { [book]: true } } : {}) }]));
    // Une fiche refusée n'empêche pas les autres.
    try { await run([['ContactCard/set', { accountId, create }, 's']], [CAP.contacts]); } catch (e) { if (e.jmap) out.refused = e.message; else out.broken = e; }
  }
  if (Object.keys(update).length && !out.broken) {
    try { out.grown = Object.keys((await run([['ContactCard/set', { accountId, update }, 's']], [CAP.contacts])).s.updated || {}).length; } catch (e) { if (e.jmap) out.refused ||= e.message; else out.broken = e; }
  }
  const now = out.wanted || out.grown ? await allCards(run, accountId, LISTED).catch(() => null) : have;
  out.cards = now || have;
  out.added = Math.max(0, out.cards.length - have.length);
  return out;
}
// Ce qu'un import a donné, en un mot.
export function tellImport(ctx, r) {
  if (r.broken) return ctx.fail(r.broken);
  if (!r.wanted) return toast(r.grown ? t('Groupes complétés') : t('Ces contacts sont déjà dans votre carnet.'));
  const left = r.wanted - r.added;
  if (r.added || !left) toast([r.added > 1 ? t('{0} contacts importés', r.added) : r.added ? t('1 contact importé') : '', r.already > 1 ? t('{0} étaient déjà là', r.already) : r.already ? t('1 était déjà là') : ''].filter(Boolean).join(' · '));
  if (r.refused && left > 0) toast(left > 1 ? t('{0} fiches refusées par le serveur : {1}', left, t(r.refused)) : t('1 fiche refusée par le serveur : {0}', t(r.refused)), { error: true });
}

// ---------- une fiche, à créer ou à modifier ----------
// Plusieurs courriels ou téléphones : un champ chacun. Ce que Harfang ne montre pas (étiquettes, usage…) reste attaché à chaque
// valeur.
function many(map, prefix, field, type, placeholder, label, addLabel) {
  const rows = Object.entries(map || {}).map(([key, o]) => ({ key, o }));
  if (!rows.length) rows.push({ key: null, o: {} });
  const box = h('div.multi', { role: 'group', 'aria-label': label });
  const input = (r) => (r.input ||= h('input.field', { type, value: r.o[field] || '', placeholder, 'aria-label': label, autocomplete: 'off' }));
  const paint = () => box.replaceChildren(
    ...rows.map((r, i) => h('div.add-row', input(r), rows.length > 1 && ibtn('x', t('Retirer {0}', input(r).value || label), () => { rows.splice(i, 1); paint(); }))),
    h('button.linkbtn', { type: 'button', onclick: () => { rows.push({ key: null, o: {} }); paint(); rows.at(-1).input.focus(); } }, addLabel));
  paint();
  return { el: h('div.stack', h('span', label), box), value: () => {
    const out = {};
    for (const r of rows) {
      const v = r.input.value.trim();
      if (!v) continue;
      let key = r.key;
      for (let n = 1; !key; n++) if (!(prefix + n in (map || {})) && !(prefix + n in out)) key = prefix + n;
      out[key] = { ...r.o, [field]: v };
    }
    return Object.keys(out).length ? out : null;
  } };
}
// Une seule valeur affichée (entreprise, note) : les autres, et ses détails, sont gardés.
const one = (map, prefix, field, v) => {
  const key = Object.keys(map || {})[0] || prefix + 1, { [key]: cur, ...rest } = map || {};
  const out = v ? { [key]: { ...cur, [field]: v }, ...rest } : rest;
  return Object.keys(out).length ? out : null;
};
const ORDER = ['title', 'given', 'given2', 'surname', 'surname2', 'generation', 'credential'];
// « c » : la fiche à modifier ; « fill » : de quoi remplir une nouvelle. Rend l'identifiant de la fiche, si elle est enregistrée.
export async function editCard(ctx, c, { book, fill = null } = {}) {
  const src = c || fill || {}, f = (type, value = '', ph = '') => h('input.field', { type, value, placeholder: ph, autocomplete: 'off' });
  const parts = src.name?.components || [], part = (kind) => parts.find((x) => x.kind === kind)?.value || '';
  // Un nom rangé en prénom et nom le reste ; une fiche qui n'a qu'un nom complet aussi.
  const split = !(c || src.name) || parts.some((x) => x.kind === 'given' || x.kind === 'surname');
  const given = f('text', part('given')), surname = f('text', part('surname')), full = f('text', src.name ? nameOf(src) : '');
  const emails = many(src.emails, 'e', 'address', 'email', 'nom@exemple.com', t('Courriel'), t('+ Ajouter un courriel'));
  const phones = many(src.phones, 'p', 'number', 'tel', '', t('Téléphone'), t('+ Ajouter un téléphone'));
  const hadOrg = vals(src.organizations)[0]?.name || '', hadNote = vals(src.notes)[0]?.note || '', org = f('text', hadOrg), note = h('textarea.field', { rows: 3 }, hadNote);
  full.required = !split;
  // L'anniversaire. Sans l'année, un champ de date ne sait pas le montrer : on le dit à côté.
  const [bornKey, had] = Object.entries(src.anniversaries || {}).find(([, x]) => x?.kind === 'birth') || ['', null], on = had?.date?.utc ? { year: +had.date.utc.slice(0, 4), month: +had.date.utc.slice(5, 7), day: +had.date.utc.slice(8, 10) } : had?.date, two = (n) => String(n).padStart(2, '0');
  const hadBirth = on?.year && on.month && on.day ? `${on.year}-${two(on.month)}-${two(on.day)}` : '', birth = f('date', hadBirth), vague = !hadBirth && birthOf(src);
  birth.max = new Date().toISOString().slice(0, 10);
  // La photo : celle de la fiche, demandée à part ; une nouvelle est réduite avant d'entrer dans le carnet.
  let media = c ? c.media : fill?.media;
  if (c && !('media' in c)) { try { media = (await bind()([['ContactCard/get', { accountId: ctx.accountId(), ids: [c.id], properties: ['media'] }, 'm']], [CAP.contacts])).m.list[0]?.media || null; } catch { media = null; } }
  if (!c && fill?.media) { await lighten([fill]); media = fill.media; }
  const hadPic = c ? photoUrl({ media }) : '';
  let pic = c ? hadPic : photoUrl({ media });
  const face = avatar({ name: src.name ? nameOf(src) : '', email: vals(src.emails)[0]?.address }, 'xl');
  const choose = h('button.linkbtn', { type: 'button', onclick: () => picker.click() }), drop = h('button.linkbtn', { type: 'button', onclick: () => { pic = ''; showPic(); } }, t('Retirer la photo'));
  const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    const uri = await shrinkPhoto(file);
    if (!uri) { toast(t('Cette image ne peut pas être lue.'), { error: true }); return; }
    pic = uri; showPic();
  } });
  const showPic = () => { face.querySelector(':scope > img')?.remove(); face.classList.remove('has-photo'); putPhoto(face, pic); drop.hidden = !pic; choose.textContent = pic ? t('Changer la photo') : t('Ajouter une photo'); };
  showPic();
  const row = (label, el) => h('label.stack', h('span', label), el);
  // Rien ne se perd si la fiche ne s'enregistre pas : la fenêtre reste ouverte.
  let saved = null;
  const save = async () => {
    const g = given.value.trim(), s = surname.value.trim(), o = org.value.trim(), props = { emails: emails.value(), phones: phones.value() };
    if (!c || o !== hadOrg) props.organizations = one(src.organizations, 'o', 'name', o);
    if (!c || note.value.trim() !== hadNote.trim()) props.notes = one(src.notes, 'n', 'note', note.value.trim());
    if (birth.value !== hadBirth) {
      const { [bornKey]: gone, ...rest } = src.anniversaries || {}, [y, m, d] = birth.value.split('-').map(Number), next = birth.value ? { ...rest, [bornKey || 'b1']: { '@type': 'Anniversary', kind: 'birth', date: { '@type': 'PartialDate', year: y, month: m, day: d } } } : rest;
      props.anniversaries = Object.keys(next).length ? next : null;
    }
    if (pic !== hadPic) props.media = withPhoto(media, pic);
    if (split && (!c || g !== part('given') || s !== part('surname'))) {
      const next = parts.filter((x) => x.kind !== 'given' && x.kind !== 'surname');
      if (g) next.push({ ...parts.find((x) => x.kind === 'given'), kind: 'given', value: g });
      if (s) next.push({ ...parts.find((x) => x.kind === 'surname'), kind: 'surname', value: s });
      next.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
      const said = next.filter((x) => ORDER.includes(x.kind)).map((x) => x.value).join(' ') || o || vals(props.emails)[0]?.address || '';
      if (!said) { toast(t('Indiquez au moins un nom, une entreprise ou une adresse.'), { error: true }); given.focus(); return false; }
      props.name = { ...src.name, full: said, ...(next.length ? { components: next } : {}) };
      if (!next.length) delete props.name.components;
    } else if (!split && full.value.trim() && (!c || full.value.trim() !== nameOf(c))) props.name = { ...src.name, full: full.value.trim() };
    // On n'envoie que ce qui a changé : rien d'autre ne peut se perdre.
    if (c) for (const k of ['emails', 'phones']) if (JSON.stringify(props[k] || {}) === JSON.stringify(c[k] || {})) delete props[k];
    if (c && !Object.keys(props).length) { saved = c.id; return true; }
    try {
      const run = bind(), accountId = ctx.accountId();
      if (!c && book === undefined) book = await bookId(run, accountId);
      const args = c ? { update: { [c.id]: props } }
        : { create: { n: { '@type': 'Card', version: '1.0', kind: 'individual', uid: fill?.uid || newUid(), ...(book ? { addressBookIds: { [book]: true } } : {}), ...Object.fromEntries(Object.entries({ ...fill, ...props }).filter(([, v]) => v != null)) } } };
      const r = await run([['ContactCard/set', { accountId, ...args }, 's']], [CAP.contacts]);
      saved = c ? c.id : r.s.created?.n?.id;
      if (saved) notePhoto(accountId, saved, pic);
      toast(t('Contact enregistré'));
      forgetBirths();
      ctx.saved?.({ ...c, ...fill, ...props, id: saved });
      return true;
    } catch (e) { ctx.fail(e); return false; }
  };
  await dialog({ title: c ? t('Modifier le contact') : t('Nouveau contact'), ok: t('Enregistrer'), save, onOpen: () => (split ? given : full).focus(),
    body: h('div.form-grid', h('div.c-photo', face, h('div.c-photo-acts', choose, drop, picker)),
      split ? h('div.two', row(t('Prénom'), given), row(t('Nom de famille'), surname)) : row(t('Nom complet'), full), emails.el, phones.el, row(t('Entreprise'), org), h('label.stack', h('span', t('Anniversaire')), birth, vague && h('small.muted', t('Pour l’instant : {0}, sans l’année.', vague))), row(t('Notes'), note)) });
  return saved;
}

// ---------- un groupe, à créer ou à modifier ----------
// « cards » : tout le carnet ; « add » : des personnes à y mettre d'emblée. Rend l'identifiant du groupe, s'il est enregistré.
export async function editGroup(ctx, g, { cards, book, add = [] } = {}) {
  const people = cards.filter((c) => c !== g && (emailsOf(c)[0] || c.uid) && !(isGroup(c) && g && holds(c, g)));
  const members = g ? membersOf(g, cards).map((m) => ({ ...m })) : [];
  for (const c of add) if (memberKey(c) && !members.some((m) => m.card === c)) members.push({ key: memberKey(c), card: c });
  const name = h('input.field', { type: 'text', value: g ? nameOf(g) : '', required: true, autocomplete: 'off', maxlength: '200' });
  const label = (c) => (isGroup(c) ? t('{0} (groupe)', nameOf(c)) : emailsOf(c)[0] ? `${nameOf(c)} <${emailsOf(c)[0]}>` : nameOf(c));
  const listId = 'grp-' + Math.random().toString(36).slice(2, 9);
  const options = h('datalist', { id: listId }, people.slice(0, 3000).map((c) => h('option', { value: label(c) })));
  const input = h('input.field', { type: 'text', list: listId, placeholder: t('Un nom ou une adresse'), 'aria-label': t('Ajouter une personne'), autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none' });
  const chips = h('div.g-members', { role: 'list', 'aria-label': t('Membres') });
  const who = (m) => (m.card ? nameOf(m.card) : m.email);
  const paint = () => chips.replaceChildren(...(members.length ? members.map((m, i) => h('span.chip', { role: 'listitem', title: m.card ? emailsOf(m.card)[0] || '' : m.email },
    h('span', who(m)), h('button', { type: 'button', 'aria-label': t('Retirer {0}', who(m)), onclick: () => { members.splice(i, 1); paint(); input.focus(); } }, icon('x', 12))))
    : [h('small.muted', t('Personne pour l’instant.'))]));
  // Ce qui est tapé : une personne du carnet (son nom, son adresse), ou une adresse qui n'y est pas.
  const take = () => {
    const v = input.value.trim();
    if (!v) return true;
    const exact = people.find((c) => label(c) === v), mail = exact ? '' : /<([^<>\s]+@[^<>\s]+)>\s*$/.exec(v)?.[1] || (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) ? v : '');
    const named = people.filter((c) => plain(nameOf(c)) === plain(v.replace(/\s*<[^<>]*>\s*$/, '')));
    const card = exact || (mail ? people.find((c) => emailsOf(c).some((e) => e.toLowerCase() === mail.toLowerCase())) : named.length === 1 ? named[0] : null);
    if (!card && !mail) { toast(named.length > 1 ? t('Plusieurs fiches portent ce nom : choisissez-en une dans la liste.') : t('Choisissez une personne de vos contacts, ou tapez une adresse.'), { error: true }); input.focus(); return false; }
    if (!members.some((m) => (card && m.card === card) || (!card && !m.card && m.email.toLowerCase() === mail.toLowerCase()))) members.push(card ? { key: memberKey(card), card } : { key: 'mailto:' + mail, email: mail, card: null });
    input.value = ''; paint();
    return true;
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); take(); } });
  // Une suggestion choisie dans la liste s'ajoute aussitôt.
  input.addEventListener('input', () => { if (/<[^<>\s]+@[^<>\s]+>$/.test(input.value.trim()) || people.some((c) => isGroup(c) && label(c) === input.value)) take(); });
  paint();
  let saved = null;
  const save = async () => {
    if (!take()) return false;
    const full = name.value.trim();
    if (!full) { toast(t('Donnez un nom au groupe.'), { error: true }); name.focus(); return false; }
    const map = Object.fromEntries(members.filter((m) => m.key).map((m) => [m.key, true]));
    try {
      const run = bind(), accountId = ctx.accountId();
      if (!g && book === undefined) book = await bookId(run, accountId);
      const props = g ? { ...(full !== nameOf(g) ? { name: { full } } : {}), ...(JSON.stringify(Object.keys(map).sort()) !== JSON.stringify(Object.keys(g.members || {}).filter((k) => g.members[k]).sort()) ? { members: map } : {}) } : null;
      if (g && !Object.keys(props).length) { saved = g.id; return true; }
      const r = await run([['ContactCard/set', { accountId, ...(g ? { update: { [g.id]: props } }
        : { create: { n: { '@type': 'Card', version: '1.0', kind: 'group', uid: newUid(), name: { full }, members: map, ...(book ? { addressBookIds: { [book]: true } } : {}) } } }) }, 's']], [CAP.contacts]);
      saved = g ? g.id : r.s.created?.n?.id;
      toast(g ? t('Groupe enregistré') : t('Groupe « {0} » créé', full));
      return true;
    } catch (e) { ctx.fail(e); return false; }
  };
  await dialog({ title: g ? t('Modifier le groupe') : t('Nouveau groupe'), ok: t('Enregistrer'), save, onOpen: () => (g ? input : name).focus(),
    body: h('div.form-grid', h('label.stack', h('span', t('Nom du groupe')), name),
      h('div.stack', h('span', t('Membres')), chips, h('div.add-row', input, h('button.btn', { type: 'button', onclick: () => { take(); input.focus(); } }, t('Ajouter'))), options,
        h('small.muted', t('Écrire au groupe, c’est écrire à chacun : son nom, dans « À », devient l’adresse de chaque membre.')))) });
  return saved;
}

// « ctx » : { accountId(), compose(destinataires), note(fiches), fail, own : le carnet est celui de Harfang, select : une fiche }
export async function mountContacts(host, ctx) {
  const st = { cards: [], book: null, sel: ctx.select || null, q: '', sizes: new Map() }, accountId = ctx.accountId();
  forgetPhotos(accountId); // une photo changée sur un autre appareil se voit en revenant au carnet
  const listEl = h('div.c-list', { role: 'listbox', 'aria-label': t('Contacts') });
  const detail = h('section.c-detail', { 'aria-label': t('Fiche du contact') });
  const search = h('input', { type: 'search', placeholder: t('Rechercher un contact'), 'aria-label': t('Rechercher un contact'), oninput: () => { st.q = plain(search.value).trim(); paintList(); } });
  const picker = h('input', { type: 'file', accept: '.vcf,text/vcard,text/x-vcard', hidden: true, onchange: async () => { const f = picker.files[0]; picker.value = ''; if (f) importVcf(textOf(new Uint8Array(await f.arrayBuffer()))); } });
  const importLabel = h('span', t('Importer')), importBtn = h('button.btn', { type: 'button', title: t('Importer un fichier vCard (.vcf)'), onclick: () => picker.click() }, icon('download', 16), importLabel);
  const exportBtn = ibtn('upload', t('Exporter tous les contacts (.vcf)'), () => exportSome(null, 'contacts'));
  const moreBtn = ibtn('more', t('Plus d’actions'), (e) => menu(e.currentTarget, [
    { label: t('Nouveau groupe…'), icon: 'users', fn: () => groupEdit(null) },
    { label: t('Fusionner les doublons…'), icon: 'merge', disabled: st.cards.filter((c) => !isGroup(c)).length < 2, fn: dedupe },
  ]));
  async function importVcf(text) {
    const found = readCards(text);
    if (!found.length) return toast(t('Aucune fiche lisible dans ce fichier.'), { error: true });
    importBtn.disabled = true;
    const r = await importCards(ctx, found, { have: st.cards, book: st.book, said: (i, n) => { importLabel.textContent = t('Importation… {0} sur {1}', i, n); } }).catch((e) => ({ broken: e }));
    importBtn.disabled = false; importLabel.textContent = t('Importer');
    await load();
    tellImport(ctx, r);
  }
  // Un carnet se garde où l'on veut : toutes les fiches, ou quelques-unes, entières (photos comprises), dans un fichier que tout
  // logiciel sait lire.
  function save(cards, name) {
    const url = URL.createObjectURL(new Blob([writeCards(cards)], { type: 'text/vcard' }));
    h('a', { href: url, download: `${plain(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'contact'}.vcf` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60e3);
  }
  async function whole(ids) {
    const run = bind();
    if (!ids) return allCards(run, accountId);
    const out = [];
    for (let i = 0; i < ids.length; i += 100) out.push(...(await run([['ContactCard/get', { accountId, ids: ids.slice(i, i + 100) }, 'c']], [CAP.contacts])).c.list);
    return out;
  }
  async function exportSome(cards, name) {
    try { save(await whole(cards && cards.map((c) => c.id)), name); } catch (e) { ctx.fail(e); }
  }
  document.title = `${t('Contacts')} — Harfang`;
  host.replaceChildren(h('div.mod',
    h('div.mod-bar', h('h1', t('Contacts')), h('div.search.mod-search', icon('search'), search),
      importBtn, exportBtn, moreBtn, picker,
      h('button.btn.primary', { type: 'button', onclick: () => edit(null) }, icon('plus', 16), h('span', t('Nouveau contact')))),
    h('div.c-panes', listEl, detail)));

  async function load() {
    listEl.replaceChildren(h('p.muted.pad', t('Chargement…')));
    try {
      const run = bind();
      st.book = await bookId(run, accountId);
      const cards = await allCards(run, accountId, LISTED);
      st.cards = cards.sort((a, b) => nameOf(a).localeCompare(nameOf(b), locale()));
      st.texts = new Map(cards.map((c) => [c, plain([nameOf(c), ...emailsOf(c), ...phonesOf(c), ...vals(c.organizations).map((o) => o.name || '')].join(' ')) + ' ' + phonesOf(c).map(digits).join(' ')]));
      st.sizes = new Map(cards.filter(isGroup).map((g) => [g, membersOf(g, cards).length]));
      ctx.note(st.cards);
      if (!st.cards.some((c) => c.id === st.sel)) st.sel = null;
    } catch (e) { ctx.fail(e); st.cards = []; }
    exportBtn.disabled = !st.cards.length;
    paintList(); paintDetail();
    if (ctx.select && st.sel === ctx.select) { ctx.select = null; choose(st.sel, true); listEl.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' }); }
  }
  // Les photos de la liste ne sont demandées que pour les lignes qui se montrent.
  const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { seen.unobserve(e.target); photoInto(e.target.querySelector('.avatar'), accountId, e.target.dataset.id); }
  }, { rootMargin: '400px 0px' }) : null;
  function paintList() {
    seen?.disconnect();
    const q = /^[\d\s().+-]{4,}$/.test(st.q) ? digits(st.q) : st.q, shown = st.cards.filter((c) => !q || st.texts.get(c).includes(q) || st.texts.get(c).includes(st.q));
    listEl.replaceChildren(...(shown.length ? shown.map((c) => {
      const group = isGroup(c), row = h('button.c-row', { type: 'button', role: 'option', 'aria-selected': String(c.id === st.sel), 'data-id': c.id, onclick: () => choose(c.id, true) },
        group ? groupAvatar() : avatar({ name: nameOf(c), email: emailsOf(c)[0] }),
        h('span.c-row-main', h('strong', nameOf(c)), h('span.muted', group ? groupSize(st.sizes.get(c) || 0) : emailsOf(c)[0] || phonesOf(c)[0] || '')));
      if (!group) { if (seen) seen.observe(row); else photoInto(row.querySelector('.avatar'), accountId, c.id); }
      return row;
    }) : [h('div.empty', icon('users', 44), h('p', st.q ? t('Aucun résultat') : t('Aucun contact pour l’instant')), !st.q && ctx.own && h('p.muted.pad', t('Votre serveur de courriel n’a pas de carnet d’adresses : Harfang en tient un pour vous, commun à ceux de vos comptes qui n’en ont pas.')))]));
  }
  // La liste n'est pas redessinée : le curseur reste sur la fiche choisie, et les flèches passent à la suivante.
  function choose(id, open = false) {
    st.sel = id;
    for (const r of listEl.children) r.setAttribute?.('aria-selected', String(r.dataset.id === id));
    paintDetail();
    if (open) { host.querySelector('.mod').classList.add('is-detail'); backCheck(); }
  }
  listEl.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], rows = [...listEl.querySelectorAll('.c-row')], i = rows.indexOf(document.activeElement);
    const next = step ? rows[i + step] : e.key === 'Home' ? rows[0] : e.key === 'End' ? rows.at(-1) : null;
    if (!next || i < 0) return;
    e.preventDefault(); next.focus(); choose(next.dataset.id);
  });
  const back = () => ibtn('back', t('Retour à la liste'), () => { host.querySelector('.mod').classList.remove('is-detail'); backCheck(); }, { class: 'only-mobile' });
  const line = (ic, content) => h('div.c-line', icon(ic, 18), content);
  function paintDetail() {
    const c = st.cards.find((x) => x.id === st.sel);
    if (!c) return detail.replaceChildren(h('div.empty', icon('users', 56), h('p.big', t('Sélectionnez un contact'))));
    if (isGroup(c)) return paintGroup(c);
    const org = vals(c.organizations)[0]?.name, note = vals(c.notes)[0]?.note, job = vals(c.titles)[0]?.name, nick = vals(c.nicknames)[0]?.name, birth = birthOf(c);
    const groups = st.cards.filter((g) => isGroup(g) && holds(g, c));
    detail.replaceChildren(
      h('div.c-head', back(),
        photoInto(avatar({ name: nameOf(c), email: emailsOf(c)[0] }, 'xl'), accountId, c.id), h('div', h('h2', nameOf(c)), (job || org) && h('p.muted', [job, org].filter(Boolean).join(', ')), nick && h('p.muted', `« ${nick} »`)),
        h('div.c-actions', emailsOf(c)[0] && h('button.btn.primary', { type: 'button', onclick: () => ctx.compose(emailsOf(c).slice(0, 1).map((email) => ({ name: nameOf(c), email }))) }, icon('compose', 16), h('span', t('Écrire'))),
          ibtn('compose', t('Modifier'), () => edit(c)), ibtn('users', t('Groupes'), (e) => groupsMenu(e.currentTarget, c)), ibtn('upload', t('Exporter cette fiche (.vcf)'), () => exportSome([c], nameOf(c))), ibtn('trash', t('Supprimer'), () => remove(c)))),
      h('div.c-body',
        emailsOf(c).map((email) => line('mail', h('button.linkbtn', { type: 'button', onclick: () => ctx.compose([{ name: nameOf(c), email }]) }, email))),
        phonesOf(c).map((n) => line('phone', h('a', { href: telOf(n) }, n))),
        vals(c.addresses).map(addressOf).filter(Boolean).map((a) => line('place', h('p.c-note', a))),
        birth && line('calendar', h('span', t('Né(e) le {0}', birth))),
        linksOf(c).map((u) => line('link', h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, u))),
        org && line('org', h('span', org)),
        groups.length > 0 && line('users', h('div.c-tags', { role: 'list', 'aria-label': t('Groupes') }, groups.map((g) => h('button.c-tag', { type: 'button', role: 'listitem', onclick: () => choose(g.id, true) }, nameOf(g))))),
        note && line('draft', h('p.c-note', note))));
  }
  // Un groupe : ses membres, et de quoi leur écrire à tous.
  function paintGroup(g) {
    const members = membersOf(g, st.cards), people = peopleOf(g, st.cards), who = (m) => (m.card ? nameOf(m.card) : m.email);
    const faceOf = (m) => (m.card && isGroup(m.card) ? groupAvatar() : m.card ? photoInto(avatar({ name: nameOf(m.card), email: emailsOf(m.card)[0] }), accountId, m.card.id) : avatar({ name: '', email: m.email }));
    detail.replaceChildren(
      h('div.c-head', back(), groupAvatar('xl'), h('div', h('h2', nameOf(g)), h('p.muted', groupSize(members.length))),
        h('div.c-actions', h('button.btn.primary', { type: 'button', disabled: !people.length, title: people.length ? null : t('Personne dans ce groupe n’a d’adresse.'), onclick: () => ctx.compose(people) }, icon('compose', 16), h('span', t('Écrire au groupe'))),
          ibtn('compose', t('Modifier'), () => groupEdit(g)), ibtn('upload', t('Exporter ce groupe (.vcf)'), () => exportSome([g, ...members.map((m) => m.card).filter(Boolean)], nameOf(g))), ibtn('trash', t('Supprimer'), () => removeGroup(g)))),
      h('div.c-body', members.length ? h('ul.c-members', { 'aria-label': t('Membres') }, members.map((m) => h('li.c-member', faceOf(m),
        h('span.c-member-main', m.card ? h('button.linkbtn', { type: 'button', onclick: () => choose(m.card.id, true) }, nameOf(m.card)) : h('button.linkbtn', { type: 'button', title: t('Écrire à {0}', m.email), onclick: () => ctx.compose([{ name: '', email: m.email }]) }, m.email),
          m.card && !isGroup(m.card) && emailsOf(m.card)[0] && h('small.muted', emailsOf(m.card)[0]), m.card && isGroup(m.card) && h('small.muted', t('Groupe'))),
        ibtn('x', t('Retirer {0} du groupe', who(m)), () => dropMember(g, m)))))
        : h('p.muted', t('Ce groupe est vide. Ajoutez-y des personnes avec « Modifier ».'))));
  }
  // Les groupes d'une personne, cochés ; un clic l'y met ou l'en retire.
  function groupsMenu(anchor, c) {
    const groups = st.cards.filter(isGroup), key = memberKey(c);
    if (!key) return toast(t('Cette fiche n’a ni numéro ni adresse : elle ne peut pas entrer dans un groupe.'), { error: true });
    return menu(anchor, [
      groups.length > 0 && { title: t('Fait partie de') },
      ...groups.map((g) => ({ label: nameOf(g), checked: holds(g, c), fn: () => setMember(g, c, !holds(g, c)) })),
      groups.length > 0 && '-',
      { label: t('Nouveau groupe…'), icon: 'plus', fn: () => groupEdit(null, [c]) },
    ]);
  }
  async function change(id, patch, said) {
    try { await jmap([['ContactCard/set', { accountId, update: { [id]: patch } }, 's']], [CAP.contacts]); if (said) toast(said); await load(); } catch (e) { ctx.fail(e); }
  }
  const without = (g, c) => Object.fromEntries(Object.entries(g.members || {}).filter(([k, on]) => on && !holds({ members: { [k]: true } }, c)));
  const setMember = (g, c, on) => change(g.id, { members: on ? { ...without(g, c), [memberKey(c)]: true } : without(g, c) },
    on ? t('{0} fait maintenant partie de « {1} »', nameOf(c), nameOf(g)) : t('{0} ne fait plus partie de « {1} »', nameOf(c), nameOf(g)));
  const dropMember = (g, m) => change(g.id, { members: Object.fromEntries(Object.entries(g.members || {}).filter(([k, on]) => on && k !== m.key)) },
    t('{0} ne fait plus partie de « {1} »', m.card ? nameOf(m.card) : m.email, nameOf(g)));
  async function groupEdit(g, add = []) {
    const id = await editGroup(ctx, g, { cards: st.cards, book: st.book, add });
    if (!id) return;
    st.sel = id;
    await load();
    choose(id, true);
  }
  async function removeGroup(g) {
    if (!(await confirmDialog(t('Supprimer le groupe « {0} » ?', nameOf(g)), t('Les personnes qui en font partie restent dans vos contacts.'), t('Supprimer')))) return;
    try { await jmap([['ContactCard/set', { accountId, destroy: [g.id] }, 's']], [CAP.contacts]); st.sel = null; host.querySelector('.mod')?.classList.remove('is-detail'); backCheck(); await load(); } catch (e) { ctx.fail(e); }
  }
  // Les doublons : on montre ce qui semble être la même personne, on décoche ce qui ne l'est pas, et chaque paquet devient une
  // seule fiche, la plus complète, enrichie des autres. Les groupes suivent.
  async function dedupe() {
    const sets = duplicates(st.cards);
    if (!sets.length) return toast(t('Aucun doublon dans votre carnet.'));
    const why = { email: t('même courriel'), phone: t('même téléphone'), name: t('même nom') };
    const boxes = sets.map(() => h('input', { type: 'checkbox', checked: true }));
    const body = h('div.dups', h('p', sets.length > 1 ? t('{0} personnes semblent inscrites plus d’une fois. Décochez celles qui ne sont pas la même personne.', sets.length) : t('Une personne semble inscrite plus d’une fois. Décochez-la si ce n’est pas la même personne.')),
      h('ul.dup-list', sets.map((s, i) => h('li', h('label.dup', boxes[i],
        h('span.dup-main', h('span.dup-head', h('strong', nameOf(keeperOf(s.cards))), h('small.muted', s.reasons.map((r) => why[r]).join(' · '))),
          ...s.cards.map((c) => h('small.dup-card', [nameOf(c), ...emailsOf(c), ...phonesOf(c)].filter(Boolean).join(' · ')))))))),
      h('p.muted', t('Rien ne se perd : adresses, numéros, notes et photo passent dans la fiche gardée. La fusion ne peut pas être annulée.')));
    let done = 0;
    await dialog({ title: t('Fusionner les doublons'), body, ok: t('Fusionner'), wide: true, save: async () => {
      const chosen = sets.filter((_, i) => boxes[i].checked);
      if (!chosen.length) return true;
      try {
        // Les fiches entières : la liste n'avait pas leurs photos.
        const full = new Map((await whole(chosen.flatMap((s) => s.cards.map((c) => c.id)))).map((c) => [c.id, c]));
        const merges = chosen.map((s) => mergeCards(s.cards.map((c) => full.get(c.id) || c)));
        const update = { ...Object.fromEntries(merges.filter((m) => Object.keys(m.patch).length).map((m) => [m.keep.id, m.patch])), ...regroup(st.cards.filter(isGroup), merges) };
        // La fiche gardée est complétée d'abord ; les autres ne s'effacent qu'ensuite.
        if (Object.keys(update).length) await jmap([['ContactCard/set', { accountId, update }, 's']], [CAP.contacts]);
        await jmap([['ContactCard/set', { accountId, destroy: merges.flatMap((m) => m.gone.map((c) => c.id)) }, 's']], [CAP.contacts]);
        forgetPhotos(accountId, merges.map((m) => m.keep.id));
        done = merges.length;
        return true;
      } catch (e) { ctx.fail(e); await load(); return false; }
    } });
    if (!done) return undefined;
    toast(done > 1 ? t('{0} doublons fusionnés', done) : t('1 doublon fusionné'));
    return load();
  }
  async function edit(c) {
    const id = await editCard(ctx, c, { book: st.book });
    if (!id) return;
    st.sel = id;
    await load();
  }
  async function remove(c) {
    if (!(await confirmDialog(t('Supprimer {0} ?', nameOf(c)), t('Ce contact sera retiré de votre carnet d’adresses.'), t('Supprimer')))) return;
    try { await jmap([['ContactCard/set', { accountId, destroy: [c.id] }, 's']], [CAP.contacts]); st.sel = null; host.querySelector('.mod')?.classList.remove('is-detail'); backCheck(); await load(); } catch (e) { ctx.fail(e); }
  }
  await load();
}
