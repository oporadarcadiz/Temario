# Avisos de Aula 4, propuesta de revisión — 26/12/2026

**No aplicar ni desplegar automáticamente.** Revisión de ChatGPT y autorización final de Rosa antes de instalar el SQL en main. El Aula 4 publicada no depende de este servicio, ni se cambian permisos de compradores, precios, preguntas, Auth, plantillas, Aula 1, Radar o el webhook existente de Tema 1.

## Diseño

- Apps Script privado del usuario OpoRadarCádiz (MailApp, no necesita leer Gmail), cada 5 minutos, hasta cinco avisos por ejecución dentro de la cuota.
- Edge Function nueva, independiente, HTTPS; sólo admite POST con secreto aleatorio independiente de 256 bits, almacenado en propiedades privadas y Edge secrets. No acepta destinatarios, URLs ni pedidos de la red. No usar la service_role fuera del servidor.
- La cola SQL sólo se consulta mediante RPC con EXECUTE concedido exclusivamente a service_role. RLS activa, sin acceso directo de roles API. No hay triggers acoplados a la compra. Reclamar y finalizar son operaciones separadas y atómicas.
- Detecta solicitudes pendientes únicamente si el justificante realmente existe y corresponde a su usuario. Admin recibe aviso genérico sin PII, enlace a su panel autenticado.
- Detecta nuevas aprobaciones posteriores a instalar el SQL, con autorización activa LIBRO_TEST y correo confirmado/actual de Supabase; excluye administradores. Revalidación antes de reclamar. Si se revoca después de reclamar y antes de enviar (ventana corta inevitable), el correo no otorga acceso: el servidor vuelve a verificar autorización.
- Un evento por solicitud, tipo y versión de aprobación; acuse idempotente. El bloqueo serializa los reclamos. Un intento con error de correo o cuyo acuse se pierde tras expirar el lease pasa a INCIERTA y **no se reenvía automáticamente**; requiere comprobar Enviados. La transacción no realiza llamadas de red.
- Respeta los límites gratuitos de Apps Script y Gmail; no añade suscripciones, ni dominios propios.

## Instalación, en orden

1. Revisar el SQL propuesto: `supabase/revision/20261226_aula4_TAG_NOTIFICACIONES_PROPUESTA_NO_APLICAR.sql`; comprobar schema real, grants, transacciones, RLS; ejecutar sólo tras permiso expreso de Rosa.
2. Desplegar la nueva Edge Function `aula4-notificaciones`, `verify_jwt=false` por autenticación de máquina propia; crear secreto independiente. Probar 401 sin secreto y 200 (cola vacía o QA controlada).
3. En Apps Script, código privado, scopes: script.send_mail, script.external_request, script.scriptapp. Crear propiedad Script `AULA4_WORKER_SECRET` con el mismo secreto, nunca en código/versiones. No desplegar como web app ni compartir. Probar correo a buzón propio y verificar recepción.
4. Prueba completa con cuentas y justificantes sintéticos autorizados (no comprador real), verificando ambos envíos, acuse, ausencia de duplicados, revocación y limpieza. No ejecutar el activador antes de esta prueba.
5. Ejecutar habilitar la configuración SQL tras pruebas, ejecutar instalarAvisosAula4 y constatar que hay exactamente un activador de 5 minutos. Consultar conteos por estado, sin mostrar direcciones ni contenido de justificantes. En caso de fallo, pausarAvisosAula4. El Aula 4 sigue operativa.
6. Recuperación INCIERTA: consultar Enviados y registro de ejecución del proyecto sin enviar más veces; sólo si se acredita no envío, la administración puede preparar un reintento específico previa revisión. Nunca reenviar automáticamente un caso ambiguo.

## Pruebas

`AULA4_PGLITE_MODULE=/ruta/pglite/dist/index.js node --test pruebas/aula4/notificaciones.test.mjs`

Pruebas de handler/Apps Script con simulación y SQL ejecutado en PGlite sobre datos ficticios. El envío real de Gmail y la ejecución del trigger aún requieren validación en la cuenta del proyecto. Ninguna de las pruebas locales utiliza datos reales.

