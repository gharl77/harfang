// Faux serveur SMTP pour les essais du mode IMAP : chaque message accepté est déposé dans la boîte de
// réception de ses destinataires sur le serveur IMAP d'essai (scripts/dev/dovecot.sh).
import net from 'node:net';
import { ImapFlow } from 'imapflow';

const PORT = Number(process.env.SINK_PORT) || 11025;
const IMAP_PORT = Number(process.env.IMAP_TEST_PORT) || 11143;

async function deliver(rcpt, raw) {
  const c = new ImapFlow({ host: '127.0.0.1', port: IMAP_PORT, secure: false, doSTARTTLS: false, auth: { user: rcpt, pass: 'demo' }, logger: false });
  await c.connect();
  try { await c.append('INBOX', raw); } finally { await c.logout().catch(() => {}); }
}

net.createServer((sock) => {
  let buf = Buffer.alloc(0), data = null, from = '', rcpts = [], authStep = 0;
  const say = (s) => sock.write(s + '\r\n');
  say('220 harfang-essai ESMTP');
  sock.on('error', () => {});
  sock.on('data', async (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (data) {
        const end = buf.indexOf('\r\n.\r\n');
        if (end < 0) return;
        const raw = Buffer.from(buf.subarray(0, end + 2).toString('latin1').replace(/^\.\./gm, '.'), 'latin1');
        buf = buf.subarray(end + 5); data = null;
        try { for (const r of rcpts) await deliver(r, raw); say('250 2.0.0 accepté'); } catch (e) { say('451 4.3.0 ' + e.message); }
        from = ''; rcpts = [];
        continue;
      }
      const nl = buf.indexOf('\r\n');
      if (nl < 0) return;
      const line = buf.subarray(0, nl).toString('utf8'); buf = buf.subarray(nl + 2);
      const cmd = line.toUpperCase();
      if (authStep) { authStep--; say(authStep ? '334 UGFzc3dvcmQ6' : '235 2.7.0 ok'); continue; }
      if (cmd.startsWith('EHLO') || cmd.startsWith('HELO')) say('250-harfang-essai\r\n250-AUTH PLAIN LOGIN\r\n250-8BITMIME\r\n250 SIZE 52428800');
      else if (cmd.startsWith('AUTH PLAIN')) { if (line.length > 11) say('235 2.7.0 ok'); else { authStep = 1; say('334 '); } }
      else if (cmd.startsWith('AUTH LOGIN')) { authStep = 2; say('334 VXNlcm5hbWU6'); }
      else if (cmd.startsWith('MAIL FROM:')) { from = line; say('250 2.1.0 ok'); }
      else if (cmd.startsWith('RCPT TO:')) {
        const a = (/<([^>]+)>/.exec(line) || [])[1] || '';
        if (/refuse/i.test(a)) say('550 5.1.1 destinataire inconnu'); else { rcpts.push(a); say('250 2.1.5 ok'); }
      } else if (cmd === 'DATA') { data = true; say('354 allez-y'); }
      else if (cmd === 'RSET') { from = ''; rcpts = []; say('250 ok'); }
      else if (cmd === 'QUIT') { say('221 au revoir'); sock.end(); return; }
      else say('250 ok');
    }
  });
}).listen(PORT, '127.0.0.1', () => console.log(`faux SMTP sur 127.0.0.1:${PORT}`));
