/* Tests por temas · Aula 3 · banco definitivo y servidor (Supabase)
   Consume la API local del servidor de preview. No contiene claves. */
'use strict';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const STORAGE_KEY = 'aula3_ficha1_tests_por_temas_v1';

function cargarStore() {
  try {
    const raw = null; // Only server is durable, no private question text stored client-side.
    if (!raw) return { version: 1, errores: {}, marcadas: {}, stats: { totalTests: 0, totalPreguntas: 0, aciertos: 0, errores: 0, blancos: 0, porTema: {} }, updatedAt: null };
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') throw new Error('store invalido');
    data.errores = data.errores && typeof data.errores === 'object' ? data.errores : {};
    data.marcadas = data.marcadas && typeof data.marcadas === 'object' ? data.marcadas : {};
    data.stats = data.stats && typeof data.stats === 'object' ? data.stats : {};
    data.stats.totalTests = Number(data.stats.totalTests || 0);
    data.stats.totalPreguntas = Number(data.stats.totalPreguntas || 0);
    data.stats.aciertos = Number(data.stats.aciertos || 0);
    data.stats.errores = Number(data.stats.errores || 0);
    data.stats.blancos = Number(data.stats.blancos || 0);
    data.stats.porTema = data.stats.porTema && typeof data.stats.porTema === 'object' ? data.stats.porTema : {};
    return data;
  } catch {
    return { version: 1, errores: {}, marcadas: {}, stats: { totalTests: 0, totalPreguntas: 0, aciertos: 0, errores: 0, blancos: 0, porTema: {} }, updatedAt: null };
  }
}

function guardarStore() {
  estado.store.updatedAt = new Date().toISOString();
  // State is kept in memory only; server persists marks and results.
}

const estado = {
  catalogo: null,
  temasSeleccionados: new Set(),
  procedencia: 'AMBAS',
  cantidad: null,
  modo: 'EXAMEN',
  sesion: null,
  indice: 0,
  respuestas: {},
  feedback: {},
  resultado: null,
  configAnterior: null,
  store: cargarStore(),
  autenticado: false,
  usuario: null,
  progresoUsuario: null
};

function esMarcada(idPregunta) {
  return Boolean(estado.store.marcadas[idPregunta]);
}

async function toggleMarcada(idPregunta) {
  if (!idPregunta) return;
  const marcada = !estado.store.marcadas[idPregunta];
  if (marcada) estado.store.marcadas[idPregunta] = { marcadaAt: new Date().toISOString() };
  else delete estado.store.marcadas[idPregunta];
  guardarStore();
  renderProgresoLocal();

  // Con usuario de prueba autenticado, la marca viaja al servidor con el
  // mismo endpoint de respuesta (/api/sesion/:id/responder), sin sistema
  // paralelo. Sin sesión en curso se conserva solo en el dispositivo.
  if (estado.autenticado && estado.sesion?.estado === 'EN_CURSO') {
    try {
      await api(`/api/sesion/${estado.sesion.id}/responder`, {
        method: 'POST',
        body: JSON.stringify({ idPregunta, marcada })
      });
      await cargarProgresoUsuario();
    } catch (error) {
      toast(`No se ha podido guardar la marca en la cuenta: ${error.message}`, 'error');
    }
  }
}

function registrarResultadoFinal(sesion, resumen) {
  const porId = new Map((sesion.preguntas || []).map((p) => [p.idPregunta, p]));
  const st = estado.store.stats;
  st.totalTests += 1;
  st.totalPreguntas += resumen.total;
  st.aciertos += resumen.aciertos;
  st.errores += resumen.errores;
  st.blancos += resumen.blancos;
  for (const detalle of resumen.detalle || []) {
    const p = porId.get(detalle.idPregunta);
    const temaId = p ? p.temaId : 'desconocido';
    const temaNombre = p ? p.temaNombre : 'Tema desconocido';
    if (!st.porTema[temaId]) st.porTema[temaId] = { temaId, nombre: temaNombre, total: 0, aciertos: 0, errores: 0, blancos: 0 };
    const t = st.porTema[temaId];
    t.nombre = temaNombre;
    t.total += 1;
    if (detalle.resultado === 'ACIERTO') t.aciertos += 1;
    else if (detalle.resultado === 'ERROR') t.errores += 1;
    else t.blancos += 1;

    if (detalle.resultado === 'ERROR') {
      const prev = estado.store.errores[detalle.idPregunta] || { count: 0 };
      estado.store.errores[detalle.idPregunta] = {
        idPregunta: detalle.idPregunta,
        temaId,
        temaNombre,
        enunciado: p ? p.enunciado : '',
        count: Number(prev.count || 0) + 1,
        lastResult: 'ERROR',
        lastAt: new Date().toISOString(),
        ultimaRespuesta: detalle.opcion || ''
      };
    } else if (detalle.resultado === 'ACIERTO' && estado.store.errores[detalle.idPregunta]) {
      // Conservamos el historial de error pero marcamos la última vez como acierto.
      estado.store.errores[detalle.idPregunta].lastResult = 'ACIERTO';
      estado.store.errores[detalle.idPregunta].lastAt = new Date().toISOString();
      estado.store.errores[detalle.idPregunta].ultimaRespuesta = detalle.opcion || '';
    }
  }
  guardarStore();
  renderProgresoLocal();
}

