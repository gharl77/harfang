// Contacts : le carnet d'adresses du serveur (JMAP pour les contacts, format JSContact).
import { h, icon, ibtn, t, toast, dialog, confirmDialog, avatar, locale } from './ui.js';
import { backCheck } from './back.js';
import { allCards, bind, jmap, CAP } from './jmap.js';
import { textOf } from './parts.js';
import { cardKey, plain, readCards } from './vcard.js';

const vals = (o) => Object.values(o || {});
const nameOf = (c) => c.name?.full || (c.name?.components || []).map((x) => x.value).join(' ').trim() || vals(c.emails)[0]?.address || t('(sans nom)');
const emailsOf = (c) => vals(c.emails).map((e) => e.address).filter(Boolean);
const phonesOf = (c) => vals(c.phones).map((p) => p.number).filter(Boolean);
// De quoi composer un numéro : le poste ne se colle pas au numéro, il se compose après une pause.
export function telOf(n) {
  const m = /^(.*?\d)\s*(?:,+|;\s*ext=|;|(?:poste|post|ext(?:ension)?|p|x|#)\.?(?=\s*\d)|#)\s*(\d[\d#*]*)\s*$/i.exec(n) || [null, n, ''];
  return 'tel:' + m[1].replace(/[^\d+]/g, '') + (m[2] ? ',' + m[2].replace(/#/g, '%23') : '');
}
// Un numéro se cherche avec ou sans ses tirets.
const digits = (s) => String(s).replace(/\D/g, '');

export async function mountContacts(host, ctx) {
  const st = { cards: [], book: null, sel: null, q: '' };
  const listEl = h('div.c-list', { role: 'listbox', 'aria-label': t('Contacts') });
  const detail = h('section.c-detail', { 'aria-label': t('Fiche du contact') });
  const search = h('input', { type: 'search', placeholder: t('Rechercher un contact'), 'aria-label': t('Rechercher un contact'), oninput: () => { st.q = plain(search.value).trim(); paintList(); } });
  const picker = h('input', { type: 'file', accept: '.vcf,text/vcard,text/x-vcard', hidden: true, onchange: async () => { const f = picker.files[0]; picker.value = ''; if (f) importVcf(textOf(new Uint8Array(await f.arrayBuffer()))); } });
  const importLabel = h('span', t('Importer')), importBtn = h('button.btn', { type: 'button', title: t('Importer un fichier vCard (.vcf)'), onclick: () => picker.click() }, icon('download', 16), importLabel);
  // Import d'un carnet existant : on lit nom, courriels, téléphones, entreprise et note de chaque fiche vCard. Celles
  // qui sont déjà là ne sont pas répétées : un import interrompu peut être repris.
  async function importVcf(text) {
    const found = readCards(text), known = new Set(st.cards.map(cardKey));
    const cards = found.filter((c) => { const k = cardKey(c); return !known.has(k) && known.add(k); }), already = found.length - cards.length;
    if (!found.length) return toast(t('Aucune fiche lisible dans ce fichier.'), { error: true });
    if (!cards.length) return toast(t('Ces contacts sont déjà dans votre carnet.'));
    const run = bind(), accountId = ctx.accountId(), before = st.cards.length;
    let refused = '', broken = null;
    importBtn.disabled = true;
    for (let i = 0; i < cards.length && !broken; i += 50) {
      importLabel.textContent = t('Importation… {0} sur {1}', i, cards.length);
      const create = Object.fromEntries(cards.slice(i, i + 50).map((c, n) => ['c' + n, { ...c, ...(st.book ? { addressBookIds: { [st.book]: true } } : {}) }]));
      // Une fiche refusée n'empêche pas les autres.
      try { await run([['ContactCard/set', { accountId, create }, 's']], [CAP.contacts]); } catch (e) { if (e.jmap) refused = e.message; else broken = e; }
    }
    importBtn.disabled = false; importLabel.textContent = t('Importer');
    await load();
    if (broken) return ctx.fail(broken);
    const n = Math.max(0, st.cards.length - before), left = cards.length - n;
    if (n || !left) toast([n > 1 ? t('{0} contacts importés', n) : n ? t('1 contact importé') : '', already > 1 ? t('{0} étaient déjà là', already) : already ? t('1 était déjà là') : ''].filter(Boolean).join(' · '));
    if (refused && left > 0) toast(left > 1 ? t('{0} fiches refusées par le serveur : {1}', left, t(refused)) : t('1 fiche refusée par le serveur : {0}', t(refused)), { error: true });
  }
  document.title = `${t('Contacts')} — Harfang`;
  host.replaceChildren(h('div.mod',
    h('div.mod-bar', h('h1', t('Contacts')), h('div.search.mod-search', icon('search'), search),
      importBtn, picker,
      h('button.btn.primary', { type: 'button', onclick: () => edit(null) }, icon('plus', 16), h('span', t('Nouveau contact')))),
    h('div.c-panes', listEl, detail)));

  async function load() {
    listEl.replaceChildren(h('p.muted.pad', t('Chargement…')));
    try {
      const run = bind(), accountId = ctx.accountId();
      const books = (await run([['AddressBook/get', { accountId, ids: null }, 'b']], [CAP.contacts])).b.list, cards = await allCards(run, accountId);
      st.book = (books.find((b) => b.isDefault) || books[0])?.id || null;
      st.cards = cards.sort((a, b) => nameOf(a).localeCompare(nameOf(b), locale()));
      st.texts = new Map(cards.map((c) => [c, plain([nameOf(c), ...emailsOf(c), ...phonesOf(c), ...vals(c.organizations).map((o) => o.name || '')].join(' ')) + ' ' + phonesOf(c).map(digits).join(' ')]));
      ctx.remember(st.cards.flatMap((c) => emailsOf(c).map((email) => ({ name: nameOf(c), email }))));
      if (!st.cards.some((c) => c.id === st.sel)) st.sel = null;
    } catch (e) { ctx.fail(e); st.cards = []; }
    paintList(); paintDetail();
  }
  function paintList() {
    const q = /^[\d\s().+-]{4,}$/.test(st.q) ? digits(st.q) : st.q, shown = st.cards.filter((c) => !q || st.texts.get(c).includes(q) || st.texts.get(c).includes(st.q));
    listEl.replaceChildren(...(shown.length ? shown.map((c) => h('button.c-row', { type: 'button', role: 'option', 'aria-selected': String(c.id === st.sel), 'data-id': c.id,
      onclick: () => choose(c.id, true) },
      avatar({ name: nameOf(c), email: emailsOf(c)[0] }), h('span.c-row-main', h('strong', nameOf(c)), h('span.muted', emailsOf(c)[0] || phonesOf(c)[0] || ''))))
      : [h('div.empty', icon('users', 44), h('p', st.q ? t('Aucun résultat') : t('Aucun contact pour l’instant')))]));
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
    const org = vals(c.organizations)[0]?.name, note = vals(c.notes)[0]?.note;
    const line = (ic, content) => h('div.c-line', icon(ic, 18), content);
    detail.replaceChildren(
      h('div.c-head', ibtn('back', t('Retour à la liste'), () => { host.querySelector('.mod').classList.remove('is-detail'); backCheck(); }, { class: 'only-mobile' }),
        avatar({ name: nameOf(c), email: emailsOf(c)[0] }, 'xl'), h('div', h('h2', nameOf(c)), org && h('p.muted', org)),
        h('div.c-actions', emailsOf(c)[0] && h('button.btn.primary', { type: 'button', onclick: () => ctx.compose(emailsOf(c).slice(0, 1).map((email) => ({ name: nameOf(c), email }))) }, icon('compose', 16), h('span', t('Écrire'))),
          ibtn('compose', t('Modifier'), () => edit(c)), ibtn('trash', t('Supprimer'), () => remove(c)))),
      h('div.c-body',
        emailsOf(c).map((email) => line('mail', h('button.linkbtn', { type: 'button', onclick: () => ctx.compose([{ name: nameOf(c), email }]) }, email))),
        phonesOf(c).map((n) => line('phone', h('a', { href: telOf(n) }, n))),
        org && line('users', h('span', org)), note && line('draft', h('p.c-note', note))));
  }
  // Plusieurs courriels ou téléphones : un champ chacun. Ce que Harfang ne montre pas (étiquettes, usage…) reste
  // attaché à chaque valeur.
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
  async function edit(c) {
    const f = (type, value = '', ph = '') => h('input.field', { type, value, placeholder: ph, autocomplete: 'off' });
    const parts = c?.name?.components || [], part = (kind) => parts.find((x) => x.kind === kind)?.value || '';
    // Un nom rangé en prénom et nom le reste ; une fiche qui n'a qu'un nom complet aussi.
    const split = !c || parts.some((x) => x.kind === 'given' || x.kind === 'surname');
    const given = f('text', part('given')), surname = f('text', part('surname')), full = f('text', c ? nameOf(c) : '');
    const emails = many(c?.emails, 'e', 'address', 'email', 'nom@exemple.com', t('Courriel'), t('+ Ajouter un courriel'));
    const phones = many(c?.phones, 'p', 'number', 'tel', '', t('Téléphone'), t('+ Ajouter un téléphone'));
    const org = f('text', c ? vals(c.organizations)[0]?.name : '');
    const note = h('textarea.field', { rows: 3 }, c ? vals(c.notes)[0]?.note || '' : '');
    full.required = !split;
    const row = (label, el) => h('label.stack', h('span', label), el);
    const ok = await dialog({ title: c ? t('Modifier le contact') : t('Nouveau contact'), ok: t('Enregistrer'), onOpen: () => (split ? given : full).focus(),
      body: h('div.form-grid', split ? h('div.two', row(t('Prénom'), given), row(t('Nom de famille'), surname)) : row(t('Nom complet'), full), emails.el, phones.el, row(t('Entreprise'), org), row(t('Notes'), note)) });
    if (!ok) return;
    const g = given.value.trim(), s = surname.value.trim(), o = org.value.trim(), props = { emails: emails.value(), phones: phones.value() };
    if (o !== (c ? vals(c.organizations)[0]?.name || '' : '')) props.organizations = one(c?.organizations, 'o', 'name', o);
    if (note.value.trim() !== (c ? vals(c.notes)[0]?.note || '' : '').trim()) props.notes = one(c?.notes, 'n', 'note', note.value.trim());
    if (split && (!c || g !== part('given') || s !== part('surname'))) {
      const next = parts.filter((x) => x.kind !== 'given' && x.kind !== 'surname');
      if (g) next.push({ ...parts.find((x) => x.kind === 'given'), kind: 'given', value: g });
      if (s) next.push({ ...parts.find((x) => x.kind === 'surname'), kind: 'surname', value: s });
      next.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
      const said = next.filter((x) => ORDER.includes(x.kind)).map((x) => x.value).join(' ') || o || vals(props.emails)[0]?.address || '';
      if (!said) return toast(t('Indiquez au moins un nom, une entreprise ou une adresse.'), { error: true });
      props.name = { ...c?.name, full: said, ...(next.length ? { components: next } : {}) };
      if (!next.length) delete props.name.components;
    } else if (!split && full.value.trim() && full.value.trim() !== nameOf(c)) props.name = { ...c.name, full: full.value.trim() };
    // On n'envoie que ce qui a changé : rien d'autre ne peut se perdre.
    if (c) for (const k of ['emails', 'phones']) if (JSON.stringify(props[k] || {}) === JSON.stringify(c[k] || {})) delete props[k];
    if (c && !Object.keys(props).length) return;
    try {
      const args = c ? { update: { [c.id]: props } }
        : { create: { n: { '@type': 'Card', version: '1.0', kind: 'individual', ...(st.book ? { addressBookIds: { [st.book]: true } } : {}), ...Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) } } };
      const r = await jmap([['ContactCard/set', { accountId: ctx.accountId(), ...args }, 's']], [CAP.contacts]);
      st.sel = c ? c.id : r.s.created?.n?.id;
      toast(t('Contact enregistré'));
      await load();
    } catch (e) { ctx.fail(e); }
  }
  async function remove(c) {
    if (!(await confirmDialog(t('Supprimer {0} ?', nameOf(c)), t('Ce contact sera retiré de votre carnet d’adresses.'), t('Supprimer')))) return;
    try { await jmap([['ContactCard/set', { accountId: ctx.accountId(), destroy: [c.id] }, 's']], [CAP.contacts]); st.sel = null; await load(); } catch (e) { ctx.fail(e); }
  }
  await load();
}
