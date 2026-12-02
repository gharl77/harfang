// Les réservations et les colis que décrit un message, comme Gmail les lit (schema.org) : vol, hôtel, restaurant, spectacle,
// voiture, train, autobus, colis. L'expéditeur les écrit pour les machines (JSON-LD, ou microdonnées dans le HTML) ; Harfang en
// fait une carte au-dessus du message, avec « Ajouter à l'agenda » ou « Suivre le colis ». Le message n'est pas modifié.
// jsonLdIn et cardsOf ne dépendent pas du navigateur ; microdataIn lit un document déjà analysé.

const SCRIPT = /<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi;
const ENTITIES = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ' };
const unescape = (s) => s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, k) => (k[0] === '#' ? String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : Number(k.slice(1))) : ENTITIES[k.toLowerCase()] ?? m));
const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : x && typeof x === 'object' ? (Array.isArray(x['@graph']) ? x['@graph'].flatMap(flat) : [x]) : []);

// Les objets JSON-LD écrits dans le HTML d'un message.
export function jsonLdIn(html) {
  const out = [];
  for (const m of String(html || '').slice(0, 3_000_000).matchAll(SCRIPT)) {
    const raw = m[1].trim().replace(/^<!--|-->$/g, '').replace(/^\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>$/g, '').trim();
    for (const text of [raw, unescape(raw)]) { try { out.push(JSON.parse(text)); break; } catch { /* mal écrit */ } }
  }
  return out.flatMap(flat);
}

// Les objets décrits en microdonnées (itemscope, itemtype, itemprop) dans un document.
export function microdataIn(doc) {
  const value = (c) => String(c.getAttribute('content') ?? (['A', 'LINK', 'AREA'].includes(c.tagName) ? c.getAttribute('href') : ['IMG', 'AUDIO', 'VIDEO', 'SOURCE'].includes(c.tagName) ? c.getAttribute('src')
    : c.tagName === 'TIME' ? c.getAttribute('datetime') || c.textContent : c.textContent) ?? '').replace(/\s+/g, ' ').trim();
  const item = (el, depth) => {
    const o = { '@type': (el.getAttribute('itemtype') || '').trim().split(/\s+/)[0] };
    const walk = (n) => {
      for (const c of n.children) {
        const props = (c.getAttribute('itemprop') || '').trim().split(/\s+/).filter(Boolean), scoped = c.hasAttribute('itemscope');
        if (props.length) { const v = scoped ? (depth < 6 ? item(c, depth + 1) : {}) : value(c); for (const k of props) if (!(k in o)) o[k] = v; }
        if (!scoped) walk(c);
      }
    };
    walk(el);
    return o;
  };
  return [...doc.querySelectorAll('[itemscope][itemtype]')].filter((el) => !el.hasAttribute('itemprop')).slice(0, 20).map((el) => item(el, 0));
}

