// Recherche dans un compte IMAP sans bloquer le reste : dossier par dossier, sur des connexions à part. La liste se
// complète au fur et à mesure, et la personne continue de lire et de classer pendant ce temps.
// Seuls les résultats sont lus : un dossier où rien ne correspond n'est pas indexé pour autant.

const LANES = 2;          // connexions réservées à la recherche, ouvertes au besoin
const LANE_IDLE = 60e3;   // … et rendues au serveur après ce temps sans recherche
const LANE_RETRY = 2 * 60e3; // connexion refusée (trop de connexions…) : on s'en passe pendant ce temps
const WAIT = 3000;        // on répond au plus tard après ce délai, avec ce qui est déjà trouvé
const SOON = 500;         // … et au plus tôt après celui-ci, s'il y a du nouveau à montrer
const FRESH = 2 * 60e3;   // une recherche terminée sert telle quelle (page suivante, actualisation) pendant ce temps
const ABANDON = 20e3;     // plus personne ne demande la suite : on arrête
const KEPT = 6;           // recherches gardées en mémoire, par compte
const SOLO = 4000;        // un seul dossier, plus petit que cela : la connexion principale suffit
const LIGHT_MAX = 2000;   // par dossier : résultats dont on lit d'avance la date, la taille et les drapeaux
const ENV_MAX = 120;      // … dont on lit aussi les en-têtes, pour les conversations
const RICH_MAX = 25;      // … dont on prépare aussi l'aperçu
const DEEP_MAX = 1500;    // tri par expéditeur ou par objet : il faut les en-têtes de tous les résultats

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Gmail : un message visible dans plusieurs dossiers est montré dans le premier de cet ordre.
const RANK = { inbox: 0, sent: 2, drafts: 3 };
const byRank = (x, y) => (x.all ? 9 : RANK[x.role] ?? 1) - (y.all ? 9 : RANK[y.role] ?? 1) || (x.path < y.path ? -1 : 1);

export class Finder {
  // « open » ouvre une connexion IMAP ; « acc » est le compte (voir lib/imap.js), dont l'index reçoit les résultats.
  constructor(acc, { open, log, mask, JmapError }) {
    Object.assign(this, { acc, open, log, mask, JmapError });
    this.jobs = new Map(); // clé → recherche
    this.lanes = [];       // connexions : { client, busy }
    this.refused = 0;      // dernière connexion refusée
    this.wake = new Set();
  }
  // Faut-il passer par ici ? Plusieurs dossiers, ou un texte à chercher dans un très gros dossier.
  needed(plan) { const [b] = plan.targets; return plan.targets.length > 1 || ((plan.textual || plan.header) && !!b && (!b.counted || b.total > SOLO)); }
  // On s'intéresse encore à cette recherche (appelé dès l'arrivée de la demande, qui peut attendre son tour).
  keep(a) { const j = this.jobs.get(this.key(a)); if (j) j.touched = Date.now(); }
  key(a) { return JSON.stringify([a.filter, (a.sort || []).map((s) => s.property)]); }

