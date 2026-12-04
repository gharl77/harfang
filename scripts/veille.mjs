// Veille des failles : les bibliothèques de Harfang (npm audit), le système de son image (paquets Alpine) et Node.js.
// On cherche ce qui demande d'agir : une faille connue dans une bibliothèque, un correctif de sécurité publié depuis la
// construction de l'image. Le rapport va dans le résumé de l'exécution ; avec TICKET=1, dans un ticket « veille », un seul,
// ouvert quand il y a à faire, tenu à jour chaque semaine, fermé quand il n'y a plus rien.
// Usage (voir .github/workflows/veille.yml) : node scripts/veille.mjs
//   IMAGE=ghcr.io/gharl77/harfang:latest   l'image à examiner (il faut docker) ; sans IMAGE, les bibliothèques seulement
//   TICKET=1                                ouvrir, tenir à jour ou fermer le ticket (il faut gh et GH_TOKEN)
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const BIG = { maxBuffer: 32 << 20 };

// ---------- npm audit ----------
// Les avis eux-mêmes (pas les paquets qui ne font que les apporter), un par adresse.
export function auditFindings(json) {
  const seen = new Set(), out = [];
  for (const p of Object.values(json?.vulnerabilities || {})) {
    for (const a of p.via || []) {
      if (typeof a !== 'object' || seen.has(a.url || a.title)) continue;
      seen.add(a.url || a.title);
      const fix = p.fixAvailable === true ? 'npm audit fix' : p.fixAvailable?.name ? `${p.fixAvailable.name} ${p.fixAvailable.version}` : '';
      out.push({ name: a.name || p.name, severity: a.severity || p.severity, title: a.title || '', url: a.url || '', range: a.range || '', fix, through: p.effects || [] });
    }
  }
  return out;
}

// ---------- paquets Alpine ----------
// « nom-1.2.3-r4 » : le nom, puis la version (les noms peuvent contenir des chiffres et des tirets).
const nameVer = (s) => { const m = /^(.+)-(\d[^\s-]*-r\d+)$/.exec(s); return m && { name: m[1], ver: m[2] }; };
// Ce qui a une mise à jour, d'après « apk list -u » (ou, à défaut, « apk version -l '<' »).
export function apkUpdates(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    let m = /^(\S+)\s+\S+\s+\{([^}]+)\}.*\[upgradable from: (\S+)\]/.exec(line);
    if (m) { const now = nameVer(m[1]), was = nameVer(m[3]); if (now && was) out.push({ name: was.name, origin: m[2], from: was.ver, to: now.ver }); continue; }
    m = /^(\S+)\s+<\s+(\S+)\s*$/.exec(line);
    if (m) { const was = nameVer(m[1]); if (was) out.push({ name: was.name, origin: was.name, from: was.ver, to: m[2] }); }
  }
  return out;
}
// Comparer deux versions Alpine (1.2.3a_rc1-r4) : chiffres, lettre, suffixes (_alpha … _rc < rien < _p), puis -rN.
const SUF = ['alpha', 'beta', 'pre', 'rc', '', 'cvs', 'svn', 'git', 'hg', 'p'];
export function apkCmp(a, b) {
  const parse = (v) => {
    const [, base, rel] = /^(.*?)(?:-r(\d+))?$/.exec(String(v));
    const [main, ...sufs] = base.split('_'), parts = [];
    for (const p of main.split('.')) { const m = /^(\d+)([a-z]?)$/.exec(p); if (m) { parts.push(+m[1]); parts.push(m[2] ? m[2].charCodeAt(0) : 0); } else parts.push(0, 0); }
    const tail = sufs.map((s) => { const m = /^([a-z]*)(\d*)$/.exec(s) || ['', '', '']; return [SUF.indexOf(m[1]) < 0 ? 4 : SUF.indexOf(m[1]), +(m[2] || 0)]; });
    return { parts, tail, rel: +(rel || 0) };
  };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < Math.max(x.parts.length, y.parts.length); i++) { const d = (x.parts[i] ?? -1) - (y.parts[i] ?? -1); if (d) return Math.sign(d); }
  for (let i = 0; i < Math.max(x.tail.length, y.tail.length); i++) {
    const p = x.tail[i] || [4, 0], q = y.tail[i] || [4, 0];
    if (p[0] !== q[0]) return Math.sign(p[0] - q[0]);
    if (p[1] !== q[1]) return Math.sign(p[1] - q[1]);
  }
  return Math.sign(x.rel - y.rel);
}
// Les failles que chaque mise à jour corrige, d'après la base de sécurité d'Alpine (secdb, par paquet source).
export function secFixes(updates, dbs) {
  const fixes = new Map();
  for (const db of dbs) for (const { pkg } of db?.packages || []) fixes.set(pkg.name, { ...(fixes.get(pkg.name) || {}), ...(pkg.secfixes || {}) });
  return updates.map((u) => {
    const f = fixes.get(u.origin) || fixes.get(u.name) || {};
    const ids = Object.entries(f).filter(([v]) => v !== '0' && apkCmp(u.from, v) < 0 && apkCmp(v, u.to) <= 0).flatMap(([, list]) => list).map((x) => String(x).split(/\s/)[0]);
    return { ...u, cves: [...new Set(ids)].sort() };
  });
}

