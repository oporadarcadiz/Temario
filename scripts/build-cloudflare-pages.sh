#!/usr/bin/env bash
# OpoRadarCádiz: compilación pública para Cloudflare Pages.
# Publicación por lista positiva: solo cuatro dosieres PDF públicos aprobados; ningún PDF privado, SQL, juego prémium, archivo interno ni secreto.
set -euo pipefail
OUT=".cloudflare-dist"
rm -rf "$OUT"
mkdir -p "$OUT/assets" "$OUT/aulas/tema-1" "$OUT/aulas/subalterno" "$OUT/functions"

# Páginas públicas del radar y de las muestras gratuitas.
for name in index.html convocatorias.html convocatoria.html estudiar.html ruta.html cuenta.html planes.html tema1-venta.html condiciones.html privacidad.html oposiciones-subalterno-cadiz.html oposiciones-auxiliar-administrativo-diputacion-cadiz.html; do
  test -f "web/$name"
  cp "web/$name" "$OUT/$name"
done


# Boletín público: solo la edición vigente, el RSS y archivos de ediciones
# con nombre ISO de fecha; no copiar directorios privados ni enlaces simbólicos.
test -f web/boletin.html && test ! -L web/boletin.html
test -f web/boletin.xml && test ! -L web/boletin.xml
cp web/boletin.html web/boletin.xml "$OUT/"
mkdir -p "$OUT/boletin"
for file in web/boletin/????-??-??.html; do
  name="${file##*/}"
  [[ "$name" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}\.html$ ]] || exit 1
  test -f "$file" && test ! -L "$file"
  cp "$file" "$OUT/boletin/$name"
done
test -f "$OUT/boletin.html" && test -f "$OUT/boletin.xml"

# Analítica manual, exclusivamente en la lista positiva de páginas públicas.
# No se inyecta en aulas, cuenta, planificador ni en las funciones.
cp web/analytics-public-20261224.js "$OUT/analytics-public-20261224.js"
for name in index.html convocatorias.html convocatoria.html estudiar.html planes.html tema1-venta.html condiciones.html privacidad.html oposiciones-subalterno-cadiz.html oposiciones-auxiliar-administrativo-diputacion-cadiz.html; do
  perl -0pi -e 's#</body>#<script src="/analytics-public-20261224.js" defer></script></body>#i' "$OUT/$name"
  test "$(grep -o 'analytics-public-20261224.js' "$OUT/$name" | wc -l)" -eq 1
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
# Alias versionado: evita servir el calendario anterior desde una caché de producción.
cp web/calendar.js "$OUT/calendar-20261223.js"
cp web/convocatoria.js "$OUT/convocatoria-seo2-20261223.js"
cp web/convocatoria.js "$OUT/convocatoria-fases-20261224.js"
cp web/phase-roadmap-20261224.js "$OUT/phase-roadmap-20261224.js"
for name in styles.css radar-atlantico.css convocatorias-compact.css guias-oposiciones-20261223.css; do
  test -f "web/$name"
  cp "web/$name" "$OUT/$name"
done

# Recursos públicos mínimos; las preguntas prémium se entregan desde Supabase.
for name in content-sources.json convocatorias.json favicon.svg identidad-oporadar.jpg marca-faro-dorado.jpg preguntas.json subalterno.json libro-test-subalterno-portada.jpg libro-test-muestra-indice.webp libro-test-muestra-preguntas.webp; do
  test -f "web/assets/$name"
  cp "web/assets/$name" "$OUT/assets/$name"
done
# Colección Libro Test: exclusivamente portadas frontales y dosieres gratuitos.
for name in libro-test-aux-c2-portada.webp libro-test-tag-a1-portada.webp libro-test-sas-c2-portada.webp; do
  test -f "web/assets/$name"
  cp "web/assets/$name" "$OUT/assets/$name"
done
mkdir -p "$OUT/muestras"
for name in muestra-subalterno.pdf muestra-aux-c2.pdf muestra-tag-a1.pdf muestra-sas-c2.pdf; do
  test -f "web/muestras/$name"
  test "$(head -c 5 "web/muestras/$name")" = '%PDF-'
  cp "web/muestras/$name" "$OUT/muestras/$name"
done
test "$(find "$OUT/muestras" -type f | wc -l)" -eq 4
cp web/aulas/index.html "$OUT/aulas/index.html"
cp web/aulas/tema-1/index.html "$OUT/aulas/tema-1/index.html"

