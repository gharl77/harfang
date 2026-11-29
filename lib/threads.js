import crypto from 'node:crypto';

const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');

// Conversations : on relie les messages par leurs en-têtes Message-ID, In-Reply-To et References.
export class Threads {
  constructor() { this.parent = new Map(); this.comp = new Map(); this.mails = new Map(); this.keyOf = new Map(); this.tids = new Map(); }
  node(k) { if (!this.parent.has(k)) { this.parent.set(k, k); this.comp.set(k, new Set([k])); } return k; }
  find(k) { let r = k; while (this.parent.get(r) !== r) r = this.parent.get(r); while (this.parent.get(k) !== r) { const n = this.parent.get(k); this.parent.set(k, r); k = n; } return r; }
  union(a, b) {
    let ra = this.find(this.node(a)), rb = this.find(this.node(b));
    if (ra === rb) return;
    if (this.comp.get(ra).size < this.comp.get(rb).size) [ra, rb] = [rb, ra];
    for (const k of this.comp.get(rb)) this.comp.get(ra).add(k);
    this.comp.delete(rb); this.parent.set(rb, ra);
  }
  link(emailId, env) {
    if (this.keyOf.has(emailId)) return;
    const key = this.node(env.messageId[0] ? 'm:' + env.messageId[0] : 'x:' + emailId);
    for (const r of [...env.refs, ...env.inReplyTo]) this.union(key, 'm:' + r);
    if (!this.mails.has(key)) this.mails.set(key, new Set());
    this.mails.get(key).add(emailId); this.keyOf.set(emailId, key);
  }
  unlink(emailId) { const k = this.keyOf.get(emailId); if (!k) return; this.mails.get(k)?.delete(emailId); this.keyOf.delete(emailId); }
  tidOf(emailId) {
    const key = this.keyOf.get(emailId);
    if (!key) return 'S' + emailId;
    const root = this.find(key), tid = 'T' + sha(root).slice(0, 24);
    this.tids.set(tid, root);
    return tid;
  }
  emailsOf(tid) {
    if (tid.startsWith('S')) return [tid.slice(1)];
    const k = this.tids.get(tid);
    if (!k) return null;
    const out = [];
    for (const key of this.comp.get(this.find(k)) || []) for (const id of this.mails.get(key) || []) out.push(id);
    return out;
  }
}
