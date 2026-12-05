// Tâches : des choses à faire, indépendantes des courriels. Le serveur d'agenda les garde (JMAP Tasks, ou CalDAV) et vos autres
// appareils les voient ; à défaut, Harfang les garde pour vous (voir lib/taches.js). Le module « Tâches », sa fiche, et ce que
// l'agenda en montre. Ce qui se calcule sans la page est dans tache.js.
import { CAP, bind, has, ref } from './jmap.js';
import { durationMs } from './ical.js';
import { repeatField } from './event.js';
import { LOCAL_TZ, addDays, describeRule, hm, spanOf, upFirst, whenText, ymd } from './caltime.js';
import { quickField } from './ajout.js';
import { dueGroup, wallNow } from './afaire.js';
import { OPEN, PRIORITY, dueHere, isDone, nextTime, priorityName, repeats, sortTasks } from './tache.js';
import { dueLabel } from './todo.js';
import { findMoment } from './moment.js';
import { confirmDialog, dialog, fullDate, h, ibtn, icon, lang, menu, prefs, savePrefs, t, toast, undoLabel, who } from './ui.js';

export const tasksHere = () => has(CAP.tasks);
const GROUPS = ['late', 'today', 'tomorrow', 'week', 'later', 'none'];
const groupName = (g) => ({ late: t('En retard'), today: t('Aujourd’hui'), tomorrow: t('Demain'), week: t('Cette semaine'), later: t('Plus tard'), none: t('Sans échéance') })[g];
const writable = (l) => l?.myRights?.mayWrite !== false;
const titleOf = (x) => x.title || t('(sans titre)');
const here = () => wallNow('');
// Le message d'où vient une tâche : son adresse dans ce Harfang, écrite dans ses notes (voir taskFromMail). Rend { compte, message }, ou null.
const ESC = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function mailOfTask(x) {
  const m = new RegExp(`${ESC(location.origin)}/\\?(?:compte=([\\w-]{1,64})&)?message=([\\w.~%-]{1,300})`).exec(String(x?.description || '').slice(0, 50000));
  if (!m) return null;
  try { return { compte: m[1] || '', message: decodeURIComponent(m[2]) }; } catch { return null; }
}

// Les listes, ce qui reste à faire, et, si on le demande, ce qui vient d'être fait.
async function readTasks(run, accountId, done = false) {
  const r = await run([['TaskList/get', { accountId, ids: null }, 'l'],
    ['Task/query', { accountId, filter: { progress: OPEN }, sort: [{ property: 'due', isAscending: true }], limit: 2000 }, 'q'],
    ['Task/get', { accountId, '#ids': ref('q', 'Task/query', '/ids') }, 't'],
    ...(done ? [['Task/query', { accountId, filter: { progress: ['completed'] }, sort: [{ property: 'updated', isAscending: false }], limit: 50 }, 'dq'],
      ['Task/get', { accountId, '#ids': ref('dq', 'Task/query', '/ids') }, 'dt']] : [])], [CAP.tasks]);
  return { lists: [...(r.l.list || [])].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)), open: r.t.list || [], done: done ? r.dt.list || [] : [] };
}
const setTasks = (run, accountId, what) => run([['Task/set', { accountId, ...what }, 's']], [CAP.tasks]).then((r) => {
  const no = Object.values({ ...r.s.notCreated, ...r.s.notUpdated, ...r.s.notDestroyed })[0];
  if (no) throw Object.assign(new Error(no.description || t('Le serveur n’accepte pas cette modification')), { jmap: no.type });
  return r.s;
});

// Faite : elle sort de la liste. Une tâche qui se répète revient plutôt à sa prochaine date. Rend de quoi revenir en arrière.
async function finish(run, accountId, x) {
  if (repeats(x)) {
    const next = nextTime(x);
    if (!next && x.recurrenceRules.some((r) => r.unreadable)) throw new Error(t('Cette tâche se répète d’une façon que Harfang ne sait pas lire : cochez-la dans votre application de tâches.'));
    if (next) {
      await setTasks(run, accountId, { update: { [x.id]: next } });
      return { said: t('Prochaine fois : {0}', dueLabel(dueHere({ ...x, ...next }, LOCAL_TZ))), back: { ...(x.due ? { due: x.due } : {}), ...(x.start ? { start: x.start } : {}) } };
    }
  }
  await setTasks(run, accountId, { update: { [x.id]: { progress: 'completed', progressUpdated: new Date().toISOString() } } });
  return { said: t('Tâche faite'), back: { progress: x.progress || 'needs-action', progressUpdated: null } };
}

