#!/usr/bin/env bash
# OpoRadarCádiz: compilación pública para Cloudflare Pages.
# Publicación por lista positiva: ningún PDF, SQL, juego prémium, archivo interno ni secreto.
set -euo pipefail
# Esta rama de pruebas concreta queda retirada; no publicar otra copia funcional
# que utilice el catálogo real de Aula 2. El historial Git se conserva.
if [[ "${CF_PAGES_BRANCH:-}" == "aula2-cierre-20261218" ]]; then
  OUT=".cloudflare-dist"
  rm -rf "$OUT"
  mkdir -p "$OUT"
  cat > "$OUT/_worker.js" <<'RETIRED_WORKER'
const DESTINO = "https://oporadar-cadiz.pages.dev/aulas/subalterno/#";
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const headers = {
      "Cache-Control":"no-store, max-age=0",
      "Referrer-Policy":"no-referrer",
      "X-Robots-Tag":"noindex, nofollow",
      "X-Content-Type-Options":"nosniff"
    };
    // Desactivar cualquier API antigua: no remitir tokens, cuerpos ni solicitudes.
    if (!["GET","HEAD"].includes(request.method) || /(^|\/)api(\/|$)/i.test(url.pathname)) {
      return new Response(request.method==="HEAD" ? null : JSON.stringify({ok:false,error:{code:"PREVIEW_RETIRADA",message:"Utiliza el Aula 2 de la web principal."}}), {
        status:410,headers:{...headers,"Content-Type":"application/json; charset=utf-8"}
      });
    }
    // URL fija, sin copiar parámetros ni fragmentos de credenciales.
    return new Response(null,{status:302,headers:{...headers,Location:DESTINO}});
  }
};
RETIRED_WORKER
  cat > "$OUT/index.html" <<'RETIRED_HTML'
<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>Aula 2 · OpoRadarCádiz</title><p>Esta versión de pruebas ha sido retirada. <a href="https://oporadar-cadiz.pages.dev/aulas/subalterno/" rel="noreferrer">Acceder al Aula 2 actual</a>.</p><script>location.replace("https://oporadar-cadiz.pages.dev/aulas/subalterno/")</script></html>
RETIRED_HTML
  printf '%s\n' '{"version":1,"include":["/*"],"exclude":[]}' > "$OUT/_routes.json"
  printf '%s\n' 'User-agent: *' 'Disallow: /' > "$OUT/robots.txt"
  echo "Vista previa antigua retirada. Solo redirección al Aula 2 oficial."
  exit 0
fi
OUT=".cloudflare-dist"
rm -rf "$OUT"
mkdir -p "$OUT/assets" "$OUT/aulas/tema-1" "$OUT/aulas/subalterno" "$OUT/functions"

# Páginas públicas del radar y de las muestras gratuitas.
for name in index.html convocatorias.html convocatoria.html estudiar.html ruta.html cuenta.html planes.html tema1-venta.html condiciones.html privacidad.html; do
  test -f "web/$name"
  cp "web/$name" "$OUT/$name"
done

# La campaña T-Acompañamos ha terminado y no forma parte del radar público.
perl -0pi -e 's#<aside class="wrap employment-alert"[^>]*>.*?</aside>##s' "$OUT/convocatorias.html"
perl -0pi -e 's#</head>#<link rel="stylesheet" href="/convocatorias-compact.css"></head>#' "$OUT/convocatorias.html"
perl -0pi -e 's#</body>#<script src="/convocatorias-compact.js" defer></script></body>#' "$OUT/convocatorias.html"

# Solo scripts utilizados por la web pública; se excluye Banco Vivo y checkout.
for name in account-events.js account-login.js account-page.js account-sync.js app.js backup.js calendar.js convocatoria.js convocatorias.js convocatorias-compact.js practice-flow.js practice-viewport.js study-library-cleanup.js study-routes.js study-tools.js supabase-account.js supabase-config.js supabase-data-next.js supabase-data.js ruta.js; do
  test -f "web/$name"
  cp "web/$name" "$OUT/$name"
done
for name in styles.css radar-atlantico.css convocatorias-compact.css; do
  test -f "web/$name"
  cp "web/$name" "$OUT/$name"
done

# Recursos públicos mínimos; las preguntas prémium se entregan desde Supabase.
for name in content-sources.json convocatorias.json favicon.svg identidad-oporadar.jpg marca-faro-dorado.jpg preguntas.json subalterno.json; do
  test -f "web/assets/$name"
  cp "web/assets/$name" "$OUT/assets/$name"
done
cp web/aulas/index.html "$OUT/aulas/index.html"
cp web/aulas/tema-1/index.html "$OUT/aulas/tema-1/index.html"

# Aula 2: portada aprobada y seis fichas operativas.
cp web/aulas/subalterno/index.html "$OUT/aulas/subalterno/index.html"
for name in aula2-client.js aula2-theme.css catalogo-publico.json solicitud-acceso.html revision-solicitudes.html revision-solicitudes.js; do
  test -f "web/aulas/subalterno/$name"
  cp "web/aulas/subalterno/$name" "$OUT/aulas/subalterno/$name"
done
mkdir -p "$OUT/aulas/subalterno/assets"
cp web/aulas/subalterno/assets/marca-faro-dorado.jpg "$OUT/aulas/subalterno/assets/marca-faro-dorado.jpg"
for dir in tests-por-temas tests-aleatorios simulacros mis-errores; do
  test -d "web/aulas/subalterno/$dir"
  mkdir -p "$OUT/aulas/subalterno/$dir"
  cp -R "web/aulas/subalterno/$dir/." "$OUT/aulas/subalterno/$dir/"
