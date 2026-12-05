// « Faire le ménage » (le « Sweep » d'Outlook ; c'est Harfang, le serveur, qui le fait : voir lib/menage.js). Depuis un message,
// pour son expéditeur et ce dossier : tout ranger maintenant ; tout ranger, et ce qui viendra ; ne garder que le plus récent ; ne
// garder que les derniers jours. Ce qui part va à la corbeille, aux archives ou dans un autre dossier, et « Annuler » remet tout.
// Les ménages gardés se voient, et se retirent, dans Paramètres → Règles.
import { S, boxName, fail, flatBoxes, refreshBoxes, role, sync } from './app.js';
import { api, bind, setEmails } from './jmap.js';
import { dialog, h, icon, ibtn, t, toast, undoLabel, whenShown } from './ui.js';

export const TIDY_DAYS = [3, 7, 10, 30, 90];
const NOT_FROM = ['drafts', 'sent', 'trash', 'junk', 'outbox'], NOT_TO = ['drafts', 'sent', 'junk', 'outbox'];
const own = (b) => b && !b.shared;
const mine = (email) => (S.identities || []).some((i) => i.email?.toLowerCase() === email);
// Le dossier d'où l'on fait le ménage : celui qu'on regarde, s'il contient le message ; sinon le sien.
function sourceOf(e) {
  const here = S.boxes.get(S.boxId), ids = Object.keys(e.mailboxIds || {});
  const b = e.mailboxIds?.[S.boxId] && own(here) ? here : ids.map((id) => S.boxes.get(id)).find(own);
  return b && !NOT_FROM.includes(b.role) ? b : null;
}
// Où le reste peut aller : la corbeille, les archives, puis les autres dossiers du compte.
function places(from) {
  const first = [role('trash'), role('archive')].filter((b) => own(b) && b.id !== from.id);
  const rest = flatBoxes().filter(({ box: b }) => own(b) && b.id !== from.id && !first.includes(b) && !NOT_TO.includes(b.role) && b.role !== 'trash' && b.role !== 'archive');
  return [...first.map((box) => ({ box, depth: 0 })), ...rest];
}
// Le menu le propose-t-il pour ce message ?
export function tidyFor(e) {
  const sender = String(e?.from?.[0]?.email || '').trim().toLowerCase();
  if (!sender.includes('@') || !S.started || S.session?.viewing || mine(sender) || e.keywords?.$draft) return false;
  const from = sourceOf(e);
  return !!from && places(from).length > 0;
}
const keyOf = (to) => (to === role('trash')?.id ? 'trash' : to === role('archive')?.id ? 'archive' : to);
const placeName = (s) => boxName(s.to === 'trash' ? role('trash') : s.to === 'archive' ? role('archive') : S.boxes.get(s.to)) || t('(dossier disparu)');
// Ce que fait un ménage, en mots : « garder le plus récent ; le reste vers « Corbeille » ».
export function tidyText(s, name = placeName(s)) {
  return s.keep === 'all' ? t('tout ranger dans « {0} »', name) : s.keep === 'latest' ? t('garder le plus récent ; le reste dans « {0} »', name)
    : t('garder les {0} derniers jours ; le reste dans « {1} »', s.days, name);
}

// Les ménages gardés, et leur numéro de version : deux appareils qui enregistrent en même temps ne s'écrasent pas.
const read = (base) => api(base + '/menage', { read: true });
async function store(base, change) {
  for (let n = 0; ; n++) {
    const cur = await read(base);
    try { return { before: cur, after: await api(base + '/menage', { method: 'PUT', body: JSON.stringify({ list: change(cur.list), rev: cur.rev }) }) }; } catch (e) { if (e.status !== 409 || n) throw e; }
  }
}
const runIt = (base, body) => api(base + '/menage/run', { method: 'POST', body: JSON.stringify(body) });

