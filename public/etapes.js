// Étapes rapides, comme dans Outlook : plusieurs actions d'un seul geste (« Terminé » : lu et archivé ; « Répondre et
// supprimer » ; « Transférer à l'équipe »…). Depuis la barre du haut, le clic droit sur un message, la palette (Ctrl+K)
// ou Ctrl+Maj+1 à 9. Gardées avec les réglages du compte, puisque leurs dossiers lui appartiennent.
import { CATS, S, archiveRows, catName, compose, deleteRows, flatBoxes, boxName, moveRows, openSettings, scope, setKeyword, targets } from './app.js';
import { openRow } from './reader.js';
import { catKw } from './ruleset.js';
import { dialog, h, ibtn, icon, menu, prefs, savePrefs, t, toast } from './ui.js';

const MOST = 30;
// Dans cet ordre, quel que soit celui du réglage : les marques, puis la réponse ou le transfert, puis le classement.
const PHASE = { read: 0, unread: 0, flag: 0, unflag: 0, pin: 0, cat: 0, reply: 1, replyAll: 1, forward: 1, move: 2, archive: 2, trash: 2 };
const WRITE = new Set(['reply', 'replyAll', 'forward']), PLACE = new Set(['move', 'archive', 'trash']);
const KEYWORDED = new Set(['pin', 'cat']); // demandent des mots-clés libres, que certains serveurs refusent
const label = (a) => ({
  read: t('Marquer comme lu'), unread: t('Marquer comme non lu'), flag: t('Ajouter un indicateur'), unflag: t('Retirer l’indicateur'), pin: t('Épingler'),
  cat: a.cat ? t('Catégorie « {0} »', catName(a.cat)) : t('Catégoriser'), reply: t('Répondre'), replyAll: t('Répondre à tous'),
  forward: a.to ? t('Transférer à {0}', a.to) : t('Transférer'), move: a.box && S.boxes.get(a.box) ? t('Déplacer vers « {0} »', boxName(S.boxes.get(a.box))) : t('Déplacer vers…'),
  archive: t('Archiver'), trash: t('Supprimer'),
}[a.do] || a.do);
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const addresses = (text) => String(text || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);

export const stepsHere = () => (Array.isArray(prefs.steps) ? prefs.steps : []).filter((x) => x?.id && x.name && Array.isArray(x.acts) && x.acts.length);
export const stepKeyHint = (st) => (st.key ? t('Ctrl+Maj+{0}', st.key) : '');
export const describeStep = (st) => st.acts.map(label).join(' · ');

// Ce qu'une étape fait, aux messages choisis (ou au message ouvert).
export async function runStep(st, rows = targets()) {
  if (!S.started || !rows.length) return;
  if (S.whole) return toast(t('Une étape rapide ne s’applique qu’aux messages affichés.'), { error: true });
  const acts = [...st.acts].sort((a, b) => (PHASE[a.do] ?? 9) - (PHASE[b.do] ?? 9));
  const all = rows.flatMap(scope), heads = rows.map((r) => r.email);
  const marks = [];
  for (const a of acts) {
    if (KEYWORDED.has(a.do) && S.noKeywords) continue;
    if (a.do === 'read' || a.do === 'unread') marks.push(setKeyword(all, '$seen', a.do === 'read', { quiet: true }));
    else if (a.do === 'flag') marks.push(setKeyword(heads, '$flagged', true, { quiet: true }));
    else if (a.do === 'unflag') marks.push(setKeyword(all, '$flagged', false, { quiet: true }));
    else if (a.do === 'pin') marks.push(setKeyword(heads, '$pinned', true, { quiet: true }));
    else if (a.do === 'cat' && CATS.some(([k]) => k === a.cat)) marks.push(setKeyword(all, catKw(a.cat), true, { quiet: true }));
  }
  await Promise.all(marks);
  const write = acts.find((a) => WRITE.has(a.do)), place = acts.find((a) => PLACE.has(a.do));
  if (write) {
    if (rows.length > 1) return toast(t('« {0} » répond ou transfère : choisissez un seul message.', st.name), { error: true });
    if (S.openId !== rows[0].id || !S.thread) await openRow(rows[0]);
    const to = write.do === 'forward' ? addresses(write.to).filter((x) => EMAIL.test(x)).map((email) => ({ email })) : [];
    // Une rédaction en cours qu'on n'a pas voulu laisser : l'étape s'arrête là, sans rien ranger.
    if ((await compose(write.do, undefined, to.length ? { to } : {})) === false) return;
  }
  if (place?.do === 'trash') return deleteRows(rows);
  if (place?.do === 'archive') return archiveRows(rows);
  if (place?.do === 'move') return S.boxes.has(place.box) ? moveRows(rows, place.box) : toast(t('« {0} » : son dossier n’existe plus. Modifiez l’étape.', st.name), { error: true });
  if (!write) toast(t('« {0} » : fait', st.name), { timeout: 2500 });
}

