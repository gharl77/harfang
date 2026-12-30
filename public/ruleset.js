// Les règles de classement, évaluées par Harfang : pour les comptes dont le serveur n'en a pas (lib/regles.js), et pour appliquer
// une règle à des messages déjà reçus (applyrule.js). Elles veulent dire la même chose que le script Sieve qu'en tire rules.js.
// Rien ici ne dépend du navigateur.
export const catKw = (key) => 'harfang-cat-' + key;

const bare = (s) => String(s ?? '').normalize('NFC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const emailOf = (a) => String(a?.email || '').trim().toLowerCase();
// Une adresse est-elle dans cette liste d'adresses et de domaines ?
export const inList = (list, email) => { const a = String(email || '').trim().toLowerCase(); return !!a && (list || []).some((x) => x === a || (x.startsWith('@') && a.endsWith(x))); };

// « m » : { from, to, cc, subject, body } ; « body » : le texte, ou de quoi dire s'il contient un texte ; null : il n'a pas pu être
// lu, et rien ne s'en déduit, pas même qu'un texte n'y est pas.
export function condHolds(c, m) {
  const v = bare(c.value);
  if (!v || (c.field === 'body' && m.body === null)) return false;
  let yes = false;
  if (c.field === 'from' || c.field === 'to') {
    const who = c.field === 'from' ? m.from || [] : [...(m.to || []), ...(m.cc || [])];
    yes = who.some((a) => {
      const name = bare(a?.name), email = emailOf(a);
      if (c.op === 'is') return v.startsWith('@') ? email.endsWith(v) : v.includes('@') ? email === v : name === v;
      return (name ? `${name} <${email}>` : email).includes(v);
    });
  } else if (c.field === 'body') yes = typeof m.body === 'function' ? m.body(c.value) : bare(m.body).includes(v);
  else yes = c.op === 'is' ? bare(m.subject) === v : bare(m.subject).includes(v);
  return c.op === 'notcontains' ? !yes : yes;
}
const condsOf = (rule) => (rule.conds || []).filter((c) => String(c.value || '').trim());
export function ruleHolds(rule, m) {
  const conds = condsOf(rule);
  return conds.length > 0 && (rule.match === 'any' ? conds.some((c) => condHolds(c, m)) : conds.every((c) => condHolds(c, m)));
}
export const liveRules = (r) => (r?.rules || []).filter((x) => x.enabled !== false && condsOf(x).length);
export const needsBody = (rules) => rules.some((x) => condsOf(x).some((c) => c.field === 'body'));

// Ce que les règles font d'un message : { junk, dest (identifiant de dossier), trash, read, flag, cats }. Comme dans le script, la
// dernière destination l'emporte, et un expéditeur approuvé ne va jamais aux indésirables.
export function decide(r, m) {
  const out = { junk: false, dest: null, trash: false, read: false, flag: false, cats: [] }, from = emailOf(m.from?.[0]);
  if (inList(r.blocked, from) && !inList(r.safe, from)) return { ...out, junk: true };
  for (const rule of liveRules(r)) {
    if (!ruleHolds(rule, m)) continue;
    Object.assign(out, effect(rule, out));
    if (rule.stop !== false) break;
  }
  return out;
}
// Une règle, ajoutée à ce qu'une autre a déjà décidé.
export const effect = (rule, was = { dest: null, trash: false, read: false, flag: false, cats: [] }) => ({
  ...(rule.trash ? { trash: true, dest: null } : rule.move ? { trash: false, dest: rule.move } : { trash: was.trash, dest: was.dest }),
  read: was.read || !!rule.read, flag: was.flag || !!rule.flag, cats: rule.cat && !was.cats.includes(rule.cat) ? [...was.cats, rule.cat] : was.cats,
});
// Les modifications à demander au serveur pour ce message. « boxes » : ce qu'on sait des dossiers (identifiant → dossier), et
// « roles » : { junk, trash }. Un dossier disparu ne retient rien : le message reste où il est.
export function patchFor(what, m, { boxes, roles, catKeyword = catKw }) {
  const dest = what.junk ? roles.junk : what.trash ? roles.trash : what.dest && boxes.has(what.dest) ? what.dest : null, patch = {}, kw = m.keywords || {};
  if (dest && !(m.mailboxIds?.[dest] && Object.keys(m.mailboxIds).length === 1)) patch.mailboxIds = { [dest]: true };
  if (what.junk && dest) { patch['keywords/$junk'] = true; patch['keywords/$notjunk'] = null; }
  if (what.read && !kw.$seen) patch['keywords/$seen'] = true;
  if (what.flag && !kw.$flagged) patch['keywords/$flagged'] = true;
  for (const k of what.cats || []) if (!kw[catKeyword(k)]) patch['keywords/' + catKeyword(k)] = true;
  return patch;
}

// ---------- réponse d'absence ----------
// « a » : { on, subject, text, from, to } ; les jours sont ceux de la personne (« 2026-12-10 »).
export function awayNow(a, now = Date.now(), zone = undefined) {
  if (!a?.on) return false;
  let day;
  try { day = new Intl.DateTimeFormat('en-CA', { timeZone: a.zone || zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now); } catch { day = new Date(now).toISOString().slice(0, 10); }
  return (!a.from || day >= a.from) && (!a.to || day <= a.to);
}
// Faut-il répondre à ce message ? Jamais à une machine, à une liste, ni à qui ne nous écrit pas directement : deux réponses
// automatiques se renverraient l'une l'autre sans fin.
const ROBOT = /^(?:no-?_?reply|ne-?_?pas-?_?repondre|do-?not-?reply|mailer-daemon|postmaster|bounces?|notifications?|alerts?|newsletter|infolettre|news|listserv|majordomo)(?:[+._-]|@)|(?:-(?:owner|request|bounces?)|^owner-[^@]*)@/i;
export function answerable(m, mine) {
  const from = emailOf(m.from?.[0]), to = emailOf(m.replyTo?.[0]) || from, me = new Set(mine.map((x) => x.toLowerCase())), head = m.headers || {};
  if (!from || me.has(from) || me.has(to) || ROBOT.test(from) || ROBOT.test(to)) return '';
  if (head.listId || head.unsubscribe || /^(?:bulk|list|junk)$/i.test(String(head.precedence || '').trim()) || (head.auto && !/^no$/i.test(String(head.auto).trim())) || head.suppress) return '';
  if (![...(m.to || []), ...(m.cc || [])].some((a) => me.has(emailOf(a)))) return '';
  return to;
}
