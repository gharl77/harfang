// Tâches, pour les comptes dont le serveur de courriel ne les offre pas lui-même (JMAP Tasks) : celles du serveur d'agenda (CalDAV)
// s'il a des listes de tâches — vos autres appareils les voient —, sinon une liste tenue par Harfang, que vous retrouvez sur tous les
// appareils où vous l'ouvrez. Les demandes sont celles de JMAP Tasks (TaskList/get, Task/query, Task/get, Task/set). La liste tenue
// par Harfang est à la personne, commune à ceux de ses comptes qui n'ont pas mieux, dans un fichier du dossier de données.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const TASKS = 'urn:ietf:params:jmap:tasks';
const METHOD = /^(?:TaskList\/get|Task\/(?:get|query|set))$/;
const MOST = 5000, TASK = 100e3, ROOM = 30e6; // tâches ; caractères par tâche ; caractères en tout
const LIST = 'harfang';
// Ce qu'une tâche garde ici : les champs de JSCalendar dont Harfang se sert, ou qu'une autre page a pu y mettre.
const KEYS = new Set(['title', 'description', 'due', 'start', 'timeZone', 'showWithoutTime', 'progress', 'progressUpdated', 'percentComplete', 'priority', 'recurrenceRules', 'alerts', 'keywords', 'relatedTo', 'estimatedDuration']);
const PROGRESS = new Set(['needs-action', 'in-process', 'completed', 'failed', 'cancelled']);
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function createTasks({ dataDir, log, env = process.env }) {
  const off = /^(0|non|no|off)$/i.test(String(env.TASKS || '').trim());
  const fileOf = (person) => path.join(dataDir, 'taches', crypto.createHash('sha256').update(String(person).trim().toLowerCase()).digest('hex') + '.json');
  const refuse = (type, description) => Object.assign(new Error(description), { type });
  function read(person) {
    let text = '';
    try { text = fs.readFileSync(fileOf(person), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { n: 0, tasks: {} }; throw refuse('serverFail', 'Les tâches ne peuvent pas être lues sur le serveur'); }
    // Un fichier abîmé n'est jamais remplacé par une liste vide.
    try { const d = JSON.parse(text); if (d && typeof d.tasks === 'object') return { n: Number(d.n) || 0, tasks: d.tasks }; } catch { /* plus bas */ }
    log('error', 'taches.illisible', { raison: 'fichier abîmé' });
    throw refuse('serverFail', 'Les tâches ne peuvent pas être lues sur le serveur');
  }
  function write(person, data) {
    const file = fileOf(person), text = JSON.stringify(data);
    if (text.length > ROOM) throw refuse('overQuota', 'La liste de tâches est pleine');
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file + '.tmp', text, { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
    } catch (e) { log('error', 'taches.ecriture', { raison: e.code || e.message }); throw refuse('serverFail', 'La tâche n’a pas pu être enregistrée sur le serveur'); }
  }
  const ok = (o) => o && typeof o === 'object' && !Array.isArray(o);
  // Une tâche de la bonne sorte, ou un refus qui dit pourquoi.
  function checked(t) {
    const bad = (why) => { throw refuse('invalidProperties', why); };
    if (typeof t.title !== 'string' || t.title.length > 1000) bad('Titre invalide');
    if (t.description != null && (typeof t.description !== 'string' || t.description.length > 50000)) bad('Notes invalides');
    for (const k of ['due', 'start']) if (t[k] != null && !LOCAL.test(t[k])) bad('Date invalide');
    if (t.timeZone != null && !(typeof t.timeZone === 'string' && /^[\w/+-]{1,64}$/.test(t.timeZone))) bad('Fuseau invalide');
    if (t.showWithoutTime != null && typeof t.showWithoutTime !== 'boolean') bad('Date invalide');
    if (t.progress != null && !PROGRESS.has(t.progress)) bad('État invalide');
    if (t.priority != null && !(Number.isInteger(t.priority) && t.priority >= 0 && t.priority <= 9)) bad('Priorité invalide');
    if (t.percentComplete != null && !(Number.isInteger(t.percentComplete) && t.percentComplete >= 0 && t.percentComplete <= 100)) bad('Avancement invalide');
    for (const k of ['recurrenceRules', 'alerts', 'keywords', 'relatedTo']) if (t[k] != null && typeof t[k] !== 'object') bad('Tâche invalide');
    if (JSON.stringify(t).length > TASK) throw refuse('tooLarge', 'Cette tâche est trop volumineuse');
    return t;
  }
  // Ce qui change : « title » ou « relatedTo/abc » ; « null » retire. Faite, elle note quand ; rouverte, elle l'oublie.
  function patched(task, changes) {
    const out = structuredClone(task), was = out.progress || 'needs-action';
    for (const [key, value] of Object.entries(changes)) {
      const parts = key.split('/').map((x) => x.replace(/~1/g, '/').replace(/~0/g, '~'));
      if (!KEYS.has(parts[0]) || parts.some((x) => x === '__proto__' || x === 'constructor' || x === 'prototype')) continue;
      let cur = out;
      for (const k of parts.slice(0, -1)) cur = ok(cur[k]) ? cur[k] : (cur[k] = {});
      if (value === null) delete cur[parts.at(-1)]; else cur[parts.at(-1)] = value;
    }
    const now = out.progress || 'needs-action';
    if (now !== was) { if (now === 'completed') out.progressUpdated ||= new Date().toISOString(); else delete out.progressUpdated; if (now !== 'completed' && out.percentComplete === 100) delete out.percentComplete; }
    return { ...out, updated: new Date().toISOString() };
  }
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const pick = (t, props) => (props ? Object.fromEntries(Object.entries(t).filter(([k]) => props.has(k))) : t);
  const calls = {
    'TaskList/get': (person, a, accountId) => ({ accountId, state: '0', notFound: (a.ids || []).filter((id) => id !== LIST),
      list: !a.ids || a.ids.includes(LIST) ? [{ id: LIST, name: 'Tâches', color: null, sortOrder: 0, isDefault: true, isVisible: true, isSubscribed: true, keptBy: 'harfang', myRights: { mayReadItems: true, mayWrite: true, mayUpdatePrivate: true, mayShare: false, mayDelete: false } }] : [] }),
    'Task/query': (person, a, accountId) => {
      const { n, tasks } = read(person), f = ok(a.filter) ? a.filter : {}, want = Array.isArray(f.progress) ? new Set(f.progress) : null, words = plain(f.text).trim();
      const by = a.sort?.[0]?.property === 'updated' ? 'updated' : 'due', up = a.sort?.[0]?.isAscending !== false;
      const ids = Object.values(tasks).filter((t) => (!f.inTaskList || f.inTaskList === LIST) && (!want || want.has(t.progress || 'needs-action')) && (!f.uid || t.uid === f.uid) && (!words || plain(`${t.title}\n${t.description || ''}`).includes(words)))
        .sort((x, y) => { const p = x[by] || (up ? '9999' : ''), q = y[by] || (up ? '9999' : ''); return (p < q ? -1 : p > q ? 1 : String(x.title).localeCompare(String(y.title)) || (x.id < y.id ? -1 : 1)) * (up ? 1 : -1); }).map((t) => t.id);
      const at = Math.max(0, Number(a.position) || 0), limit = Math.min(MOST, Math.max(0, Number(a.limit ?? MOST)));
      return { accountId, queryState: String(n), canCalculateChanges: false, position: at, total: ids.length, limit, ids: ids.slice(at, at + limit) };
    },
    'Task/get': (person, a, accountId) => {
      const { n, tasks } = read(person), ids = Array.isArray(a.ids) ? a.ids : Object.keys(tasks), props = Array.isArray(a.properties) ? new Set([...a.properties, 'id']) : null;
      return { accountId, state: String(n), notFound: ids.filter((id) => !own(tasks, id)), list: ids.filter((id) => own(tasks, id)).map((id) => pick(tasks[id], props)) };
    },
    'Task/set': (person, a, accountId) => {
      const data = read(person), was = String(data.n), out = { accountId, oldState: was, newState: was, created: {}, updated: {}, destroyed: [], notCreated: {}, notUpdated: {}, notDestroyed: {} };
      const no = (e) => ({ type: e.type || 'invalidProperties', description: e.message });
      for (const [cid, o] of Object.entries(a.create || {})) {
        try {
          if (!ok(o)) throw refuse('invalidProperties', 'Tâche invalide');
          if (Object.keys(data.tasks).length >= MOST) throw refuse('overQuota', 'La liste de tâches est pleine');
          const id = 't' + crypto.randomBytes(9).toString('base64url'), uid = typeof o.uid === 'string' && /^[\w.@:-]{1,200}$/.test(o.uid) ? o.uid : crypto.randomUUID(), now = new Date().toISOString();
          const fields = Object.fromEntries(Object.entries(o).filter(([k, v]) => KEYS.has(k) && v != null));
          data.tasks[id] = checked({ '@type': 'Task', title: '', ...fields, id, uid, taskListIds: { [LIST]: true }, ...(fields.progress === 'completed' ? { progressUpdated: fields.progressUpdated || now } : {}), created: now, updated: now });
          out.created[cid] = { id, uid };
        } catch (e) { out.notCreated[cid] = no(e); }
      }
      for (const [id, changes] of Object.entries(a.update || {})) {
        try {
          if (!own(data.tasks, id)) throw refuse('notFound', 'Cette tâche n’existe plus');
          if (!ok(changes)) throw refuse('invalidPatch', 'Tâche invalide');
          data.tasks[id] = checked(patched(data.tasks[id], changes));
          out.updated[id] = null;
        } catch (e) { out.notUpdated[id] = no(e); }
      }
      for (const id of Array.isArray(a.destroy) ? a.destroy : []) {
        if (!own(data.tasks, id)) { out.notDestroyed[id] = { type: 'notFound', description: 'Cette tâche n’existe plus' }; continue; }
        delete data.tasks[id]; out.destroyed.push(id);
      }
      if (Object.keys(out.created).length || Object.keys(out.updated).length || out.destroyed.length) { data.n++; write(person, data); out.newState = String(data.n); }
      for (const k of ['notCreated', 'notUpdated', 'notDestroyed']) if (!Object.keys(out[k]).length) out[k] = null;
      return out;
    },
  };
  // Une demande peut reprendre le résultat d'une autre (« #ids »).
  function resolve(args, done) {
    const out = {};
    for (const [k, v] of Object.entries(args || {})) {
      if (!k.startsWith('#')) { out[k] = v; continue; }
      const src = done.find((d) => d[2] === v?.resultOf && d[0] === v?.name);
      if (!src) throw refuse('invalidResultReference', 'Référence introuvable');
      let cur = [src[1]];
      for (const part of String(v.path).split('/').slice(1)) cur = cur.flatMap((c) => (c == null ? [] : part === '*' ? c : [c[part]]));
      out[k.slice(1)] = cur.flat().filter((x) => x != null);
    }
    return out;
  }
  const why = (e) => ({ type: e.type || (e.status === 401 ? 'forbidden' : e.status === 404 ? 'notFound' : 'serverFail'), description: e.type || e.status ? e.message : 'Les tâches ne peuvent pas être lues sur le serveur' });
  return {
    off,
    // Ce compte a-t-il besoin d'ici pour ses tâches ? (Un serveur JMAP qui les offre les garde lui-même.)
    serves: (caps) => !off && !(caps || []).includes(TASKS),
    // Cette demande s'adresse-t-elle à lui ?
    asked: (methodCalls) => Array.isArray(methodCalls) && methodCalls.length > 0 && methodCalls.every((c) => Array.isArray(c) && METHOD.test(c[0])),
    // « dav » : le serveur d'agenda du compte, s'il en a un. Il garde les tâches s'il a des listes ; une panne se dit, sans changer de
    // liste en douce.
    async answer(person, methodCalls, accountId, dav = null) {
      let far = null;
      if (dav) {
        try { far = (await dav.taskLists()).length ? dav : null; } catch (e) {
          log('warn', 'taches.agenda', { raison: e.message });
          return { methodResponses: methodCalls.map(([, , tag]) => ['error', why(e), tag]), sessionState: '0' };
        }
      }
      const done = [];
      for (const [name, args, tag] of methodCalls) {
        try { done.push([name, far ? await far.call(name, resolve(args, done), accountId) : calls[name](person, resolve(args, done), accountId), tag]); } catch (e) {
          if (!e.type && !e.status) log('error', 'taches.erreur', { methode: name, raison: e.message });
          done.push(['error', why(e), tag]);
        }
      }
      return { methodResponses: done, sessionState: '0' };
    },
    forget(person) { try { fs.unlinkSync(fileOf(person)); } catch { /* il n'y en avait pas */ } },
  };
}
