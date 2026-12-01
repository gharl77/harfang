// Mode IMAP : les envois acceptés par le serveur d'envoi, mais pas encore rangés parmi les messages envoyés. Si Harfang
// s'arrête à ce moment-là (mise à jour, panne de courant), le rangement se fait à la connexion suivante. Sans cela, le
// message resterait dans les brouillons, comme s'il n'était pas parti.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const BOOT = crypto.randomUUID(); // ce démarrage-ci : ses propres envois se rangent d'eux-mêmes
const KEEP = 30 * 86400e3;

export function createOutbox(dir, log) {
  const file = path.join(dir, 'envois.json');
  const read = () => { try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(l) ? l.filter((x) => x && Date.now() - x.at < KEEP) : []; } catch { return []; } };
  const write = (list) => {
    try {
      if (!list.length) { fs.rmSync(file, { force: true }); return; }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(list), { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
    } catch (e) { log('warn', 'envoi.journal', { raison: e.code || e.message }); }
  };
  return {
    // « who » : l'empreinte du compte ; « path », « uv », « uid » : le brouillon ; « dest » : le dossier des envois.
    add(entry) { const id = crypto.randomUUID(); write([...read(), { ...entry, id, boot: BOOT, at: Date.now() }]); return id; },
    drop(id) { const list = read(); if (list.some((x) => x.id === id)) write(list.filter((x) => x.id !== id)); },
    left: (who) => read().filter((x) => x.who === who && x.boot !== BOOT),
    // Le rangement n'a pas abouti : on réessaiera. Rend faux au bout de quelques fois.
    leave(id) { write(read().map((x) => (x.id === id ? { ...x, boot: '' } : x))); },
    again(id) { const list = read(), x = list.find((y) => y.id === id); if (!x) return false; x.tries = (x.tries || 0) + 1; write(list.filter((y) => y !== x || x.tries <= 4)); return x.tries <= 4; },
  };
}
