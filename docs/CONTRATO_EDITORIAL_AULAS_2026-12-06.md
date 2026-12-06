# OpoRadarCádiz · Contrato editorial de libros, aulas y banco
**Fecha:** 2026-12-06 · **Estado:** instrucción vigente en rama de desarrollo · **NO PUBLICAR NI FUSIONAR SIN AUTORIZACIÓN**

> Esta instrucción complementa y, en caso de discrepancia, prevalece sobre distribuciones anteriores. Conserva los archivos, originales, seleccionados e identificadores existentes. No es una migración de base de datos ni una autorización de lanzamiento.

## 1. Colecciones y titularidades distintas

| Producto lógico | Cantidad objetivo | Composición | Aplicación |
|---|---:|---|---|
| Libro físico Subalterno de Cádiz | **600 exactas** | **60 por cada uno de 10 temas**; selección impresa editorial aprobada | SOLO imprimir los identificadores seleccionados, nunca el Banco General completo |
| Aula Virtual 1 · Subalterno de Cádiz | **1.200 exactas** | **600 reales oficiales + 600 originales de OpoRadarCádiz**, 120 por tema | Libros, Centro de Juegos y test de Aula 1, con su propia autorización y progreso |
| Aula Virtual 2 · Test | **1.185 exactas** | Colección propia documentada de preguntas reales | Test/juegos de Aula 2, sin incorporarla al libro ni a Aula 1 de forma automática |
| Banco General | Acumulativo, sin cupo fijo | Preguntas oficiales de toda España; preservar apariciones, claves y fuentes | Únicamente fuente para nuevas selecciones **editoriales expresamente aprobadas** |
| Aula Constitución (libro específico) | Selección independiente y vinculada al Tema 1 aprobado | Los bancos actuales del Tema 1 contienen 60 reales + 60 originales con estado de juego; edición exacta por conciliar | Aula, juegos y permisos exclusivos de Constitución; **NO mezclar con Aula 1** |

El libro general y el libro específico de Constitución deben compartir **exactamente las mismas 60 preguntas impresas del Tema 1**, con igual ID, enunciado, alternativas y solución. Esta correspondencia exige cotejo de identificadores antes de marcarse como verificada. La copia de 120 preguntas de juego del Tema 1 **no sustituye** esa selección impresa de 60.

## 2. Distribución flexible de Aula Virtual 1

- **Diez temas × 120 preguntas**, total 1.200. El total de reales es exactamente **600**, y el de propias exactamente **600**.
- NO imponer 60 reales por tema. La menor disponibilidad del Tema 10 se compensa con mayor selección real en otros temas, dentro del límite de 120 por tema.
- El inventario previo de 1.185 reales se presentó con disponibilidad por tema 291, 121, 173, 84, 94, 163, 48, 28, 181 y 2. El reparto propuesto 75, 74, 75, 74, 74, 75, 48, 28, 75 y 2 reales más 45, 46, 45, 46, 46, 45, 72, 92, 45 y 118 propias suma 600/600. **Estos son cupos de propuesta, NO una selección identificada o definitiva.**
- Primero inventariar y validar las reales por tema, origen y respuesta; después elegir 600 IDs reales no duplicados; luego completar las 600 propias con soluciones revisadas editorialmente.
- El Tema 10 incluirá las reales aptas localizadas, documentando la escasez del corpus consultado, sin confundir «no localizadas» con «inexistentes en toda España».
- Nunca activar automáticamente nuevos elementos del Banco General, ni siquiera si están validados; requieren selección y control de versión.

## 3. Identificadores, trazabilidad y prohibiciones

- Cada pregunta mantendrá ID estable, tipo `REAL`/`ORIGINAL`, tema, procedencia, examen/organismo/año cuando exista, enlaces de cuestionario y plantilla si existen, clave, explicación, estado editorial y versión normativa.
- La identidad lógica de una pregunta puede utilizarse como referencia en más de un producto autorizado, pero las listas de pertenencia de las colecciones serán **independientes**. Reutilización no significa añadir una fila duplicada al Banco General.
- Detección de duplicados por IDs, huella de enunciado y revisión semántica. Conservar todas las apariciones de una misma pregunta real, vinculadas al registro canónico.
- Prohibido: inventar respuestas oficiales, mostrar preguntas propias como reales, activar preguntas con respuesta sin respaldo suficiente, alterar libros aprobados, eliminar preguntas, sustituir el ID de una pregunta al copiarla o completar a mano una colección sin verificación.
- Las preguntas de las colecciones cerradas no deben cambiar por el mero crecimiento del Banco General. Cualquier revisión editorial deberá ser explícita, versionada y aprobada.

