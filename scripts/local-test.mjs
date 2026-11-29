// Essais du mode comptes locaux : compte administrateur, personnes, comptes de courriel chiffrés.
// Le compte JMAP s'appuie sur le faux serveur ; le compte IMAP est essayé si le Dovecot d'essai tourne.
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 18797, MOCK = 18798, IMAP = Number(process.env.IMAP_TEST_PORT) || 11143, BASE = `http://127.0.0.1:${PORT}`;
const reachable = (port) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-local-'));
const kids = [];
const start = (file, env) => { const k = spawn(process.execPath, [path.join(ROOT, file)], { env: { ...process.env, ...env }, stdio: ['ignore', process.env.VERBOSE ? 'inherit' : 'ignore', 'inherit'] }); kids.push(k); return k; };
const stop = () => kids.forEach((k) => k.kill());
process.on('exit', stop);
start('scripts/mock-jmap.mjs', { MOCK_PORT: String(MOCK) });
start('server.js', { PORT: String(PORT), DATA_DIR: data, JMAP_URL: '', IMAP_HOST: '', LOG_LEVEL: 'error' });
for (let i = 0; i < 60 && !(await reachable(PORT) && await reachable(MOCK)); i++) await new Promise((r) => setTimeout(r, 100));
const withImap = await reachable(IMAP);
if (withImap) await (await import('./dev/seed-imap.mjs')).seed();