  // La recherche demandée, commencée au besoin. Rend la main quand elle est finie, sinon dès qu'il y a du nouveau.
  async find(a, plan) {
    const j = this.start(a, plan);
    const t0 = Date.now();
    this.pump();
    while (j.unfinished()) {
      const spent = Date.now() - t0;
      if (spent >= WAIT || (spent >= SOON && j.found > j.told)) break;
      await sleep(40);
      j.touched = Date.now();
    }
    j.told = j.found;
    return j;
  }
  start(a, plan) {
    const key = this.key(a), now = Date.now();
    let j = this.jobs.get(key);
    if (j) {
      j.plan = plan;
      // Des dossiers ont pu apparaître, ou disparaître.
      if (!j.gmail) for (const b of plan.targets) if (b.total || !b.counted) this.add(j, b);
      for (const f of [...j.folders.values()]) if (!f.all && !plan.targets.some((b) => b.path === f.path)) j.folders.delete(f.path);
      for (const f of j.folders.values()) {
        // Dossier oublié par l'index, ou reconstruit : ses résultats ne tiennent plus.
        if (f.uids && this.acc.index.get(f.path) !== f.ix) Object.assign(f, { uids: null, state: 'new' });
        // Recherche ancienne : on la rafraîchit en silence, en montrant ce qu'on a.
        else if (f.state === 'done' && !j.unfinished() && now - f.at > FRESH) f.state = 'old';
      }
      j.touched = now;
      return j;
    }
    j = { key, plan, at: now, touched: now, found: 0, told: 0, folders: new Map(),
      unfinished() { for (const f of this.folders.values()) if (f.state === 'new' || f.state === 'dirty') return true; return false; } };
    const all = this.acc.isGmail && plan.wide && this.acc.role('all');
    j.gmail = !!all; j.home = new Map(); // Gmail : message → le dossier où on le montre
    if (all) this.add(j, all, true); // Gmail : « Tous les messages » dit d'un coup où sont les résultats
    else {
      const weight = (b) => (b.role === 'inbox' ? 1e12 : b.total); // la boîte de réception, puis les plus gros d'abord
      for (const b of [...plan.targets].sort((x, y) => weight(y) - weight(x))) if (b.total || !b.counted || !plan.wide) this.add(j, b);
    }
    this.jobs.set(key, j);
    // Les recherches que plus personne n'attend laissent la place ; celle qui occupait une connexion est coupée.
    for (const [k, x] of this.jobs) if (x !== j && x.unfinished() && now - x.touched > 5000) { this.jobs.delete(k); this.abort(x); }
    const old = [...this.jobs.values()].sort((x, y) => x.touched - y.touched);
    for (const x of old.slice(0, Math.max(0, old.length - KEPT))) this.jobs.delete(x.key);
    return j;
  }
  add(j, box, all = false) { if (!j.folders.has(box.path)) j.folders.set(box.path, { path: box.path, role: box.role, all, state: 'new', busy: false, uids: null, ix: null, at: 0, error: '' }); }
  abort(j) { for (const l of this.lanes) if (l?.busy === j) { try { l.client?.close(); } catch {} } }
  // Des messages ont bougé dans ces dossiers : leurs résultats sont à revoir.
  touch(paths) {
    const list = new Set(paths);
    if (this.acc.isGmail) { const all = this.acc.role('all'); if (all) list.add(all.path); }
    for (const j of this.jobs.values()) for (const f of j.folders.values()) {
      if (!list.has(f.path)) continue;
      if (f.busy) f.redo = true; else if (f.state !== 'new') f.state = 'dirty';
    }
  }
  close() { this.jobs.clear(); for (const l of this.lanes) { try { l?.client?.close(); } catch {} } for (const w of this.wake) w(); }