export async function tidyDialog(e) {
  const from = sourceOf(e), sender = e.from[0], email = String(sender.email).trim().toLowerCase(), who = sender.name ? `${sender.name} <${email}>` : email;
  const spots = places(from);
  if (!spots.length) return;
  const name = 'tidy-' + Date.now().toString(36);
  const choice = (v, label, checked = false, extra = null) => h('label.inline', h('input', { type: 'radio', name, value: v, checked }), h('span', label), extra);
  const days = h('select.field.tidy-days', { 'aria-label': t('Nombre de jours'), onchange: () => { box.querySelector(`input[value=days]`).checked = true; } },
    TIDY_DAYS.map((d) => h('option', { value: d, selected: d === 10 }, t('{0} jours', d))));
  const to = h('select.field', { 'aria-label': t('Vers') }, spots.map(({ box: b, depth }) => h('option', { value: b.id }, ' '.repeat(depth * 2) + boxName(b))));
  const box = h('div.stack.thin.tidy-choices', { role: 'radiogroup', 'aria-label': t('Que faire') },
    choice('once', t('Tout ranger, maintenant'), true),
    choice('all', t('Tout ranger, maintenant et à l’avenir')),
    choice('latest', t('Garder seulement le plus récent')),
    choice('days', t('Garder seulement ceux des derniers'), false, days));
  const ok = await dialog({ title: t('Faire le ménage'), ok: t('Faire le ménage'), className: 'tidy-dlg',
    body: h('div.form-grid',
      h('p', t('Les messages de {0} dans « {1} » :', who, boxName(from))), box,
      h('label.stack', h('span', t('Ce qui part va dans')), to),
      h('p.muted', t('Un message marqué d’un indicateur reste où il est. Un ménage gardé se fait aussi pour ce qui arrive ensuite, et se retire dans Paramètres → Règles.'))) });
  if (!ok) return;
  const keep = box.querySelector('input:checked')?.value || 'once', dest = to.value, gen = S.gen, base = bind().base, acc = S.acc;
  const s = { id: Date.now().toString(36), from: email, ...(sender.name ? { name: String(sender.name).slice(0, 200) } : {}), box: from.id, to: keyOf(dest) };
  try {
    let out, before = null;
    if (keep === 'once') out = await runIt(base, { once: { ...s, keep: 'all' } });
    else {
      const saved = await store(base, (list) => [{ ...s, keep, ...(keep === 'days' ? { days: Number(days.value) } : {}) }, ...list.filter((x) => !(x.from === s.from && x.box === s.box))]);
      before = saved.before;
      if (gen === S.gen) S.session.sweeps = saved.after.list.length;
      out = await runIt(base, { force: true });
    }
    const n = out?.changed || 0, there = boxName(S.boxes.get(dest));
    const said = n ? (n > 1 ? t('Ménage fait : {0} messages rangés dans « {1} »', n, there) : t('Ménage fait : 1 message rangé dans « {0} »', there))
      : keep === 'once' ? t('Rien à ranger') : t('Ménage gardé : rien à ranger pour l’instant');
    const undo = out?.undo || {};
    toast(said, (n || before) ? { timeout: 10000, action: { label: undoLabel(), fn: async () => {
      try {
        // Le ménage gardé s'en va d'abord : sinon il rangerait de nouveau ce qu'on remet.
        if (before) { const back = await store(base, (list) => restoreList(list, before.list, s)); if (gen === S.gen) S.session.sweeps = back.after.list.length; }
        if (Object.keys(undo).length) await setEmails(bind(), acc, { update: undo });
        toast(t('Ménage annulé'));
      } catch (err) { fail(err); }
      if (gen === S.gen) { refreshBoxes(); sync(); }
    } } } : {});
    if (gen === S.gen && n) { refreshBoxes(); sync(); }
  } catch (err) { fail(err); }
}
// « Annuler » : la liste d'avant pour cet expéditeur et ce dossier, sans toucher à ce qui a changé ailleurs entre-temps.
function restoreList(now, before, s) {
  const same = (x) => x.from === s.from && x.box === s.box, old = before.find(same);
  return [...(old ? [old] : []), ...now.filter((x) => !same(x))];
}

// Pendant la synchronisation : ce qui vient d'arriver passe aussi par le ménage (le serveur ne le fait pas plus d'une fois par minute).
let going = null;
export async function applyTidy() {
  if (!S.started || !S.session?.sweeps || S.session.viewing) return 0;
  going ||= api(bind().base + '/menage/run', { method: 'POST', body: '{}' }).then((r) => r?.changed || 0, () => 0).finally(() => { going = null; });
  return Promise.race([going, new Promise((r) => setTimeout(() => r(0), 4000))]);
}

// Paramètres → Règles : les ménages gardés, à retirer.
export function tidyList(ctx) {
  const list = h('div.items', h('p.muted', t('Chargement…')));
  const base = bind().base;
  const paint = (all) => {
    list.replaceChildren(...(all.length ? all.map((s) => h('div.item', icon('broom', 16),
      h('span.item-name', h('b', s.name ? `${s.name} <${s.from}>` : s.from), h('span.muted', ` · ${boxName(ctx.box(s.box)) || t('(dossier disparu)')} : ${tidyText(s)}`)),
      ibtn('x', t('Retirer le ménage de {0}', s.from), async () => {
        try {
          const r = await store(base, (cur) => cur.filter((x) => x.id !== s.id));
          S.session.sweeps = r.after.list.length;
          toast(t('Ménage retiré : {0}', s.from));
          paint(r.after.list);
        } catch (e) { fail(e); }
      }))) : [h('p.muted', t('Aucun ménage gardé. Depuis un message, « Faire le ménage… » range ce que vous envoie un expéditeur.'))]));
  };
  whenShown(list, () => read(base).then((r) => paint(r.list || []), (e) => list.replaceChildren(h('p.form-error', t(e.message)))));
  return h('div.setting.col.tidy-list', h('span.setting-label', t('Ménage automatique'),
    h('small', t('Pour un expéditeur, dans un dossier : Harfang garde le plus récent, ou les derniers jours, et range le reste. Il le fait quand Harfang est ouvert, et en tout temps si le compte est à l’écoute.'))), list);
}