// Le rappel d'une tâche, compté de son échéance : un des moments proposés ; « keep » : autre chose, laissé tel quel.
const RING_TIMED = ['PT0S', '-PT15M', '-PT1H', '-P1D'], RING_DAY = ['PT9H', '-PT6H'];
function ringOf(x) {
  const list = Object.values(x?.alerts || {});
  if (!list.length) return '';
  const tr = list.length === 1 && list[0]?.trigger, ms = (v) => durationMs(String(v).replace(/^[+-]/, '')) * (String(v).startsWith('-') ? -1 : 1);
  return (tr?.offset && tr.relativeTo === 'end' && (x.showWithoutTime ? RING_DAY : RING_TIMED).find((v) => ms(v) === ms(tr.offset))) || 'keep';
}
const ringChoices = (timed, keep) => [['', t('Aucun')], ...(timed ? [['PT0S', t('À l’échéance')], ['-PT15M', t('15 minutes avant')], ['-PT1H', t('1 heure avant')], ['-P1D', t('1 jour avant')]]
  : [['PT9H', t('Le jour même, à 9 h')], ['-PT6H', t('La veille, à 18 h')]]), ...(keep ? [['keep', t('Personnalisé (inchangé)')]] : [])];
const alertsFor = (v) => (v && v !== 'keep' ? { a1: { '@type': 'Alert', action: 'display', trigger: { '@type': 'OffsetTrigger', offset: v, relativeTo: 'end' } } } : null);

