// Répondre sans réseau : les mêmes demandes JMAP que la page fait au serveur, servies par ce que l'appareil garde (voir reserve.js). Ce qui
// modifie est fait ici, et noté pour l'être là-bas. Rien ici ne dépend du navigateur, sauf l'horloge.
const low = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const people = (l) => (l || []).map((a) => `${a?.name || ''} ${a?.email || ''}`).join(' ');
const bodyText = (e) => Object.values(e.bodyValues || {}).map((v) => v?.value || '').join(' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
// Un message répond-il à ce filtre ? « null » : on ne saurait le dire.
export function fits(e, f) {
  if (!f) return true;
  if (f.operator) {
    const all = (f.conditions || []).map((c) => fits(e, c));
    if (all.includes(null)) return null;
    return f.operator === 'OR' ? all.some(Boolean) : f.operator === 'NOT' ? !all.some(Boolean) : all.every(Boolean);
  }
  const has = (text, q) => low(q).split(/\s+/).filter(Boolean).every((w) => text.includes(w.replace(/^"|"$/g, '')));
  for (const [k, v] of Object.entries(f)) {
    if (v == null) continue;
    let ok;
    if (k === 'inMailbox') ok = !!e.mailboxIds?.[v];
    else if (k === 'inMailboxOtherThan') ok = Object.keys(e.mailboxIds || {}).some((id) => !v.includes(id));
    else if (k === 'hasKeyword') ok = !!e.keywords?.[v];
    else if (k === 'notKeyword') ok = !e.keywords?.[v];
    else if (k === 'before') ok = e.receivedAt < v;
    else if (k === 'after') ok = e.receivedAt >= v;
    else if (k === 'hasAttachment') ok = !!e.hasAttachment === !!v;
    else if (k === 'header' && /^list-(?:id|unsubscribe)$/i.test(v[0] || '') && !v[1]) {
      // Une liste de diffusion : su seulement si le message gardé a ses en-têtes.
      const got = /id$/i.test(v[0]) ? e['header:List-Id:asText'] : e['header:List-Unsubscribe:asURLs'];
      if (got === undefined) return null;
      ok = Array.isArray(got) ? got.length > 0 : !!got;
    }
    else if (k === 'from') ok = has(low(people(e.from)), v);
    else if (k === 'to') ok = has(low(people([...(e.to || []), ...(e.cc || [])])), v);
    else if (k === 'subject') ok = has(low(e.subject), v);
    else if (k === 'body') ok = has(low(bodyText(e)), v);
    else if (k === 'text') ok = has(low([people(e.from), people(e.to), people(e.cc), e.subject, bodyText(e)].join(' ')), v);
    else return null;
    if (!ok) return false;
  }
  return true;
}
const KEYS = { receivedAt: (e) => e.receivedAt || '', sentAt: (e) => e.sentAt || e.receivedAt || '', size: (e) => e.size || 0, from: (e) => low(e.from?.[0]?.name || e.from?.[0]?.email), subject: (e) => low(String(e.subject || '').replace(/^(?:(?:re|ré|rép|tr|fw|fwd)\s*:\s*)+/i, '')) };
function ordered(list, sort) {
  const by = (sort?.length ? sort : [{ property: 'receivedAt', isAscending: false }]).map((s) => [KEYS[s.property], s.isAscending === false ? -1 : 1]);
  if (by.some(([k]) => !k)) return null;
  return [...list].sort((a, b) => { for (const [k, way] of by) { const x = k(a), y = k(b); if (x < y) return -way; if (x > y) return way; } return a.id < b.id ? -1 : 1; });
}
// Une copie que la page peut retoucher sans toucher à la réserve.
const copy = (e) => ({ ...e, keywords: { ...e.keywords }, mailboxIds: { ...e.mailboxIds }, ...(e.bodyValues ? { bodyValues: Object.fromEntries(Object.entries(e.bodyValues).map(([k, v]) => [k, { ...v }])) } : {}), ...(e.htmlBody ? { htmlBody: e.htmlBody.map((p) => ({ ...p })) } : {}), ...(e.textBody ? { textBody: e.textBody.map((p) => ({ ...p })) } : {}), ...(e.attachments ? { attachments: e.attachments.map((p) => ({ ...p })) } : {}) });
// Ce que devient un message, une retouche faite.
export function retouched(e, patch) {
  const out = { ...e, keywords: { ...e.keywords }, mailboxIds: { ...e.mailboxIds } };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'keywords' || k === 'mailboxIds') out[k] = { ...v };
    else if (k.startsWith('keywords/') || k.startsWith('mailboxIds/')) { const [p, ...rest] = k.split('/'), w = rest.join('/'); if (v) out[p][w] = true; else delete out[p][w]; } else return null;
  }
  return out;
}
// Deux retouches de suite du même message n'en font qu'une.
export function joined(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (k === 'keywords' || k === 'mailboxIds') for (const x of Object.keys(out)) if (x.startsWith(k + '/')) delete out[x];
    const whole = k.split('/')[0];
    if (k !== whole && out[whole]) { out[whole] = { ...out[whole] }; const w = k.slice(whole.length + 1); if (v) out[whole][w] = true; else delete out[whole][w]; } else out[k] = v;
  }
  return out;
}
// Le nombre de messages, et de non lus, d'un dossier suit.
function count(boxes, before, after) {
  for (const b of boxes) {
    const was = before ? !!before.mailboxIds[b.id] : false, is = after ? !!after.mailboxIds[b.id] : false, dim = (e, on) => (on && e && !e.keywords.$seen && !e.keywords.$draft ? 1 : 0);
    if (b.totalEmails != null) b.totalEmails = Math.max(0, b.totalEmails + (is ? 1 : 0) - (was ? 1 : 0));
    if (b.unreadEmails != null) b.unreadEmails = Math.max(0, b.unreadEmails + dim(after, is) - dim(before, was));
  }
}
function value(done, v) {
  const src = done.find((d) => d[2] === v.resultOf && d[0] === v.name);
  if (!src) return null;
  let cur = [src[1]];
  for (const part of String(v.path).split('/').slice(1)) cur = cur.flatMap((c) => (c == null ? [] : part === '*' ? c : [c[part]]));
  return cur.flat().filter((x) => x != null);
}
// « st » : { mails : Map, boxes, identities, noKeywords } ; il est retouché. « note(update, destroy) » : ce qu'il faudra refaire sur le
// serveur. Rend les réponses, ou rien si l'une des demandes ne peut pas se servir d'ici (rien n'est alors fait).
export function answer(st, calls, note = () => {}) {
  const KNOWN = ['Identity/get', 'Mailbox/get', 'Email/query', 'Email/get', 'Thread/get', 'Email/set'];
  if (!st || !calls.length || calls.some(([name, a]) => !KNOWN.includes(name) || (name === 'Email/set' && a.create))) return null;
  const done = [], changes = { update: {}, destroy: [] }, dry = new Map();
  // Les retouches sont d'abord vérifiées : tout, ou rien.
  for (const [name, a] of calls) if (name === 'Email/set') for (const [id, patch] of Object.entries(a.update || {})) { const e = dry.get(id) || st.mails.get(id); if (e) { const next = retouched(e, patch); if (!next) return null; dry.set(id, next); } }
  for (const [name, raw, tag] of calls) {
    const a = {};
    for (const [k, v] of Object.entries(raw || {})) { if (!k.startsWith('#')) { a[k] = v; continue; } const got = value(done, v); if (!got) return null; a[k.slice(1)] = got; }
    const accountId = a.accountId;
    if (name === 'Identity/get') done.push([name, { accountId, state: 'r', list: (st.identities || []).map((x) => ({ ...x })), notFound: [] }, tag]);
    else if (name === 'Mailbox/get') done.push([name, { accountId, state: 'r', list: st.boxes.filter((b) => !a.ids || a.ids.includes(b.id)).map((b) => ({ ...b })), notFound: [], ...(st.noKeywords ? { noKeywords: true } : {}) }, tag]);
    else if (name === 'Email/query') {
      const hits = [];
      for (const e of st.mails.values()) { const ok = fits(e, a.filter); if (ok === null) return null; if (ok) hits.push(e); }
      let list = ordered(hits, a.sort);
      if (!list) return null;
      if (a.collapseThreads) { const seen = new Set(); list = list.filter((e) => !seen.has(e.threadId) && seen.add(e.threadId)); }
      const position = Math.max(0, a.position || 0), limit = a.limit ?? 500;
      done.push([name, { accountId, queryState: 'r', canCalculateChanges: false, position, total: list.length, ids: list.slice(position, position + limit).map((e) => e.id) }, tag]);
    } else if (name === 'Email/get') {
      const ids = a.ids || [], list = [...new Set(ids)].map((id) => st.mails.get(id)).filter(Boolean);
      // Un message précis, que l'appareil n'a pas : il existe peut-être encore. Mieux vaut dire qu'on ne sait pas.
      if (raw.ids?.length && !list.length) return null;
      done.push([name, { accountId, state: 'r', list: list.map(copy), notFound: ids.filter((id) => !st.mails.has(id)) }, tag]);
    } else if (name === 'Thread/get') {
      const want = new Set(a.ids || []), by = new Map();
      for (const e of st.mails.values()) if (want.has(e.threadId)) (by.get(e.threadId) || by.set(e.threadId, []).get(e.threadId)).push(e);
      done.push([name, { accountId, state: 'r', list: [...by].map(([id, l]) => ({ id, emailIds: l.sort((x, y) => (x.receivedAt < y.receivedAt ? -1 : 1)).map((e) => e.id) })), notFound: [...want].filter((id) => !by.has(id)) }, tag]);
    } else {
      const out = { accountId, oldState: 'r', newState: 'r', created: null, updated: {}, destroyed: [], notCreated: null, notUpdated: null, notDestroyed: null };
      for (const [id, patch] of Object.entries(a.update || {})) {
        const e = st.mails.get(id), next = e && retouched(e, patch);
        if (next) { count(st.boxes, e, next); st.mails.set(id, next); }
        // Un message que l'appareil n'a pas : sa retouche attend quand même.
        changes.update[id] = joined(changes.update[id], patch);
        out.updated[id] = null;
      }
      for (const id of a.destroy || []) { const e = st.mails.get(id); if (e) { count(st.boxes, e, null); st.mails.delete(id); } delete changes.update[id]; changes.destroy.push(id); out.destroyed.push(id); }
      done.push([name, out, tag]);
    }
  }
  if (Object.keys(changes.update).length || changes.destroy.length) note(changes);
  return done;
}
// Ce qui attend, augmenté de nouvelles retouches.
export function addChanges(had, { update, destroy }) {
  const out = { update: { ...had?.update }, destroy: [...new Set([...(had?.destroy || []), ...destroy])], at: had?.at || Date.now() };
  for (const [id, patch] of Object.entries(update)) out.update[id] = joined(out.update[id], patch);
  for (const id of out.destroy) delete out.update[id];
  return out;
}
