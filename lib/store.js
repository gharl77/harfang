// Harfang — comptes locaux. Une petite base SQLite (intégrée à Node, sans bibliothèque) garde les
// personnes et leurs comptes de courriel.
//
// Sécurité des mots de passe :
// - celui de la personne n'est jamais gardé : seule son empreinte scrypt l'est ;
// - ceux des comptes de courriel sont chiffrés (AES-256-GCM) avec une clé propre à la personne ;
// - cette clé est elle-même chiffrée par une clé dérivée du mot de passe de la personne.
// Une copie de la base ne suffit donc pas à lire un mot de passe de courriel : il faut aussi le mot de
// passe Harfang de son propriétaire. Revers assumé : si un administrateur réinitialise le mot de passe de
// quelqu'un, ses mots de passe de courriel sont perdus et doivent être saisis de nouveau.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { MAX_KEYS, PENDING_MS } from './cles.js';

const scrypt = promisify(crypto.scrypt);
// Coût de scrypt : N = 2^17, r = 8, p = 1 (recommandation OWASP). Les comptes créés avec un coût moindre
// sont renforcés à leur prochaine connexion. Chaque calcul demande environ 130 Mo : ils passent donc un
// par un, pour qu'une rafale de tentatives de connexion ne puisse pas épuiser la mémoire.
const KDF_N = 131072;
// La file a une longueur : une rafale venue de partout ne fait pas attendre sans fin les connexions de tout le monde.
let kdfQueue = Promise.resolve(), kdfWaiting = 0;
const KDF_MOST = 24;
function derive(password, salt, n = KDF_N) {
  if (kdfWaiting >= KDF_MOST) return Promise.reject(Object.assign(new Error('Trop de connexions en cours : réessayez dans un instant'), { status: 503, busy: true }));
  kdfWaiting++;
  const run = () => scrypt(String(password).normalize('NFKC'), salt, 32, { N: n, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  const p = kdfQueue.then(run, run).finally(() => { kdfWaiting--; });
  kdfQueue = p.then(() => {}, () => {});
  return p;
}

function seal(key, buf, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}
function unseal(key, blob, aad) {
  const b = Buffer.from(blob);
  const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  if (aad) d.setAAD(Buffer.from(aad));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}
const newId = () => crypto.randomBytes(9).toString('base64url');
export const COLORS = ['gold', 'coral', 'teal', 'purple', 'green', 'blue', 'pink', 'gray'];

// Ce qu'une panne de la base veut dire, en clair.
export function storeTrouble(e) {
  const text = `${e?.code || ''} ${e?.errstr || ''} ${e?.message || ''}`;
  if (/ENOSPC|EDQUOT|disk is full|SQLITE_FULL/i.test(text)) return 'Le disque du serveur Harfang est plein';
  if (/EROFS|EACCES|EPERM|readonly|READONLY|unable to open|CANTOPEN/i.test(text)) return 'Le dossier de données de Harfang n’est pas inscriptible';
  if (/malformed|not a database|CORRUPT|NOTADB/i.test(text)) return 'La base de données de Harfang est abîmée';
  if (/ERR_SQLITE|disk I\/O|IOERR|\bEIO\b/i.test(text)) return 'La base de données de Harfang ne répond pas';
  return '';
}
export class StoreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function openStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'harfang.db');
  let db;
  const schema = () => { db = new DatabaseSync(file); try { fs.chmodSync(file, 0o600); } catch {} db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, display TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user', disabled INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 1,
      pass_salt BLOB NOT NULL, pass_hash BLOB NOT NULL, key_salt BLOB NOT NULL, wrapped_key BLOB NOT NULL,
      created INTEGER NOT NULL, seen INTEGER
    );
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, color TEXT NOT NULL, kind TEXT NOT NULL, config TEXT NOT NULL,
      secret BLOB, position INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS accounts_user ON accounts(user_id, position);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS invites (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS logins (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, ok INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, public_key TEXT NOT NULL, alg INTEGER NOT NULL,
      sign_count INTEGER NOT NULL DEFAULT 0, wrapped TEXT, label TEXT NOT NULL DEFAULT '', rp TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, used INTEGER);
    CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);
  `); };
  // Colonnes ajoutées après la première version de la base.
  const migrate = () => {
  const cols = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  for (const [name, def] of [['totp_on', 'INTEGER NOT NULL DEFAULT 0'], ['totp_secret', 'BLOB'], ['recovery', "TEXT NOT NULL DEFAULT '[]'"], ['kdf', 'INTEGER NOT NULL DEFAULT 32768']]) if (!cols.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${def}`);
  const own = new Set(db.prepare('PRAGMA table_info(accounts)').all().map((c) => c.name));
  for (const [name, def] of [['watch', 'BLOB'], ['notified', 'TEXT']]) if (!own.has(name)) db.exec(`ALTER TABLE accounts ADD COLUMN ${name} ${def}`);
  const subs = new Set(db.prepare('PRAGMA table_info(push_subs)').all().map((c) => c.name));
  for (const [name, def] of [['until', 'INTEGER'], ['sid', 'TEXT'], ['detail', 'TEXT'], ['lang', 'TEXT'], ['rules', 'TEXT']]) if (!subs.has(name)) db.exec(`ALTER TABLE push_subs ADD COLUMN ${name} ${def}`);
  };
  schema(); migrate();
  const q = (sql) => db.prepare(sql);
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  // Une clé d'accès telle que lib/cles.js la connaît.
  const keyRow = (k) => k && { id: k.id, who: k.user_id, pk: k.public_key, alg: k.alg, count: k.sign_count, wrapped: k.wrapped, label: k.label, rp: k.rp, created: k.created, used: k.used };
  const pubUser = (u) => u && { id: u.id, name: u.name, display: u.display, role: u.role, disabled: !!u.disabled, created: u.created, seen: u.seen || null, totp: !!u.totp_on };
  const pubAccount = (a) => {
    const c = JSON.parse(a.config);
    return { id: a.id, title: a.title, color: a.color, kind: a.kind, username: c.username, email: c.email || '', name: c.name || '', server: c.url || c.imapHost || '', needsPassword: !a.secret, watch: !!a.watch, config: c };
  };
  const cleanName = (name) => {
    const n = String(name || '').trim();
    if (!/^[\p{L}\p{N}._@+-]{2,64}$/u.test(n)) throw new StoreError(400, 'Nom d’utilisateur invalide : 2 à 64 lettres, chiffres ou . _ - @');
    return n;
  };
  const checkPassword = (p) => {
    if (typeof p !== 'string' || p.length < 10 || p.length > 256) throw new StoreError(400, 'Le mot de passe doit compter au moins 10 caractères');
    return p;
  };
  async function secrets(password) {
    const passSalt = crypto.randomBytes(16), keySalt = crypto.randomBytes(16);
    return { passSalt, keySalt, hash: await derive(password, passSalt), kek: await derive(password, keySalt) };
  }

  return {
    file,
    getSetting(key, fallback) { const r = q('SELECT value FROM settings WHERE key = ?').get(key); try { return r ? JSON.parse(r.value) : fallback; } catch { return fallback; } },
    setSetting(key, value) { q('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value)); },
    userCount: () => q('SELECT count(*) AS n FROM users').get().n,
    adminCount: () => q("SELECT count(*) AS n FROM users WHERE role = 'admin' AND disabled = 0").get().n,
    listUsers: () => q('SELECT u.*, (SELECT count(*) FROM accounts a WHERE a.user_id = u.id) AS accounts FROM users u ORDER BY u.created').all().map((u) => ({ ...pubUser(u), accounts: u.accounts })),
    getUser: (id) => pubUser(q('SELECT * FROM users WHERE id = ?').get(id)),
    epochOf: (id) => q('SELECT epoch, disabled FROM users WHERE id = ?').get(id),

    async createUser({ name, display = '', password, role = 'user', onlyIfEmpty = false }) {
      const n = cleanName(name);
      checkPassword(password);
      if (q('SELECT 1 FROM users WHERE name = ?').get(n)) throw new StoreError(409, 'Ce nom d’utilisateur existe déjà');
      const s = await secrets(password), dk = crypto.randomBytes(32), id = newId();
      // Revérifié au dernier moment, sans attente entre la vérification et l'écriture : deux installations
      // lancées en même temps ne peuvent pas créer deux administrateurs.
      if (onlyIfEmpty && this.userCount() > 0) throw new StoreError(409, 'Harfang est déjà configuré');
      if (q('SELECT 1 FROM users WHERE name = ?').get(n)) throw new StoreError(409, 'Ce nom d’utilisateur existe déjà');
      q('INSERT INTO users (id, name, display, role, pass_salt, pass_hash, key_salt, wrapped_key, created, kdf) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id, n, String(display).trim().slice(0, 120), role === 'admin' ? 'admin' : 'user', s.passSalt, s.hash, s.keySalt, seal(s.kek, dk, id), Date.now(), KDF_N);
      return { user: this.getUser(id), dk };
    },
    // Renvoie la personne et sa clé de données, ou null. Le temps de calcul est le même que le nom existe ou non.
    async verify(name, password) {
      const u = q('SELECT * FROM users WHERE name = ?').get(String(name || '').trim());
      const hash = await derive(password, u ? u.pass_salt : Buffer.alloc(16), u ? u.kdf : KDF_N);
      if (!u || u.disabled || !crypto.timingSafeEqual(hash, Buffer.from(u.pass_hash))) return null;
      const dk = unseal(await derive(password, u.key_salt, u.kdf), u.wrapped_key, u.id);
      if (u.kdf < KDF_N) {
        // Compte protégé avec l'ancien coût : on le renforce maintenant qu'on a le mot de passe sous la main. Sinon, une autre fois.
        const s = await secrets(password);
        try { q('UPDATE users SET pass_salt = ?, pass_hash = ?, key_salt = ?, wrapped_key = ?, kdf = ? WHERE id = ?').run(s.passSalt, s.hash, s.keySalt, seal(s.kek, dk, u.id), KDF_N, u.id); } catch { /* disque plein, par exemple */ }
      }
      return { user: pubUser(u), dk, epoch: u.epoch };
    },
    updateUser(id, patch) {
      const u = q('SELECT * FROM users WHERE id = ?').get(id);
      if (!u) throw new StoreError(404, 'Personne introuvable');
      const role = patch.role === 'admin' || patch.role === 'user' ? patch.role : u.role;
      const disabled = 'disabled' in patch ? (patch.disabled ? 1 : 0) : u.disabled;
      const losing = u.role === 'admin' && !u.disabled && (role !== 'admin' || disabled);
      if (losing && this.adminCount() <= 1) throw new StoreError(409, 'Il doit rester au moins un administrateur actif');
      const display = 'display' in patch ? String(patch.display || '').trim().slice(0, 120) : u.display;
      // Désactiver quelqu'un ou changer son rôle met fin à ses sessions ouvertes.
      const bump = role !== u.role || disabled !== u.disabled ? 1 : 0;
      q('UPDATE users SET role = ?, disabled = ?, display = ?, epoch = epoch + ? WHERE id = ?').run(role, disabled, display, bump, id);
      if (disabled && !u.disabled) this.clearSubs(id);
      return this.getUser(id);
    },
    // Changement par la personne elle-même : sa clé de données est conservée, ses comptes restent lisibles.
    async changePassword(id, current, next) {
      const u = q('SELECT * FROM users WHERE id = ?').get(id);
      const ok = u && crypto.timingSafeEqual(await derive(current, u.pass_salt, u.kdf), Buffer.from(u.pass_hash));
      if (!ok) throw new StoreError(403, 'Mot de passe actuel incorrect');
      checkPassword(next);
      const dk = unseal(await derive(current, u.key_salt, u.kdf), u.wrapped_key, u.id), s = await secrets(next);
      q('UPDATE users SET pass_salt = ?, pass_hash = ?, key_salt = ?, wrapped_key = ?, kdf = ?, epoch = epoch + 1 WHERE id = ?').run(s.passSalt, s.hash, s.keySalt, seal(s.kek, dk, id), KDF_N, id);
      return { dk, epoch: u.epoch + 1 };
    },
    // Réinitialisation par un administrateur : l'ancienne clé est perdue, donc les mots de passe de courriel aussi.
    async resetPassword(id, next) {
      if (!q('SELECT 1 FROM users WHERE id = ?').get(id)) throw new StoreError(404, 'Personne introuvable');
      checkPassword(next);
      const s = await secrets(next), dk = crypto.randomBytes(32);
      db.exec('BEGIN');
      try {
        // La validation en deux étapes repose sur l'ancienne clé : elle est retirée avec elle.
        q("UPDATE users SET pass_salt = ?, pass_hash = ?, key_salt = ?, wrapped_key = ?, epoch = epoch + 1, totp_on = 0, totp_secret = NULL, recovery = '[]', kdf = ? WHERE id = ?").run(s.passSalt, s.hash, s.keySalt, seal(s.kek, dk, id), KDF_N, id);
        q('UPDATE accounts SET secret = NULL, watch = NULL WHERE user_id = ?').run(id);
        // Ses clés d'accès ouvraient l'ancienne clé : elles sont à refaire.
        q('DELETE FROM passkeys WHERE user_id = ?').run(id);
        this.clearSubs(id);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    deleteUser(id) {
      const u = q('SELECT * FROM users WHERE id = ?').get(id);
      if (!u) throw new StoreError(404, 'Personne introuvable');
      if (u.role === 'admin' && !u.disabled && this.adminCount() <= 1) throw new StoreError(409, 'Il doit rester au moins un administrateur actif');
      q('DELETE FROM users WHERE id = ?').run(id);
    },

    // Ferme toutes les sessions ouvertes de la personne, sur tous ses appareils.
    signOutAll(id) { q('UPDATE users SET epoch = epoch + 1 WHERE id = ?').run(id); return q('SELECT epoch FROM users WHERE id = ?').get(id).epoch; },
    seen(id) { q('UPDATE users SET seen = ? WHERE id = ?').run(Date.now(), id); },

    // ----- validation en deux étapes (TOTP) : le secret est chiffré par la clé de la personne -----
    totpSecret(id, dk) {
      const u = q('SELECT totp_secret FROM users WHERE id = ?').get(id);
      try { return u?.totp_secret ? unseal(dk, u.totp_secret, 'totp:' + id) : null; } catch { return null; }
    },
    totpStart(id, dk) {
      const secret = crypto.randomBytes(20);
      q('UPDATE users SET totp_secret = ?, totp_on = 0 WHERE id = ?').run(seal(dk, secret, 'totp:' + id), id);
      return secret;
    },
    totpEnable(id) {
      const codes = Array.from({ length: 8 }, () => crypto.randomBytes(8).toString('hex'));
      q('UPDATE users SET totp_on = 1, recovery = ?, epoch = epoch + 0 WHERE id = ?').run(JSON.stringify(codes.map(sha)), id);
      return codes;
    },
    totpDisable(id) { q("UPDATE users SET totp_on = 0, totp_secret = NULL, recovery = '[]' WHERE id = ?").run(id); },
    // Un code de secours ne sert qu'une fois.
    useRecovery(id, code) {
      const u = q('SELECT recovery FROM users WHERE id = ?').get(id);
      const list = JSON.parse(u?.recovery || '[]'), hsh = sha(String(code).trim().toLowerCase());
      if (!list.includes(hsh)) return false;
      q('UPDATE users SET recovery = ? WHERE id = ?').run(JSON.stringify(list.filter((x) => x !== hsh)), id);
      return true;
    },

    // ----- clés d'accès (Face ID, Touch ID…) : leur partie publique, et la clé de données de la personne chiffrée par le secret
    // de l'appareil (voir lib/cles.js). Même façon de faire que le registre du mode à serveur fixe.
    passkeys: {
      get: (id) => keyRow(q('SELECT * FROM passkeys WHERE id = ?').get(String(id))) || null,
      list: (uid, all = false) => q('SELECT * FROM passkeys WHERE user_id = ? AND (wrapped IS NOT NULL OR (? AND created > ?)) ORDER BY created').all(uid, all ? 1 : 0, Date.now() - PENDING_MS).map(keyRow),
      add(uid, k) {
        q('DELETE FROM passkeys WHERE wrapped IS NULL AND created <= ?').run(Date.now() - PENDING_MS);
        const same = q('SELECT user_id FROM passkeys WHERE id = ?').get(k.id);
        if (same && same.user_id !== uid) throw new StoreError(409, 'Clé d’accès refusée');
        if (!same && q('SELECT count(*) AS n FROM passkeys WHERE user_id = ?').get(uid).n >= MAX_KEYS) throw new StoreError(409, 'Vous avez déjà ' + MAX_KEYS + ' clés d’accès : retirez-en une d’abord');
        q('INSERT OR REPLACE INTO passkeys (id, user_id, public_key, alg, sign_count, wrapped, label, rp, created, used) VALUES (?,?,?,?,?,NULL,?,?,?,NULL)').run(k.id, uid, k.pk, k.alg, k.count || 0, k.label || '', k.rp || '', Date.now());
      },
      lock: (uid, id, wrapped) => q('UPDATE passkeys SET wrapped = ? WHERE id = ? AND user_id = ?').run(wrapped, id, uid).changes > 0,
      // « at » : null pour le compteur seul.
      used(id, count, at = Date.now()) { q('UPDATE passkeys SET sign_count = ?, used = coalesce(?, used) WHERE id = ?').run(count, at, id); },
      remove: (uid, id) => q('DELETE FROM passkeys WHERE id = ? AND user_id = ?').run(id, uid).changes > 0,
    },

    // ----- invitations : seul le condensé du jeton est gardé -----
    createInvite(role, note = '') {
      const token = crypto.randomBytes(24).toString('base64url'), id = newId();
      q('INSERT INTO invites (id, token_hash, role, note, created, expires) VALUES (?,?,?,?,?,?)').run(id, sha(token), role === 'admin' ? 'admin' : 'user', String(note).trim().slice(0, 120), Date.now(), Date.now() + 7 * 86400e3);
      return { id, token };
    },
    listInvites() { q('DELETE FROM invites WHERE expires < ?').run(Date.now()); return q('SELECT id, role, note, created, expires FROM invites ORDER BY created DESC').all(); },
    findInvite(token) { return q('SELECT id, role, note FROM invites WHERE token_hash = ? AND expires > ?').get(sha(String(token)), Date.now()) || null; },
    deleteInvite(id) { q('DELETE FROM invites WHERE id = ?').run(id); },

    // ----- journal des connexions (les 500 dernières) -----
    noteLogin(name, ip, ok, note = '') {
      q('INSERT INTO logins (at, name, ip, ok, note) VALUES (?,?,?,?,?)').run(Date.now(), String(name).slice(0, 64), String(ip).slice(0, 64), ok ? 1 : 0, note);
      q('DELETE FROM logins WHERE id <= (SELECT max(id) FROM logins) - 500').run();
    },
    listLogins: () => q('SELECT at, name, ip, ok, note FROM logins ORDER BY id DESC LIMIT 100').all().map((r) => ({ ...r, ok: !!r.ok })),
    // Remplace la base par une sauvegarde, après avoir vérifié que c'en est bien une et qu'un administrateur
    // actif s'y trouve. L'ancienne base est gardée à côté, au cas où.
    restore(data) {
      if (data.subarray(0, 15).toString() !== 'SQLite format 3') throw new StoreError(400, 'Ce fichier n’est pas une sauvegarde de Harfang');
      const tmp = file + '.restauration';
      fs.writeFileSync(tmp, data, { mode: 0o600 });
      try {
        const probe = new DatabaseSync(tmp);
        const tables = new Set(probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
        const admins = tables.has('users') && tables.has('accounts') ? probe.prepare("SELECT count(*) AS n FROM users WHERE role = 'admin' AND disabled = 0").get().n : 0;
        probe.close();
        if (!admins) throw new StoreError(400, 'Ce fichier n’est pas une sauvegarde de Harfang, ou elle ne contient aucun administrateur actif');
      } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e instanceof StoreError ? e : new StoreError(400, 'Ce fichier n’est pas une sauvegarde de Harfang'); }
      const last = q('SELECT max(epoch) AS n FROM users').get().n || 0;
      db.close();
      try { fs.renameSync(file, file + '.avant-restauration'); } catch {}
      for (const ext of ['-wal', '-shm']) { try { fs.unlinkSync(file + ext); } catch {} }
      fs.renameSync(tmp, file);
      schema(); migrate();
      // Toutes les sessions sont à rouvrir, y compris celles qu'on avait fermées depuis cette sauvegarde.
      q('UPDATE users SET epoch = max(epoch, ?) + 1').run(last);
    },
    // Copie cohérente de la base, pour la sauvegarde.
    backupTo(dest) { try { fs.unlinkSync(dest); } catch {} db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`); },

    // ----- écoute en l'absence de la personne, et appareils à prévenir -----
    setWatch(uid, id, blob) { q('UPDATE accounts SET watch = ?1, notified = CASE WHEN ?1 IS NULL THEN NULL ELSE notified END WHERE id = ?2 AND user_id = ?3').run(blob, id, uid); },
    // La date du dernier message annoncé : après un redémarrage de Harfang, on reprend de là.
    setNotified(id, date) { q('UPDATE accounts SET notified = ? WHERE id = ?').run(date, id); },
    watched: () => q('SELECT a.id, a.user_id, a.title, a.kind, a.config, a.watch, a.notified FROM accounts a JOIN users u ON u.id = a.user_id WHERE a.watch IS NOT NULL AND u.disabled = 0').all().map((a) => ({ ...a, config: JSON.parse(a.config) })),
    // « detail » et « lang » : ce que cet appareil accepte de montrer d'un message, et en quelle langue (voir public/notice.js).
    // « until » : sans « Rester connecté », un appareil n'est plus prévenu une fois sa session terminée. « sid » : sa
    // session, dont la fermeture l'oublie.
    addSub(uid, s, until = null, sid = null) { q('INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created, until, sid, detail, lang, rules) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, until = excluded.until, sid = excluded.sid, detail = excluded.detail, lang = excluded.lang, rules = excluded.rules').run(s.endpoint, uid, s.p256dh, s.auth, Date.now(), until, sid, s.detail || null, s.lang || null, s.rules ? JSON.stringify(s.rules) : null); q('DELETE FROM push_subs WHERE user_id = ? AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY created DESC LIMIT 20)').run(uid, uid); },
    delSub(endpoint) { q('DELETE FROM push_subs WHERE endpoint = ?').run(endpoint); },
    closeSession(uid, sid) { if (sid) q('DELETE FROM push_subs WHERE user_id = ? AND sid = ?').run(uid, sid); },
    // Tous les appareils de la personne, sauf celui-ci : leurs sessions viennent d'être fermées.
    clearSubs(uid, except = '') { q('DELETE FROM push_subs WHERE user_id = ? AND endpoint <> ?').run(uid, String(except || '')); },
    subsOf: (uid) => q('SELECT endpoint, p256dh, auth, detail, lang, rules FROM push_subs WHERE user_id = ? AND (until IS NULL OR until > ?)').all(uid, Date.now()).map((x) => { let rules = null; try { rules = JSON.parse(x.rules || 'null'); } catch { /* sans choix */ } return { ...x, rules }; }),
    hasSub: (uid, endpoint) => !!q('SELECT 1 FROM push_subs WHERE user_id = ? AND endpoint = ?').get(uid, endpoint),

    configs: () => q('SELECT config FROM accounts').all().map((r) => JSON.parse(r.config)),
    listAccounts: (uid) => q('SELECT * FROM accounts WHERE user_id = ? ORDER BY position, created').all(uid).map(pubAccount),
    getAccount(uid, id) {
      const a = q('SELECT * FROM accounts WHERE id = ? AND user_id = ?').get(id, uid);
      return a ? { ...pubAccount(a), sealed: a.secret } : null;
    },
    secretOf(account, dk) {
      if (!account.sealed) return null;
      try { return unseal(dk, account.sealed, account.id).toString('utf8'); } catch { return null; }
    },
    addAccount(uid, dk, { title, color, kind, config, secret }) {
      const n = q('SELECT count(*) AS n FROM accounts WHERE user_id = ?').get(uid).n;
      if (n >= 12) throw new StoreError(409, 'Nombre maximal de comptes de courriel atteint');
      const id = newId();
      q('INSERT INTO accounts (id, user_id, title, color, kind, config, secret, position, created) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, uid, String(title || '').trim().slice(0, 60) || config.username, COLORS.includes(color) ? color : COLORS[n % COLORS.length], kind, JSON.stringify(config), seal(dk, Buffer.from(secret, 'utf8'), id), n, Date.now());
      return this.getAccount(uid, id);
    },
    updateAccount(uid, id, dk, patch) {
      const a = q('SELECT * FROM accounts WHERE id = ? AND user_id = ?').get(id, uid);
      if (!a) throw new StoreError(404, 'Compte de courriel introuvable');
      const config = patch.config ? JSON.stringify({ ...JSON.parse(a.config), ...patch.config }) : a.config;
      q('UPDATE accounts SET title = ?, color = ?, config = ?, secret = ?, position = ? WHERE id = ?').run(
        'title' in patch ? String(patch.title || '').trim().slice(0, 60) || a.title : a.title,
        COLORS.includes(patch.color) ? patch.color : a.color, config,
        typeof patch.secret === 'string' ? seal(dk, Buffer.from(patch.secret, 'utf8'), id) : a.secret,
        Number.isInteger(patch.position) ? patch.position : a.position, id);
      return this.getAccount(uid, id);
    },
    deleteAccount(uid, id) {
      if (!q('DELETE FROM accounts WHERE id = ? AND user_id = ?').run(id, uid).changes) throw new StoreError(404, 'Compte de courriel introuvable');
    },
  };
}