const one = (v) => (Array.isArray(v) ? v[0] : v);
const typeOf = (o) => String(one(o?.['@type']) || '').replace(/^https?:\/\/schema\.org\//i, '');
const text = (v) => { v = one(v); return v == null ? '' : typeof v === 'object' ? text(v.name ?? v['@value'] ?? '') : String(v).replace(/\s+/g, ' ').trim(); };
const code = (v) => { v = one(v); return v && typeof v === 'object' ? text(v.iataCode) || text(v.name) : text(v); };
function addressOf(a) {
  a = one(a);
  if (!a) return '';
  if (typeof a !== 'object') return text(a);
  return [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode, a.addressCountry].map(text).filter(Boolean).join(', ');
}
const placeOf = (p) => { p = one(p); return !p ? '' : typeof p === 'object' ? [text(p.name), addressOf(p.address)].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join(', ') : text(p); };
// Une date ou une heure : une date seule reste une date ; une heure sans fuseau est l'heure du lieu, prise telle quelle.
const DATE = /^\d{4}-\d{2}-\d{2}$/, STAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const when = (v) => { const s = text(v); return DATE.test(s) || (STAMP.test(s) && !Number.isNaN(Date.parse(s.replace(' ', 'T')))) ? s.replace(' ', 'T') : ''; };
const web = (u) => (/^https?:\/\/[^\s"<>]+$/i.test(text(u)) ? text(u) : '');
const CANCELLED = /cancel/i;

// Les cartes : { kind, name, from, to, where, start, end, allDay, ref, party, tracking, carrier, url, cancelled }. Au plus six.
export function cardsOf(objects) {
  const out = [], seen = new Set();
  for (const o of objects) {
    const card = cardOf(o);
    if (!card) continue;
    const key = JSON.stringify([card.kind, card.name, card.start, card.ref, card.tracking]);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(card);
    if (out.length === 6) break;
  }
  return out;
}
function cardOf(o) {
  const type = typeOf(o), r = one(o.reservationFor) || {}, ref = text(o.reservationNumber) || text(o.reservationId), cancelled = CANCELLED.test(text(o.reservationStatus));
  const base = { ref, cancelled };
  switch (type) {
    case 'FlightReservation': {
      const airline = code(r.airline), number = text(r.flightNumber);
      const name = number ? (airline && !number.toUpperCase().startsWith(airline.toUpperCase()) ? `${airline} ${number}` : number) : airline;
      return { ...base, kind: 'flight', name, from: code(r.departureAirport), to: code(r.arrivalAirport), where: placeOf(r.departureAirport), start: when(r.departureTime), end: when(r.arrivalTime) };
    }
    case 'LodgingReservation':
      return { ...base, kind: 'hotel', name: text(r.name), where: placeOf(r), start: when(o.checkinTime || o.checkinDate).slice(0, 10), end: when(o.checkoutTime || o.checkoutDate).slice(0, 10), allDay: true };
    case 'FoodEstablishmentReservation':
      return { ...base, kind: 'food', name: text(r.name), where: placeOf(r), start: when(o.startTime), end: when(o.endTime), party: Number(text(o.partySize)) || 0 };
    case 'EventReservation':
      return { ...base, kind: 'event', name: text(r.name), where: placeOf(r.location), start: when(r.startDate || o.startDate), end: when(r.endDate) };
    case 'RentalCarReservation':
      return { ...base, kind: 'car', name: text(r.name) || [text(r.brand), text(r.model)].filter(Boolean).join(' ') || text(o.provider), where: placeOf(o.pickupLocation), start: when(o.pickupTime), end: when(o.dropoffTime) };
    case 'TrainReservation':
    case 'BusReservation': {
      const train = type === 'TrainReservation';
      return { ...base, kind: train ? 'train' : 'bus', name: text(train ? r.trainNumber || r.trainName : r.busNumber || r.busName),
        from: placeOf(train ? r.departureStation : r.departureBusStop), to: placeOf(train ? r.arrivalStation : r.arrivalBusStop),
        where: placeOf(train ? r.departureStation : r.departureBusStop), start: when(r.departureTime), end: when(r.arrivalTime) };
    }
    case 'Event': case 'MusicEvent': case 'TheaterEvent': case 'SportsEvent': case 'ScreeningEvent': case 'ComedyEvent': case 'Festival':
      return text(o.name) && when(o.startDate) ? { ...base, kind: 'event', name: text(o.name), where: placeOf(o.location), start: when(o.startDate), end: when(o.endDate) } : null;
    case 'ParcelDelivery': {
      const order = one(o.partOfOrder) || {}, carrier = text(o.carrier) || text(o.provider);
      return { kind: 'parcel', name: text(o.itemShipped) || text(order.merchant) || text(o.provider), carrier, tracking: text(o.trackingNumber), url: web(o.trackingUrl),
        ref: text(order.orderNumber), start: when(o.expectedArrivalUntil || o.expectedArrivalFrom).slice(0, 10), cancelled: false };
    }
    default: return null;
  }
}
