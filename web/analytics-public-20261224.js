/* Identificador público del beacon de Cloudflare Web Analytics.
   Solo páginas públicas, nunca vistas previas, aulas, cuenta o administración. */
(() => {
  'use strict';
  const site = 'oporadar-cadiz.pages.dev';
  const publicPaths = new Set([
    '/', '/index', '/convocatorias', '/convocatoria', '/estudiar',
    '/tema1-venta', '/planes', '/condiciones', '/privacidad',
    '/oposiciones-subalterno-cadiz',
    '/oposiciones-auxiliar-administrativo-diputacion-cadiz'
  ]);
  const normalize = path => path.replace(/\.html$/i, '').replace(/\/$/, '') || '/';
  if (location.protocol !== 'https:' || location.hostname !== site ||
      !publicPaths.has(normalize(location.pathname))) return;
  // No medir durante redirecciones de autenticación ni con credenciales en URL.
  if (/(?:access_token|refresh_token|token_hash|id_token|otp|code|error_description)=/i.test(location.search + location.hash)) return;
  if (document.referrer) {
    try {
      const previous = new URL(document.referrer);
      if (previous.hostname === site &&
          !publicPaths.has(normalize(previous.pathname))) return;
    } catch { return; }
  }
  if (document.querySelector('script[data-cf-beacon]')) return;
  const beacon = document.createElement('script');
  beacon.type = 'module';
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.setAttribute('data-cf-beacon', JSON.stringify({token:'1047b7396f6742c3844645ff7bc78877'}));
  beacon.referrerPolicy = 'origin';
  document.head.appendChild(beacon);
})();
