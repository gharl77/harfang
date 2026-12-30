// Un message passe d'un compte à l'autre : il est lu dans le premier, rangé tel quel dans le second, puis — s'il déménage — mis à la
// corbeille du premier. Rien n'est ôté avant d'être rangé ailleurs.
import { mboxEntry } from '../public/mbox.js';

const LEFT = /^harfang-(?:snooze|relance|back)|^\$has(?:no)?attachment$/i; // ce qui n'a de sens que dans le compte d'où il vient
const keywordsOf = (e) => Object.fromEntries(Object.keys(e.keywords || {}).filter((k) => !LEFT.test(k) && k !== '$recent').map((k) => [k, true]));
const why = (o, name) => { const bad = Object.values(o?.[name] || {})[0]; return bad ? bad.description || bad.type || 'refusé' : ''; };
export const MOST_AT_ONCE = 25;
// Le serveur a déjà ce message, mais peut-être ailleurs que dans le dossier choisi (à la corbeille, le plus souvent) : on l'y remet.
// Rend la raison d'un refus, ou rien.
async function bringBack(to, id, mailbox) {
  const [g, m] = await to.call([['Email/get', { accountId: to.accountId, ids: [id], properties: ['mailboxIds'] }, 'g'], ['Mailbox/get', { accountId: to.accountId, properties: ['role'] }, 'm']]);
  const had = g[0] !== 'error' && g[1].list?.[0]?.mailboxIds;
  if (!had) return 'refusé';
  if (had[mailbox]) return '';
  const away = (m[1]?.list || []).filter((b) => ['trash', 'junk'].includes(b.role) && had[b.id]);
  const [name, set] = (await to.call([['Email/set', { accountId: to.accountId, update: { [id]: { [`mailboxIds/${mailbox}`]: true, ...Object.fromEntries(away.map((b) => [`mailboxIds/${b.id}`, null])) } } }, 's']]))[0];
  return name === 'error' ? set.description || set.type || 'refusé' : why(set, 'notUpdated');
}

// « from », « to » : de quoi parler aux deux comptes ({ accountId, call, upload, download, most }) ; « check » : un premier essai n'a pas
// eu de réponse, il a pu aboutir ; « alive » : la page attend encore.
export async function transfer({ from, to, ids, mailbox, move = false, check = false, alive = () => true }) {
  const out = { done: {}, failed: {}, moved: [], stopped: '' };
  const r = await from.call([...ids.map((id, i) => ['Email/get', { accountId: from.accountId, ids: [id], properties: ['blobId', 'size', 'receivedAt', 'keywords', 'mailboxIds', 'messageId'] }, 'e' + i]), ['Mailbox/get', { accountId: from.accountId, properties: ['role'] }, 'm']]);
  const of = (tag) => r.find((x) => x[2] === tag)?.[1] || {}, trash = (of('m').list || []).find((b) => b.role === 'trash')?.id;
  for (const [i, id] of ids.entries()) {
    if (!alive()) { out.stopped = 'Demande abandonnée'; break; }
    const e = of('e' + i).list?.[0];
    if (!e) { out.failed[id] = 'Cet élément n’existe plus sur le serveur'; continue; }
    if (e.size > to.most) { out.failed[id] = 'Trop volumineux pour le serveur'; continue; }
    try {
      const mid = e.messageId?.[0];
      if (check && mid) {
        // Déjà là : même Message-ID et à peu près la même taille. Le Message-ID seul, n'importe quel expéditeur peut le reprendre :
        // le vrai message, jugé déjà copié, partirait alors à la corbeille sans l'être.
        const [q, g] = await to.call([['Email/query', { accountId: to.accountId, filter: { operator: 'AND', conditions: [{ inMailbox: mailbox }, { header: ['Message-ID', `<${mid}>`] }] }, limit: 1 }, 'q'],
          ['Email/get', { accountId: to.accountId, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['size'] }, 'g']]);
        const twin = q?.[0] !== 'error' && g?.[0] !== 'error' && (g?.[1]?.list || [])[0];
        if (twin && Math.abs((twin.size || 0) - (e.size || 0)) <= Math.max(512, (e.size || 0) * 0.02)) { out.done[id] = twin.id; continue; }
      }
      const data = await from.download(e.blobId), { blobId } = await to.upload(data);
      const [name, made] = (await to.call([['Email/import', { accountId: to.accountId, emails: { m: { blobId, mailboxIds: { [mailbox]: true }, keywords: keywordsOf(e), receivedAt: e.receivedAt } } }, 'i']]))[0];
      const bad = made?.notCreated?.m;
      if (made?.created?.m) out.done[id] = made.created.m.id;
      else if (bad?.type === 'alreadyExists' && bad.existingId) { const no = await bringBack(to, bad.existingId, mailbox); if (no) out.failed[id] = no; else out.done[id] = bad.existingId; }
      else out.failed[id] = name === 'error' ? made.description || made.type : why(made, 'notCreated') || 'refusé';
    } catch (err) {
      // Un compte qui ne répond plus : inutile d'insister sur les suivants.
      out.failed[id] = err.message;
      if (err.status === 401 || err.status >= 500 || !err.status) { out.stopped = err.message; break; }
    }
  }
  const ok = Object.keys(out.done);
  if (move && ok.length) {
    try {
      const [name, set] = (await from.call([['Email/set', { accountId: from.accountId, ...(trash ? { update: Object.fromEntries(ok.map((id) => [id, { mailboxIds: { [trash]: true } }])) } : { destroy: ok }) }, 's']]))[0];
      const no = { ...set?.notUpdated, ...set?.notDestroyed };
      out.moved = name === 'error' ? [] : ok.filter((id) => !(id in no) || ['notFound', 'willDestroy'].includes(no[id]?.type));
      if (out.moved.length < ok.length) out.left = name === 'error' ? set.description || set.type : why(set, 'notUpdated') || why(set, 'notDestroyed');
    } catch (err) { out.left = err.message; }
  }
  return out;
}

// Tout un dossier, en un fichier « .mbox » que les logiciels de courriel savent lire. « write(octets) » attend que la page suive. Rend
// combien de messages il contient.
export async function exportBox({ call, download, accountId }, box, write, alive) {
  const ids = [];
  for (let position = 0; alive() && position < 1e6;) {
    const [name, q] = (await call([['Email/query', { accountId, filter: { inMailbox: box }, sort: [{ property: 'receivedAt', isAscending: true }], position, limit: 1000 }, 'q']]))[0];
    if (name === 'error') throw new Error(q.description || q.type);
    ids.push(...q.ids);
    if (!q.ids.length) break;
    position += q.ids.length;
  }
  let n = 0;
  for (let i = 0; i < ids.length && alive(); i += 50) {
    const list = (await call([['Email/get', { accountId, ids: ids.slice(i, i + 50), properties: ['blobId', 'receivedAt', 'from', 'keywords'] }, 'e']]))[0][1].list || [], by = new Map(list.map((e) => [e.id, e]));
    for (const id of ids.slice(i, i + 50)) {
      const e = by.get(id);
      if (!e || !alive()) continue;
      let data;
      // Un message supprimé entre-temps n'arrête pas les autres.
      try { data = await download(e.blobId); } catch (err) { if (err.status === 404) continue; throw err; }
      await write(mboxEntry(data, { from: e.from?.[0]?.email || '', receivedAt: e.receivedAt, keywords: e.keywords }));
      n++;
    }
  }
  return n;
}
