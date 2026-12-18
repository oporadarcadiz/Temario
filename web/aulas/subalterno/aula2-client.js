/* OpoRadarCádiz · Aula 2 · cliente común de acceso.
   Añade OTP de Supabase, token Bearer y rutas relativas a las seis fichas
   SIN modificar su lógica validada. No contiene claves ni banco privado. */
(function () {
  'use strict';
  var BASE = (document.documentElement.dataset.base || '/aulas/subalterno').replace(/\/$/, '');
  document.documentElement.dataset.base = BASE;
  var TOKEN_KEY = 'aula2_access_token';
  var API = BASE + '/api';

  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; } }
  function guardarToken(t) { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (_) {} }
  function suffix(url) { return String(url).indexOf('?') >= 0 ? String(url).slice(String(url).indexOf('?')) : ''; }

  // 1) Reescritura de rutas y autorización en TODAS las llamadas API.
  var fetchOriginal = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    var esApi = /(^|\/)api\//.test(url);
    if (esApi) {
      if (url.indexOf('/api/') === 0) url = BASE + url;
      else if (url.indexOf('/aulas/subalterno/api/') !== 0 && url.indexOf(API + '/') !== 0 && url.indexOf('http') !== 0) url = API + '/' + String(url).replace(/^\//, '');
      init = Object.assign({}, init || {});
      var headers = new Headers(init.headers || (input && input.headers) || {});
      if (token()) headers.set('Authorization', 'Bearer ' + token());
      init.headers = headers;
      if (input && typeof input === 'object' && !(input instanceof Request)) input = url;
      else input = url;
    }
    return fetchOriginal(input, init);
  };

  // 2) Enlaces internos absolutos -> ruta base de despliegue.
  function arreglarEnlaces() {
    var mods = ['inicio', 'tests-por-temas', 'tests-aleatorios', 'simulacros', 'mis-errores', 'te-explicamos', 'normativa'];
    document.querySelectorAll('a[href]').forEach(function (a) {
      var h = a.getAttribute('href') || '';
      if (h.indexOf('/') !== 0 || h.indexOf('//') === 0) return;
      if (h.indexOf(BASE + '/') === 0 || h === BASE) return;
      var nombre = h.replace(/^\//, '').replace(/\/.*$/, '');
      if (nombre === 'inicio') { a.setAttribute('href', BASE + '/'); return; }
      if (mods.indexOf(nombre) >= 0 || nombre === 'api') a.setAttribute('href', BASE + h);
    });
  }

  // 3) Interfaz OTP (usa ÚNICAMENTE los endpoints del backend de Aula 2).
  function crearPanel() {
    if (document.getElementById('aula2-acceso')) return;
    var estilo = document.createElement('style');
    estilo.textContent = [
      '#aula2-acceso{position:fixed;right:16px;bottom:16px;z-index:9999;font:15px/1.4 system-ui,sans-serif;max-width:min(360px,calc(100vw - 32px))}',
      '#aula2-acceso .a2-card{background:#fff;border:2px solid #10243A;border-radius:14px;box-shadow:0 12px 40px rgba(16,36,58,.25);padding:16px;color:#10243A}',
      '#aula2-acceso label{display:block;font-weight:600;margin:8px 0 4px}',
      '#aula2-acceso input{width:100%;box-sizing:border-box;padding:9px 10px;border:1px solid #10243A;border-radius:8px;font:inherit}',
      '#aula2-acceso button{background:#10243A;color:#fff;border:0;border-radius:8px;padding:9px 14px;font:inherit;font-weight:600;cursor:pointer;margin-top:10px;width:100%}',
      '#aula2-acceso .a2-ok{color:#176b3a;font-weight:600}#aula2-acceso .a2-warn{color:#a3233b;font-weight:600}',
      '#aula2-acceso .a2-head{display:flex;justify-content:space-between;align-items:center;gap:8px}',
      '#aula2-acceso .a2-close{background:none;color:#10243A;width:auto;margin:0;font-size:20px}',
      '#aula2-acceso .a2-mini{background:#fff;color:#10243A;border:2px solid #10243A;width:auto;margin:0;padding:8px 12px}'
    ].join('');
    document.head.appendChild(estilo);

    var root = document.createElement('div');
    root.id = 'aula2-acceso';
    root.innerHTML = '<div class="a2-card"><div class="a2-head"><strong>OpoRadarCádiz · Aula 2</strong><button type="button" class="a2-close" aria-label="Cerrar">×</button></div>' +
      '<div id="a2-body"><p style="margin:8px 0 0">Comprueba tu acceso con el código OTP de tu correo.</p>' +
      '<label for="a2-email">Correo electrónico</label><input id="a2-email" type="email" autocomplete="email" placeholder="tu@correo.com">' +
      '<button type="button" id="a2-enviar">Enviar código OTP</button>' +
      '<div id="a2-code-box" hidden><label for="a2-code">Código recibido</label><input id="a2-code" inputmode="numeric" autocomplete="one-time-code" placeholder="000000">' +
      '<button type="button" id="a2-verify">Confirmar acceso</button></div>' +
      '<p id="a2-msg" role="status" aria-live="polite" style="margin:10px 0 0"></p></div></div>';
    document.body.appendChild(root);

    function msg(t, tipo) { var e = document.getElementById('a2-msg'); e.textContent = t || ''; e.className = tipo === 'ok' ? 'a2-ok' : (tipo === 'error' ? 'a2-warn' : ''); }
    function estado(t) { var b = document.getElementById('a2-body'); b.hidden = false; }

    root.querySelector('.a2-close').addEventListener('click', function () { root.querySelector('.a2-card').hidden = true; });
    document.getElementById('a2-enviar').addEventListener('click', async function () {
      var email = document.getElementById('a2-email').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg('Introduce un correo válido.', 'error'); return; }
      msg('Enviando código…');
      try {
        var r = await fetchOriginal(API + '/auth/otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email }) });
        var d = await r.json().catch(function () { return {}; });
        if (!r.ok || d.ok === false) throw new Error((d.error && d.error.message) || 'No se ha podido enviar el código.');
        document.getElementById('a2-code-box').hidden = false;
        msg('Código enviado. Introdúcelo para comprobar tu autorización.', 'ok');
      } catch (e) { msg(e.message, 'error'); }
    });
    document.getElementById('a2-verify').addEventListener('click', async function () {
      var email = document.getElementById('a2-email').value.trim();
      var code = document.getElementById('a2-code').value.trim();
      if (!code) { msg('Introduce el código recibido.', 'error'); return; }
      msg('Comprobando…');
      try {
        var r = await fetchOriginal(API + '/auth/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, token: code }) });
        var d = await r.json().catch(function () { return {}; });
        if (!r.ok || d.ok === false) throw new Error((d.error && d.error.message) || 'Código no válido.');
        guardarToken(d.access_token);
        var s = await fetchOriginal(API + '/sesion', { headers: { Authorization: 'Bearer ' + d.access_token, Accept: 'application/json' } }).then(function (x) { return x.json(); });
        if (s && s.autorizado === true) {
          msg('Acceso autorizado. Recargando la página…', 'ok');
          setTimeout(function () { location.reload(); }, 700);
        } else {
          guardarToken('');
          msg('Tu identidad se ha confirmado, pero esta cuenta no tiene autorización activa de compra. Contacta con OpoRadarCádiz.', 'error');
        }
      } catch (e) { msg(e.message, 'error'); }
    });

    (async function () {
      if (!token()) return;
      try {
        var r = await fetchOriginal(API + '/sesion', { headers: { Authorization: 'Bearer ' + token(), Accept: 'application/json' } });
        var d = await r.json().catch(function () { return {}; });
        if (d.autorizado === true) {
          root.querySelector('.a2-card').innerHTML = '<div class="a2-head"><span class="a2-ok">✓ Acceso autorizado</span><button type="button" class="a2-close" aria-label="Cerrar">×</button></div><p style="margin:8px 0 0;font-size:13px">' + (d.usuario && d.usuario.email ? String(d.usuario.email).replace(/[<>]/g, '') : 'Tu cuenta') + '</p><button type="button" id="a2-salir">Cerrar sesión</button>';
          root.querySelector('.a2-close').addEventListener('click', function () { root.querySelector('.a2-card').hidden = true; });
          document.getElementById('a2-salir').addEventListener('click', function () { guardarToken(''); location.reload(); });
        } else if (d.autenticado === true && d.autorizado === false) {
          msg('Cuenta sin autorización activa.', 'error');
        }
      } catch (_) { /* sin conexión: se mostrará el formulario */ }
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { arreglarEnlaces(); crearPanel(); });
  else { arreglarEnlaces(); crearPanel(); }
})();