function resumenPorTemaActual() {
  const mapa = new Map();
  const porId = new Map((estado.sesion?.preguntas || []).map((p) => [p.idPregunta, p]));
  for (const d of (estado.resultado?.detalle || [])) {
    const p = porId.get(d.idPregunta);
    const id = p ? p.temaId : 'x';
    const nombre = p ? p.temaNombre : 'Tema';
    if (!mapa.has(id)) mapa.set(id, { temaId: id, nombre, total: 0, aciertos: 0, errores: 0, blancos: 0 });
    const t = mapa.get(id);
    t.total += 1;
    if (d.resultado === 'ACIERTO') t.aciertos += 1;
    else if (d.resultado === 'ERROR') t.errores += 1;
    else t.blancos += 1;
  }
  return [...mapa.values()].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
}

function toast(mensaje, tipo = 'info') {
  const el = $('#toast');
  el.textContent = mensaje;
  el.classList.toggle('error', tipo === 'error');
  el.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    el.hidden = true;
  }, 5200);
}

async function api(ruta, opciones = {}) {
  const respuesta = await fetch(ruta, {
    headers: { 'Content-Type': 'application/json' },
    ...opciones
  });
  let datos = {};
  try {
    datos = await respuesta.json();
  } catch {
    datos = {};
  }
  if (!respuesta.ok || datos.ok === false) {
    const error = new Error(datos?.error?.message || `Error ${respuesta.status}`);
    error.code = datos?.error?.code || 'ERROR';
    error.extra = datos?.error || {};
    throw error;
  }
  return datos;
}

async function cargarProgresoUsuario() {
  if (!estado.autenticado) return null;
  try {
    const datos = await api('/api/aula/progreso');
    estado.progresoUsuario = datos.progreso;
    estado.store.marcadas=Object.fromEntries((datos.progreso?.marcadas||[]).map(m=>[m.idPregunta,{marcadaAt:m.marcadaAt}]));
  } catch {
    estado.progresoUsuario = null;
  }
  renderProgresoLocal();
  return estado.progresoUsuario;
}

