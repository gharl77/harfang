// Règles côté serveur : expéditeurs bloqués, expéditeurs approuvés, classement automatique.
// Harfang tient un seul script Sieve nommé « harfang », entièrement généré à partir d'une
// petite liste de règles ; cette liste voyage dans le script lui-même (ligne « # harfang: »),
// de sorte que le serveur reste la seule source de vérité.
import { t, confirmDialog } from './ui.js';
import { api, bind, has, CAP, upload, blobText, trace } from './jmap.js';
import { inList } from './ruleset.js';

const NAME = 'harfang';
const MARK = '# harfang:';
// « own » : le serveur de courriel n'a pas de règles ; Harfang les garde et les applique (lib/regles.js).
const blank = () => ({ own: !has(CAP.sieve), rev: 0, loaded: false, loading: null, scriptId: null, other: null, text: '', rules: { blocked: [], safe: [], rules: [], vacation: null } });
let state = blank();
let accountId = () => '';
let boxPath = () => null;
let boxes = () => new Map();
let catKeyword = (k) => k;

export const rulesAvailable = () => has(CAP.sieve) || has(CAP.rules);
export const ownRules = () => !has(CAP.sieve) && has(CAP.rules);
export const rules = () => state.rules;
// Un compte s'ouvre : on repart de zéro. Les règles, les expéditeurs bloqués et approuvés du compte précédent ne
// valent rien ici ; une réponse qui le concerne encore finira dans son ancien état, et nulle part ailleurs.
export function initRules(ctx) { state = blank(); accountId = ctx.accountId; boxes = ctx.boxes; boxPath = (id) => pathIn(boxes())(id); catKeyword = ctx.catKeyword || catKeyword; }

// Nom complet d'un dossier, tel que le serveur l'écrit (le script désigne ainsi les dossiers), d'après une liste de
// dossiers ; accepte un rôle ou un identifiant.
export const pathIn = (list) => (idOrRole) => {
  let b = list.get(idOrRole) || [...list.values()].find((x) => x.role === idOrRole);
  if (!b) return null;
  if (b.role === 'inbox') return 'INBOX';
  if (b.serverPath) return b.serverPath; // serveur IMAP : son propre séparateur de dossiers
  const parts = [];
  for (; b; b = list.get(b.parentId)) parts.unshift(b.name);
  return parts.join('/');
};

const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s))));
const q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const norm = (a) => String(a || '').trim().toLowerCase();
export const isDomain = (a) => a.startsWith('@');

