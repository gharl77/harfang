// Le moment dont parle un message (« mardi 8 décembre à 14 h », « Dec. 8 at 2:30 pm ») : de quoi proposer un événement. Ce n'est
// qu'une proposition : la personne voit la date, et la change. Rien ici ne dépend du navigateur.
const bare = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[   ]/g, ' ').replace(/[’‘]/g, "'").replace(/[–—]/g, '-');
const MONTHS = [['janvier', 'janv', 'january', 'jan'], ['fevrier', 'fevr', 'fev', 'february', 'feb'], ['mars', 'march', 'mar'], ['avril', 'avr', 'april', 'apr'], ['mai', 'may'], ['juin', 'june', 'jun'], ['juillet', 'juil', 'july', 'jul'], ['aout', 'august', 'aug'], ['septembre', 'sept', 'september', 'sep'], ['octobre', 'october', 'oct'], ['novembre', 'november', 'nov'], ['decembre', 'december', 'dec']];
const DAYS = [['dimanche', 'sunday', 'dim', 'sun'], ['lundi', 'monday', 'lun', 'mon'], ['mardi', 'tuesday', 'tues', 'tue'], ['mercredi', 'wednesday', 'mer', 'wed'], ['jeudi', 'thursday', 'jeu', 'thurs', 'thur', 'thu'], ['vendredi', 'friday', 'ven', 'fri'], ['samedi', 'saturday', 'sam', 'sat']];
const any = (list) => list.flat().sort((a, b) => b.length - a.length).join('|');
const month = (w) => MONTHS.findIndex((l) => l.includes(w.replace(/\.$/, ''))) , dow = (w) => DAYS.findIndex((l) => l.includes(w.replace(/\.$/, '')));
const M = `(${any(MONTHS)})\\.?`, D = `(?:(?:${any(DAYS)})\\.?,? +)?`, LONG = DAYS.map((l) => l.slice(0, 2)), BEFORE = '(?<![\\p{L}\\p{N}])', AFTER = '(?![\\p{L}\\p{N}])';
const DATES = [
  [new RegExp(`${BEFORE}${D}(?:le +)?(\\d{1,2})(?:er|e|st|nd|rd|th)? +(?:de +|of +)?${M}(?:,? +(\\d{4}))?${AFTER}`, 'gu'), (m) => ({ d: +m[1], m: month(m[2]), y: +m[3] || 0 })],
  [new RegExp(`${BEFORE}${D}${M} +(\\d{1,2})(?:st|nd|rd|th)?(?:,? +(\\d{4}))?${AFTER}(?! *h)`, 'gu'), (m) => ({ d: +m[2], m: month(m[1]), y: +m[3] || 0 })],
  [new RegExp(`${BEFORE}(20\\d{2})-(\\d{2})-(\\d{2})${AFTER}`, 'gu'), (m) => ({ d: +m[3], m: +m[2] - 1, y: +m[1] })],
  [new RegExp(`${BEFORE}(\\d{1,2})/(\\d{1,2})/(20\\d{2}|\\d{2})${AFTER}`, 'gu'), (m, en) => { const [a, b] = [+m[1], +m[2]], y = +m[3] < 100 ? 2000 + +m[3] : +m[3], first = a > 12 ? 'd' : b > 12 ? 'm' : en ? 'm' : 'd'; return first === 'd' ? { d: a, m: b - 1, y } : { d: b, m: a - 1, y }; }],
  [new RegExp(`${BEFORE}(aujourd'hui|ce soir|today|tonight|apres-demain|demain|tomorrow)${AFTER}`, 'gu'), (m) => ({ rel: /^(apres)/.test(m[1]) ? 2 : /^(demain|tomorrow)/.test(m[1]) ? 1 : 0 })],
  // Un jour de la semaine seul ne dit pas grand-chose : il lui faut une heure.
  [new RegExp(`${BEFORE}(?:(?:ce|le|this|next|on) +)?(${any(LONG)})(?: +(prochain|qui vient))?${AFTER}`, 'gu'), (m) => ({ dow: dow(m[1]), timed: true })],
];
const CLOCK = `(?:(\\d{1,2}) *(?:h(?:eures?|rs?)?) *([0-5]\\d)?|(\\d{1,2})(?:[:.]([0-5]\\d))? *(a\\.?m\\.?|p\\.?m\\.?)|(\\d{1,2}):([0-5]\\d)|(midi|noon|minuit|midnight))(?![\\p{L}\\p{N}:])`;
const TIME = new RegExp(`${BEFORE}${CLOCK}`, 'u'), RANGE = new RegExp(`${BEFORE}${CLOCK} *(?:-|a|au?x?|et|to|until|jusqu'a) *${CLOCK}`, 'u');
function clock(m, i) {
  const [a, b, c, d, half, e, f, word] = m.slice(i, i + 8);
  if (word) return /^mi(?:di)$|noon/.test(word) ? [12, 0] : [0, 0];
  if (c !== undefined) { const pm = /^p/.test(half), hh = +c % 12 + (pm ? 12 : 0); return +c >= 1 && +c <= 12 ? [hh, +d || 0] : null; }
  const hh = +(a ?? e), mm = +(b ?? f ?? 0);
  return hh <= 24 ? [hh % 24, mm] : null;
}
// L'heure qui accompagne une date : juste après elle, sinon juste avant.
function timeNear(text, from, to) {
  for (const part of [text.slice(to, to + 46).split(/[\n;]|\. /)[0], text.slice(Math.max(0, from - 34), from).split(/[\n;]|\. /).at(-1)]) {
    const r = RANGE.exec(part), one = r ? null : TIME.exec(part), a = r ? clock(r, 1) : one && clock(one, 1), b = r ? clock(r, 9) : null;
    if (a) return { a, b };
  }
  return null;
}
// Ce qui est cité, ou l'en-tête d'un message repris, parle d'un autre moment.
const QUOTED = /^(?:>|-{2,} ?(?:message d.origine|original message|forwarded message|message transfere)|_{10,}|(?:de|from|envoye|sent|date) ?: ?.+|(?:le|on) .{6,120}(?:a ecrit|wrote) ?: ?$|(?:le|on) .{6,90}<[^>]+@[^>]+>)/m;
// « base » : quand le message a été reçu ; « en » : s'il est lu en anglais. Rend { start, end, allDay }, ou rien.
export function findMoment(said, base, en = false) {
  let text = bare(String(said ?? '').slice(0, 60000));
  const cut = QUOTED.exec(text);
  if (cut) text = text.slice(0, cut.index);
  const today = new Date(base.getFullYear(), base.getMonth(), base.getDate()), found = [];
  for (const [re, read] of DATES) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const r = read(m, en);
      let day = null;
      if (r.rel != null) day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + r.rel);
      else if (r.dow != null) day = r.dow < 0 ? null : new Date(today.getFullYear(), today.getMonth(), today.getDate() + (((r.dow - today.getDay() + 7) % 7) || 7));
      else if (r.m >= 0 && r.m < 12 && r.d >= 1 && r.d <= 31) {
        day = new Date(r.y || today.getFullYear(), r.m, r.d);
        if (day.getDate() !== r.d) day = null;
        // Sans année, c'est la prochaine fois ; à moins qu'elle ne soit passée depuis peu : on parle alors de celle-là.
        else if (!r.y && today - day > 120 * 86400e3) day = new Date(today.getFullYear() + 1, r.m, r.d);
      }
      if (!day || day < today || day - today > 800 * 86400e3) continue;
      const time = timeNear(text, m.index, m.index + m[0].length);
      if (r.timed && !time) continue;
      found.push({ at: m.index, day, time, weak: !!(r.timed || r.rel != null) });
    }
  }
  // Une date avec son heure l'emporte sur une date seule ; une date dite en entier, sur « demain » ou « jeudi ».
  const best = found.sort((x, y) => (!!y.time - !!x.time) || (x.weak - y.weak) || x.at - y.at)[0];
  if (!best) return null;
  const on = ([hh, mm]) => new Date(best.day.getFullYear(), best.day.getMonth(), best.day.getDate(), hh, mm);
  if (!best.time) return { start: best.day, end: best.day, allDay: true };
  const start = on(best.time.a);
  let end = best.time.b ? on(best.time.b) : null;
  if (end && end <= start) end = new Date(end.getTime() + (best.time.b[0] < 12 && best.time.a[0] < 12 ? 12 * 3600e3 : 86400e3));
  return { start, end: end && end - start < 14 * 3600e3 ? end : new Date(start.getTime() + 3600e3), allDay: false };
}
