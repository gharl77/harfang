// Règles côté serveur : expéditeurs bloqués, expéditeurs approuvés, classement automatique.
// Harfang tient un seul script Sieve nommé « harfang », entièrement généré à partir d'une
// petite liste de règles ; cette liste voyage dans le script lui-même (ligne « # harfang: »),
// de sorte que le serveur reste la seule source de vérité.
import { t, confirmDialog } from './ui.js';
import { jmap, has, CAP, upload, blobText } from './jmap.js';

const NAME = 'harfang';
const MARK = '# harfang:';
const state = { loaded: false, loading: null, scriptId: null, other: null, rules: { blocked: [], safe: [], moves: [] } };
let accountId = () => '';
let boxPath = () => null;

export const rulesAvailable = () => has(CAP.sieve);
export const rules = () => state.rules;
export function initRules(ctx) { accountId = ctx.accountId; boxPath = ctx.boxPath; }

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
export function buildScript(r) {
  const out = ['# Harfang — script géré automatiquement. Les changements faits à la main seront écrasés.', MARK + enc(r), 'require ["fileinto"];', ''];
  if (r.safe.length) out.push('# Expéditeurs approuvés', `if ${test(r.safe)} { keep; stop; }`, '');
  const junk = boxPath('junk');
  if (r.blocked.length && junk) out.push('# Expéditeurs bloqués', `if ${test(r.blocked)} { fileinto ${q(junk)}; stop; }`, '');
  for (const m of r.moves) {
    const path = boxPath(m.boxId);
    if (path) out.push(`if ${test([m.from])} { fileinto ${q(path)}; stop; }`);
  }
  return out.join('\r\n') + '\r\n';
}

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
      try { if (line) state.rules = { blocked: [], safe: [], moves: [], ...dec(line.slice(MARK.length)) }; } catch {}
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
export async function addMove(from, boxId) {
  await loadRules();
  const next = copy();
  next.moves = next.moves.filter((m) => m.from !== norm(from));
  next.moves.push({ from: norm(from), boxId });
  return save(next);
}
export async function removeMove(from) {
  await loadRules();
  const next = copy();
  next.moves = next.moves.filter((m) => m.from !== norm(from));
  return save(next);
}