# Aula 2: portada aprobada y seis fichas operativas.
cp web/aulas/subalterno/index.html "$OUT/aulas/subalterno/index.html"
for name in aula2-client.js aula2-theme.css aula2-ux-20261223.css aula2-ux-20261223.js fichas-ux-20261223.css catalogo-publico.json solicitud-acceso.html revision-solicitudes.html revision-solicitudes.js; do
  test -f "web/aulas/subalterno/$name"
  cp "web/aulas/subalterno/$name" "$OUT/aulas/subalterno/$name"
done
mkdir -p "$OUT/aulas/subalterno/assets"
cp web/aulas/subalterno/assets/marca-faro-dorado.jpg "$OUT/aulas/subalterno/assets/marca-faro-dorado.jpg"
# App web instalable; solo manifiesto, interfaz y logos públicos. Sin SW/cache privada.
for name in aula2-manifest-20261224.webmanifest aula2-app-20261224.js; do
  cp "web/aulas/subalterno/$name" "$OUT/aulas/subalterno/$name"
done
for name in aula2-app-192.png aula2-app-512.png aula2-app-maskable-512.png aula2-app-180.png; do
  cp "web/aulas/subalterno/assets/$name" "$OUT/aulas/subalterno/assets/$name"
done
for dir in tests-por-temas tests-aleatorios simulacros mis-errores; do
  test -d "web/aulas/subalterno/$dir"
  mkdir -p "$OUT/aulas/subalterno/$dir"
  cp -R "web/aulas/subalterno/$dir/." "$OUT/aulas/subalterno/$dir/"
done
# Ficha 7 · solo interfaz, nunca los JSON de supuestos o claves.
mkdir -p "$OUT/aulas/subalterno/supuestos-practicos"
for name in index.html practico.css practico.js; do
  test -f "web/aulas/subalterno/supuestos-practicos/$name"
  cp "web/aulas/subalterno/supuestos-practicos/$name" "$OUT/aulas/subalterno/supuestos-practicos/$name"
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
# Ilustraciones originales sin texto ni respuestas; lista cerrada de Ficha 5.
mkdir -p "$OUT/aulas/subalterno/te-explicamos/ilustraciones"
for name in archivo_documento.webp archivo_expediente.webp ce_decreto_ley.webp ce_igualdad.webp ce_organicas.webp ce_participacion.webp ce_soberania.webp ce_valores.webp municipio_elementos.webp municipio_mayorias.webp municipio_pleno.webp municipio_servicios.webp notificacion_acceso.webp notificacion_aviso.webp notificacion_envio.webp notificacion_plazo.webp prevencion_comite.webp prevencion_delegado.webp ref_archivo_servicios.webp ref_cadiz_poblacion.webp ref_cadiz_sedes.webp ref_ce_derechos.webp ref_ce_estructura.webp ref_igualdad_plan.webp ref_maquinas.webp ref_notificacion_defecto.webp ref_oac_comunicacion.webp ref_ortografia.webp ref_otras_sedes.webp ref_prl_riesgo.webp eq_equilibrio.webp eq_apoyo.webp eq_empleo.webp eq_acreditar.webp eq_discriminacion.webp eq_respeto.webp prl_suelo.webp prl_formacion.webp prl_evacuacion.webp prl_salud.webp prl_coordinacion.webp prl_reunion.webp adm_accesibilidad.webp adm_asistencia.webp adm_privacidad.webp adm_registro.webp adm_entrega.webp adm_calendario.webp arch_catalogo.webp arch_clasificacion.webp arch_conservacion.webp arch_digital.webp arch_estanteria.webp arch_transferencia.webp cad_caleta.webp cad_carnaval.webp cad_catedral.webp cad_comercio.webp cad_constitucion.webp cad_falla.webp cad_fenicio.webp cad_mar.webp cad_medieval.webp cad_parque.webp cad_plazas.webp cad_romano.webp mat_cajas.webp mat_calculo.webp mat_fracciones.webp mat_medidas.webp mat_porcentaje.webp mat_reloj.webp ofi_archivos.webp ofi_atasco.webp ofi_cartas.webp ofi_correo.webp ofi_destructora.webp ofi_escaner.webp ofi_excel.webp ofi_impresora.webp ofi_perifericos.webp ofi_toner.webp ofi_word.webp ort_texto.webp; do
  test -f "web/aulas/subalterno/te-explicamos/ilustraciones/$name"
  cp "web/aulas/subalterno/te-explicamos/ilustraciones/$name" "$OUT/aulas/subalterno/te-explicamos/ilustraciones/$name"
done

