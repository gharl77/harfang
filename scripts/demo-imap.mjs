// Démo locale du mode IMAP/SMTP : Harfang branché sur le serveur IMAP d'essai.
// 1) scripts/dev/dovecot.sh   (dans un autre terminal ; Dovecot doit être installé)
// 2) npm run demo:imap        puis http://localhost:8780 — demo@exemple.test / demo
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed } from './dev/seed-imap.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const IMAP = Number(process.env.IMAP_TEST_PORT) || 11143, SINK = 12025;
const up = await new Promise((ok) => { const s = net.connect(IMAP, '127.0.0.1', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });
if (!up) { console.error('Serveur IMAP d’essai absent : lancez d’abord scripts/dev/dovecot.sh'); process.exit(2); }
await seed();
const env = { ...process.env, JMAP_URL: '', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(IMAP), IMAP_SECURITY: 'none', SMTP_PORT: String(SINK), SMTP_SECURITY: 'none', SINK_PORT: String(SINK), IMAP_TEST_PORT: String(IMAP), PORT: process.env.PORT || '8780', DATA_DIR: path.join(root, 'data') };
const kids = [spawn(process.execPath, ['scripts/dev/smtp-sink.mjs'], { cwd: root, env, stdio: 'inherit' }), spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'inherit' })];
const stop = () => { for (const k of kids) k.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