function test(list) {
  const addrs = list.filter((a) => !isDomain(a)), doms = list.filter(isDomain).map((d) => d.slice(1));
  const parts = [];
  if (addrs.length) parts.push(`address :is "from" [${addrs.map(q).join(', ')}]`);
  if (doms.length) parts.push(`address :domain :is "from" [${doms.map(q).join(', ')}]`);
  return parts.length > 1 ? `anyof (${parts.join(', ')})` : parts[0];
}
// Sieve ne confond majuscules et minuscules que pour les lettres sans accent, et une apostrophe s'écrit de deux façons : on donne
// au serveur les formes courantes d'un même texte.
export function forms(v) {
  const out = new Set([v]);
  if (/[^\x00-\x7f]/.test(v)) for (const x of [v.toLowerCase(), v.toUpperCase(), v.toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (m) => m.toUpperCase())]) out.add(x);
  for (const x of [...out]) if (/['’]/.test(x)) { out.add(x.replace(/’/g, "'")); out.add(x.replace(/'/g, '’')); }
  const seen = new Set();
  return [...out].filter((x) => { const k = x.replace(/[A-Z]/g, (c) => c.toLowerCase()); return !seen.has(k) && seen.add(k); });
}
const anyOf = (list) => (list.length > 1 ? `[${list.map(q).join(', ')}]` : q(list[0]));
// Une règle : { id, name, enabled, match: 'all'|'any', conds: [{ field, op, value }], move, read, flag, cat, trash, stop }
//   field : from | to | subject | body        op : contains | notcontains | is
// De et À : le nom affiché comme l'adresse.
const PEOPLE = { from: '"from"', to: '["to", "cc"]' };
function condTest(c) {
  const v = String(c.value).trim(), who = PEOPLE[c.field];
  let t;
  if (who && c.op === 'is') {
    const glob = (x) => x.replace(/[\\*?]/g, '\\$&');
    t = v.startsWith('@') ? `address :domain :is ${who} ${q(v.slice(1))}` : v.includes('@') ? `address :is ${who} ${q(v)}` : `header :matches ${who} ${anyOf(forms(v).flatMap((x) => [glob(x) + ' <*>', `"${glob(x)}" <*>`]))}`;
  } else if (who) t = `header :contains ${who} ${anyOf(forms(v))}`;
  else if (c.field === 'body') t = `body :text :contains ${anyOf(forms(v))}`;
  else t = `header ${c.op === 'is' ? ':is' : ':contains'} "subject" ${anyOf(forms(v))}`;
  return c.op === 'notcontains' ? `not ${t}` : t;
}
// Le script de ces règles. Un message n'a qu'une place : si plusieurs règles le déplacent, la dernière qui s'applique l'emporte
// (« vars » : le serveur sait la retenir ; sinon, la première arrête les suivantes). Un expéditeur approuvé n'est jamais rangé aux
// indésirables ; les règles, elles, valent pour lui comme pour les autres.
const away = (v) => {
  // Le décalage de ce jour-là, dans le fuseau de la personne.
  const zone = (day) => { const m = -new Date(day + 'T12:00:00').getTimezoneOffset(); return `${m < 0 ? '-' : '+'}${String(Math.floor(Math.abs(m) / 60)).padStart(2, '0')}${String(Math.abs(m) % 60).padStart(2, '0')}`; };
  const when = [[v.from, 'ge'], [v.to, 'le']].filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d || '')).map(([d, op]) => `currentdate :zone "${zone(d)}" :value "${op}" "date" "${d}"`);
  const act = `vacation :days 7${v.subject ? ` :subject ${q(v.subject.replace(/[\r\n]+/g, ' '))}` : ''} ${q(v.text.replace(/\r?\n/g, '\r\n'))};`;
  return { need: when.length ? ['vacation', 'date', 'relational'] : ['vacation'], text: when.length ? `if ${when.length > 1 ? `allof (${when.join(', ')})` : when[0]} { ${act} }` : act };
};
export function buildScript(r, path = boxPath, vars = true) {
  const need = new Set(['fileinto']), body = [], junk = path('junk');
  if (r.blocked.length && junk) body.push('# Expéditeurs bloqués', `if ${r.safe.length ? `allof (not ${test(r.safe)}, ${test(r.blocked)})` : test(r.blocked)} { fileinto ${q(junk)}; stop; }`, '');
  if (r.vacation?.on && r.vacation.text?.trim()) { const a = away(r.vacation); a.need.forEach((x) => need.add(x)); body.push('# Réponse d’absence', a.text, ''); }
  const list = r.rules.map((rule) => ({ rule, conds: (rule.conds || []).filter((c) => String(c.value || '').trim()), dest: rule.trash ? path('trash') : rule.move ? path(rule.move) : null })).filter((x) => x.rule.enabled !== false && x.conds.length);
  const LATER = '${harfang}', file = `if not string :is "${LATER}" "" { fileinto "${LATER}"; stop; }`;
  let held = false; // une règle d'avant a pu retenir une destination
  list.forEach(({ rule, conds, dest }, i) => {
    if (conds.some((c) => c.field === 'body')) need.add('body');
    const tests = conds.map(condTest), acts = [], last = i === list.length - 1, stop = rule.stop !== false;
    if (rule.read) acts.push('addflag "\\\\Seen";');
    if (rule.flag) acts.push('addflag "\\\\Flagged";');
    if (rule.cat) acts.push(`addflag ${q(catKeyword(rule.cat))};`);
    if (acts.length) need.add('imap4flags');
    let holds = false;
    if (dest && !stop && !last && vars) { acts.push(`set "harfang" ${q(dest)};`); need.add('variables'); holds = true; }
    else if (dest) acts.push(`fileinto ${q(dest)};`, 'stop;');
    else if (stop) acts.push(...(held ? [file] : []), 'keep;', 'stop;');
    if (acts.length) body.push(`# ${String(rule.name || '').replace(/[\r\n]/g, ' ')}`, `if ${tests.length > 1 ? `${rule.match === 'any' ? 'anyof' : 'allof'} (${tests.join(', ')})` : tests[0]} { ${acts.join(' ')} }`, '');
    held ||= holds;
  });
  if (held) body.push(file, '');
  if (r.safe.length) body.push('# Expéditeurs approuvés', `if ${test(r.safe)} { keep; stop; }`, '');
  return ['# Harfang — script géré automatiquement. Les changements faits à la main seront écrasés.', MARK + enc(r),
    `require [${[...need].map(q).join(', ')}];`, '', ...body].join('\r\n') + '\r\n';
}
// Anciennes règles « déplacer les messages de X » → nouveau format.
function migrate(r) {
  const out = { blocked: r.blocked || [], safe: r.safe || [], rules: r.rules || [], vacation: r.vacation || null };
  for (const m of r.moves || []) out.rules.push({ id: newId(), name: m.from, enabled: true, match: 'all', conds: [{ field: 'from', op: 'is', value: m.from }], move: m.boxId, stop: true });
  return out;
}
export const newId = () => 'r' + Math.random().toString(36).slice(2, 9);