# Rutas versionadas para las correcciones de textos de las fichas públicas.
cp "$OUT/aulas/subalterno/tests-por-temas/app.js" "$OUT/aulas/subalterno/tests-por-temas/app-ux20261223.js"
cp "$OUT/aulas/subalterno/tests-aleatorios/ficha2-secure.js" "$OUT/aulas/subalterno/tests-aleatorios/ficha2-secure-ux20261223.js"
cp "$OUT/aulas/subalterno/simulacros/simulacros.js" "$OUT/aulas/subalterno/simulacros/simulacros-ux20261223.js"
cp "$OUT/aulas/subalterno/mis-errores/detalle-pedagogico-v1.js" "$OUT/aulas/subalterno/mis-errores/detalle-pedagogico-ux20261223.js"
# Servidores QA y estados de demo NO son contenido público.
rm -f "$OUT/aulas/subalterno/tests-por-temas/server-preview.mjs" \
      "$OUT/aulas/subalterno/tests-por-temas/estado-usuario-demo-local.json" \
      "$OUT/aulas/subalterno/te-explicamos/servidor.mjs" \
      "$OUT/aulas/subalterno/te-explicamos/fixtures.json"

# Backend server-only de Supabase (Cloudflare Pages Functions). Sin banco local.
# Ruta diaria: activos compartidos públicos explícitos; backend solo en Functions.
mkdir -p "$OUT/aulas/estudio-diario" "$OUT/functions/lib"
for name in estudio.css estudio.js demo.html; do
  test -f "web/aulas/estudio-diario/$name" && test ! -L "web/aulas/estudio-diario/$name"
  cp "web/aulas/estudio-diario/$name" "$OUT/aulas/estudio-diario/$name"
done
test -f functions/lib/ruta-diaria.mjs && test ! -L functions/lib/ruta-diaria.mjs
cp functions/lib/ruta-diaria.mjs "$OUT/functions/lib/ruta-diaria.mjs"
# Prueba efímera independiente: sin navegación pública ni activación general.
mkdir -p "$OUT/reto-prueba" "$OUT/functions/reto-prueba"
for name in index.html style.css app.js public.js sw.js; do cp "web/reto-prueba/$name" "$OUT/reto-prueba/$name"; done
for name in api.js config.mjs; do cp "functions/reto-prueba/$name" "$OUT/functions/reto-prueba/$name"; done
cp functions/lib/reto-push.mjs "$OUT/functions/lib/reto-push.mjs"
cp functions/package.json "$OUT/functions/package.json"
# Únicamente el dosier gratuito aprobado, embebido en una función de descarga.
cp functions/descargar-muestra.js "$OUT/functions/descargar-muestra.js"
cp functions/descargar-muestra-subalterno.js "$OUT/functions/descargar-muestra-subalterno.js"
cp functions/contar-clic-amazon.js "$OUT/functions/contar-clic-amazon.js"
mkdir -p "$OUT/functions/aulas/subalterno/api"
cp "functions/aulas/subalterno/api/[[path]].js" "$OUT/functions/aulas/subalterno/api/[[path]].js"

# Aula 4 TAG: independent public shell, API fail-closed until approved.
mkdir -p "$OUT/aulas/tag" "$OUT/functions/aulas/tag/api"
while IFS= read -r name; do
  test -f "web/aulas/tag/$name"
  mkdir -p "$OUT/aulas/tag/$(dirname "$name")"
  cp "web/aulas/tag/$name" "$OUT/aulas/tag/$name"
done < scripts/aula4-public-files.txt
cp "functions/aulas/tag/api/[[path]].js" "$OUT/functions/aulas/tag/api/[[path]].js"
if find "$OUT/aulas/tag" -type f | grep -Ei '/(banco|explicaciones|fixtures|servidor|datos-privados)[^/]*\.(json|sql|mjs)$'; then
  echo "ERROR: material privado de Aula 4" >&2; exit 1
fi

# Aula 3 Auxiliar: interfaz pública, backend independiente. Sin material privado.
mkdir -p "$OUT/aulas/auxiliar" "$OUT/functions/aulas/auxiliar/api"
while IFS= read -r name; do
  test -n "$name" && test -f "web/aulas/auxiliar/$name"
  mkdir -p "$OUT/aulas/auxiliar/$(dirname "$name")"
  cp "web/aulas/auxiliar/$name" "$OUT/aulas/auxiliar/$name"
done < scripts/aula3-public-files.txt
cp "functions/aulas/auxiliar/api/[[path]].js" "$OUT/functions/aulas/auxiliar/api/[[path]].js"
if find "$OUT/aulas/auxiliar" -type f | grep -Ei '/(banco|explicaciones|fixtures|servidor|datos-privados)[^/]*\.(json|sql|mjs)$'; then
  echo "ERROR: material privado de Aula 3" >&2; exit 1
