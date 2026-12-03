// Sauvegarde quotidienne de ce que Harfang garde : la base (personnes, comptes, mots de passe chiffrés) et les réglages de chacun.
// Elle est rangée dans le dossier de données, qu'il reste à copier ailleurs (voir docs/*/administration.md). Sept jours, puis
// quatre dimanches, sont gardés.
import fs from 'node:fs';
import path from 'node:path';

const DAYS = 7, SUNDAYS = 4, NAME = /^harfang-(\d{4}-\d{2}-\d{2})$/;
const KEPT = ['prefs', 'identities', 'carnets', 'taches', 'regles', 'agendas']; // réglages, noms, carnets d'adresses, tâches, règles et abonnements que tient Harfang

export function createBackup({ dataDir, store, log, env = process.env }) {
  const dir = path.join(dataDir, 'sauvegardes');
  const off = /^(0|non|no|off)$/i.test(String(env.BACKUP || '').trim());
  const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sizeOf = (p) => { const st = fs.statSync(p); return st.isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + sizeOf(path.join(p, f)), 0) : st.size; };
  const all = () => { try { return fs.readdirSync(dir).filter((f) => NAME.test(f)).sort().reverse(); } catch { return []; } };
  const state = { last: null, error: '' };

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
      return true;
    } catch (e) {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* rien à faire */ }
      state.error = e.code || e.message;
      log('warn', 'sauvegarde.echec', { raison: state.error });
      return false;
    }
  }
  function prune() {
    const list = all(), keep = new Set(list.slice(0, DAYS));
    for (const n of list.filter((x) => new Date(NAME.exec(x)[1] + 'T12:00:00').getDay() === 0).slice(0, SUNDAYS)) keep.add(n);
    for (const n of list) if (!keep.has(n)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  }
  // Une fois par jour, la nuit ; au démarrage, si celle du jour manque. Rien à sauvegarder tant que personne n'est inscrit.
  const worth = () => (store ? store.userCount() > 0 : fs.existsSync(path.join(dataDir, 'prefs')));
  const due = () => { if (!off && worth() && !all().includes('harfang-' + today()) && (new Date().getHours() >= 3 || !all().length)) run(); };
  if (!off) { setTimeout(due, 20e3).unref(); setInterval(due, 20 * 60e3).unref(); }
  return {
    run, off, dir,
    list: () => all().map((name) => { let size = 0, at = 0; try { size = sizeOf(path.join(dir, name)); at = fs.statSync(path.join(dir, name)).mtimeMs; } catch { /* retirée entre-temps */ } return { name, day: NAME.exec(name)[1], size, at }; }),
    // La base d'une sauvegarde, pour la télécharger ou la reprendre.
    read(name) { if (!NAME.test(name)) return null; try { return fs.readFileSync(path.join(dir, name, 'harfang.db')); } catch { return null; } },
    // Les réglages de chacun, rendus avec la base. Ceux qu'on n'a pas dans la sauvegarde restent.
    restoreFiles(name) { if (!NAME.test(name)) return; for (const sub of KEPT) { const from = path.join(dir, name, sub); if (fs.existsSync(from)) fs.cpSync(from, path.join(dataDir, sub), { recursive: true }); } },
    state,
  };
}
