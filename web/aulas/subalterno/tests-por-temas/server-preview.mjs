#!/usr/bin/env node
/**
 * Servidor de maqueta funcional · Modalidad 1 "Tests por temas"
 * ------------------------------------------------------------------
 * SOLO LOCAL. Sin base de datos, sin Google Sheets, sin producción.
 *
 * Demuestra el contrato real:
 *   - catálogo público sin claves;
 *   - selección sin repetición;
 *   - una sola sesión en curso por usuario (la anterior pasa a ABANDONADA);
 *   - corrección en servidor;
 *   - en modo EXAMEN la clave NUNCA viaja al cliente.
 *
 * Uso:
 *   node preview/tests-por-temas/server-preview.mjs
 *   node preview/tests-por-temas/server-preview.mjs --port 8790
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  CANTIDADES,
  TEMAS,
  PROCEDENCIAS,
  FILTROS_PROCEDENCIA,
  leerTablaLibroTest,
  normalizarFilasLibroTest,
  construirCatalogoPorTemas,
  seleccionarPreguntasPorTemas,
  serializarPreguntaAlumno,
  corregirRespuesta,
  planificarSesionUnica,
  ErrorCatalogo
} from '../../lib/libroTestAdapter.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(AQUI, '../..');
const args = process.argv.slice(2);
const arg = (nombre, defecto = null) => {
  const i = args.indexOf(`--${nombre}`);
  return i >= 0 ? args[i + 1] : defecto;
};
const PUERTO = Number(arg('port', process.env.AULA2_PREVIEW_PORT || 8790));
const HOST = arg('host', '127.0.0.1');
const ENTRADA = path.resolve(
  arg('entrada', path.join(ROOT, 'data/source/LIBRO_TEST_COMPLETO.seleccion_definitiva_1150.csv'))
);

if (!fs.existsSync(ENTRADA)) {
  console.error(`No existe la entrada local: ${ENTRADA}`);
  process.exit(2);
}

const tabla = leerTablaLibroTest(ENTRADA);
const preguntas = normalizarFilasLibroTest(tabla.filas);
const catalogo = construirCatalogoPorTemas(preguntas);
const porId = new Map(preguntas.filter((q) => q.aptaCatalogo).map((q) => [q.idPregunta, q]));

const USUARIO_DEMO = 'demo-local';
const USUARIO_DEMO_DATOS = {
  id: USUARIO_DEMO,
  email: 'alumno.demo@local',
  nombre: 'Alumno de prueba local',
  origen: 'fixture-local'
};

/**
 * Persistencia de prueba LOCAL (archivo JSON junto a la maqueta).
 * Reproduce el contrato de /api/aula/progreso del aula real sin tocar
 * Supabase, autenticación, permisos ni pagos. En producción se sustituye
 * por el usuario autenticado real; aquí solo sirve para probar que el
 * progreso sobrevive al cambio de "dispositivo" (mismo servidor local).
 */
const ARCHIVO_ESTADO_LOCAL = path.join(AQUI, 'datos/estado-usuario-demo-local.json');

function estadoLocalVacio() {
  return {
    version: 1,
    usuarios: {
      [USUARIO_DEMO]: {
        progreso: {
          intentos: 0,
          preguntasPracticadas: {},
          aciertos: 0,
          errores: 0,
          blancos: 0,
          porTema: {}
        },
        sesiones: {}
      }
    }
  };
}

function leerEstadoLocal() {
  try {
    if (!fs.existsSync(ARCHIVO_ESTADO_LOCAL)) return estadoLocalVacio();
    const datos = JSON.parse(fs.readFileSync(ARCHIVO_ESTADO_LOCAL, 'utf8'));
    if (!datos?.usuarios?.[USUARIO_DEMO]?.progreso) return estadoLocalVacio();
    return datos;
  } catch {
    return estadoLocalVacio();
  }
}

const estadoLocal = leerEstadoLocal();
if (!estadoLocal.usuarios[USUARIO_DEMO].sesiones) {
  estadoLocal.usuarios[USUARIO_DEMO].sesiones = {};
}
if (!estadoLocal.usuarios[USUARIO_DEMO].progreso.preguntasPracticadas ||
    typeof estadoLocal.usuarios[USUARIO_DEMO].progreso.preguntasPracticadas !== 'object') {
  estadoLocal.usuarios[USUARIO_DEMO].progreso.preguntasPracticadas = {};
}

