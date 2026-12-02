// Un appareil à clés d'accès imité, pour les essais du serveur : il crée des clés, signe ce qu'on lui demande et refait le secret
// « PRF » de chacune, comme Face ID ou Touch ID le feraient. Ce qu'il rend a la forme de ce que la page envoie à Harfang.
import crypto from 'node:crypto';

const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
const b64 = (b) => Buffer.from(b).toString('base64url');

// « alg » : -7 (ES256), -8 (Ed25519) ou -257 (RS256). « prf » : 'create' (secret dès la création), 'get' (à la signature
// suivante seulement) ou '' (aucun). « uv » : l'appareil a-t-il vérifié la personne ? « counter » : tient-il un compteur ?
export function fakeDevice({ alg = -7, prf = 'create', uv = true, counter = false } = {}) {
  const creds = new Map();
  const pair = () => (alg === -8 ? crypto.generateKeyPairSync('ed25519') : alg === -257 ? crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }) : crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }));
  const data = (rpId, flags, count, more = Buffer.alloc(0)) => { const c = Buffer.alloc(4); c.writeUInt32BE(count); return Buffer.concat([sha256(rpId), Buffer.from([flags]), c, more]); };
  const secretOf = (cred, salt) => b64(crypto.createHmac('sha256', cred.secret).update(Buffer.concat([Buffer.from('WebAuthn PRF\0'), Buffer.from(salt, 'base64url')])).digest());
  const flags = () => 0x01 | (uv ? 0x04 : 0);
  return {
    creds,
    // navigator.credentials.create, d'après ce que Harfang demande (« o » : la réponse de /api/cles/creer).
    create(o, origin) {
      const { publicKey, privateKey } = pair(), id = crypto.randomBytes(16), cred = { key: privateKey, rpId: o.rp.id, user: o.user.id, count: counter ? 1 : 0, secret: crypto.randomBytes(32) };
      creds.set(b64(id), cred);
      const len = Buffer.alloc(2);
      len.writeUInt16BE(id.length);
      const client = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: o.challenge, origin, crossOrigin: false }));
      return { id: b64(id), clientDataJSON: b64(client), authenticatorData: b64(data(o.rp.id, flags() | 0x40, cred.count, Buffer.concat([Buffer.alloc(16), len, id, Buffer.from([0xa0])]))),
        publicKey: b64(publicKey.export({ type: 'spki', format: 'der' })), publicKeyAlgorithm: alg, prf: prf === 'create' ? secretOf(cred, o.salt) : '', label: 'Appareil d’essai' };
    },
    // navigator.credentials.get : une signature du défi par la clé « id ». « still » : le compteur ne monte pas (une copie).
    get(challenge, origin, id, { salt = '', still = false } = {}) {
      const cred = creds.get(id);
      if (cred.count && !still) cred.count++;
      const client = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin, crossOrigin: false })), auth = data(cred.rpId, flags(), cred.count);
      const what = Buffer.concat([auth, sha256(client)]);
      return { id, clientDataJSON: b64(client), authenticatorData: b64(auth), signature: b64(alg === -8 ? crypto.sign(null, what, cred.key) : crypto.sign('sha256', what, cred.key)),
        userHandle: cred.user, prf: prf && salt ? secretOf(cred, salt) : '' };
    },
  };
}
