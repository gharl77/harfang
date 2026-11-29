// Démo locale : lance le faux serveur JMAP puis Harfang branché dessus.
// Ouvrez http://localhost:8780 et connectez-vous avec demo@exemple.test / demo.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const env = { ...process.env, MOCK_PORT: '8790', PORT: process.env.PORT || '8780', JMAP_URL: 'http://127.0.0.1:8790', DATA_DIR: path.join(root, 'data') };
const kids = [spawn(process.execPath, ['scripts/mock-jmap.mjs'], { cwd: root, env, stdio: 'inherit' })];
setTimeout(() => kids.push(spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'inherit' })), 300);
const stop = () => { for (const k of kids) k.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
