// Règles côté serveur : expéditeurs bloqués, expéditeurs approuvés, classement automatique.
// Harfang tient un seul script Sieve nommé « harfang », entièrement généré à partir d'une
// petite liste de règles ; cette liste voyage dans le script lui-même (ligne « # harfang: »),
// de sorte que le serveur reste la seule source de vérité.
import { t, confirmDialog } from './ui.js';
import { jmap, has, CAP, upload, blobText } from './jmap.js';

const NAME = 'harfang';
const MARK = '# harfang:';
const state = { loaded: false, loading: null, scriptId: null, other: null, rules: { blocked: [], safe: [], rules: [] } };
let accountId = () => '';
let boxPath = () => null;
let catKeyword = (k) => k;

export const rulesAvailable = () => has(CAP.sieve);
export const rules = () => state.rules;
export function initRules(ctx) { accountId = ctx.accountId; boxPath = ctx.boxPath; catKeyword = ctx.catKeyword || catKeyword; }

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
  if (state.loading && !force) return state.loading;
  state.loading = (async () => {
    const r = await jmap([['SieveScript/get', { accountId: accountId() }, 's']], [CAP.sieve]);
    const mine = r.s.list.find((x) => x.name === NAME);
    state.other = r.s.list.find((x) => x.isActive && x.name !== NAME) || null;
    state.scriptId = mine?.id || null;
    if (mine?.blobId) {
      const line = (await blobText(mine.blobId)).split(/\r?\n/).find((l) => l.startsWith(MARK));
      try { if (line) state.rules = migrate(dec(line.slice(MARK.length))); } catch {}
    }
    state.loaded = true;
    return state.rules;
  })();
  state.loading.catch(() => { state.loading = null; });
  return state.loading;
}

async function save(next) {
  await loadRules();
  if (state.other && !(await confirmDialog(t('Remplacer le script actif ?'),
    t('Un autre script de filtrage (« {0} ») est actif sur le serveur. Harfang activera le sien à la place ; l’autre n’est pas supprimé.', state.other.name), t('Remplacer'), false))) return false;
  const blob = await upload(new Blob([buildScript(next)], { type: 'application/sieve' }));
  const args = { accountId: accountId() };
  if (state.scriptId) { args.update = { [state.scriptId]: { blobId: blob.blobId } }; args.onSuccessActivateScript = state.scriptId; }
  else { args.create = { n: { name: NAME, blobId: blob.blobId } }; args.onSuccessActivateScript = '#n'; }
  const r = await jmap([['SieveScript/set', args, 's']], [CAP.sieve]);
  state.scriptId = state.scriptId || r.s.created?.n?.id;
  state.other = null;
  state.rules = next;
  return true;
}
const copy = () => JSON.parse(JSON.stringify(state.rules));

export const isBlocked = (email) => { const a = norm(email); return state.rules.blocked.some((x) => x === a || (isDomain(x) && a.endsWith(x))); };
export const isSafe = (email) => { const a = norm(email); return state.rules.safe.some((x) => x === a || (isDomain(x) && a.endsWith(x))); };

// kind : 'blocked' | 'safe'. Une adresse ne peut pas être dans les deux listes.
export async function addSender(kind, addr) {
  const a = norm(addr);
  if (!a) return false;
  await loadRules();
  const next = copy();
  next.blocked = next.blocked.filter((x) => x !== a);
  next.safe = next.safe.filter((x) => x !== a);
  next[kind].push(a);
  return save(next);
}
export async function removeSender(kind, addr) {
  await loadRules();
  const next = copy();
  next[kind] = next[kind].filter((x) => x !== norm(addr));
  return save(next);
}
export async function saveRule(rule) {
  await loadRules();
  const next = copy();
  const i = next.rules.findIndex((x) => x.id === rule.id);
  if (i >= 0) next.rules[i] = rule; else next.rules.push(rule);
  return save(next);
}
export async function deleteRule(id) {
  await loadRules();
  const next = copy();
  next.rules = next.rules.filter((x) => x.id !== id);
  return save(next);
}
// Les règles s'appliquent dans l'ordre : dir = -1 pour monter, +1 pour descendre.
export async function shiftRule(id, dir) {
  await loadRules();
  const next = copy();
  const i = next.rules.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= next.rules.length) return false;
  [next.rules[i], next.rules[j]] = [next.rules[j], next.rules[i]];
  return save(next);
}
