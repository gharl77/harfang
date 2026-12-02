// Chrome sans fenêtre, piloté par son protocole de débogage : sert aux captures de la documentation et aux
// essais de l'interface. Toute erreur JavaScript de la page est notée dans « problems ».
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(path.dirname(new URL(import.meta.url).pathname)));
const CANDIDATES = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium'].filter(Boolean);
export const CHROME = CANDIDATES.find((c) => fs.existsSync(c)) || '';
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const problems = [];

export async function launchChrome(port = 9334) {
  // Sur un poste très chargé (celui de GitHub), Chrome met parfois plus de dix secondes à répondre, ou ne démarre pas
  // du premier coup : on patiente, puis on recommence avec un profil neuf.
  let profile, chrome, ready = false;
  for (let n = 0; n < 3 && !ready; n++) {
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-captures-'));
    chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--no-first-run', ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      '--disable-extensions', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 150 && !ready; i++) {
      try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); ready = true; } catch { await sleep(200); }
    }
    if (!ready) { chrome.kill('SIGKILL'); await sleep(1000); }
  }
  if (!ready) throw new Error('Chrome n’a pas démarré');
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let next = 0, where = '';
  const waiting = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    // Toute exception ou tout « console.error » de la page est une anomalie à corriger.
    if (message.method === 'Runtime.exceptionThrown') problems.push(`${where} : exception — ${message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text}`);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') problems.push(`${where} : console.error — ${message.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (!message.id) return;
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { waiting.set(++next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params })); });
  await send('Page.enable');
  await send('Runtime.enable');
  return {
    engine: 'chrome',
    send,
    at: (label) => { where = label; },
    close: async () => { socket.close(); chrome.kill(); await sleep(1200); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch { /* le système videra son dossier temporaire */ } },
    viewport: (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1.5, mobile }),
    async open(url, wait = 1800) { await send('Page.navigate', { url }); await sleep(wait); },
    async run(expression) {
      const result = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) { problems.push(`${where} : script — ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`); return undefined; }
      return result.result.value;
    },
    async shot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      console.log('  ', path.relative(ROOT, file), `${Math.round(fs.statSync(file).size / 1024)} Ko`);
    },
  };
}
