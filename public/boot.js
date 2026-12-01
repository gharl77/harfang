// Avant tout le reste : le style choisi, pour que la page ne change pas de couleur en s'ouvrant, et les premières demandes, qui
// partent pendant que les fichiers de l'interface arrivent (voir « early » dans jmap.js).
(() => {
  let p = {}, acc = '';
  try { p = JSON.parse(localStorage.getItem('harfang.prefs') || '{}') || {}; acc = localStorage.getItem('harfang.account') || ''; } catch { /* sans réglages */ }
  const r = document.documentElement;
  r.dataset.theme = p.theme || 'dark';
  r.lang = p.lang || ((navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en');
  const q = new URLSearchParams(location.search);
  if (q.has('invitation') || q.has('oauth_state')) return;
  const ask = (url) => fetch(url, { headers: { 'X-Harfang': '1' } }).catch(() => null);
  window.harfangTot = { about: ask('/api/about'), session: ask('/api/session'), ...(/^[\w-]{6,40}$/.test(acc) ? { mail: ask(`/api/a/${q.get('compte') || acc}/session`) } : {}), compte: q.get('compte') || acc };
})();
