// Ce que partagent les essais de l'interface : serveurs à lancer, navigateur, petits outils dans la page, décompte.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, problems, sleep, CHROME } from './chrome.mjs';
import { launchWebKit } from './webkit.mjs';

export const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export { problems, sleep };
// Chrome d'ordinaire ; NAVIGATEUR=webkit joue les mêmes parcours dans le moteur de Safari (macOS seulement).
export const ENGINE = process.env.NAVIGATEUR === 'webkit' ? 'webkit' : 'chrome';

// Petits outils disponibles dans la page pour chaque étape.
export const HELP = `
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // La condition peut être asynchrone (une demande au serveur) : on attend sa réponse avant de juger.
  const until = async (fn, ms = 7000) => { const t = Date.now(); for (;;) { let v; try { v = await fn(); } catch { v = null; } if (v) return v; if (Date.now() - t > ms) return null; await wait(60); } };
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const byText = (sel, text, r = document) => $$(sel, r).find((e) => e.textContent.includes(text));
  const type = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const key = (k, o = {}) => (document.activeElement && document.activeElement !== document.body ? document.activeElement : document).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  const toasts = () => $$('.toast').map((t) => t.textContent).join(' | ');
  const clearToasts = () => $$('.toast').forEach((t) => t.remove());
  const item = (text) => until(() => $$('.menu button, .menu [role=menuitem]').find((x) => x.textContent.includes(text)), 2500);
  const dlg = () => $$('dialog[open]').pop();
  const rows = () => $$('.rows .row:not(.skel)').length;
  const row = (text) => byText('.rows .row', text);
  const closeAll = async () => { $$('dialog[open]').forEach((d) => d.close()); $$('.menu').forEach((m) => m.remove()); await wait(150); };
  const api = (p, body, method = 'POST') => fetch(p, { method, headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).then((r) => r.json());
`;
// (La semaine commence le dimanche : sinon, cela tiendrait au poste qui fait l'essai. Les nouveautés sont vues : l'avis
// « Du nouveau dans Harfang » ne paraît pas au milieu d'un essai ; ui-reglages l'éprouve à part.)
export const PREFS = `localStorage.setItem('harfang.prefs', JSON.stringify({ lang: 'fr', theme: 'dark', look: 'bd', weekStart: '0', newsSeen: '9999.12.1' }));`;

export async function pilot(port) {
  if (ENGINE === 'chrome' && !CHROME) { console.error('Chrome introuvable : indiquez son chemin dans la variable CHROME.'); process.exit(2); }
  const kids = [];
  const start = (file, env) => { const k = spawn(process.execPath, [path.join(ROOT, file)], { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] }); kids.push(k); return k; };
  const up = async (p) => { for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${p}/`)).status) return; } catch {} await sleep(100); } };
  const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), name));
  process.on('exit', () => kids.forEach((k) => k.kill()));
  let passed = 0, failed = 0, skipped = 0;
  const ok = (cond, label, extra = '') => { if (cond) { passed++; if (process.env.VERBOSE) console.log('  ok  ' + label); } else { failed++; console.error('ÉCHEC ' + label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };
  // Un contrôle que seul Chrome permet (réseau coupé, clé d'accès simulée…) : sauté dans WebKit, et compté comme tel.
  const chromeOnly = (label, n = 1) => { if (ENGINE === 'chrome') return true; skipped += n; if (process.env.VERBOSE) console.log('  --  ' + label + ' (propre à Chrome)'); return false; };
  const browser = ENGINE === 'webkit' ? await launchWebKit() : await launchChrome(port);
  // Un poste lent se comporte autrement : UI_SLOW=6 ralentit le processeur six fois, comme chez GitHub.
  if (ENGINE === 'chrome' && Number(process.env.UI_SLOW) > 1) await browser.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.UI_SLOW) });
  // La dernière étape lancée : une suite qui s'arrête en route dit où (utile quand cela n'arrive que dans la CI).
  let last = '';
  const step = async (label, body, help = HELP) => { last = label; browser.at(label); return browser.run(help + body); };
  // Pour une action qui recharge la page : on la déclenche, puis on laisse la nouvelle page s'installer.
  const stepThenReload = async (label, body, ms = 2500, help = HELP) => { last = label; browser.at(label); await browser.run(help + body).catch(() => {}); await sleep(ms); };
  const crash = (e) => { failed++; console.error(`ERREUR après ${passed + failed - 1} contrôles${last ? `, à l'étape « ${last} » ou juste après` : ''} :`, e); };
  const finish = async () => {
    ok(problems.length === 0, 'aucune erreur JavaScript pendant le parcours', problems.slice(0, 6).join('\n'));
    await browser.close();
    console.log(`${passed} réussis, ${failed} échoués${skipped ? `, ${skipped} sautés (propres à Chrome)` : ''}${ENGINE === 'webkit' ? ' — WebKit' : ''}`);
    kids.forEach((k) => k.kill());
    process.exit(failed ? 1 : 0);
  };
  return { browser, start, up, tmp, ok, chromeOnly, step, stepThenReload, crash, finish };
}
