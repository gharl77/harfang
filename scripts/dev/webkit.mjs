// WebKit, le moteur de Safari, pour les essais de l'interface (NAVIGATEUR=webkit) : le petit programme webkit.swift, construit
// au besoin avec swiftc, piloté comme Chrome (voir chrome.mjs). macOS seulement. Ce que seul le protocole de Chrome sait faire
// (couper le réseau, simuler une clé d'accès, accorder les notifications…) n'y est pas : les essais le sautent, en le disant.
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { problems, sleep } from './chrome.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
// Ce qu'il faut à un programme sans paquet pour charger http://127.0.0.1 : on le lui joint à la construction.
const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>essais.harfang.webkit</string>
<key>CFBundleName</key><string>Harfang WebKit</string>
<key>LSUIElement</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/><key>NSAllowsArbitraryLoads</key><true/></dict>
</dict></plist>
`;

// Construit une fois par version du source ; les suivantes réutilisent le programme.
function build() {
  const src = path.join(HERE, 'webkit.swift');
  const sum = crypto.createHash('sha256').update(fs.readFileSync(src)).update(PLIST).digest('hex').slice(0, 12);
  const dir = path.join(os.tmpdir(), 'harfang-webkit'), bin = path.join(dir, 'webkit-' + sum);
  if (fs.existsSync(bin)) return bin;
  fs.mkdirSync(dir, { recursive: true });
  const plist = path.join(dir, `Info-${sum}.plist`), part = `${bin}.${process.pid}`;
  fs.writeFileSync(plist, PLIST);
  console.log('   WebKit : construction du programme d’essai (swiftc)…');
  execFileSync('swiftc', [src, '-o', part, '-Xlinker', '-sectcreate', '-Xlinker', '__TEXT', '-Xlinker', '__info_plist', '-Xlinker', plist], { stdio: ['ignore', 'ignore', 'inherit'] });
  fs.renameSync(part, bin);
  return bin;
}

export async function launchWebKit() {
  if (process.platform !== 'darwin') throw new Error('WebKit : seulement sur macOS');
  const kid = spawn(build(), [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let next = 0, runs = 0, where = '', buf = '', ready, failed;
  const waiting = new Map();
  const started = new Promise((resolve, reject) => { ready = resolve; failed = reject; });
  kid.on('exit', (code) => {
    failed(new Error(`WebKit s’est arrêté (${code})`));
    for (const w of waiting.values()) w({ error: 'WebKit s’est arrêté' });
    waiting.clear();
  });
  kid.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      let o;
      try { o = JSON.parse(line); } catch { continue; }
      if (o.event === 'pret') ready();
      // Toute exception ou tout « console.error » de la page est une anomalie à corriger, comme avec Chrome (sauf l'avis
      // sans conséquence de ResizeObserver, que Chrome ne rapporte pas).
      else if ((o.event === 'console' && !/ResizeObserver loop/.test(o.text)) || o.event === 'mort') problems.push(`${where} : ${o.text}`);
      else if (!o.event) { const w = waiting.get(o.id); waiting.delete(o.id); w?.(o); }
    }
  });
  const ask = (o) => new Promise((resolve) => { const id = ++next; waiting.set(id, resolve); kid.stdin.write(JSON.stringify({ id, ...o }) + '\n'); });
  const late = setTimeout(() => failed(new Error('WebKit n’a pas démarré')), 30e3);
  await started;
  clearTimeout(late);
  await ask({ op: 'open', url: 'about:blank' });
  // Les quelques demandes du protocole de Chrome qu'on sait rendre ; les autres échouent clairement.
  const send = async (method, params = {}) => {
    if (method === 'Emulation.setTimezoneOverride') {
      // WebKit suit le fuseau du système, qu'on ne change pas d'ici : on vérifie qu'il est le bon.
      const r = await ask({ op: 'run', js: 'return Intl.DateTimeFormat().resolvedOptions().timeZone' });
      if (r.value !== params.timezoneId) throw new Error(`WebKit suit le fuseau horaire du système (${r.value}), pas ${params.timezoneId} : réglez celui du poste`);
      return {};
    }
    if (method === 'Input.dispatchMouseEvent') {
      await ask({ op: 'mouse', type: { mousePressed: 'down', mouseReleased: 'up' }[params.type] || 'move', x: params.x, y: params.y, pressed: !!params.buttons });
      return {};
    }
    if (method === 'Page.captureScreenshot') {
      const file = path.join(os.tmpdir(), `harfang-webkit-${process.pid}.jpg`), r = await ask({ op: 'shot', file });
      if (r.error) throw new Error(r.error);
      const data = fs.readFileSync(file).toString('base64');
      fs.rmSync(file, { force: true });
      return { data };
    }
    throw new Error(`${method} : propre à Chrome, absent de WebKit`);
  };
  return {
    engine: 'webkit',
    send,
    at: (label) => { where = label; },
    close: async () => { try { kid.stdin.write(JSON.stringify({ id: ++next, op: 'quit' }) + '\n'); } catch { /* déjà parti */ } await sleep(300); kid.kill(); },
    viewport: (w, h) => ask({ op: 'size', w, h }),
    async open(url, wait = 1800) { await ask({ op: 'open', url }); await sleep(wait); },
    async run(js) {
      // Chaque script marque la page où il commence (sur la même ligne : les numéros de ligne des erreurs ne bougent pas).
      const mark = `${process.pid}-${++runs}`;
      const r = await ask({ op: 'run', js: `window.__pilote = ${JSON.stringify(mark)}; ${js}` });
      if (r.error) {
        // La page est partie pendant le script (rechargement, autre adresse) : l'appel échoue, comme avec Chrome.
        if (/no longer reachable/i.test(r.error)) throw new Error('La page a changé pendant le script');
        // WebKit peut aussi rendre l'erreur d'un appel réseau du script qu'un rechargement a coupé (« Load failed ») : l'appel
        // échoue dès que le rechargement commence, alors que l'ancienne page reste en place jusqu'à l'arrivée de la nouvelle.
        // Si, dans les secondes qui suivent, la page n'est plus celle où le script a commencé, c'est le même cas ; sinon,
        // l'erreur est bien celle du script, et elle compte.
        for (const t = Date.now(); Date.now() - t < 4000; await sleep(250)) {
          const here = await ask({ op: 'run', js: 'return window.__pilote ?? null' });
          if (here.error || here.value !== mark) throw new Error('La page a changé pendant le script');
        }
        problems.push(`${where} : script — ${r.error}${r.line ? ` (ligne ${r.line})` : ''}`);
        return undefined;
      }
      return r.value === null ? undefined : r.value;
    },
    async shot(file) {
      const r = await ask({ op: 'shot', file });
      if (r.error) throw new Error(r.error);
      console.log('  ', path.relative(path.dirname(path.dirname(HERE)), file), `${Math.round(fs.statSync(file).size / 1024)} Ko`);
    },
  };
}
