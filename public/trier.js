// Nouveaux expéditeurs à trier (voir tri.js) : le dossier « À trier », le passage à chaque actualisation, l'avis au-dessus de la
// boîte de réception et la fenêtre où l'on accepte ou refuse. Harfang fermé, le serveur s'en charge pour les comptes à l'écoute.
import { S, boxName, fail, knownAddr, loadBoxes, openById, refreshBoxes, role, syncSoon } from './app.js';
import { bind, ref, setEmails } from './jmap.js';
import { addSender, isBlocked, isSafe, rulesAvailable } from './rules.js';
import { SCREEN_NAME, SCREEN_PROPS, addrOf, newSenders } from './tri.js';
import { avatar, dialog, h, icon, lang, prefs, savePrefs, shortDate, t, toast, who } from './ui.js';

const KEEP = 3000; // adresses acceptées ou refusées qu'on garde

// Celui qu'on a noté, même renommé ; sinon reconnu à son nom.
const note = (box) => { if (box && prefs.screenBox !== box.id) { prefs.screenBox = box.id; savePrefs(); } return box; };
export const screenBox = () => {
  const noted = S.boxes.get(prefs.screenBox);
  if (noted && !noted.role) return noted;
  const all = [...S.boxes.values()].filter((b) => !b.role && !b.shared && SCREEN_NAME.test(b.name)), box = all.find((b) => !b.parentId) || all[0];
  return note(box);
};
export const screening = () => prefs.screen === 'on' && !S.session?.viewing;
const keep = (key, a) => { prefs[key] = [...new Set([...(prefs[key] || []).filter((x) => x !== a), a])].slice(-KEEP); };

// Trier ou non. Le dossier est créé s'il manque ; seuls les messages arrivés ensuite sont triés.
export async function setScreening(on) {
  if (on && !screenBox()) {
    const made = await bind()([['Mailbox/set', { accountId: S.acc, create: { n: { name: lang() === 'fr' ? 'À trier' : 'To screen', parentId: null } } }, 's']]);
    await loadBoxes();
    if (!note(S.boxes.get(made.s.created?.n?.id)) && !screenBox()) throw new Error('Le dossier « À trier » n’a pas pu être créé');
  }
  prefs.screen = on ? 'on' : 'off';
  if (on) prefs.screenSince = new Date().toISOString();
  savePrefs();
}