// La fiche d'une tâche : nouvelle (« x » vide, « draft » : ce qu'elle dit d'avance) ou à modifier. Rend vrai si quelque chose a changé.
// « openMail(compte, message) » : rouvrir le message d'où elle vient.
export async function editTask({ run, accountId, lists, x = null, list = '', fail, draft = null, openMail = null }) {
  const mine = lists.filter(writable), home = (x && lists.find((l) => x.taskListIds?.[l.id])) || lists.find((l) => l.id === list && writable(l)) || mine.find((l) => l.isDefault) || mine[0];
  if (!home) { toast(t('Aucune liste de tâches où écrire'), { error: true }); return false; }
  const locked = !!x && !writable(home), due = x ? dueHere(x, LOCAL_TZ) : draft?.due || '';
  const name = h('input.field', { type: 'text', required: true, maxlength: '1000', value: x?.title || draft?.title || '', autocomplete: 'off', disabled: locked });
  const day = h('input.field', { type: 'date', 'aria-label': t('Échéance'), value: due.slice(0, 10), disabled: locked, oninput: () => { hour.disabled = locked || !day.value; moved(true); } });
  const hour = h('input.field', { type: 'time', 'aria-label': t('Heure (facultative)'), value: due.slice(11, 16), disabled: locked || !due, oninput: () => moved() });
  const pick = h('select.field', { 'aria-label': t('Liste'), disabled: locked || !!x?.recurrenceRules?.some((r) => r.unreadable) }, (locked ? [home] : mine).map((l) => h('option', { value: l.id, selected: l === home }, l.name)));
  const prio = h('select.field', { 'aria-label': t('Priorité'), disabled: locked }, [['', t('Aucune')], ['high', t('Haute')], ['medium', t('Moyenne')], ['low', t('Basse')]].map(([v, label]) => h('option', { value: v, selected: v === priorityName(x?.priority) }, label)));
  const notes = h('textarea.field', { rows: 4, maxlength: '50000', disabled: locked }, x?.description || draft?.description || '');
  const mail = x && openMail && mailOfTask(x);
  const done = h('input.check', { type: 'checkbox', checked: !!x && isDone(x), disabled: locked });
  // Répéter et être prévenu se comptent de l'échéance : sans elle, ni l'un ni l'autre. Une répétition que Harfang ne sait pas lire
  // reste telle quelle.
  const odd = !!x?.recurrenceRules?.some((r) => r.unreadable), rep = locked || odd ? null : repeatField(x?.recurrenceRules?.[0] || null, day);
  const had = ringOf(x), ring = h('select.field', { 'aria-label': t('Rappel'), disabled: locked });
  const paintRing = (want) => ring.replaceChildren(...ringChoices(!!hour.value, had === 'keep').map(([v, l]) => h('option', { value: v, selected: v === want }, l)));
  const ringRow = h('label.stack', h('span', t('Rappel')), ring), need = h('p.muted.tk-need', t('Donnez une échéance pour répéter la tâche ou être prévenu.'));
  const show = () => { const on = !!day.value; if (rep) rep.el.hidden = !on; ringRow.hidden = !on; need.hidden = on || locked; };
  // L'échéance a bougé : les jours proposés suivent, et un rappel « la veille » devient « 1 jour avant » quand on donne une heure.
  function moved(dayMoved = false) {
    const want = ring.value, keys = ringChoices(!!hour.value, had === 'keep').map(([v]) => v);
    if (dayMoved) rep?.moved();
    paintRing(keys.includes(want) ? want : want ? keys[1] : '');
    show();
  }
  paintRing(had); show();
  let dlg = null, changed = false;
  const del = x && !locked && h('button.btn.danger-text', { type: 'button', onclick: async () => {
    if (!(await confirmDialog(t('Supprimer « {0} » ?', titleOf(x)), repeats(x) ? t('Toutes ses prochaines fois aussi. Cette action est irréversible.') : t('Cette action est irréversible.'), t('Supprimer')))) return;
    try { await setTasks(run, accountId, { destroy: [x.id] }); changed = true; toast(t('Tâche supprimée')); dlg.close(); } catch (e) { fail(e); }
  } }, icon('trash', 16), t('Supprimer'));
  const save = async () => {
    const title = name.value.trim();
    if (!title) { name.reportValidity(); return false; }
    const when = day.value ? (hour.value ? { due: `${day.value}T${hour.value}:00`, showWithoutTime: false, timeZone: LOCAL_TZ } : { due: `${day.value}T00:00:00`, showWithoutTime: true, timeZone: null }) : { due: null, showWithoutTime: false, timeZone: null };
    const want = { title, description: notes.value, ...when, priority: PRIORITY[prio.value] || 0 }, rule = day.value && rep ? rep.value() : null, ringNow = day.value ? ring.value : '';
    try {
      if (!x) {
        await setTasks(run, accountId, { create: { n: { '@type': 'Task', ...want, ...(want.due ? {} : { due: undefined, timeZone: undefined, showWithoutTime: undefined }), ...(want.priority ? {} : { priority: undefined }),
          ...(rule ? { recurrenceRules: [rule] } : {}), ...(alertsFor(ringNow) ? { alerts: alertsFor(ringNow) } : {}), progress: done.checked ? 'completed' : 'needs-action', taskListIds: { [pick.value]: true } } } });
      } else {
        // Seulement ce qui a changé : le reste (le moment, s'il n'a pas bougé) garde sa forme d'origine.
        const patch = {};
        if (title !== (x.title || '')) patch.title = title;
        if (notes.value !== (x.description || '')) patch.description = notes.value;
        if ((day.value ? `${day.value}${hour.value ? 'T' + hour.value : ''}` : '') !== due) Object.assign(patch, when);
        if ((PRIORITY[prio.value] || 0) !== (x.priority > 0 ? PRIORITY[priorityName(x.priority)] : 0)) patch.priority = want.priority;
        if (done.checked !== isDone(x)) Object.assign(patch, done.checked ? { progress: 'completed', progressUpdated: new Date().toISOString() } : { progress: 'needs-action', progressUpdated: null });
        if (pick.value !== home.id) patch.taskListIds = { [pick.value]: true };
        // Sans échéance, la tâche ne se répète plus ; un rappel compté d'elle n'a plus d'objet (un rappel à une date dite, oui).
        if (rep && day.value && rep.changed()) patch.recurrenceRules = rule ? [rule] : null;
        else if (rep && !day.value && due && repeats(x)) patch.recurrenceRules = null;
        if (ringNow !== 'keep' && ringNow !== had && !(had === 'keep' && !day.value)) patch.alerts = alertsFor(ringNow);
        if (Object.keys(patch).length) await setTasks(run, accountId, { update: { [x.id]: patch } });
      }
      changed = true;
      return true;
    } catch (e) { fail(e); return false; }
  };
  const several = (locked ? [home] : mine).length > 1;
  await dialog({ title: x ? t('Tâche') : t('Nouvelle tâche'), ok: locked ? null : t('Enregistrer'), cancel: locked ? t('Fermer') : t('Annuler'), save: locked ? null : save, onOpen: (d) => { dlg = d; if (!locked) name.focus(); },
    body: h('div.form-grid',
      h('label.stack', h('span', t('Titre')), name),
      h('label.stack', h('span', t('Échéance')), h('div.two', day, hour)),
      !rep && repeats(x || {}) && h('p.muted.tk-repeat', icon('refresh', 14), h('span', upFirst(odd ? t('Se répète') : describeRule(x.recurrenceRules[0])) + (odd ? ' — ' + t('la répétition se modifie dans votre application de tâches.') : ''))),
      rep?.el, ringRow, need,
      several && h('label.stack', h('span', t('Liste')), pick),
      h('label.stack', h('span', t('Priorité')), prio),
      h('label.stack', h('span', t('Notes')), notes),
      mail && h('button.btn.tk-mail', { type: 'button', onclick: () => { dlg?.close(); openMail(mail.compte, mail.message); } }, icon('mail', 16), t('Ouvrir le message')),
      x && h('label.inline', done, h('span', t('Faite'))),
      locked && h('p.muted', t('Cette liste est en lecture seule.')),
      del) });
  return changed;
}

