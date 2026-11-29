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

const scrypt = promisify(crypto.scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
const derive = (password, salt) => scrypt(String(password).normalize('NFKC'), salt, 32, COST);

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

export class StoreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function openStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'harfang.db');
  const db = new DatabaseSync(file);
  try { fs.chmodSync(file, 0o600); } catch {}
  db.exec(`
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
  `);

  const q = (sql) => db.prepare(sql);
  const pubUser = (u) => u && { id: u.id, name: u.name, display: u.display, role: u.role, disabled: !!u.disabled, created: u.created, seen: u.seen || null };
  const pubAccount = (a) => {
    const c = JSON.parse(a.config);
    return { id: a.id, title: a.title, color: a.color, kind: a.kind, username: c.username, email: c.email || '', name: c.name || '', server: c.url || c.imapHost || '', needsPassword: !a.secret, config: c };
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

    async createUser({ name, display = '', password, role = 'user' }) {
      const n = cleanName(name);
      checkPassword(password);
      if (q('SELECT 1 FROM users WHERE name = ?').get(n)) throw new StoreError(409, 'Ce nom d’utilisateur existe déjà');
      const s = await secrets(password), dk = crypto.randomBytes(32), id = newId();
      q('INSERT INTO users (id, name, display, role, pass_salt, pass_hash, key_salt, wrapped_key, created) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, n, String(display).trim().slice(0, 120), role === 'admin' ? 'admin' : 'user', s.passSalt, s.hash, s.keySalt, seal(s.kek, dk, id), Date.now());
      return { user: this.getUser(id), dk };
    },
    // Renvoie la personne et sa clé de données, ou null. Le temps de calcul est le même que le nom existe ou non.
    async verify(name, password) {
      const u = q('SELECT * FROM users WHERE name = ?').get(String(name || '').trim());
      const hash = await derive(password, u ? u.pass_salt : Buffer.alloc(16));
      if (!u || u.disabled || !crypto.timingSafeEqual(hash, Buffer.from(u.pass_hash))) return null;
      const dk = unseal(await derive(password, u.key_salt), u.wrapped_key, u.id);
      q('UPDATE users SET seen = ? WHERE id = ?').run(Date.now(), u.id);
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
      return this.getUser(id);
    },
    // Changement par la personne elle-même : sa clé de données est conservée, ses comptes restent lisibles.
    async changePassword(id, current, next) {
      const u = q('SELECT * FROM users WHERE id = ?').get(id);
      const ok = u && crypto.timingSafeEqual(await derive(current, u.pass_salt), Buffer.from(u.pass_hash));
      if (!ok) throw new StoreError(403, 'Mot de passe actuel incorrect');
      checkPassword(next);
      const dk = unseal(await derive(current, u.key_salt), u.wrapped_key, u.id), s = await secrets(next);
      q('UPDATE users SET pass_salt = ?, pass_hash = ?, key_salt = ?, wrapped_key = ?, epoch = epoch + 1 WHERE id = ?').run(s.passSalt, s.hash, s.keySalt, seal(s.kek, dk, id), id);
      return { dk, epoch: u.epoch + 1 };
    },
    // Réinitialisation par un administrateur : l'ancienne clé est perdue, donc les mots de passe de courriel aussi.
    async resetPassword(id, next) {
      if (!q('SELECT 1 FROM users WHERE id = ?').get(id)) throw new StoreError(404, 'Personne introuvable');
      checkPassword(next);
      const s = await secrets(next), dk = crypto.randomBytes(32);
      db.exec('BEGIN');
      try {
        q('UPDATE users SET pass_salt = ?, pass_hash = ?, key_salt = ?, wrapped_key = ?, epoch = epoch + 1 WHERE id = ?').run(s.passSalt, s.hash, s.keySalt, seal(s.kek, dk, id), id);
        q('UPDATE accounts SET secret = NULL WHERE user_id = ?').run(id);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    deleteUser(id) {
      const u = q('SELECT * FROM users WHERE id = ?').get(id);
      if (!u) throw new StoreError(404, 'Personne introuvable');
      if (u.role === 'admin' && !u.disabled && this.adminCount() <= 1) throw new StoreError(409, 'Il doit rester au moins un administrateur actif');
      q('DELETE FROM users WHERE id = ?').run(id);
    },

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
