// Appliquer une règle aux messages déjà reçus : on lit un dossier, on montre combien de messages répondent à la règle, et l'on
// n'agit qu'après confirmation ; « Annuler » remet tout en place.
import { bind, ref, setEmails } from './jmap.js';
import { catKw, effect, needsBody, patchFor, ruleHolds } from './ruleset.js';
import { confirmDialog, dialog, h, t, toast, undoLabel } from './ui.js';

const PAGE = 250, MOST = 100000;
// « ctx » : { accountId(), boxes (Map), flatBoxes(), boxName(b), role(nom), fail(e), changed() }
export async function applyRule(ctx, rule) {
  const inbox = ctx.role('inbox')?.id, boxes = ctx.flatBoxes().filter(({ box }) => box.role !== 'drafts');
  const pick = h('select.field', boxes.map(({ box, depth }) => h('option', { value: box.id, selected: box.id === inbox }, '  '.repeat(depth) + ctx.boxName(box))));
  if (!(await dialog({ title: t('Appliquer « {0} »', rule.name || t('(sans nom)')), ok: t('Chercher'), body: h('div.form-grid', h('p.muted', t('Harfang cherche, dans ce dossier, les messages qui répondent à la règle. Rien ne bouge sans votre accord.')), h('label.stack', h('span', t('Dossier')), pick)) }))) return;
  const run = bind(), accountId = ctx.accountId(), box = pick.value, roles = { junk: ctx.role('junk')?.id, trash: ctx.role('trash')?.id }, known = new Map(ctx.boxes);
  // On peut y renoncer en route : la lecture d'un gros dossier prend du temps.
  const said = h('p', t('Lecture du dossier…')), state = { on: true }, wait = dialog({ title: t('Appliquer « {0} »', rule.name || t('(sans nom)')), ok: null, cancel: t('Arrêter'), body: h('div.stackgap', h('span.spin'), said), onOpen: (d) => { state.close = () => d.close(); } });
  wait.then(() => { state.on = false; });
  const hits = [];
  let failed = null;
  try {
    // Le texte des messages, lui, se cherche sur le serveur.
    const bodies = new Map();
    if (needsBody([rule])) {
      for (const c of rule.conds.filter((x) => x.field === 'body' && x.value.trim())) {
        const ids = new Set();
        for (let position = 0; state.on && position < MOST;) {
          const q = (await run([['Email/query', { accountId, filter: { operator: 'AND', conditions: [{ inMailbox: box }, { body: c.value.trim() }] }, position, limit: 500 }, 'q']])).q;
          q.ids.forEach((id) => ids.add(id));
          if (!q.ids.length) { if (!q.searching) break; await new Promise((r) => setTimeout(r, 400)); continue; }
          position += q.ids.length;
        }
        bodies.set(c.value, ids);
      }
    }
    for (let position = 0; state.on && position < MOST;) {
      const r = await run([['Email/query', { accountId, filter: { inMailbox: box }, sort: [{ property: 'receivedAt', isAscending: false }], position, limit: PAGE, calculateTotal: true }, 'q'],
        ['Email/get', { accountId, '#ids': ref('q', 'Email/query', '/ids'), properties: ['from', 'to', 'cc', 'subject', 'mailboxIds', 'keywords'] }, 'e']]);
      for (const m of r.e.list) {
        if (!ruleHolds(rule, { ...m, body: (v) => !!bodies.get(v)?.has(m.id) })) continue;
        const patch = patchFor({ ...effect(rule), junk: false }, m, { boxes: known, roles, catKeyword: catKw });
        if (Object.keys(patch).length) hits.push({ m, patch });
      }
      position += r.q.ids.length;
      said.textContent = t('{0} messages lus sur {1} ; {2} répondent à la règle.', position, Math.max(position, r.q.total || 0), hits.length);
      if (!r.q.ids.length) break;
    }
  } catch (e) { failed = e; }
  const stopped = !state.on;
  state.close?.();
  if (failed) return ctx.fail(failed);
  if (stopped) return undefined;
  if (!hits.length) return toast(t('Aucun message de ce dossier n’est à changer.'));
  if (!(await confirmDialog(hits.length > 1 ? t('Appliquer la règle à {0} messages ?', hits.length) : t('Appliquer la règle à 1 message ?'), t('Vous pourrez annuler.'), t('Appliquer'), false))) return undefined;
  const back = (x) => Object.fromEntries(Object.keys(x.patch).map((k) => (k === 'mailboxIds' ? [k, { ...x.m.mailboxIds }] : [k, x.m.keywords?.[k.slice(9)] ? true : null])));
  const send = async (list, of) => { for (let i = 0; i < list.length; i += 300) await setEmails(run, accountId, { update: Object.fromEntries(list.slice(i, i + 300).map((x) => [x.m.id, of(x)])) }); };
  let n = 0;
  try {
    for (let i = 0; i < hits.length; i += 300) { const lot = hits.slice(i, i + 300); await send(lot, (x) => x.patch); n += lot.length; }
  } catch (e) { ctx.fail(e); }
  ctx.changed();
  if (!n) return undefined;
  return toast(n > 1 ? t('Règle appliquée à {0} messages', n) : t('Règle appliquée à 1 message'), { timeout: 12000, action: { label: undoLabel(), fn: async () => { try { await send(hits.slice(0, n), back); } catch (e) { ctx.fail(e); } ctx.changed(); } } });
}
