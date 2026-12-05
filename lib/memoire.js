// La mémoire d'un compte IMAP, gardée sur le disque d'un démarrage à l'autre (voir « recall » et « remember » dans lib/imap.js) :
// ce que Harfang sait de ses dossiers — numéros, dates, tailles, drapeaux et, pour les messages récents, en-têtes, structure et
// aperçu. Après un redémarrage (une mise à jour), il repart de là : le serveur ne dit que ce qui a changé depuis (CONDSTORE), au lieu
// de tout relire. Jamais le texte des messages.
// Le fichier est chiffré (AES-256-GCM) d'une clé tirée de la clé du serveur et du mot de passe du compte (pour un compte relié par
// OAuth, de son seul lien) : sans les deux, il ne se lit pas. Son nom ne dit pas l'adresse. Un compte qu'on n'ouvre plus depuis
// trente jours perd sa mémoire ; MAIL_MEMORY=off n'en garde aucune.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const MAGIC = Buffer.from('HFM1'), VERSION = 1, HEAD = 4 + 12 + 16;
const OLD = 30 * 86400e3;
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);

export function createMemory({ dataDir, key, log = () => {} }) {
  const dir = path.join(dataDir, 'memoire');
  const mac = (...parts) => crypto.createHmac('sha256', key).update(parts.map(String).join('\0')).digest();
  // « server » : le serveur et son port ; « secret » : le mot de passe, ou le lien OAuth.
  const fileOf = (server, user) => path.join(dir, mac('harfang-memoire-nom', server.toLowerCase(), user.trim().toLowerCase()).toString('hex').slice(0, 40) + '.bin');
  const keyOf = (server, user, secret) => mac('harfang-memoire-cle', server.toLowerCase(), user.trim().toLowerCase(), secret);

  // Rend ce qui a été gardé, ou null : rien, une autre clé (mot de passe changé depuis), un fichier abîmé ou d'un autre format.
  async function read(file, k) {
    let buf;
    try { buf = await fs.promises.readFile(file); } catch { return null; }
    try {
      if (buf.length < HEAD || !buf.subarray(0, 4).equals(MAGIC)) throw new Error('format inconnu');
      const d = crypto.createDecipheriv('aes-256-gcm', k, buf.subarray(4, 16));
      d.setAuthTag(buf.subarray(16, HEAD));
      const data = JSON.parse((await gunzip(Buffer.concat([d.update(buf.subarray(HEAD)), d.final()]))).toString('utf8'));
      if (data?.v !== VERSION) throw new Error('autre version');
      fs.promises.utimes(file, new Date(), new Date()).catch(() => {}); // lu : le compte sert encore
      return data;
    } catch (e) {
      log('debug', 'imap.memoire-illisible', { raison: e.message === 'Unsupported state or unable to authenticate data' ? 'autre clé' : e.message });
      return null;
    }
  }
  // Écrit d'un coup (fichier à côté, puis renommé) : un arrêt en plein milieu laisse l'ancienne version intacte.
  async function write(file, k, data) {
    const plain = await gzip(Buffer.from(JSON.stringify({ ...data, v: VERSION })), { level: 6 });
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
    const body = Buffer.concat([c.update(plain), c.final()]);
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.${iv.toString('hex').slice(0, 8)}.tmp`;
    try {
      await fs.promises.writeFile(tmp, Buffer.concat([MAGIC, iv, c.getAuthTag(), body]), { mode: 0o600 });
      await fs.promises.rename(tmp, file);
    } catch (e) { await fs.promises.rm(tmp, { force: true }).catch(() => {}); throw e; }
    return HEAD + body.length;
  }
  const drop = (file) => { try { fs.unlinkSync(file); } catch { /* déjà parti */ } };
  // Les mémoires des comptes qu'on n'ouvre plus, et les restes d'une écriture interrompue.
  function sweep(now = Date.now()) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return; }
    for (const name of names) {
      const p = path.join(dir, name);
      try { const st = fs.statSync(p); if (now - st.mtimeMs > (name.endsWith('.tmp') ? 3600e3 : OLD)) fs.rmSync(p, { force: true }); } catch { /* déjà parti */ }
    }
  }
  return { fileOf, keyOf, read, write, drop, sweep };
}
