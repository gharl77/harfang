// L'ajout rapide, en mots simples : « Dentiste mardi 14 h 30 », « Payer le loyer le 1er du mois », « Souper vendredi 18 h @ Chez
// Paul », « Gym every monday 7pm ». Une ligne écrite à la main, en français ou en anglais, se lit ici : ce qui dit quand (le jour,
// l'heure, la fin ou la durée, la répétition) et où (après « @ ») ; le reste est le titre. Ce n'est qu'une lecture, que la page montre
// avant d'enregistrer, et qu'on peut refuser (voir ajout.js). Ce qui est entre guillemets, une adresse web ou de courriel, ne se lit
// pas. « 2 h », sans plus, se lit 14 h (de 1 h à 6 h : l'après-midi, comme on le dit) ; « 2 h du matin » ou « 02 h », la nuit.
// Rien ici ne dépend du navigateur.

const DAY = 86400e3, DOW = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
const B = "(?<![\\p{L}\\p{N}'-])", A = '(?![\\p{L}\\p{N}])';
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
const alt = (list) => [...new Set(list)].sort((a, b) => b.length - a.length).map(esc).join('|');

// Le texte sans accents ni majuscules, de la même longueur : une position y désigne la même lettre que dans ce qui a été écrit.
function fold(text) {
  let out = '';
  for (const ch of text) {
    const b = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\u00a0\u2007\u202f\t]/g, ' ').replace(/[’‘ʼ´]/g, "'").replace(/[‐‑‒–—―−]/g, '-');
    out += b.length === ch.length ? b : ch;
  }
  return out;
}

const WORDS = { un: 1, une: 1, a: 1, an: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10, douze: 12, twelve: 12, quinze: 15, fifteen: 15, vingt: 20, twenty: 20, trente: 30, thirty: 30 };
const NUM = `(?:\\d{1,3}|${alt(Object.keys(WORDS))})`;
const num = (s) => (/^\d/.test(s) ? Number(s) : WORDS[s] ?? NaN);
const MONTHS = [['janvier', 'janv', 'january'], ['fevrier', 'fevr', 'fev', 'february'], ['mars', 'march'], ['avril', 'avr', 'april'], ['mai', 'may'], ['juin', 'june'], ['juillet', 'juil', 'july'], ['aout', 'august'], ['septembre', 'sept', 'september'], ['octobre', 'oct', 'october'], ['novembre', 'nov', 'november'], ['decembre', 'dec', 'december']];
// En anglais seulement : en français, « mar » est mardi, et « jan », un prénom.
const SHORT_EN = ['jan', 'feb', 'mar', 'apr', '', 'jun', 'jul', 'aug', 'sep', '', '', ''];
const DAYS = [['dimanche', 'sunday'], ['lundi', 'monday'], ['mardi', 'tuesday'], ['mercredi', 'wednesday'], ['jeudi', 'thursday'], ['vendredi', 'friday'], ['samedi', 'saturday']];
const dowOf = (w) => DAYS.findIndex((l) => l.includes(w) || l.includes(w.replace(/s$/, '')));
const ORD = { premier: 1, '1er': 1, first: 1, '1st': 1, deuxieme: 2, second: 2, '2e': 2, '2nd': 2, troisieme: 3, third: 3, '3e': 3, '3rd': 3, quatrieme: 4, fourth: 4, '4e': 4, '4th': 4, dernier: -1, last: -1 };
// Un moment de la journée : son heure, et ce qu'il dit d'une heure donnée (« ce soir 8 h » : 20 h).
const PARTS = { matin: [9, 'am'], morning: [9, 'am'], 'apres-midi': [14, 'pm'], 'apres midi': [14, 'pm'], afternoon: [14, 'pm'], soir: [19, 'pm'], soiree: [19, 'pm'], evening: [19, 'pm'], nuit: [21, 'pm'], night: [21, 'pm'] };
const partOf = (w) => PARTS[String(w).replace(/\s+/g, ' ')] || null;
const unit = (u) => (/^(?:jour|day)/.test(u) ? 'daily' : /^(?:semaine|week)/.test(u) ? 'weekly' : /^(?:mois|month)/.test(u) ? 'monthly' : 'yearly');