// À chaque actualisation (au plus deux fois par minute ; « now » : tout de suite), les messages arrivés de quelqu'un de nouveau
// vont « À trier » ; ceux de quelqu'un qu'on a refusé (sans règle du serveur pour s'en charger) vont aux éléments supprimés. Ce
// qui attend « À trier » de quelqu'un qu'on connaît maintenant (accepté sur un autre appareil, ajouté au carnet) revient dans
// la boîte de réception : le serveur, qui ne voit pas le carnet, a pu le retenir.
let sweptAt = 0, busy = false;
export async function sweepScreen(now = false) {
  const inbox = role('inbox'), box = screenBox(), trash = role('trash'), junk = role('junk');
  if (!screening() || !inbox || !box || busy || (!now && Date.now() - sweptAt < 30000)) return;
  sweptAt = Date.now(); busy = true;
  const run = bind(), acc = S.acc, since = prefs.screenSince || '';
  try {
    const r = await run([['Email/query', { accountId: acc, filter: { inMailbox: inbox.id, ...(since ? { after: since } : {}) }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 60 }, 'q'],
      ['Email/get', { accountId: acc, '#ids': ref('q', 'Email/query', '/ids'), properties: SCREEN_PROPS }, 'e'],
      ['Email/query', { accountId: acc, filter: { inMailbox: box.id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 200 }, 'wq'],
      ['Email/get', { accountId: acc, '#ids': ref('wq', 'Email/query', '/ids'), properties: ['from'] }, 'w']]);
    const back = r.w.list.filter((m) => { const a = addrOf(m); return a && ((prefs.screenOk || []).includes(a) || knownAddr(a)); });
    const no = trash ? r.e.list.filter((m) => (prefs.screenNo || []).includes(addrOf(m)) && !m.keywords?.$draft) : [];
    const fresh = await newSenders((calls) => run(calls, [], { soft: calls.map((c) => c[2]) }), acc, r.e.list.filter((m) => !no.includes(m)), {
      since, ok: prefs.screenOk || [], mine: S.identities.map((i) => String(i.email || '').toLowerCase()), known: (a) => knownAddr(a) || isSafe(a) || isBlocked(a),
      sent: role('sent')?.id, skip: [box.id, trash?.id, junk?.id].filter(Boolean) });
    const update = { ...Object.fromEntries(fresh.map((m) => [m.id, { mailboxIds: { [box.id]: true } }])), ...Object.fromEntries(no.map((m) => [m.id, { mailboxIds: { [trash.id]: true } }])),
      ...Object.fromEntries(back.map((m) => [m.id, { mailboxIds: { [inbox.id]: true } }])) };
    if (Object.keys(update).length) { await setEmails(run, acc, { update }); refreshBoxes(); syncSoon(); }
  } catch { /* à la prochaine actualisation */ } finally { busy = false; }
}

// L'avis au-dessus de la boîte de réception.
export function screenNote() {
  const box = screening() && screenBox(), n = box?.totalEmails || 0;
  if (!n) return null;
  return h('p.lh-note.is-screen', icon('users', 16), h('span', n > 1 ? t('{0} messages de nouveaux expéditeurs attendent dans « {1} ».', n, boxName(box)) : t('Un message d’un nouvel expéditeur attend dans « {0} ».', boxName(box))),
    h('button.linkbtn', { type: 'button', onclick: () => screenDialog() }, t('Les trier')));
}

// Accepter : ses messages vont dans la boîte de réception, et les suivants aussi. Refuser : bloqué (par les règles du serveur,
// s'il en a), et ses messages vont aux indésirables ; sinon, aux éléments supprimés, et les suivants aussi.
export async function screenDialog() {
  const box = screenBox(), inbox = role('inbox');
  if (!box || !inbox) return;
  const run = bind(), acc = S.acc;
  let dlg = null, groups = [];
  const status = h('p.muted', { role: 'status' }, t('Chargement…')), list = h('div.screen-list');
  const decide = async (g, yes, btn) => {
    for (const b of btn.parentElement.children) b.disabled = true;
    try {
      let to = inbox, said;
      if (yes) { keep('screenOk', g.email); said = t('{0} peut maintenant vous écrire.', g.name); } else {
        let blocked = false;
        if (rulesAvailable()) blocked = await addSender('blocked', g.email).catch((e) => { fail(e); return false; });
        if (!blocked) keep('screenNo', g.email);
        to = (blocked && role('junk')) || role('trash') || role('junk');
        said = blocked ? t('{0} est bloqué', g.email) : t('Les messages de {0} iront aux éléments supprimés.', g.name);
      }
      savePrefs();
      if (to) await setEmails(run, acc, { update: Object.fromEntries(g.emails.map((m) => [m.id, { mailboxIds: { [to.id]: true } }])) });
      toast(said);
      groups = groups.filter((x) => x !== g); paint(); refreshBoxes(); syncSoon();
    } catch (e) { fail(e); for (const b of btn.parentElement.children) b.disabled = false; }
  };
  const row = (g) => {
    const acts = h('div.screen-acts',
      h('button.btn.primary', { type: 'button', onclick: (ev) => decide(g, true, ev.currentTarget) }, icon('check', 16), h('span', t('Accepter'))),
      h('button.btn', { type: 'button', onclick: (ev) => decide(g, false, ev.currentTarget) }, icon('x', 16), h('span', t('Refuser'))));
    return h('div.screen-row', { 'data-email': g.email }, avatar(g.from),
      h('div.screen-main', h('b', h('bdi', g.name)), g.name !== g.email && h('small.muted', g.email),
        ...g.emails.slice(0, 3).map((m) => h('button.linkbtn.screen-subj', { type: 'button', title: t('Ouvrir ce message'), onclick: () => { dlg?.close(); openById(m.id); } },
          h('bdi', m.subject || t('(sans objet)')), h('span.muted', ' · ' + shortDate(m.receivedAt)))),
        g.emails.length > 3 && h('small.muted', t('et {0} autres', g.emails.length - 3))),
      acts);
  };
  function paint() {
    status.textContent = groups.length > 1 ? t('{0} nouveaux expéditeurs', groups.length) : groups.length ? t('Un nouvel expéditeur') : t('Personne à trier.');
    list.replaceChildren(...groups.map(row));
  }
  async function load() {
    const r = await run([['Email/query', { accountId: acc, filter: { inMailbox: box.id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 500 }, 'q'],
      ['Email/get', { accountId: acc, '#ids': ref('q', 'Email/query', '/ids'), properties: ['from', 'subject', 'receivedAt'] }, 'e']]);
    const by = new Map();
    for (const m of r.e.list) {
      const a = addrOf(m);
      if (a) (by.get(a) || by.set(a, { email: a, from: m.from[0], name: who(m.from[0]) || a, emails: [] }).get(a)).emails.push(m);
    }
    groups = [...by.values()];
    if (dlg?.open) paint();
  }
  await dialog({ title: t('Nouveaux expéditeurs'), ok: t('Fermer'), cancel: null, wide: true, onOpen: (d) => { dlg = d; load().catch((e) => { status.textContent = t(e.message); }); },
    body: h('div.screen', h('p.muted', t('Ils ne vous ont jamais écrit, et vous ne leur avez jamais écrit. Acceptés, leurs messages vont dans la boîte de réception, et les suivants aussi ; refusés, vous n’en entendrez plus parler.')), status, list) });
}
