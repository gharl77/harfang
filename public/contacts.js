// Contacts : le carnet d'adresses du serveur, ou celui que Harfang tient pour qui n'en a pas (JMAP pour les contacts, format JSContact).
import { forgetBirths } from './agendas.js';
import { h, icon, ibtn, t, toast, dialog, confirmDialog, avatar, locale } from './ui.js';
import { backCheck } from './back.js';
import { allCards, bind, jmap, CAP } from './jmap.js';
import { textOf } from './parts.js';
import { cardKey, plain, readCards, writeCards } from './vcard.js';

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

const bookId = async (run, accountId) => { const l = (await run([['AddressBook/get', { accountId, ids: null }, 'b']], [CAP.contacts])).b.list; return (l.find((b) => b.isDefault) || l[0])?.id || null; };
// Enregistre ces fiches, sauf celles que le carnet a déjà : un import interrompu peut être repris.
export async function importCards(ctx, found, { have, book, said } = {}) {
  const run = bind(), accountId = ctx.accountId();
  have ||= await allCards(run, accountId);
  book ??= await bookId(run, accountId);
  const known = new Set(have.map(cardKey)), cards = found.filter((c) => { const k = cardKey(c); return !known.has(k) && known.add(k); });
  const out = { wanted: cards.length, already: found.length - cards.length, refused: '', broken: null };
  for (let i = 0; i < cards.length && !out.broken; i += 50) {
    said?.(i, cards.length);
    const create = Object.fromEntries(cards.slice(i, i + 50).map((c, n) => ['c' + n, { ...c, ...(book ? { addressBookIds: { [book]: true } } : {}) }]));
    // Une fiche refusée n'empêche pas les autres.
    try { await run([['ContactCard/set', { accountId, create }, 's']], [CAP.contacts]); } catch (e) { if (e.jmap) out.refused = e.message; else out.broken = e; }
  }
  const now = out.wanted ? await allCards(run, accountId).catch(() => null) : have;
  out.cards = now || have;
  out.added = Math.max(0, out.cards.length - have.length);
  return out;
}
// Ce qu'un import a donné, en un mot.
export function tellImport(ctx, r) {
  if (r.broken) return ctx.fail(r.broken);
  if (!r.wanted) return toast(t('Ces contacts sont déjà dans votre carnet.'));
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
        : { create: { n: { '@type': 'Card', version: '1.0', kind: 'individual', ...(book ? { addressBookIds: { [book]: true } } : {}), ...Object.fromEntries(Object.entries({ ...fill, ...props }).filter(([, v]) => v != null)) } } };
      const r = await run([['ContactCard/set', { accountId, ...args }, 's']], [CAP.contacts]);
      saved = c ? c.id : r.s.created?.n?.id;
      toast(t('Contact enregistré'));
      forgetBirths();
      ctx.saved?.({ ...c, ...fill, ...props, id: saved });
      return true;
    } catch (e) { ctx.fail(e); return false; }
  };
  await dialog({ title: c ? t('Modifier le contact') : t('Nouveau contact'), ok: t('Enregistrer'), save, onOpen: () => (split ? given : full).focus(),
    body: h('div.form-grid', split ? h('div.two', row(t('Prénom'), given), row(t('Nom de famille'), surname)) : row(t('Nom complet'), full), emails.el, phones.el, row(t('Entreprise'), org), h('label.stack', h('span', t('Anniversaire')), birth, vague && h('small.muted', t('Pour l’instant : {0}, sans l’année.', vague))), row(t('Notes'), note)) });
  return saved;
}