// ---------- les heures et les durées ----------
const MINS = '(?:\\s*(?:et\\s+)?(?:demie?|quart|[0-5]\\d)(?:\\s*(?:min|minutes?))?)?';
const CLK = `(?:\\d{1,2}\\s*h(?:eures?)?${MINS}|\\d{1,2}(?:[:.][0-5]\\d)?\\s*[ap]\\.?m\\.?|\\d{1,2}:[0-5]\\d|(?:midi|minuit|noon|midnight)(?:\\s+(?:et\\s+)?(?:demie?|quart))?)`;
const SUFFIX = "(?:\\s+(?<s>du\\s+matin|du\\s+soir|de\\s+l'apres-midi|de\\s+l'apres\\s+midi|de\\s+la\\s+nuit|in\\s+the\\s+(?:morning|afternoon|evening)|at\\s+night))?";
const hintOf = (s) => (!s ? null : /matin|morning|nuit/.test(s) ? 'am' : 'pm');
const minsOf = (w) => (!w ? 0 : w === 'quart' ? 15 : /^demi/.test(w) ? 30 : Number(w));
function readClock(s) {
  let m = /^(midi|minuit|noon|midnight)(?:\s+(?:et\s+)?(demie?|quart))?$/.exec(s);
  if (m) return { h: /^(?:midi|noon)$/.test(m[1]) ? 12 : 0, m: minsOf(m[2]), sure: true };
  m = /^(\d{1,2})(?:[:.]([0-5]\d))?\s*([ap])\.?m\.?$/.exec(s);
  if (m) { const hh = Number(m[1]); return hh >= 1 && hh <= 12 ? { h: (hh % 12) + (m[3] === 'p' ? 12 : 0), m: Number(m[2] || 0), sure: true, ap: m[3] } : null; }
  m = /^(\d{1,2})(?:\s*h(?:eures?)?(?:\s*(?:et\s+)?(demie?|quart|[0-5]\d)(?:\s*(?:min|minutes?))?)?|:([0-5]\d))?$/.exec(s);
  if (!m) return null;
  const hh = Number(m[1]), mm = m[3] ? Number(m[3]) : minsOf(m[2]);
  return hh > 23 || mm > 59 ? null : { h: hh, m: mm, sure: /^0\d/.test(m[1]) || hh === 0 || hh >= 13, bare: !/[h:]/.test(s) };
}
// L'heure, à 24 heures : de 1 h à 6 h, sans plus, c'est l'après-midi ; « le soir », « pm » le disent aussi.
function clockAt(c, hint) {
  if (c.sure) return [c.h, c.m];
  if (hint === 'pm') return [c.h < 12 ? c.h + 12 : c.h, c.m];
  if (hint === 'am') return [c.h, c.m];
  return [c.h >= 1 && c.h <= 6 ? c.h + 12 : c.h, c.m];
}
// La fin : la première heure qui suit le début, à douze heures près (« 10 h à 2 h » : jusqu'à 14 h ; « 22 h à 1 h » : 1 h du matin).
function clockAfter(c, start, hint) {
  if (c.sure || hint) return clockAt(c, hint);
  const s = start[0] * 60 + start[1];
  return [c.h, ...(c.h < 12 ? [c.h + 12] : [])].map((hh) => [hh, c.m]).find(([hh, mm]) => hh * 60 + mm > s) || [c.h, c.m];
}
const DUR = `(?:${NUM}\\s*(?:h|heures?|hours?|hrs?)(?:\\s*(?:et\\s+)?(?:demie?|quart|[0-5]?\\d)(?:\\s*(?:min|minutes?|mins?))?)?|${NUM}\\s*(?:min|minutes?|mins?)|(?:une\\s+)?demi-?\\s?heure|half\\s+an\\s+hour)`;
function readDuration(s) {
  if (/^(?:une\s+)?demi-?\s?heure$|^half\s+an\s+hour$/.test(s)) return 30;
  let m = /^(\S+?)\s*(?:h|heures?|hours?|hrs?)(?:\s*(?:et\s+)?(demie?|quart|[0-5]?\d)(?:\s*(?:min|minutes?|mins?))?)?$/.exec(s);
  if (m) return num(m[1]) * 60 + minsOf(m[2]);
  m = /^(\S+?)\s*(?:min|minutes?|mins?)$/.exec(s);
  return m ? num(m[1]) : NaN;
}