done
# Las fichas 5 y 6 cargan su material desde rutas autenticadas. Solo se
# despliegan los recursos de interfaz, nunca sus catálogos JSON.
for dir in te-explicamos normativa; do
  mkdir -p "$OUT/aulas/subalterno/$dir"
  for name in index.html styles.css app.js acceso-privado-v1.js; do
    test -f "web/aulas/subalterno/$dir/$name"
    cp "web/aulas/subalterno/$dir/$name" "$OUT/aulas/subalterno/$dir/$name"
  done
done
# Servidores QA y estados de demo NO son contenido público.
rm -f "$OUT/aulas/subalterno/tests-por-temas/server-preview.mjs" \
      "$OUT/aulas/subalterno/tests-por-temas/estado-usuario-demo-local.json" \
      "$OUT/aulas/subalterno/te-explicamos/servidor.mjs" \
      "$OUT/aulas/subalterno/te-explicamos/fixtures.json"

# Backend server-only de Supabase (Cloudflare Pages Functions). Sin banco local.
cp functions/package.json "$OUT/functions/package.json"
mkdir -p "$OUT/functions/aulas/subalterno/api"
cp "functions/aulas/subalterno/api/[[path]].js" "$OUT/functions/aulas/subalterno/api/[[path]].js"

cp web/robots.txt "$OUT/robots.txt"
cp web/sitemap.xml "$OUT/sitemap.xml"
cp web/_headers "$OUT/_headers"

cat > "$OUT/_redirects" <<'REDIRECTS'
/radar-digital https://oporadarcadiz.github.io/Temario/tema-1/radar/ 302
/saber-mas https://oporadarcadiz.github.io/Temario/tema-1/saber-mas/ 302
/tema-1/* https://oporadarcadiz.github.io/Temario/tema-1/:splat 302
/tema-2/* https://oporadarcadiz.github.io/Temario/tema-2/:splat 302
/convocatorias/:slug /convocatoria?slug=:slug 302
/acceso-aula2 /aulas/subalterno/solicitud-acceso.html 302
/solicitud-acceso /aulas/subalterno/solicitud-acceso.html 302
REDIRECTS

cat > "$OUT/404.html" <<'HTML404'
<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Página no encontrada · OpoRadarCádiz</title></head><body style="font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem"><h1>Página no encontrada</h1><p>La dirección solicitada no existe o no está disponible.</p><p><a href="/">Volver a OpoRadarCádiz</a></p></body></html>
HTML404

# Fallar cerrando el build ante ausencias inesperadas.
for required in index.html estudiar.html convocatorias.html assets/preguntas.json assets/subalterno.json aulas/subalterno/index.html aulas/subalterno/aula2-client.js aulas/subalterno/aula2-theme.css aulas/subalterno/catalogo-publico.json aulas/subalterno/solicitud-acceso.html aulas/subalterno/revision-solicitudes.html aulas/subalterno/revision-solicitudes.js aulas/subalterno/tests-por-temas/index.html aulas/subalterno/tests-aleatorios/index.html aulas/subalterno/simulacros/index.html aulas/subalterno/mis-errores/index.html aulas/subalterno/te-explicamos/index.html aulas/subalterno/te-explicamos/acceso-privado-v1.js aulas/subalterno/normativa/index.html aulas/subalterno/normativa/app.js aulas/subalterno/normativa/styles.css aulas/subalterno/normativa/acceso-privado-v1.js aulas/subalterno/assets/marca-faro-dorado.jpg functions/package.json 'functions/aulas/subalterno/api/[[path]].js' robots.txt sitemap.xml _headers _redirects 404.html; do
  test -f "$OUT/$required"
done
if find "$OUT" -type f \( -iname '*.pdf' -o -iname '*.sql' -o -iname '*.md' -o -iname '*.ts' -o -iname '*.cjs' -o -iname '*.zip' -o -iname '*.env' \) | grep -q .; then
  echo "ERROR: se ha incluido un archivo interno o privado" >&2
  exit 1
fi
if find "$OUT" -type f | grep -Ei '/(banco-vivo|acceso-premium|seguridad|tests|migrations|admin|juegos)/'; then
  echo "ERROR: ruta reservada en salida pública" >&2
  exit 1
fi
if find "$OUT" -type f | grep -Ei '/(datos-privados|operacion-aula2-privado|catalogo-ids-temas|banco-definitivo)/'; then
  echo "ERROR: material privado en salida pública" >&2
  exit 1
fi
if grep -R -E 'href="/(banco-vivo|acceso-premium)\.html"' "$OUT"; then
  echo "ERROR: enlace de producto no aprobado" >&2
  exit 1
fi
if grep -qi 'T.?Acompañamos' "$OUT/convocatorias.html"; then
  echo "ERROR: se ha publicado una campaña no aprobada" >&2
  exit 1
fi
if ! grep -q 'convocatorias-compact.js' "$OUT/convocatorias.html"; then
  echo "ERROR: no se ha preparado el radar compacto" >&2
  exit 1
fi
# El banco privado NUNCA debe salir del repositorio: se lee desde Supabase con service_role.
if find "$OUT" -name '_catalogo.server.*' | grep -q .; then
  echo "ERROR: el banco privado no debe incluirse en la compilación" >&2
  exit 1
fi
if find "$OUT/aulas/subalterno/te-explicamos" "$OUT/aulas/subalterno/normativa" -type f -iname '*.json' | grep -q .; then
  echo "ERROR: catálogo privado en salida pública de Ficha 5 o 6" >&2
  exit 1
fi
echo "OpoRadarCádiz: compilación pública segura preparada para Cloudflare Pages."