  // ----- travail -----
  // Les recherches qu'on attend encore, la plus récente d'abord ; celles qu'on a abandonnées en route sont oubliées.
  live() {
    const now = Date.now();
    for (const [k, j] of this.jobs) if (j.unfinished() && now - j.touched > ABANDON) { this.jobs.delete(k); this.abort(j); }
    return [...this.jobs.values()].filter((j) => now - j.touched <= ABANDON).sort((x, y) => y.touched - x.touched);
  }
  next() {
    const live = this.live();
    for (const want of ['dirty', 'new', 'old']) {
      for (const j of live) for (const f of j.folders.values()) if (f.state === want && !f.busy) return [j, f];
    }
    return null;
  }
  pump() {
    let todo = 0;
    for (const j of this.live()) for (const f of j.folders.values()) if (!f.busy && f.state !== 'done') todo++;
    for (let i = 0; i < LANES && i < todo; i++) if (!this.lanes[i]) { const lane = this.lanes[i] = { client: null, busy: null }; this.work(lane, i === 0).catch(() => {}).finally(() => { try { lane.client?.close(); } catch {} this.lanes[i] = null; }); }
    for (const w of this.wake) w();
  }
  async work(lane, first) {
    for (;;) {
      const task = this.next();
      if (!task) {
        // Rien à faire : la connexion reste ouverte un moment, pour la recherche suivante.
        let woken = false;
        await new Promise((r) => { const tm = setTimeout(done, LANE_IDLE); const me = () => { woken = true; done(); }; const set = this.wake; function done() { clearTimeout(tm); set.delete(me); r(); } set.add(me); tm.unref?.(); });
        if (!woken) return;
        continue;
      }
      const [j, f] = task;
      f.busy = true; lane.busy = j;
      try {
        if (!lane.client?.usable && Date.now() - this.refused > LANE_RETRY) {
          try { lane.client = await this.open(); } catch (e) { this.refused = Date.now(); this.log('debug', 'recherche.connexion', { utilisateur: this.mask(this.acc.user), raison: e.message }); }
        }
        // Pas de connexion en plus (trop de connexions pour ce serveur) : la principale fera le travail, un dossier à
        // la fois, entre deux demandes de la personne.
        if (lane.client?.usable) await this.explore(j, f, lane.client, false);
        else if (first) await this.acc.quietly(async () => this.explore(j, f, null, true));
        else return;
        f.error = ''; f.cut = false;
      } catch (e) {
        // Connexion coupée en pleine recherche : un second essai, sur une neuve.
        if (lane.client && !lane.client.usable && !f.cut && this.jobs.get(j.key) === j) { f.cut = true; continue; }
        // Un dossier illisible (droits, conteneur…) n'empêche pas de chercher dans les autres.
        f.error = e.responseText || e.message || 'erreur';
        this.log('debug', 'recherche.dossier', { utilisateur: this.mask(this.acc.user), raison: f.error });
      } finally {
        f.busy = false; lane.busy = null;
      }
      f.state = f.redo ? 'dirty' : 'done';
      f.redo = false; f.at = Date.now();
    }
  }
  // Cherche dans un dossier, et lit ce qu'il faut pour montrer les résultats.
  async explore(j, f, c, main) {
    const acc = this.acc, { plan } = j;
    // Les connexions du compte doivent rester dans un dossier modifiable : le compte choisit laquelle (voir « conn » dans lib/imap.js).
    const mb = main ? await acc.open(f.path) : await c.mailboxOpen(f.path, { readOnly: true });
    if (main) c = acc.client;
    const gmail = c.capabilities.has('X-GM-EXT-1'), lane = { client: c, at: Date.now(), gmail };
    const hits = await acc.seek(c, this.query(plan, gmail));
    if (!hits) throw new this.JmapError('serverFail', 'recherche refusée par le serveur');
    const ix = acc.hold(f.path, String(mb.uidValidity));
    const uids = [...new Set(hits)].sort((x, y) => y - x);
    const list = uids.map((uid) => acc.stub(ix, uid)), head = list.slice(0, LIGHT_MAX);
    // Dates et drapeaux. Un dossier déjà suivi les connaît ; chez Gmail, il faut aussi l'identifiant commun aux copies
    // d'un même message et, dans « Tous les messages », ses étiquettes.
    if (gmail || list.length > RICH_MAX) await acc.light(ix, head.filter((e) => !e.loaded || ix.partial || (gmail && (!e.gm || f.all))), lane, f.all);
    else await acc.light(ix, ix.partial ? head.filter((e) => e.loaded) : [], lane);
    if (gmail && f.all) this.settle(j, head);
    // En-têtes et aperçus des plus récents. Chez Gmail, un message montré dans un autre dossier y sera décrit : lu ici
    // aussi, il compterait deux fois dans sa conversation.
    const top = (list.some((e) => e.loaded) ? head.filter((e) => e.loaded || list.length <= RICH_MAX).sort((x, y) => (y.date || Infinity) - (x.date || Infinity)) : head)
      .filter((e) => (j.home.get(e.gm) ?? f.path) === f.path).slice(0, plan.deep ? DEEP_MAX : ENV_MAX);
    await acc.ensureEnv(ix, top.slice(0, RICH_MAX), true, lane);
    await acc.ensurePreview(ix, top.slice(0, RICH_MAX), lane);
    await acc.ensureEnv(ix, top.slice(RICH_MAX), false, lane);
    ix.sorted = null;
    Object.assign(f, { uids, ix });
    j.found++;
  }
  // La demande, telle que le serveur la comprend. Ce qu'il ne sait dire qu'en gros (un jour dans son fuseau) est
  // affiné ensuite, sur les résultats.
  query(plan, gmail) {
    const q = { ...plan.search, ...(plan.header && Object.keys(plan.header).length ? { header: plan.header } : {}), ...(plan.listed || {}) };
    for (const k of plan.has) { if (plan.sys[k]) q[plan.sys[k]] = true; else q.keyword = plan.flagOf(k); }
    for (const k of plan.not) { if (plan.sys[k]) q[plan.sys[k]] = false; else q.unKeyword = plan.flagOf(k); }
    if (plan.before != null) q.before = new Date(plan.before + 86400e3);
    if (plan.after != null) q.since = new Date(plan.after - 86400e3);
    if (plan.minSize != null) q.larger = plan.minSize - 1;
    if (plan.maxSize != null) q.smaller = plan.maxSize;
    if (plan.wantAtt && !gmail) q.header = { ...q.header, 'content-type': 'multipart/mixed' };
    const raw = [plan.gmailRaw, plan.wantAtt && gmail ? 'has:attachment' : ''].filter(Boolean).join(' ');
    if (raw) q.gmailRaw = raw;
    return Object.keys(q).length ? q : { all: true };
  }
  // Gmail : d'après leurs étiquettes, où montrer des messages trouvés dans « Tous les messages ».
  settle(j, entries) {
    for (const e of entries) {
      const boxes = this.copies(e, j.plan).sort(byRank);
      for (const b of boxes) this.add(j, b);
      if (boxes.length) j.home.set(e.gm, boxes[0].path); else j.home.delete(e.gm);
    }
    this.pump();
  }
  // Les dossiers (étiquettes) où ce message se trouve aussi, parmi ceux où l'on cherche.
  copies(e, plan) {
    const of = (l) => { const s = l.toLowerCase(); return s === '\\inbox' ? 'inbox' : s === '\\sent' ? 'sent' : s === '\\draft' || s === '\\drafts' ? 'drafts' : null; };
    return [...(e.labels || [])].map((l) => plan.targets.find((b) => (of(l) ? b.role === of(l) : b.path === l))).filter(Boolean);
  }

