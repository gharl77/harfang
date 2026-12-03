// Les essais de l'interface, en parts de durée égale pour la CI (plusieurs postes à la fois), ou ceux qui tiennent dans WebKit,
// le moteur de Safari. Une suite qui échoue n'arrête pas les suivantes : on voit tout ce qui ne va pas d'un coup.
// Usage : node scripts/dev/series.mjs 2/4            la deuxième part sur quatre
//         node scripts/dev/series.mjs --safari       dans WebKit (macOS seulement) : npm run test:safari
//         node scripts/dev/series.mjs --safari 1/2   la première moitié de celles-là
//         node scripts/dev/series.mjs                toutes, l'une après l'autre
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
// Les suites sont celles de « npm run test:ui », dans leur ordre.
const ALL = [...JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts['test:ui'].matchAll(/scripts\/(ui-[\w-]+)\.mjs/g)].map((m) => m[1]);
// Leur durée chez GitHub, en minutes (décembre 2026), pour faire des parts égales ; une suite nouvelle compte pour une minute.
const MINUTES = { 'ui-gardefous': 5.6, 'ui-reseau': 3.3, 'ui-gestes': 2.4, 'ui-horsligne': 1.5, 'ui-lecture': 1, 'ui-agenda': 1, 'ui-comptes': 0.9,
  'ui-test': 0.8, 'ui-images': 0.8, 'ui-outils': 0.7, 'ui-cles': 0.6, 'ui-entretien': 0.6, 'ui-contenu': 0.45, 'ui-courrier': 0.5, 'ui-acces': 0.5, 'ui-reglages': 0.5 };
// Celles qui se jouent dans WebKit ; leurs contrôles propres à Chrome y sont sautés, en le disant. Le réseau (ui-reseau) et les clés
// d'accès (ui-cles) n'y sont pas : leurs parcours reposent sur ce que seul Chrome sait imiter (réseau coupé, appareil simulé).
const SAFARI = ['ui-test', 'ui-gardefous', 'ui-contenu', 'ui-gestes', 'ui-lecture', 'ui-agenda', 'ui-outils', 'ui-comptes', 'ui-horsligne', 'ui-images',
  'ui-entretien', 'ui-courrier', 'ui-acces', 'ui-reglages'];

const args = process.argv.slice(2), safari = args.includes('--safari'), part = args.find((a) => /^\d+\/\d+$/.test(a));
if (args.some((a) => a !== '--safari' && a !== part)) { console.error('Usage : node scripts/dev/series.mjs [--safari] [2/4]'); process.exit(2); }
let list = safari ? ALL.filter((s) => SAFARI.includes(s)) : ALL;
const env = safari ? { NAVIGATEUR: 'webkit' } : {};
if (part) {
  // La plus longue d'abord, chaque fois dans la part la moins chargée.
  const [n, total] = part.split('/').map(Number), parts = Array.from({ length: total }, () => ({ minutes: 0, list: [] }));
  if (n < 1 || n > total) { console.error(`Part ${part} : de 1/${total} à ${total}/${total}`); process.exit(2); }
  for (const s of [...list].sort((a, b) => (MINUTES[b] ?? 1) - (MINUTES[a] ?? 1) || a.localeCompare(b))) {
    const p = parts.reduce((m, x) => (x.minutes < m.minutes ? x : m));
    p.minutes += MINUTES[s] ?? 1;
    p.list.push(s);
  }
  list = list.filter((s) => parts[n - 1].list.includes(s));
  console.log(`Part ${part}${safari ? ' (WebKit)' : ''} : ${list.join(', ')}`);
}

const ci = !!process.env.GITHUB_ACTIONS, failed = [];
for (const s of list) {
  const t0 = Date.now();
  console.log(ci ? `::group::${s}` : `▸ ${s}`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', s + '.mjs')], { stdio: 'inherit', env: { ...process.env, ...env } });
  const took = Math.round((Date.now() - t0) / 1000);
  if (ci) console.log('::endgroup::');
  if (r.status === 0) console.log(`  ${s} : réussi en ${took} s`);
  else { failed.push(s); console.log(ci ? `::error::${s} : échec (en ${took} s)` : `  ${s} : ÉCHEC en ${took} s`); }
}
if (failed.length) { console.error(`Suites en échec : ${failed.join(', ')}`); process.exit(1); }
console.log(`${list.length} suites réussies`);