function mostrarVista(nombre) {
  for (const vista of ['config', 'test', 'resultado']) {
    $(`#vista-${vista}`).hidden = vista !== nombre;
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function temaPorId(id) {
  return estado.catalogo.temas.find((t) => t.id === Number(id));
}

function conteoPorProcedencia(temas, procedencia) {
  let total = 0;
  let oficiales = 0;
  let propias = 0;
  for (const id of temas) {
    const tema = temaPorId(id);
    if (!tema) continue;
    oficiales += tema.porProcedencia.EXAMEN_OFICIAL;
    propias += tema.porProcedencia.CREACION_PROPIA;
    total += procedencia === 'REALES'
      ? tema.porProcedencia.EXAMEN_OFICIAL
      : procedencia === 'PROPIAS'
        ? tema.porProcedencia.CREACION_PROPIA
        : tema.total;
  }
  return { total, oficiales, propias };
}

function renderTemas() {
  const contenedor = $('#temas-grid');
  contenedor.textContent = '';
  for (const tema of estado.catalogo.temas) {
    const wrapper = document.createElement('div');
    wrapper.className = 'tema-check';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `tema-${tema.id}`;
    input.value = String(tema.id);
    input.checked = estado.temasSeleccionados.has(tema.id);
    input.addEventListener('change', () => {
      if (input.checked) estado.temasSeleccionados.add(tema.id);
      else estado.temasSeleccionados.delete(tema.id);
      actualizarDisponibilidad();
    });

    const label = document.createElement('label');
    label.htmlFor = input.id;
    const izquierda = document.createElement('div');

    const nombre = document.createElement('div');
    nombre.className = 'tema-nombre';
    nombre.textContent = tema.nombre;

    const meta = document.createElement('div');
    meta.className = 'tema-meta';
    const total = document.createElement('span');
    total.className = 'tema-count';
    total.textContent = `${tema.total} pregunta${tema.total === 1 ? '' : 's'}`;
    meta.appendChild(total);
    if (tema.porProcedencia.EXAMEN_OFICIAL) {
      const oficial = document.createElement('span');
      oficial.className = 'mini';
      oficial.textContent = `${tema.porProcedencia.EXAMEN_OFICIAL} oficiales`;
      meta.appendChild(oficial);
    }
    if (tema.porProcedencia.CREACION_PROPIA) {
      const propia = document.createElement('span');
      propia.className = 'mini propia';
      propia.textContent = `${tema.porProcedencia.CREACION_PROPIA} editoriales/no definitivas`;
      meta.appendChild(propia);
    }

    izquierda.appendChild(nombre);
    izquierda.appendChild(meta);

    const check = document.createElement('span');
    check.className = 'check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = '✓';

    label.appendChild(izquierda);
    label.appendChild(check);
    wrapper.appendChild(input);
    wrapper.appendChild(label);
    contenedor.appendChild(wrapper);
  }
}

function renderCantidades() {
  const contenedor = $('#cantidades');
  contenedor.textContent = '';
  for (const cantidad of estado.catalogo.cantidades) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'cantidad';
    input.value = String(cantidad);
    input.checked = estado.cantidad === cantidad;
    input.addEventListener('change', () => {
      estado.cantidad = Number(cantidad);
      actualizarDisponibilidad();
    });
    const span = document.createElement('span');
    span.textContent = String(cantidad);
    label.appendChild(input);
    label.appendChild(span);
    contenedor.appendChild(label);
  }
}

function actualizarCantidadesDisponibles(total) {
  $$('#cantidades input').forEach((input) => {
    const cantidad = Number(input.value);
    const disponible = total >= cantidad;
    input.disabled = !disponible;
    input.closest('label').title = disponible
      ? ''
      : `Faltan ${cantidad - total} preguntas para esta cantidad`;
  });

  const seleccionada = $$('#cantidades input').find((i) => i.checked && !i.disabled);
  if (seleccionada) {
    // El input puede quedar marcado mientras estaba deshabilitado (0 temas).
    // Sincronizar evita que el botón siga deshabilitado al volver a elegir temas.
    estado.cantidad = Number(seleccionada.value);
  } else {
    const primera = $$('#cantidades input').find((i) => !i.disabled);
    estado.cantidad = primera ? Number(primera.value) : null;
    if (primera) primera.checked = true;
  }
}

function actualizarDisponibilidad() {
  if (!estado.catalogo) return;
  const temas = [...estado.temasSeleccionados];
  const { total, oficiales, propias } = conteoPorProcedencia(temas, estado.procedencia);

  $('#temas-contador').textContent = temas.length
    ? `${temas.length} tema${temas.length === 1 ? '' : 's'} seleccionado${temas.length === 1 ? '' : 's'}`
    : '0 seleccionados';

  actualizarCantidadesDisponibles(total);

  const cantidad = estado.cantidad;
  const suficiente = cantidad != null && total >= cantidad;
  const texto = !temas.length
    ? 'Selecciona al menos un tema'
    : suficiente
      ? `${total} preguntas disponibles`
      : `Solo hay ${total} preguntas para esa selección`;
  $('#resumen-texto').textContent = texto;

  $('#resumen-subtexto').textContent = !temas.length
    ? 'Elige uno o varios temas para empezar.'
    : suficiente
      ? `Se crearán ${cantidad} preguntas sin repetir. La sesión se podrá reanudar.`
      : 'Elige otra cantidad o amplía los temas.';

  const chips = $('#resumen-chips');
  chips.textContent = '';
  if (temas.length) {
    const chipOficial = document.createElement('span');
    chipOficial.className = 'mini';
    chipOficial.textContent = `${oficiales} de examen oficial`;
    const chipPropia = document.createElement('span');
    chipPropia.className = 'mini propia';
    chipPropia.textContent = `${propias} editoriales o no definitivas`;
    chips.appendChild(chipOficial);
    chips.appendChild(chipPropia);
  }

  $('#hero-total').textContent = temas.length ? String(total) : '—';
  $('#hero-detalle').textContent = temas.length
    ? (estado.catalogo.esMuestraLocal
        ? `${total} de muestra · no editoriales`
        : `${oficiales} oficiales · ${propias} editoriales/no definitivas`)
    : 'elige temas';

  $('#btn-empezar').disabled = !suficiente;
}

function renderBannerSesion(sesion) {
  const banner = $('#banner-sesion');
  if (!sesion) {
    banner.hidden = true;
    return;
  }
  const modo = sesion.modo === 'GUIADO' ? 'guiado' : 'examen';
  const fecha = new Date(sesion.creadaEn).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  $('#banner-sesion-texto').textContent =
    `${sesion.cantidad} preguntas · modo ${modo} · ${sesion.totalRespondidas} respondidas · ${fecha}`;
  banner.hidden = false;
}

async function cargarCatalogo() {
  const datos = await api('/api/catalogo');
  estado.catalogo = datos.catalogo;
  const esMuestra = Boolean(estado.catalogo.esMuestraLocal);
  const banner = $('#banner-muestra');
  banner.hidden = !esMuestra;
  if (esMuestra) {
    $('#header-note-texto').textContent = 'Preguntas del Libro Test';
    $('#banner-muestra-texto').textContent =
      `Banco definitivo de ${estado.catalogo.totalPreguntas} preguntas del Libro Test.`;
    $('#hint-catalogo').textContent =
      'Selección del banco definitivo de preguntas del libro. No se repiten preguntas dentro de la sesión.';
  } else {
    $('#header-note-texto').textContent = 'Banco definitivo · preguntas del libro · progreso compartido';
  }
  // Ruta diaria: solo preselección de un tema real, sin iniciar sesión automáticamente.
  const ruta = new URLSearchParams(location.search);
  const temaRuta = ruta.get('ruta') === 'diaria' && /^\d{1,2}$/.test(ruta.get('tema') || '') ? Number(ruta.get('tema')) : null;
  const elegido = estado.catalogo.temas.find(t => Number(t.id) === temaRuta && t.total > 0);
  estado.temasSeleccionados.clear();
  for (const tema of estado.catalogo.temas) {
    if (tema.total > 0 && (!elegido || tema.id === elegido.id)) estado.temasSeleccionados.add(tema.id);
  }
  estado.cantidad = elegido ? 10 : null;
  renderTemas();
  renderCantidades();
  actualizarDisponibilidad();
}

function cargarSesion(sesion) {
  estado.sesion = sesion;
  estado.respuestas = {};
  estado.feedback = {};
  for (const p of sesion.preguntas) {
    if (p.opcion) estado.respuestas[p.idPregunta] = p.opcion;
    if (p.feedback && typeof p.feedback === 'object') estado.feedback[p.idPregunta] = p.feedback;
    if (p.marcada && !estado.store.marcadas[p.idPregunta]) {
      estado.store.marcadas[p.idPregunta] = { marcadaAt: new Date().toISOString() };
      guardarStore();
    }
  }
  estado.indice = 0;
  const primeraSinResponder = sesion.preguntas.findIndex((p) => !p.opcion);
  if (primeraSinResponder >= 0) estado.indice = primeraSinResponder;
  renderTest();
}

async function comprobarSesionActiva() {
  try {
    const datos = await api('/api/sesion/activa');
    renderBannerSesion(datos.sesion);
    return datos.sesion;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Runner                                                              */
/* ------------------------------------------------------------------ */

function preguntaActual() {
  return estado.sesion?.preguntas[estado.indice] || null;
}

function renderIndicadores() {
  const contenedor = $('#test-indicadores');
  contenedor.textContent = '';
  estado.sesion.preguntas.forEach((p, i) => {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'indicador';
    boton.textContent = String(i + 1);
    boton.dataset.respondida = String(Boolean(estado.respuestas[p.idPregunta]));
    boton.dataset.actual = String(i === estado.indice);
    boton.dataset.marcada = String(esMarcada(p.idPregunta));
    boton.setAttribute('aria-label', `Ir a la pregunta ${i + 1}`);
    boton.addEventListener('click', () => {
      estado.indice = i;
      renderTest();
    });
    contenedor.appendChild(boton);
  });
}

function renderTest() {
  const sesion = estado.sesion;
  if (!sesion) return;
  const q = preguntaActual();
  if (!q) return;
  const total = sesion.preguntas.length;
  const respondidas = estado.sesion.preguntas.filter((p) => estado.respuestas[p.idPregunta]).length;

  mostrarVista('test');
  $('#test-modo-badge').textContent = sesion.modo === 'GUIADO' ? 'Modo guiado' : 'Modo examen';
  $('#test-modo-badge').classList.toggle('examen', sesion.modo === 'EXAMEN');
  $('#titulo-test').textContent = `Tests por temas · ${total} preguntas`;
  $('#test-progreso-texto').textContent = `Pregunta ${estado.indice + 1} de ${total}`;
  $('#test-respondidas').textContent = `${respondidas} respondidas`;
  $('#test-progreso-barra').style.width = `${(respondidas / total) * 100}%`;

  $('#test-numero').textContent = `Pregunta ${estado.indice + 1}`;
  $('#test-tema').textContent = q.temaNombre;
  const badge = $('#test-procedencia');
  badge.textContent = q.procedenciaLabel;
  badge.className = `badge ${q.esOficial ? 'oficial' : 'propia'}`;
  $('#test-enunciado').textContent = q.enunciado;

  const feedback = estado.feedback[q.idPregunta];
  const bloqueada = Boolean(feedback);
  const opciones = $('#test-opciones');
  opciones.textContent = '';

  for (const opcion of q.opciones) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'opcion';
    boton.setAttribute('role', 'radio');
    const elegida = estado.respuestas[q.idPregunta] === opcion.letra;
    boton.setAttribute('aria-checked', String(elegida));
    if (bloqueada && feedback) {
      if (opcion.letra === feedback.respuestaCorrecta) boton.dataset.estado = 'acierto';
      else if (elegida) boton.dataset.estado = 'fallo';
    } else if (elegida) {
      boton.dataset.estado = 'elegida';
    }
    boton.disabled = bloqueada;

    const letra = document.createElement('span');
    letra.className = 'letra';
    letra.textContent = opcion.letra;
    const texto = document.createElement('span');
    texto.textContent = opcion.texto;
    boton.appendChild(letra);
    boton.appendChild(texto);

    boton.addEventListener('click', () => responder(q, opcion.letra));
    opciones.appendChild(boton);
  }

  const cajaFeedback = $('#test-feedback');
  const radarBox = document.getElementById('radar-trainer');
  if (radarBox) {
    // Only locally approved pedagogical comments are shown; never generated/fabricated.
    const aprobado = (estado.radarComentariosAprobados || {})[q.idPregunta];
    if (aprobado && typeof aprobado === 'string') {
      radarBox.hidden = false;
      radarBox.className = 'feedback exp radar-trainer';
      radarBox.textContent = 'Entrenador Radar: ' + aprobado;
    } else if (aprobado && typeof aprobado.texto === 'string') {
      radarBox.hidden = false;
      radarBox.className = 'feedback exp radar-trainer';
      radarBox.textContent = 'Entrenador Radar: ' + aprobado.texto;
    } else {
      radarBox.hidden = true;
      radarBox.textContent = '';
    }
  }

  if (feedback) {
    cajaFeedback.hidden = false;
    const acierto = feedback.resultado === 'ACIERTO';
    cajaFeedback.className = `feedback ${acierto ? 'ok' : 'ko'}`;
    cajaFeedback.textContent = '';
    const titulo = document.createElement('strong');
    titulo.textContent = acierto
      ? 'Correcto'
      : feedback.resultado === 'BLANCO'
        ? 'En blanco'
        : `Incorrecto. La respuesta correcta es ${feedback.respuestaCorrecta}`;
    cajaFeedback.appendChild(titulo);
    if (feedback.explicacion) {
      const exp = document.createElement('div');
      exp.className = 'exp';
      exp.textContent = feedback.explicacion;
      cajaFeedback.appendChild(exp);
    }
    if (!feedback.explicacion) {
      const aviso = document.createElement('div');
      aviso.className = 'ref';
      aviso.textContent = 'Explicación pendiente de validación.';
      cajaFeedback.appendChild(aviso);
    }
    if (feedback.referenciaNormativa) {
      const ref = document.createElement('span');
      ref.className = 'ref';
      ref.textContent = `Fuente: ${feedback.referenciaNormativa}`;
      cajaFeedback.appendChild(ref);
    }
  } else {
    cajaFeedback.hidden = true;
    cajaFeedback.textContent = '';
  }

  const btnMarcar = $('#btn-marcar');
  if (btnMarcar) {
    const marcada = esMarcada(q.idPregunta);
    btnMarcar.textContent = marcada ? 'Marcada ★' : 'Marcar';
    btnMarcar.setAttribute('aria-pressed', String(marcada));
    btnMarcar.classList.toggle('activa', marcada);
  }

  $('#btn-anterior').disabled = estado.indice === 0;
  $('#btn-siguiente').disabled = estado.indice >= total - 1;
  renderIndicadores();
}

async function responder(q, letra) {
  if (!estado.sesion || estado.sesion.estado !== 'EN_CURSO' || estado.guardando) return;
  if (estado.feedback[q.idPregunta]) return;
  if (estado.respuestas[q.idPregunta] === letra && estado.sesion.modo === 'EXAMEN') return;

  const anterior = estado.respuestas[q.idPregunta];
  estado.guardando=true;
  estado.respuestas[q.idPregunta] = letra;
  renderTest();

  try {
    const datos = await api(`/api/sesion/${estado.sesion.id}/responder`, {
      method: 'POST',
      body: JSON.stringify({ idPregunta: q.idPregunta, opcion: letra })
    });
    if (datos.resultado) {
      estado.feedback[q.idPregunta] = datos.resultado;
      renderTest();
    }
  } catch (error) {
    toast(error.message, 'error');
    if(anterior===undefined)delete estado.respuestas[q.idPregunta];else estado.respuestas[q.idPregunta]=anterior;
    renderTest();
  }finally{estado.guardando=false;}
}

async function finalizarTest() {
  const sesion = estado.sesion;
  if (!sesion || estado.guardando) return;
  const respondidas = sesion.preguntas.filter((p) => estado.respuestas[p.idPregunta]).length;
  const blancos = sesion.preguntas.length - respondidas;
  if (blancos > 0 && !window.confirm('Quedan ' + blancos + ' preguntas en blanco. ¿Finalizar el test?')) return;

  estado.guardando=true;
  try {
    const datos = await api('/api/sesion/' + sesion.id + '/finalizar', { method: 'POST', body: '{}' });
    estado.resultado = datos.resumen;
    estado.sesion = datos.sesion;
    registrarResultadoFinal(estado.sesion, estado.resultado);
    await cargarProgresoUsuario();
    renderResultado();
  } catch (error) {
    toast(error.message, 'error');
  }finally{estado.guardando=false;}
}
function renderResultado() {
  const resumen = estado.resultado;
  if (!resumen) return;
  mostrarVista('resultado');
  const modo = estado.sesion.modo;

  $('#res-puntuacion').textContent = `${Math.round(resumen.puntuacion)}%`;
  $('#res-aciertos').textContent = String(resumen.aciertos);
  $('#res-errores').textContent = String(resumen.errores);
  $('#res-blancos').textContent = String(resumen.blancos);
  $('#res-total').textContent = String(resumen.total);
  $('#titulo-resultado').textContent = 'Test finalizado';
  $('#res-subtitulo').textContent =
    modo === 'EXAMEN'
      ? 'Corrección realizada al finalizar el examen. Ya puedes revisar tus respuestas.'
      : 'Has visto la corrección y la explicación después de cada pregunta.';

  const aviso = $('#res-aviso');
  aviso.hidden = false;
  aviso.dataset.tipo = 'ok';
  aviso.textContent = modo === 'EXAMEN'
    ? 'Las respuestas correctas y las explicaciones disponibles se muestran únicamente al finalizar.'
    : 'La revision incluye la clave y la explicacion porque el test era en modo guiado.';

  renderResultadoPorTema();
  renderRevision();
}

function renderResultadoPorTema() {
  const cont = document.getElementById('res-por-tema-lista');
  if (!cont) return;
  cont.textContent = '';
  const filas = resumenPorTemaActual();
  if (!filas.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Sin datos por tema.';
    cont.appendChild(p);
    return;
  }
  for (const t of filas) {
    const row = document.createElement('div');
    row.className = 'por-tema-row';
    const name = document.createElement('div');
    name.className = 'por-tema-name';
    name.textContent = t.nombre;
    const meta = document.createElement('div');
    meta.className = 'por-tema-meta';
    const pct = t.total ? Math.round((t.aciertos / t.total) * 100) : 0;
    meta.textContent = t.aciertos + '/' + t.total + ' aciertos · ' + t.errores + ' errores · ' + t.blancos + ' en blanco · ' + pct + '%';
    row.appendChild(name); row.appendChild(meta);
    cont.appendChild(row);
  }
}

function renderRevision() {
  const contenedor = $('#revision-lista');
  contenedor.textContent = '';
  const porId = new Map(estado.sesion.preguntas.map((p) => [p.idPregunta, p]));
  const esGuiado = estado.sesion.modo === 'GUIADO';

  $('#revision').hidden = false;
  $('#revision-nota').textContent = esGuiado
    ? 'Incluye clave y explicación (modo guiado)'
    : 'Corrección completa tras finalizar el examen';

  for (const detalle of estado.resultado.detalle) {
    const q = porId.get(detalle.idPregunta);
    if (!q) continue;
    const item = document.createElement('div');
    item.className = 'revision-item';

    const cabecera = document.createElement('div');
    cabecera.className = 'rev-head';
    const pill = document.createElement('span');
    pill.className = `pill-result ${detalle.resultado}`;
    pill.textContent = detalle.resultado;
    const num = document.createElement('span');
    num.className = 'q-num';
    num.textContent = q.temaNombre;
    cabecera.appendChild(pill);
    cabecera.appendChild(num);

    const enunciado = document.createElement('div');
    enunciado.className = 'rev-enun';
    enunciado.textContent = q.enunciado.length > 180 ? `${q.enunciado.slice(0, 177)}…` : q.enunciado;

    const det = document.createElement('div');
    det.className = 'rev-det';
    const elegida = detalle.opcion || 'en blanco';
    if (detalle.respuestaCorrecta) {
      det.textContent = `Tu respuesta: ${elegida} · Correcta: ${detalle.respuestaCorrecta}${detalle.explicacion ? ` · ${detalle.explicacion}` : ''}`;
    } else {
      det.textContent = `Tu respuesta: ${elegida} · Corrección no disponible`;
    }

    item.appendChild(cabecera);
    item.appendChild(enunciado);
    item.appendChild(det);
    if (detalle.referenciaNormativa) {
      const ref = document.createElement('p');
      ref.className = 'muted';
      ref.textContent = `Fuente: ${detalle.referenciaNormativa}`;
      item.appendChild(ref);
    }
    if (!detalle.explicacion) {
      const aviso = document.createElement('p');
      aviso.className = 'muted';
      aviso.textContent = 'Explicación pendiente de validación.';
      item.appendChild(aviso);
    }
    contenedor.appendChild(item);
  }
}

/* ------------------------------------------------------------------ */
/* Eventos                                                             */
/* ------------------------------------------------------------------ */

function volverConfig() {
  mostrarVista('config');
  estado.sesion = null;
  estado.resultado = null;
  estado.feedback = {};
  estado.respuestas = {};
  comprobarSesionActiva();
  renderProgresoLocal();
}

function renderProgresoLocal() {
  const servidor = estado.autenticado ? estado.progresoUsuario : null;
  const st = estado.store.stats;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };

  const titulo = document.getElementById('titulo-progreso-local');
  const nota = document.getElementById('progreso-local-nota');
  if (titulo) titulo.textContent = servidor ? 'Tu progreso en la cuenta' : 'Tu progreso en este dispositivo';
  if (nota) nota.textContent = servidor
    ? `${estado.usuario?.email || 'Tu cuenta'} · cuenta del aula`
    : 'Registro local';

  set('prog-tests', servidor ? (servidor.sesiones?.length || 0) : (st.totalTests || 0));
  set('prog-aciertos', servidor ? (servidor.aciertos || 0) : (st.aciertos || 0));
  set('prog-errores', servidor ? (servidor.errores || 0) : (st.errores || 0));
  set('prog-marcadas', servidor
    ? (servidor.marcadas?.length || 0)
    : Object.keys(estado.store.marcadas || {}).length);

  const cont = document.getElementById('prog-por-tema');
  if (!cont) return;
  cont.textContent = '';
  const temas = servidor
    ? [...(servidor.porTema || [])].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'))
    : Object.values(st.porTema || {}).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));

  if (servidor?.testPendiente) {
    const aviso = document.createElement('p');
    aviso.className = 'muted';
    aviso.textContent = `Test pendiente: ${servidor.testPendiente.cantidad} preguntas · ${servidor.testPendiente.totalRespondidas} respondidas · reanudable.`;
    cont.appendChild(aviso);
  }

  if (!temas.length) {
    const vacio = document.createElement('p');
    vacio.className = 'muted';
    vacio.style.padding = '10px 2px';
    vacio.textContent = servidor
      ? 'Aún no hay estadísticas guardadas en tu cuenta.'
      : 'Aun no hay estadisticas guardadas en este dispositivo.';
    cont.appendChild(vacio);
    return;
  }
  for (const t of temas) {
    const row = document.createElement('div');
    row.className = 'por-tema-row';
    const name = document.createElement('div');
    name.className = 'por-tema-name';
    name.textContent = t.nombre;
    const meta = document.createElement('div');
    meta.className = 'por-tema-meta';
    const pct = t.total ? Math.round((t.aciertos / t.total) * 100) : 0;
    meta.textContent = t.aciertos + '/' + t.total + ' aciertos · ' + t.errores + ' errores · ' + t.blancos + ' en blanco · ' + pct + '%';
    row.appendChild(name);
    row.appendChild(meta);
    cont.appendChild(row);
  }
}

