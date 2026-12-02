// Déplacer ou copier des messages vers un autre compte. C'est Harfang (le serveur) qui les porte de l'un à l'autre, quelques-uns à la
// fois ; la page suit, et peut arrêter. Ce qui déménage va à la corbeille du premier compte, une fois rangé dans le second.
import { S, boxName, dropRows, fail, refreshBoxes, rowById, scope, sync, working } from './app.js';
import { otherAccounts, reachAccount } from './agendas.js';
import { api, bind, numbered, setEmails } from './jmap.js';
import { L, refreshUnread } from './local.js';
import { dialog, h, t, toast, undoLabel } from './ui.js';

const LOT = 10;
export const passable = () => otherAccounts().length > 0 && !S.session?.viewing; // pas depuis une boîte partagée
let last = { account: '', box: {}, move: true }; // ce qu'on a choisi la dernière fois
const ORDER = ['inbox', 'archive', 'sent', 'drafts', 'junk', 'trash'];
// Les dossiers d'un compte, dans l'ordre où on les lit.
function tree(boxes) {
  const out = [], ids = new Set(boxes.map((b) => b.id)), rank = (b) => { const i = ORDER.indexOf(b.role); return i < 0 ? 99 : i; };
  const walk = (pid, depth) => { for (const b of boxes.filter((x) => (ids.has(x.parentId) ? x.parentId : null) === pid).sort((x, y) => rank(x) - rank(y) || boxName(x).localeCompare(boxName(y)))) { out.push([b, depth]); walk(b.id, depth + 1); } };
  walk(null, 0);
  return out;
}
// « emails » : les messages ; ou une fonction qui les lit (tout un dossier). « rows » : les lignes qu'ils font dans la liste.
// « n » : combien ils sont ; « to » : le compte, s'il est déjà choisi (une pastille où l'on dépose).
export async function passDialog({ emails, rows = [], n, to = null }) {
  const list = to ? [to] : otherAccounts(), from = L.active, gen = S.gen;
  if (!from || !list.length) return;
  const who = h('select.field', { 'aria-label': t('Compte') }, list.map((a) => h('option', { value: a.id, selected: a.id === last.account }, `${a.title} — ${a.email || a.username}`)));
  const where = h('select.field', { 'aria-label': t('Dossier'), disabled: true }), err = h('p.form-error', { role: 'alert' }), moves = h('input', { type: 'radio', name: 'pass', checked: last.move }), copies = h('input', { type: 'radio', name: 'pass', checked: !last.move });
  let target = null, turn = 0;
  const load = async () => {
    const a = list.find((x) => x.id === who.value), mine = ++turn;
    where.disabled = true; err.textContent = ''; target = null;
    where.replaceChildren(h('option', t('Chargement…')));
    try {
      const c = await reachAccount(a);
      if (mine !== turn) return;
      target = c;
      const boxes = tree(c.boxes), pick = last.box[a.id] && boxes.some(([b]) => b.id === last.box[a.id]) ? last.box[a.id] : c.role('inbox')?.id;
      where.replaceChildren(...boxes.map(([b, depth]) => h('option', { value: b.id, selected: b.id === pick }, ' '.repeat(depth) + boxName(b))));
      where.disabled = false;
    } catch (e) { if (mine === turn) { where.replaceChildren(); err.textContent = t(e.message); } }
  };
  who.addEventListener('change', load);
  load();
  const ok = await dialog({ title: n > 1 ? t('{0} messages, vers un autre compte', n) : t('Vers un autre compte'), ok: t('Continuer'), save: async () => !!target && !!where.value,
    body: h('div.form-grid', h('label.stack', h('span', t('Compte')), who), h('label.stack', h('span', t('Dossier')), where),
      h('div.stack.thin', h('label.inline', moves, h('span', t('Déplacer'))), h('label.inline', copies, h('span', t('Copier')))),
      h('p.muted', t('Ce qui est déplacé va à la corbeille de « {0} », une fois rangé dans l’autre compte.', from.title)), err) });
  if (!ok || !target) return;
  const dest = { account: target.a, c: target, box: target.boxes.find((b) => b.id === where.value), move: moves.checked };
  last = { account: target.a.id, box: { ...last.box, [target.a.id]: dest.box.id }, move: dest.move };
  if (gen !== S.gen) return;
  await pass({ emails, rows, n, dest, from });
}
async function pass({ emails, rows, n, dest, from }) {
  const run = bind(), acc = S.acc, gen = S.gen, here = () => gen === S.gen, state = { on: true }, total = { n };
  const say = (k) => { if (here()) working(t('Passage vers « {0} » : {1} sur {2}', dest.account.title, k, total.n), () => { state.on = false; }); };
  const restore = dest.move && rows.length && rows.length <= 200 ? dropRows(rows) : null;
  let list = [], done = new Map(), moved = [], failed = [], stopped = '', left = '';
  try {
    if (n > LOT) say(0);
    list = [...new Map((typeof emails === 'function' ? await emails((k) => say(k)) : emails).map((e) => [e.id, e])).values()];
    total.n = list.length;
    for (let i = 0; i < list.length && state.on && !stopped; i += LOT) {
      const lot = list.slice(i, i + LOT);
      if (list.length > LOT) say(i);
      let r = null;
      // Une réponse perdue : on redemande, et le serveur vérifie alors ce qui est déjà rangé.
      for (let turn = 0; !r; turn++) {
        try { r = await api('/api/transfer', { method: 'POST', headers: numbered(), body: JSON.stringify({ from: from.id, to: dest.account.id, ids: lot.map((e) => e.id), mailbox: dest.box.id, move: dest.move, check: turn > 0 }) }); } catch (e) { if (!e.unsure || turn > 2 || !state.on) throw e; await new Promise((go) => setTimeout(go, 2500 * (turn + 1))); }
      }
      for (const [id, made] of Object.entries(r.done)) done.set(id, made);
      moved.push(...r.moved); failed.push(...Object.values(r.failed)); stopped = r.stopped; left ||= r.left || '';
    }
  } catch (e) { fail(e); stopped ||= e.message; }
  if (here()) { working(''); if (restore && moved.length < list.length) restore(); sync(); }
  refreshBoxes(); refreshUnread().catch(() => {});
  if (failed.length) toast(failed.length > 1 ? t('{0} messages n’ont pas pu passer : {1}', failed.length, t(failed[0])) : t('Un message n’a pas pu passer : {0}', t(failed[0])), { error: true, timeout: 20000 });
  if (left) toast(t('Copiés dans « {0} », mais pas retirés d’ici : {1}', dest.account.title, t(left)), { error: true, timeout: 20000 });
  if (!done.size) return;
  const k = done.size, name = `${dest.account.title} › ${boxName(dest.box)}`, before = new Map(list.map((e) => [e.id, { ...e.mailboxIds }]));
  toast(dest.move ? (k > 1 ? t('{0} messages déplacés vers « {1} »', k, name) : t('Déplacé vers « {0} »', name)) : k > 1 ? t('{0} messages copiés vers « {1} »', k, name) : t('Copié vers « {0} »', name), { timeout: 15000, action: { label: undoLabel(), fn: async () => {
    // D'abord remettre, ensuite seulement retirer les copies.
    try {
      if (moved.length) await setEmails(run, acc, { update: Object.fromEntries(moved.filter((id) => before.get(id)).map((id) => [id, { mailboxIds: before.get(id) }])) });
      await setEmails(dest.c.run, dest.c.accountId, { destroy: [...done.values()] });
      toast(t('C’est annulé.'));
    } catch (e) { fail(e); }
    if (here()) sync();
    refreshUnread().catch(() => {});
  } } });
}
// Ce qu'une ligne, ou plusieurs, emportent.
export const passRows = (rows, whole = null, to = null) => passDialog({ emails: whole || rows.flatMap(scope), rows, n: whole ? S.wholeTotal : new Set(rows.flatMap(scope).map((e) => e.id)).size, to });
export const passOne = (e) => { const row = rowById(e.id); return passDialog({ emails: [e], rows: row && scope(row).length === 1 ? [row] : [], n: 1 }); };