function guardarEstadoLocal() {
  estadoLocal.usuarios[USUARIO_DEMO].sesiones = Object.fromEntries(sesiones);
  fs.mkdirSync(path.dirname(ARCHIVO_ESTADO_LOCAL), { recursive: true });
  fs.writeFileSync(ARCHIVO_ESTADO_LOCAL, JSON.stringify(estadoLocal, null, 2), 'utf8');
}

const sesiones = new Map(Object.entries(estadoLocal.usuarios[USUARIO_DEMO].sesiones));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function enviarJson(res, estado, payload) {
  const cuerpo = JSON.stringify(payload);
  res.writeHead(estado, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(cuerpo),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(cuerpo);
}

function enviarError(res, error) {
  const estado = error instanceof ErrorCatalogo ? 409 : 400;
  enviarJson(res, estado, {
    ok: false,
    error: {
      code: error.codigo || error.code || 'ERROR',
      message: error.message,
      ...(error.extra || {})
    }
  });
}

async function leerJson(req) {
  const trozos = [];
  let tamano = 0;
  for await (const trozo of req) {
    tamano += trozo.length;
    if (tamano > 512 * 1024) throw new Error('Cuerpo demasiado grande');
    trozos.push(trozo);
  }
  if (!trozos.length) return {};
  try {
    return JSON.parse(Buffer.concat(trozos).toString('utf8'));
  } catch {
    throw new Error('JSON inválido');
  }
}

function sesionActiva(usuarioId = USUARIO_DEMO) {
  return [...sesiones.values()].find((s) => s.usuarioId === usuarioId && s.estado === 'EN_CURSO') || null;
}

function preguntasDeSesion(sesion) {
  return sesion.preguntas.map((id) => porId.get(id)).filter(Boolean);
}

function progresoDemo() {
  return estadoLocal.usuarios[USUARIO_DEMO].progreso;
}

function temaDePregunta(idPregunta) {
  const q = porId.get(idPregunta);
  return q ? { id: q.temaId, nombre: q.temaNombre, enunciado: q.enunciado } : null;
}

function registrarIntento(idPregunta, resultado) {
  const p = progresoDemo();
  const tema = temaDePregunta(idPregunta);
  if (!tema) return;
  if (!p.porTema[tema.id]) {
    p.porTema[tema.id] = {
      temaId: tema.id,
      nombre: tema.nombre,
      total: catalogo.temas.find((t) => t.id === tema.id)?.total || 0,
      intentos: 0,
      aciertos: 0,
      errores: 0,
      blancos: 0,
      practicadas: 0
    };
  }
  const fila = p.porTema[tema.id];
  fila.nombre = tema.nombre;
  const esNueva = !p.preguntasPracticadas[idPregunta];
  if (esNueva) {
    p.preguntasPracticadas[idPregunta] = true;
    fila.practicadas += 1;
  }
  fila.intentos += 1;
  p.intentos += 1;
  if (resultado === 'ACIERTO') { p.aciertos += 1; fila.aciertos += 1; }
  else if (resultado === 'ERROR') { p.errores += 1; fila.errores += 1; }
  else { p.blancos += 1; fila.blancos += 1; }
}

function contabilizarRespuesta(sesion, idPregunta, resultado) {
  if (!sesion.intentosContabilizados) sesion.intentosContabilizados = [];
  if (sesion.intentosContabilizados.includes(idPregunta)) return;
  sesion.intentosContabilizados.push(idPregunta);
  registrarIntento(idPregunta, resultado);
}

function datosProgresoUsuario() {
  const p = progresoDemo();
  const practicadas = new Set(Object.keys(p.preguntasPracticadas || {}));
  const errores = new Map();
  const marcadas = new Map();

  for (const sesion of sesiones.values()) {
    if (sesion.usuarioId !== USUARIO_DEMO) continue;
    for (const idPregunta of Object.keys(sesion.respuestas || {})) {
      if (sesion.respuestas[idPregunta]) practicadas.add(idPregunta);
    }
    for (const idPregunta of Object.keys(sesion.marcadas || {})) {
      if (sesion.marcadas[idPregunta]) {
        const tema = temaDePregunta(idPregunta);
        marcadas.set(idPregunta, {
          idPregunta,
          temaId: tema?.id ?? null,
          temaNombre: tema?.nombre ?? 'Tema desconocido',
          enunciado: tema?.enunciado ?? idPregunta,
          marcadaAt: sesion.marcadas[idPregunta].marcadaAt || null
        });
      }
    }
    for (const detalle of sesion.resumen?.detalle || []) {
      if (detalle.resultado !== 'ERROR') continue;
      const tema = temaDePregunta(detalle.idPregunta);
      const anterior = errores.get(detalle.idPregunta) || { count: 0 };
      errores.set(detalle.idPregunta, {
        idPregunta: detalle.idPregunta,
        temaId: tema?.id ?? null,
        temaNombre: tema?.nombre ?? 'Tema desconocido',
        enunciado: tema?.enunciado ?? detalle.idPregunta,
        count: anterior.count + 1,
        ultimoIntento: sesion.finalizadaEn || sesion.creadaEn
      });
    }
  }

  const intentos = p.intentos;
  const aciertos = p.aciertos;
  const erroresTotales = p.errores;
  const porTema = catalogo.temas.map((t) => {
    const fila = p.porTema[t.id] || {};
    const filaIntentos = Number(fila.intentos || 0);
    const filaAciertos = Number(fila.aciertos || 0);
    return {
      id: t.id,
      temaId: t.id,
      nombre: t.nombre,
      total: t.total,
      disponibles: t.total,
      intentos: filaIntentos,
      aciertos: filaAciertos,
      errores: Number(fila.errores || 0),
      fallos: Number(fila.errores || 0),
      blancos: Number(fila.blancos || 0),
      practicadas: Number(fila.practicadas || 0),
      porcentaje: filaIntentos ? Math.round((filaAciertos / filaIntentos) * 100) : 0
    };
  });

  const activa = sesionActiva();
  const sesionesFinalizadas = [...sesiones.values()]
    .filter((s) => s.usuarioId === USUARIO_DEMO && s.estado === 'FINALIZADA')
    .sort((a, b) => String(b.finalizadaEn || '').localeCompare(String(a.finalizadaEn || '')))
    .slice(0, 10)
    .map((s) => ({
      id: s.id,
      modo: s.modo,
      cantidad: s.cantidad,
      aciertos: s.resumen?.aciertos || 0,
      errores: s.resumen?.errores || 0,
      fallos: s.resumen?.errores || 0,
      blancos: s.resumen?.blancos || 0,
      puntuacion: s.resumen?.puntuacion || 0,
      finalizadoAt: s.finalizadaEn
    }));

  return {
    objetivo: catalogo.totalAptas,
    usuario: USUARIO_DEMO_DATOS,
    origen: 'fixture-local',
    intentos,
    aciertos,
    errores: erroresTotales,
    fallos: erroresTotales,
    blancos: p.blancos,
    preguntasPracticadas: practicadas.size,
    practicadas: practicadas.size,
    porcentaje: intentos ? Math.round((aciertos / intentos) * 100) : 0,
    coberturaPct: catalogo.totalAptas
      ? Math.round((Math.min(practicadas.size, catalogo.totalAptas) / catalogo.totalAptas) * 1000) / 10
      : 0,
    porTema,
    marcadas: [...marcadas.values()],
    pendientesRepaso: [...errores.values()],
    pendientesRepasoTotal: errores.size,
    sesiones: sesionesFinalizadas,
    testPendiente: activa
      ? {
          id: activa.id,
          modo: activa.modo,
          cantidad: activa.cantidad,
          temas: activa.temas,
          procedencia: activa.procedencia,
          totalRespondidas: Object.keys(activa.respuestas || {}).length,
          creadaEn: activa.creadaEn
        }
      : null
  };
}

function serializarSesion(sesion) {
  const preguntasSesion = preguntasDeSesion(sesion);
  return {
    id: sesion.id,
    modo: sesion.modo,
    modoCorreccion: sesion.modo,
    temas: sesion.temas,
    procedencia: sesion.procedencia,
    cantidad: sesion.cantidad,
    estado: sesion.estado,
    creadaEn: sesion.creadaEn,
    abandonadaEn: sesion.abandonadaEn,
    finalizadaEn: sesion.finalizadaEn,
    totalRespondidas: Object.keys(sesion.respuestas).length,
    resumen: sesion.resumen || null,
    preguntas: preguntasSesion.map((q) => {
      const opcion = sesion.respuestas[q.idPregunta] ?? null;
      return {
        // Nunca se incluye la clave ni la explicación en la sesión.
        // La clave solo la produce corregirRespuesta() en el servidor.
        ...serializarPreguntaAlumno(q, { revelarClave: false }),
        opcion,
        marcada: Boolean(sesion.marcadas?.[q.idPregunta])
      };
    })
  };
}

function marcarAbandonadas(sesionesActivas, motivo) {
  const plan = planificarSesionUnica(sesionesActivas, null);
  for (const id of plan.abandonar) {
    const s = sesiones.get(id);
    if (s) {
      s.estado = 'ABANDONADA';
      s.abandonadaEn = new Date().toISOString();
      s.motivoAbandono = motivo;
    }
  }
  return plan.abandonar;
}

function validarModo(valor) {
  const modo = String(valor || 'GUIADO').toUpperCase();
  if (!['GUIADO', 'EXAMEN'].includes(modo)) {
    throw new ErrorCatalogo('MODO_NO_VALIDO', 'El modo debe ser GUIADO o EXAMEN.');
  }
  return modo;
}

function validarProcedencia(valor) {
  const procedencia = String(valor || 'AMBAS').toUpperCase();
  if (!FILTROS_PROCEDENCIA.includes(procedencia)) {
    throw new ErrorCatalogo('PROCEDENCIA_INVALIDA', `Procedencia no válida: ${valor}`);
  }
  return procedencia;
}

function crearSesion({ temas, cantidad, modo, procedencia }) {
  const modoLimpio = validarModo(modo);
  const procedenciaLimpia = validarProcedencia(procedencia);
  const cantidadNum = Number(cantidad);
  if (!CANTIDADES.includes(cantidadNum)) {
    throw new ErrorCatalogo('CANTIDAD_NO_VALIDA', `Cantidad no permitida. Use ${CANTIDADES.join(', ')}.`);
  }
  const seleccion = seleccionarPreguntasPorTemas({
    preguntas,
    temas,
    cantidad: cantidadNum,
    procedencia: procedenciaLimpia
  });

  const anteriores = marcarAbandonadas(
    [...sesiones.values()].filter((s) => s.usuarioId === USUARIO_DEMO),
    'Se inicia una nueva sesión de estudio'
  );

  const sesion = {
    id: `ses-${crypto.randomBytes(6).toString('hex')}`,
    usuarioId: USUARIO_DEMO,
    modo: modoLimpio,
    temas: [...new Set(temas.map(Number))],
    procedencia: procedenciaLimpia,
    cantidad: cantidadNum,
    preguntas: seleccion.map((q) => q.idPregunta),
    respuestas: {},
    marcadas: {},
    intentosContabilizados: [],
    estado: 'EN_CURSO',
    creadaEn: new Date().toISOString(),
    abandonadaEn: null,
    finalizadaEn: null,
    resumen: null
  };
  sesiones.set(sesion.id, sesion);
  guardarEstadoLocal();
  return { sesion, abandonadas: anteriores };
}

function obtenerSesion(id) {
  const sesion = sesiones.get(id);
  if (!sesion || sesion.usuarioId !== USUARIO_DEMO) {
    const error = new ErrorCatalogo('SESION_NO_ENCONTRADA', 'No se ha encontrado la sesión.');
    error.status = 404;
    throw error;
  }
  return sesion;
}

function responder(sesion, idPregunta, opcion, marcada) {
  if (sesion.estado !== 'EN_CURSO') {
    throw new ErrorCatalogo('SESION_NO_ACTIVA', 'La sesión ya no está en curso.');
  }
  const q = porId.get(idPregunta);
  if (!q || !sesion.preguntas.includes(idPregunta)) {
    throw new ErrorCatalogo('PREGUNTA_NO_PERTENECE', 'La pregunta no pertenece a esta sesión.');
  }
  if (!sesion.marcadas) sesion.marcadas = {};
  if (marcada === true) sesion.marcadas[idPregunta] = { marcadaAt: new Date().toISOString() };
  else if (marcada === false) delete sesion.marcadas[idPregunta];

  // Marcar sin responder: no se modifica la respuesta registrada.
  if (opcion === undefined && marcada !== undefined) {
    guardarEstadoLocal();
    return { guardada: true, marcada: Boolean(sesion.marcadas[idPregunta]) };
  }

  const letra = String(opcion ?? '').trim().toUpperCase();
  const letrasValidas = q.opciones.map((o) => o.letra);
  if (letra && !letrasValidas.includes(letra)) {
    throw new ErrorCatalogo('OPCION_INVALIDA', 'Selecciona una opción válida.');
  }
  sesion.respuestas[idPregunta] = letra || null;

  if (sesion.modo === 'GUIADO') {
    // Corrección inmediata en servidor: aquí sí se devuelve la clave al alumno.
    const resultado = corregirRespuesta(q, letra, { revelarClave: true });
    if (letra) contabilizarRespuesta(sesion, idPregunta, resultado.resultado);
    guardarEstadoLocal();
    return { guardada: true, marcada: Boolean(sesion.marcadas?.[idPregunta]), resultado };
  }
  // EXAMEN: se guarda la respuesta, pero no se revela nada. La corrección
  // y el cómputo de intentos se hacen al finalizar, también en servidor.
  guardarEstadoLocal();
  return { guardada: true };
}

function finalizar(sesion) {
  if (sesion.estado === 'FINALIZADA') return sesion.resumen;
  const preguntasSesion = preguntasDeSesion(sesion);
  let aciertos = 0;
  let errores = 0;
  let blancos = 0;
  const detalle = [];
  for (const q of preguntasSesion) {
    const opcion = sesion.respuestas[q.idPregunta] ?? null;
    const correccion = corregirRespuesta(q, opcion, { revelarClave: sesion.modo === 'GUIADO' });
    if (correccion.resultado === 'ACIERTO') aciertos += 1;
    else if (correccion.resultado === 'ERROR') errores += 1;
    else blancos += 1;
    detalle.push({ idPregunta: q.idPregunta, opcion, ...correccion });
  }
  const total = preguntasSesion.length;
  sesion.estado = 'FINALIZADA';
  sesion.finalizadaEn = new Date().toISOString();
  sesion.resumen = {
    total,
    aciertos,
    errores,
    blancos,
    puntuacion: total ? Math.round((aciertos / total) * 10000) / 100 : 0,
    detalle
  };
  // En EXAMEN la clave no se envió al cliente: se contabiliza aquí, en servidor.
  // En GUIADO las respuestas ya están contabilizadas al responder.
  if (sesion.modo === 'EXAMEN') {
    for (const detalleItem of detalle) {
      if (detalleItem.opcion) contabilizarRespuesta(sesion, detalleItem.idPregunta, detalleItem.resultado);
    }
  }
  guardarEstadoLocal();
  return sesion.resumen;
}

function catalogoPublico() {
  return {
    generadoAt: catalogo.generadoAt,
    fuente: catalogo.fuente,
    aviso: catalogo.aviso,
    esMuestraLocal: catalogo.esMuestraLocal,
    etiquetasDatos: catalogo.etiquetasDatos,
    entrada: path.basename(ENTRADA),
    cantidades: CANTIDADES,
    procedencias: {
      REALES: { tipo: PROCEDENCIAS.EXAMEN_OFICIAL.tipo, etiqueta: PROCEDENCIAS.EXAMEN_OFICIAL.label },
      PROPIAS: { tipo: PROCEDENCIAS.CREACION_PROPIA.tipo, etiqueta: PROCEDENCIAS.CREACION_PROPIA.label }
    },
    totalPreguntas: catalogo.totalAptas,
    porProcedencia: catalogo.porProcedencia,
    temas: catalogo.temas
  };
}

/** Modalidades aún sin pantalla propia: plantilla mínima + nombre. */
const DESARROLLO = {
  '/tests-aleatorios': { nombre: 'Tests aleatorios', numero: '02', color: '#B7EFA8' },
  '/simulacros': { nombre: 'Simulacros', numero: '03', color: '#FFF59B' },
  '/normativa': { nombre: 'Normativa y consulta rápida', numero: '06', color: '#A6F5D8' }
};

function enviarRecurso(res, datos, ext) {
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': Buffer.byteLength(datos),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'"
  });
  res.end(datos);
}