export function loadRules(force = false) {
  if (!rulesAvailable()) return Promise.resolve(state.rules);
  if (force) state.loading = null;
  return load(state, bind(), accountId());
}
function load(st, run, acc) {
  st.loading ||= (async () => {
    if (st.own) {
      const r = await api(run.base + '/rules', { read: true });
      st.rules = migrate(r.rules || {}); st.rev = r.rev; st.loaded = true;
      return st.rules;
    }
    const r = await run([['SieveScript/get', { accountId: acc }, 's']], [CAP.sieve]);
    const mine = r.s.list.find((x) => x.name === NAME);
    st.other = r.s.list.find((x) => x.isActive && x.name !== NAME) || null;
    st.scriptId = mine?.id || null;
    if (mine?.blobId) {
      st.text = await blobText(mine.blobId, run.base);
      const line = st.text.split(/\r?\n/).find((l) => l.startsWith(MARK));
      try { if (line) st.rules = migrate(dec(line.slice(MARK.length))); } catch {}
    }
    st.loaded = true;
    return st.rules;
  })();
  st.loading.catch(() => { st.loading = null; });
  return st.loading;
}
// Une modification à la fois par compte : deux qui se croiseraient se perdraient l'une l'autre.
const turn = (st, fn) => { const p = (st.turn || Promise.resolve()).then(fn, fn); st.turn = p.catch(() => {}); return p; };
// Dépose le script de ces règles. « activate » : en faire le script actif du compte. Un serveur qui n'a pas les variables de Sieve
// reçoit un script qui s'en passe.
async function put(st, run, acc, next, activate, path = boxPath) {
  if (st.own) {
    const r = await api(run.base + '/rules', { method: 'PUT', body: JSON.stringify({ rules: next, rev: st.rev }) });
    st.rules = migrate(r.rules); st.rev = r.rev;
    return;
  }
  let script = buildScript(next, path);
  try { await drop(st, run, acc, script, activate); } catch (e) {
    if (!/variables/i.test(e.message) || !/"variables"/.test(script)) throw e;
    script = buildScript(next, path, false);
    await drop(st, run, acc, script, activate);
  }
  if (activate) st.other = null;
  st.rules = next; st.text = script;
}
async function drop(st, run, acc, script, activate) {
  const blob = await upload(new Blob([script], { type: 'application/sieve' }), run.base);
  const args = { accountId: acc };
  if (st.scriptId) args.update = { [st.scriptId]: { blobId: blob.blobId } };
  else args.create = { n: { name: NAME, blobId: blob.blobId } };
  if (activate) args.onSuccessActivateScript = st.scriptId || '#n';
  const r = await run([['SieveScript/set', args, 's']], [CAP.sieve]);
  st.scriptId = st.scriptId || r.s.created?.n?.id;
}

