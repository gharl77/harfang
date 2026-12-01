// Carnet d'adresses tenu par Harfang, pour les comptes dont le serveur n'en offre pas (Gmail par mot de passe d'application,
// Outlook, la plupart des serveurs IMAP). Il répond aux mêmes demandes JMAP qu'un vrai serveur de contacts. Un carnet par
// personne, commun à ceux de ses comptes qui n'en ont pas, dans un fichier du dossier de données.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CONTACTS = 'urn:ietf:params:jmap:contacts';
const METHOD = /^(?:AddressBook\/get|ContactCard\/(?:get|query|set))$/;
const MOST = 20000, CARD = 300e3, ROOM = 60e6; // fiches ; caractères par fiche ; caractères en tout
const BOOK = 'harfang';
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const nameOf = (c) => c.name?.full || (c.name?.components || []).map((x) => x?.value).join(' ') || Object.values(c.emails || {})[0]?.address || '';

export function createBook({ dataDir, log, env = process.env }) {
  const off = /^(0|non|no|off)$/i.test(String(env.ADDRESS_BOOK || '').trim());
  const fileOf = (person) => path.join(dataDir, 'carnets', crypto.createHash('sha256').update(String(person).trim().toLowerCase()).digest('hex') + '.json');
  const refuse = (type, description) => Object.assign(new Error(description), { type });
  function read(person) {
    let text = '';
    try { text = fs.readFileSync(fileOf(person), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { n: 0, cards: {} }; throw refuse('serverFail', 'Le carnet d’adresses ne peut pas être lu sur le serveur'); }
    // Un fichier abîmé n'est jamais remplacé par un carnet vide.
    try { const d = JSON.parse(text); if (d && typeof d.cards === 'object') return { n: Number(d.n) || 0, cards: d.cards }; } catch { /* plus bas */ }
    log('error', 'carnet.illisible', { raison: 'fichier abîmé' });
    throw refuse('serverFail', 'Le carnet d’adresses ne peut pas être lu sur le serveur');
  }
  function write(person, book) {
    const file = fileOf(person), text = JSON.stringify(book);
    if (text.length > ROOM) throw refuse('overQuota', 'Le carnet d’adresses est plein');
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file + '.tmp', text, { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
    } catch (e) { log('error', 'carnet.ecriture', { raison: e.code || e.message }); throw refuse('serverFail', 'Le carnet d’adresses n’a pas pu être enregistré sur le serveur'); }
  }
  const ok = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const fit = (card) => { if (JSON.stringify(card).length > CARD) throw refuse('tooLarge', 'Cette fiche est trop volumineuse'); return card; };
  // « emails/e1/address » : une seule valeur ; « null » la retire.
  function patch(card, changes) {
    const out = structuredClone(card);
    for (const [key, value] of Object.entries(changes)) {
      const parts = key.split('/').map((x) => x.replace(/~1/g, '/').replace(/~0/g, '~'));
      if (parts.some((x) => x === '__proto__' || x === 'constructor' || x === 'prototype') || ['id', 'uid', 'addressBookIds'].includes(parts[0])) continue;
      let cur = out;
      for (const k of parts.slice(0, -1)) cur = ok(cur[k]) ? cur[k] : (cur[k] = {});
      if (value === null) delete cur[parts.at(-1)]; else cur[parts.at(-1)] = value;
    }
    return { ...out, updated: new Date().toISOString() };
  }
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const calls = {
    'AddressBook/get': (person, a, accountId) => ({ accountId, state: '0', notFound: [], list: [{ id: BOOK, name: 'Contacts', isDefault: true, isSubscribed: true, sortOrder: 0, myRights: { mayRead: true, mayWrite: true, mayShare: false, mayDelete: false } }] }),
    'ContactCard/query': (person, a, accountId) => {
      const { n, cards } = read(person), text = plain(a.filter?.text || a.filter?.name || a.filter?.email || '');
      const ids = Object.values(cards).filter((c) => !text || plain(JSON.stringify([nameOf(c), c.emails, c.phones, c.organizations])).includes(text))
        .map((c) => [plain(nameOf(c)), c.id]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] < y[1] ? -1 : 1)).map((x) => x[1]);
      const at = Math.max(0, Number(a.position) || 0), limit = Math.min(1000, Math.max(0, Number(a.limit ?? 1000)));
      return { accountId, queryState: String(n), canCalculateChanges: false, position: at, total: ids.length, limit, ids: ids.slice(at, at + limit) };
    },
    'ContactCard/get': (person, a, accountId) => {
      const { n, cards } = read(person), ids = Array.isArray(a.ids) ? a.ids : Object.keys(cards), props = Array.isArray(a.properties) ? new Set([...a.properties, 'id']) : null;
      const found = ids.filter((id) => own(cards, id));
      return { accountId, state: String(n), notFound: ids.filter((id) => !own(cards, id)), list: found.map((id) => (props ? Object.fromEntries(Object.entries(cards[id]).filter(([k]) => props.has(k))) : cards[id])) };
    },
    'ContactCard/set': (person, a, accountId) => {
      const book = read(person), was = String(book.n), out = { accountId, oldState: was, newState: was, created: {}, updated: {}, destroyed: [], notCreated: {}, notUpdated: {}, notDestroyed: {} };
      const no = (e) => ({ type: e.type || 'invalidProperties', description: e.message });
      for (const [cid, o] of Object.entries(a.create || {})) {
        try {
          if (!ok(o)) throw refuse('invalidProperties', 'Fiche invalide');
          if (Object.keys(book.cards).length >= MOST) throw refuse('overQuota', 'Le carnet d’adresses est plein');
          const id = 'h' + crypto.randomBytes(9).toString('base64url'), uid = typeof o.uid === 'string' && o.uid ? o.uid.slice(0, 300) : 'urn:uuid:' + crypto.randomUUID(), now = new Date().toISOString();
          book.cards[id] = fit({ '@type': 'Card', version: '1.0', ...o, id, uid, addressBookIds: { [BOOK]: true }, created: now, updated: now });
          out.created[cid] = { id, uid };
        } catch (e) { out.notCreated[cid] = no(e); }
      }
      for (const [id, changes] of Object.entries(a.update || {})) {
        try {
          if (!own(book.cards, id)) throw refuse('notFound', 'Cette fiche n’existe plus');
          if (!ok(changes)) throw refuse('invalidPatch', 'Fiche invalide');
          book.cards[id] = fit(patch(book.cards[id], changes));
          out.updated[id] = null;
        } catch (e) { out.notUpdated[id] = no(e); }
      }
      for (const id of Array.isArray(a.destroy) ? a.destroy : []) {
        if (!own(book.cards, id)) { out.notDestroyed[id] = { type: 'notFound', description: 'Cette fiche n’existe plus' }; continue; }
        delete book.cards[id]; out.destroyed.push(id);
      }
      if (Object.keys(out.created).length || Object.keys(out.updated).length || out.destroyed.length) { book.n++; write(person, book); out.newState = String(book.n); }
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
  return {
    off,
    // Ce compte a-t-il besoin de ce carnet ?
    serves: (caps) => !off && !(caps || []).includes(CONTACTS),
    // Cette demande s'adresse-t-elle à lui ?
    asked: (methodCalls) => Array.isArray(methodCalls) && methodCalls.length > 0 && methodCalls.every((c) => Array.isArray(c) && METHOD.test(c[0])),
    answer(person, methodCalls, accountId) {
      const done = [];
      for (const [name, args, tag] of methodCalls) {
        try { done.push([name, calls[name](person, resolve(args, done), accountId), tag]); } catch (e) { done.push(['error', { type: e.type || 'serverFail', description: e.type ? e.message : 'Le carnet d’adresses ne répond pas' }, tag]); }
      }
      return { methodResponses: done, sessionState: '0' };
    },
    forget(person) { try { fs.unlinkSync(fileOf(person)); } catch { /* il n'y en avait pas */ } },
  };
}
