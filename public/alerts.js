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

// ---------- images : à qui faire confiance ----------
// Les domaines de courriel ouverts à tous, et les services qui donnent une adresse à chacun : faire confiance au domaine entier,
// ce serait faire confiance à n'importe qui.
export const OPEN_MAIL = new Set(('gmail.com googlemail.com outlook.com outlook.fr outlook.de outlook.es outlook.it hotmail.com hotmail.ca hotmail.fr '
  + 'hotmail.co.uk hotmail.de hotmail.it hotmail.es live.com live.ca live.fr live.co.uk msn.com passport.com yahoo.com yahoo.ca yahoo.fr yahoo.co.uk '
  + 'yahoo.de yahoo.es yahoo.it ymail.com rocketmail.com aol.com aim.com icloud.com me.com mac.com appleid.com privaterelay.appleid.com proton.me '
  + 'protonmail.com protonmail.ch pm.me gmx.com gmx.net gmx.de gmx.fr gmx.at gmx.ch web.de mail.com email.com zoho.com zohomail.com yandex.com '
  + 'yandex.ru ya.ru mail.ru inbox.ru list.ru bk.ru tutanota.com tutanota.de tuta.io tuta.com tutamail.com fastmail.com fastmail.fm hey.com '
  + 'laposte.net orange.fr wanadoo.fr free.fr sfr.fr neuf.fr bbox.fr videotron.ca bell.net sympatico.ca rogers.com shaw.ca telus.net cogeco.ca '
  + 'sasktel.net eastlink.ca comcast.net verizon.net att.net sbcglobal.net bellsouth.net cox.net charter.net qq.com 163.com 126.com sina.com '
  + 'naver.com daum.net hanmail.net duck.com mozmail.com simplelogin.com simplelogin.co anonaddy.com addy.io libero.it virgilio.it alice.it '
  + 'tiscali.it t-online.de freenet.de posteo.de posteo.net mailbox.org disroot.org riseup.net seznam.cz wp.pl o2.pl onet.pl interia.pl').split(' '));
// Une adresse de la liste des images permises : l'adresse elle-même, ou « @domaine », qui vaut aussi pour ses sous-domaines.
export function listedFor(list, email) {
  const a = String(email || '').trim().toLowerCase(), d = a.split('@')[1] || '';
  return !!d && (list || []).some((x) => x === a || (x.startsWith('@') && (d === x.slice(1) || d.endsWith('.' + x.slice(1)))));
}
// Le domaine qu'on peut proposer pour toujours afficher les images d'un expéditeur : celui de sa maison (« exemple.ca » pour
// « infolettre.exemple.ca »), s'il n'est pas ouvert à tous.
const HOST = /^(?:[\p{L}\p{N}-]+\.)+\p{L}[\p{L}\p{N}-]*$/u;
export function imageHouse(email) {
  const d = String(email || '').trim().toLowerCase().split('@')[1] || '', home = houseOf(d);
  return HOST.test(home) && !TWO.test(home) && !OPEN_MAIL.has(home) && !OPEN_MAIL.has(d) ? home : '';
}
// Des intermédiaires que tout le monde connaît : le service réécrit les liens pour les vérifier ou les compter.
const RELAYS = new Set(['outlook.com', 'urldefense.com', 'urldefense.proofpoint.com', 'proofpoint.com', 'list-manage.com', 'mailchi.mp', 'sendgrid.net', 'hubspotlinks.com', 'hubspotemail.net', 'rs6.net', 'constantcontact.com', 'exacttarget.com',
  'mailgun.org', 'mandrillapp.com', 'sendibt2.com', 'sendibt3.com', 'sendibm1.com', 'brevo.com', 'awstrack.me', 'klaviyomail.com', 'cmail19.com', 'cmail20.com', 'createsend1.com', 'beehiiv.com', 'substack.com', 'mailerlite.com', 'cyberimpact.com',
  'dialoginsight.com', 'mlsend.com', 'mjt.lu', 'salesforce.com', 'pardot.com', 'mktoweb.com', 'eloqua.com', 'barracudanetworks.com', 'mimecast.com', 'mimecastprotect.com', 'cudasvc.com', 'checkpoint.com']);

