// Des messages de réservation comme en envoient les compagnies (schema.org), pour les essais : un vol et un hôtel (JSON-LD), un
// colis (JSON-LD écrit en entités, dans un commentaire), une table au restaurant (microdonnées).
export const ld = (x) => `<script type="application/ld+json">${JSON.stringify(x)}</script>`;
export const FLIGHT = {
  '@context': 'http://schema.org', '@type': 'FlightReservation', reservationNumber: 'RXJ34P', reservationStatus: 'http://schema.org/ReservationConfirmed',
  underName: { '@type': 'Person', name: 'Camille Tremblay' },
  reservationFor: { '@type': 'Flight', flightNumber: '870', airline: { '@type': 'Airline', name: 'Air Canada', iataCode: 'AC' },
    departureAirport: { '@type': 'Airport', name: 'Montréal-Trudeau', iataCode: 'YUL' }, departureTime: '2027-03-14T18:30:00-04:00',
    arrivalAirport: { '@type': 'Airport', name: 'Paris-Charles de Gaulle', iataCode: 'CDG' }, arrivalTime: '2027-03-15T07:45:00+01:00' },
};
export const HOTEL = {
  '@context': 'http://schema.org', '@type': 'LodgingReservation', reservationNumber: 'H-77',
  reservationFor: { '@type': 'LodgingBusiness', name: 'Hôtel du Parc', address: { '@type': 'PostalAddress', streetAddress: '12 rue des Lilas', addressLocality: 'Paris', addressCountry: 'FR' } },
  checkinDate: '2027-03-15T15:00:00+01:00', checkoutDate: '2027-03-18T11:00:00+01:00',
};
export const PARCEL = {
  '@context': 'http://schema.org', '@type': 'ParcelDelivery', trackingNumber: '1Z999AA10123456784', trackingUrl: 'https://suivi.exemple.test/1Z999AA10123456784',
  carrier: { '@type': 'Organization', name: 'UPS' }, itemShipped: { '@type': 'Product', name: 'Le Petit Prince' },
  partOfOrder: { '@type': 'Order', orderNumber: 'C-1024', merchant: { '@type': 'Organization', name: 'Librairie Roy' } }, expectedArrivalUntil: '2027-03-10',
};
export const TRIP_HTML = `<html><head>${ld([FLIGHT, HOTEL])}</head><body><p>Votre voyage est confirmé.</p></body></html>`;
export const PARCEL_HTML = `<html><body><p>Votre colis est en route.</p><script type=application/ld+json><!-- ${JSON.stringify(PARCEL).replace(/"/g, '&quot;')} --></script></body></html>`;
export const MICRO_HTML = `<div itemscope itemtype="http://schema.org/FoodEstablishmentReservation"><meta itemprop="reservationNumber" content="T-55">
<link itemprop="reservationStatus" href="http://schema.org/ReservationConfirmed"><p>Votre table est réservée chez
<span itemprop="reservationFor" itemscope itemtype="http://schema.org/FoodEstablishment"><span itemprop="name">Chez Léo</span>,
<span itemprop="address" itemscope itemtype="http://schema.org/PostalAddress"><span itemprop="streetAddress">4 rue Saint-Paul</span>,
<span itemprop="addressLocality">Québec</span></span></span>, le <time itemprop="startTime" datetime="2027-02-20T19:00:00-05:00">20 février à 19 h</time>,
pour <span itemprop="partySize">4</span> personnes.</p></div>`;
