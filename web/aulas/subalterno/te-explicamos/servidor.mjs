#!/usr/bin/env node
/**
 * Servidor local aislado · Modalidad 5 "Te explicamos"
 * ------------------------------------------------------
 * SOLO LOCAL. No lee base de datos, no llama a Google Sheets,
 * no toca producción ni conecta con LIBRO_TEST_COMPLETO.
 *
 * Sirve exclusivamente los archivos de esta carpeta y assets compartidos.
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.resolve(AQUI, '../assets');
const THEME = path.resolve(AQUI, '../aula2-theme.css');
const PUERTO_POR_DEFECTO = 8795;
const PUERTO_AULA = 8790;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8'
};

const CABECERAS_SEGURIDAD = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "img-src 'self' data:",
    "style-src 'self'",
    "script-src 'self'",
    "connect-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'"
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Cross-Origin-Resource-Policy': 'same-origin'
};

const RUTAS = new Map([
  ['/', { archivo: path.join(AQUI, 'index.html'), tipo: MIME['.html'] }],
  ['/index.html', { archivo: path.join(AQUI, 'index.html'), tipo: MIME['.html'] }],
  ['/te-explicamos', { archivo: path.join(AQUI, 'index.html'), tipo: MIME['.html'] }],
  ['/te-explicamos/', { archivo: path.join(AQUI, 'index.html'), tipo: MIME['.html'] }],
  ['/te-explicamos/index.html', { archivo: path.join(AQUI, 'index.html'), tipo: MIME['.html'] }],
  ['/styles.css', { archivo: path.join(AQUI, 'styles.css'), tipo: MIME['.css'] }],
  ['/te-explicamos/styles.css', { archivo: path.join(AQUI, 'styles.css'), tipo: MIME['.css'] }],
  ['/app.js', { archivo: path.join(AQUI, 'app.js'), tipo: MIME['.js'] }],
  ['/te-explicamos/app.js', { archivo: path.join(AQUI, 'app.js'), tipo: MIME['.js'] }],
  ['/datos/fixtures.json', { archivo: path.join(AQUI, 'datos', 'fixtures.json'), tipo: MIME['.json'] }],
  ['/te-explicamos/datos/fixtures.json', { archivo: path.join(AQUI, 'datos', 'fixtures.json'), tipo: MIME['.json'] }],
  ['/datos/explicaciones.json', { archivo: path.join(AQUI, 'datos', 'explicaciones.json'), tipo: MIME['.json'] }],
  ['/te-explicamos/datos/explicaciones.json', { archivo: path.join(AQUI, 'datos', 'explicaciones.json'), tipo: MIME['.json'] }],
  ['/aula2-theme.css', { archivo: THEME, tipo: MIME['.css'] }],
  ['/te-explicamos/aula2-theme.css', { archivo: THEME, tipo: MIME['.css'] }],
  ['/assets/marca-faro-dorado.jpg', { archivo: path.join(ASSETS, 'marca-faro-dorado.jpg'), tipo: MIME['.jpg'] }]
]);

function puertoDesdeArgumentos() {
  const idx = process.argv.indexOf('--port');
  const valor = idx !== -1 ? process.argv[idx + 1] : process.env.PORT;
  const puerto = Number(valor);
  return Number.isInteger(puerto) && puerto > 0 && puerto < 65536 ? puerto : PUERTO_POR_DEFECTO;
}

function responder(res, estado, cuerpo, tipo = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(estado, {
    ...CABECERAS_SEGURIDAD,
    'Content-Type': tipo,
    'Content-Length': Buffer.byteLength(cuerpo),
    ...extra
  });
  res.end(res.req?.method === 'HEAD' ? undefined : cuerpo);
}

function noEncontrado(res, ruta) {
  const safe = ruta.replace(/[<>&"]/g, '');
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>404 · Te explicamos</title><link rel="stylesheet" href="/styles.css"></head>
<body class="te"><main class="wrap"><section class="hero" style="margin-top:24px"><div class="hero-body">
<p class="hero-tag">Error 404</p><h1>Ruta no disponible</h1>
<p class="hero-note">La ruta <code>${safe}</code> no forma parte de esta vista local.</p>
<p style="margin-top:14px"><a class="volver-aula" href="/">Volver a Te explicamos</a></p>
</div></section></main></body></html>`;
  responder(res, 404, html, MIME['.html']);
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const ruta = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/';

  if (ruta === '/inicio') {
    const host = (req.headers.host || '127.0.0.1').split(':')[0];
    res.writeHead(302, {
      ...CABECERAS_SEGURIDAD,
      Location: `http://${host}:${PUERTO_AULA}/inicio`,
      'Content-Length': 0
    });
    res.end();
    return;
  }

  const recurso = RUTAS.get(ruta);
  if (!recurso) {
    noEncontrado(res, ruta);
    return;
  }

  try {
    const contenido = await fs.readFile(recurso.archivo);
    res.writeHead(200, {
      ...CABECERAS_SEGURIDAD,
      'Content-Type': recurso.tipo,
      'Content-Length': contenido.length
    });
    res.end(req.method === 'HEAD' ? undefined : contenido);
  } catch (error) {
    console.error(`[Te explicamos] No se pudo leer ${recurso.archivo}:`, error.message);
    responder(res, 500, 'Error interno: no se pudo leer el recurso.', 'text/plain; charset=utf-8');
  }
});

const puerto = puertoDesdeArgumentos();
servidor.listen(puerto, '127.0.0.1', () => {
  console.log(`Te explicamos · Modalidad 5 — vista local aislada`);
  console.log(`  http://127.0.0.1:${puerto}/te-explicamos`);
  console.log(`  http://127.0.0.1:${puerto}/`);
  console.log(`  (Mi Aula redirige a http://127.0.0.1:${PUERTO_AULA}/inicio)`);
});

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, () => servidor.close(() => process.exit(0)));
}