// Le module « Tâches ». « ctx » : celui de l'agenda (voir app.js, moduleCtx).
export async function mountTasks(host, ctx) {
  const run = ctx.run || bind(), accountId = ctx.accountId();
  const st = { lists: [], open: [], done: [], loaded: false, failed: false };
  const listOf = (x) => st.lists.find((l) => x.taskListIds?.[l.id]);
  const shown = (x) => !prefs.taskList || x.taskListIds?.[prefs.taskList];
  const pick = h('select.field.tk-pick', { 'aria-label': t('Liste'), hidden: true, onchange: () => { prefs.taskList = pick.value; savePrefs(); paint(); } });
  // « Payer le loyer vendredi », « Sortir les poubelles chaque jeudi soir » : l'échéance et la répétition se lisent (voir ajout.js).
  const add = quickField({ kind: 'task', cls: 'tk-add', placeholder: t('Ajouter une tâche…'), label: t('Ajouter une tâche'), submit: (r) => quick(r) });
  const body = h('div.tk-body', { 'aria-live': 'polite' }), where = h('p.muted.tk-where');
  host.replaceChildren(h('div.mod.tk',
    h('div.mod-bar', h('h1', t('Tâches')), pick,
      ibtn('more', t('Options des tâches'), (e) => menu(e.currentTarget, [{ label: t('Montrer les tâches faites'), checked: prefs.tasksDone === 'on', fn: () => { prefs.tasksDone = prefs.tasksDone === 'on' ? 'off' : 'on'; savePrefs(); load(); } }, { label: t('Actualiser'), icon: 'refresh', fn: () => load() }])),
      h('button.btn.primary', { type: 'button', onclick: () => open(null) }, icon('plus', 16), h('span', t('Nouvelle tâche')))),
    h('div.tk-panel', add.el, body, where)));
  document.title = `${t('Tâches')} — Harfang`;

  async function load() {
    try {
      Object.assign(st, await readTasks(run, accountId, prefs.tasksDone === 'on'), { loaded: true, failed: false });
    } catch (e) { st.failed = true; st.loaded = true; ctx.fail(e); }
    if (host.isConnected) paint();
  }
  async function open(x) {
    if (!st.loaded) return;
    if (await editTask({ run, accountId, lists: st.lists, x, list: prefs.taskList, fail: ctx.fail, openMail: ctx.openMessage })) load();
  }
  // Une ligne écrite, une tâche : dans la liste choisie, avec l'échéance et la répétition qu'elle dit ; sinon, sans échéance.
  async function quick(r) {
    if (!st.loaded) return false;
    const list = st.lists.find((l) => l.id === prefs.taskList && writable(l)) || st.lists.find((l) => l.isDefault && writable(l)) || st.lists.find(writable);
    if (!list) { toast(t('Aucune liste de tâches où écrire'), { error: true }); return false; }
    const due = !r.start ? {} : r.allDay ? { due: `${ymd(r.start)}T00:00:00`, showWithoutTime: true, timeZone: null } : { due: `${ymd(r.start)}T${hm(r.start)}:00`, showWithoutTime: false, timeZone: LOCAL_TZ };
    try {
      const s = await setTasks(run, accountId, { create: { n: { '@type': 'Task', title: r.title, progress: 'needs-action', taskListIds: { [list.id]: true }, ...due, ...(r.start && r.rule ? { recurrenceRules: [r.rule] } : {}) } } });
      const id = s.created?.n?.id;
      if (r.start && id) toast(t('Tâche ajoutée : {0}', upFirst(whenText({ start: r.start, end: r.start, allDay: r.allDay }))), { timeout: 10000, action: { label: undoLabel(), fn: async () => { try { await setTasks(run, accountId, { destroy: [id] }); toast(t('Tâche supprimée')); } catch (e) { ctx.fail(e); } load(); } } });
      await load();
      return true;
    } catch (e) { ctx.fail(e); return false; }
  }
  async function check(x) {
    const was = isDone(x);
    try {
      if (was) {
        await setTasks(run, accountId, { update: { [x.id]: { progress: 'needs-action', progressUpdated: null } } });
        toast(t('Tâche rouverte'));
      } else {
        const { said, back } = await finish(run, accountId, x);
        toast(said, { action: { label: undoLabel(), fn: async () => { try { await setTasks(run, accountId, { update: { [x.id]: back } }); } catch (e) { ctx.fail(e); } load(); } } });
      }
    } catch (e) { ctx.fail(e); }
    load();
  }
  const item = (x) => {
    const done = isDone(x), due = dueHere(x, LOCAL_TZ), kind = done ? 'none' : dueGroup(due, here()), list = listOf(x), important = priorityName(x.priority) === 'high';
    return h('li.tk-item', { class: done ? 'is-done' : '', 'data-id': x.id },
      h('button.tk-check', { type: 'button', 'aria-pressed': String(done), title: done ? t('Rouvrir') : t('Marquer comme faite'), 'aria-label': done ? t('Rouvrir « {0} »', titleOf(x)) : t('Marquer « {0} » comme faite', titleOf(x)), onclick: (e) => { e.currentTarget.disabled = true; check(x); } }, icon(done ? 'check' : 'circle', 16)),
      h('button.tk-main', { type: 'button', onclick: () => open(x) },
        h('span.tk-title', important && h('b.tk-prio', { title: t('Priorité haute') }, '!'), titleOf(x)),
        (due || repeats(x) || x.description || (!prefs.taskList && st.lists.length > 1)) && h('span.tk-meta',
          due && h('span.cat.due', { class: 'is-' + kind }, dueLabel(due)),
          repeats(x) && h('span.tk-icon', { title: t('Se répète') }, icon('refresh', 12)),
          due && !done && x.alerts && Object.keys(x.alerts).length > 0 && h('span.tk-icon', { title: t('Avec rappel') }, icon('bell', 12)),
          x.description && (mailOfTask(x) ? h('span.tk-icon', { title: t('D’après un message') }, icon('mail', 12)) : h('span.tk-icon', { title: t('Notes') }, icon('note', 12))),
          !prefs.taskList && st.lists.length > 1 && list && h('span.tk-list', { style: `--c:${list.color || 'var(--muted)'}` }, list.name))));
  };
  function paint() {
    const lists = st.lists, open = sortTasks(st.open.filter(shown), LOCAL_TZ), done = st.done.filter(shown);
    pick.hidden = lists.length < 2;
    if (lists.length > 1) pick.replaceChildren(h('option', { value: '', selected: !prefs.taskList }, t('Toutes les listes')), ...lists.map((l) => h('option', { value: l.id, selected: l.id === prefs.taskList }, l.name)));
    add.el.hidden = !lists.some(writable);
    const groups = GROUPS.map((g) => [g, open.filter((x) => dueGroup(dueHere(x, LOCAL_TZ), here()) === g)]).filter(([, l]) => l.length);
    body.replaceChildren(...(!st.loaded ? [h('p.muted.pad', t('Chargement…'))]
      : st.failed && !lists.length ? [h('div.empty', icon('tasks', 44), h('p', t('Les tâches n’ont pas pu être lues.')), h('button.btn', { type: 'button', onclick: () => { st.loaded = false; paint(); load(); } }, t('Réessayer')))]
      : !lists.length ? [h('div.empty', icon('tasks', 44), h('p', t('Aucune liste de tâches sur votre serveur d’agenda.')))]
      : [...groups.map(([g, l]) => h('section.tk-group', { class: 'is-' + g }, h('h3', groupName(g), h('span.tk-count', String(l.length))), h('ul.tk-items', l.map(item)))),
        !groups.length && h('div.empty', icon('tasks', 44), h('p', t('Rien à faire pour l’instant.'))),
        prefs.tasksDone === 'on' && done.length > 0 && h('section.tk-group.is-done', h('h3', t('Faites'), h('span.tk-count', String(done.length))), h('ul.tk-items', done.map(item)))].filter(Boolean)));
    // Où elles sont gardées : ce que la personne doit savoir pour les retrouver ailleurs.
    where.textContent = !lists.length ? '' : lists.every((l) => l.keptBy === 'harfang') ? t('Ces tâches sont gardées par Harfang : vous les retrouvez sur tous vos appareils où vous ouvrez Harfang, mais pas dans d’autres applications.') : t('Ces tâches sont celles de votre serveur : vos autres appareils et applications de tâches les voient aussi.');
  }
  paint();
  await load();
}

