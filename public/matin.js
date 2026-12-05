// La journée d'une personne : ses bornes dans son fuseau, et ce qu'en dit le résumé du matin (voir lib/watch.js). « Ma journée »
// (journee.js) et Home Assistant (lib/local.js) s'en servent aussi. Rien ici ne dépend du navigateur.
import { durationMs, wall, wallToUtc, zoneOf } from './ical.js';
import { wallNow } from './afaire.js';

// Minuit dans le fuseau, en millisecondes : aujourd'hui, ou « shift » jours plus tard.
export function dayStart(zone, ms = Date.now(), shift = 0) {
  const day = new Date(Date.parse(wallNow(zone, ms).slice(0, 10) + 'T00:00:00Z') + shift * 86400e3).toISOString().slice(0, 19);
  return wallToUtc(day, zoneOf(zone) || { name: 'Etc/UTC' }) ?? wall(day);
}
// Le début et la fin d'un événement, en millisecondes ; une journée entière, dans le fuseau de la personne.
export function spanIn(e, zone) {
  const z = (!e.showWithoutTime && e.timeZone) || zone, start = e.utcStart && !e.showWithoutTime ? Date.parse(e.utcStart) : wallToUtc(String(e.start || '').slice(0, 19), zoneOf(z) || { name: 'Etc/UTC' }) ?? wall(e.start);
  return { start, end: start + (durationMs(e.duration) || 0), allDay: !!e.showWithoutTime };
}

// « 07:00 » : l'heure choisie pour le résumé ; « off », ou rien : pas de résumé.
export const MORNING = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const MORNINGS = ['06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '09:30', '10:00'];
// Le jour (« 2026-12-05 ») si c'est le moment de l'envoyer, sinon rien. Trois heures plus tard, il est trop tard : un serveur
// arrêté toute la matinée ne l'envoie pas l'après-midi.
export function morningDue(hour, zone, ms = Date.now()) {
  if (!MORNING.test(hour || '')) return '';
  const now = wallNow(zone, ms), at = Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3)), cur = Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16));
  return cur >= at && cur < at + 180 ? now.slice(0, 10) : '';
}

const WORDS = {
  fr: { title: 'Votre journée', none: 'Rien de prévu aujourd’hui.', day: 'toute la journée', untitled: '(sans titre)',
    events: (n) => (n > 1 ? `${n} événements` : '1 événement'), first: (h) => `le premier à ${h}`, more: (n) => `et ${n} autre${n > 1 ? 's' : ''}`,
    tasks: (n, late) => `${n > 1 ? `${n} tâches` : '1 tâche'} à faire${late ? (late === n ? ', en retard' : `, dont ${late} en retard`) : ''}`,
    todos: (n) => `${n > 1 ? `${n} courriels` : '1 courriel'} « À faire »`, nudges: (n) => `${n > 1 ? `${n} relances` : '1 relance'} sans réponse`,
    unread: (n) => `${n > 1 ? `${n} courriels non lus` : '1 courriel non lu'}` },
  en: { title: 'Your day', none: 'Nothing planned today.', day: 'all day', untitled: '(untitled)',
    events: (n) => (n > 1 ? `${n} events` : '1 event'), first: (h) => `the first at ${h}`, more: (n) => `and ${n} more`,
    tasks: (n, late) => `${n > 1 ? `${n} tasks` : '1 task'} to do${late ? (late === n ? ', overdue' : `, ${late} overdue`) : ''}`,
    todos: (n) => `${n > 1 ? `${n} emails` : '1 email'} marked “To do”`, nudges: (n) => `${n > 1 ? `${n} follow-ups` : '1 follow-up'} without a reply`,
    unread: (n) => `${n > 1 ? `${n} unread emails` : '1 unread email'}` },
};
const FEW = 3;
// Le résumé : « Votre journée · jeudi 5 décembre » / « 3 événements : 09 h 30 Dentiste, … ». « day » : ce que rend la journée de la
// personne (voir lib/watch.js) ; « names » : les titres des événements peuvent paraître (l'appareil montre au moins l'objet d'un courriel).
export function morningText(day, { lang = 'fr', zone = 'Etc/UTC', names = true, now = Date.now() } = {}) {
  const w = WORDS[lang] || WORDS.fr, loc = lang === 'en' ? 'en-CA' : 'fr-CA';
  const hour = (ms) => new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(ms);
  const date = new Intl.DateTimeFormat(loc, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone }).format(now);
  const events = [...day.events].sort((a, b) => (a.allDay === b.allDay ? a.start - b.start : a.allDay ? -1 : 1));
  const name = (e) => String(e.title || '').replace(/\s+/g, ' ').trim().slice(0, 60) || w.untitled;
  const lines = [];
  if (events.length) {
    const timed = events.find((e) => !e.allDay);
    lines.push(names
      ? `${w.events(events.length)} : ${events.slice(0, FEW).map((e) => `${e.allDay ? w.day : hour(e.start)} ${name(e)}`).join(', ')}${events.length > FEW ? ' ' + w.more(events.length - FEW) : ''}`
      : `${w.events(events.length)}${timed ? ', ' + w.first(hour(timed.start)) : ''}`);
  }
  const late = day.tasks.filter((x) => x.late).length;
  if (day.tasks.length) lines.push(w.tasks(day.tasks.length, late));
  if (day.todos) lines.push(w.todos(day.todos));
  if (day.nudges) lines.push(w.nudges(day.nudges));
  if (day.unread) lines.push(w.unread(day.unread));
  const top = `${w.title} · ${date}`;
  return { title: top, body: lines.length ? lines.join('\n') : w.none };
}

// Les expéditeurs suivis (Home Assistant) : « colis@poste.ca, @amazon.ca, amazon.ca », une adresse ou un domaine.
export const followedOf = (text) => [...new Set(String(text || '').toLowerCase().split(/[\s,;]+/).map((x) => x.replace(/^@/, '')).filter((x) => /^[^\s@]*@?[a-z0-9.-]+\.[a-z]{2,}$/.test(x)))].slice(0, 50);
export const followed = (list, addr) => { const a = String(addr || '').toLowerCase(), dom = a.split('@')[1] || ''; return list.some((x) => (x.includes('@') ? a === x : dom === x || dom.endsWith('.' + x))); };
