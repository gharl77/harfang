// Ce qui, dans un message reçu, mérite qu'on se méfie : un lien qui mène ailleurs qu'il ne le dit, un expéditeur que le serveur de
// courriel n'a pas pu authentifier. On ne touche pas au message : on en avertit au-dessus.

// ---------- domaines ----------
// Le domaine d'une maison (« exemple.ca » pour « courriel.exemple.ca »). Sans la liste officielle des suffixes, on reconnaît les
// plus courants qui tiennent en deux morceaux (« co.uk », « qc.ca », « gouv.fr »).
const TWO = /^(?:ac|co|com|edu|gov|gouv|gc|net|org|asso|nom|presse|qc|on|bc|ab|mb|sk|ns|nb|nl|pe|yt|nt|nu|ne|or|go|gob|govt|nhs|police|ltd|plc|me|school|id|web)\.[a-z]{2}$/;
export function houseOf(host) {
  const h = String(host || '').toLowerCase().replace(/\.+$/, ''), parts = h.split('.');
  if (parts.length <= 2 || /^[\d.]+$/.test(h) || h.includes(':')) return h;
  return parts.slice(TWO.test(parts.slice(-2).join('.')) ? -3 : -2).join('.');
}
const same = (x, y) => houseOf(x) === houseOf(y);
// Des intermédiaires que tout le monde connaît : le service réécrit les liens pour les vérifier ou les compter.
const RELAYS = new Set(['outlook.com', 'urldefense.com', 'urldefense.proofpoint.com', 'proofpoint.com', 'list-manage.com', 'mailchi.mp', 'sendgrid.net', 'hubspotlinks.com', 'hubspotemail.net', 'rs6.net', 'constantcontact.com', 'exacttarget.com',
  'mailgun.org', 'mandrillapp.com', 'sendibt2.com', 'sendibt3.com', 'sendibm1.com', 'brevo.com', 'awstrack.me', 'klaviyomail.com', 'cmail19.com', 'cmail20.com', 'createsend1.com', 'beehiiv.com', 'substack.com', 'mailerlite.com', 'cyberimpact.com',
  'dialoginsight.com', 'mlsend.com', 'mjt.lu', 'salesforce.com', 'pardot.com', 'mktoweb.com', 'eloqua.com', 'barracudanetworks.com', 'mimecast.com', 'mimecastprotect.com', 'cudasvc.com', 'checkpoint.com']);

// ---------- liens trompeurs ----------
// Le site qu'un lien dit être, s'il en montre un : « www.banque.ca », « https://banque.ca/compte ». Un texte ordinaire n'en dit rien.
const SHOWN = /^(?:https?:\/\/)?((?:[a-z0-9¡-￿](?:[a-z0-9¡-￿-]{0,61}[a-z0-9¡-￿])?\.)+[a-z¡-￿]{2,24})(?:[/?#:].*)?$/i;
const FILES = /\.(?:pdf|docx?|xlsx?|pptx?|zip|jpe?g|png|gif|txt|csv|html?|exe|js|py|sh|md)$/i; // « facture.pdf » n'est pas un site
export function oddLinks(html, from = '') {
  if (!/<a\b/i.test(html)) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = new Map(), sender = String(from).split('@').pop();
  for (const a of [...doc.querySelectorAll('a[href]')].slice(0, 2000)) {
    let url;
    try { url = new URL(a.getAttribute('href').trim()); } catch { continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    const text = a.textContent.replace(/[\s​­]+/g, ''), m = text.length < 300 && SHOWN.exec(text);
    let shown = '';
    if (m && !(FILES.test(m[1]) && !/^https?:/i.test(text))) { try { shown = new URL('https://' + m[1]).hostname; } catch { /* pas un site */ } }
    // « https://banque.ca@ailleurs.test » : ce qui précède l'arobase n'est qu'un décor.
    const decor = /^[\w-]+(?:\.[\w-]+)+$/.test(decodeURIComponentSafe(url.username)) ? decodeURIComponentSafe(url.username) : '';
    if (decor && !same(decor, url.hostname)) { out.set(decor + url.hostname, { shown: decor, real: url.hostname }); continue; }
    if (!shown || same(shown, url.hostname)) continue;
    // L'expéditeur parle de son propre site en passant par un compteur de clics : c'est l'usage des infolettres.
    if (sender && same(sender, shown)) continue;
    if (RELAYS.has(houseOf(url.hostname)) || RELAYS.has(url.hostname)) continue;
    out.set(shown + url.hostname, { shown, real: url.hostname });
  }
  return [...out.values()].slice(0, 3);
}
const decodeURIComponentSafe = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// ---------- authentification ----------
// Le serveur qui a reçu le message y note ce qu'il a vérifié (« Authentication-Results »). Seule la note du dessus est de lui :
// plus bas, n'importe qui a pu en écrire. Rend « pass », « fail », ou rien si l'on ne sait pas.
export function authOf(headers) {
  const list = [].concat(headers || []).map((x) => String(x || '').replace(/\r?\n/g, ' ')).filter((x) => x.trim());
  if (!list.length) return '';
  const read = (value) => {
    let bare = value;
    for (let n = 0; n < 6 && /\([^()]*\)/.test(bare); n++) bare = bare.replace(/\([^()]*\)/g, ' ');
    // Chez Microsoft, la note ne commence pas par le nom du serveur.
    const all = bare.split(';').map((x) => x.trim()), [id, ...parts] = /^(dmarc|spf|dkim|arc)\s*=/i.test(all[0]) ? ['', ...all] : all, got = {};
    for (const p of parts) { const m = /^(dmarc|spf|dkim|arc)\s*=\s*([a-z]+)/i.exec(p); if (m) (got[m[1].toLowerCase()] ||= []).push(m[2].toLowerCase()); }
    return { id: id.split(/\s/)[0].toLowerCase(), got };
  };
  const all = list.map(read), got = {};
  for (const x of all) { if (x.id !== all[0].id) break; for (const [k, v] of Object.entries(x.got)) (got[k] ||= []).push(...v); }
  const has = (k, ...v) => (got[k] || []).some((x) => v.includes(x));
  if (has('dmarc', 'pass', 'bestguesspass')) return 'pass';
  if (has('arc', 'pass')) return ''; // passé par une liste de confiance, qui a cassé la signature
  if (has('dmarc', 'fail')) return 'fail';
  if (has('dkim', 'pass')) return '';
  return has('spf', 'fail') || (has('spf', 'softfail') && has('dkim', 'fail')) ? 'fail' : '';
}