// Les étapes, pour un menu : la barre du haut, le clic droit.
export function stepItems(rows) {
  return stepsHere().map((st) => ({ label: st.name, icon: 'bolt', hint: stepKeyHint(st), fn: () => runStep(st, rows) }));
}
export function stepsMenu(anchor, rows) {
  const items = stepItems(rows);
  menu(anchor, [...(items.length ? items : [{ title: t('Aucune étape rapide pour l’instant.') }]), '-', { label: t('Nouvelle étape rapide…'), icon: 'plus', fn: () => newStep(anchor) },
    items.length > 0 && { label: t('Gérer les étapes rapides…'), icon: 'settings', fn: () => openSettings('list') }]);
}
export const stepByKey = (n) => stepsHere().find((st) => st.key === String(n)) || null;

// ----- réglages : la liste, et la fenêtre où l'on compose une étape -----
const MODELS = () => [
  [t('Terminé'), [{ do: 'read' }, { do: 'archive' }]],
  [t('Répondre et supprimer'), [{ do: 'reply' }, { do: 'trash' }]],
  [t('Lu et déplacé'), [{ do: 'read' }, { do: 'move', box: '' }]],
  [t('Transférer à…'), [{ do: 'forward', to: '' }]],
  [t('À suivre'), [{ do: 'flag' }, { do: 'unread' }]],
];
export function newStep(anchor, then = () => {}) {
  menu(anchor, [{ title: t('Partir de…') }, ...MODELS().map(([name, acts]) => ({ label: name, icon: 'bolt', fn: () => editStep({ name, acts }).then(then) })),
    '-', { label: t('Une étape vierge'), icon: 'plus', fn: () => editStep({ name: '', acts: [{ do: 'read' }] }).then(then) }]);
}

export function stepsSetting(ctx) {
  const box = h('div.items');
  const paint = () => {
    const list = stepsHere();
    box.replaceChildren(...(list.length ? list.map((st) => h('div.item.step-item', icon('bolt', 16),
      h('span.item-name', st.name, h('small', describeStep(st))), st.key && h('kbd', stepKeyHint(st)),
      ibtn('compose', t('Modifier « {0} »', st.name), () => editStep(st).then(paint)),
      ibtn('x', t('Retirer « {0} »', st.name), () => { prefs.steps = stepsHere().filter((x) => x.id !== st.id); savePrefs(); paint(); ctx.refresh(); })))
      : [h('p.muted', t('Aucune étape rapide pour l’instant.'))]));
  };
  paint();
  return h('div.setting.col', h('span.setting-label', t('Étapes rapides'),
    h('small', t('Plusieurs actions d’un seul geste, depuis la barre du haut, le clic droit sur un message, Ctrl+K ou Ctrl+Maj+1 à 9.'))),
  box, h('div', h('button.btn', { type: 'button', 'data-f': 'nouvelle-etape', onclick: (e) => newStep(e.currentTarget, () => { paint(); ctx.refresh(); }) }, icon('plus', 16), t('Nouvelle étape rapide'))));
}