// ---------- Node.js ----------
const semver = (v) => String(v).replace(/^v/, '').split('.').map((n) => +n || 0);
const semCmp = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return Math.sign(x[i] - y[i]); return 0; };
// Une version plus récente de la même lignée corrige-t-elle des failles ? (index.json de nodejs.org marque « security »)
export function nodeFix(current, index) {
  const major = semver(current)[0], newer = (index || []).filter((r) => semver(r.version)[0] === major && semCmp(r.version, current) > 0).sort((a, b) => semCmp(a.version, b.version));
  const fixed = newer.find((r) => r.security);
  return fixed ? { current, fixed: fixed.version, date: fixed.date, latest: newer.at(-1).version } : null;
}

// ---------- rapport ----------
const LEVEL = { critical: 'critique · critical', high: 'élevée · high', moderate: 'moyenne · moderate', low: 'faible · low', info: 'info' };
const cveLink = (id) => (/^CVE-/.test(id) ? `[${id}](https://nvd.nist.gov/vuln/detail/${id})` : id);
export function report({ audit = [], image = null, node = null, when = new Date(), runUrl = '' }) {
  const todo = audit.length + (image?.updates || []).filter((u) => u.cves.length).length + (node ? 1 : 0);
  const key = crypto.createHash('sha256').update(JSON.stringify([audit.map((a) => a.url), (image?.updates || []).filter((u) => u.cves.length).map((u) => [u.name, u.to]), node?.fixed])).digest('hex').slice(0, 16);
  const day = new Intl.DateTimeFormat('fr-CA', { dateStyle: 'long', timeZone: 'UTC' }).format(when);
  const lines = [`<!-- veille: ${key} -->`, `**${todo ? 'Correctifs à prendre · Fixes to take' : 'Rien à signaler · Nothing to report'}** — ${day}${runUrl ? ` · [exécution · run](${runUrl})` : ''}`, ''];
  lines.push('### Bibliothèques · Libraries (`npm audit --omit=dev`)');
  if (!audit.length) lines.push('Aucune faille connue. · No known vulnerability.');
  for (const a of audit) lines.push(`- **${a.name}** ${a.range ? `\`${a.range}\` ` : ''}(${LEVEL[a.severity] || a.severity}) : ${a.title}${a.url ? ` — ${a.url}` : ''}${a.through.length ? ` ; via ${a.through.join(', ')}` : ''}${a.fix ? ` ; correctif · fix : \`${a.fix}\`` : ''}`);
  if (image) {
    lines.push('', `### Système de l'image · Image system (\`${image.name}\`, Alpine ${image.alpine}${image.created ? `, construite le · built ${image.created.slice(0, 10)}` : ''})`);
    const sec = image.updates.filter((u) => u.cves.length), other = image.updates.filter((u) => !u.cves.length);
    if (!sec.length) lines.push('Aucun correctif de sécurité en attente. · No pending security fix.');
    for (const u of sec) lines.push(`- **${u.name}** ${u.from} → ${u.to}${u.origin !== u.name ? ` (${u.origin})` : ''} : ${u.cves.map(cveLink).join(', ')}`);
    if (other.length) lines.push(`- Autres mises à jour · Other updates : ${other.map((u) => `${u.name} ${u.from} → ${u.to}`).join(', ')}`);
    lines.push('', '### Node.js', node ? `- ${node.current} dans l'image · in the image ; **${node.fixed}** (${node.date}) corrige des failles · fixes vulnerabilities ; la plus récente · latest : ${node.latest}` : `${image.node} : aucune version de sécurité plus récente. · no newer security release.`);
  }
  if (todo) {
    lines.push('', '### Que faire · What to do',
      '- Bibliothèques : `npm audit fix`, les essais, puis une nouvelle version. · Libraries: `npm audit fix`, the tests, then a new version.',
      '- Image : relancer « Image Docker » sur `main` (Actions → Image Docker → Run workflow) reconstruit l’image avec les derniers paquets Alpine et la dernière image de Node.js ; puis mettre à jour les conteneurs. · Image: re-run “Image Docker” on `main` to rebuild it with the latest Alpine packages and Node.js image, then update the containers.');
  }
  return { todo, key, text: lines.join('\n') + '\n' };
}