function renderLocalDetalle(tipo) {
  const box = document.getElementById('local-detalle');
  if (!box) return;
  box.hidden = false;
  box.textContent = '';
  const title = document.createElement('h3');
  title.className = 'local-detalle-title';
  const servidor = estado.autenticado ? estado.progresoUsuario : null;
  if (tipo === 'errores') {
    const items = servidor
      ? [...(servidor.pendientesRepaso || [])].sort((a,b) => (b.count||0)-(a.count||0))
      : Object.values(estado.store.errores || {}).sort((a,b) => (b.count||0)-(a.count||0) || String(a.temaNombre||'').localeCompare(String(b.temaNombre||''), 'es'));
    title.textContent = 'Errores guardados (' + items.length + ')';
    box.appendChild(title);
    if (!items.length) { const p=document.createElement('p'); p.className='muted'; p.textContent='No hay errores guardados.'; box.appendChild(p); return; }
    for (const it of items.slice(0, 120)) {
      const row = document.createElement('div');
      row.className = 'local-item';
      const h = document.createElement('div'); h.className='local-item-head';
      h.textContent = (it.temaNombre || 'Tema') + ' · ' + (it.count || 1) + ' fallo(s)';
      const e = document.createElement('div'); e.className='local-item-text';
      e.textContent = it.enunciado || it.idPregunta;
      row.appendChild(h); row.appendChild(e); box.appendChild(row);
    }
    return;
  }
  const marcadas = servidor
    ? (servidor.marcadas || [])
    : Object.keys(estado.store.marcadas || {}).map((id) => {
        const err = estado.store.errores[id];
        return { idPregunta: id, temaNombre: err?.temaNombre, enunciado: err?.enunciado || id };
      });
  title.textContent = 'Preguntas marcadas (' + marcadas.length + ')';
  box.appendChild(title);
  if (!marcadas.length) { const p=document.createElement('p'); p.className='muted'; p.textContent='No hay preguntas marcadas.'; box.appendChild(p); return; }
  for (const it of marcadas.slice(0, 120)) {
    const row = document.createElement('div');
    row.className = 'local-item';
    const h = document.createElement('div'); h.className='local-item-head';
    h.textContent = (it.temaNombre || 'Tema') + ' · marcada';
    const e = document.createElement('div'); e.className='local-item-text';
    e.textContent = it.enunciado || it.idPregunta;
    row.appendChild(h); row.appendChild(e); box.appendChild(row);
  }
}

