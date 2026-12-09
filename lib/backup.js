// Sauvegarde quotidienne de ce que Harfang garde : la base (personnes, comptes, mots de passe chiffrés) et les réglages de chacun.
// Elle est rangée dans le dossier de données : sept jours, puis quatre dimanches, sont gardés. Chaque nuit, elle peut aussi être
// copiée ailleurs (voir « La copie ailleurs ») : dans un dossier — un autre disque, un partage du réseau monté dans le conteneur —
// ou sur un serveur WebDAV, en une archive .tar.gz que tout système sait ouvrir, chiffrée au besoin d'une phrase de passe à la
// façon d'« openssl enc », pour qu'elle s'ouvre même sans Harfang (voir docs/*/administration.md).
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { inside } from './agendas.js';

const DAYS = 7, SUNDAYS = 4, NAME = /^harfang-(\d{4}-\d{2}-\d{2})$/;
const KEPT = ['prefs', 'identities', 'carnets', 'taches', 'regles', 'agendas']; // réglages, noms, carnets d'adresses, tâches, règles et abonnements que tient Harfang
// Ailleurs, on en garde davantage : c'est là qu'on ira les chercher après une panne. Après un échec, on réessaie toutes les heures.
const COPY_DAYS = 14, COPY_SUNDAYS = 8, COPY_NAME = /^harfang-(\d{4}-\d{2}-\d{2})\.tar\.gz(\.enc)?$/, RETRY = 60 * 60e3;
export const ITER = 600000; // tours de PBKDF2 de la phrase de passe (« -iter » d'openssl)
const pbkdf2 = promisify(crypto.pbkdf2), gzip = promisify(zlib.gzip);
const sunday = (day) => new Date(day + 'T12:00:00').getDay() === 0;
// Les jours à garder, d'une liste qui commence par le plus récent : les « n » derniers, et les « sundays » derniers dimanches.
const keepOf = (days, n, sundays) => new Set([...days.slice(0, n), ...days.filter(sunday).slice(0, sundays)]);

// Une archive tar (ustar) des fichiers d'un dossier, rangés sous « base » : « tar -xzf » l'ouvre partout.
export function tarOf(root, base) {
  const out = [], oct = (n, len) => n.toString(8).padStart(len - 1, '0') + '\0';
  const head = (name, size, mtime) => {
    let file = name, prefix = '';
    // Plus de cent octets : le début du chemin va dans le champ « prefix » (155 octets), coupé à une barre oblique.
    if (Buffer.byteLength(name) > 100) {
      for (let i = name.lastIndexOf('/'); i > 0; i = name.lastIndexOf('/', i - 1)) {
        if (Buffer.byteLength(name.slice(i + 1)) > 100) break;
        if (Buffer.byteLength(name.slice(0, i)) <= 155) { prefix = name.slice(0, i); file = name.slice(i + 1); break; }
      }
      if (!prefix) throw new Error('nom trop long pour une archive : ' + name);
    }
    const b = Buffer.alloc(512);
    b.write(file, 0, 100, 'utf8');
    b.write(oct(0o600, 8), 100, 'ascii'); b.write(oct(0, 8), 108, 'ascii'); b.write(oct(0, 8), 116, 'ascii');
    b.write(oct(size, 12), 124, 'ascii'); b.write(oct(Math.floor(mtime / 1000), 12), 136, 'ascii');
    b.fill(' ', 148, 156); b.write('0', 156, 'ascii'); b.write('ustar\0', 257, 'ascii'); b.write('00', 263, 'ascii');
    b.write(prefix, 345, 155, 'utf8');
    let sum = 0;
    for (const x of b) sum += x;
    b.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
    return b;
  };
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) {
      const full = path.join(dir, e.name), name = rel + '/' + e.name;
      if (e.isDirectory()) walk(full, name);
      else if (e.isFile()) {
        const data = fs.readFileSync(full);
        out.push(head(name, data.length, fs.statSync(full).mtimeMs), data, Buffer.alloc((512 - (data.length % 512)) % 512));
      }
    }
  };
  walk(root, base);
  out.push(Buffer.alloc(1024));
  return Buffer.concat(out);
}
// Chiffré comme le fait « openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 » : « Salted__ », le sel, puis le contenu.
export async function encrypt(data, phrase) {
  const salt = crypto.randomBytes(8), kv = await pbkdf2(phrase, salt, ITER, 48, 'sha256');
  const c = crypto.createCipheriv('aes-256-cbc', kv.subarray(0, 32), kv.subarray(32));
  return Buffer.concat([Buffer.from('Salted__'), salt, c.update(data), c.final()]);
}
export async function decrypt(data, phrase) {
  if (data.subarray(0, 8).toString('latin1') !== 'Salted__') throw new Error('pas une copie chiffrée');
  const kv = await pbkdf2(phrase, data.subarray(8, 16), ITER, 48, 'sha256');
  const d = crypto.createDecipheriv('aes-256-cbc', kv.subarray(0, 32), kv.subarray(32));
  return Buffer.concat([d.update(data.subarray(16)), d.final()]);
}