// « ctx » : { accountId(), compose(destinataires), note(fiches), fail, own : le carnet est celui de Harfang, select : une fiche }
export async function mountContacts(host, ctx) {
  const st = { cards: [], book: null, sel: ctx.select || null, q: '' };
  const listEl = h('div.c-list', { role: 'listbox', 'aria-label': t('Contacts') });
  const detail = h('section.c-detail', { 'aria-label': t('Fiche du contact') });
  const search = h('input', { type: 'search', placeholder: t('Rechercher un contact'), 'aria-label': t('Rechercher un contact'), oninput: () => { st.q = plain(search.value).trim(); paintList(); } });
  const picker = h('input', { type: 'file', accept: '.vcf,text/vcard,text/x-vcard', hidden: true, onchange: async () => { const f = picker.files[0]; picker.value = ''; if (f) importVcf(textOf(new Uint8Array(await f.arrayBuffer()))); } });
  const importLabel = h('span', t('Importer')), importBtn = h('button.btn', { type: 'button', title: t('Importer un fichier vCard (.vcf)'), onclick: () => picker.click() }, icon('download', 16), importLabel);
  const exportBtn = ibtn('upload', t('Exporter tous les contacts (.vcf)'), () => save(st.cards, 'contacts'));
  async function importVcf(text) {
    const found = readCards(text);
    if (!found.length) return toast(t('Aucune fiche lisible dans ce fichier.'), { error: true });
    importBtn.disabled = true;
    const r = await importCards(ctx, found, { have: st.cards, book: st.book, said: (i, n) => { importLabel.textContent = t('Importation… {0} sur {1}', i, n); } }).catch((e) => ({ broken: e }));
    importBtn.disabled = false; importLabel.textContent = t('Importer');
    await load();
    tellImport(ctx, r);
  }
  // Un carnet se garde où l'on veut : toutes les fiches, ou une seule, dans un fichier que tout logiciel sait lire.
  function save(cards, name) {
    const url = URL.createObjectURL(new Blob([writeCards(cards)], { type: 'text/vcard' }));
    h('a', { href: url, download: `${plain(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'contact'}.vcf` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60e3);
  }
  document.title = `${t('Contacts')} — Harfang`;
  host.replaceChildren(h('div.mod',
    h('div.mod-bar', h('h1', t('Contacts')), h('div.search.mod-search', icon('search'), search),
      importBtn, exportBtn, picker,
      h('button.btn.primary', { type: 'button', onclick: () => edit(null) }, icon('plus', 16), h('span', t('Nouveau contact')))),
    h('div.c-panes', listEl, detail)));

  async function load() {
    listEl.replaceChildren(h('p.muted.pad', t('Chargement…')));
    try {
      const run = bind(), accountId = ctx.accountId();
      st.book = await bookId(run, accountId);
      const cards = await allCards(run, accountId);
      st.cards = cards.sort((a, b) => nameOf(a).localeCompare(nameOf(b), locale()));
      st.texts = new Map(cards.map((c) => [c, plain([nameOf(c), ...emailsOf(c), ...phonesOf(c), ...vals(c.organizations).map((o) => o.name || '')].join(' ')) + ' ' + phonesOf(c).map(digits).join(' ')]));
      ctx.note(st.cards);
      if (!st.cards.some((c) => c.id === st.sel)) st.sel = null;
    } catch (e) { ctx.fail(e); st.cards = []; }
    exportBtn.disabled = !st.cards.length;
    paintList(); paintDetail();
    if (ctx.select && st.sel === ctx.select) { ctx.select = null; choose(st.sel, true); listEl.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' }); }
  }
  function paintList() {
    const q = /^[\d\s().+-]{4,}$/.test(st.q) ? digits(st.q) : st.q, shown = st.cards.filter((c) => !q || st.texts.get(c).includes(q) || st.texts.get(c).includes(st.q));
    listEl.replaceChildren(...(shown.length ? shown.map((c) => h('button.c-row', { type: 'button', role: 'option', 'aria-selected': String(c.id === st.sel), 'data-id': c.id,
      onclick: () => choose(c.id, true) },
      avatar({ name: nameOf(c), email: emailsOf(c)[0] }), h('span.c-row-main', h('strong', nameOf(c)), h('span.muted', emailsOf(c)[0] || phonesOf(c)[0] || ''))))
      : [h('div.empty', icon('users', 44), h('p', st.q ? t('Aucun résultat') : t('Aucun contact pour l’instant')), !st.q && ctx.own && h('p.muted.pad', t('Votre serveur de courriel n’a pas de carnet d’adresses : Harfang en tient un pour vous, commun à ceux de vos comptes qui n’en ont pas.')))]));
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
  function paintDetail() {
    const c = st.cards.find((x) => x.id === st.sel);
    if (!c) return detail.replaceChildren(h('div.empty', icon('users', 56), h('p.big', t('Sélectionnez un contact'))));
    const org = vals(c.organizations)[0]?.name, note = vals(c.notes)[0]?.note, job = vals(c.titles)[0]?.name, nick = vals(c.nicknames)[0]?.name, birth = birthOf(c);
    const line = (ic, content) => h('div.c-line', icon(ic, 18), content);
    detail.replaceChildren(
      h('div.c-head', ibtn('back', t('Retour à la liste'), () => { host.querySelector('.mod').classList.remove('is-detail'); backCheck(); }, { class: 'only-mobile' }),
        avatar({ name: nameOf(c), email: emailsOf(c)[0] }, 'xl'), h('div', h('h2', nameOf(c)), (job || org) && h('p.muted', [job, org].filter(Boolean).join(', ')), nick && h('p.muted', `« ${nick} »`)),
        h('div.c-actions', emailsOf(c)[0] && h('button.btn.primary', { type: 'button', onclick: () => ctx.compose(emailsOf(c).slice(0, 1).map((email) => ({ name: nameOf(c), email }))) }, icon('compose', 16), h('span', t('Écrire'))),
          ibtn('compose', t('Modifier'), () => edit(c)), ibtn('upload', t('Exporter cette fiche (.vcf)'), () => save([c], nameOf(c))), ibtn('trash', t('Supprimer'), () => remove(c)))),
      h('div.c-body',
        emailsOf(c).map((email) => line('mail', h('button.linkbtn', { type: 'button', onclick: () => ctx.compose([{ name: nameOf(c), email }]) }, email))),
        phonesOf(c).map((n) => line('phone', h('a', { href: telOf(n) }, n))),
        vals(c.addresses).map(addressOf).filter(Boolean).map((a) => line('place', h('p.c-note', a))),
        birth && line('calendar', h('span', t('Né(e) le {0}', birth))),
        linksOf(c).map((u) => line('link', h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, u))),
        org && line('users', h('span', org)), note && line('draft', h('p.c-note', note))));
  }
  async function edit(c) {
    const id = await editCard(ctx, c, { book: st.book });
    if (!id) return;
    st.sel = id;
    await load();
  }
  async function remove(c) {
    if (!(await confirmDialog(t('Supprimer {0} ?', nameOf(c)), t('Ce contact sera retiré de votre carnet d’adresses.'), t('Supprimer')))) return;
    try { await jmap([['ContactCard/set', { accountId: ctx.accountId(), destroy: [c.id] }, 's']], [CAP.contacts]); st.sel = null; host.querySelector('.mod')?.classList.remove('is-detail'); backCheck(); await load(); } catch (e) { ctx.fail(e); }
  }
  await load();
}