// ---------- les jours ----------
const mk = (y, m, d) => new Date(y, m, d);
const plus = (d, n) => mk(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d, n) => { const x = mk(d.getFullYear(), d.getMonth() + n, 1), last = mk(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return mk(x.getFullYear(), x.getMonth(), Math.min(d.getDate(), last)); };
// Le prochain lundi (aujourd'hui n'en est pas un : « lundi », dit un lundi, c'est dans une semaine).
const nextDow = (today, dow) => plus(today, ((dow - today.getDay() + 7) % 7) || 7);
// Une date sans année est la prochaine ; à moins qu'elle ne soit passée depuis peu : on parle alors d'elle (« la facture du 2
// décembre »), ce n'est pas un rendez-vous.
function dateOf(st, d, m, y) {
  if (!(m >= 0 && m < 12 && d >= 1 && d <= 31)) return null;
  const year = y ? (y < 100 ? 2000 + y : y) : st.today.getFullYear();
  let day = mk(year, m, d);
  if (day.getDate() !== d) return null;
  if (!y && day < st.today) {
    if (st.today - day <= 62 * DAY) return null;
    day = mk(year + 1, m, d);
    if (day.getDate() !== d) return null;
  }
  return day;
}
// Le prochain « 15 » du mois, aujourd'hui compris.
function monthDay(st, d, from = st.today) {
  for (let i = 0; i < 14; i++) { const x = mk(from.getFullYear(), from.getMonth() + i, d); if (x.getDate() === d && x >= from) return x; }
  return null;
}
function span(st, d1, m1, d2, m2, y) {
  if (m1 < 0 || m2 < 0) return false;
  const year = y ? (m2 < m1 ? y - 1 : y) : st.today.getFullYear(), over = m2 < m1 ? 1 : 0;
  let first = mk(year, m1, d1), last = mk(year + over, m2, d2);
  if (first.getDate() !== d1 || last.getDate() !== d2 || last < first) return false;
  if (!y && last < st.today) {
    if (st.today - last <= 62 * DAY) return false;
    first = mk(year + 1, m1, d1); last = mk(year + 1 + over, m2, d2);
    if (first.getDate() !== d1 || last.getDate() !== d2) return false;
  }
  return last - first <= 366 * DAY && setDay(st, first, last);
}
const setDay = (st, day, last = null) => { if (!day || st.day) return false; st.day = day; if (last && last > day) st.last = last; return true; };
const setRule = (st, rule) => { if (st.rule) return false; st.rule = rule; return true; };

// ---------- la grammaire ----------
const GRAMMARS = new Map();
function grammar(en) {
  if (GRAMMARS.has(en)) return GRAMMARS.get(en);
  const months = MONTHS.map((l, i) => (en && SHORT_EN[i] ? [...l, SHORT_EN[i]] : l)), monthOf = (w) => months.findIndex((l) => l.includes(w));
  const MONW = alt(months.flat()), DAYW = alt(DAYS.flat()), ORDW = alt(Object.keys(ORD));
  const MON = (n) => `(?<${n}>${MONW})\\.?`, DAYN = (n) => `(?<${n}>${DAYW})`;
  const PART = `(?:\\s+(?:au\\s+|en\\s+|dans\\s+l'|in\\s+the\\s+|du\\s+|le\\s+)?(?<part>${alt(Object.keys(PARTS))}))?`;
  const DAYL = `(?:${DAYW})s?(?:\\s*(?:,|&|et|and)\\s*(?:${DAYW})s?)*`;
  const FROM = '(?:(?:a\\s+partir\\s+du|a\\s+compter\\s+du|des\\s+le|starting(?:\\s+on)?|beginning(?:\\s+on)?)\\s+)?';
  // « avant vendredi », « d'ici le 20 », « by friday » : l'échéance d'une tâche.
  const DUE = "(?:(?:d'ici(?:\\s+(?:a|au))?|avant|by|before)\\s+)?";
  // Une date dite en entier : de quoi la lire, ici et après « jusqu'au ».
  const SINGLE = [
    [`(?:(?:le|on)\\s+)?(?:${DAYN('w')}\\.?\\s*,?\\s+)?(?:le\\s+|on\\s+(?:the\\s+)?|the\\s+)?(?<d>\\d{1,2})(?:er|e|st|nd|rd|th)?\\s+(?:de\\s+|of\\s+)?${MON('m')}(?:,?\\s+(?<y>\\d{4}))?`, (g, st) => dateOf(st, +g.d, monthOf(g.m), +g.y || 0)],
    [`(?:on\\s+)?(?:${DAYN('w')}\\.?\\s*,?\\s+)?${MON('m')}\\s+(?<d>\\d{1,2})(?:st|nd|rd|th|er)?(?:,?\\s+(?<y>\\d{4}))?`, (g, st) => dateOf(st, +g.d, monthOf(g.m), +g.y || 0), `(?!\\s*h${A})`],
    [`(?:le\\s+|on\\s+)?(?<y>20\\d{2})-(?<m>\\d{1,2})-(?<d>\\d{1,2})`, (g, st) => dateOf(st, +g.d, +g.m - 1, +g.y)],
    // « 12/03 » : le jour d'abord en français, le mois d'abord en anglais ; un nombre de plus de 12 tranche.
    [`(?:le\\s+|on\\s+)?(?<a>\\d{1,2})/(?<b>\\d{1,2})(?:/(?<y>20\\d{2}|\\d{2}))?`, (g, st) => { const a = +g.a, b = +g.b, dayFirst = a > 12 ? true : b > 12 ? false : !st.en; return dateOf(st, dayFirst ? a : b, (dayFirst ? b : a) - 1, +g.y || 0); }, '(?![/\\d])'],
  ];
  const anchored = SINGLE.map(([src, read]) => [new RegExp(`^${src}$`, 'u'), read]);
  const readDate = (st, s) => {
    for (const [re, read] of anchored) { const m = re.exec(s); if (m) return read(m.groups, st); }
    return dowOf(s) >= 0 ? nextDow(st.today, dowOf(s)) : null;
  };
  const DATEX = `(?:(?:(?:${DAYW})\\.?\\s*,?\\s+(?:le\\s+)?)?\\d{1,2}(?:er|e|st|nd|rd|th)?\\s+(?:de\\s+|of\\s+)?(?:${MONW})\\.?(?:,?\\s+\\d{4})?|(?:${MONW})\\.?\\s+\\d{1,2}(?:st|nd|rd|th|er)?(?:,?\\s+\\d{4})?|20\\d{2}-\\d{1,2}-\\d{1,2}|\\d{1,2}/\\d{1,2}(?:/(?:20\\d{2}|\\d{2}))?)`;
  const nth = (g, st) => setRule(st, { freq: 'monthly', days: [{ day: DOW[dowOf(g.d)], nth: ORD[g.o] }] });
  const monthly = (g, st) => +g.n >= 1 && +g.n <= 31 && setRule(st, { freq: 'monthly', monthDays: [+g.n] });
  const other = (g, st) => setRule(st, { freq: 'weekly', interval: 2, days: [{ day: DOW[dowOf(g.d)] }] });
  // Une tâche n'a pas de durée : « pendant 2 h » reste dans son titre, et n'est pas une heure.
  const dur = (g, st) => { if (st.task) return 'keep'; if (st.minutes) return false; const n = readDuration(g.x); if (!(n > 0 && n <= 14 * 1440)) return false; st.minutes = n; return true; };
  const range = (g, st) => {
    if (st.c1) return false;
    const a = readClock(g.a), b = readClock(g.b);
    if (!a || !b) return false;
    // « 2-3pm » : le premier prend le « pm » du second, s'il vient avant lui.
    if (a.bare && b.ap && !a.sure && a.h <= 12) { a.h = (a.h % 12) + (b.ap === 'p' ? 12 : 0); if (a.h * 60 + a.m >= b.h * 60 + b.m && a.h >= 12) a.h -= 12; a.sure = true; }
    const hint = hintOf(g.s);
    st.c1 = { c: a, hint };
    if (!st.task) st.c2 = { c: b, hint };
    return true;
  };
  const rules = [
    // Ce qui ne se lit pas : entre guillemets, une adresse web ou de courriel.
    [`«[^»]*»|"[^"]*"|“[^”]*”|https?://\\S+|www\\.\\S+|[^\\s@«"“]+@[^\\s@]+\\.[^\\s@»"”]+`, () => true, 'keep'],
    // ---------- la répétition ----------
    [`${B}(?:chaque|tous\\s+les|every|each)\\s+(?:le\\s+|the\\s+)?(?<o>${ORDW})s?\\s+${DAYN('d')}s?(?:\\s+(?:du|de\\s+chaque|de\\s+tous\\s+les)\\s+mois|\\s+of\\s+(?:the|each|every)\\s+month)?${A}`, nth],
    [`${B}(?:le\\s+|the\\s+|on\\s+the\\s+)?(?<o>${ORDW})\\s+${DAYN('d')}(?:\\s+(?:du|de\\s+chaque)\\s+mois|\\s+of\\s+(?:the|each|every)\\s+month)${A}`, nth],
    [`${B}(?:(?:chaque|tous\\s+les)\\s+|le\\s+)?(?<n>\\d{1,2})(?:er|e)?\\s+(?:de\\s+chaque|du|de\\s+tous\\s+les)\\s+mois${A}`, monthly],
    [`${B}(?:every|each)\\s+(?<n>\\d{1,2})(?:st|nd|rd|th)(?:\\s+of\\s+(?:the|each|every)\\s+month)?${A}`, monthly],
    [`${B}monthly\\s+on\\s+the\\s+(?<n>\\d{1,2})(?:st|nd|rd|th)?${A}`, monthly],
    [`${B}(?:on\\s+)?the\\s+(?<n>\\d{1,2})(?:st|nd|rd|th)?\\s+of\\s+(?:each|every)\\s+month${A}`, monthly],
    [`${B}(?:en\\s+semaine|(?:les|chaque|tous\\s+les)\\s+jours?\\s+(?:de\\s+(?:la\\s+)?semaine|ouvrables?)|(?:every|each|on)\\s+weekdays?|weekdays)${A}`, (g, st) => setRule(st, { freq: 'weekly', days: ['mo', 'tu', 'we', 'th', 'fr'].map((day) => ({ day })) })],
    [`${B}(?:(?:chaque|toutes\\s+les|les)\\s+fins?\\s+de\\s+semaine|(?:chaque|tous\\s+les|les)\\s+week-?ends?|(?:every|each|on)\\s+weekends?)${A}`, (g, st) => setRule(st, { freq: 'weekly', days: [{ day: 'sa' }, { day: 'su' }] })],
    // « chaque lundi », « tous les lundis et mercredis », « every monday » ; « les lundis », « on mondays » : au pluriel seulement.
    [`${B}(?<k>chaque|tous\\s+les|les|every|each|on)\\s+(?<l>${DAYL})${PART}${A}`, (g, st) => {
      const names = g.l.split(/\s*,\s*|\s*&\s*|\s+(?:et|and)\s+/).filter(Boolean);
      if (/^(?:les|on)$/.test(g.k) && !names.some((w) => /s$/.test(w))) return false;
      if (!setRule(st, { freq: 'weekly', days: names.map((w) => ({ day: DOW[dowOf(w)] })) })) return false;
      if (g.part) st.part ||= partOf(g.part);
      return true;
    }],
    [`${B}(?:un|une)\\s+${DAYN('d')}\\s+sur\\s+deux${A}`, other],
    [`${B}every\\s+other\\s+${DAYN('d')}${A}`, other],
    [`${B}(?:(?:tous|toutes)\\s+les|every|aux)\\s+(?<n>${NUM}|other)\\s+(?<u>jours?|semaines?|mois|ans|annees|days?|weeks?|months?|years?)${A}`, (g, st) => { const n = g.n === 'other' ? 2 : num(g.n); return n >= 1 && n <= 99 && setRule(st, { freq: unit(g.u), interval: n }); }],
    [`${B}(?:chaque|tous\\s+les|toutes\\s+les|every|each)\\s+(?<u>jours?|semaines?|mois|ans?|annees?|days?|weeks?|months?|years?)${A}`, (g, st) => setRule(st, { freq: unit(g.u) })],
    [`${B}(?<w>quotidiennement|hebdomadairement|mensuellement|annuellement)${A}`, (g, st) => setRule(st, { freq: { q: 'daily', h: 'weekly', m: 'monthly', a: 'yearly' }[g.w[0]] })],
    // « weekly » peut dire ce qu'est la chose (« Weekly report ») : seulement à la fin, ou devant ce qui dit quand.
    [`${B}(?<w>daily|weekly|bi-?weekly|monthly|yearly|annually)(?=\\s*(?:$|[,;.!?)]|\\d|(?:at|on|from|starting|until|for|@)${A}))`, (g, st) => setRule(st, /^bi/.test(g.w) ? { freq: 'weekly', interval: 2 } : { freq: { d: 'daily', w: 'weekly', m: 'monthly', y: 'yearly', a: 'yearly' }[g.w[0]] })],
    [`${B}(?<n>${NUM})\\s+(?:fois|times)${A}`, (g, st) => { const n = num(g.n); if (!st.rule || st.count || !(n >= 1 && n <= 999)) return false; st.count = n; return true; }],
    // ---------- plusieurs jours ----------
    [`${B}(?:du\\s+|from\\s+)?(?<d1>\\d{1,2})(?:er)?(?:\\s+${MON('m1')})?\\s*(?:au|-|a|to)\\s*(?<d2>\\d{1,2})(?:er)?\\s+${MON('m2')}(?:\\s+(?<y>\\d{4}))?${A}`, (g, st) => span(st, +g.d1, monthOf(g.m1 || g.m2), +g.d2, monthOf(g.m2), +g.y || 0)],
    [`${B}(?:from\\s+)?${MON('m1')}\\s+(?<d1>\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|to|through|until|till)\\s*(?:${MON('m2')}\\s+)?(?<d2>\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(?<y>\\d{4}))?${A}`, (g, st) => span(st, +g.d1, monthOf(g.m1), +g.d2, monthOf(g.m2 || g.m1), +g.y || 0)],
    [`${B}(?:du|from)\\s+${DAYN('a')}\\s+(?:au|to|until|till|through)\\s+${DAYN('b')}${A}`, (g, st) => { const a = nextDow(st.today, dowOf(g.a)); return setDay(st, a, plus(a, (dowOf(g.b) - dowOf(g.a) + 7) % 7)); }],
    // « jusqu'au 20 décembre » : la fin d'une répétition ; sans elle, le dernier jour.
    [`${B}(?:jusqu'(?:au|a|en)|until|till|through)\\s+(?<x>${DATEX}|${DAYW})${A}`, (g, st) => {
      const d = readDate(st, g.x);
      if (!d || d < st.today) return false;
      if (st.rule) { if (st.until) return false; st.until = d; return true; }
      if (st.last) return false;
      st.last = d;
      return true;
    }],
    // ---------- un jour ----------
    ...SINGLE.map(([src, read, guard = '']) => [`${B}${FROM}${DUE}${src}${A}${guard}`, (g, st) => setDay(st, read(g, st))]),
    // « mardi le 15 » : le prochain mardi 15, sinon le prochain 15.
    [`${B}(?:(?:ce|le|this|on)\\s+)?${DAYN('w')}\\s+(?:le\\s+|the\\s+)?(?<d>\\d{1,2})(?:er|st|nd|rd|th)?${A}(?!\\s*(?:h${A}|heures?|:|/|[ap]\\.?m))`, (g, st) => {
      const d = +g.d, dow = dowOf(g.w);
      if (d < 1 || d > 31) return false;
      for (let i = 0; i < 15; i++) { const x = mk(st.today.getFullYear(), st.today.getMonth() + i, d); if (x.getDate() === d && x >= st.today && x.getDay() === dow) return setDay(st, x); }
      return setDay(st, monthDay(st, d));
    }],
    [`${B}(?:dans|in)\\s+(?<n>${NUM})\\s+(?<u>jours?|semaines?|mois|ans|annees|days?|weeks?|months?|years?)${A}`, (g, st) => {
      const n = num(g.n), u = unit(g.u);
      return n >= 0 && n <= 999 && setDay(st, u === 'daily' ? plus(st.today, n) : u === 'weekly' ? plus(st.today, 7 * n) : addMonths(st.today, u === 'monthly' ? n : 12 * n));
    }],
    [`${B}(?:dans|in)\\s+(?:(?<n>${NUM})\\s*(?<u>heures?|h|hours?|hrs?|minutes?|min|mins)|(?<half>une\\s+demi-?\\s?heure|half\\s+an\\s+hour))${A}`, (g, st) => {
      const min = g.half ? 30 : /^(?:h|hour|hr)/.test(g.u) ? num(g.n) * 60 : num(g.n);
      if (!(min > 0 && min <= 14 * 1440) || st.day || st.c1) return false;
      const at = new Date(st.now.getTime() + min * 60e3);
      st.day = mk(at.getFullYear(), at.getMonth(), at.getDate());
      st.c1 = { c: { h: at.getHours(), m: at.getMinutes(), sure: true } };
      return true;
    }],
    [`${B}${DUE}(?<w>aujourd'hui|aujourdhui|auj\\.?|today|apres-demain|apres\\s+demain|(?:the\\s+)?day\\s+after\\s+tomorrow|demain|tomorrow|tmrw)${PART}${A}`, (g, st) => {
      if (!setDay(st, plus(st.today, /^(?:apres|the|day)/.test(g.w) ? 2 : /^(?:demain|tomorrow|tmrw)/.test(g.w) ? 1 : 0))) return false;
      if (g.part) st.part ||= partOf(g.part);
      return true;
    }],
    [`${B}(?<w>ce\\s+soir|cette\\s+nuit|ce\\s+matin|cet\\s+apres-midi|cet\\s+apres\\s+midi|tonight|this\\s+(?:morning|afternoon|evening))${A}`, (g, st) => {
      if (!setDay(st, st.today)) return false;
      st.part ||= partOf(/soir|evening|tonight/.test(g.w) ? 'soir' : /nuit/.test(g.w) ? 'nuit' : /matin|morning/.test(g.w) ? 'matin' : 'apres-midi');
      return true;
    }],
    [`${B}(?:(?:la\\s+)?semaine\\s+prochaine|next\\s+week)${A}`, (g, st) => setDay(st, nextDow(st.today, 1))],
    [`${B}(?:(?:le\\s+)?mois\\s+prochain|next\\s+month)${A}`, (g, st) => setDay(st, mk(st.today.getFullYear(), st.today.getMonth() + 1, 1))],
    // La fin de semaine : samedi et dimanche (aujourd'hui, si on y est).
    [`${B}(?:(?:cette|la|en)\\s+fin\\s+de\\s+semaine|(?:ce|le|this|the|on\\s+the)\\s+week-?end)${A}`, (g, st) => {
      const t = st.today, sat = t.getDay() === 6 || t.getDay() === 0 ? t : nextDow(t, 6);
      return setDay(st, sat, sat.getDay() === 6 ? plus(sat, 1) : null);
    }],
    [`${B}${DUE}(?:(?<p>ce|le|this|next|on|coming|this\\s+coming)\\s+)?${DAYN('w')}(?:\\s+(?:prochain|qui\\s+vient))?${PART}${A}`, (g, st) => {
      const dow = dowOf(g.w), here = /^(?:ce|this)$/.test(g.p || '') && st.today.getDay() === dow;
      if (!setDay(st, here ? st.today : nextDow(st.today, dow))) return false;
      if (g.part) st.part ||= partOf(g.part);
      return true;
    }],
    [`${B}${DUE}(?:le|the|on\\s+the)\\s+(?<d>\\d{1,2})(?:er|st|nd|rd|th)?${A}(?!\\s*(?:h${A}|heures?|:|/|-\\s*\\d|[ap]\\.?m|a\\s+\\d{1,2}(?!\\s*(?:h|:|\\d))))`, (g, st) => +g.d >= 1 && +g.d <= 31 && setDay(st, monthDay(st, +g.d))],
    [`${B}(?:toute\\s+la\\s+journee|la\\s+journee\\s+(?:entiere|complete)|all[\\s-]+day)${A}`, (g, st) => !st.allDay && (st.allDay = true)],
    // ---------- la durée, puis l'heure ----------
    [`${B}(?:pendant|durant|duree\\s*:?|for|lasting)\\s+(?<x>${DUR})${A}`, dur],
    [`\\(\\s*(?<x>${DUR})\\s*\\)`, dur],
    [`${B}(?:entre|between)\\s+(?<a>${CLK}|\\d{1,2}(?::[0-5]\\d)?)\\s*(?:et|and|-|a|to)\\s*(?<b>${CLK})${SUFFIX}${A}`, range],
    [`${B}(?:(?:de|from)\\s+)?(?<a>${CLK}|\\d{1,2}(?::[0-5]\\d)?)\\s*(?:-|a|au|jusqu'a|to|until|till)\\s*(?<b>${CLK})${SUFFIX}${A}`, range],
    [`${B}(?:(?:a|vers|des|pour|at|around|by)\\s+|@\\s*)?(?<c>${CLK})${SUFFIX}${A}`, (g, st) => {
      if (st.c1) return false;
      const c = readClock(g.c);
      if (!c) return false;
      st.c1 = { c, hint: hintOf(g.s) };
      return true;
    }],
  ].map(([src, run, kind = 'when']) => [new RegExp(src, 'gu'), run, kind]);
  GRAMMARS.set(en, rules);
  return rules;
}

// ---------- la répétition, au propre ----------
const nthOk = (d, n) => (n > 0 ? Math.ceil(d.getDate() / 7) === n : plus(d, 7).getMonth() !== d.getMonth());
function fits(rule, d) {
  if (rule.days?.length && rule.freq === 'weekly') return rule.days.some((x) => DOW.indexOf(x.day) === d.getDay());
  if (rule.days?.length && rule.freq === 'monthly') return rule.days.some((x) => DOW.indexOf(x.day) === d.getDay() && nthOk(d, x.nth));
  if (rule.monthDays?.length) return rule.monthDays.includes(d.getDate());
  return true;
}
const firstFit = (rule, from) => { for (let i = 0, d = from; i < 400; i++, d = plus(d, 1)) if (fits(rule, d)) return d; return from; };
// La fois d'après : le jour qui suit, à la même place dans la règle.
const nextFit = (rule, d) => (rule.days?.length || rule.monthDays?.length ? firstFit(rule, plus(d, 1)) : rule.freq === 'daily' ? plus(d, 1) : rule.freq === 'weekly' ? plus(d, 7) : addMonths(d, rule.freq === 'monthly' ? 1 : 12));
function ruleOut(rule, day, st) {
  const out = { '@type': 'RecurrenceRule', frequency: rule.freq };
  if (rule.interval > 1) out.interval = rule.interval;
  if (rule.freq === 'weekly') out.byDay = [...new Set((rule.days?.length ? rule.days.map((x) => x.day) : [DOW[day.getDay()]]))].sort((a, b) => DOW.indexOf(a) - DOW.indexOf(b)).map((d) => ({ '@type': 'NDay', day: d }));
  else if (rule.freq === 'monthly' && rule.days?.length) out.byDay = rule.days.map((x) => ({ '@type': 'NDay', day: x.day, nthOfPeriod: x.nth }));
  else if (rule.freq === 'monthly') out.byMonthDay = rule.monthDays?.length ? rule.monthDays : [day.getDate()];
  if (st.count) out.count = st.count;
  else if (st.until && st.until >= day) out.until = `${st.until.getFullYear()}-${String(st.until.getMonth() + 1).padStart(2, '0')}-${String(st.until.getDate()).padStart(2, '0')}T23:59:59`;
  return out;
}

// ---------- le titre ----------
const CONNECT = /(?:[\s,;:\-–—/|]|\s+(?:à|le|pour|vers|dès|de|du|at|on|by|for|the|from|starting))+$/iu;
const tidy = (s) => s.replace(/\s+/g, ' ').replace(/\s+([,.)\]])/g, '$1').replace(/([(\[])\s+/g, '$1').replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+/g, ' ').trim()
  .replace(/^[\s,;:.\-–—/|]+/u, '').replace(CONNECT, '').trim();

// « text » : la ligne ; « now » : maintenant ; « en » : la page est en anglais (« 12/03 » est alors le 3 décembre) ; « task » : une
// tâche (une échéance : ni fin, ni durée, ni lieu). Rend { title, place, start, end, allDay, rule, said } : « start » est nul si rien
// ne dit quand ; « end » est le dernier jour (compris) d'un événement de journées entières ; « said » : les morceaux compris, [de, à].
export function readLine(text, now = new Date(), { en = false, task = false } = {}) {
  const src = String(text ?? '').slice(0, 1000), low = fold(src), today = mk(now.getFullYear(), now.getMonth(), now.getDate());
  const st = { now, today, en, task, day: null, last: null, c1: null, c2: null, minutes: 0, part: null, rule: null, count: 0, until: null, allDay: false };
  // Ce qu'une règle a compris est masqué pour les suivantes : « 8 h 10 fois » laisse « 8 h » à l'heure, et non « 8 h 10 ».
  const taken = new Uint8Array(low.length), said = [];
  let seen = low;
  for (const [re, run, kind] of grammar(!!en)) {
    let more = false;
    for (const m of seen.matchAll(re)) {
      const from = m.index, to = from + m[0].length, r = to > from && run(m.groups || {}, st);
      if (!r) continue;
      taken.fill(1, from, to); more = true;
      if (kind !== 'keep' && r !== 'keep') said.push([from, to]);
    }
    if (more) { seen = ''; for (let i = 0; i < low.length; i++) seen += taken[i] ? '\u0001' : low[i]; }
  }
  // Le jour : celui qui est dit ; sinon celui de la répétition ; sinon aujourd'hui (demain, si l'heure dite est passée).
  const rule = st.rule;
  let day = st.day, at1 = st.allDay ? null : st.c1 ? clockAt(st.c1.c, st.c1.hint || st.part?.[1]) : st.part ? [st.part[0], 0] : null;
  const told = !!day;
  if (!day && (rule || at1 || st.last || st.allDay)) day = rule ? firstFit(rule, today) : today;
  if (day && rule && told) day = firstFit(rule, day);
  const moment = (d) => (at1 ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), at1[0], at1[1]) : d);
  if (day && !told && at1 && moment(day) <= now) day = rule ? nextFit(rule, day) : plus(day, 1);
  // Rien ne dit quand : c'est un titre, tel quel.
  if (!day) said.length = 0;
  const cut = new Uint8Array(src.length);
  for (const [a, b] of said) cut.fill(1, a, b);
  let title = '';
  for (let i = 0; i < src.length; i++) title += cut[i] ? ' ' : src[i];
  title = tidy(title);
  // La ligne commençait par une majuscule, que la date a emportée : le titre la reprend (pas « iPhone », écrit ainsi exprès).
  if (/^\s*\p{Lu}/u.test(src) && /^\p{Ll}[\p{Ll}\p{N}'’-]*(?:\s|$)/u.test(title)) title = title.charAt(0).toLocaleUpperCase() + title.slice(1);
  let place = '';
  const atSign = task ? null : /(?:^|\s)@\s*/u.exec(title);
  if (atSign) { place = tidy(title.slice(atSign.index + atSign[0].length)); title = tidy(title.slice(0, atSign.index)); }
  if (!day) return { title, place, start: null, end: null, allDay: false, rule: null, said: [] };
  let start = moment(day), end;
  if (!at1) end = st.last && st.last > day ? st.last : day;
  else {
    if (st.c2) {
      const b = clockAfter(st.c2.c, at1, st.c2.hint || st.part?.[1]);
      end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), b[0], b[1]);
      if (end <= start) end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, b[0], b[1]);
    } else end = new Date(start.getTime() + (st.minutes || 60) * 60e3);
    if (st.last && st.last > day) end = new Date(st.last.getFullYear(), st.last.getMonth(), st.last.getDate(), end.getHours(), end.getMinutes());
  }
  if (task) end = start;
  return { title, place, start, end, allDay: !at1, rule: rule ? ruleOut(rule, day, st) : null, said: said.sort((a, b) => a[0] - b[0]) };
}