  // ----- résultats -----
  // Ce qui est connu de la recherche : la liste, et les dossiers dont une partie des résultats n'est pas encore lue.
  gather(j) {
    const { plan } = j, list = [], behind = [], seen = new Set();
    for (const f of [...j.folders.values()].filter((x) => x.uids).sort(byRank)) {
      const unread = [];
      let oldest = Infinity;
      for (const uid of f.uids) {
        const e = f.ix.msgs.get(uid);
        if (!e || e.deleted) continue; // déplacé ou supprimé depuis
        if (!e.loaded) { unread.push(e); continue; }
        if (e.date < oldest) oldest = e.date;
        if (!plan.has.every((k) => e.kw.has(k)) || plan.not.some((k) => e.kw.has(k))) continue;
        if ((plan.before != null && e.date >= plan.before) || (plan.after != null && e.date < plan.after)) continue;
        if ((plan.minSize != null && e.size < plan.minSize) || (plan.maxSize != null && e.size >= plan.maxSize)) continue;
        if (plan.wantAtt && e.struct && !e.struct.hasAttachment) continue;
        if (e.gm) {
          if (seen.has(e.gm)) continue; // même message, déjà trouvé dans un autre dossier
          const home = j.folders.get(j.home.get(e.gm));
          if (home && home.path !== f.path && !home.uids && !home.error) continue; // il va paraître dans cet autre dossier
          seen.add(e.gm);
        }
        list.push(e);
      }
      if (unread.length) behind.push({ f, unread, oldest });
    }
    return { list, behind };
  }
  // La page demandée. Appelée dans la file du compte : ce qui manque encore est lu par la connexion principale.
  async results(a, j, { sort, compare }) {
    const acc = this.acc;
    const folders = [...j.folders.values()], failed = folders.filter((f) => f.error && !f.uids);
    if (folders.length && failed.length === folders.length) throw new this.JmapError('serverUnavailable', 'Recherche impossible : ' + failed[0].error);
    const position = Math.max(0, Number(a.position) || 0), limit = Math.max(1, Math.min(Number(a.limit) || 100, 1000)), end = position + limit;
    const byDate = sort.length === 1 && sort[0].property === 'receivedAt' && sort[0].isAscending === false;
    const collapse = (list) => { if (!a.collapseThreads) return list; const seen = new Set(); return list.filter((e) => { const t = acc.threads.tidOf(e.id); if (seen.has(t)) return false; seen.add(t); return true; }); };
    let list, behind, ready, out;
    for (let turn = 0; ; turn++) {
      ({ list, behind } = this.gather(j));
      list.sort(compare);
      // Des résultats plus anciens restent à lire dans certains dossiers : on ne montre que ce qui ne peut plus
      // changer de place, et on en lit davantage quand la page demandée va au-delà.
      const horizon = byDate && behind.length ? Math.max(...behind.map((b) => b.oldest)) : -Infinity;
      ready = list.filter((e) => e.date >= horizon);
      out = collapse(ready);
      if (!byDate || !behind.length || out.length >= end || turn === 4) break;
      for (const b of behind) if (b.oldest >= horizon) {
        const more = b.unread.slice(0, 1000);
        if (!b.f.all) { await acc.ensureLight(b.f.ix, more); continue; }
        await acc.open(b.f.path);
        await acc.light(b.f.ix, more, { client: acc.client, at: Date.now(), gmail: true }, true);
        this.settle(j, more.filter((e) => e.loaded));
      }
    }
    // Les conversations se forment avec les en-têtes : ceux des résultats affichés, et de ce qui les précède.
    for (let turn = 0; a.collapseThreads && turn < 6; turn++) {
      if (!out.slice(position, end).some((e) => !e.env)) break;
      const lack = ready.filter((e) => !e.env).slice(0, 300);
      for (const ix of new Set(lack.map((e) => e.ix))) await acc.ensureEnv(ix, lack.filter((e) => e.ix === ix));
      out = collapse(ready.filter((e) => e.ix.msgs.has(e.uid)));
    }
    const page = out.slice(position, end).filter((e) => e.ix.msgs.has(e.uid));
    const left = byDate ? list.length - ready.length + behind.reduce((n, b) => n + b.unread.length, 0) : 0;
    const done = folders.filter((f) => f.uids || f.error).length;
    return { ids: page.map((e) => e.id), position, total: out.length + left,
      ...(j.unfinished() ? { searching: { done, total: folders.length } } : failed.length ? { skipped: failed.length } : {}) };
  }
}
