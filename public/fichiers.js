// Toutes les pièces jointes : les fichiers reçus et envoyés, de tous les dossiers, sans avoir à retrouver le message qui les
// porte. Par genre (images, PDF, documents), par sens (reçus, envoyés), et par recherche.
import { S, openById, role } from './app.js';
import { isFile, kindOf } from './genres.js';
import { bind, settled } from './jmap.js';
import { attName } from './mailview.js';
import { attUrl, canPreview, viewAttachment } from './reader.js';
import { debounce, dialog, fmtSize, h, ibtn, icon, shortDate, t, who } from './ui.js';

const PAGE = 100, THUMB = 5e6;
const PROPS = ['subject', 'from', 'to', 'receivedAt', 'mailboxIds', 'attachments'];
const BODY = ['partId', 'blobId', 'name', 'type', 'size', 'disposition', 'cid'];
const ICON = { image: 'image', pdf: 'draft', doc: 'draft', other: 'clip' };

export async function filesDialog() {
  if (!S.started) return;
  const run = bind(), acc = S.acc, mine = new Set(S.identities.map((i) => String(i.email || '').toLowerCase()));
  let dlg = null, files = [], pos = 0, total = 0, turn = 0, kind = 'all';
  const status = h('p.muted', { role: 'status' }), list = h('div.files-list');
  const search = h('input.field', { type: 'search', placeholder: t('Nom du fichier, expéditeur, objet…'), 'aria-label': t('Chercher dans les pièces jointes'), maxlength: '200', oninput: debounce(() => load(), 450) });
  const where = h('select.field', { 'aria-label': t('Lesquelles'), onchange: () => load() },
    [['all', t('Reçues et envoyées')], ['in', t('Reçues')], ['out', t('Envoyées')]].map(([v, l]) => h('option', { value: v }, l)));
  const kinds = h('div.chips.files-kinds', { role: 'group', 'aria-label': t('Genre de fichier') },
    [['all', t('Tous')], ['image', t('Images')], ['pdf', 'PDF'], ['doc', t('Documents')], ['other', t('Autres')]].map(([k, l]) => h('button.chipbtn', { type: 'button', 'data-k': k, 'aria-pressed': String(k === kind),
      onclick: () => { kind = k; for (const b of kinds.children) b.setAttribute('aria-pressed', String(b.dataset.k === k)); paint(); } }, l)));
  const more = h('button.btn', { type: 'button', hidden: true, onclick: () => load(true) }, t('Voir plus'));

  // Où chercher : jamais la corbeille, les indésirables ni les brouillons ; « Reçues » laisse aussi les envoyés de côté.
  const filter = () => {
    const sent = role('sent')?.id, skip = [role('trash')?.id, role('junk')?.id, role('drafts')?.id, ...(where.value === 'in' ? [sent] : [])].filter(Boolean), text = search.value.trim();
    return { hasAttachment: true, ...(where.value === 'out' && sent ? { inMailbox: sent } : skip.length ? { inMailboxOtherThan: skip } : {}), ...(text ? { text } : {}) };
  };
  const fromMe = (e) => mine.has(String(e.from?.[0]?.email || '').toLowerCase()) || Object.keys(e.mailboxIds || {}).some((id) => S.boxes.get(id)?.role === 'sent');
  const row = ({ att: a, email: e }) => {
    const name = attName(a), k = kindOf(a);
    const pic = k === 'image' && canPreview(a) && (a.size || 0) <= THUMB ? h('img.files-thumb', { src: attUrl(a), loading: 'lazy', decoding: 'async', alt: '' }) : h('span.files-ico', icon(ICON[k], 20));
    return h('div.files-row', { 'data-kind': k }, pic,
      h('div.files-main',
        h('a.files-name', { href: attUrl(a), target: '_blank', rel: 'noopener', title: t('Ouvrir « {0} »', name), onclick: (ev) => { if (canPreview(a) && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); viewAttachment(a); } } }, h('bdi', name)),
        h('small.muted', [fromMe(e) ? t('À {0}', who(e.to?.[0]) || '') : who(e.from?.[0]), shortDate(e.receivedAt), fmtSize(a.size || 0)].filter(Boolean).join(' · ')),
        h('small.muted.files-subj', h('bdi', e.subject || t('(sans objet)')))),
      h('a.ibtn', { href: attUrl(a, true), download: name, title: t('Télécharger « {0} »', name), 'aria-label': t('Télécharger « {0} »', name) }, icon('download', 16)),
      ibtn('mail', t('Ouvrir le message'), () => { dlg?.close(); openById(e.id); }));
  };
  function paint() {
    const shown = files.filter((f) => kind === 'all' || kindOf(f.att) === kind), partial = pos < total;
    list.replaceChildren(...shown.map(row));
    status.textContent = !files.length ? (search.value.trim() ? t('Aucune pièce jointe ne correspond.') : t('Aucune pièce jointe trouvée.'))
      : !shown.length ? t('Aucun fichier de ce genre parmi les {0} trouvés.', files.length)
        : partial ? t('{0} fichiers, dans les {1} messages les plus récents sur {2}.', shown.length, pos, total)
          : shown.length > 1 ? t('{0} fichiers', shown.length) : t('1 fichier');
    more.hidden = !partial;
  }
  async function load(next = false) {
    const mine2 = next ? turn : ++turn, alive = () => mine2 === turn && !!dlg?.open;
    if (!next) { files = []; pos = 0; total = 0; list.replaceChildren(); }
    more.hidden = true; status.textContent = t('Recherche…');
    try {
      const q = await settled(run, { accountId: acc, filter: filter(), sort: [{ property: 'receivedAt', isAscending: false }], position: pos, limit: PAGE, calculateTotal: true },
        { alive, tell: (s) => { if (alive()) status.textContent = t('Recherche en cours : {0} sur {1} dossiers', s.done, s.total); } });
      if (!alive()) return;
      const got = q.ids.length ? (await run([['Email/get', { accountId: acc, ids: q.ids, properties: PROPS, bodyProperties: BODY }, 'e']])).e.list : [];
      if (!alive()) return;
      const order = new Map(q.ids.map((id, i) => [id, i]));
      got.sort((x, y) => order.get(x.id) - order.get(y.id));
      for (const e of got) for (const a of e.attachments || []) if (isFile(a)) files.push({ att: a, email: e });
      pos += q.ids.length; total = Math.max(q.total ?? 0, pos);
      paint();
    } catch (e) { if (alive()) status.textContent = t(e.message); }
  }
  await dialog({ title: t('Pièces jointes'), ok: t('Fermer'), cancel: null, wide: true, onOpen: (d) => { dlg = d; load(); },
    body: h('div.files', h('div.two', search, where), kinds, status, list, h('div.files-more', more)) });
  turn++;
}
