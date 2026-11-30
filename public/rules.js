// Règles côté serveur : expéditeurs bloqués, expéditeurs approuvés, classement automatique.
// Harfang tient un seul script Sieve nommé « harfang », entièrement généré à partir d'une
// petite liste de règles ; cette liste voyage dans le script lui-même (ligne « # harfang: »),
// de sorte que le serveur reste la seule source de vérité.
import { t, confirmDialog } from './ui.js';
import { bind, has, CAP, upload, blobText } from './jmap.js';

const NAME = 'harfang';
const MARK = '# harfang:';
const blank = () => ({ loaded: false, loading: null, scriptId: null, other: null, rules: { blocked: [], safe: [], rules: [] } });
let state = blank();
let accountId = () => '';
let boxPath = () => null;
let catKeyword = (k) => k;

export const rulesAvailable = () => has(CAP.sieve);
export const rules = () => state.rules;
// Un compte s'ouvre : on repart de zéro. Les règles, les expéditeurs bloqués et approuvés du compte précédent ne
// valent rien ici ; une réponse qui le concerne encore finira dans son ancien état, et nulle part ailleurs.
export function initRules(ctx) { state = blank(); accountId = ctx.accountId; boxPath = ctx.boxPath; catKeyword = ctx.catKeyword || catKeyword; }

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
// Une règle : { id, name, enabled, match: 'all'|'any', conds: [{ field, op, value }], move, read, flag, cat, trash, stop }
//   field : from | to | subject | body        op : contains | notcontains | is
function condTest(c) {
  const v = q(c.value);
  const how = c.op === 'is' ? ':is' : ':contains';
  let t;
  if (c.field === 'from') t = `address ${how} "from" ${v}`;
  else if (c.field === 'to') t = `address ${how} ["to", "cc"] ${v}`;
  else if (c.field === 'body') t = `body :text :contains ${v}`;
  else t = `header ${how} "subject" ${v}`;
  return c.op === 'notcontains' ? `not ${t}` : t;
}
export function buildScript(r) {
  const need = new Set(['fileinto']);
  const body = [];
  if (r.safe.length) body.push('# Expéditeurs approuvés', `if ${test(r.safe)} { keep; stop; }`, '');
  const junk = boxPath('junk');
  if (r.blocked.length && junk) body.push('# Expéditeurs bloqués', `if ${test(r.blocked)} { fileinto ${q(junk)}; stop; }`, '');
  for (const rule of r.rules) {
    const conds = (rule.conds || []).filter((c) => String(c.value || '').trim());
    if (rule.enabled === false || !conds.length) continue;
    if (conds.some((c) => c.field === 'body')) need.add('body');
    const tests = conds.map(condTest);
    const acts = [];
    if (rule.read) acts.push('addflag "\\\\Seen";');
    if (rule.flag) acts.push('addflag "\\\\Flagged";');
    if (rule.cat) acts.push(`addflag ${q(catKeyword(rule.cat))};`);
    if (acts.length) need.add('imap4flags');
    const dest = rule.trash ? boxPath('trash') : rule.move ? boxPath(rule.move) : null;
    acts.push(dest ? `fileinto ${q(dest)};` : 'keep;');
    if (rule.stop !== false) acts.push('stop;');
    body.push(`# ${String(rule.name || '').replace(/[\r\n]/g, ' ')}`,
      `if ${tests.length > 1 ? `${rule.match === 'any' ? 'anyof' : 'allof'} (${tests.join(', ')})` : tests[0]} { ${acts.join(' ')} }`, '');
  }
  return ['# Harfang — script géré automatiquement. Les changements faits à la main seront écrasés.', MARK + enc(r),
    `require [${[...need].map(q).join(', ')}];`, '', ...body].join('\r\n') + '\r\n';
}
// Anciennes règles « déplacer les messages de X » → nouveau format.
function migrate(r) {
  const out = { blocked: r.blocked || [], safe: r.safe || [], rules: r.rules || [] };
  for (const m of r.moves || []) out.rules.push({ id: newId(), name: m.from, enabled: true, match: 'all', conds: [{ field: 'from', op: 'is', value: m.from }], move: m.boxId, stop: true });
  return out;
}
export const newId = () => 'r' + Math.random().toString(36).slice(2, 9);

export function loadRules(force = false) {
  if (!rulesAvailable()) return Promise.resolve(state.rules);
  const st = state, run = bind(), acc = accountId();
  if (st.loading && !force) return st.loading;
  st.loading = (async () => {
    const r = await run([['SieveScript/get', { accountId: acc }, 's']], [CAP.sieve]);
    const mine = r.s.list.find((x) => x.name === NAME);
    st.other = r.s.list.find((x) => x.isActive && x.name !== NAME) || null;
    st.scriptId = mine?.id || null;
    if (mine?.blobId) {
      const line = (await blobText(mine.blobId, run.base)).split(/\r?\n/).find((l) => l.startsWith(MARK));
      try { if (line) st.rules = migrate(dec(line.slice(MARK.length))); } catch {}
    }
    st.loaded = true;
    return st.rules;
  })();
  st.loading.catch(() => { st.loading = null; });
  return st.loading;
}

// Modifie les règles du compte ouvert. « change » retouche une copie ; s'il renvoie false, rien n'est enregistré.
async function edit(change) {
  const st = state, run = bind(), acc = accountId();
  await loadRules();
  if (st !== state) return false; // on est passé à un autre compte entre-temps
  const next = JSON.parse(JSON.stringify(st.rules));
  if (change(next) === false) return false;
  const script = buildScript(next);
  if (st.other && !(await confirmDialog(t('Remplacer le script actif ?'),
    t('Un autre script de filtrage (« {0} ») est actif sur le serveur. Harfang activera le sien à la place ; l’autre n’est pas supprimé.', st.other.name), t('Remplacer'), false))) return false;
  const blob = await upload(new Blob([script], { type: 'application/sieve' }), run.base);
  const args = { accountId: acc };
  if (st.scriptId) { args.update = { [st.scriptId]: { blobId: blob.blobId } }; args.onSuccessActivateScript = st.scriptId; }
  else { args.create = { n: { name: NAME, blobId: blob.blobId } }; args.onSuccessActivateScript = '#n'; }
  const r = await run([['SieveScript/set', args, 's']], [CAP.sieve]);
  st.scriptId = st.scriptId || r.s.created?.n?.id;
  st.other = null;
  st.rules = next;
  return true;
}

export const isBlocked = (email) => { const a = norm(email); return state.rules.blocked.some((x) => x === a || (isDomain(x) && a.endsWith(x))); };
export const isSafe = (email) => { const a = norm(email); return state.rules.safe.some((x) => x === a || (isDomain(x) && a.endsWith(x))); };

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