// Ce que l'agenda montre : les tâches qui restent à faire, à leur échéance. Un clic ouvre leur fiche.
export function taskSource(ctx) {
  const run = ctx.run || bind(), accountId = ctx.accountId(), src = { key: 'tasks', title: t('Tâches'), icon: 'tasks', ctx: null, cals: [], lists: [] };
  const all = async () => {
    const r = await readTasks(run, accountId);
    src.lists = r.lists;
    const list = r.open.filter((x) => x.due);
    src.cals = list.length ? [{ id: 'tasks', name: t('Tâches'), color: '#3d8a5a', myRights: { mayReadItems: true, mayWriteAll: false } }] : [];
    return list.map((x) => ({ id: 'tache-' + x.id, calendarIds: { tasks: true }, title: x.title || t('(sans titre)'), start: x.showWithoutTime ? x.due.slice(0, 10) + 'T00:00:00' : x.due, timeZone: x.showWithoutTime ? null : x.timeZone || null, showWithoutTime: !!x.showWithoutTime, duration: x.showWithoutTime ? 'P1D' : 'PT30M', task: x }));
  };
  src.read = async (from, to) => (await all()).filter((e) => { const { start } = spanOf(e); return start < to && start >= addDays(from, -1); });
  src.all = all;
  // Rend vrai si la tâche a changé : l'agenda la relit.
  src.open = (x) => editTask({ run, accountId, lists: src.lists, x: x.e.task, fail: ctx.fail, openMail: ctx.openMessage });
  return src;
}