async function iniciarTest() {
  const temas = [...estado.temasSeleccionados];
  if (!temas.length || !estado.cantidad) {
    toast('Selecciona al menos un tema y una cantidad válida.', 'error');
    return;
  }
  const boton = $('#btn-empezar');
  boton.disabled = true;
  try {
    const datos = await api('/api/sesion', {
      method: 'POST',
      body: JSON.stringify({
        temas,
        cantidad: estado.cantidad,
        modo: estado.modo,
        procedencia: estado.procedencia
      })
    });
    estado.configAnterior = {
      temas,
      cantidad: estado.cantidad,
      modo: estado.modo,
      procedencia: estado.procedencia
    };
    cargarSesion(datos.sesion);
    if (datos.abandonadas?.length) {
      toast(datos.aviso || 'La sesión anterior ha pasado a ABANDONADA.', 'info');
    }
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    boton.disabled = false;
    actualizarDisponibilidad();
  }
}

async function reanudarSesion() {
  try {
    const datos = await api('/api/sesion/activa');
    if (!datos.sesion) {
      toast('No hay ninguna sesión activa.', 'info');
      renderBannerSesion(null);
      return;
    }
    cargarSesion(datos.sesion);
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function abandonarSesion() {
  try {
    const datos = await api('/api/sesion/activa');
    if (!datos.sesion) {
      renderBannerSesion(null);
      return;
    }
    if (!window.confirm('¿Abandonar la sesión? No se borrará su historial.')) return;
    await api(`/api/sesion/${datos.sesion.id}/abandonar`, { method: 'POST', body: '{}' });
    renderBannerSesion(null);
    toast('Sesión abandonada. El historial se conserva.', 'info');
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function iniciarConConfig(config) {
  estado.temasSeleccionados = new Set(config.temas);
  estado.procedencia = config.procedencia;
  estado.cantidad = config.cantidad;
  estado.modo = config.modo;
  renderTemas();
  renderCantidades();
  actualizarDisponibilidad();
  await iniciarTest();
}

function conectarEventos() {
  $('#form-config').addEventListener('submit', (evento) => {
    evento.preventDefault();
    iniciarTest();
  });

  const btnMarcar = document.getElementById('btn-marcar');
  if (btnMarcar) {
    btnMarcar.addEventListener('click', () => {
      const q = preguntaActual();
      if (!q) return;
      toggleMarcada(q.idPregunta);
      renderTest();
    });
  }

  const btnErr = document.getElementById('btn-ver-errores-local');
  if (btnErr) btnErr.addEventListener('click', () => renderLocalDetalle('errores'));
  const btnMar = document.getElementById('btn-ver-marcadas-local');
  if (btnMar) btnMar.addEventListener('click', () => renderLocalDetalle('marcadas'));
  const btnBorrar = document.getElementById('btn-borrar-progreso-local');
  if (btnBorrar) btnBorrar.addEventListener('click', () => {
    if (!window.confirm('¿Borrar el registro local de errores, marcadas y estadísticas de este dispositivo?')) return;
    estado.store = { version: 1, errores: {}, marcadas: {}, stats: { totalTests: 0, totalPreguntas: 0, aciertos: 0, errores: 0, blancos: 0, porTema: {} }, updatedAt: null };
    guardarStore();
    const box = document.getElementById('local-detalle');
    if (box) { box.hidden = true; box.textContent = ''; }
    renderProgresoLocal();
    toast('Registro local borrado.', 'info');
  });

  $$('input[name="procedencia"]').forEach((input) => {
    input.addEventListener('change', () => {
      if (input.checked) {
        estado.procedencia = input.value;
        actualizarDisponibilidad();
      }
    });
  });

  $$('input[name="modo"]').forEach((input) => {
    input.addEventListener('change', () => {
      if (input.checked) estado.modo = input.value;
    });
  });

  $('#btn-reanudar').addEventListener('click', reanudarSesion);
  $('#btn-abandonar').addEventListener('click', abandonarSesion);

  $('#btn-anterior').addEventListener('click', () => {
    if (estado.indice > 0) {
      estado.indice -= 1;
      renderTest();
    }
  });
  $('#btn-siguiente').addEventListener('click', () => {
    if (estado.indice < estado.sesion.preguntas.length - 1) {
      estado.indice += 1;
      renderTest();
    }
  });
  $('#btn-finalizar').addEventListener('click', finalizarTest);
  function pedirSalida(destino) {
    if (estado.sesion?.estado !== 'EN_CURSO') { destino(); return; }
    if (document.getElementById('dialog-salida-test')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'dialog-salida-test';
    dialog.setAttribute('aria-labelledby', 'titulo-salida-test');
    dialog.style.cssText = 'max-width:min(420px,90vw);border:1px solid #BCD8EC;border-radius:16px;padding:24px;color:#34477D;background:#F5FAFC';
    const titulo = document.createElement('h2');
    titulo.id = 'titulo-salida-test';
    titulo.textContent = '¿Qué quieres hacer con tu test?';
    const texto = document.createElement('p');
    texto.textContent = 'Puedes conservar tus respuestas para continuar más tarde o abandonar sin puntuación.';
    dialog.append(titulo, texto);
    const acciones = document.createElement('div');
    acciones.style.cssText = 'display:grid;gap:12px';
    dialog.append(acciones);
    const cerrar = () => { dialog.close(); dialog.remove(); };
    const boton = (label, clase, accion) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = clase; b.textContent = label;
      b.addEventListener('click', accion); acciones.append(b); return b;
    };
    boton('Guardar y salir', 'btn btn-primary', () => { cerrar(); destino(); });
    boton('Abandonar test', 'btn btn-danger', async () => {
      for (const b of acciones.querySelectorAll('button')) b.disabled = true;
      try {
        await api('/api/sesion/' + estado.sesion.id + '/abandonar', { method: 'POST', body: '{}' });
        cerrar(); destino();
      } catch (error) {
        for (const b of acciones.querySelectorAll('button')) b.disabled = false;
        texto.textContent = error.message;
      }
    });
    const continuar = boton('Continuar test', 'btn btn-outline', cerrar);
    dialog.addEventListener('cancel', e => { e.preventDefault(); cerrar(); });
    document.body.append(dialog); dialog.showModal(); continuar.focus();
  }
  $('#btn-salir').addEventListener('click', () => pedirSalida(volverConfig));
  for (const enlace of document.querySelectorAll('.site-header a.brand, #volver-aula')) {
    enlace.addEventListener('click', e => {
      if (estado.sesion?.estado !== 'EN_CURSO') return;
      e.preventDefault();
      pedirSalida(() => { window.location.assign(enlace.href); });
    });
  }
  $('#btn-nueva').addEventListener('click', volverConfig);
  $('#btn-repetir').addEventListener('click', () => {
    if (!estado.configAnterior) {
      volverConfig();
      return;
    }
    iniciarConConfig(estado.configAnterior);
  });

}

async function iniciar() {
  conectarEventos();
  renderProgresoLocal();
  try {
    // Reutiliza el contrato real /api/sesion. En local responde con el
    // alumno de prueba; si no hay autenticación se mantiene localStorage.
    const sesion = await api('/api/sesion');
    estado.autenticado = Boolean(sesion.autenticado && sesion.autorizado);
    estado.usuario = sesion.usuario || null;
    if (estado.autenticado) await cargarProgresoUsuario();
  } catch {
    estado.autenticado = false;
    estado.usuario = null;
  }
  try {
    const r = await fetch('entrenador-radar-comentarios-aprobados.json', { cache: 'no-store' });
    if (r.ok) estado.radarComentariosAprobados = await r.json();
  } catch {
    estado.radarComentariosAprobados = null;
  }
  try {
    await cargarCatalogo();
    await comprobarSesionActiva();
  } catch (error) {
    toast(`No se ha podido cargar el catálogo de preguntas: ${error.message}`, 'error');
  }
}

iniciar();
