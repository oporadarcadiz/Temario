# Procedimiento de actualización incremental — Explicaciones F1 (Aula 2)

Objetivo: incorporar explicaciones nuevas/actualizadas sin tocar el banco de preguntas ni producción.

## Fuente
- Hoja maestra: `https://docs.google.com/spreadsheets/d/1zssJb40C87Ig9E_HgWiXIa_zk9dIYF77pUxXj3tCrLk/edit`
- Pestaña: `EXPLICACIONES_F1`
- Columnas esperadas: `ID_PREGUNTA`, `EXPLICACION`, `REFERENCIA_NORMATIVA`, `ID_EXPLICACION`, `ESTADO`

## Reglas (obligatorias)
- Importar **solo** filas con `ESTADO=VALIDADA` (las BORRADOR no se publican).
- No modificar `aula2_banco_preguntas`, ni respuestas, ni el Libro Test publicado.
- Vincular por `ID_PREGUNTA` (= `pregunta_uid` en BD). Sin duplicados: la tabla usa PK `pregunta_uid` y el script hace upsert.
- No exponer `service_role` ni claves en GitHub/chat.

## Paso a paso (incremental)
1. Exportar la pestaña `EXPLICACIONES_F1` a CSV (Google Sheets > Archivo > Descargar > CSV). Guardar el CSV en local (no subir al repo público).
2. Revisar conteo rápido:
   - `node operacion-aula2-privado/scripts/importar_explicaciones_f1.mjs --csv RUTA.csv --dry-run`
   - Confirmar que el número de `validas` coincide con las VALIDADA esperadas y que no hay duplicados inesperados.
3. Ejecutar importación real (requiere `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en el entorno local, sin pegarlas en archivos del repo):
   - PowerShell (ejemplo): `$env:SUPABASE_URL='...'; $env:SUPABASE_SERVICE_ROLE_KEY='...'; node operacion-aula2-privado/scripts/importar_explicaciones_f1.mjs --csv RUTA.csv`
4. Verificar en Supabase:
   - `select estado, count(*) from public.aula2_explicaciones_f1 group by estado;`
   - Debe subir el número de VALIDADA; BORRADOR no deben mostrarse en aula.
5. Comprobar en preview (rama de pruebas) una pregunta VALIDADA: responder en Ficha 1 (modo guiado) y confirmar que aparece explicación + referencia. Confirmar también que una no-VALIDADA muestra “Explicación pendiente de validación”.
6. Repetir cuando haya más filas VALIDADA (las 404 restantes): volver a exportar CSV y ejecutar el mismo script. El upsert actualiza/añade solo por `ID_PREGUNTA` y no toca preguntas.

## Notas
- La API solo sirve explicaciones con `estado IN ('VALIDADA','APROBADA')`.
- La tabla tiene FK a `aula2_banco_preguntas(id)` con `ON DELETE RESTRICT`; si un ID no existe en el banco, el upsert fallará para esa fila (revisar el ID).
- No usar este procedimiento para modificar contenido del banco ni respuestas. 
