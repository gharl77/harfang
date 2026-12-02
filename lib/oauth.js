// Connexion par un fournisseur (OAuth 2, code d'autorisation avec PKCE) pour les comptes de courriel.
export function createOauth({ HttpError }) {
  // Ces fournisseurs n'acceptent plus de mot de passe : la personne s'identifie chez eux, qui remettent à
  // Harfang un jeton. Il faut pour cela enregistrer Harfang comme application chez le fournisseur
  // (identifiant dans les variables d'environnement) et indiquer l'adresse publique de Harfang.
  const PUBLIC_URL = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const on = (v) => /^(1|on|oui|yes|true)$/i.test(String(v || '').trim());
  const OAUTH = {};
  if (PUBLIC_URL) {
    const e = process.env;
    if (e.OAUTH_MICROSOFT_CLIENT_ID) OAUTH.microsoft = { label: 'Outlook.com, Hotmail, Microsoft 365', clientId: e.OAUTH_MICROSOFT_CLIENT_ID, secret: e.OAUTH_MICROSOFT_CLIENT_SECRET || '',
      auth: `https://login.microsoftonline.com/${e.OAUTH_MICROSOFT_TENANT || 'common'}/oauth2/v2.0/authorize`, token: `https://login.microsoftonline.com/${e.OAUTH_MICROSOFT_TENANT || 'common'}/oauth2/v2.0/token`,
      scope: 'offline_access openid email https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send', imapHost: 'outlook.office365.com', smtpHost: 'smtp.office365.com' };
    if (e.OAUTH_GOOGLE_CLIENT_ID) {
      // Agenda et contacts Google, si l'administrateur le demande (OAUTH_GOOGLE_AGENDA=on) : Google les sert en CalDAV et en CardDAV,
      // au même jeton que le courriel. Son projet Google Cloud doit alors offrir ces deux API ; la personne peut refuser l'une ou l'autre.
      const dav = on(e.OAUTH_GOOGLE_AGENDA) ? { calScope: 'https://www.googleapis.com/auth/calendar', cardScope: 'https://www.googleapis.com/auth/carddav',
        calUrl: (email) => `https://apidata.googleusercontent.com/caldav/v2/${encodeURIComponent(email).replace('%40', '@')}/user`, cardUrl: () => 'https://www.googleapis.com/.well-known/carddav' } : null;
      OAUTH.google = { label: 'Gmail (connexion Google)', clientId: e.OAUTH_GOOGLE_CLIENT_ID, secret: e.OAUTH_GOOGLE_CLIENT_SECRET || '',
        auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'https://mail.google.com/ openid email' + (dav ? ` ${dav.calScope} ${dav.cardScope}` : ''),
        extra: { access_type: 'offline', prompt: 'consent' }, imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com', ...(dav ? { dav } : {}) };
    }
    // Fournisseur d'essai, pour les contrôles automatiques seulement.
    const tdav = e.OAUTH_TEST_DAV ? { calScope: 'agenda', cardScope: 'contacts', calUrl: () => e.OAUTH_TEST_DAV, cardUrl: () => e.OAUTH_TEST_DAV } : null;
    if (e.OAUTH_TEST_AUTH) OAUTH.essai = { label: 'Fournisseur d’essai', clientId: 'harfang-essai', secret: '', auth: e.OAUTH_TEST_AUTH, token: e.OAUTH_TEST_TOKEN, scope: 'openid email' + (tdav ? ' agenda contacts' : ''), ...(tdav ? { dav: tdav } : {}), imapHost: '127.0.0.1', imapPort: Number(e.OAUTH_TEST_IMAP_PORT), imapSecurity: 'none', smtpHost: '127.0.0.1', smtpPort: Number(e.OAUTH_TEST_SMTP_PORT) || 587, smtpSecurity: 'none', plain: true };
  }
  const oauthPending = new Map(); // état → { uid, provider, verifier, title, color, exp }
  const oauthTokens = new Map();  // fournisseur + compte → { token, exp }
  async function oauthRequest(p, params) {
    let r;
    try { r = await fetch(p.token, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ client_id: p.clientId, ...(p.secret ? { client_secret: p.secret } : {}), ...params }) }); }
    catch (e) { throw new HttpError(502, 'Fournisseur de connexion injoignable : ' + (e.cause?.code || e.message)); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new HttpError(r.status === 400 || r.status === 401 ? 401 : 502, 'Le fournisseur a refusé la connexion' + (j.error_description || j.error ? ' : ' + String(j.error_description || j.error).split('\n')[0].slice(0, 200) : ''));
    return j;
  }
  // Jeton d'accès valable pour ce compte ; renouvelé au besoin. « save » reçoit un jeton de renouvellement remplacé.
  async function oauthAccess(config, refresh, save) {
    const p = OAUTH[config.oauth];
    if (!p) throw new HttpError(503, 'Ce fournisseur de connexion n’est plus configuré sur ce Harfang');
    const k = config.oauth + '\0' + config.username, hit = oauthTokens.get(k);
    if (hit && hit.exp - Date.now() > 120e3 && hit.refresh === refresh) return hit.token;
    const j = await oauthRequest(p, { grant_type: 'refresh_token', refresh_token: refresh });
    if (j.refresh_token && j.refresh_token !== refresh) { try { await save?.(j.refresh_token); refresh = j.refresh_token; } catch {} }
    oauthTokens.set(k, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, refresh });
    return j.access_token;
  }
  // Agenda et contacts du fournisseur pour ce compte : ceux que la personne a permis (Google laisse en refuser un).
  // Sans liste des permissions accordées, celles demandées.
  function davOf(provider, email, granted) {
    const p = OAUTH[provider], d = p?.dav;
    if (!d) return {};
    const got = new Set(String(granted || p.scope).split(/\s+/));
    return { calUrl: got.has(d.calScope) ? d.calUrl(email) : '', cardUrl: got.has(d.cardScope) ? d.cardUrl(email) : '' };
  }
  return { PUBLIC_URL, OAUTH, oauthPending, oauthTokens, oauthRequest, oauthAccess, davOf };
}
