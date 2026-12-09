// Envoi de notifications Web Push, sans bibliothèque : identification VAPID (RFC 8292) et chiffrement
// du contenu pour le seul appareil destinataire (RFC 8291, « aes128gcm »). Le service de notifications
// du navigateur (Apple, Google, Mozilla) transporte le message sans pouvoir le lire.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

const AGAIN = [20e3, 2 * 60e3, 10 * 60e3]; // nouveaux essais
export function createPusher({ dataDir, contact }) {
  // La paire de clés identifie ce Harfang auprès des services de notifications ; elle est créée une fois.
  const file = path.join(dataDir, 'vapid.json');
  let keys;
  try { keys = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    keys = { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  }
  const pub = Buffer.from(keys.publicKey, 'base64url');
  const signer = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: keys.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) } });
  const tokens = new Map(); // un jeton par service, réutilisé tant qu'il est valable

  function vapid(endpoint) {
    const aud = new URL(endpoint).origin, hit = tokens.get(aud);
    if (hit && hit.exp - Date.now() / 1000 > 3600) return hit.jwt;
    const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
    const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64u(JSON.stringify({ aud, exp, sub: contact }));
    const jwt = head + '.' + b64u(crypto.sign('sha256', Buffer.from(head), { key: signer, dsaEncoding: 'ieee-p1363' }));
    tokens.set(aud, { jwt, exp });
    return jwt;
  }
  function encrypt(sub, payload) {
    const ua = Buffer.from(sub.p256dh, 'base64url'), auth = Buffer.from(sub.auth, 'base64url');
    const eph = crypto.createECDH('prime256v1');
    eph.generateKeys();
    const as = eph.getPublicKey(), salt = crypto.randomBytes(16);
    const ikm = hkdf(auth, eph.computeSecret(ua), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
    const key = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
    const c = crypto.createCipheriv('aes-128-gcm', key, nonce);
    const body = Buffer.concat([c.update(Buffer.concat([payload, Buffer.from([2])])), c.final(), c.getAuthTag()]);
    const head = Buffer.alloc(21);
    salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = as.length;
    return Buffer.concat([head, as, body]);
  }
  // Un service de notifications n'accepte que 4 096 octets, chiffrement compris : le texte est raccourci s'il le faut.
  const fit = (data) => {
    let d = data;
    for (let i = 0; i < 20 && Buffer.byteLength(JSON.stringify(d)) > 3800; i++) d = d.body ? { ...d, body: d.body.length > 40 ? [...d.body].slice(0, Math.floor(d.body.length * 0.7)).join('') + '…' : '' } : { ...d, keep: undefined, title: String(d.title || '').slice(0, 100) };
    return Buffer.from(JSON.stringify(d));
  };
  return {
    publicKey: keys.publicKey,
    // Renvoie « ok », « gone » (abonnement à oublier), « late » (service passagèrement indisponible : on réessaiera) ou « fail ».
    // « still » : l'annonce a-t-elle encore un sens ? « note » : de quoi l'écrire au journal.
    async send(sub, data, { still = () => true, note = () => {}, after = AGAIN } = {}) {
      const attempt = async () => {
        let r;
        try {
          r = await fetch(sub.endpoint, {
            method: 'POST', body: encrypt(sub, fit(data)), signal: AbortSignal.timeout(15000), redirect: 'manual', // (un service de notifications ne renvoie pas ailleurs)
            headers: { Authorization: `vapid t=${vapid(sub.endpoint)}, k=${keys.publicKey}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' },
          });
        } catch (e) { return { out: 'late', why: e.cause?.code || e.name || e.message }; }
        if (r.ok) return { out: 'ok' };
        if (r.status === 404 || r.status === 410) return { out: 'gone' };
        const why = `${r.status} ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)}`.trim(), wait = Number(r.headers.get('retry-after')) * 1000 || 0;
        return { out: r.status === 429 || r.status >= 500 ? 'late' : 'fail', why, wait };
      };
      const first = await attempt();
      if (first.out === 'fail') note('warn', first.why);
      if (first.out !== 'late') return first.out;
      const again = (n, last) => {
        const ms = Math.min(30 * 60e3, Math.max(last.wait || 0, after[n]));
        setTimeout(async () => {
          if (!still()) return;
          const next = await attempt();
          if (next.out === 'ok') return note('info', `envoyée à l’essai ${n + 2}`);
          if (next.out === 'gone') return;
          if (next.out === 'late' && n + 1 < after.length) return again(n + 1, next);
          note('warn', `abandonnée : ${next.why}`);
        }, ms).unref();
      };
      note('info', `refusée pour l’instant : ${first.why}`);
      again(0, first);
      return 'late';
    },
  };
}
