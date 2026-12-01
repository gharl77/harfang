// L'adresse d'une réunion en ligne, là où on la met d'ordinaire : à part, dans le lieu ou dans la description. Rien ici ne dépend du
// navigateur.
const KNOWN = [
  ['Teams', /^teams\.(?:microsoft|live)\.com$/, /^\/(?:l\/meetup-join|meet|dl\/launcher)\b/],
  ['Zoom', /(?:^|\.)zoom(?:gov)?\.(?:us|com)$/, /^\/(?:j|w|my|s|wc)\//],
  ['Google Meet', /^meet\.google\.com$/, /^\/(?:[a-z]{3,4}-[a-z]{3,4}|lookup\/)/],
  ['Webex', /(?:^|\.)webex\.com$/, /\/(?:meet|join|j\.php|wbxmjs|m\/)/],
  ['Jitsi', /^(?:meet\.jit\.si|8x8\.vc)$/, /^\/./],
  ['Whereby', /(?:^|\.)whereby\.com$/, /^\/./],
  ['GoTo', /(?:^|\.)gotomeeting\.com$|^meet\.goto\.com$|^gotomeet\.me$/, /^\/./],
  ['RingCentral', /^(?:v|meetings)\.ringcentral\.com$/, /^\/./],
  ['Skype', /^(?:join\.skype\.com|meet\.lync\.com)$/, /^\/./],
  ['FaceTime', /^facetime\.apple\.com$/, /^\/join/],
  ['Chime', /(?:^|\.)chime\.aws$/, /^\/./],
  // Les logiciels qu'on héberge soi-même (Jitsi, BigBlueButton, Nextcloud Talk…) se reconnaissent à leur adresse.
  ['', /^(?:meet|jitsi|visio|webconf|bbb|bigbluebutton|talk)\.[\w-]+\.[\w.-]+$/, /^\/./],
  ['Nextcloud Talk', /./, /^\/(?:index\.php\/)?call\/[a-z0-9]{6,}$/],
];
const read = (s) => { try { const u = new URL(s); return u.protocol === 'https:' && !u.username && !u.password ? u : null; } catch { return null; } };
// Outlook enrobe les adresses des messages reçus : on lit celle qui est dedans.
const bare = (u) => (u && /\.safelinks\.protection\.outlook\.com$/i.test(u.hostname) ? read(u.searchParams.get('url')) || u : u);
const named = (u) => KNOWN.find(([, host, path]) => host.test(u.hostname.toLowerCase()) && path.test(u.pathname));
export function meetingIn(text) {
  for (const [m] of String(text || '').slice(0, 60000).matchAll(/https:\/\/[^\s<>"'\\^`{|}]+/gi)) {
    const u = bare(read(m.replace(/&amp;/g, '&').replace(/[).,;:!?\]»]+$/, ''))), k = u && named(u);
    if (k) return { url: u.href, host: u.hostname, name: k[0] };
  }
  return null;
}
export function meetingOf(e) {
  for (const v of Object.values(e?.virtualLocations || {})) { const u = bare(read(v?.uri)); if (u) return { url: u.href, host: u.hostname, name: named(u)?.[0] || '' }; }
  return meetingIn([...Object.values(e?.locations || {}).map((l) => `${l?.name || ''} ${l?.description || ''}`), e?.description || ''].join('\n'));
}