// ---------- liens trompeurs ----------
// Le site qu'un lien dit être, s'il en montre un : une adresse entière (« https://banque.ca/compte », « www.banque.ca »), où qu'elle
// soit dans son texte ; ou un nom de site seul, en minuscules (« banque.ca »). « M. Tremblay », « Vol. II », « package.json » ou
// « Booking.com », eux, sont des noms.
const LABEL = '[a-z0-9¡-￿](?:[a-z0-9¡-￿-]{0,61}[a-z0-9¡-￿])?', NAME = `((?:${LABEL}\\.)+([a-z¡-￿][a-z0-9¡-￿-]{1,23}))`;
const WHOLE = new RegExp(`(?:^|[\\s(\\[<«"'“‘:,;])(?:https?:\\/\\/|(?=www\\.))${NAME}(?=$|[\\s/?#:)\\]>»"'”’,;.!…])`, 'gi');
const BARE = new RegExp(`^${NAME}(?:[/?#:]\\S*)?$`);
// Les fins de nom qu'on reconnaît sans « www » ni « https » : les plus courantes, et celles des pays. Pas celles qui servent aussi
// de nom de fichier, ou de nom à des logiciels (« main.rs », « socket.io »).
const ENDINGS = new Set('com net org info biz edu gov gouv mil int quebec bank shop store online site xyz top club live link click support email finance'.split(' '));
const LANDS = new Set('ad ae af ag al ao ar at au aw az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by ca cf ch ci cl cm cn cr cu cv cy cz de dj dk dm do dz ec ee eg er es et eu fi fj fr ga gd ge gh gi gm gn gp gq gr gt gu gw gy hk hn hr ht hu id ie il in iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz lb lc li lk lr ls lt lu lv ma mc mg mh mm mn mo mq mr mt mv mw mx my mz na nc ne ng ni nl no np nr nz om pa pe pf pg ph pk pr pt pw qa ro ru rw sa sb sd se sg si sk sl sm sn sr ss sv sy sz td tg th tj tl tm tn tr tt tw tz ua ug uk us uy uz va ve vn vu ye yt za zm zw'.split(' '));
const ending = (x) => (x.length === 2 ? LANDS.has(x) : ENDINGS.has(x) || x.startsWith('xn--'));
// Là où un nom seul est presque toujours celui d'un fichier ou d'un projet.
const PROJECTS = new Set(['github.com', 'gitlab.com', 'bitbucket.org', 'npmjs.com', 'pypi.org', 'docker.com', 'stackoverflow.com', 'atlassian.net', 'atlassian.com']);
// Des relais connus qui disent, dans leur adresse, où ils mènent : c'est là qu'on regarde.
const BYWAY = /^(?:(?:www\.)?google\.(?:[a-z]{2,3}|co[m]?\.[a-z]{2})\/url|(?:www\.)?youtube\.com\/redirect|lm?\.facebook\.com\/l\.php|(?:www\.)?linkedin\.com\/(?:safety\/go|redir\/redirect)|slack-redir\.net\/link|(?:www\.)?duckduckgo\.com\/l\/?|(?:www\.)?steamcommunity\.com\/linkfilter\/?|t\.umblr\.com\/redirect|(?:[\w-]+\.)?safelinks\.protection\.outlook\.com\/?)$/i;
function beyond(url) {
  if (!BYWAY.test(url.hostname + url.pathname)) return '';
  for (const k of ['q', 'url', 'u', 'uddg', 'z']) { try { const u = new URL(url.searchParams.get(k)); if (/^https?:$/.test(u.protocol)) return u.hostname; } catch { /* pas une adresse */ } }
  return '';
}
const hostOf = (name) => { try { return new URL('https://' + name).hostname; } catch { return ''; } };
function shownIn(text) {
  const list = [...text.matchAll(WHOLE)].slice(0, 5).map((m) => hostOf(m[1])).filter(Boolean);
  if (list.length) return { list, bare: false };
  const m = BARE.exec(text);
  return { list: m && ending(m[2].toLowerCase()) ? [hostOf(m[1])].filter(Boolean) : [], bare: true };
}
export function oddLinks(html, from = '') {
  if (!/<a\b/i.test(html)) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = new Map(), sender = String(from).split('@').pop();
  for (const a of [...doc.querySelectorAll('a[href]')].slice(0, 2000)) {
    let url;
    try { url = new URL(a.getAttribute('href').trim()); } catch { continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    // Les caractères qu'on ne voit pas ne comptent pas.
    const text = a.textContent.replace(/[\u00ad\u034f\u200b-\u200f\u2060\ufeff]+/g, '').replace(/\s+/g, ' ').trim();
    // « https://banque.ca@ailleurs.test » : ce qui précède l'arobase n'est qu'un décor.
    const decor = /^[\w-]+(?:\.[\w-]+)+$/.test(decodeURIComponentSafe(url.username)) ? decodeURIComponentSafe(url.username) : '';
    if (decor && !same(decor, url.hostname)) { out.set(decor + url.hostname, { shown: decor, real: url.hostname }); continue; }
    if (text.length > 300) continue;
    const { list, bare } = shownIn(text), far = beyond(url), real = far || url.hostname;
    if (!list.length || list.some((x) => same(x, real))) continue;
    // L'expéditeur parle de son propre site en passant par un compteur de clics : c'est l'usage des infolettres.
    if (sender && list.some((x) => same(sender, x))) continue;
    if (!far && (RELAYS.has(houseOf(real)) || RELAYS.has(real))) continue;
    if (bare && PROJECTS.has(houseOf(real))) continue;
    out.set(list[0] + real, { shown: list[0], real });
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
    // Un domaine peut demander qu'on ne tienne pas compte d'un échec (« p=none ») : bien des petits expéditeurs, et des listes de
    // diffusion, en sont là.
    const at = value.search(/\bdmarc\s*=\s*fail/i), lax = at >= 0 && /[\s(](?:p|policy|policy\.dmarc|action)\s*=\s*"?none\b/i.test(value.slice(at, at + 300).split(';')[0]);
    let bare = value;
    for (let n = 0; n < 6 && /\([^()]*\)/.test(bare); n++) bare = bare.replace(/\([^()]*\)/g, ' ');
    // Chez Microsoft, la note ne commence pas par le nom du serveur.
    const all = bare.split(';').map((x) => x.trim()), [id, ...parts] = /^(dmarc|spf|dkim|arc)\s*=/i.test(all[0]) ? ['', ...all] : all, got = {};
    for (const p of parts) { const m = /^(dmarc|spf|dkim|arc)\s*=\s*([a-z]+)/i.exec(p); if (m) (got[m[1].toLowerCase()] ||= []).push(m[2].toLowerCase()); }
    return { id: id.split(/\s/)[0].toLowerCase(), got, lax };
  };
  const all = list.map(read), got = {};
  let lax = false;
  for (const x of all) { if (x.id !== all[0].id) break; lax ||= x.lax; for (const [k, v] of Object.entries(x.got)) (got[k] ||= []).push(...v); }
  const has = (k, ...v) => (got[k] || []).some((x) => v.includes(x));
  if (has('dmarc', 'pass', 'bestguesspass')) return 'pass';
  if (has('arc', 'pass')) return ''; // passé par une liste de confiance, qui a cassé la signature
  if (has('dmarc', 'fail')) return lax && (has('dkim', 'pass') || has('spf', 'pass')) ? '' : 'fail';
  if (has('dkim', 'pass')) return '';
  return has('spf', 'fail') || (has('spf', 'softfail') && has('dkim', 'fail')) ? 'fail' : '';
}