fi
# Únicamente catálogo vacío de nombres de temas y fichero entrenador vacío.
test "$(cat "$OUT/aulas/auxiliar/tests-por-temas/entrenador-radar-comentarios-aprobados.json")" = '{}'

# Aula 5 SAS C2: preparación protegida; lista positiva estricta.
# Sólo página informativa, recursos de interfaz y función con bloqueo fijo.
cp web/aula-sas-c2.html "$OUT/aula-sas-c2.html"
mkdir -p "$OUT/aulas/sas-c2" "$OUT/functions/aulas/sas-c2/api"
for name in index.html style.css app.js logo.svg icon.svg icon-192.png icon-512.png manifest.webmanifest sw.js; do
  test -f "web/aulas/sas-c2/$name"
  cp "web/aulas/sas-c2/$name" "$OUT/aulas/sas-c2/$name"
done
cp "functions/aulas/sas-c2/api/[[path]].js" "$OUT/functions/aulas/sas-c2/api/[[path]].js"
test "$(find "$OUT/aulas/sas-c2" -type f | wc -l)" -eq 9
test "$(find "$OUT/functions/aulas/sas-c2" -type f | wc -l)" -eq 1
grep -q 'const PREPARACION=true;' "$OUT/functions/aulas/sas-c2/api/[[path]].js"
# La ruta de presentación no lleva analítica ni recopila datos.
if grep -q 'analytics-public-20261224.js' "$OUT/aula-sas-c2.html"; then
  echo "ERROR: analítica no autorizada en el aula SAS" >&2; exit 1
fi

# Panel administrativo central: únicamente interfaz, sin datos ni secretos.
mkdir -p "$OUT/admin-aulas"
for name in index.html admin.css admin.js model.mjs manifest.webmanifest icon.svg; do
  test -f "web/admin-aulas/$name"
  cp "web/admin-aulas/$name" "$OUT/admin-aulas/$name"
done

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
/acceso/aula-4 /aulas/tag/ 302
/acceso/aula-3 /aulas/auxiliar/ 302
/solicitud-acceso /aulas/subalterno/solicitud-acceso.html 302
REDIRECTS

cat > "$OUT/404.html" <<'HTML404'
<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Página no encontrada · OpoRadarCádiz</title></head><body style="font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem"><h1>Página no encontrada</h1><p>La dirección solicitada no existe o no está disponible.</p><p><a href="/">Volver a OpoRadarCádiz</a></p></body></html>
HTML404

# Fallar cerrando el build ante ausencias inesperadas.
for required in index.html estudiar.html convocatorias.html assets/preguntas.json assets/subalterno.json aulas/subalterno/index.html aulas/subalterno/aula2-client.js aulas/subalterno/aula2-theme.css aulas/subalterno/catalogo-publico.json aulas/subalterno/solicitud-acceso.html aulas/subalterno/revision-solicitudes.html aulas/subalterno/revision-solicitudes.js aulas/subalterno/tests-por-temas/index.html aulas/subalterno/tests-aleatorios/index.html aulas/subalterno/simulacros/index.html aulas/subalterno/supuestos-practicos/index.html aulas/subalterno/supuestos-practicos/practico.js aulas/subalterno/supuestos-practicos/practico.css aulas/subalterno/mis-errores/index.html aulas/subalterno/te-explicamos/index.html aulas/subalterno/te-explicamos/acceso-privado-v1.js aulas/subalterno/normativa/index.html aulas/subalterno/normativa/app.js aulas/subalterno/normativa/styles.css aulas/subalterno/normativa/acceso-privado-v1.js aulas/subalterno/assets/marca-faro-dorado.jpg functions/package.json 'functions/aulas/subalterno/api/[[path]].js' robots.txt sitemap.xml _headers _redirects 404.html; do
  test -f "$OUT/$required"
done
if find "$OUT" -type f ! -path "$OUT/muestras/muestra-subalterno.pdf" ! -path "$OUT/muestras/muestra-aux-c2.pdf" ! -path "$OUT/muestras/muestra-tag-a1.pdf" ! -path "$OUT/muestras/muestra-sas-c2.pdf" \( -iname '*.pdf' -o -iname '*.sql' -o -iname '*.md' -o -iname '*.ts' -o -iname '*.cjs' -o -iname '*.zip' -o -iname '*.env' \) | grep -q .; then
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