// La fenêtre d'une étape : son nom, ses actions, son raccourci. Rend vrai si elle a été enregistrée.
export async function editStep(st) {
  const acts = (st.acts || []).map((a) => ({ ...a }));
  const name = h('input.field', { type: 'text', value: st.name || '', maxlength: '60', required: true, autocomplete: 'off', 'aria-label': t('Nom de l’étape') });
  const rows = h('div.step-acts'), problem = h('p.form-error', { role: 'alert', hidden: true });
  const folders = () => flatBoxes().filter(({ box }) => box.role !== 'drafts');
  const kindSelect = (a) => h('select.field.step-kind', { 'aria-label': t('Action'), onchange: (e) => { a.do = e.target.value; delete a.box; delete a.cat; delete a.to; if (a.do === 'cat') a.cat = CATS[0][0]; paint(); } },
    [[t('Marquer'), ['read', 'unread', 'flag', 'unflag', ...(S.noKeywords ? [] : ['pin', 'cat'])]], [t('Écrire'), ['reply', 'replyAll', 'forward']], [t('Ranger'), ['move', 'archive', 'trash']]]
      .map(([group, kinds]) => h('optgroup', { label: group }, kinds.map((k) => h('option', { value: k, selected: a.do === k }, label({ do: k }))))));
  const detail = (a) => {
    if (a.do === 'cat') return h('select.field.step-detail', { 'aria-label': t('Catégorie'), onchange: (e) => { a.cat = e.target.value; } }, CATS.map(([k]) => h('option', { value: k, selected: a.cat === k }, catName(k))));
    if (a.do === 'move') return h('select.field.step-detail', { 'aria-label': t('Dossier'), onchange: (e) => { a.box = e.target.value; } },
      h('option', { value: '', selected: !a.box }, t('Choisir un dossier…')), folders().map(({ box, depth }) => h('option', { value: box.id, selected: a.box === box.id }, ' '.repeat(depth * 3) + boxName(box))));
    if (a.do === 'forward') return h('input.field.step-detail', { type: 'text', value: a.to || '', placeholder: t('adresse@exemple.com (facultatif)'), 'aria-label': t('Transférer à'), autocapitalize: 'none', spellcheck: 'false', oninput: (e) => { a.to = e.target.value; } });
    return null;
  };
  const paint = () => rows.replaceChildren(...acts.map((a, i) => { const more = detail(a); return h('div.step-act', { class: more ? 'has-detail' : '' }, h('span.step-n', String(i + 1)), kindSelect(a), more,
    ibtn('x', t('Retirer cette action'), () => { acts.splice(i, 1); paint(); }, { disabled: acts.length < 2 })); }));
  paint();
  const taken = new Set(stepsHere().filter((x) => x.id !== st.id).map((x) => x.key).filter(Boolean));
  const key = h('select.field', { 'aria-label': t('Raccourci') }, h('option', { value: '' }, t('Aucun')),
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => h('option', { value: String(n), selected: st.key === String(n), disabled: taken.has(String(n)) }, t('Ctrl+Maj+{0}', n))));
  const add = h('button.btn', { type: 'button', onclick: () => { if (acts.length < 8) { acts.push({ do: 'read' }); paint(); rows.lastElementChild?.querySelector('select')?.focus(); } } }, icon('plus', 16), t('Ajouter une action'));
  const check = () => {
    const kinds = acts.map((a) => a.do), count = (set) => kinds.filter((k) => set.has(k)).length;
    if (!name.value.trim()) return t('Donnez un nom à l’étape.');
    if (!acts.length) return t('Ajoutez au moins une action.');
    if (count(WRITE) > 1) return t('Une seule réponse ou un seul transfert par étape.');
    if (count(PLACE) > 1) return t('Un seul classement par étape : déplacer, archiver ou supprimer.');
    if ((kinds.includes('read') && kinds.includes('unread')) || (kinds.includes('flag') && kinds.includes('unflag'))) return t('Deux actions se contredisent.');
    if (acts.some((a) => a.do === 'move' && !S.boxes.has(a.box))) return t('Choisissez le dossier où déplacer.');
    const bad = acts.filter((a) => a.do === 'forward').flatMap((a) => addresses(a.to)).find((x) => !EMAIL.test(x));
    if (bad) return t('Adresse invalide : {0}', bad);
    return '';
  };
  const saved = await dialog({
    title: st.id ? t('Modifier l’étape rapide') : t('Nouvelle étape rapide'), ok: t('Enregistrer'), wide: true,
    body: h('div.stack.step-edit', h('label.stack', h('span', t('Nom')), name), h('div.stack', h('span', t('Actions')), rows, h('div', add)),
      h('p.muted', t('Dans cet ordre : les marques, puis la réponse ou le transfert, puis le classement.')), h('label.stack', h('span', t('Raccourci')), key), problem),
    onOpen: () => name.focus(),
    save: () => {
      const why = check();
      problem.hidden = !why; problem.textContent = why;
      if (why) return false;
      const clean = acts.map((a) => ({ do: a.do, ...(a.do === 'move' ? { box: a.box } : {}), ...(a.do === 'cat' ? { cat: a.cat } : {}), ...(a.do === 'forward' && addresses(a.to).length ? { to: addresses(a.to).join(', ') } : {}) }))
        .sort((a, b) => PHASE[a.do] - PHASE[b.do]);
      const next = { id: st.id || Date.now().toString(36), name: name.value.trim().slice(0, 60), acts: clean, key: key.value };
      const list = stepsHere();
      prefs.steps = (st.id && list.some((x) => x.id === st.id) ? list.map((x) => (x.id === st.id ? next : x)) : [...list, next]).slice(-MOST);
      savePrefs();
      toast(t('Étape rapide « {0} » enregistrée', next.name), { timeout: 2500 });
      return true;
    },
  });
  return !!saved;
}