let failed = 0, passed = 0;
const ok = (cond, label, extra = '') => { if (cond) { passed++; if (process.env.VERBOSE) console.log('  ok  ' + label); } else { failed++; console.error('ÉCHEC ' + label, extra); } };
const client = () => {
  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(BASE + p, { method, headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return [r.status, await r.json().catch(() => null)];
  };
  call.raw = (p) => fetch(BASE + p, { headers: { 'X-Harfang': '1', Cookie: cookie } });
  return call;
};

try {
  const admin = client(), anna = client(), nobody = client();
  let [st, r] = await admin('GET', '/api/about');
  ok(r.mode === 'local' && r.setup === true, 'premier lancement : installation proposée', JSON.stringify(r));
  [st] = await admin('POST', '/api/setup', { username: 'dave', password: 'court' });
  ok(st === 400, 'mot de passe trop court refusé', st);
  [st] = await admin('POST', '/api/setup', { username: 'dave', display: 'Dave', password: 'un-bon-mot-de-passe' });
  ok(st === 200, 'compte administrateur créé', st);
  [st] = await nobody('POST', '/api/setup', { username: 'intrus', password: 'un-autre-mot-de-passe' });
  ok(st === 409, 'une seconde installation est refusée', st);
  [st, r] = await admin('GET', '/api/session');
  ok(r.user.role === 'admin' && r.accounts.length === 0, 'session administrateur', JSON.stringify(r));
  ok((await nobody('GET', '/api/session'))[0] === 401, 'sans connexion : refusé');
  ok((await nobody('POST', '/api/login', { username: 'dave', password: 'mauvais-mot-de-passe' }))[0] === 401, 'mauvais mot de passe Harfang refusé');

  // Comptes de courriel
  [st, r] = await admin('POST', '/api/accounts', { kind: 'jmap', title: 'Maison', color: 'gold', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'mauvais' });
  ok(st === 422, 'compte de courriel aux identifiants refusés : non enregistré', st);
  [st, r] = await admin('POST', '/api/accounts', { kind: 'jmap', title: 'Maison', color: 'gold', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'demo' });
  const jm = r?.account;
  ok(st === 201 && jm.title === 'Maison' && jm.color === 'gold' && !('config' in jm) && !JSON.stringify(r).includes('demo"') , 'compte JMAP ajouté, avec titre et pastille', JSON.stringify(r));
  [st, r] = await admin('GET', `/api/a/${jm.id}/session`);
  ok(st === 200 && r.accountId === 'a1', 'session du compte JMAP', JSON.stringify(r));
  [st, r] = await admin('POST', `/api/a/${jm.id}/jmap`, { using: [], methodCalls: [['Mailbox/get', { accountId: 'a1' }, 'm']] });
  ok(st === 200 && r.methodResponses[0][1].list.length > 3, 'courriel lu par le compte JMAP');
  let im = null;
  if (withImap) {
    [st, r] = await admin('POST', '/api/accounts', { kind: 'imap', title: 'Perso', color: 'coral', imapHost: '127.0.0.1', imapPort: IMAP, imapSecurity: 'none', smtpPort: 11025, smtpSecurity: 'none', username: 'demo@exemple.test', password: 'demo', name: 'Camille Démo' });
    im = r?.account;
    ok(st === 201 && im.kind === 'imap', 'compte IMAP ajouté', JSON.stringify(r));
    [st, r] = await admin('POST', `/api/a/${im.id}/jmap`, { methodCalls: [['Mailbox/get', {}, 'm'], ['Identity/get', {}, 'i']] });
    ok(st === 200 && r.methodResponses[0][1].list.some((b) => b.role === 'inbox') && r.methodResponses[1][1].list[0].name === 'Camille Démo', 'courriel lu par le compte IMAP, nom d’envoi repris', JSON.stringify(r).slice(0, 200));
  } else console.log('  (Dovecot d’essai absent : compte IMAP non essayé)');
  [st, r] = await admin('PATCH', `/api/accounts/${jm.id}`, { title: 'Stalwart maison', color: 'teal' });
  ok(st === 200 && r.account.title === 'Stalwart maison' && r.account.color === 'teal', 'titre et pastille modifiés');
  [st, r] = await admin('GET', '/api/session');
  ok(r.accounts.length === (withImap ? 2 : 1), 'liste des comptes');

  // La base ne contient aucun mot de passe en clair
  const raw = Buffer.concat(fs.readdirSync(data).filter((f) => f.startsWith('harfang.db')).map((f) => fs.readFileSync(path.join(data, f)))).toString('latin1');
  ok(raw.includes('Stalwart maison') && !raw.includes('un-bon-mot-de-passe') && !/"password"|"secret":"demo"/.test(raw) && !raw.includes('ZGVtb0BleGVtcGxlLnRlc3Q6ZGVtbw'), 'aucun mot de passe en clair dans la base');

  // Personnes et droits
  [st, r] = await admin('POST', '/api/admin/users', { username: 'anna', display: 'Anna', password: 'mot-de-passe-anna' });
  const annaId = r?.user?.id;
  ok(st === 201 && r.user.role === 'user', 'personne créée par l’administrateur');
  ok((await admin('POST', '/api/admin/users', { username: 'ANNA', password: 'mot-de-passe-anna' }))[0] === 409, 'nom déjà pris refusé');
  ok((await anna('POST', '/api/login', { username: 'anna', password: 'mot-de-passe-anna' }))[0] === 200, 'connexion de la nouvelle personne');
  ok((await anna('GET', '/api/admin/users'))[0] === 403, 'administration réservée à l’administrateur');
  ok((await anna('GET', `/api/a/${jm.id}/session`))[0] === 404 && (await anna('DELETE', `/api/accounts/${jm.id}`))[0] === 404, 'les comptes de courriel d’autrui sont invisibles');
  [st, r] = await anna('POST', '/api/accounts', { kind: 'jmap', title: 'Le mien', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'demo' });
  const hers = r?.account;
  ok(st === 201, 'chacun ajoute ses propres comptes');
  [st] = await anna('POST', '/api/me/password', { current: 'mot-de-passe-anna', next: 'nouveau-mot-de-passe' });
  ok(st === 200 && (await anna('GET', `/api/a/${hers.id}/session`))[0] === 200, 'changement de mot de passe : les comptes restent lisibles');
  ok((await nobody('POST', '/api/login', { username: 'anna', password: 'mot-de-passe-anna' }))[0] === 401, 'l’ancien mot de passe ne vaut plus');

  // Serveurs permis : la liste s'applique aux autres personnes, pas à l'administrateur
  [st, r] = await admin('PUT', '/api/admin/settings', { servers: 'list', allowed: ['https://Mail.Example.com/jmap', 'pas un nom'] });
  ok(st === 200 && r.allowed.join() === 'mail.example.com', 'liste des serveurs permis nettoyée', JSON.stringify(r));
  ok((await anna('POST', '/api/accounts', { kind: 'jmap', title: 'Autre', url: `http://127.0.0.1:${MOCK}`, username: 'demo@exemple.test', password: 'demo' }))[0] === 403, 'serveur hors liste refusé aux autres personnes');
  ok((await anna('PUT', '/api/admin/settings', { servers: 'any' }))[0] === 403, 'ce réglage est réservé à l’administrateur');
  await admin('PUT', '/api/admin/settings', { servers: 'any', allowed: [] });
  // Réglages propres à chaque compte de courriel
  await anna('PUT', `/api/a/${hers.id}/prefs`, { signatures: { x: 'Anna' } });
  ok((await anna('GET', `/api/a/${hers.id}/prefs`))[1].prefs.signatures.x === 'Anna' && (await anna('GET', '/api/prefs'))[1].prefs === null, 'signatures gardées par compte de courriel');

  // Réinitialisation par l'administrateur : session fermée, mots de passe de courriel à ressaisir
  [st] = await admin('PATCH', `/api/admin/users/${annaId}`, { password: 'reinitialise-par-admin' });
  ok(st === 200 && (await anna('GET', '/api/session'))[0] === 401, 'réinitialisation : la session ouverte est fermée');
  await anna('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' });
  [st, r] = await anna('GET', '/api/session');
  ok(r.accounts[0].needsPassword === true && (await anna('GET', `/api/a/${hers.id}/session`))[0] === 409, 'réinitialisation : mot de passe de courriel à ressaisir');
  [st, r] = await anna('PATCH', `/api/accounts/${hers.id}`, { password: 'demo' });
  ok(st === 200 && r.account.needsPassword === false && (await anna('GET', `/api/a/${hers.id}/session`))[0] === 200, 'mot de passe de courriel ressaisi');

  // Validation en deux étapes
  const crypto = await import('node:crypto');
  const unb32 = (t) => { let bits = ''; for (const ch of t) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); };
  const codeFor = (secret, shift = 0) => { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + shift)); const mac = crypto.createHmac('sha1', unb32(secret)).update(m).digest(), o = mac[19] & 15; return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
  [st, r] = await anna('POST', '/api/me/totp', { action: 'start' });
  const secret = r.secret;
  ok(st === 200 && /^[A-Z2-7]{32}$/.test(secret) && r.uri.startsWith('otpauth://totp/Harfang:anna'), 'deux étapes : secret proposé', JSON.stringify(r));
  ok((await anna('POST', '/api/me/totp', { action: 'confirm', code: '000000' }))[0] === 422, 'deux étapes : mauvais code refusé');
  [st, r] = await anna('POST', '/api/me/totp', { action: 'confirm', code: codeFor(secret) });
  const recovery = r.recovery;
  ok(st === 200 && recovery.length === 8, 'deux étapes : activée, codes de secours remis');
  const again = client();
  [st, r] = await again('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' });
  ok(st === 401 && r.totp === true, 'deux étapes : le mot de passe seul ne suffit plus', JSON.stringify(r));
  ok((await again('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin', code: '123456' }))[0] === 401, 'deux étapes : faux code refusé');
  ok((await again('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin', code: codeFor(secret, 1) }))[0] === 200, 'deux étapes : connexion avec le code');
  ok((await client()('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin', code: recovery[0] }))[0] === 200 && (await client()('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin', code: recovery[0] }))[0] === 401, 'code de secours : utilisable une seule fois');
  [st] = await admin('PATCH', `/api/admin/users/${annaId}`, { totp: false });
  ok(st === 200 && (await client()('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' }))[0] === 200, 'l’administrateur peut retirer les deux étapes');

  // Invitation par lien
  [st, r] = await admin('POST', '/api/admin/invites', { role: 'user', note: 'pour Léo' });
  const token = r.path.split('=')[1];
  ok(st === 201 && (await admin('GET', '/api/admin/invites'))[1].invites.length === 1, 'invitation créée');
  const leo = client();
  ok((await leo('GET', `/api/invite/${token}`))[0] === 200 && (await leo('GET', '/api/invite/' + 'x'.repeat(32)))[0] === 404, 'invitation reconnue, fausse invitation refusée');
  [st] = await leo('POST', `/api/invite/${token}`, { username: 'leo', display: 'Léo', password: 'mot-de-passe-leo' });
  ok(st === 200 && (await leo('GET', '/api/session'))[1].user.name === 'leo' && (await client()('GET', `/api/invite/${token}`))[0] === 404, 'invitation acceptée, puis consommée');

  // Journal des connexions et sauvegarde
  [st, r] = await admin('GET', '/api/admin/logins');
  ok(st === 200 && r.logins.some((l) => l.name === 'anna' && !l.ok) && r.logins.some((l) => l.name === 'leo' && l.ok), 'journal des connexions', JSON.stringify(r.logins.slice(0, 2)));
  const bk = await admin.raw('/api/admin/backup');
  const copy = Buffer.from(await bk.arrayBuffer());
  ok(bk.status === 200 && copy.subarray(0, 15).toString() === 'SQLite format 3' && !copy.toString('latin1').includes('mot-de-passe-leo'), 'sauvegarde : une base complète, sans mot de passe lisible');
  [st] = await anna('GET', '/api/admin/backup');
  ok(st === 403, 'sauvegarde réservée à l’administrateur');

  // Désactivation, garde-fous, suppression
  [st] = await admin('PATCH', `/api/admin/users/${annaId}`, { disabled: true });
  ok(st === 200 && (await anna('GET', '/api/session'))[0] === 401 && (await anna('POST', '/api/login', { username: 'anna', password: 'reinitialise-par-admin' }))[0] === 401, 'personne désactivée : plus d’accès');
  [st, r] = await admin('GET', '/api/session');
  ok((await admin('PATCH', `/api/admin/users/${r.user.id}`, { role: 'user' }))[0] === 409 && (await admin('DELETE', `/api/admin/users/${r.user.id}`))[0] === 409, 'le dernier administrateur ne peut pas se retirer');
  ok((await admin('DELETE', `/api/admin/users/${annaId}`))[0] === 200 && (await admin('GET', '/api/admin/users'))[1].users.length === 2, 'personne supprimée, ses comptes avec elle');
  ok((await admin('DELETE', `/api/accounts/${jm.id}`))[0] === 200 && (await admin('GET', `/api/a/${jm.id}/session`))[0] === 404, 'compte de courriel retiré');
} catch (e) { failed++; console.error('ERREUR', e); }
console.log(`${passed} réussis, ${failed} échoués`);
stop();
process.exit(failed ? 1 : 0);
