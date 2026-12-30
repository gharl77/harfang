// « Faire le ménage » (le « Sweep » d'Outlook) : pour un expéditeur, dans un dossier, tout ranger ailleurs, ou n'y garder que son
// message le plus récent, ou que ceux des derniers jours ; le reste va à la corbeille, aux archives ou dans un autre dossier.
// Tenu par Harfang, pour tous les comptes : un serveur de règles (Sieve) ne sait ni compter les messages ni les jours. Il passe à
// l'ouverture de Harfang et quand du courrier arrive, et en tout temps si le compte est à l'écoute. Un message marqué d'un
// indicateur reste où il est. Chaque compte a son fichier, dans le dossier de données.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX = 200;          // ménages par compte
const LOOK = 1000;        // messages d'un expéditeur regardés dans un dossier, les plus récents d'abord
const EVERY = 60e3;       // entre deux passages qu'on n'a pas demandés
const PART = 200;         // messages lus ou déplacés par demande au serveur : bien des serveurs refusent d'en rendre plus de 500
const TOGETHER = 4;       // ménages lus par demande : bien des serveurs refusent plus de seize appels
const KEEPS = ['all', 'latest', 'days'];
export const SWEEP_DAYS = [3, 7, 10, 30, 90];

export function createSweeps({ dataDir, log, HttpError }) {
  const fileOf = (key) => path.join(dataDir, 'menage', crypto.createHash('sha256').update(String(key).trim().toLowerCase()).digest('hex') + '.json');
  function read(key) {
    let text = '';
    try { text = fs.readFileSync(fileOf(key), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { rev: 0, list: [], last: 0 }; throw new HttpError(500, 'Le ménage ne peut pas être lu sur le serveur'); }
    try { const d = JSON.parse(text); return { rev: d.rev || 0, list: Array.isArray(d.list) ? d.list : [], last: Number(d.last) || 0 }; } catch { /* plus bas */ }
    log('error', 'menage.illisible', { raison: 'fichier abîmé' });
    throw new HttpError(500, 'Le ménage ne peut pas être lu sur le serveur');
  }
  function write(key, st) {
    const file = fileOf(key);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file + '.tmp', JSON.stringify(st), { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
    } catch (e) { log('error', 'menage.ecriture', { raison: e.code || e.message }); throw new HttpError(507, 'Le ménage n’a pas pu être enregistré sur le serveur'); }
  }
  // Ce qu'envoie la page, vérifié avant d'être gardé ou fait. Rend null si ce n'est pas un ménage.
  const str = (v, n) => String(v ?? '').slice(0, n);
  function one(x, keeps = KEEPS) {
    const from = str(x?.from, 320).trim().toLowerCase(), box = str(x?.box, 200), to = str(x?.to, 200), keep = x?.keep;
    if (!/^[^\s@<>]+@[^\s@<>]+$/.test(from) || !box || !to || to === box || !keeps.includes(keep)) return null;
    return { id: /^[\w-]{1,40}$/.test(x.id || '') ? x.id : crypto.randomBytes(6).toString('hex'), from, ...(x.name ? { name: str(x.name, 200).replace(/[\u0000-\u001f\u007f]+/g, ' ') } : {}),
      box, keep, ...(keep === 'days' ? { days: SWEEP_DAYS.includes(Number(x.days)) ? Number(x.days) : 10 } : {}), to };
  }
  function clean(list) {
    if (!Array.isArray(list)) throw new HttpError(400, 'Ménage invalide');
    // Un seul ménage par expéditeur et par dossier : le premier de la liste (la page met le plus récent en tête).
    const out = [], seen = new Set();
    for (const x of list.slice(0, MAX)) {
      const s = one(x);
      if (!s || seen.has(s.from + '\0' + s.box)) continue;
      seen.add(s.from + '\0' + s.box);
      out.push(s);
    }
    return out;
  }
  function save(key, list, rev) {
    const st = read(key), next = clean(list);
    if (rev !== st.rev) throw new HttpError(409, 'Le ménage a été modifié sur un autre appareil');
    // Changé : le prochain passage n'attend pas.
    write(key, { ...st, rev: st.rev + 1, list: next, last: 0 });
    return { rev: st.rev + 1, list: next };
  }

  // ---------- faire ----------
  const going = new Map(); // compte → passage en cours
  // « force » : tout de suite (on vient d'enregistrer). « once » : un ménage fait une fois, sans être gardé (« Tout ranger,
  // maintenant »). Rend { changed, undo } : « undo » remet chaque message dans ses dossiers d'avant.
  function run(key, tools, { force = false, once = null } = {}) {
    const cur = going.get(key);
    const job = (cur ? cur.catch(() => null) : Promise.resolve()).then(() => pass(key, tools, { force, once }));
    const mine = job.finally(() => { if (going.get(key) === mine) going.delete(key); });
    going.set(key, mine);
    return mine;
  }
  async function pass(key, { call, accountId, who = '' }, { force, once }) {
    let list;
    if (once) {
      const s = one({ ...once, keep: 'all' });
      if (!s) throw new HttpError(400, 'Ménage invalide');
      list = [s];
    } else {
      const st = read(key);
      if (!st.list.length || (!force && Date.now() - st.last < EVERY)) return { changed: 0, undo: {} };
      // Noté d'abord : un passage qui échoue n'est pas repris aussitôt.
      write(key, { ...st, last: Date.now() });
      list = st.list;
    }
    const boxes = (await call([['Mailbox/get', { accountId, properties: ['role', 'name'] }, 'm']]))[0]?.[1]?.list || [];
    const known = new Set(boxes.map((b) => b.id)), role = (r) => boxes.find((b) => b.role === r)?.id;
    const dest = (s) => (s.to === 'trash' || s.to === 'archive' ? role(s.to) : known.has(s.to) ? s.to : null);
    // Un dossier qui n'existe plus, une destination disparue : ce ménage attend (il revient si le dossier revient).
    const live = list.filter((s) => known.has(s.box) && dest(s) && dest(s) !== s.box);
    if (!live.length) return { changed: 0, undo: {} };
    const refused = (raison) => log('warn', 'menage.refus', { compte: who, raison: raison || 'lecture' });
    const look = (s, i, position) => [
      ['Email/query', { accountId, filter: { operator: 'AND', conditions: [{ inMailbox: s.box }, { from: s.from }] }, sort: [{ property: 'receivedAt', isAscending: false }], position, limit: PART }, 'q' + i],
      ['Email/get', { accountId, '#ids': { resultOf: 'q' + i, name: 'Email/query', path: '/ids' }, properties: ['from', 'receivedAt', 'keywords', 'mailboxIds'] }, 'e' + i]];
    // Les messages de chaque ménage, page après page. Celui dont une page manque attend le prochain passage : on ne sait pas tout.
    const mails = live.map(() => new Map()), lost = new Set();
    let todo = live.map((_, i) => i);
    for (let position = 0; todo.length && position < LOOK;) {
      const next = [];
      let step = PART;
      for (let k = 0; k < todo.length; k += TOGETHER) {
        const some = todo.slice(k, k + TOGETHER), r = await call(some.flatMap((i) => look(live[i], i, position)));
        for (const i of some) {
          const q = r.find((y) => y[2] === 'q' + i && y[0] === 'Email/query')?.[1], got = r.find((y) => y[2] === 'e' + i && y[0] === 'Email/get')?.[1]?.list;
          if (!q || !got) { const bad = r.find((y) => y[0] === 'error')?.[1]; refused(bad?.description || bad?.type); lost.add(i); continue; }
          for (const m of got) mails[i].set(m.id, m);
          const n = q.ids?.length ?? got.length;
          // Un serveur peut en rendre moins qu'on n'en demande, et le dire (« limit »).
          if (n && n >= Math.min(PART, q.limit || PART)) { next.push(i); step = Math.min(step, n); }
        }
      }
      todo = next; position += step;
    }
    const go = {}, back = {}, now = Date.now();
    live.forEach((s, i) => {
      // « from » cherche un bout de texte : seule l'adresse exacte compte.
      const mail = (lost.has(i) ? [] : [...mails[i].values()])
        .filter((m) => m.mailboxIds?.[s.box] && (m.from || []).some((a) => String(a.email || '').toLowerCase() === s.from))
        .sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : a.receivedAt > b.receivedAt ? -1 : 0));
      mail.forEach((m, n) => {
        if (m.keywords?.$flagged || go[m.id]) return;
        const out = s.keep === 'all' || (s.keep === 'latest' ? n > 0 : now - Date.parse(m.receivedAt) > s.days * 86400e3);
        if (!out) return;
        go[m.id] = { mailboxIds: { [dest(s)]: true } };
        back[m.id] = { mailboxIds: { ...m.mailboxIds } };
      });
    });
    const ids = Object.keys(go), undo = {};
    let changed = 0;
    for (let i = 0; i < ids.length; i += PART) {
      const part = Object.fromEntries(ids.slice(i, i + PART).map((id) => [id, go[id]]));
      const out = (await call([['Email/set', { accountId, update: part }, 's']]))[0];
      if (out?.[0] === 'error') { log('warn', 'menage.refus', { compte: who, messages: Object.keys(part).length, raison: out[1]?.description || out[1]?.type || '' }); break; }
      const bad = out?.[1]?.notUpdated || {};
      for (const id of Object.keys(part)) if (!bad[id]) { changed++; undo[id] = back[id]; }
      if (Object.keys(bad).length) log('warn', 'menage.refus', { compte: who, messages: Object.keys(bad).length, raison: Object.values(bad)[0]?.type || '' });
    }
    if (changed) log('info', 'menage.fait', { compte: who, messages: changed, ...(once ? { fois: 'une' } : {}) });
    return { changed, undo };
  }
  return {
    get(key) { const st = read(key); return { rev: st.rev, list: st.list }; },
    count: (key) => { try { return read(key).list.length; } catch { return 0; } },
    save, run,
    // Un compte retiré, une personne supprimée : rien n'en reste.
    forget(key) { try { fs.unlinkSync(fileOf(key)); } catch { /* il n'y en avait pas */ } },
  };
}