// Les dossiers où un script range, dans l'ordre.
const destinations = (script) => [...script.matchAll(/(?:fileinto|set "harfang") ("(?:[^"\\]|\\.)*")/g)].map((m) => m[1]).filter((x) => x !== '"${harfang}"');
// Un dossier va être renommé ou supprimé : son nom complet, que le script donne au serveur, change, et celui de ses
// sous-dossiers aussi. À appeler avant (le compte et les anciens noms sont retenus) ; la fonction renvoyée s'appelle
// après, et récrit le script s'il le faut, sans rien demander ni activer. « moved » : anciens identifiants →
// nouveaux, quand le serveur les tire du nom (IMAP). Renvoie les règles restées sans dossier.
export function followFolders() {
  const can = rulesAvailable(), st = state, run = bind(), acc = accountId(), before = pathIn(boxes());
  return (moved = {}) => turn(st, async () => {
    if (!can) return [];
    await load(st, run, acc);
    if (!st.scriptId && !st.own) return [];
    const after = pathIn(new Map((await run([['Mailbox/get', { accountId: acc }, 'm']])).m.list.map((b) => [b.id, b])));
    const next = JSON.parse(JSON.stringify(st.rules));
    for (const r of next.rules) if (moved[r.move]) r.move = moved[r.move];
    if (st.own) {
      if (JSON.stringify(next) !== JSON.stringify(st.rules)) await put(st, run, acc, next, false);
      return next.rules.filter((r) => r.enabled !== false && r.move && !r.trash && !after(r.move));
    }
    if (destinations(buildScript(st.rules, before)).join() !== destinations(buildScript(next, after)).join()) await put(st, run, acc, next, false, after);
    return next.rules.filter((r) => r.enabled !== false && r.move && !r.trash && !after(r.move) && before(r.move));
  });
}
// Un dossier a pu être renommé ailleurs (autre appareil, autre logiciel) : le script doit viser son nom d'aujourd'hui.
export async function alignRules() {
  const st = state, run = bind(), acc = accountId();
  await loadRules();
  return turn(st, async () => {
    if (st !== state || st.own || !st.scriptId || !boxes().size) return;
    // Un script écrit autrement par une version d'avant est récrit : les règles d'aujourd'hui y valent aussi.
    const script = buildScript(st.rules), known = new Set(destinations(st.text));
    if (destinations(script).every((d) => known.has(d)) && (script === st.text || buildScript(st.rules, boxPath, false) === st.text)) return;
    await put(st, run, acc, st.rules, false);
    trace.info('règles : dossiers renommés, script mis à jour');
  });
}

// Modifie les règles du compte ouvert. « change » retouche une copie ; s'il renvoie false, rien n'est enregistré.
function edit(change) {
  const st = state, run = bind(), acc = accountId();
  return turn(st, async () => {
    await load(st, run, acc);
    if (st !== state) return false; // on est passé à un autre compte entre-temps
    const next = JSON.parse(JSON.stringify(st.rules));
    if (change(next) === false) return false;
    if (st.own) {
      // Un autre appareil a pu les modifier : on relit, et l'on recommence une fois.
      try { await put(st, run, acc, next, true); } catch (e) {
        if (e.status !== 409) throw e;
        st.loading = null;
        const again = JSON.parse(JSON.stringify(await load(st, run, acc)));
        if (change(again) === false) return false;
        await put(st, run, acc, again, true);
      }
      return true;
    }
    if (st.other && !(await confirmDialog(t('Remplacer le script actif ?'),
      t('Un autre script de filtrage (« {0} ») est actif sur le serveur. Harfang activera le sien à la place ; l’autre n’est pas supprimé.', st.other.name), t('Remplacer'), false))) return false;
    await put(st, run, acc, next, true);
    return true;
  });
}

export const isBlocked = (email) => inList(state.rules.blocked, email);
export const isSafe = (email) => inList(state.rules.safe, email);
// Y a-t-il quelque chose à appliquer à ce qui arrive ?
export const hasRules = (r = state.rules) => r.blocked.length > 0 || r.safe.length > 0 || !!r.vacation?.on || r.rules.some((x) => x.enabled !== false);
export const saveAway = (a) => edit((next) => { next.vacation = a; });

// kind : 'blocked' | 'safe'. Une adresse ne peut pas être dans les deux listes.
export async function addSender(kind, addr) {
  const a = norm(addr);
  if (!a) return false;
  return edit((next) => {
    next.blocked = next.blocked.filter((x) => x !== a);
    next.safe = next.safe.filter((x) => x !== a);
    next[kind].push(a);
  });
}
export const removeSender = (kind, addr) => edit((next) => { next[kind] = next[kind].filter((x) => x !== norm(addr)); });
export const saveRule = (rule) => edit((next) => {
  const i = next.rules.findIndex((x) => x.id === rule.id);
  if (i >= 0) next.rules[i] = rule; else next.rules.push(rule);
});
export const deleteRule = (id) => edit((next) => { next.rules = next.rules.filter((x) => x.id !== id); });
// Les règles s'appliquent dans l'ordre : dir = -1 pour monter, +1 pour descendre.
export const shiftRule = (id, dir) => edit((next) => {
  const i = next.rules.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= next.rules.length) return false;
  [next.rules[i], next.rules[j]] = [next.rules[j], next.rules[i]];
});
