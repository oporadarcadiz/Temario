/* OpoRadarCádiz · Aula 2 · cliente común de acceso mediante Magic Link.
   Añade el enlace de Supabase, token Bearer y rutas relativas a las seis fichas
   SIN modificar su lógica validada. No contiene claves ni banco privado. */
(function () {
  'use strict';
  var BASE = (document.documentElement.dataset.base || '/aulas/subalterno').replace(/\/$/, '');
  document.documentElement.dataset.base = BASE;
  var TOKEN_KEY = 'aula2_access_token';
  var ERROR_KEY = 'aula2_error_acceso';
  var API = BASE + '/api';
  var MENSAJE_ENVIADO = 'Revisa tu correo electrónico. Te hemos enviado un enlace para acceder al aula';

  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; } }
  function guardarToken(t) {
    try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (_) {}
    if (!t) { try { sessionStorage.removeItem(TOKEN_KEY); } catch (_) {} }
  }
  function ponerError(t) { try { if (t) sessionStorage.setItem(ERROR_KEY, t); else sessionStorage.removeItem(ERROR_KEY); } catch (_) {} }
  function tomarError() { try { var t = sessionStorage.getItem(ERROR_KEY) || ''; sessionStorage.removeItem(ERROR_KEY); return t; } catch (_) { return ''; } }

  // 1) Reescritura de rutas y autorización en TODAS las llamadas API.
  var fetchOriginal = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    var target;
    try { target = new URL(url,location.href); } catch (_) { return fetchOriginal(input,init); }
    // Never attach application Bearer to another origin or another API.
    if (target.origin === location.origin && (target.pathname.indexOf(API + '/') === 0 || target.pathname.indexOf('/api/') === 0 || (/^api\//.test(url)))) {
      if (target.pathname.indexOf('/api/') === 0) target.pathname = BASE + target.pathname;
      else if (/^api\//.test(url)) target.pathname = API + '/' + url.slice(4).split(/[?#]/)[0];
      var headers = new Headers((init && init.headers) || (input && input.headers) || {});
      if (token()) headers.set('Authorization','Bearer ' + token());
      if (typeof input !== 'string' && input instanceof Request) input = new Request(target.href,input);
      else input = target.href;
      init=Object.assign({},init||{},{headers:headers});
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

  // 3) Recuperación de sesión tras pulsar el Magic Link.
  var PARAMETROS = ['token_hash', 'type', 'access_token', 'refresh_token', 'code'];
  function datosCallback() {
    var out = {};
    var q = new URLSearchParams(location.search);
    var h = new URLSearchParams(location.hash.replace(/^#/, ''));
    PARAMETROS.forEach(function (k) {
      var v = h.get(k) || q.get(k);
      if (v) out[k] = v;
    });
    return out;
  }
  function limpiarCallback() {
    var u = new URL(location.href);
    PARAMETROS.forEach(function (k) { u.searchParams.delete(k); });
    u.hash = '';
    history.replaceState(null, document.title, u.pathname + u.search + u.hash);
  }
  async function recuperarSesion() {
    var p = datosCallback();
    if (!p.token_hash && !p.access_token && !p.code) return false;
    if (p.access_token) {
      guardarToken(p.access_token);
      ponerError('');
      limpiarCallback();
      location.reload();
      return true;
    }
    if (p.token_hash) {
      try {
        var r = await fetchOriginal(API + '/auth/verify-link', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token_hash: p.token_hash, type: p.type || 'magiclink' })
        });
        var d = await r.json().catch(function () { return {}; });
        if (r.ok && d.ok !== false && d.access_token) {
          guardarToken(d.access_token);
          ponerError('');
          limpiarCallback();
          location.reload();
          return true;
        }
        ponerError((d.error && d.error.message) || 'El enlace no es válido o ha caducado. Solicita uno nuevo.');
      } catch (_) {
        ponerError('No se ha podido comprobar el enlace. Inténtalo de nuevo.');
      }
      limpiarCallback();
      location.reload();
      return true;
    }
    ponerError('Este enlace no es compatible con el acceso del aula. Solicita uno nuevo.');
    limpiarCallback();
    location.reload();
    return true;
  }

  // 4) Panel de acceso (usa ÚNICAMENTE los endpoints del backend de Aula 2).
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
      '#aula2-acceso .a2-close{background:none;color:#10243A;width:auto;margin:0;font-size:20px;line-height:1;padding:4px 8px}',
      '#aula2-acceso .a2-reopen{background:#10243A;color:#fff;border:0;border-radius:999px;padding:10px 14px;font:inherit;font-weight:700;cursor:pointer;box-shadow:0 8px 24px rgba(16,36,58,.25)}',
      '#aula2-acceso .a2-secondary{background:#fff;color:#10243A;border:2px solid #10243A}'
    ].join('');
    document.head.appendChild(estilo);

    var root = document.createElement('div');
    root.id = 'aula2-acceso';
    root.innerHTML = '<button type="button" class="a2-reopen" id="a2-reopen" hidden>Acceso</button>' +
      '<div class="a2-card" id="a2-card"><div class="a2-head"><strong>OpoRadarCádiz · Aula 2</strong><button type="button" class="a2-close" aria-label="Cerrar">×</button></div>' +
      '<div id="a2-body"><p style="margin:8px 0 0">Solicita un enlace con tu correo. Solo los compradores autorizados pueden entrar.</p>' +
      '<label for="a2-email">Correo electrónico</label><input id="a2-email" type="email" autocomplete="email" placeholder="tu@correo.com">' +
      '<button type="button" id="a2-enviar">Enviar enlace de acceso</button>' +
      '<button type="button" id="a2-logout-form" class="a2-secondary" hidden>Cerrar sesión / usar otro correo</button>' +
      '<p id="a2-msg" role="status" aria-live="polite" style="margin:10px 0 0"></p><p><a href="'+BASE+'/solicitud-acceso.html">Solicitar acceso o consultar mi solicitud</a></p></div></div>';
    document.body.appendChild(root);

    function msg(t, tipo) {
      var e = document.getElementById('a2-msg');
      if (!e) return;
      e.textContent = t || '';
      e.className = tipo === 'ok' ? 'a2-ok' : (tipo === 'error' ? 'a2-warn' : '');
    }
    function mostrarCard() { document.getElementById('a2-card').hidden = false; document.getElementById('a2-reopen').hidden = true; }
    function ocultarCard() { document.getElementById('a2-card').hidden = true; document.getElementById('a2-reopen').hidden = false; }
    async function cerrarSesion() {
      var t = token();
      try { if (t) await fetchOriginal(API + '/auth/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }); } catch (_) {}
      guardarToken('');
      ponerError('');
      location.reload();
    }

    root.querySelector('.a2-close').addEventListener('click', function () { ocultarCard(); });
    document.getElementById('a2-reopen').addEventListener('click', function () { mostrarCard(); });
    document.getElementById('a2-logout-form').addEventListener('click', cerrarSesion);

    var pendiente = tomarError();
    if (pendiente) msg(pendiente, 'error');

    document.getElementById('a2-enviar').addEventListener('click', async function () {
      var email = document.getElementById('a2-email').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg('Introduce un correo válido.', 'error'); return; }
      msg('Enviando enlace...');
      try {
        var redirectTo = location.origin + BASE + '/';
        var r = await fetchOriginal(API + '/auth/otp', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email, redirect_to: redirectTo })
        });
        var d = await r.json().catch(function () { return {}; });
        if (!r.ok || d.ok === false) throw new Error((d.error && d.error.message) || 'No se ha podido enviar el enlace de acceso.');
        msg(MENSAJE_ENVIADO, 'ok');
      } catch (e) { msg(e.message, 'error'); }
    });

    (async function () {
      if (!token()) return;
      try {
        var r = await fetchOriginal(API + '/sesion', { headers: { Authorization: 'Bearer ' + token(), Accept: 'application/json' } });
        var d = await r.json().catch(function () { return {}; });
        if (d.autorizado === true) {
          root.querySelector('.a2-card').innerHTML = '<div class="a2-head"><span class="a2-ok">✓ Acceso autorizado</span><button type="button" class="a2-close" aria-label="Cerrar">×</button></div><p style="margin:8px 0 0;font-size:13px">' + (d.usuario && d.usuario.email ? String(d.usuario.email).replace(/[<>]/g, '') : 'Tu cuenta') + '</p><button type="button" id="a2-salir">Cerrar sesión</button>';
          root.querySelector('.a2-close').addEventListener('click', function () { ocultarCard(); });
          document.getElementById('a2-salir').addEventListener('click', cerrarSesion);
          // Información del periodo (no es un control de autorización).
          var trial = d.trial;
          if(trial && trial.pagos_disponibles===false && trial.renovacion_voluntaria===true &&
              ['INCLUIDO','PRORROGADO'].includes(trial.estado)){
            var inicio=new Date(trial.activation_at), fin=new Date(trial.trial_end);
            if(Number.isFinite(inicio.getTime()) && fin.getTime()-inicio.getTime()===60*24*60*60*1000){
              var textoPeriodo=trial.estado==='INCLUIDO'
                ? 'Tus 60 días incluidos terminan el '+new Intl.DateTimeFormat('es-ES',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Madrid'}).format(fin)+'. Sin cobros automáticos.'
                : 'Tu acceso continúa prorrogado sin coste mientras la suscripción no esté disponible.';
              var periodo=document.createElement('p');
              periodo.textContent=textoPeriodo; periodo.setAttribute('role','status');
              periodo.style.cssText='font-size:13px;margin:6px 0 0';
              root.querySelector('.a2-card').appendChild(periodo);
              document.querySelectorAll('[data-trial-info]').forEach(function(n){n.textContent=textoPeriodo;n.hidden=false;});
            }
          }
        } else if (d.autenticado === true && d.autorizado === false) {
          msg('Tu correo está confirmado. Solicita el acceso con tu justificante o consulta el estado de la solicitud.', 'error');
          document.getElementById('a2-logout-form').hidden = false;
        } else {
          guardarToken('');
          msg('Tu sesión ha caducado. Solicita un nuevo enlace de acceso.', 'error');
        }
        if (d.autenticado === true) {
          const admin=await fetchOriginal(API+'/admin/resumen',{headers:{Authorization:'Bearer '+token(),Accept:'application/json'}});
          if(admin.ok) {
            var a=document.createElement('a');a.textContent='Revisar solicitudes (administración)';a.href=BASE+'/revision-solicitudes.html';
            var p=document.createElement('p');p.appendChild(a);root.querySelector('.a2-card').appendChild(p);
          }
        }
      } catch (_) { /* sin conexión: se mostrará el formulario */ }
    })();
  }

  function iniciar() {
    arreglarEnlaces();
    recuperarSesion().then(function (recuperado) { if (!recuperado) crearPanel(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
