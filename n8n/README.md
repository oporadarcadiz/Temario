# Automatizaciones de OpoRadarCádiz

## Bandeja de Telegram v1

`OpoRadarCadiz_Bandeja_Telegram_v1.json` recibe enlaces y PDF enviados al bot de OpoRadarCádiz y los guarda en `COLA_REVISION`.

Controles incluidos:

- restringe la entrada al usuario y chat autorizados;
- genera un identificador estable para deduplicar el mismo enlace;
- deja la publicación en estado pendiente y bloqueado;
- no usa modelos de IA;
- confirma en Telegram que el material se ha recibido.

El flujo se importa desactivado. Antes de publicarlo hay que probar un enlace, un PDF, un mensaje sin enlace y un mensaje de un usuario no autorizado. La aprobación y la escritura en la web deben añadirse después de verificar las credenciales de Telegram, Google Sheets y Supabase en la instancia real.

Incluye una rama `Prueba manual controlada` con un enlace oficial del BOP de Cádiz. Sirve para validar el recorrido completo hasta Google Sheets y el acuse de Telegram sin activar el trigger. La fila de prueba debe retirarse de `COLA_REVISION` después de documentar la ejecución.


## Corrección de decisiones y avisos · 02/12/2026

**Contexto real comprobado, sin tocar producción**: el 02/12 la Base Maestra
\`COLA_REVISION\` registró varias decisiones \`ACEPTAR\` (por ejemplo
\`REV-RADAR-78C58DFE\`) con \`estado_revision=Aprobada\`,
\`publicado=FALSE\` y sin \`convocatoria_id\`. Esto demuestra que parte de la
recepción de pulsaciones funciona, pero **NO** la publicación completa. Enviarle
otra vez la misma ficha no resuelve el bloqueo.

Archivos nuevos de **código de referencia**, NO desplegados en n8n:
- \`radar-review-guard.js\`: \`parseCallback\`, \`decisionPatch\`, \`titleKind\`,
  \`validateDecision\`, \`confirmPublication\`, \`noticeCategory\`,
  \`uniqueNotices\` y \`formatNotice\`;
- \`test-radar-review-guard.js\`: diez escenarios reproducibles sin publicar.

### Integración segura en el productor Telegram EXISTENTE

No importar el JSON heredado de Bandeja v1 sobre el workflow actual. Primero
localizar el workflow de producción por ID real y ejecución del día, exportarlo
con su configuración y guardar respaldo **antes** de modificar nodos. No
modificar el workflow social ni crear uno nuevo. El export de este repositorio
es histórico y no permite concluir que los nodos actuales coinciden.

1. **Antes de enviar fichas**: clasificar cada anuncio con el PDF oficial,
   organismo correcto, destino, tipo y requisitos. Una anulación, lista,
   modificación, examen o plantilla pertenece a la convocatoria **madre**
   original y requiere \`convocatoria_id\` inequívoco. Error HTTP/BOE 404:
   solo registro de incidencia, sin ficha aprobable. Llamamiento: explicar
   si es exclusivo de integrantes de una bolsa, nunca llamarlo
   «inscripción nueva» sin bases que lo autoricen. Destinos externos:
   no atribuir Cádiz ni publicarlos como accesibles sin verificar.
2. **Mensaje Telegram**: máximo un mensaje por \`dedupe_key\` o
   \`evento_dedupe_key\`; indicar «Se pueden presentar solicitudes nuevas:
   SÍ / SOLO integrantes de bolsa / NO / POR VERIFICAR». Mostrar título
   breve, organismo convocante real, municipio/destino, plazo oficial,
   titulación/requisitos, documento oficial y situación de revisión. No
   enviar campos vacíos, códigos internos ni errores de fuentes como
   decisiones. Mostrar los controles **APROBAR PUBLICACIÓN / CORREGIR /
   RECHAZAR** solo sobre fichas completas y verificadas.
3. **Callback de Telegram**: llamar a \`answerCallbackQuery\` con
   confirmación de «pulsación recibida», localizar la fila de
   \`COLA_REVISION\` **por columna \`revision_id\` exacta (AH)**,
   no por número de fila cambiante; confirmar una sola coincidencia.
   Adaptar el formato de \`callback_query.data\` del workflow en vivo
   a \`parseCallback\` sin modificar ni poner en mayúsculas el ID.
   \`decisionPatch\` propone el cambio **en la misma fila**, nunca
   \`append\`. Relectura inmediatamente después y confirmación de
   estado. Si ya existe la misma decisión, informar «ya registrada».
   Si existe otra, pedir corrección explícita: no sobrescribir.
4. **Tras ACEPTAR**: validar tipo, datos oficiales, deduplicación, ámbito,
   requisitos y, para eventos, vinculación madre. Los registros
   incompletos conservan la aprobación humana pero pasan a
   «Aprobada — pendiente de verificar datos y publicación»;
   \`publicado=FALSE\` hasta completar todo. No insertar en Supabase ni
   publicar si falla una condición. No confundir aprobar con publicar.
5. **Escritura permitida**: utilizar la integración existente con Supabase,
   una sola fila/ID estable y deduplicación por claves, sin esquemas
   nuevos. Confirmar con relectura de la misma oportunidad o evento,
   ID exacto, estado publicado y URL pública visible. Solo entonces
   cambiar \`publicado=TRUE\` y contestar «Publicado y comprobado».
   Ante error mostrar el motivo concreto y mantener pendiente.
6. **Pruebas previas** (sin envíos reales no deseados): 10 casos de las
   funciones puras; el test de callback en el workflow vivo requiere
   cuenta autorizada y respaldo ya tomado; comprobar doble pulsación,
   fila coincidente, rechazo, error de fuente, evento sin madre,
   nuevo con plazo oficial, duplicado, y acuse de Supabase. Conservar
   las credenciales existentes y no imprimir tokens ni claves.

**Límite importante:** estos archivos del repositorio **no modifican el
n8n en ejecución**. Hasta aplicar e inspeccionar el workflow vivo, la
reparación de producción y el botón APROBAR PUBLICACIÓN siguen pendientes.