// ---------- ce qu'on va chercher ----------
async function npmAudit() {
  try { return JSON.parse((await run('npm', ['audit', '--omit=dev', '--json'], BIG)).stdout); }
  catch (e) { if (e.stdout) return JSON.parse(e.stdout); throw e; } // npm répond 1 quand il trouve quelque chose
}
async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'harfang-veille' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${url} : ${r.status}`);
  return r.json();
}
async function examine(name) {
  await run('docker', ['pull', '-q', name], BIG);
  const created = (await run('docker', ['image', 'inspect', '--format', '{{.Created}}', name])).stdout.trim();
  // L'image tourne sous l'utilisateur « node » : apk a besoin de root pour lire l'index à jour. Rien n'en sort : --rm.
  const script = 'cat /etc/alpine-release; echo @@; node --version; echo @@; apk update -q >/dev/null 2>&1; apk list -u 2>/dev/null; echo @@; apk version -l "<" 2>/dev/null';
  const [alpine, node, list, older] = (await run('docker', ['run', '--rm', '--user', 'root', '--entrypoint', 'sh', name, '-c', script], BIG)).stdout.split('@@').map((x) => x.trim());
  const branch = 'v' + alpine.split('.').slice(0, 2).join('.');
  const dbs = await Promise.all(['main', 'community'].map((repo) => getJson(`https://secdb.alpinelinux.org/${branch}/${repo}.json`).catch(() => null)));
  if (!dbs.some(Boolean)) throw new Error(`base de sécurité d'Alpine ${branch} injoignable`);
  const updates = apkUpdates(list).length ? apkUpdates(list) : apkUpdates(older);
  return { name, created, alpine, node, updates: secFixes(updates, dbs) };
}

// ---------- le ticket ----------
const gh = async (...args) => (await run('gh', args, BIG)).stdout;
async function ticket({ todo, key, text }) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'veille-')), 'rapport.md');
  fs.writeFileSync(file, text);
  await gh('label', 'create', 'veille', '--color', 'B60205', '--description', 'Veille des failles (scripts/veille.mjs)', '--force');
  const open = JSON.parse(await gh('issue', 'list', '--label', 'veille', '--state', 'open', '--json', 'number,body', '--limit', '5'))[0];
  if (!todo) {
    if (open) { await gh('issue', 'close', String(open.number), '--comment', 'Plus rien à signaler cette semaine. · Nothing left to report this week.'); console.log(`ticket #${open.number} fermé`); }
    return;
  }
  if (!open) { console.log(await gh('issue', 'create', '--title', 'Veille des failles : correctifs à prendre · Security watch: fixes to take', '--label', 'veille', '--body-file', file)); return; }
  const before = /<!-- veille: (\w+) -->/.exec(open.body || '')?.[1];
  await gh('issue', 'edit', String(open.number), '--body-file', file);
  // Une retouche ne prévient personne ; un commentaire, si : seulement quand il y a du nouveau.
  if (before !== key) await gh('issue', 'comment', String(open.number), '--body', 'Du nouveau cette semaine : voir la description. · Something new this week: see the description.');
  console.log(`ticket #${open.number} tenu à jour${before !== key ? ' (du nouveau)' : ''}`);
}

async function main() {
  const audit = auditFindings(await npmAudit());
  let image = null, node = null;
  if (process.env.IMAGE) {
    image = await examine(process.env.IMAGE);
    node = nodeFix(image.node, await getJson('https://nodejs.org/dist/index.json'));
  }
  const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : '';
  const out = report({ audit, image, node, runUrl });
  console.log(out.text);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.text);
  if (process.env.TICKET === '1') await ticket(out);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
