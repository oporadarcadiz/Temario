const state = {
  progreso: null,
  errores: [],
  usuario: null,
  iniciandoRepaso: false,
  filtro: { tema: 'todos', modalidad: 'todas', estado: 'pendiente', buscar: '' }
};

const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizar(txt) {
  return String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function formatFecha(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatModo(modo) {
  return {
    test_tema: 'Test por temas',
    test_aleatorio: 'Test aleatorio',
    test: 'Test aleatorio',
    simulacro: 'Simulacro',
    repaso_errores: 'Repaso de errores'
  }[modo] || 'No disponible';
}

function getSesionActual() {
  try {
    return state.usuario;
  } catch {
    return null;
  }
}

async function api(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {const err=new Error(data?.error?.message || data?.mensaje || `Error ${res.status}`);err.status=res.status;throw err;}
  return data;
}

function buildModel() {
  const p = state.progreso || {};
  const porPregunta = p.por_pregunta || {};
  const temas = p.por_tema || [...new Map((p.pendientesRepaso || []).filter(e=>e.temaId!=null||e.tema_id!=null).map(e=>{
    const id=e.temaId??e.tema_id;return [String(id),{temaId:id,nombre:e.tema||`Tema ${id}`}];
  })).values()];
  const temaNombre = new Map(temas.map((t) => [String(t.temaId ?? t.tema ?? ''), t.nombre || `Tema ${t.temaId}`]));

  // Pendientes: vienen del contrato (última respuesta incorrecta/en blanco)
  const pendientes = (p.pendientesRepaso || []).map((e) => ({
    idPregunta: e.idPregunta || e.pregunta_uid || e.id,
    temaId: (e.temaId??e.tema_id) != null ? String(e.temaId??e.tema_id) : '',
    temaNombre: e.tema || temaNombre.get(String(e.temaId??e.tema_id)) || ((e.temaId??e.tema_id) ? `Tema ${e.temaId??e.tema_id}` : 'Tema'),
    enunciado: e.enunciado || '',
    fallos: e.count==null&&e.fallos==null ? null : Number(e.count??e.fallos),
    ultimoIntentoAt: e.ultimoIntentoAt || e.updated_at || null,
    ultimoResultado: e.ultimoResultado || e.ultimo_resultado || 'ERROR',
    ultimoModo: e.ultimoModo || e.modo || '',
    estado: 'pendiente'
  }));

  const pendientesIds = new Set(pendientes.map((e) => e.idPregunta));

  // Superados: preguntas con fallos históricos pero cuya última respuesta ya NO es pendiente.
  const superados = [];
  for (const [idPregunta, info] of Object.entries(porPregunta)) {
    const fallos = Number(info.errores || 0);
    if (!fallos || pendientesIds.has(idPregunta)) continue;
    superados.push({
      idPregunta,
      temaId: info.temaId != null ? String(info.temaId) : '',
      temaNombre: temaNombre.get(String(info.temaId)) || (info.temaId ? `Tema ${info.temaId}` : 'Tema'),
      enunciado: info.enunciado || 'Pregunta superada (enunciado no disponible en este resumen local).',
      fallos,
      ultimoIntentoAt: info.ultimoIntentoAt || null,
      ultimoResultado: 'ACIERTO',
      ultimoModo: info.ultimoModo || 'test_tema',
      estado: 'superado'
    });
  }

  // Orden: pendientes más recientes primero; superados más recientes primero
  pendientes.sort((a, b) => String(b.ultimoIntentoAt || '').localeCompare(String(a.ultimoIntentoAt || '')) || b.fallos - a.fallos);
  superados.sort((a, b) => String(b.ultimoIntentoAt || '').localeCompare(String(a.ultimoIntentoAt || '')) || b.fallos - a.fallos);

  return { pendientes, superados, todos: [...pendientes, ...superados], temas, porPregunta };
}

function renderMeta() {
  const sesion = getSesionActual();
  $('meta-usuario').textContent = sesion?.email ? `Sesión: ${sesion.email}` : 'Sesión: no iniciada';
  const p = state.progreso;
  $('meta-sync').textContent = p ? `Actualizado: ${formatFecha(new Date().toISOString())}` : 'Progreso sin confirmar';
}

function renderStats(model) {
  const p = state.progreso || {};
  const sesiones=(p.sesiones||[]).filter(s=>!s.reservasPractica);
  const intentos = Number(p.intentos ?? sesiones.reduce((n,x)=>n+Number(x.cantidad??x.resumen?.totalPreguntas??0),0));
  const aciertos = Number(p.aciertos ?? sesiones.reduce((n,x)=>n+Number(x.aciertos??x.resumen?.aciertos??0),0));
  const pct = intentos > 0 ? Math.round((aciertos / intentos) * 100) : null;
  $('stat-pendientes').textContent = String(model.pendientes.length);
  $('stat-superados').textContent = String(model.superados.length);
  $('stat-acierto').textContent = pct === null ? '—' : `${pct}%`;
  $('stat-intentos').textContent = String(intentos);
}

function fillTemaFilter(model) {
  const select = $('f-tema');
  const actual = select.value || 'todos';
  const options = ['<option value="todos">Todos los temas</option>'];
  for (const t of model.temas) {
    const id = String(t.temaId ?? t.tema ?? '');
    const nombre = t.nombre || `Tema ${id}`;
    options.push(`<option value="${escapeHtml(id)}">${escapeHtml(nombre)}</option>`);
  }
  select.innerHTML = options.join('');
  if ([...select.options].some((o) => o.value === actual)) select.value = actual;
}

function filteredItems(model) {
  const f = state.filtro;
  const q = normalizar(f.buscar);
  let items = f.estado === 'pendiente' ? model.pendientes
    : f.estado === 'superado' ? model.superados
    : model.todos;
  if (f.tema !== 'todos') items = items.filter((e) => String(e.temaId) === String(f.tema));
  if (f.modalidad !== 'todas') items = items.filter((e) => e.ultimoModo === f.modalidad);
  if (q) {
    items = items.filter((e) => normalizar(`${e.idPregunta} ${e.temaNombre} ${e.enunciado}`).includes(q));
  }
  return items;
}

function safeOfficialUrl(value) {
  try { const u=new URL(String(value||''));return u.protocol==='https:'&&!u.username&&!u.password?u.href:null; }
  catch{return null;}
}

function renderCorreccion(d) {
  const previa=d.respuestaAnterior;
  const correcta=d.respuestaCorrecta;
  const validada=['VALIDADA','APROBADA'].includes(d.explicacionEstado)&&String(d.explicacion||'').trim();
  const url=validada ? safeOfficialUrl(d.urlOficial) : null;
  const respuesta=r=>r?.texto ? `${escapeHtml(r.letra)}) ${escapeHtml(r.texto)}` : 'Respuesta no disponible';
  return `
    <div class="correccion-grid">
      <div class="correccion-respuesta correccion-fallo"><span class="correccion-label">Tu último fallo</span><p>${previa ? respuesta(previa) : 'La dejaste en blanco'}</p></div>
      <div class="correccion-respuesta correccion-acierto"><span class="correccion-label">Respuesta correcta</span><p>${respuesta(correcta)}</p></div>
    </div>
    <div class="correccion-explicacion">
      <h3>¿Por qué es correcta?</h3>
      <p>${validada ? escapeHtml(d.explicacion) : 'Todavía no hay una explicación validada disponible para esta pregunta.'}</p>
      ${validada&&d.referenciaNormativa ? `<p class="correccion-norma"><strong>Qué debes repasar:</strong> ${escapeHtml(d.referenciaNormativa)}</p>` : ''}
      ${url ? `<a class="correccion-fuente" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Consultar normativa oficial ↗</a>` : ''}
    </div>`;
}

function renderList(model) {
  const items = filteredItems(model);
  const cont = $('lista-errores');
  $('listado-titulo').textContent = { pendiente: 'Errores pendientes', superado: 'Errores superados', todos: 'Todos los errores' }[state.filtro.estado];
  $('listado-sub').textContent = state.filtro.estado === 'superado'
    ? 'Recuerda lo que aprendiste de tus errores anteriores.'
    : 'Entiende por qué fallaste y vuelve a practicar hasta acertar.';
  if (!items.length) {
    cont.innerHTML = `<div class="empty">${model.todos.length === 0
      ? 'No tienes errores registrados. Cuando falles o dejes en blanco una pregunta en un test, podrás repasarla aquí.'
      : 'No hay resultados con estos filtros.'}</div>`;
    return;
  }
  cont.innerHTML = items.map((e,i) => {
    const estado = e.estado==='superado' ? 'Superada' : e.ultimoResultado==='BLANCO' ? 'Sin responder' : 'Respuesta incorrecta';
    const detalleId = `correccion-error-${i}`;
    return `
      <article class="error-card ${e.estado}" data-id="${escapeHtml(e.idPregunta)}">
        <div class="error-top">
          <span class="error-topic">${escapeHtml(e.temaNombre)}</span>
          <span class="badge ${e.estado==='superado'?'badge-superado':'badge-pendiente'}">${estado}</span>
        </div>
        <p class="error-title">${escapeHtml(e.enunciado || 'Pregunta de tu historial de errores.')}</p>
        <div class="error-actions">
          <button class="btn btn-secondary btn-small" type="button" aria-expanded="false" aria-controls="${detalleId}" data-toggle="${detalleId}">Ver corrección</button>
          <button class="btn btn-primary btn-small" type="button" data-practicar="${escapeHtml(e.idPregunta)}">Volver a practicar</button>
        </div>
        <div class="error-detail" id="${detalleId}" aria-live="polite"></div>
      </article>`;
  }).join('');

  cont.querySelectorAll('[data-toggle]').forEach(btn=>{
    btn.addEventListener('click',async ()=>{
      const el=document.getElementById(btn.getAttribute('data-toggle'));
      if(!el)return;
      const open=el.classList.toggle('open');
      btn.setAttribute('aria-expanded',String(open));
      btn.textContent=open?'Ocultar corrección':'Ver corrección';
      if(!open||el.dataset.loaded==='true'||el.dataset.loading==='true')return;
      const id=btn.closest('[data-id]')?.dataset.id;
      if(!id)return;
      el.dataset.loading='true';el.textContent='Cargando tu corrección…';
      try{
        const data=await api('/api/aula/errores/'+encodeURIComponent(id));
        if(!data.detalle||data.detalle.preguntaId!==id)throw Error('No se ha podido recuperar la corrección.');
        el.innerHTML=renderCorreccion(data.detalle);
        el.dataset.loaded='true';
      }catch(err){el.textContent=err.message||'No se ha podido cargar la corrección. Puedes volver a intentarlo.';}
      finally{el.dataset.loading='false';}
    });
  });
  cont.querySelectorAll('[data-practicar]').forEach(btn=>btn.addEventListener('click',()=>void iniciarRepaso(btn.dataset.practicar)));
}

function renderTemaStats(model) {
  const cont = $('tema-stats');
  const temas = model.temas || [];
  if (!temas.length || !temas.some(t=>t.intentos!=null)) {
    cont.innerHTML = '<div class="empty">Todavía no hay estadísticas por tema.</div>';
    return;
  }
  const maxIntentos = Math.max(1, ...temas.map((t) => Number(t.intentos || 0)));
  cont.innerHTML = temas.map((t) => {
    const intentos = Number(t.intentos || 0);
    const errores = Number(t.errores || 0);
    const aciertos = Number(t.aciertos || 0);
    const pendientes = Number(t.pendientesRepaso || 0);
    const pctError = intentos > 0 ? Math.round((errores / intentos) * 100) : 0;
    const pctAcierto = intentos > 0 ? Math.round((aciertos / intentos) * 100) : 0;
    const width = Math.max(2, Math.round((intentos / maxIntentos) * 100));
    return `
      <div class="tema-row">
        <div class="tema-name">${escapeHtml(t.nombre || `Tema ${t.temaId}`)}</div>
        <div class="tema-bar-wrap" aria-label="Intentos ${intentos}, errores ${errores}">
          <div class="tema-bar" style="width:${width}%" title="Errores: ${errores} (${pctError}%)"></div>
        </div>
        <div class="tema-nums"><strong>${errores}</strong> errores · ${aciertos} aciertos · ${pendientes} pendientes <span class="muted">(${pctAcierto}% acierto)</span></div>
      </div>`;
  }).join('');
}

function renderHistorial(model) {
  const cont = $('historial');
  const sesiones = (state.progreso?.sesiones || []).slice().sort((a,b)=>String(b.finalizadoAt||b.fechaFin||'').localeCompare(String(a.finalizadoAt||a.fechaFin||'')));
  if (!sesiones.length) {
    cont.innerHTML = '<div class="empty">No hay sesiones registradas todavía.</div>';
    return;
  }
  cont.innerHTML = sesiones.slice(0, 12).map((s) => {
    const r = s.resumen || s;
    const total = Number(r.totalPreguntas ?? s.cantidad ?? 0);
    const aciertos = Number(r.aciertos || 0);
    const errores = Number(r.errores || 0);
    const blancas = Number(r.blancas ?? r.blancos ?? r.enBlanco ?? Math.max(0, total - aciertos - errores));
    const pct = total > 0 ? Math.round((aciertos / total) * 100) : 0;
    return `
      <div class="history-item">
        <div>
          <p class="history-title">${escapeHtml(s.reservasPractica?'Simulacro · Reservas (práctica didáctica)':formatModo(s.modo))} · ${escapeHtml(s.estado || '')}</p>
          <div class="history-meta">${escapeHtml(formatFecha(s.fechaInicio || s.fechaFin || s.finalizadoAt))} · ${total} preguntas · ${errores} errores · ${blancas} en blanco</div>
        </div>
        <div class="history-score">${s.reservasPractica?(Number.isFinite(s.puntosTAG)?escapeHtml(new Intl.NumberFormat('es-ES',{maximumFractionDigits:2}).format(s.puntosTAG))+' / 50 puntos':'Nota no disponible'):pct+'%'}</div>
      </div>`;
  }).join('');
}

function render() {
  const model = buildModel();
  renderMeta();
  renderStats(model);
  fillTemaFilter(model);
  renderList(model);
  renderTemaStats(model);
  renderHistorial(model);
  const msg = $('estado-msg');
  if (!state.progreso) {
    msg.textContent = 'No se pudo cargar el progreso.';
  } else if (!(state.progreso.intentos || state.progreso.sesiones?.length || model.pendientes.length)) {
    msg.textContent = 'Todavía no hay intentos registrados en esta cuenta. Haz un test en Ficha 1, 2 o 3 y tus errores aparecerán aquí automáticamente.';
  } else {
    msg.textContent = `Mostrando datos reales de tu cuenta. Errores pendientes: ${model.pendientes.length}. Errores superados: ${model.superados.length}.`;
  }
}

async function cargar() {
  $('estado-msg').textContent = 'Cargando tus errores…';
  document.querySelector('.page').dataset.a2ProgressReady='false';
  try {
    // Contrato común: /api/aula/progreso (incluye pendientesRepaso, por_tema, sesiones, por_pregunta)
    const [pRes, eRes, acceso] = await Promise.all([
      api('/api/aula/progreso'),
      api('/api/aula/errores').catch(() => null),
      api('/api/sesion')
    ]);
    if(!acceso.autenticado||!acceso.autorizado)throw Error('Inicia sesión con tu cuenta autorizada.');
    state.usuario=acceso.usuario;
    state.progreso = pRes.progreso || pRes;
    // /api/aula/errores es la fuente canónica cuando existe; si no, usamos pendientesRepaso del progreso.
    if (Array.isArray(eRes?.errores)) {state.progreso.pendientesRepaso=eRes.errores;} else if (eRes?.errores?.pendientes && Array.isArray(eRes.errores.pendientes)) {
      state.progreso.pendientesRepaso = eRes.errores.pendientes;
    }
    render();
    document.querySelector('.page').dataset.a2ProgressReady='true';
  } catch (err) {
    console.error(err);
    render();
    const noAccess=err.status===401||err.status===403||/inicia sesión|autorizada/i.test(err.message);
    $('estado-msg').textContent=noAccess?'Entra con tu correo autorizado para consultar tus errores.':'No se ha podido cargar tu historial. Pulsa Actualizar para intentarlo de nuevo.';
  }
}

let runner = null;

function renderRunner() {
  let host = document.getElementById('runner-host');
  if (!host) {
    host = document.createElement('section');
    host.id = 'runner-host';
    host.className = 'panel';
    const anchor = document.querySelector('.page');
    anchor.insertBefore(host, anchor.children[2]); // after filters
  }
  if (!runner) { host.remove(); return; }
  const s = runner.sesion;
  const i = runner.index;
  const q = s.preguntas[i];
  const total = s.preguntas.length;
  const respondida = runner.feedbackById[q.idPregunta];
  const opciones = (q.opciones || []).map((o, index) => {
    const letra = typeof o==='string' ? ['A','B','C','D'][index] : o.letra || o.id || ['A','B','C','D'][index];
    const texto = typeof o==='string' ? o : o.texto || o.enunciado || '';
    const checked = (respondida?.elegida ?? runner.seleccion) === letra ? 'checked' : '';
    const disabled = respondida ? 'disabled' : '';
    let cls = 'opt';
    if (respondida) {
      if (letra === respondida.letraCorrecta) cls += ' ok';
      else if (letra === respondida.elegida && !respondida.esCorrecta) cls += ' bad';
    }
    return `<label class="${cls}"><input type="radio" name="opt" value="${escapeHtml(letra)}" ${checked} ${disabled}> <span class="opt-letra">${escapeHtml(letra)})</span> <span>${escapeHtml(texto)}</span></label>`;
  }).join('');
  const fb = respondida ? `<div class="feedback ${respondida.esCorrecta ? 'is-ok' : 'is-bad'}">
      <strong>${respondida.esCorrecta ? 'Correcta' : 'Incorrecta'}</strong>
      ${respondida.letraCorrecta ? `<span> · Respuesta correcta: ${escapeHtml(respondida.letraCorrecta)}</span>` : ''}
      ${respondida.explicacion ? `<p class="fb-exp"><strong>Por qué es correcta:</strong> ${escapeHtml(respondida.explicacion)}</p>` : ''}
      ${respondida.referencia ? `<p class="fb-exp"><strong>Qué debes repasar:</strong> ${escapeHtml(respondida.referencia)}</p>` : ''}
    </div>` : '';
  host.innerHTML = `
    <div class="panel-head">
      <div>
        <p class="panel-kicker">Repaso de errores</p>
        <h2>Pregunta ${i + 1} de ${total}</h2>
        <p class="muted">${escapeHtml(q.temaNombre || ('Tema ' + (q.temaId || '')))} · ${escapeHtml(q.idPregunta || '')}</p>
      </div>
      <div class="panel-actions">
        <button class="btn btn-secondary" type="button" id="runner-cerrar">Cerrar repaso</button>
      </div>
    </div>
    <div class="runner-q">
      <p class="q-enunciado">${escapeHtml(q.enunciado || '')}</p>
      <div class="q-opciones">${opciones}</div>
      ${fb}
      <div class="runner-actions">
        <button class="btn btn-secondary" type="button" id="runner-prev" ${i === 0 ? 'disabled' : ''}>Anterior</button>
        <button class="btn btn-primary" type="button" id="runner-comprobar" ${respondida ? 'disabled' : ''}>Comprobar</button>
        <button class="btn btn-secondary" type="button" id="runner-next">${i === total - 1 ? 'Finalizar repaso' : 'Siguiente'}</button>
      </div>
      <p class="note" id="runner-msg">Modo repaso (guiado): la corrección se muestra al responder.</p>
    </div>`;
  host.querySelectorAll('input[name="opt"]').forEach((inp) => inp.addEventListener('change', () => { runner.seleccion = inp.value; }));
  host.querySelector('#runner-prev').addEventListener('click', () => { if (runner.index > 0) { runner.index--; runner.seleccion = null; renderRunner(); } });
  host.querySelector('#runner-cerrar').addEventListener('click', () => { runner = null; renderRunner(); cargar(); });
  host.querySelector('#runner-comprobar').addEventListener('click', comprobarRunner);
  host.querySelector('#runner-next').addEventListener('click', siguienteRunner);
}

async function comprobarRunner() {
  if (!runner || runner.busy) return;
  const q = runner.sesion.preguntas[runner.index];
  const letra = runner.seleccion;
  if (!letra) { $('runner-msg').textContent = 'Selecciona una opción antes de comprobar.'; return; }
  const actual=runner;actual.busy=true;document.querySelectorAll('#runner-host button,#runner-host input').forEach(el=>el.disabled=true);
  $('runner-msg').textContent = 'Comprobando…';
  try {
    const data = await apiFetch(`/api/aula/test/${encodeURIComponent(runner.sesion.id)}/responder`, {
      method: 'POST', body: { idPregunta: q.idPregunta, opcion: letra }
    });
    const raw = data.resultado || data;
    const r = (raw && raw.resultado && raw.esCorrecta === undefined && raw.letraCorrecta === undefined) ? raw.resultado : raw;
    const detalle = (r.detalles || []).find((d) => d.idPregunta === q.idPregunta) || r;
    if(typeof r.esCorrecta!=='boolean'||!['A','B','C','D'].includes(r.letraCorrecta||r.correcta))throw Error('El servidor no ha confirmado la corrección.');
    runner.feedbackById[q.idPregunta] = {
      elegida: letra,
      esCorrecta: Boolean(r.esCorrecta ?? detalle.esCorrecta ?? (r.resultado === 'ACIERTO')),
      letraCorrecta: r.letraCorrecta || detalle.letraCorrecta || r.correcta || '',
      explicacion: ['VALIDADA','APROBADA'].includes(r.explicacionEstado) ? r.explicacion || '' : '',
      referencia: ['VALIDADA','APROBADA'].includes(r.explicacionEstado) ? r.referenciaNormativa || '' : ''
    };
    renderRunner();
  } catch (err) {
    renderRunner();$('runner-msg').textContent = `No se pudo comprobar: ${err.message}`;
  } finally {actual.busy=false;}
}

async function siguienteRunner() {
  if (!runner || runner.busy) return;
  const s = runner.sesion;
  if (runner.index < s.preguntas.length - 1) {
    runner.index++; runner.seleccion = null; renderRunner(); return;
  }
  // finalizar
  const actual=runner;actual.busy=true;document.querySelectorAll('#runner-host button,#runner-host input').forEach(el=>el.disabled=true);$('runner-msg').textContent='Guardando repaso…';
  try {
    const data = await apiFetch(`/api/aula/test/${encodeURIComponent(s.id)}/finalizar`, { method: 'POST', body: {} });
    const r = data.resultado || data.resumen || {};
    const mensaje=`Repaso finalizado. Aciertos: ${r.aciertos ?? '—'} · Errores: ${r.errores ?? '—'} · Nota: ${r.notaSobre10 ?? '—'}`;
    runner=null;renderRunner();await cargar();$('estado-msg').textContent=mensaje;
  } catch (err) {
    renderRunner();$('runner-msg').textContent = `No se pudo finalizar: ${err.message}`;
  } finally {actual.busy=false;}
}

async function apiFetch(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {const err=new Error(data?.error?.message || data?.mensaje || `Error ${res.status}`);err.status=res.status;throw err;}
  return data;
}

async function iniciarRepaso(idSeleccionado) {
  if(state.iniciandoRepaso)return;
  if(runner){document.getElementById('runner-host')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
  const model = buildModel();
  const items = typeof idSeleccionado==='string' ? model.todos.filter(e=>e.idPregunta===idSeleccionado) : filteredItems(model).filter((e) => e.estado === 'pendiente');
  if (!items.length) {
    $('estado-msg').textContent = 'No hay preguntas pendientes con esos filtros para repasar.';
    return;
  }
  const ids = [...new Set(items.map((e) => e.idPregunta).filter(Boolean))].slice(0,60);
  $('estado-msg').textContent = `Preparando repaso de ${ids.length} pregunta(s)…`;
  state.iniciandoRepaso=true;$('btn-repasar').disabled=true;
  try {
    const data = await apiFetch('/api/aula/test', { method: 'POST', body: { modo: 'repaso_errores', modoCorreccion:'GUIADO', cantidad:ids.length, ids } });
    const sesion = data.sesion;
    if (!sesion || !Array.isArray(sesion.preguntas) || !sesion.preguntas.length) {
      $('estado-msg').textContent = 'No se pudo crear la sesión de repaso (sin preguntas).';
      return;
    }
    runner = { sesion, index: 0, seleccion: null, feedbackById: {} };
    renderRunner();
    document.getElementById('runner-host')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('estado-msg').textContent = `Repaso iniciado: ${sesion.preguntas.length} pregunta(s) pendiente(s).`;
  } catch (err) {
    $('estado-msg').textContent = `No se pudo iniciar el repaso: ${err.message}`;
  } finally {state.iniciandoRepaso=false;$('btn-repasar').disabled=false;}
}

function wire() {
  $('btn-refrescar').addEventListener('click', cargar);
  $('f-tema').addEventListener('change', (e) => { state.filtro.tema = e.target.value; render(); });
  $('f-modalidad').addEventListener('change', (e) => { state.filtro.modalidad = e.target.value; render(); });
  $('f-estado').addEventListener('change', (e) => { state.filtro.estado = e.target.value; render(); });
  $('f-buscar').addEventListener('input', (e) => { state.filtro.buscar = e.target.value; render(); });
  $('btn-repasar').addEventListener('click', iniciarRepaso);
}

wire();
cargar();