// Une tâche d'après un message : son objet, la date dont il parle, et de quoi le rouvrir. Rien n'est gardé avant « Enregistrer ».
// « text » : le texte du message, ou son aperçu, où chercher une date ; « link » : son adresse dans Harfang ; « open » : voir les tâches.
export async function taskFromMail(e, { text = '', link = '', accountId, fail, open = null }) {
  const run = bind();
  let lists;
  try { lists = (await run([['TaskList/get', { accountId, ids: null }, 'l']], [CAP.tasks])).l.list || []; } catch (err) { fail(err); return false; }
  const said = findMoment(`${e.subject || ''}\n${text}`, new Date(e.receivedAt || Date.now()), lang() === 'en'), from = e.from?.[0];
  const two = (n) => String(n).padStart(2, '0'), d = said?.start, day = d && `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const draft = {
    title: (e.subject || '').replace(/^(?:(?:re|ré|rép|tr|fw|fwd|aw|wg)\s*:\s*)+/i, '').trim().slice(0, 1000),
    due: !d ? '' : said.allDay ? day : `${day}T${two(d.getHours())}:${two(d.getMinutes())}`,
    description: [t('D’après un message de {0}, {1}.', from ? who(from) : t('(expéditeur inconnu)'), fullDate(e.receivedAt)), link].filter(Boolean).join('\n'),
  };
  if (!(await editTask({ run, accountId, lists: [...lists].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)), draft, list: prefs.taskList, fail }))) return false;
  toast(t('Tâche créée'), open ? { action: { label: t('Voir les tâches'), fn: open } } : {});
  return true;
}