// ----- Où copier -----
// Un dossier : un autre disque, ou un partage du réseau, que l'on monte dans le conteneur. Harfang ne le crée pas : absent, c'est
// que le montage manque, et la copie irait dans le conteneur, qui disparaît avec lui.
function folderTarget(dir) {
  const at = (f) => path.join(dir, f);
  return {
    kind: 'dossier', where: dir,
    async check() {
      if (!(await fsp.stat(dir)).isDirectory()) throw Object.assign(new Error('pas un dossier'), { code: 'ENOTDIR' });
      await fsp.writeFile(at('.harfang-essai'), 'essai', { mode: 0o600 });
      await fsp.rm(at('.harfang-essai'), { force: true });
    },
    list: async () => (await fsp.readdir(dir)).filter((f) => COPY_NAME.test(f)),
    async put(file, data) { const tmp = at(`.${file}.${process.pid}.tmp`); try { await fsp.writeFile(tmp, data, { mode: 0o600 }); await fsp.rename(tmp, at(file)); } finally { await fsp.rm(tmp, { force: true }); } },
    remove: (file) => fsp.rm(at(file), { force: true }),
  };
}
// Un serveur WebDAV (Nextcloud, un NAS…) : un dossier qui existe déjà, où l'on dépose, liste et retire nos seules archives.
function davTarget(url, user, pass) {
  const base = url.href.endsWith('/') ? url.href : url.href + '/';
  const auth = user || pass ? { Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64') } : {};
  const call = async (method, file = '', { body, headers = {} } = {}) => {
    const r = await fetch(base + encodeURIComponent(file), { method, body, headers: { ...auth, ...headers }, redirect: 'manual', signal: AbortSignal.timeout(120e3) });
    if (r.status >= 300) { await r.body?.cancel().catch(() => {}); throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); }
    return r;
  };
  const LIST = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>';
  const list = async () => {
    const xml = await (await call('PROPFIND', '', { body: LIST, headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' } })).text();
    return [...xml.matchAll(/<(?:[\w-]+:)?href>([^<]*)<\/(?:[\w-]+:)?href>/gi)].map((m) => { try { return decodeURIComponent(m[1].replace(/\/$/, '').split('/').pop()); } catch { return ''; } }).filter((f) => COPY_NAME.test(f));
  };
  return {
    kind: 'webdav', where: url.host + url.pathname,
    async check() {
      await call('PROPFIND', '', { body: LIST, headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' } });
      await call('PUT', '.harfang-essai', { body: 'essai', headers: { 'Content-Type': 'text/plain' } });
      await call('DELETE', '.harfang-essai').catch(() => {});
    },
    list,
    // Déposée sous un nom provisoire, puis renommée : une copie interrompue ne passe jamais pour complète.
    async put(file, data) {
      const tmp = `.${file}.tmp`;
      await call('PUT', tmp, { body: data, headers: { 'Content-Type': 'application/octet-stream' } });
      await call('MOVE', tmp, { headers: { Destination: base + encodeURIComponent(file), Overwrite: 'T' } });
    },
    remove: (file) => call('DELETE', file).catch((e) => { if (e.status !== 404) throw e; }),
  };
}
// « Comment s'appelle cet échec », en quelques mots pour l'administrateur (traduits par la page).
function reasonOf(e) {
  if (e?.bad) return e.message;
  const code = e?.code || e?.cause?.code || '';
  if (e?.status === 401 || e?.status === 403) return 'identifiants refusés';
  if (e?.status === 404 || e?.status === 409) return 'dossier WebDAV introuvable';
  if (e?.status === 507 || code === 'ENOSPC' || code === 'EDQUOT') return 'disque plein';
  if (e?.status) return 'réponse inattendue du serveur';
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'dossier introuvable dans le conteneur';
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return 'écriture refusée';
  if (e?.name === 'TimeoutError' || code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') return 'pas de réponse du serveur';
  if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET'].includes(code)) return 'serveur injoignable';
  if (e?.broken) return 'réglage à refaire (clé du serveur changée)';
  return code || 'erreur inattendue';
}
// Ce que dit une destination : un dossier (chemin entier, hors du dossier de données) ou une adresse WebDAV (sans identifiants).
function targetOf(c, dataDir) {
  if (c.broken) throw Object.assign(new Error('réglage illisible'), { broken: true });
  const to = String(c.to || '').trim();
  if (/^https?:\/\//i.test(to)) {
    let url;
    try { url = new URL(to); } catch { throw Object.assign(new Error('Adresse WebDAV illisible.'), { bad: true }); }
    if (url.username || url.password) throw Object.assign(new Error('Le nom et le mot de passe vont dans leurs propres champs, pas dans l’adresse.'), { bad: true });
    url.hash = ''; url.search = '';
    // En clair (http), le mot de passe et l'archive traversent le réseau tels quels : seulement vers un serveur de la maison (une
    // adresse privée, ou un nom comme « nas », « nas.local », « nas.lan »).
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (url.protocol === 'http:' && !(net.isIP(host) ? inside(host) : !host.includes('.') || /\.(local|lan|home|internal|home\.arpa)$/i.test(host)))
      throw Object.assign(new Error('En http, la copie ne va qu’à un serveur du réseau local : utilisez une adresse https.'), { bad: true });
    return davTarget(url, c.user || '', c.pass || '');
  }
  if (!path.isAbsolute(to)) throw Object.assign(new Error('Donnez le chemin en entier : il commence par /.'), { bad: true });
  const full = path.resolve(to), data = path.resolve(dataDir);
  if (full === data || full.startsWith(data + path.sep) || data.startsWith(full + path.sep)) throw Object.assign(new Error('Choisissez un dossier hors du dossier de données : la copie disparaîtrait avec lui.'), { bad: true });
  return folderTarget(full);
}

// « key » : la clé du serveur, qui chiffre ce que l'administrateur règle (mot de passe WebDAV, phrase de passe) dans la base.
export function createBackup({ dataDir, store, log, env = process.env, key = null }) {
  const dir = path.join(dataDir, 'sauvegardes');
  const off = /^(0|non|no|off)$/i.test(String(env.BACKUP || '').trim());
  const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sizeOf = (p) => { const st = fs.statSync(p); return st.isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + sizeOf(path.join(p, f)), 0) : st.size; };
  const all = () => { try { return fs.readdirSync(dir).filter((f) => NAME.test(f)).sort().reverse(); } catch { return []; } };
  const state = { last: null, error: '', copy: {} };

  function run(day = today()) {
    const name = 'harfang-' + day, dest = path.join(dir, name), tmp = path.join(dir, '.' + name + '.tmp');
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.mkdirSync(tmp, { mode: 0o700 });
      store?.backupTo(path.join(tmp, 'harfang.db'));
      if (store) fs.chmodSync(path.join(tmp, 'harfang.db'), 0o600);
      for (const sub of KEPT) if (fs.existsSync(path.join(dataDir, sub))) fs.cpSync(path.join(dataDir, sub), path.join(tmp, sub), { recursive: true, filter: (f) => !f.endsWith('.tmp') && !f.endsWith('.ics') }); // le contenu d'un abonnement se retélécharge
      // La clé du serveur n'y est pas : sans elle, une copie égarée n'ouvre aucune session et ne lit aucune écoute.
      fs.rmSync(dest, { recursive: true, force: true });
      fs.renameSync(tmp, dest);
      prune();
      Object.assign(state, { last: Date.now(), error: '' });
      log('info', 'sauvegarde.faite', { jour: day, octets: sizeOf(dest) });
      if (copyCfg()) copy(name).catch(() => {});
      return true;
    } catch (e) {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* rien à faire */ }
      state.error = e.code || e.message;
      log('warn', 'sauvegarde.echec', { raison: state.error });
      return false;
    }
  }
  function prune() {
    const list = all(), keep = keepOf(list.map((n) => NAME.exec(n)[1]), DAYS, SUNDAYS);
    for (const n of list) if (!keep.has(NAME.exec(n)[1])) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  }

  // ----- La copie ailleurs -----
  // Réglée dans l'environnement (BACKUP_COPY et les siens), sinon par l'administrateur (comptes locaux, rangée dans la base).
  const box = key ? crypto.createHmac('sha256', key).update('harfang-copie-des-sauvegardes').digest() : null;
  const seal = (o) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', box, iv), ct = Buffer.concat([c.update(JSON.stringify(o)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url'); };
  const unseal = (s) => { try { const b = Buffer.from(s, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', box, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')); } catch { return null; } };
  const fromEnv = () => { const to = String(env.BACKUP_COPY || '').trim(); return to ? { to, user: env.BACKUP_COPY_USER || '', pass: env.BACKUP_COPY_PASSWORD || '', passphrase: env.BACKUP_PASSPHRASE || '' } : null; };
  // Une phrase de passe ou un mot de passe que la clé du serveur n'ouvre plus (clé changée) : on ne copie pas en clair à la place.
  const chosen = () => {
    const s = store?.getSetting('backupCopy', null);
    if (!s?.to) return null;
    const secret = s.sealed && box ? unseal(s.sealed) : s.sealed ? null : {};
    return secret ? { to: s.to, user: s.user || '', pass: secret.p || '', passphrase: secret.k || '' } : { to: s.to, user: s.user || '', broken: true };
  };
  const copyCfg = () => fromEnv() || chosen();
  const stateFile = path.join(dir, '.copie.json');
  try { state.copy = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch { /* aucune encore */ }
  const keepState = () => { try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(stateFile, JSON.stringify(state.copy), { mode: 0o600 }); } catch { /* on la refera */ } };
  let copying = null;
  function copy(name = all()[0]) {
    const c = copyCfg();
    if (!c || !name || !NAME.test(name)) return Promise.resolve(state.copy);
    if (copying) return copying;
    copying = (async () => {
      const day = NAME.exec(name)[1], tried = Date.now();
      let target = null;
      try {
        target = targetOf(c, dataDir);
        await target.check();
        let data = await gzip(tarOf(path.join(dir, name), name));
        if (c.passphrase) data = await encrypt(data, c.passphrase);
        const file = `${name}.tar.gz${c.passphrase ? '.enc' : ''}`;
        await target.put(file, data);
        // Le même jour sous l'autre forme (chiffrée ou non) est remplacé ; puis on garde quatorze jours et huit dimanches. Ce
        // ménage raté n'empêche pas la copie d'être faite : il se refera la nuit suivante.
        try {
          const there = await target.list(), twin = c.passphrase ? `${name}.tar.gz` : `${name}.tar.gz.enc`;
          if (there.includes(twin)) await target.remove(twin);
          const days = [...new Set(there.map((f) => COPY_NAME.exec(f)[1]))].sort().reverse(), keep = keepOf(days, COPY_DAYS, COPY_SUNDAYS);
          keep.add(day);
          for (const f of there) if (f !== twin && !keep.has(COPY_NAME.exec(f)[1])) await target.remove(f);
        } catch (e) { log('warn', 'sauvegarde.copie-menage', { raison: reasonOf(e), vers: target.kind }); }
        state.copy = { day, at: Date.now(), tried, error: '', kind: target.kind, where: target.where, size: data.length, encrypted: !!c.passphrase };
        log('info', 'sauvegarde.copiee', { jour: day, octets: data.length, vers: target.kind, chiffree: !!c.passphrase });
      } catch (e) {
        state.copy = { ...state.copy, tried, failed: day, error: reasonOf(e), kind: target?.kind || state.copy.kind || '', where: target?.where || state.copy.where || '' };
        log('warn', 'sauvegarde.copie-echec', { jour: day, raison: state.copy.error, vers: target?.kind || '', detail: e?.status ? `HTTP ${e.status}` : e?.code || '' });
      }
      keepState();
      return state.copy;
    })().finally(() => { copying = null; });
    return copying;
  }

  // Une fois par jour, la nuit ; au démarrage, si celle du jour manque. Rien à sauvegarder tant que personne n'est inscrit.
  // Puis la copie de la dernière, si elle n'est pas faite ; après un échec, une fois l'heure.
  const worth = () => (store ? store.userCount() > 0 : fs.existsSync(path.join(dataDir, 'prefs')));
  const due = () => {
    if (!off && worth() && !all().includes('harfang-' + today()) && (new Date().getHours() >= 3 || !all().length)) run();
    const last = all()[0];
    if (!off && last && !copying && copyCfg() && state.copy.day !== NAME.exec(last)[1] && Date.now() - (state.copy.tried || 0) > RETRY) copy(last).catch(() => {});
  };
  if (!off) { setTimeout(due, 20e3).unref(); setInterval(due, 20 * 60e3).unref(); }
  return {
    run, off, dir,
    list: () => all().map((name) => { let size = 0, at = 0; try { size = sizeOf(path.join(dir, name)); at = fs.statSync(path.join(dir, name)).mtimeMs; } catch { /* retirée entre-temps */ } return { name, day: NAME.exec(name)[1], size, at }; }),
    // La base d'une sauvegarde, pour la télécharger ou la reprendre.
    read(name) { if (!NAME.test(name)) return null; try { return fs.readFileSync(path.join(dir, name, 'harfang.db')); } catch { return null; } },
    // Les réglages de chacun, rendus avec la base. Ceux qu'on n'a pas dans la sauvegarde restent.
    restoreFiles(name) { if (!NAME.test(name)) return; for (const sub of KEPT) { const from = path.join(dir, name, sub); if (fs.existsSync(from)) fs.cpSync(from, path.join(dataDir, sub), { recursive: true }); } },
    state,
    // La copie ailleurs : la faire tout de suite (la dernière sauvegarde ; une nouvelle s'il n'y en a aucune), et ce que la page en
    // montre — jamais un mot de passe ni la phrase de passe.
    async copy() { if (off) throw Object.assign(new Error('La sauvegarde automatique est désactivée (BACKUP=off).'), { bad: true }); if (!all().length) run(); return copy(all()[0]); },
    copyInfo() {
      const c = copyCfg();
      let where = '', kind = '';
      try { if (c) ({ where, kind } = targetOf(c, dataDir)); } catch { /* montré tel quel */ }
      return { set: !!c, env: !!fromEnv(), editable: !!store && !!box && !fromEnv(), to: c?.to || '', user: c?.user || '', hasPassword: !!c?.pass, encrypted: !!c?.passphrase, broken: !!c?.broken, kind, where, last: state.copy, off };
    },
    // Ce que règle l'administrateur : vérifié (on y écrit un fichier d'essai) avant d'être gardé. Un champ secret laissé vide garde
    // l'ancienne valeur ; « dropPassphrase » retire la phrase de passe.
    async setCopy(b) {
      if (fromEnv()) throw Object.assign(new Error('La copie est réglée par l’environnement (BACKUP_COPY).'), { bad: true });
      if (!store || !box) throw Object.assign(new Error('Réglage impossible ici.'), { bad: true });
      const to = String(b?.to || '').trim().slice(0, 500), old = chosen();
      if (!to) { store.setSetting('backupCopy', null); state.copy = {}; keepState(); return this.copyInfo(); }
      const phrase = typeof b.passphrase === 'string' ? b.passphrase : '';
      if (phrase && phrase.length < 12) throw Object.assign(new Error('La phrase de passe doit avoir au moins 12 caractères.'), { bad: true });
      const same = old && !old.broken && old.to === to;
      const next = { to, user: String(b.user || '').trim().slice(0, 200), pass: typeof b.password === 'string' && b.password ? b.password.slice(0, 500) : same ? old.pass : '',
        passphrase: b.dropPassphrase ? '' : phrase ? phrase.slice(0, 500) : old && !old.broken ? old.passphrase : '' };
      const target = targetOf(next, dataDir);
      try { await target.check(); } catch (e) { throw Object.assign(new Error('Copie impossible : ' + reasonOf(e)), { bad: true }); }
      store.setSetting('backupCopy', { to, user: next.user, sealed: seal({ p: next.pass, k: next.passphrase }) });
      if (!same || old.passphrase !== next.passphrase) { state.copy = {}; keepState(); }
      // Une copie en cours vers l'ancienne destination finit d'abord ; puis la dernière sauvegarde part vers la nouvelle, et la page
      // voit comment cela s'est passé.
      if (!off && all().length) await (copying || Promise.resolve()).then(() => copy(all()[0])).catch(() => {});
      return this.copyInfo();
    },
  };
}
