/* ==========================================================================
   Ficha 6 · Normativa y consulta rápida
   Buscador, filtros y renderizado local.
   El catálogo se obtiene por API privada y autorización activa.
   ========================================================================== */

const RUTA_DATOS = '/aulas/subalterno/api/aula/normativa';

const TIPO_ETIQUETA = {
  articulo: 'Artículo', esquema: 'Esquema', concepto: 'Concepto',
  normativa: 'Normativa', tecnica: 'Técnica', localizacion: 'Localización',
  ortografia: 'Ortografía', cultura: 'Cultura', calculo: 'Cálculo',
  concepto_pedagogico: 'Concepto pedagógico', dato_local: 'Dato local',
  historia: 'Historia', servicio_municipal: 'Servicio municipal', seguridad: 'Seguridad', patrimonio:'Patrimonio'
};

const estado = {
  q: '',
  tema: 'todos',
  tipo: 'todos'
};

const originales = new WeakMap();
const registros = {
  fichas: [],
  tablas: [],
  comparaciones: []
};

let datos = null;
let refs = null;

/* --------------------------------------------------------------------------
   Utilidades de texto
   -------------------------------------------------------------------------- */

function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokensDe(consulta) {
  return normalizar(consulta)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function contieneTodos(aguja, tokens) {
  return tokens.every((t) => aguja.includes(t));
}

function crear(tag, clase, texto) {
  const el = document.createElement(tag);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

/**
 * Devuelve nodos de texto con <mark> en las coincidencias.
 * Se conserva el texto original (tildes incluidas) porque la normalización
 * NFD + eliminación de diacríticos mantiene la longitud en español.
 */
function nodosResaltados(texto, tokens) {
  if (!tokens.length || !texto) return [document.createTextNode(texto ?? '')];

  const plano = normalizar(texto);
  if (plano.length !== texto.length) return [document.createTextNode(texto)];

  const rangos = [];
  for (const token of tokens) {
    let desde = 0;
    let pos = plano.indexOf(token, desde);
    while (pos !== -1) {
      rangos.push([pos, pos + token.length]);
      desde = pos + token.length;
      pos = plano.indexOf(token, desde);
    }
  }

  if (!rangos.length) return [document.createTextNode(texto)];

  rangos.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const fusionados = [rangos[0]];
  for (let i = 1; i < rangos.length; i += 1) {
    const ultimo = fusionados[fusionados.length - 1];
    const actual = rangos[i];
    if (actual[0] <= ultimo[1]) {
      ultimo[1] = Math.max(ultimo[1], actual[1]);
    } else {
      fusionados.push(actual);
    }
  }

  const nodos = [];
  let cursor = 0;
  for (const [inicio, fin] of fusionados) {
    if (inicio > cursor) nodos.push(document.createTextNode(texto.slice(cursor, inicio)));
    const marca = document.createElement('mark');
    marca.textContent = texto.slice(inicio, fin);
    nodos.push(marca);
    cursor = fin;
  }
  if (cursor < texto.length) nodos.push(document.createTextNode(texto.slice(cursor)));
  return nodos;
}

function registrarTexto(el, texto) {
  originales.set(el, texto);
  return el;
}

function resaltar(el, tokens) {
  const texto = originales.get(el);
  if (texto === undefined) return;
  el.replaceChildren(...nodosResaltados(texto, tokens));
}

/* --------------------------------------------------------------------------
   Render de fichas
   -------------------------------------------------------------------------- */

function crearFicha(ficha, fuentesPorId, temasPorId) {
  const fuente = fuentesPorId.get(ficha.fuenteId);
  const tema = temasPorId.get(ficha.tema);

  const card = crear('article', 'card');
  card.id = `ficha-${ficha.id}`;

  const top = crear('div', 'card-top');
  top.append(
    crear('span', 'tag', `Tema ${ficha.tema}`),
    crear('span', 'tag tag--tipo', TIPO_ETIQUETA[ficha.tipo] || ficha.tipo)
  );
  card.append(top);

  const titulo = crear('h3');
  const ref = registrarTexto(crear('span', 'card-ref'), ficha.referencia);
  const nombre = registrarTexto(crear('span', 'card-titulo'), ficha.titulo);
  titulo.append(ref, nombre);
  card.append(titulo);

  card.append(registrarTexto(crear('p', 'card-resumen'), ficha.resumen));

  if (Array.isArray(ficha.claves) && ficha.claves.length) {
    const lista = crear('ul', 'card-claves');
    for (const clave of ficha.claves) {
      const li = registrarTexto(crear('li'), clave);
      lista.append(li);
    }
    card.append(lista);
  }

  if (ficha.ejemplo) { const ejemplo = crear('p', 'card-ejemplo'); ejemplo.append(crear('strong', null, 'Ejemplo. '), registrarTexto(crear('span'), ficha.ejemplo)); card.append(ejemplo); }

  if (ficha.mnemotecnia) {
    const mnemo = crear('p', 'mnemo');
    const etiqueta = crear('strong', null, 'Mnemotecnia. ');
    const cuerpo = registrarTexto(crear('span'), ficha.mnemotecnia);
    mnemo.append(etiqueta, cuerpo);
    card.append(mnemo);
  }

  const detalles = document.createElement('details');
  detalles.className = 'legal-detalle';
  const summary = document.createElement('summary');
  summary.textContent = ficha.esSintesisPropia ? 'Fuentes y alcance de esta síntesis' : 'Texto legal';
  detalles.append(summary);
  if (ficha.texto) detalles.append(registrarTexto(crear('p', 'legal'), ficha.texto));
  if (ficha.textoNota) {
    detalles.append(registrarTexto(crear('p', 'legal-nota'), ficha.textoNota));
  }
  if (ficha.texto || ficha.textoNota) card.append(detalles);

  const pie = crear('div', 'card-foot');
  if (fuente) {
    const enlace = crear('a', 'fuente-link');
    enlace.href = fuente.url;
    enlace.target = '_blank';
    enlace.rel = 'noopener noreferrer';
    enlace.setAttribute('aria-label', `Abrir fuente: ${fuente.norma} (nueva pestaña)`);
    enlace.append(document.createTextNode('Ver fuente')); 
    enlace.insertAdjacentHTML(
      'beforeend',
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true" focusable="false"><path d="M6 3h7v7M13 3 5 11M11 9v4H3V5h4"/></svg>'
    );
    pie.append(enlace);
  }

  const urlsMostradas = new Set(fuente?.url ? [fuente.url] : []);
  for (const ref of ficha.fuentes || []) {
    const entidad = fuentesPorId.get(ref.id);
    const url = ref.url || entidad?.url;
    if (!url || urlsMostradas.has(url) || !/^https:\/\//.test(url)) continue;
    urlsMostradas.add(url);
    const adicional = crear('a', 'fuente-link', entidad?.norma || ref.id);
    adicional.href = url;
    adicional.target = '_blank'; adicional.rel = 'noopener noreferrer';
    adicional.setAttribute('aria-label', `Abrir ${entidad?.norma || ref.id} (nueva pestaña)`);
    pie.append(adicional);
  }

  const meta = crear('p', 'meta');
  if (fuente) {
    meta.append(
      crear('strong', null, fuente.detalle),
      document.createTextNode(fuente.actualizado ? ` · actualización ${fuente.actualizado}` : ' · ver fecha en la fuente')
    );
  } else {
    meta.textContent = tema ? tema.nombre : '';
  }
  pie.append(meta);
  card.append(pie);

  const textos = [
    titulo, ref, nombre,
    ...card.querySelectorAll('.card-resumen, .card-claves li, .card-ejemplo span, .mnemo span, .legal, .legal-nota')
  ];

  const aguja = normalizar([
    ficha.referencia,
    ficha.titulo,
    ficha.resumen,
    ...(ficha.claves || []),
    ficha.texto,
    ficha.textoNota || '',
    ficha.mnemotecnia || '',
    ficha.ejemplo || '',
    ...(ficha.etiquetas || []),
    fuente ? fuente.norma : '',
    tema ? tema.nombre : ''
  ].join(' '));

  return {
    el: card,
    temasTexto: textos,
    detalles,
    aguja,
    tema: ficha.tema,
    tipo: ficha.tipo
  };
}

/* --------------------------------------------------------------------------
   Render de tablas
   -------------------------------------------------------------------------- */

function crearTabla(tabla, fuentesPorId) {
  const fuente = fuentesPorId.get(tabla.fuenteId);
  const card = crear('article', 'tabla-card');

  card.append(registrarTexto(crear('h3'), tabla.titulo));
  card.append(registrarTexto(crear('p', 'tabla-intro'), tabla.intro));

  const wrap = crear('div', 'tabla-wrap');
  const table = document.createElement('table');
  const caption = document.createElement('caption');
  caption.textContent = `${tabla.titulo}. Fuente: ${fuente ? fuente.norma : 'sin fuente identificada'}.`;
  table.append(caption);

  const thead = document.createElement('thead');
  const filaHead = document.createElement('tr');
  for (const columna of tabla.columnas) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = columna;
    filaHead.append(th);
  }
  thead.append(filaHead);
  table.append(thead);

  const tbody = document.createElement('tbody');
  const celdas = [];
  for (const fila of tabla.filas) {
    const tr = document.createElement('tr');
    for (const celda of fila) {
      const td = registrarTexto(crear('td'), celda);
      celdas.push(td);
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.append(tbody);
  wrap.append(table);
  card.append(wrap);

  const aguja = normalizar([
    tabla.titulo,
    tabla.intro,
    ...tabla.columnas,
    ...tabla.filas.flat(),
    fuente ? fuente.norma : ''
  ].join(' '));

  return {
    el: card,
    temasTexto: [
      ...card.querySelectorAll('h3, .tabla-intro'),
      ...celdas
    ],
    aguja,
    tema: tabla.tema
  };
}

/* --------------------------------------------------------------------------
   Render de comparaciones ("No confundas")
   -------------------------------------------------------------------------- */

function ladoVs(lado, clase) {
  const bloque = crear('div', `vs-lado ${clase}`.trim());
  bloque.append(crear('h4', null, lado.titulo));
  const lista = document.createElement('ul');
  for (const punto of lado.puntos) {
    lista.append(registrarTexto(crear('li'), punto));
  }
  bloque.append(lista);
  return bloque;
}

function crearComparacion(comparacion, fuentesPorId) {
  const fuente = fuentesPorId.get(comparacion.fuenteId);
  const card = crear('article', 'vs-card');

  card.append(registrarTexto(crear('h3'), comparacion.titulo));

  if (!comparacion.izquierda || !comparacion.derecha) {
    const wrap = crear('div', 'tabla-wrap');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const tr = document.createElement('tr');
    for (const col of comparacion.columnas || []) {const th = crear('th', null, col); th.scope = 'col'; tr.append(th);}
    thead.append(tr); table.append(thead);
    const tbody = document.createElement('tbody');
    for (const fila of comparacion.filas || []) { const tr = document.createElement('tr'); for (const valor of fila) tr.append(registrarTexto(crear('td'), valor)); tbody.append(tr); }
    table.append(tbody);wrap.append(table);card.append(wrap);
    const aguja = normalizar([comparacion.titulo, ...(comparacion.columnas || []),...(comparacion.filas || []).flat(), fuente?.norma || ''].join(' '));
    return {el: card, temasTexto: [...card.querySelectorAll('h3, th, td')],aguja,tema:comparacion.tema};
  }

  const lados = crear('div', 'vs-lados');
  lados.append(
    ladoVs(comparacion.izquierda, 'vs-lado--a'),
    ladoVs(comparacion.derecha, 'vs-lado--b')
  );
  card.append(lados);

  const regla = crear('p', 'vs-regla');
  regla.append(crear('strong', null, 'Regla. '));
  regla.append(registrarTexto(crear('span'), comparacion.regla));
  card.append(regla);

  if (fuente) {
    card.append(registrarTexto(crear('p', 'meta'), `${fuente.detalle} · actualizado ${fuente.actualizado}`));
  }

  const aguja = normalizar([
    comparacion.titulo,
    comparacion.izquierda.titulo,
    ...comparacion.izquierda.puntos,
    comparacion.derecha.titulo,
    ...comparacion.derecha.puntos,
    comparacion.regla,
    fuente ? fuente.norma : ''
  ].join(' '));

  return {
    el: card,
    temasTexto: [
      ...card.querySelectorAll('h3, .vs-lado li, .vs-regla span')
    ],
    aguja,
    tema: comparacion.tema
  };
}

/* --------------------------------------------------------------------------
   Secciones estáticas alimentadas por datos
   -------------------------------------------------------------------------- */

function pintarFuentes(fuentes) {
  const lista = refs.fuentes;
  lista.replaceChildren();
  for (const fuente of fuentes) {
    const li = crear('li', 'fuente');
    li.append(crear('span', 'fuente-norma', fuente.norma));

    const meta = crear('p', 'fuente-meta');
    meta.textContent = [fuente.detalle, fuente.boe, fuente.ambito, fuente.actualizado ? `actualización ${fuente.actualizado}` : 'vigencia pendiente de revisión'].filter(Boolean).join(' · ');
    li.append(meta);

    const enlace = crear('a', null, 'Consultar fuente original');
    enlace.href = fuente.url;
    enlace.target = '_blank';
    enlace.rel = 'noopener noreferrer';
    enlace.setAttribute('aria-label', `Abrir fuente: ${fuente.norma} (nueva pestaña)`);
    li.append(enlace);
    lista.append(li);
  }
}

function pintarDatosVariables(fuentes) {
  const wrap = crear('div', 'tabla-wrap');
  const table = document.createElement('table');
  const caption = document.createElement('caption');
  caption.textContent = 'Última actualización publicada por el BOE para cada norma citada.';
  table.append(caption);

  const thead = document.createElement('thead');
  const fila = document.createElement('tr');
  for (const columna of ['Norma', 'Ámbito', 'Identificador BOE', 'Última actualización']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = columna;
    fila.append(th);
  }
  thead.append(fila);
  table.append(thead);

  const tbody = document.createElement('tbody');
  for (const fuente of fuentes.filter(f => Boolean(f.boe && f.actualizado))) {
    const tr = document.createElement('tr');
    tr.append(
      crear('td', null, fuente.detalle),
      crear('td', null, fuente.ambito),
      crear('td', null, fuente.boe),
      crear('td', null, fuente.actualizado)
    );
    tbody.append(tr);
  }
  table.append(tbody);
  wrap.append(table);
  refs.datosTabla.replaceChildren(wrap);
}

function pintarTemasPreparados(temas, preparados) {
  refs.temasPreparados.replaceChildren();
  for (const tema of temas) {
    if (tema.estado === 'disponible') continue;

    const plan = preparados[String(tema.id)];
    const card = crear('article', 'soon');

    const top = crear('div', 'soon-top');
    top.append(
      crear('span', 'soon-num', String(tema.id).padStart(2, '0')),
      crear('span', 'soon-estado', 'En preparación')
    );
    card.append(top);
    card.append(crear('h3', null, tema.nombre));
    card.append(crear('p', null, tema.resumen));

    if (plan) {
      if (Array.isArray(plan.normas) && plan.normas.length) {
        card.append(crear('p', null, `Normas previstas: ${plan.normas.join(' · ')}.`));
      }
      if (plan.nota) card.append(crear('p', null, plan.nota));
    }

    refs.temasPreparados.append(card);
  }
}

function pintarChips(temas, fichas) {
  refs.chips.replaceChildren();

  const botonTodos = crear('button', 'chip');
  botonTodos.type = 'button';
  botonTodos.dataset.tema = 'todos';
  botonTodos.append(
    document.createTextNode('Todos'),
    crear('span', 'chip-count', String(fichas.length))
  );
  refs.chips.append(botonTodos);

  for (const tema of temas) {
    const total = fichas.filter((f) => f.tema === tema.id).length;
    if (!total) continue;
    const boton = crear('button', 'chip');
    boton.type = 'button';
    boton.dataset.tema = String(tema.id);
    boton.title = tema.nombre;
    boton.append(
      document.createTextNode(`Tema ${tema.id}`),
      crear('span', 'chip-count', String(total))
    );
    refs.chips.append(boton);
  }

  for (const boton of refs.chips.querySelectorAll('.chip')) {
    boton.setAttribute('aria-pressed', 'false');
    boton.addEventListener('click', () => {
      estado.tema = boton.dataset.tema;
      aplicarFiltros();
      sincronizarUrl();
    });
  }
}

/* --------------------------------------------------------------------------
   Filtrado
   -------------------------------------------------------------------------- */

function filtroActivo() {
  return Boolean(estado.q.trim()) || estado.tema !== 'todos' || estado.tipo !== 'todos';
}

function coincideTema(registro) {
  return estado.tema === 'todos' || registro.tema === Number(estado.tema);
}

function alternarSeccion(seccion, visible) {
  if (!seccion) return;
  seccion.hidden = !visible;
}

function aplicarFiltros() {
  if (!datos) return;

  const tokens = tokensDe(estado.q);
  const hayBusqueda = tokens.length > 0;
  const tipoFichas = estado.tipo !== 'todos';

  let visiblesFichas = 0;
  let visiblesTablas = 0;
  let visiblesVs = 0;

  for (const registro of registros.fichas) {
    const visible = coincideTema(registro)
      && (!tipoFichas || registro.tipo === estado.tipo)
      && (!hayBusqueda || contieneTodos(registro.aguja, tokens));

    registro.el.hidden = !visible;
    for (const el of registro.temasTexto) resaltar(el, hayBusqueda ? tokens : []);
    if (registro.detalles) registro.detalles.open = visible && hayBusqueda;
    if (visible) visiblesFichas += 1;
  }

  // El filtro de tipo se refiere a las fichas: oculta las secciones que no
  // participan en ese filtro para no ofrecer recuentos incoherentes.
  const tablasParticipan = !tipoFichas;
  const vsParticipan = !tipoFichas;

  for (const registro of registros.tablas) {
    const visible = tablasParticipan
      && coincideTema(registro)
      && (!hayBusqueda || contieneTodos(registro.aguja, tokens));
    registro.el.hidden = !visible;
    for (const el of registro.temasTexto) resaltar(el, hayBusqueda ? tokens : []);
    if (visible) visiblesTablas += 1;
  }

  for (const registro of registros.comparaciones) {
    const visible = vsParticipan
      && coincideTema(registro)
      && (!hayBusqueda || contieneTodos(registro.aguja, tokens));
    registro.el.hidden = !visible;
    for (const el of registro.temasTexto) resaltar(el, hayBusqueda ? tokens : []);
    if (visible) visiblesVs += 1;
  }

  const activo = filtroActivo();
  refs.sinResultados.hidden = visiblesFichas > 0;
  if (!visiblesFichas) {
    refs.sinResultados.textContent = hayBusqueda
      ? `No hay fichas que contengan «${estado.q.trim()}». Prueba con otra palabra o quita los filtros.`
      : 'No hay fichas con esos filtros. Prueba con otro tema o tipo de contenido.';
  }

  // Secciones auxiliares: se ocultan solo si hay un filtro y no queda nada.
  alternarSeccion(refs.seccionTablas, activo ? visiblesTablas > 0 : true);
  alternarSeccion(refs.seccionVs, activo ? visiblesVs > 0 : true);

  refs.limpiar.hidden = !estado.q.trim();

  for (const boton of refs.chips.querySelectorAll('.chip')) {
    boton.setAttribute('aria-pressed', boton.dataset.tema === estado.tema ? 'true' : 'false');
  }
  refs.tipo.value = estado.tipo;

  let texto;
  if (!activo) {
    texto = `${datos.fichas.length} fichas, ${datos.tablas.length} tablas y ${datos.comparaciones.length} comparaciones disponibles.`;
  } else if (!hayBusqueda && !tipoFichas) {
    texto = `${visiblesFichas} fichas, ${visiblesTablas} tablas y ${visiblesVs} ${visiblesVs === 1 ? 'comparación' : 'comparaciones'} en el tema seleccionado.`;
  } else {
    const total = visiblesFichas + visiblesTablas + visiblesVs;
    const piezas = [`${visiblesFichas} ${visiblesFichas === 1 ? 'ficha' : 'fichas'}`];
    if (!tipoFichas) {
      piezas.push(`${visiblesTablas} ${visiblesTablas === 1 ? 'tabla' : 'tablas'}`);
      piezas.push(`${visiblesVs} ${visiblesVs === 1 ? 'comparación' : 'comparaciones'}`);
    }
    texto = `${total} ${total === 1 ? 'resultado' : 'resultados'} con los filtros actuales: ${piezas.join(', ')}.`;
  }
  refs.resumen.textContent = texto;
}

/* --------------------------------------------------------------------------
   Estado en la URL
   -------------------------------------------------------------------------- */

function leerUrl() {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q') || '';
  const tema = params.get('tema');
  const tipo = params.get('tipo');

  const temasValidos = new Set(datos.fichas.map((f) => String(f.tema)));
  const tiposValidos = new Set(datos.fichas.map(f => f.tipo));

  estado.q = q;
  estado.tema = tema && temasValidos.has(tema) ? tema : 'todos';
  estado.tipo = tipo && tiposValidos.has(tipo) ? tipo : 'todos';
}

function sincronizarUrl() {
  const params = new URLSearchParams();
  if (estado.q.trim()) params.set('q', estado.q.trim());
  if (estado.tema !== 'todos') params.set('tema', estado.tema);
  if (estado.tipo !== 'todos') params.set('tipo', estado.tipo);

  const busca = params.toString();
  const url = `${window.location.pathname}${busca ? `?${busca}` : ''}${window.location.hash}`;
  try {
    window.history.replaceState(null, '', url);
  } catch {
    /* file:// u orígenes restringidos: el filtro sigue funcionando sin URL. */
  }
}

/* --------------------------------------------------------------------------
   Eventos
   -------------------------------------------------------------------------- */

function esCampoEditable(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function conectarEventos() {
  refs.q.addEventListener('input', () => {
    estado.q = refs.q.value;
    aplicarFiltros();
    sincronizarUrl();
  });

  refs.limpiar.addEventListener('click', () => {
    estado.q = '';
    refs.q.value = '';
    aplicarFiltros();
    sincronizarUrl();
    refs.q.focus();
  });

  refs.tipo.addEventListener('change', () => {
    estado.tipo = refs.tipo.value;
    aplicarFiltros();
    sincronizarUrl();
  });

  document.addEventListener('keydown', (evento) => {
    if (evento.key === '/' && !esCampoEditable(evento.target) && !evento.metaKey && !evento.ctrlKey && !evento.altKey) {
      evento.preventDefault();
      refs.q.focus();
      refs.q.select();
      return;
    }
    if (evento.key === 'Escape' && document.activeElement === refs.q && estado.q) {
      estado.q = '';
      refs.q.value = '';
      aplicarFiltros();
      sincronizarUrl();
    }
  });

  window.addEventListener('popstate', () => {
    leerUrl();
    refs.q.value = estado.q;
    aplicarFiltros();
  });
}

/* --------------------------------------------------------------------------
   Arranque
   -------------------------------------------------------------------------- */

function guardarRefs() {
  refs = {
    q: document.getElementById('q'),
    limpiar: document.getElementById('limpiar'),
    tipo: document.getElementById('tipo'),
    chips: document.getElementById('chips-tema'),
    resumen: document.getElementById('resumen'),
    fichas: document.getElementById('fichas'),
    sinResultados: document.getElementById('sin-resultados'),
    tablas: document.getElementById('tablas'),
    vs: document.getElementById('vs'),
    datosTabla: document.getElementById('datos-tabla'),
    fuentes: document.getElementById('fuentes'),
    temasPreparados: document.getElementById('temas-preparados'),
    seccionTablas: document.getElementById('tablas-section'),
    seccionVs: document.getElementById('vs-section')
  };
}

function renderBiblioteca(datos){
  const b=datos.bibliotecaNormativa;
  if(!b||b.version!==1||b.activa!==true||!Array.isArray(b.documentos)||b.documentos.length<1||b.documentos.length>100)return false;
  const hosts=new Set(['www.boe.es','boe.es','www.juntadeandalucia.es','juntadeandalucia.es','institucional.cadiz.es','transparencia.cadiz.es','www.bopcadiz.es','bopcadiz.es']);
  const ids=new Set(),urls=new Set(),fuentes=new Map(datos.fuentes.map(f=>[f.id,f]));
  const documentos=[];
  for(const d of b.documentos){
    if(!d||typeof d.fuenteId!=='string'||ids.has(d.fuenteId)||!fuentes.has(d.fuenteId)||typeof d.titulo!=='string'||!d.titulo.trim()||typeof d.nota!=='string'||!['principal','complementaria'].includes(d.tipo)||!Array.isArray(d.temas)||d.temas.length<1||d.temas.some(t=>!Number.isInteger(t)||t<1||t>10))return false;
    let u;try{u=new URL(d.url)}catch(_){return false}
    if(u.protocol!=='https:'||u.username||u.password||!hosts.has(u.hostname)||urls.has(u.href)||fuentes.get(d.fuenteId).url!==d.url)return false;
    ids.add(d.fuenteId);urls.add(u.href);documentos.push({...d,url:u.href});
  }
  let baseOficial=null;
  if(b.bases){
    let u;try{u=new URL(b.bases.url)}catch(_){return false}
    if(u.protocol!=='https:'||u.username||u.password||!hosts.has(u.hostname)||typeof b.bases.titulo!=='string'||!b.bases.titulo.trim()||fuentes.get(b.bases.fuenteId)?.url!==b.bases.url)return false;
    baseOficial={...b.bases,url:u.href};
  }
  const main=document.getElementById('contenido'),titulo=crear('h1',null,'Normativa');
  titulo.id='titulo';
  const cab=crear('header','biblioteca-cabecera');
  cab.append(crear('p','biblioteca-etiqueta','Ficha 6 · Biblioteca de normativa'),titulo,crear('p',null,'Consulta los textos oficiales por tema. Para entenderlos y practicar, ve a Temario visual.'));
  const volver=crear('a','biblioteca-volver','← Temario visual');volver.href='../te-explicamos/';cab.append(volver);
  if(baseOficial){const enlace=crear('a','biblioteca-bases',baseOficial.titulo+' ↗');enlace.href=baseOficial.url;enlace.target='_blank';enlace.rel='noopener noreferrer';cab.append(enlace);}

  const control=crear('section','biblioteca-filtros');
  const label=crear('label','sr-only','Buscar normativa');label.htmlFor='biblioteca-q';
  const q=crear('input');q.type='search';q.id='biblioteca-q';q.placeholder='Buscar ley, reglamento o tema…';control.append(label,q);
  const select=crear('select','biblioteca-selector');select.id='biblioteca-tema';const selLabel=crear('label','sr-only','Filtrar por tema');selLabel.htmlFor=select.id;control.append(selLabel,select);
  const status=crear('p','biblioteca-resumen');status.setAttribute('role','status');control.append(status);
  const grid=crear('div','biblioteca-lista'),empty=crear('p','biblioteca-vacio');
  let tema=0; const temas=new Map(datos.temas.map(t=>[Number(t.id),t.nombre]));
  for(const [id,nombre] of [[0,'Todos los temas'],...temas.entries()]){const opt=crear('option',null,id?'T'+id+' · '+nombre:nombre);opt.value=String(id);select.append(opt)}
  select.addEventListener('change',()=>{tema=Number(select.value);pintar()});
  function pintar(){
    const tokens=tokensDe(q.value);const filtrados=documentos.filter(d=>(!tema||d.temas.includes(tema))&&contieneTodos(normalizar([d.titulo,d.nota,...d.temas.map(t=>temas.get(t)||'')].join(' ')),tokens));
    grid.replaceChildren();
    for(const d of filtrados){
      const card=crear('article','biblioteca-doc'),info=crear('div','biblioteca-info');
      info.append(crear('span','biblioteca-tema',d.temas.map(t=>'T'+t).join(' · ')+' · '+(d.tipo==='principal'?'Referencia principal':'Complementaria')),crear('h2',null,d.titulo),crear('p',null,d.nota));
      const link=crear('a','biblioteca-link','Consultar texto oficial ↗');link.href=d.url;link.target='_blank';link.rel='noopener noreferrer';card.append(info,link);grid.append(card);
    }
    status.textContent=filtrados.length+' '+(filtrados.length===1?'documento':'documentos')+' de '+documentos.length;
    empty.hidden=filtrados.length>0;
    empty.textContent=tema&&!q.value?'Este tema se estudia en Temario visual; no hay una norma independiente en esta biblioteca.':'No se han encontrado documentos. Prueba otro término.';
  }
  q.addEventListener('input',pintar);const nota=crear('p','biblioteca-nota',typeof b.nota==='string'?b.nota:'Consulta siempre la publicación oficial.');
  main.replaceChildren(cab,control,grid,empty,nota);document.title='Normativa · Aula 2 Subalterno · OpoRadarCádiz';document.querySelector('.candidate-alert')?.setAttribute('hidden','');pintar();return true;
}

async function iniciar() {
  guardarRefs();

  try {
    const respuesta = await fetch(RUTA_DATOS, { headers: { Accept: 'application/json' },cache:'no-store',credentials:'same-origin' });
    const r=await respuesta.json().catch(()=>({}));
    if(!respuesta.ok||r.ok!==true){const error=new Error(r.error?.message||'No se ha podido confirmar el acceso.');error.status=respuesta.status;throw error;}
    datos=r.contenido;
    if(!datos||!Array.isArray(datos.fichas)||datos.fichas.length!==220||datos.tablas?.length!==32||datos.comparaciones?.length!==16)throw new Error('Catálogo privado incompleto.');
  } catch (error) {
    datos=null;document.getElementById('contenido').hidden=true;document.getElementById('acceso-ficha').hidden=false;
    document.getElementById('acceso-ficha-estado').textContent=error.status===401?'Inicia sesión con el enlace enviado a tu correo para consultar la normativa.':error.status===403?'Tu cuenta no tiene acceso activo al Aula 2.':'No se ha podido cargar el contenido privado. Vuelve a intentarlo.';
    console.warn('[Ficha 6] No se pudo cargar', RUTA_DATOS, error);
    return;
  }

  // Solo activa la biblioteca si el catálogo privado incorpora el indicador explícito.
  // Los originales F6 permanecen disponibles para reversión y clientes anteriores.
  if(renderBiblioteca(datos)){document.getElementById('contenido').hidden=false;document.getElementById('acceso-ficha').hidden=true;return;}

  const fuentesPorId = new Map(datos.fuentes.map((f) => [f.id, f]));
  const temasPorId = new Map(datos.temas.map((t) => [t.id, t]));

  document.getElementById('stat-fichas').textContent = String(datos.fichas.length);
  document.getElementById('stat-tablas').textContent = String(datos.tablas.length);
  document.getElementById('stat-vs').textContent = String(datos.comparaciones.length);
  document.getElementById('stat-fecha').textContent = datos.comprobado;
  document.getElementById('dato-comprobado').textContent = datos.comprobado;
  document.getElementById('aviso-legal').textContent = datos.avisoLegal;

  for (const ficha of datos.fichas) {
    const registro = crearFicha(ficha, fuentesPorId, temasPorId);
    registros.fichas.push(registro);
    refs.fichas.append(registro.el);
  }
  for (const tabla of datos.tablas) {
    const registro = crearTabla(tabla, fuentesPorId);
    registros.tablas.push(registro);
    refs.tablas.append(registro.el);
  }
  for (const comparacion of datos.comparaciones) {
    const registro = crearComparacion(comparacion, fuentesPorId);
    registros.comparaciones.push(registro);
    refs.vs.append(registro.el);
  }

  const tiposPresentes = [...new Set(datos.fichas.map(f=>f.tipo))].sort((a,b)=>a.localeCompare(b,'es'));
  refs.tipo.replaceChildren(new Option('Todo', 'todos'));
  for (const t of tiposPresentes) refs.tipo.append(new Option(TIPO_ETIQUETA[t] || t, t));

  pintarChips(datos.temas, datos.fichas);
  pintarFuentes(datos.fuentes);
  pintarDatosVariables(datos.fuentes);
  pintarTemasPreparados(datos.temas, datos.temasPreparados || {});

  leerUrl();
  refs.q.value = estado.q;
  conectarEventos();
  aplicarFiltros();
  document.getElementById('contenido').hidden=false;document.getElementById('acceso-ficha').hidden=true;
}

// Compatibilidad con el HTML anterior que pueda permanecer en caché.
async function prepararAcceso() {
  const main=document.getElementById('contenido');
  main.hidden=true;
  if(!document.getElementById('acceso-ficha')){
    const estilo=document.createElement('style');
    estilo.textContent='[hidden]{display:none!important} #acceso-ficha{max-width:680px;margin:40px auto;padding:24px;color:#10243A}';
    document.head.append(estilo);
    const gate=document.createElement('section');
    gate.id='acceso-ficha';
    gate.innerHTML='<h1>Acceso al Aula 2</h1><p id="acceso-ficha-estado" role="status">Comprobando tu autorización…</p><a href="../#acceso">Volver a Mi Aula</a>';
    main.before(gate);
    if(!document.querySelector('script[src*="aula2-client.js"]')){
      await new Promise(resolve=>{const script=document.createElement('script');script.src='../aula2-client.js';script.onload=script.onerror=resolve;document.head.append(script);});
    }
  }
  await iniciar();
}
window.addEventListener('storage',e=>{if(e.key==='aula2_access_token')location.reload();});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
prepararAcceso();