function servirEstatico(req, res, rutaUrl) {
  const relativas = {
    '/': 'index.html',
    '/index.html': 'index.html',
    '/tests-por-temas': 'index.html',
    '/tests-por-temas/index.html': 'index.html',
    '/tests-por-temas/app.js': 'app.js',
    '/tests-por-temas/styles.css': 'styles.css',
    '/tests-por-temas/aula2-theme.css': '../aula2-theme.css',
    '/app.js': 'app.js',
    '/styles.css': 'styles.css',
    '/datos/entrenador-radar-comentarios-aprobados.json': 'datos/entrenador-radar-comentarios-aprobados.json',
    '/aula2-theme.css': '../aula2-theme.css',
    '/paleta-aula2.html': '../paleta-aula2.html',
    '/captura-aula2.html': '../captura-aula2.html',
    '/captura-aula2.js': '../captura-aula2.js',
    '/inicio': '../inicio/index.html',
    '/inicio/index.html': '../inicio/index.html',
    '/inicio/styles.css': '../inicio/styles.css',
    '/inicio/app.js': '../inicio/app.js',
    '/en-desarrollo/styles.css': '../en-desarrollo/styles.css',
    '/te-explicamos': '../te-explicamos/index.html',
    '/te-explicamos/index.html': '../te-explicamos/index.html',
    '/te-explicamos/styles.css': '../te-explicamos/styles.css',
    '/te-explicamos/app.js': '../te-explicamos/app.js',
    '/te-explicamos/datos/fixtures.json': '../te-explicamos/datos/fixtures.json',
    '/te-explicamos/datos/explicaciones.json': '../te-explicamos/datos/explicaciones.json',
    '/te-explicamos/aula2-theme.css': '../aula2-theme.css',
    '/mis-errores': '../mis-errores/index.html',
    '/mis-errores/index.html': '../mis-errores/index.html',
    '/mis-errores/styles.css': '../mis-errores/styles.css',
    '/mis-errores/app.js': '../mis-errores/app.js',
    '/assets/marca-faro-dorado.jpg': '../assets/marca-faro-dorado.jpg'
  };
  const relativa = relativas[rutaUrl];
  if (relativa) {
    const archivo = path.join(AQUI, relativa);
    if (!fs.existsSync(archivo)) return false;
    const datos = fs.readFileSync(archivo);
    enviarRecurso(res, datos, path.extname(archivo).toLowerCase());
    return true;
  }

  const desarrollo = DESARROLLO[rutaUrl];
  if (desarrollo) {
    const plantilla = path.join(AQUI, '../en-desarrollo/index.html');
    if (!fs.existsSync(plantilla)) return false;
    const html = fs.readFileSync(plantilla, 'utf8')
      .replaceAll('{{MODALIDAD}}', desarrollo.nombre)
      .replaceAll('{{NUMERO}}', desarrollo.numero)
      .replaceAll('{{COLOR}}', desarrollo.color);
    enviarRecurso(res, html, '.html');
    return true;
  }

  return false;
}

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    // Acepta rutas con o sin barra final, salvo la raíz.
    const ruta = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/';

    if (req.method === 'GET' && servirEstatico(req, res, ruta)) return;

    if (req.method === 'GET' && ruta === '/api/catalogo') {
      return enviarJson(res, 200, {
        ok: true,
        catalogo: catalogoPublico(),
        temas: TEMAS
      });
    }

    // Contrato real de autenticación del aula. En local se autentica
    // automáticamente el fixture de prueba; en producción lo sustituye
    // la sesión real sin cambiar el cliente.
    if (req.method === 'GET' && ruta === '/api/sesion') {
      return enviarJson(res, 200, {
        ok: true,
        autenticado: true,
        usuario: USUARIO_DEMO_DATOS
      });
    }

    if (req.method === 'GET' && ruta === '/api/sesion/activa') {
      const activa = sesionActiva();
      return enviarJson(res, 200, {
        ok: true,
        sesion: activa ? serializarSesion(activa) : null,
        testPendiente: activa ? datosProgresoUsuario().testPendiente : null,
        abandonadas: [...sesiones.values()]
          .filter((s) => s.usuarioId === USUARIO_DEMO && s.estado === 'ABANDONADA')
          .map((s) => ({ id: s.id, abandonadaEn: s.abandonadaEn }))
      });
    }

    if (req.method === 'GET' && ruta === '/api/aula/progreso') {
      return enviarJson(res, 200, { ok: true, progreso: datosProgresoUsuario() });
    }

    if (req.method === 'GET' && ruta === '/api/aula/errores') {
      const progreso = datosProgresoUsuario();
      return enviarJson(res, 200, {
        ok: true,
        errores: {
          pendientes: progreso.pendientesRepaso,
          historial: progreso.sesiones
        }
      });
    }

    if (req.method === 'POST' && ruta === '/api/sesion') {
      const cuerpo = await leerJson(req);
      const { sesion, abandonadas } = crearSesion({
        temas: Array.isArray(cuerpo.temas) ? cuerpo.temas : [cuerpo.temas],
        cantidad: cuerpo.cantidad,
        modo: cuerpo.modo,
        procedencia: cuerpo.procedencia
      });
      return enviarJson(res, 201, {
        ok: true,
        sesion: serializarSesion(sesion),
        abandonadas,
        aviso: abandonadas.length
          ? 'La sesión anterior ha pasado a ABANDONADA. No se ha borrado su historial.'
          : null
      });
    }

    // Repaso de errores (local/QA): crea una sesión con preguntas pendientes reales.
    if (req.method === 'POST' && ruta === '/api/aula/test') {
      const cuerpo = await leerJson(req);
      const modo = String(cuerpo.modo || '').trim().toLowerCase();
      if (modo === 'repaso_errores' || modo === 'repaso') {
        const progreso = construirProgreso();
        const pendientes = progreso.pendientesRepaso || [];
        const idsPedidos = Array.isArray(cuerpo.ids) ? new Set(cuerpo.ids.map(String)) : null;
        const seleccion = (idsPedidos ? pendientes.filter((p) => idsPedidos.has(String(p.idPregunta))) : pendientes)
          .map((p) => porId.get(p.idPregunta))
          .filter(Boolean)
          .slice(0, Math.max(1, Math.min(Number(cuerpo.cantidad) || pendientes.length || 20, 60)));
        if (!seleccion.length) {
          throw new ErrorCatalogo('SIN_ERRORES_PENDIENTES', 'No hay errores pendientes para repasar con esos filtros.');
        }
        const anteriores = marcarAbandonadas(
          [...sesiones.values()].filter((s) => s.usuarioId === USUARIO_DEMO),
          'Se inicia una nueva sesión de repaso'
        );
        const sesion = {
          id: `ses-${crypto.randomBytes(6).toString('hex')}`,
          usuarioId: USUARIO_DEMO,
          modo: 'GUIADO',
          modoOrigen: 'repaso_errores',
          temas: [...new Set(seleccion.map((q) => q.temaId))],
          procedencia: PROCEDENCIAS.AMBAS.valor,
          cantidad: seleccion.length,
          preguntas: seleccion.map((q) => q.idPregunta),
          respuestas: {},
          marcadas: {},
          intentosContabilizados: [],
          estado: 'EN_CURSO',
          creadaEn: new Date().toISOString(),
          abandonadaEn: null,
          finalizadaEn: null,
          resumen: null
        };
        sesiones.set(sesion.id, sesion);
        guardarEstadoLocal();
        return enviarJson(res, 201, {
          ok: true,
          sesion: serializarSesion(sesion),
          abandonadas: anteriores,
          aviso: anteriores.length ? 'La sesión anterior ha pasado a ABANDONADA. No se ha borrado su historial.' : null
        });
      }
      // Compatibilidad local: creación normal (delegar al mismo flujo que /api/sesion)
      const { sesion, abandonadas } = crearSesion({
        temas: Array.isArray(cuerpo.temas) ? cuerpo.temas : [cuerpo.tema || cuerpo.temas].flat().filter(Boolean),
        cantidad: cuerpo.cantidad ?? cuerpo.numPreguntas,
        modo: cuerpo.modo || 'GUIADO',
        procedencia: cuerpo.procedencia || 'AMBAS'
      });
      return enviarJson(res, 201, { ok: true, sesion: serializarSesion(sesion), abandonadas });
    }

    const coincidencia = ruta.match(/^\/api\/sesion\/([^/]+)(?:\/(responder|finalizar|abandonar))?$/);
    if (coincidencia) {
      const [, id, accion] = coincidencia;
      const sesion = obtenerSesion(id);

      if (req.method === 'GET' && !accion) {
        return enviarJson(res, 200, {
          ok: true,
          sesion: serializarSesion(sesion),
          // En examen no se envía la clave ni siquiera al consultar la sesión.
          puedeRevelar: sesion.modo === 'GUIADO'
        });
      }

      if (req.method === 'POST' && accion === 'responder') {
        const cuerpo = await leerJson(req);
        const resultado = responder(sesion, cuerpo.idPregunta, cuerpo.opcion, cuerpo.marcada);
        return enviarJson(res, 200, { ok: true, ...resultado });
      }

      if (req.method === 'POST' && accion === 'finalizar') {
        const resumen = finalizar(sesion);
        return enviarJson(res, 200, { ok: true, resumen, sesion: serializarSesion(sesion) });
      }

      if (req.method === 'POST' && accion === 'abandonar') {
        if (sesion.estado === 'EN_CURSO') {
          sesion.estado = 'ABANDONADA';
          sesion.abandonadaEn = new Date().toISOString();
          sesion.motivoAbandono = 'Abandonada por el alumno';
          guardarEstadoLocal();
        }
        return enviarJson(res, 200, { ok: true, sesion: serializarSesion(sesion) });
      }
    }

    // Alias con el nombre del contrato real (/api/aula/test/...) para que el
    // cliente pueda cambiar al backend real sin reescribir la lógica.
    const coincidenciaAula = ruta.match(/^\/api\/aula\/test\/([^/]+)(?:\/(responder|finalizar))?$/);
    if (coincidenciaAula) {
      const [, id, accion] = coincidenciaAula;
      const sesion = obtenerSesion(id);
      if (req.method === 'GET' && !accion) {
        return enviarJson(res, 200, { ok: true, sesion: serializarSesion(sesion) });
      }
      if (req.method === 'POST' && accion === 'responder') {
        const cuerpo = await leerJson(req);
        const resultado = responder(sesion, cuerpo.idPregunta ?? cuerpo.preguntaId, cuerpo.opcion, cuerpo.marcada);
        return enviarJson(res, 200, { ok: true, resultado });
      }
      if (req.method === 'POST' && accion === 'finalizar') {
        const resumen = finalizar(sesion);
        return enviarJson(res, 200, { ok: true, resultado: resumen });
      }
    }

    if (req.method === 'GET' && ruta === '/api/demo/estado') {
      return enviarJson(res, 200, {
        ok: true,
        almacen: 'archivo-local-de-prueba',
        entrada: path.basename(ENTRADA),
        totalFilas: preguntas.length,
        totalAptas: catalogo.totalAptas,
        sesiones: [...sesiones.values()].map((s) => ({
          id: s.id,
          estado: s.estado,
          modo: s.modo,
          cantidad: s.cantidad,
          creadaEn: s.creadaEn
        }))
      });
    }

    enviarJson(res, 404, { ok: false, error: { code: 'NO_ENCONTRADO', message: 'Ruta no encontrada.' } });
  } catch (error) {
    if (error.status === 404) {
      return enviarJson(res, 404, {
        ok: false,
        error: { code: error.codigo || 'NO_ENCONTRADO', message: error.message }
      });
    }
    enviarError(res, error);
  }
});

servidor.listen(PUERTO, HOST, () => {
  console.log('');
  console.log('  Maqueta local · Tests por temas (Aula 2)');
  console.log(`  http://${HOST}:${PUERTO}/`);
  console.log('');
  console.log(`  Entrada local: ${ENTRADA}`);
  console.log(`  Preguntas aptas: ${catalogo.totalAptas} / ${preguntas.length}`);
  console.log('  Persistencia local de prueba: datos/estado-usuario-demo-local.json');
  console.log('  Sin base de datos. Sin Google Sheets. Sin producción.');
  console.log('');
});