## 4. Aulas, juegos, seguridad y progreso

- Mantener rutas, motores, nueve denominaciones aprobadas (incluido **«Detecta el error»**), QR y pruebas existentes; no recrear motores.
- Cada petición de test/juego debe comprobar **servidor a servidor**: usuario, sesión, permiso activo, **aula**, libro/edición, tema y recurso solicitado. Un permiso de Constitución **no concede** Aula Virtual 1 o 2, ni a la inversa.
- El juego recibe exclusivamente IDs autorizados de la colección seleccionada; nunca unir bancos para rellenar sesiones. No exponer claves ni soluciones antes de responder, ni entregar contenido privado vía URL pública.
- Guardar intentos, preguntas falladas, aciertos y progreso separados por usuario, colección/aula, tema, sesión y versión de pregunta. El panel solo muestra resultados reales; nunca cifras simuladas.
- Conservar sesiones ya admitidas de 20/30/40 donde los motores las soporten. El modo 120 requiere que el total de preguntas del tema esté revisado y autorizado.
- Trabajar solo en desarrollo. No aplicar SQL, políticas, Edge, OTP, pagos, despliegues ni contenido editorial de producción sin la autorización correspondiente.

## 5. Identificadores y evidencias localizadas el 06/12/2026 (LECTURA, no modificación)

- La pestaña `PAQUETE_T1_120_EDITORIAL_20261101` del Banco Maestro específico registra **120 IDs distintos: 60 REAL + 60 ORIGINAL**. Su estado editorial e identidad con los libros deben cotejarse antes de lanzamiento.
- Las tablas Supabase `tema1_real_game_questions` y `tema1_game_questions` contienen 60 registros cada una con estado `APROBADA_PARA_JUEGO`. Ese estado técnico no acredita equivalencia entre ediciones o la aceptación editorial del libro.
- El respaldo `RESPALDO_PRESELECCION_600_2026-11-01` existe, pero no se ha acreditado en esta revisión una lista final de **600 IDs impresos**. No asumir que todas sus filas son selección impresa.
- La hoja `SUBALTERNO` del archivo `Preguntas y test Subalterno y Conserje` contiene **2.127 registros etiquetados con temas 1–10** según lectura (no una colección de Aula 2). El inventario cerrado de **1.185** requiere lista o manifiesto de IDs propia y cotejo con las hojas fuente: **no inferir la pertenencia por estar en la hoja general**.
- Las colecciones de Aula Virtual 1 (1.200) y Aula Virtual 2 (1.185) **no están acreditadas como manifiestos cerrados de IDs en esta revisión**. No presentarlas como material ya desplegado.
- Referencias conservadas: hoja del Banco Tema 1 `1sLFGfYdvKszvZPBiGKDUnb1e6p6LwHsuWWzlBDRTP2Q`; hoja Subalterno `1ARWf5ux20DYs9BCoiitZNvFxha7OaL_6jv5PNt6OnLw`; respaldo preselección 600 `1BuICqkEqBlx69dxWrhcmyLldGLA0tvZoSt6UNg2q5mc`. Los documentos originales no se modifican.

## 6. Condiciones de aceptación para futuras entregas

1. Manifiestos versionados con `collection_key`, `edition`, `question_id` y `review_status`, obtenidos de selecciones existentes (esos nombres son **propuesta de formato**, no columnas afirmadas como presentes).
2. Libro físico: 600 IDs únicos, 60 × 10; Tema 1 iguales a los del libro específico de Constitución.
3. Aula Virtual 1: 1.200 IDs únicos, 600 reales/600 propias, 120 × 10; comprobación cruzada de duplicados.
4. Aula Virtual 2: 1.185 IDs de su selección cerrada; no autoimportar ni volcar al libro.
5. Juegos y progreso: prueba de aislamiento cruzado entre cuentas/permisos/aulas; usuarios sin permiso no obtienen preguntas, archivos, claves, resultados ajenos ni enlaces a recursos privados.
6. Cualquier resultado de auditoría debe diferenciar claramente **comprobado**, **preparado en desarrollo**, **bloqueado** y **pendiente de aprobación**.

**Prohibido aprobar lanzamientos sin las verificaciones anteriores. No modificar originales ni producir cambios en producción desde este contrato.**
