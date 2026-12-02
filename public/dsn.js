// Avis de non-remise (RFC 3464, RFC 6533) : un message revenu dit à qui il n'a pas pu être remis, et pourquoi, dans une partie
// « message/delivery-status » faite pour les machines. On la lit pour le dire en clair. Rien ici ne dépend du navigateur.

// La partie des machines, s'il y en a une ; et le message d'origine, entier ou ses seuls en-têtes.
export const statusPart = (e) => (e?.attachments || []).find((a) => /^message\/(?:global-)?delivery-status$/i.test(a.type || '')) || null;
export const originalPart = (e) => (e?.attachments || []).find((a) => /^(?:message\/(?:rfc822|global|global-headers)|text\/rfc822-headers)$/i.test(a.type || '')) || null;

// Des groupes de champs séparés par des lignes vides ; une ligne qui commence par une espace continue la précédente.
function groups(text) {
  const out = [];
  let cur = null, last = '';
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) { cur = null; last = ''; continue; }
    if (/^[ \t]/.test(line)) { if (cur && last) cur[last] += ' ' + line.trim(); continue; }
    const m = /^([A-Za-z][\w-]*)[ \t]*:[ \t]*(.*)$/.exec(line);
    if (!m) { last = ''; continue; }
    if (!cur) out.push(cur = {});
    last = m[1].toLowerCase();
    if (last in cur) last = ''; // le premier compte
    else cur[last] = m[2].trim();
  }
  return out;
}
// « rfc822; marie@exemple.ca » → « marie@exemple.ca » ; en UTF-8 (RFC 6533), « \x{E9} » → « é ».
const typed = (v) => String(v || '').replace(/^[\w-]+[ \t]*;[ \t]*/, '').replace(/\\x\{([0-9a-f]{1,6})\}/gi, (_, x) => { try { return String.fromCodePoint(parseInt(x, 16)); } catch { return ''; } }).trim();
// La réponse du serveur, sans ses numéros répétés à chaque ligne (« 550-5.1.1 … 550-5.1.1 … »).
export const cleanDiag = (s) => typed(s).replace(/^[245]\d\d[ -](?:[245]\.\d{1,3}\.\d{1,3}\s+)?/, '').replace(/\s[245]\d\d[ -][245]\.\d{1,3}\.\d{1,3}\s+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600);

// Ce qu'un avis dit de chaque destinataire : son adresse, ce qui s'est passé (« failed », « delayed », « delivered »…),
// le code d'état (« 5.1.1 »), la réponse du serveur, jusqu'à quand il réessaie.
export function parseDsn(text) {
  const all = groups(text), head = all.find((g) => g['reporting-mta'] && !g['final-recipient']) || {};
  const recipients = all.filter((g) => g['final-recipient'] || g['original-recipient']).map((g) => {
    const code = /\b([245])\.(\d{1,3})\.(\d{1,3})\b/.exec(g.status || '') || /\b([245])\.(\d{1,3})\.(\d{1,3})\b/.exec(g['diagnostic-code'] || '');
    const status = code ? `${code[1]}.${Number(code[2])}.${Number(code[3])}` : '';
    const action = (String(g.action || '').trim().toLowerCase().match(/^[a-z]+/) || [''])[0] || (status[0] === '5' ? 'failed' : status[0] === '4' ? 'delayed' : '');
    const until = Date.parse(g['will-retry-until'] || '');
    return { address: typed(g['final-recipient'] || g['original-recipient']).replace(/^<|>$/g, ''), action, status, diagnostic: cleanDiag(g['diagnostic-code']),
      raw: String(g['diagnostic-code'] || '').trim().slice(0, 2000), remote: typed(g['remote-mta']), until: Number.isNaN(until) ? 0 : until };
  }).filter((r) => r.address);
  return { reporter: typed(head['reporting-mta']), recipients };
}

// Pourquoi, en un mot que la page dit en clair. Les codes d'état (RFC 3463) d'abord ; un code vague (« 5.0.0 »), la réponse du serveur.
const WORDS = [
  ['mailbox', /user unknown|unknown user|no such (?:user|mailbox|recipient)|does ?n[o']t exist|not exist|recipient (?:address )?rejected|invalid (?:recipient|mailbox|address)|mailbox (?:unavailable|not found)|address rejected|n'existe pas|inconnu/i],
  ['full', /mailbox (?:is )?full|over ?quota|quota exceeded|insufficient storage|storage (?:space|quota)|pleine/i],
  ['size', /too (?:large|big)|size (?:limit|exceed)|exceeds .*(?:size|limit)|message size/i],
  ['unauthenticated', /\b(?:spf|dkim|dmarc)\b|unauthenticated|not authenticated|authentication (?:failed|required)/i],
  ['domain', /domain (?:not found|does not exist|has no)|host (?:or domain name )?not found|no mx|name service error|unrouteable|nxdomain/i],
  ['refused', /spam|blocked|block ?list|black ?list|blacklisted|reputation|policy|rejected|denied|refused/i],
];
export function reasonOf(r) {
  if (['delivered', 'relayed', 'expanded'].includes(r.action)) return 'delivered';
  const [cls, sub, det] = String(r.status || '').split('.').map(Number);
  if (r.action === 'delayed' || cls === 4) return 'later';
  const exact = sub === 1 ? { 1: 'mailbox', 2: 'domain', 3: 'syntax', 6: 'moved', 10: 'domain' }[det]
    : sub === 2 ? { 1: 'closed', 2: 'full', 3: 'size' }[det]
      : sub === 3 ? { 4: 'size' }[det]
        : sub === 4 ? { 1: 'unreachable', 2: 'unreachable', 4: 'domain', 7: 'expired' }[det]
          : sub === 7 ? (det >= 20 && det <= 27 ? 'unauthenticated' : '') // « 5.7.1 » : la réponse dit souvent pourquoi
            : sub === 6 ? 'content' : '';
  if (exact) return exact;
  const said = WORDS.find(([, re]) => re.test(r.diagnostic || ''));
  if (said) return said[0];
  return sub === 1 ? 'address' : sub === 7 ? 'refused' : 'other';
}

// Le numéro du message d'origine, dans ses en-têtes (avant la première ligne vide).
export function messageIdOf(text) {
  const head = String(text || '').split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
  const m = /^message-id[ \t]*:[ \t]*(<[^<>\s]+>)/im.exec(head);
  return m ? m[1] : '';
}
