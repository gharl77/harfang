// Client ManageSieve (RFC 5804) minimal : lister, lire, déposer et activer un script de filtrage sur un
// serveur de courriel classique (Dovecot, Cyrus…). Chaque opération ouvre une courte connexion.
import net from 'node:net';
import tls from 'node:tls';

// Un nom ne contient jamais de fin de ligne : elle terminerait la commande, et la suite en serait une autre.
const quote = (s) => { if (/[\r\n\0]/.test(String(s))) throw new Error('Nom de script invalide'); return '"' + String(s).replace(/[\\"]/g, '\\$&') + '"'; };

export async function sieveSession({ host, port = 4190, security = 'starttls', user, pass, tlsOptions }, fn) {
  let sock = await new Promise((resolve, reject) => {
    const s = net.connect({ host, port, timeout: 10000 }, () => resolve(s));
    s.once('error', reject); s.once('timeout', () => { s.destroy(); reject(new Error('délai dépassé')); });
  });
  let buf = Buffer.alloc(0), waiter = null, failed = null;
  const feed = (c) => { buf = Buffer.concat([buf, c]); waiter?.(); };
  const fail = (e) => { failed = e || new Error('connexion fermée'); waiter?.(); };
  const wire = (s) => { s.on('data', feed); s.on('error', fail); s.on('close', () => fail()); };
  wire(sock);
  // Lit une réponse complète : des lignes de valeurs (chaînes entre guillemets ou littéraux {n}), puis OK/NO/BYE.
  async function read() {
    for (;;) {
      const rows = [];
      let pos = 0, done = null;
      scan: while (pos < buf.length) {
        const row = [];
        for (;;) {
          while (buf[pos] === 32) pos++;
          if (pos >= buf.length) break scan;
          if (buf[pos] === 13 || buf[pos] === 10) { pos += buf[pos] === 13 ? 2 : 1; break; }
          if (buf[pos] === 34) {
            let end = pos + 1, out = '';
            while (end < buf.length && buf[end] !== 34) { if (buf[end] === 92) end++; out += String.fromCharCode(buf[end]); end++; }
            if (end >= buf.length) break scan;
            row.push(Buffer.from(out, 'latin1').toString('utf8')); pos = end + 1;
          } else if (buf[pos] === 123) {
            const close = buf.indexOf(125, pos), nl = buf.indexOf(10, pos);
            if (close < 0 || nl < 0) break scan;
            const n = parseInt(buf.subarray(pos + 1, close).toString(), 10);
            if (buf.length < nl + 1 + n) break scan;
            row.push(buf.subarray(nl + 1, nl + 1 + n).toString('utf8')); pos = nl + 1 + n;
          } else {
            let end = pos;
            while (end < buf.length && buf[end] !== 32 && buf[end] !== 13 && buf[end] !== 10) end++;
            if (end >= buf.length) break scan;
            row.push({ atom: buf.subarray(pos, end).toString() }); pos = end;
          }
        }
        const head = row[0]?.atom?.toUpperCase();
        if (head === 'OK' || head === 'NO' || head === 'BYE') { done = { status: head, text: row.filter((x) => typeof x === 'string').pop() || '', rows }; break; }
        rows.push(row);
      }
      if (done) { buf = buf.subarray(pos); return done; }
      if (failed) throw failed;
      await new Promise((r) => { waiter = r; });
      waiter = null;
    }
  }
  const cmd = async (line, literal) => {
    sock.write(literal == null ? line + '\r\n' : Buffer.concat([Buffer.from(`${line} {${Buffer.byteLength(literal)}+}\r\n`), Buffer.from(literal), Buffer.from('\r\n')]));
    const r = await read();
    if (r.status !== 'OK') { const e = new Error(r.text || 'refusé par le serveur'); e.sieve = r.status; throw e; }
    return r;
  };
  try {
    const hello = await read();
    const caps = new Set(hello.rows.map((r) => String(r[0]).toUpperCase()));
    // Le mot de passe ne part que chiffré, à moins qu'on ait dit le contraire : un service qui n'annonce pas STARTTLS, ou
    // dont quelqu'un efface l'annonce en chemin, ne le reçoit pas.
    if (security !== 'none') {
      if (security !== 'tls' && !caps.has('STARTTLS')) throw Object.assign(new Error('pas de connexion chiffrée'), { clear: true });
      await cmd('STARTTLS');
      sock.removeAllListeners('data');
      sock = await new Promise((resolve, reject) => { const t = tls.connect({ socket: sock, servername: host, ...tlsOptions }, () => resolve(t)); t.once('error', reject); });
      buf = Buffer.alloc(0); wire(sock);
      await read(); // le serveur réannonce ses capacités
    }
    const auth = await cmd(`AUTHENTICATE "PLAIN" ${quote(Buffer.from(`\0${user}\0${pass}`, 'utf8').toString('base64'))}`).catch((e) => { e.authFailed = true; throw e; });
    void auth;
    return await fn({
      list: async () => (await cmd('LISTSCRIPTS')).rows.map((r) => ({ name: r[0], active: r.some((x) => x?.atom?.toUpperCase() === 'ACTIVE') })),
      get: async (name) => (await cmd(`GETSCRIPT ${quote(name)}`)).rows[0]?.[0] ?? '',
      put: (name, text) => cmd(`PUTSCRIPT ${quote(name)}`, text),
      activate: (name) => cmd(`SETACTIVE ${quote(name)}`),
    });
  } finally {
    try { sock.write('LOGOUT\r\n'); } catch {}
    sock.destroy();
  }
}
