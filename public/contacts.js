// Contacts : le carnet d'adresses du serveur (JMAP pour les contacts, format JSContact).
import { h, icon, ibtn, t, toast, dialog, confirmDialog, avatar, locale } from './ui.js';
import { jmap, ref, CAP } from './jmap.js';

const vals = (o) => Object.values(o || {});
const nameOf = (c) => c.name?.full || (c.name?.components || []).map((x) => x.value).join(' ').trim() || vals(c.emails)[0]?.address || t('(sans nom)');
const emailsOf = (c) => vals(c.emails).map((e) => e.address).filter(Boolean);
const phonesOf = (c) => vals(c.phones).map((p) => p.number).filter(Boolean);

export async function mountContacts(host, ctx) {
  const st = { cards: [], book: null, sel: null, q: '' };
  const listEl = h('div.c-list', { role: 'listbox', 'aria-label': t('Contacts') });
  const detail = h('section.c-detail', { 'aria-label': t('Fiche du contact') });
  const search = h('input', { type: 'search', placeholder: t('Rechercher un contact'), 'aria-label': t('Rechercher un contact'), oninput: () => { st.q = search.value.toLowerCase(); paintList(); } });
  const picker = h('input', { type: 'file', accept: '.vcf,text/vcard,text/x-vcard', hidden: true, onchange: async () => { const f = picker.files[0]; picker.value = ''; if (f) importVcf(await f.text()); } });
  // Import d'un carnet existant : on lit nom, courriels, téléphones, entreprise et note de chaque fiche vCard.
  async function importVcf(text) {
    const cards = [];
    for (const block of text.replace(/\r?\n[ \t]/g, '').split(/BEGIN:VCARD/i).slice(1)) {
      const c = { emails: [], phones: [] };
      for (const line of block.split(/\r?\n/)) {
        const m = /^(?:[\w-]+\.)?([\w-]+)((?:;[^:]*)?):(.*)$/.exec(line);
        if (!m) continue;
        const key = m[1].toUpperCase(), val = m[3].replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
        if (!val) continue;
        if (key === 'FN') c.full = val;
        else if (key === 'N' && !c.full) c.full = val.split(';').slice(0, 2).reverse().join(' ').trim();
        else if (key === 'EMAIL') c.emails.push(val);
        else if (key === 'TEL') c.phones.push(val);
        else if (key === 'ORG') c.org = val.split(';')[0];
        else if (key === 'NOTE') c.note = val;
      }
      if (c.full || c.emails.length) cards.push(c);
    }
    if (!cards.length) return toast(t('Aucune fiche lisible dans ce fichier.'), { error: true });
    try {
      for (let i = 0; i < cards.length; i += 50) {
        await jmap([['ContactCard/set', { accountId: ctx.accountId(), create: Object.fromEntries(cards.slice(i, i + 50).map((c, n) => ['c' + n, {
          '@type': 'Card', version: '1.0', kind: 'individual', ...(st.book ? { addressBookIds: { [st.book]: true } } : {}), name: { full: c.full || c.emails[0] },
          ...(c.emails.length ? { emails: Object.fromEntries(c.emails.map((address, k) => ['e' + (k + 1), { address }])) } : {}),
          ...(c.phones.length ? { phones: Object.fromEntries(c.phones.map((number, k) => ['p' + (k + 1), { number }])) } : {}),
          ...(c.org ? { organizations: { o1: { name: c.org } } } : {}), ...(c.note ? { notes: { n1: { note: c.note } } } : {}) }])) }, 's']], [CAP.contacts]);
      }
      toast(t('{0} contacts importés', cards.length));
    } catch (e) { ctx.fail(e); }
    load();
  }
  document.title = `${t('Contacts')} — Harfang`;
  host.replaceChildren(h('div.mod',
    h('div.mod-bar', h('h1', t('Contacts')), h('div.search.mod-search', icon('search'), search),
      h('button.btn', { type: 'button', title: t('Importer un fichier vCard (.vcf)'), onclick: () => picker.click() }, icon('download', 16), h('span', t('Importer'))), picker,
      h('button.btn.primary', { type: 'button', onclick: () => edit(null) }, icon('plus', 16), h('span', t('Nouveau contact')))),
    h('div.c-panes', listEl, detail)));

  async function load() {
    listEl.replaceChildren(h('p.muted.pad', t('Chargement…')));
    try {
      const r = await jmap([
        ['AddressBook/get', { accountId: ctx.accountId(), ids: null }, 'b'],
        ['ContactCard/query', { accountId: ctx.accountId() }, 'q'],
        ['ContactCard/get', { accountId: ctx.accountId(), '#ids': ref('q', 'ContactCard/query', '/ids') }, 'c'],
      ], [CAP.contacts]);
      st.book = (r.b.list.find((b) => b.isDefault) || r.b.list[0])?.id || null;
      st.cards = r.c.list.sort((a, b) => nameOf(a).localeCompare(nameOf(b), locale()));
      ctx.remember(st.cards.flatMap((c) => emailsOf(c).map((email) => ({ name: nameOf(c), email }))));
      if (!st.cards.some((c) => c.id === st.sel)) st.sel = null;
    } catch (e) { ctx.fail(e); st.cards = []; }
    paintList(); paintDetail();
  }
  function paintList() {
    const shown = st.cards.filter((c) => !st.q || `${nameOf(c)} ${emailsOf(c).join(' ')}`.toLowerCase().includes(st.q));
    listEl.replaceChildren(...(shown.length ? shown.map((c) => h('button.c-row', { type: 'button', role: 'option', 'aria-selected': String(c.id === st.sel),
      onclick: () => { st.sel = c.id; paintList(); paintDetail(); host.querySelector('.mod').classList.add('is-detail'); } },
      avatar({ name: nameOf(c), email: emailsOf(c)[0] }), h('span.c-row-main', h('strong', nameOf(c)), h('span.muted', emailsOf(c)[0] || phonesOf(c)[0] || ''))))
      : [h('div.empty', icon('users', 44), h('p', st.q ? t('Aucun résultat') : t('Aucun contact pour l’instant')))]));
  }
  function paintDetail() {
    const c = st.cards.find((x) => x.id === st.sel);
    if (!c) return detail.replaceChildren(h('div.empty', icon('users', 56), h('p.big', t('Sélectionnez un contact'))));
    const org = vals(c.organizations)[0]?.name, note = vals(c.notes)[0]?.note;
    const line = (ic, content) => h('div.c-line', icon(ic, 18), content);
    detail.replaceChildren(
      h('div.c-head', ibtn('back', t('Retour à la liste'), () => host.querySelector('.mod').classList.remove('is-detail'), { class: 'only-mobile' }),
        avatar({ name: nameOf(c), email: emailsOf(c)[0] }, 'xl'), h('div', h('h2', nameOf(c)), org && h('p.muted', org)),
        h('div.c-actions', emailsOf(c)[0] && h('button.btn.primary', { type: 'button', onclick: () => ctx.compose(emailsOf(c).slice(0, 1).map((email) => ({ name: nameOf(c), email }))) }, icon('compose', 16), h('span', t('Écrire'))),
          ibtn('compose', t('Modifier'), () => edit(c)), ibtn('trash', t('Supprimer'), () => remove(c)))),
      h('div.c-body',
        emailsOf(c).map((email) => line('mail', h('button.linkbtn', { type: 'button', onclick: () => ctx.compose([{ name: nameOf(c), email }]) }, email))),
        phonesOf(c).map((n) => line('phone', h('a', { href: 'tel:' + n.replace(/[^\d+]/g, '') }, n))),
        org && line('users', h('span', org)), note && line('draft', h('p.c-note', note))));
  }
  async function edit(c) {
    const f = (type, value = '', ph = '') => h('input.field', { type, value, placeholder: ph, autocomplete: 'off' });
    const name = f('text', c ? nameOf(c) : ''), e1 = f('email', c ? emailsOf(c)[0] : '', 'nom@exemple.com'), e2 = f('email', c ? emailsOf(c)[1] : ''), phone = f('tel', c ? phonesOf(c)[0] : ''),
      org = f('text', c ? vals(c.organizations)[0]?.name : '');
    const note = h('textarea.field', { rows: 3 }, c ? vals(c.notes)[0]?.note || '' : '');
    name.required = true;
    const row = (label, el) => h('label.stack', h('span', label), el);
    const ok = await dialog({ title: c ? t('Modifier le contact') : t('Nouveau contact'), ok: t('Enregistrer'), onOpen: () => name.focus(),
      body: h('div.form-grid', row(t('Nom complet'), name), row(t('Courriel'), e1), row(t('Autre courriel'), e2), row(t('Téléphone'), phone), row(t('Entreprise'), org), row(t('Notes'), note)) });
    if (!ok || !name.value.trim()) return;
    const emails = [e1.value.trim(), e2.value.trim()].filter(Boolean);
    const props = {
      name: { full: name.value.trim() },
      emails: emails.length ? Object.fromEntries(emails.map((address, i) => ['e' + (i + 1), { address }])) : null,
      phones: phone.value.trim() ? { p1: { number: phone.value.trim() } } : null,
      organizations: org.value.trim() ? { o1: { name: org.value.trim() } } : null,
      notes: note.value.trim() ? { n1: { note: note.value.trim() } } : null,
    };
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
