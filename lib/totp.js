import crypto from 'node:crypto';

// Validation en deux étapes : codes à 6 chiffres qui changent toutes les 30 secondes (RFC 6238).
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const base32 = (buf) => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
function totpAt(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', secret).update(msg).digest(), o = mac[19] & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const usedCodes = new Map(); // un code accepté ne peut pas resservir pendant sa fenêtre
export function totpOk(uid, secret, code) {
  const c = String(code || '').replace(/\s/g, ''), now = Math.floor(Date.now() / 30000);
  if (!/^\d{6}$/.test(c) || usedCodes.get(uid + c) >= now - 1) return false;
  for (const d of [0, -1, 1]) if (crypto.timingSafeEqual(Buffer.from(totpAt(secret, now + d)), Buffer.from(c))) { usedCodes.set(uid + c, now + d); if (usedCodes.size > 5000) usedCodes.clear(); return true; }
  return false;
}
