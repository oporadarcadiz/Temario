/* Ficha 5 Lo esencial para aprobar - AUX C2
 * Catálogo editorial original, servido exclusivamente por API privada.
 * Persistencia local (solo este navegador): te5_repaso, te5_dificiles, te5_ultimo, te5_comprobadas.
 */
const RUTA_DATOS = '/aulas/auxiliar/api/aula/temario-visual';
let K_REPASO='',K_DIFICILES='',K_ULTIMO='',K_COMPROBADAS='';

const estado = { q:'', tema:'todos', guardadas:'todas', datos:null, explicaciones:[], filtradas:[], indice:-1, repaso:new Set(), dificiles:new Set(), comprobadas:new Set() };
const refs = {};

function byId(id){ return document.getElementById(id); }
function crear(tag, cls, text){ const el=document.createElement(tag); if(cls) el.className=cls; if(text!==undefined) el.textContent=text; return el; }
function normalizar(t){ return String(t??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
function tokensDe(q){ return normalizar(q).split(/\s+/).map(t=>t.trim()).filter(Boolean); }
function contieneTodos(aguja, tokens){ return tokens.every(t=>aguja.includes(t)); }
function loadSet(k){ try{ const v=JSON.parse(localStorage.getItem(k)||'[]'); return new Set(Array.isArray(v)?v:[]);}catch{ return new Set(); } }
function saveSet(k,set){ try{ localStorage.setItem(k, JSON.stringify([...set])); }catch{} }
function loadUltimo(){ try{ return localStorage.getItem(K_ULTIMO)||''; }catch{ return ''; } }
function saveUltimo(id){ try{ if(id) localStorage.setItem(K_ULTIMO,id); }catch{} }

function aguja(e){
  return normalizar([e.id,e.titulo,e.conceptoPrincipal,e.referenciaCorta,e.explicacionSencilla,(e.terminologiaExacta||[]).join(' '),e.ejemploPractico,e.porQue,e.diferencias,e.errorFrecuente,e.recursoMemorizar,e.referenciaNorma,(e.etiquetas||[]).join(' '),e.temaNombre,'tema '+e.tema].join(' '));
}

function guardarRefs(){
  ['q','limpiar','chips-tema','mis-dificiles','resumen','lista','sin-resultados','detalle-card','detalle-posicion','btn-anterior','btn-siguiente','stat-total','stat-temas','btn-continuar','temas-grid','nota-pie'].forEach(k=>refs[k]=byId(k));
}

function poblarChipsTemas(temas){
  refs['chips-tema'].replaceChildren();
  const all = crear('button','chip','Todos los temas');
  all.type='button'; all.dataset.tema='todos'; all.setAttribute('aria-pressed','true');
  all.addEventListener('click',()=>{ estado.tema='todos'; syncChips(); filtrar(); });
  refs['chips-tema'].append(all);
  for(const t of temas){
    const btn = crear('button','chip'+(t.estado==='preparado'?' chip-prep':''));
    btn.type='button'; btn.dataset.tema=String(t.id); btn.setAttribute('aria-pressed','false');
    btn.append(document.createTextNode(`T${t.id}`));
    const count = crear('span','count', String(t.numExplicaciones||0));
    btn.append(count);
    btn.title = t.nombre + (t.estado==='preparado' ? ' (en preparación)' : '');
    btn.addEventListener('click',()=>{ estado.tema=String(t.id); syncChips(); filtrar(); });
    refs['chips-tema'].append(btn);
  }
}
function syncChips(){
  refs['chips-tema'].querySelectorAll('.chip').forEach(ch=> ch.setAttribute('aria-pressed', ch.dataset.tema===estado.tema ? 'true':'false'));
  refs['mis-dificiles']?.setAttribute('aria-pressed', estado.guardadas==='dificiles'?'true':'false');
}

function renderTemasGrid(temas){
  refs['temas-grid'].replaceChildren();
  for(const t of temas){
    const card = crear('div','tema-card'+(t.estado==='preparado'?' is-prep':''));
    card.append(crear('p','t-num','Tema '+t.id));
    card.append(crear('h3',null,t.nombre));
    card.append(crear('p',null,t.resumen || ''));
    card.append(crear('p','t-meta', t.numExplicaciones>0 ? `${t.numExplicaciones} fichas de estudio disponibles` : 'Contenido en preparación'));
    const acc = crear('div','t-accion');
    const btn = crear('button','btn-tema', t.numExplicaciones>0 ? 'Ver fichas' : 'Ver tema');
    btn.type='button';
    btn.addEventListener('click',()=>{
      estado.tema = String(t.id);
      syncChips();
      filtrar();
      document.getElementById('listado').scrollIntoView({behavior:'smooth',block:'start'});
    });
    acc.append(btn); card.append(acc);
    refs['temas-grid'].append(card);
  }
}

function filtrar(){
  const tokens = tokensDe(estado.q);
  estado.filtradas = estado.explicaciones.filter(e=>{
    if(estado.tema!=='todos' && String(e.tema)!==estado.tema) return false;
    if(estado.guardadas!=='todas' && !estado[estado.guardadas].has(e.id))return false;
    if(tokens.length && !contieneTodos(e._aguja,tokens)) return false;
    return true;
  });
  // keep selection
  const actual = estado.indice>=0 ? estado.explicaciones[estado.indice] : null;
  let nuevo = -1;
  if(actual) nuevo = estado.filtradas.findIndex(x=>x.id===actual.id);
  if(nuevo===-1 && estado.filtradas.length>0) nuevo = 0;
  estado.indice = nuevo>=0 ? estado.explicaciones.findIndex(x=>x.id===estado.filtradas[nuevo].id) : -1;
  render();
  sincronizarUrl();
}

function renderResumen(){
  const total = estado.explicaciones.length;
  const n = estado.filtradas.length;
  const activo = estado.q.trim() || estado.tema!=='todos' || estado.guardadas!=='todas';
  refs.resumen.textContent = activo ? `${n} ${n===1?'resultado':'resultados'} de ${total} fichas de estudio.` : `${n} fichas de estudio disponibles para estudiar.`;
  refs.limpiar.hidden = !estado.q.trim();
}

function renderLista(){
  refs.lista.replaceChildren();
  refs['sin-resultados'].hidden = estado.filtradas.length!==0;
  const seleccionado = estado.indice>=0 ? estado.explicaciones[estado.indice] : null;
  for(const e of estado.filtradas){
    const btn = crear('button','lista-item');
    btn.type='button'; btn.dataset.id=e.id;
    btn.setAttribute('aria-current', seleccionado && seleccionado.id===e.id ? 'true':'false');
    const top = crear('div','lista-top');
    top.append(crear('span','pill tema',`T${e.tema}`));
    top.append(crear('span','pill '+(e.tipo==='no_confundas'?'tipo-nc':'tipo-exp'), e.etiquetaTipo || 'Explicación'));
    if(estado.dificiles.has(e.id)) top.append(crear('span','pill mark-dif','Difícil'));
    btn.append(top);
    btn.append(crear('p','lista-titulo', e.titulo));
    btn.append(crear('p','lista-meta', e.referenciaCorta || e.temaNombre || ''));
    btn.addEventListener('click',()=>{ seleccionarPorId(e.id, true); });
    refs.lista.append(btn);
  }
}

function seleccionarPorId(id, scroll){
  const idx = estado.explicaciones.findIndex(x=>x.id===id);
  if(idx<0) return;
  estado.indice = idx;
  // ensure visible in filter; if not, reset view filters but keep tema if matches
  if(!estado.filtradas.some(x=>x.id===id)){
    estado.q=''; refs.q.value=''; estado.guardadas='todas';
    syncChips();
    if(estado.tema!=='todos' && String(estado.explicaciones[idx].tema)!==estado.tema){ estado.tema='todos'; syncChips(); }
    filtrar();
    estado.indice = estado.explicaciones.findIndex(x=>x.id===id);
  }
  saveUltimo(id);
  if(refs['btn-continuar']) refs['btn-continuar'].hidden=false;
  render();
  sincronizarUrl();
  if(scroll) refs['detalle-card'].scrollIntoView({behavior:'smooth',block:'start'});
}

// La visualización es opcional; los datos se reciben únicamente del catálogo autorizado.
function visualValida(v){
  const texto=t=>typeof t==='string'&&t.trim().length>0&&t.length<=1000;
  if(!v||!['comparacion','flujo'].includes(v.tipo)||!Array.isArray(v.bloques)||v.bloques.length!==2||
    ![v.subtitulo,v.alerta,v.pregunta,v.respuesta,v.referencia].every(texto))return false;
  if(v.tipo==='flujo'&&(!v.inicio||![v.inicio.etiqueta,v.inicio.texto].every(texto)))return false;
  return v.bloques.every(b=> b&&[b.etiqueta,b.titulo,b.texto].every(texto)&&['cifra','detalle','extra'].every(k=>b[k]===undefined||texto(b[k])))&&
    (v.pie===undefined||texto(v.pie));
}
function renderVisual(v){
  const box=crear('section','visual-ficha');box.setAttribute('aria-label','Resumen visual');
  box.append(crear('p','visual-subtitulo',v.subtitulo));
  if(v.tipo==='flujo'){
    const inicio=crear('div','visual-inicio');inicio.append(crear('span','visual-etiqueta',v.inicio.etiqueta),crear('p',null,v.inicio.texto));box.append(inicio);
    const ramal=crear('div','visual-ramal');ramal.setAttribute('aria-hidden','true');box.append(ramal);
  }
  const grid=crear('div','visual-grid');
  for(const [i,b] of v.bloques.entries()){
    const n=crear('div','visual-bloque visual-lado-'+i);
    n.append(crear('span','visual-etiqueta',b.etiqueta),crear('h4','visual-titulo',b.titulo),crear('p','visual-texto',b.texto));
    if(b.cifra||b.detalle||b.extra){const dato=crear('div','visual-dato');if(b.cifra)dato.append(crear('strong',null,b.cifra));if(b.detalle)dato.append(crear('p',null,b.detalle));if(b.extra)dato.append(crear('p','visual-extra',b.extra));n.append(dato);}
    grid.append(n);
  }
  box.append(grid);
  const alerta=crear('div','visual-alerta');alerta.append(crear('span','visual-etiqueta','NO CONFUNDAS'),crear('p',null,v.alerta));box.append(alerta);
  if(v.pie)box.append(crear('p','visual-pie',v.pie));
  box.append(crear('p','visual-fuente','Fuente: '+v.referencia+' · Resumen editorial'));
  return box;
}

// Fichas editoriales: solo metadatos de catálogo privado y arte ilustrativo sin texto.
const ESTUDIO_ARTES=Object.freeze({
  arch_catalogo:"Archivera consulta un instrumento de descripción.",
  arch_clasificacion:"Carpetas agrupadas por categorías simbólicas.",
  arch_conservacion:"Profesional de conservación inspecciona documentación antigua.",
  arch_digital:"Sistema digital de gestión documental con acceso protegido.",
  arch_estanteria:"Depósito de archivo organizado con cajas y estanterías.",
  arch_transferencia:"Traslado documentado de cajas archivísticas.",
  mat_fracciones:"Círculo dividido en ocho partes iguales.",
  mat_cajas:"Carpetas distribuidas en cajas y algunas sobrantes.",
  mat_calculo:"Calculadora y fichas de conteo.",
  mat_medidas:"Cinta de medir, balanza y recipiente medidor.",
  mat_porcentaje:"Modelo gráfico de partes de un total; ilustración simbólica.",
  mat_reloj:"Reloj y reloj de arena.",
  ort_texto:"Persona revisa un texto con signos de puntuación simbólicos.",
  ofi_archivos:"Iconos de carpetas y documentos en un ordenador.",
  ofi_atasco:"Empleada consulta las instrucciones de una impresora.",
  ofi_cartas:"Empleada prepara una serie de cartas y sobres.",
  ofi_correo:"Mensaje electrónico con advertencia de seguridad simbólica.",
  ofi_destructora:"Destructora de papel de oficina.",
  ofi_escaner:"Escáner plano con originales.",
  ofi_excel:"Hoja de cálculo representada como cuadrícula de celdas.",
  ofi_impresora:"Equipo de impresión multifunción.",
  ofi_perifericos:"Ordenador, teclado, ratón y periférico.",
  ofi_toner:"Representación conceptual de tóner y tambor, no específica de un fabricante.",
  ofi_word:"Procesador de textos con elementos de formato simbólicos.",
  cad_fenicio:"Ilustración conceptual de comercio fenicio y ánfora. No representa literalmente un sitio arqueológico.",
  cad_romano:"Ilustración conceptual del teatro y comercio romanos, no reconstrucción de un enclave concreto.",
  cad_comercio:"Ilustración conceptual de un puerto mercantil histórico.",
  cad_caleta:"Ilustración conceptual inspirada en La Caleta; no fotografía ni plano exacto.",
  cad_carnaval:"Ilustración conceptual de integrantes de una agrupación carnavalesca.",
  cad_catedral:"Ilustración conceptual inspirada en la Catedral Nueva, no imagen documental.",
  cad_constitucion:"Ilustración conceptual de una asamblea histórica y una constitución.",
  cad_falla:"Ilustración conceptual inspirada en el estilo neomudéjar del Gran Teatro Falla.",
  cad_mar:"Ilustración conceptual de Cádiz y su costa, no mapa ni vista aérea exacta.",
  cad_medieval:"Ilustración conceptual de murallas y calles del casco histórico.",
  cad_parque:"Ilustración conceptual de un parque botánico con fuente.",
  cad_plazas:"Ilustración conceptual de una plaza y monumento conmemorativo; no una fotografía del lugar.",
  prl_suelo:"Trabajadora protege un suelo mojado con una señal de advertencia.",
  prl_formacion:"Personal de mantenimiento recibe formación en prevención.",
  prl_evacuacion:"Empleados participan en un simulacro de evacuación.",
  prl_salud:"Consulta privada de vigilancia de la salud laboral.",
  prl_coordinacion:"Personal de diferentes empresas coordina la prevención.",
  prl_reunion:"Representantes de trabajadores y empresa en una reunión.",
  adm_accesibilidad:"Atención accesible en un mostrador municipal.",
  adm_asistencia:"Funcionario ayuda a una persona mayor con un dispositivo.",
  adm_privacidad:"Empleada custodia un documento confidencial.",
  adm_registro:"Empleada recibe un documento y entrega un justificante.",
  adm_entrega:"Entrega de una carta sellada en un domicilio.",
  adm_calendario:"Calendario y reloj junto a una notificación; ilustración simbólica.",
  eq_equilibrio:"Empleados junto a una balanza, símbolo de una participación equilibrada.",
  eq_apoyo:"Profesional atiende de forma confidencial a una persona.",
  eq_empleo:"Equipo de recursos humanos en una oficina.",
  eq_acreditar:"Documentos y verificación de acreditaciones.",
  eq_discriminacion:"Comparación de dos situaciones de trato desigual.",
  eq_respeto:"Personas en un entorno laboral con límites de respeto.",
  ref_ce_estructura:"Libro constitucional con pestañas de capítulos y una institución parlamentaria.",
  ref_ce_derechos:"Personas dialogando y símbolos de privacidad y protección de derechos.",
  ref_igualdad_plan:"Personal municipal y una balanza de igualdad.",
  ref_prl_riesgo:"Empleado de mantenimiento, señal de suelo mojado y equipos de protección.",
  ref_oac_comunicacion:"Empleada municipal escucha a un ciudadano en un mostrador.",
  ref_notificacion_defecto:"Empleado comprueba el contenido de una notificación.",
  ref_cadiz_sedes:"Personas consultando un plano simbólico ante la Casa Consistorial de Cádiz.",
  ref_cadiz_poblacion:"Vista ilustrativa de la costa de Cádiz: el plano es simbólico.",
  ref_ortografia:"Empleado revisa formas gráficas y documentos.",
  ref_maquinas:"Empleada consulta el manual de una fotocopiadora.",
  ref_archivo_servicios:"Empleado localiza documentos en un archivo.",
  ref_otras_sedes:"Empleada orienta sobre distintas administraciones; iconos simbólicos.",
  notificacion_envio:'Una empleada pública envía una notificación; el ciudadano recibe el aviso.',
  notificacion_aviso:'Una empleada pública y un ciudadano reciben y envían un aviso de disponibilidad.',
  notificacion_acceso:'Una persona accede de forma identificada a un documento electrónico.',
  notificacion_plazo:'Una persona deja pasar el tiempo sin abrir una notificación.',
  prevencion_delegado:'Representante y trabajador observan un riesgo en el lugar de trabajo.',
  prevencion_comite:'Representantes del personal y de la empresa reunidos en materia preventiva.',
  archivo_documento:'Un empleado muestra un documento individual junto al escáner.',
  archivo_expediente:'Una empleada organiza documentos en una carpeta de expediente.',
  ce_valores:"Cuatro símbolos ilustrativos de valores constitucionales.",
  ce_soberania:"Ciudadanos votando ante una institución parlamentaria.",
  ce_igualdad:"Dos personas reciben trato equitativo ante personal municipal.",
  ce_participacion:"Una persona vota y otra prepara una oposición.",
  ce_organicas:"Carpetas que simbolizan materias legales y representantes en una cámara.",
  ce_decreto_ley:"Representantes institucionales revisan una norma urgente junto a un reloj.",
  municipio_elementos:"Maqueta de un municipio, sus calles, población y ayuntamiento.",
  municipio_servicios:"Maqueta simbólica de distintos servicios municipales: la escala legal está en el texto.",
  municipio_pleno:"Corporación municipal junto a tres calendarios simbólicos sin fechas.",
  municipio_mayorias:"Votación municipal simbólica; los recuentos se explican en el texto."
});
const ESTUDIO_MAQUETACIONES=Object.freeze(['proceso','comparativa','escena','mapa','secuencia','tabla']);
function graficoValido(g){
  if(g===undefined)return true;
  if(!g||typeof g!=='object')return false;
  if(g.tipo==='fraccion')return Number.isInteger(g.tomar)&&Number.isInteger(g.total)&&g.total>=2&&g.total<=100&&g.tomar>=0&&g.tomar<=g.total;
  if(g.tipo==='cuadricula')return typeof g.columna==='string'&&/^[A-E]$/.test(g.columna)&&Number.isInteger(g.inicio)&&Number.isInteger(g.fin)&&g.inicio>=1&&g.fin>=g.inicio&&g.fin<=6;
  return false;
}
function renderGrafico(g){
  const fig=crear('figure','estudio-grafico');
  if(g.tipo==='fraccion'){
    const rejilla=crear('div','grafico-fraccion');
    rejilla.style.gridTemplateColumns='repeat('+String(g.total>20?10:Math.min(g.total,10))+',minmax(0,1fr))';
    rejilla.setAttribute('role','img');rejilla.setAttribute('aria-label',g.tomar+' partes de '+g.total+' coloreadas');
    for(let i=0;i<g.total;i++){const celda=crear('span','grafico-parte'+(i<g.tomar?' grafico-parte-activa':''));celda.setAttribute('aria-hidden','true');rejilla.append(celda)}
    fig.append(rejilla,crear('figcaption',null,g.tomar+' de '+g.total+' partes iguales'));
  }else{
    const tabla=crear('table','grafico-cuadricula');
    const caption=crear('caption',null,g.inicio===g.fin?g.columna+g.inicio:g.columna+g.inicio+':'+g.columna+g.fin);tabla.append(caption);
    const head=crear('thead'),r=crear('tr');r.append(crear('th',null,''));
    for(const c of ['A','B','C','D','E']){const h=crear('th',null,c);h.setAttribute('scope','col');r.append(h)}head.append(r);tabla.append(head);
    const body=crear('tbody');
    for(let n=1;n<=6;n++){const row=crear('tr'),h=crear('th',null,String(n));h.setAttribute('scope','row');row.append(h);for(const c of ['A','B','C','D','E']){const sel=c===g.columna&&n>=g.inicio&&n<=g.fin;const cell=crear('td',sel?'grafico-celda-activa':'',sel?c+n:'');row.append(cell)}body.append(row)}tabla.append(body);fig.append(tabla);
  }
  return fig;
}

function estudioValido(e){
  const texto=t=>typeof t==='string'&&t.trim().length>0&&t.length<=1500;
  if(!e||e.version!==1||!texto(e.referencia)||!Array.isArray(e.paginas)||e.paginas.length!==2)return false;
  if(e.autocomprobacion!==undefined&&(!e.autocomprobacion||!texto(e.autocomprobacion.pregunta)||!texto(e.autocomprobacion.respuesta)))return false;
  return e.paginas.every(p=>p&&texto(p.titulo)&&(p.maquetacion===undefined||ESTUDIO_MAQUETACIONES.includes(p.maquetacion))&&Array.isArray(p.secciones)&&p.secciones.length>0&&p.secciones.length<=8&&
    (p.esquema===undefined||(p.esquema&&['proceso','contraste'].includes(p.esquema.tipo)&&Array.isArray(p.esquema.pasos)&&p.esquema.pasos.length>=2&&p.esquema.pasos.length<=5&&p.esquema.pasos.every(x=>x&&texto(x.titulo)&&texto(x.texto))))&&
    p.secciones.every(s=>s&&texto(s.titulo)&&texto(s.texto)&&['normal','bien','alerta','ejemplo'].includes(s.tipo)&&
      s.imagen===undefined&&graficoValido(s.grafico)&&
      (s.tabla===undefined||(s.tabla&&Array.isArray(s.tabla.columnas)&&s.tabla.columnas.length>=2&&s.tabla.columnas.length<=5&&s.tabla.columnas.every(texto)&&Array.isArray(s.tabla.filas)&&s.tabla.filas.length>=1&&s.tabla.filas.length<=20&&s.tabla.filas.every(f=>Array.isArray(f)&&f.length===s.tabla.columnas.length&&f.every(texto))))));
}
function renderEstudio(e){
  const box=crear('section','estudio-editorial');box.setAttribute('aria-label','Ficha conceptual de estudio A1');
  box.append(crear('p','estudio-referencia',e.referencia));
  if(typeof e.revisado==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.revisado)) box.append(crear('p','estudio-fecha','Revisado: '+e.revisado));
  if(Array.isArray(e.fuentes)){
    const refsNormas=crear('div','estudio-fuentes');
    for(const f of e.fuentes.slice(0,20)){
      if(!f||typeof f.referencia!=='string'||typeof f.url!=='string') continue;
      try{
        const u=new URL(f.url);
        if(u.protocol!=='https:'||u.username||u.password||!['boe.es','www.boe.es','ws040.juntadeandalucia.es','juntadeandalucia.es','www.juntadeandalucia.es','bopcadiz.es','www.bopcadiz.es','eur-lex.europa.eu','institucional.cadiz.es','transparencia.cadiz.es','gobiernoabierto.dipucadiz.es','administracion.gob.es','www.rae.es','rae.es','www.ine.es','ine.es','www.fundeu.es','descargas.intef.es','support.microsoft.com','support.hp.com','www.incibe.es','asm.epson.eu','www.epson.es','press.epson.eu','support.brother.com','help.libreoffice.org','turismo.cadiz.es','constitucion.congreso.es','www.congreso.es','dipucadiz.es','www.dipucadiz.es','sede.agenciatributaria.gob.es','www.sspa.juntadeandalucia.es','www.insst.es','edea.juntadeandalucia.es'].includes(u.hostname))continue;
        const a=crear('a','fuente-link','Referencia · '+f.referencia);
        a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';refsNormas.append(a);
      }catch(_){}
    }
    if(Array.isArray(e.fuentes)&&e.fuentes.length>1){
      const detalles=crear('details','estudio-fuentes-desplegable');detalles.append(crear('summary',null,'Consultar referencias oficiales'),refsNormas);box.append(detalles);
    }else box.append(refsNormas);
  }
  const controls=crear('nav','estudio-controles');controls.setAttribute('aria-label','Secciones de la ficha');
  const botones=[],panes=[];
  const seleccionar=i=>{
    panes.forEach((p,k)=>{p.hidden=k!==i;botones[k].setAttribute('aria-pressed',String(k===i))});
  };
  e.paginas.forEach((p,i)=>{
    const b=crear('button','estudio-tab',String(i+1)+'. '+p.titulo);b.type='button';
    b.addEventListener('click',()=>seleccionar(i));botones.push(b);controls.append(b);
    const pane=crear('div','estudio-pagina');pane.setAttribute('aria-label',p.titulo);
    const layout=ESTUDIO_MAQUETACIONES.includes(p.maquetacion)?p.maquetacion:'secuencia';
    const nIlustraciones=p.secciones.filter(s=>s.imagen).length;
    const cards=crear('div','estudio-secciones estudio-layout-'+layout+(nIlustraciones===1?' estudio-visual-unica':nIlustraciones>1?' estudio-visual-multiple':' estudio-sin-imagen'));
    p.secciones.forEach((s,indice)=>{
      const sec=crear('section','estudio-bloque estudio-'+s.tipo+(s.imagen?' estudio-con-imagen':''));sec.setAttribute('data-pos',String(indice));
      if(indice===0)sec.className+=' estudio-principal';
      if(s.tipo==='ejemplo')sec.className+=' estudio-anchocompleto';
      if(s.imagen){
        const figura=crear('figure','estudio-figura');
        const img=crear('img');img.src='./ilustraciones/'+s.imagen+'.webp';img.alt=ESTUDIO_ARTES[s.imagen];img.loading='lazy';img.decoding='async';img.width=500;img.height=680;
        img.addEventListener('error',()=>{figura.hidden=true});
        figura.append(img);if(s.imagen.startsWith('cad_')||['ref_cadiz_sedes','ref_cadiz_poblacion'].includes(s.imagen)) figura.append(crear('figcaption','estudio-caption','Ilustración conceptual · consulta la referencia institucional para imágenes reales.'));sec.append(figura);
      }
      const contenido=crear('div','estudio-texto');
      contenido.append(crear('h4',null,s.titulo));
      const tramos=s.texto.split(/(?<=[;.])\s+(?=(?:Hasta|De|A partir de)\s+\d)/i).map(t=>t.trim());
      const tablaTramos=tramos.length>=4&&tramos.every(t=>/^(?:Hasta|De|A partir de)\s+[\d.]+(?:\s+a\s+[\d.]+)?\s*:/i.test(t));
      if(s.tabla){
        if(s.tabla.sustituyeTexto!==true)contenido.append(crear('p',null,s.texto));
        const region=crear('div','estudio-tabla-wrap');region.tabIndex=0;region.setAttribute('role','region');region.setAttribute('aria-label',s.titulo);
        const tabla=crear('table','estudio-tabla-tramos estudio-tabla-editorial');
        tabla.setAttribute('aria-label',s.titulo);
        const head=crear('thead'),row=crear('tr');
        for(const c of s.tabla.columnas){const th=crear('th',null,c);th.setAttribute('scope','col');row.append(th)}head.append(row);tabla.append(head);
        const tbody=crear('tbody');
        for(const fila of s.tabla.filas){const r=crear('tr');fila.forEach((v,j)=>{const c=crear(j===0?'th':'td',null,v);if(j===0)c.setAttribute('scope','row');r.append(c)});tbody.append(r)}
        tabla.append(tbody);region.append(tabla);contenido.append(region);
      }else if(tablaTramos){
        const tabla=crear('table','estudio-tabla-tramos');
        tabla.setAttribute('aria-label',s.titulo);
        const head=crear('thead'),row=crear('tr'),h1=crear('th',null,'Tramo'),h2=crear('th',null,'Regla');
        h1.setAttribute('scope','col');h2.setAttribute('scope','col');row.append(h1,h2);head.append(row);tabla.append(head);
        const tbody=crear('tbody');
        for(const str of tramos){const k=str.indexOf(':'),r=crear('tr'),h=crear('th',null,str.slice(0,k).trim()),v=crear('td',null,str.slice(k+1).trim());h.setAttribute('scope','row');r.append(h,v);tbody.append(r);}
        tabla.append(tbody);contenido.append(tabla);
      }else contenido.append(crear('p',null,s.texto));
      if(s.grafico)contenido.append(renderGrafico(s.grafico));
      sec.append(contenido);cards.append(sec);
    });
    if(p.esquema){
      const esquema=crear('div','estudio-esquema estudio-esquema-'+p.esquema.tipo);
      esquema.setAttribute('role','list');esquema.setAttribute('aria-label',p.esquema.tipo==='proceso'?'Esquema de pasos':'Comparación');
      for(const [j,paso] of p.esquema.pasos.entries()){
        const bloque=crear('div','esquema-paso');bloque.setAttribute('role','listitem');
        if(p.esquema.tipo==='proceso')bloque.append(crear('span','esquema-num',String(j+1)));
        bloque.append(crear('h4',null,paso.titulo),crear('p',null,paso.texto));esquema.append(bloque);
      }
      pane.append(esquema);
    }
    pane.append(cards);panes.push(pane);
  });
  box.append(controls,...panes);seleccionar(0);
  return {box,repaso:panes[1]};
}

function renderDetalle(){
  const actual = estado.indice>=0 ? estado.explicaciones[estado.indice] : null;
  const pos = actual ? estado.filtradas.findIndex(x=>x.id===actual.id) : -1;
  refs['btn-anterior'].disabled = pos<=0;
  refs['btn-siguiente'].disabled = pos===-1 || pos>=estado.filtradas.length-1;
  refs['detalle-posicion'].textContent = pos>=0 ? `Ficha ${pos+1} de ${estado.filtradas.length}.` : 'Selecciona una ficha de la lista.';
  refs['detalle-card'].replaceChildren();
  if(!actual){ refs['detalle-card'].append(crear('p','detalle-placeholder','Selecciona una ficha para verla aquí.')); return; }

  const top = crear('div','detalle-top');
  top.append(crear('span','pill tema', actual.temaNombre || `Tema ${actual.tema}`));
  top.append(crear('span','pill '+(actual.tipo==='no_confundas'?'tipo-nc':'tipo-exp'), actual.etiquetaTipo || 'Explicación'));
  if(estado.dificiles.has(actual.id)) top.append(crear('span','pill mark-dif','Marcada como difícil'));
  refs['detalle-card'].append(top);

  refs['detalle-card'].append(crear('h3','detalle-titulo', actual.titulo));
  if(!estudioValido(actual.estudio)) refs['detalle-card'].append(crear('p','detalle-ref', actual.referenciaCorta || ''));

  // Solo las fichas aprobadas con metadatos visuales muestran el nuevo diseño.
  const visual = visualValida(actual.visual) ? actual.visual : null;
  const estudioDatos = estudioValido(actual.estudio) ? actual.estudio : null;
  const estudio = estudioDatos ? renderEstudio(estudioDatos) : null;
  const retoEstudio = estudioDatos?.autocomprobacion || visual;
  if(estudio) refs['detalle-card'].append(estudio.box);
  else if(visual) refs['detalle-card'].append(renderVisual(visual));
  let detalleCompleto=refs['detalle-card'];
  if(visual||estudio){
    detalleCompleto=crear('details','visual-ampliar');
    detalleCompleto.append(crear('summary',null,estudioDatos?.didactica===2?'Consultar texto complementario':'Ampliar explicación completa y fuente oficial'));
  }

  const didactica = estudioDatos?.didactica===2;
  if(!didactica){
  // Concepto principal / explicación sencilla
  const b1 = crear('div','bloque principal');
  b1.append(crear('h3',null,'Idea clave (en sencillo)'));
  b1.append(crear('p',null, actual.explicacionSencilla || ''));
  detalleCompleto.append(b1);

  // Terminologia + por qué
  const grid = crear('div','bloque-grid');
  const bTerm = crear('div','bloque terminos');
  bTerm.append(crear('h3',null,'Lo que dice la norma (terminología exacta)'));
  const ul = crear('ul');
  (actual.terminologiaExacta||[]).forEach(t=>{ const li=crear('li',null,t); ul.append(li); });
  bTerm.append(ul);
  const bPor = crear('div','bloque');
  bPor.append(crear('h3',null,'Por qué es así'));
  bPor.append(crear('p',null, actual.porQue || ''));
  grid.append(bTerm,bPor);
  detalleCompleto.append(grid);

  // Ejemplo práctico
  const bEj = crear('div','bloque ejemplo');
  bEj.append(crear('h3',null,'Ejemplo práctico'));
  bEj.append(crear('p',null, actual.ejemploPractico || ''));
  detalleCompleto.append(bEj);

  // Diferencias / no confundas
  if(actual.diferencias || actual.tipo==='no_confundas'){
    const bDif = crear('div','bloque error');
    bDif.append(crear('h3',null,'No confundas'));
    bDif.append(crear('p',null, actual.diferencias || actual.explicacionSencilla || ''));
    detalleCompleto.append(bDif);
  }

  // Error frecuente + recurso
  const grid2 = crear('div','bloque-grid');
  const bErr = crear('div','bloque error');
  bErr.append(crear('h3',null,'Error frecuente'));
  bErr.append(crear('p',null, actual.errorFrecuente || ''));
  const bMem = crear('div','bloque memoria');
  bMem.append(crear('h3',null,'Para recordarlo'));
  bMem.append(crear('p',null, actual.recursoMemorizar || ''));
  grid2.append(bErr,bMem);
  detalleCompleto.append(grid2);

  // Fuente
  const bF = crear('div','bloque fuente');
  bF.append(crear('h3',null,'Fuente / referencia'));
  bF.append(crear('p',null, actual.referenciaNorma || ''));
  if(actual.fuenteUrl){
    const p = crear('p'); p.style.marginTop='6px';
    const a = crear('a','fuente-link','Ver fuente oficial');
    a.href = actual.fuenteUrl; a.target='_blank'; a.rel='noopener noreferrer';
    p.append(a); bF.append(p);
  }
  if(actual.textoLegal){
    const det = document.createElement('details'); det.className='texto-legal';
    const sum = document.createElement('summary'); sum.textContent='Consultar síntesis y referencias';
    const p = crear('p',null, actual.textoLegal);
    det.append(sum,p); bF.append(det);
  }
  detalleCompleto.append(bF);
  }else if(actual.textoLegal && !/^Para consultar el texto literal|^Síntesis editorial contrastada|^Resumen de la regulación vigente/.test(actual.textoLegal)){
    const det=crear('div','bloque fuente');
    det.append(crear('h3',null,'Texto de referencia complementario'),crear('p',null,actual.textoLegal));
    detalleCompleto.append(det);
  }
  // Comprueba tu comprensión
  if(actual.comprobacion||retoEstudio){
    const bC = crear('div','bloque comprueba');
    bC.append(crear('h3',null,'Comprueba tu comprensión'));
    bC.append(crear('p',null, retoEstudio ? retoEstudio.pregunta : (actual.comprobacion.enunciado || '')));
    const btn = crear('button','btn-accion',retoEstudio?'Comprobar respuesta':'Mostrar pista / respuesta desarrollada');
    btn.type='button';
    const resp = crear('div','comprueba-respuesta');
    resp.hidden = true;
    btn.setAttribute('aria-expanded','false');
    if(!retoEstudio) resp.append(crear('p',null, actual.comprobacion.pista || ''));
    const p2 = crear('p',null, 'Respuesta desarrollada: ' + (retoEstudio ? retoEstudio.respuesta : (actual.comprobacion.respuestaOrientativa || '')));
    p2.style.marginTop='8px';
    resp.append(p2);
    btn.addEventListener('click',()=>{
      resp.hidden = !resp.hidden;
      btn.setAttribute('aria-expanded',String(!resp.hidden));
      btn.textContent = resp.hidden ? (retoEstudio?'Comprobar respuesta':'Mostrar pista / respuesta desarrollada') : 'Ocultar respuesta desarrollada';
      if(!resp.hidden){ estado.comprobadas.add(actual.id); saveSet(K_COMPROBADAS, estado.comprobadas); renderResumen(); renderLista(); syncAcciones(actual.id); }
    });
    bC.append(btn, resp);
    (estudio ? estudio.repaso : refs['detalle-card']).append(bC);
  }

  if((visual||estudio) && (!didactica || detalleCompleto.children.length>1)) refs['detalle-card'].append(detalleCompleto);

  // Acciones
  const acciones = crear('div','acciones-detalle');
  const bDif = crear('button','btn-accion dif','Marcar como difícil');
  bDif.type='button'; bDif.dataset.action='dificil';
  bDif.addEventListener('click',()=>toggleSet('dificiles',K_DIFICILES,actual.id));
  acciones.append(bDif);
  refs['detalle-card'].append(acciones);
  syncAcciones(actual.id);

  // Relacionados
  const rel = (actual.relacionadoCon||[]).map(id=>estado.explicaciones.find(x=>x.id===id)).filter(Boolean).slice(0,3);
  if(rel.length){
    const box = crear('div','relacionados');
    box.append(crear('h3',null,'Contenidos relacionados'));
    const list = crear('div','rel-list');
    for(const r of rel){
      const b = crear('button','rel-btn', r.titulo);
      b.type='button';
      b.addEventListener('click',()=> seleccionarPorId(r.id,true));
      list.append(b);
    }
    box.append(list);
    refs['detalle-card'].append(box);
  }
}

function syncAcciones(id){
  const bDif = refs['detalle-card'].querySelector('[data-action="dificil"]');
  if(bDif){ const on=estado.dificiles.has(id); bDif.setAttribute('aria-pressed', on?'true':'false'); bDif.textContent = on?'Marcada como difícil':'Marcar como difícil'; }
}

function toggleSet(name, key, id){
  const set = estado[name];
  if(set.has(id)) set.delete(id); else set.add(id);
  saveSet(key,set);
  if(estado.guardadas===name)filtrar();else { render(); sincronizarUrl(); }
}

function render(){ renderResumen(); renderLista(); renderDetalle(); }

function sincronizarUrl(){
  const params = new URLSearchParams();
  if(estado.q.trim()) params.set('q', estado.q.trim());
  if(estado.tema!=='todos') params.set('tema', estado.tema);
  if(estado.guardadas!=='todas')params.set('guardadas',estado.guardadas);
  const actual = estado.indice>=0 ? estado.explicaciones[estado.indice] : null;
  if(actual && estado.filtradas.some(x=>x.id===actual.id)) params.set('id', actual.id);
  const qs = params.toString();
  const url = `${window.location.pathname}${qs?`?${qs}`:''}${window.location.hash}`;
  try{ window.history.replaceState(null,'',url); }catch{}
}

function leerUrl(){
  const p = new URLSearchParams(window.location.search);
  estado.q = p.get('q') || '';
  estado.tema = p.get('tema') || 'todos';
  const g=p.get('guardadas'); estado.guardadas=g==='dificiles'?g:'todas';
  return p.get('id') || '';
}

function aplicarUrlInicial(idDeseado){
  refs.q.value = estado.q;
  syncChips();
  filtrar();
  if(idDeseado){
    const idx = estado.explicaciones.findIndex(x=>x.id===idDeseado);
    if(idx>=0){ estado.indice = idx; if(!estado.filtradas.some(x=>x.id===idDeseado)){ estado.tema='todos'; estado.guardadas='todas'; estado.q=''; refs.q.value=''; syncChips(); filtrar(); estado.indice = estado.explicaciones.findIndex(x=>x.id===idDeseado);} render(); sincronizarUrl(); }
  }
}

function mover(delta){
  const actual = estado.indice>=0 ? estado.explicaciones[estado.indice] : null;
  const pos = actual ? estado.filtradas.findIndex(x=>x.id===actual.id) : -1;
  const sig = pos + delta;
  if(sig<0 || sig>=estado.filtradas.length) return;
  seleccionarPorId(estado.filtradas[sig].id, true);
}

function conectarEventos(){
  refs.q.addEventListener('input', ()=>{ estado.q = refs.q.value; filtrar(); });
  refs.limpiar.addEventListener('click', ()=>{ estado.q=''; refs.q.value=''; filtrar(); refs.q.focus(); });
  const alternarGuardadas=tipo=>{estado.guardadas=estado.guardadas===tipo?'todas':tipo;estado.q='';refs.q.value='';estado.tema='todos';syncChips();filtrar();};
  refs['mis-dificiles']?.addEventListener('click',()=>alternarGuardadas('dificiles'));
  refs['btn-anterior'].addEventListener('click', ()=> mover(-1));
  refs['btn-siguiente'].addEventListener('click', ()=> mover(1));
  refs['btn-continuar'].addEventListener('click', ()=>{
    const id = loadUltimo();
    if(id && estado.explicaciones.some(x=>x.id===id)) seleccionarPorId(id,true);
  });
  document.addEventListener('keydown', (e)=>{
    if(e.key==='/' && !e.ctrlKey && !e.metaKey && !e.altKey){ const tag=(document.activeElement?.tagName||'').toLowerCase(); if(tag!=='input'&&tag!=='select'&&tag!=='textarea'){ e.preventDefault(); refs.q.focus(); } }
    if(e.key==='Escape' && document.activeElement===refs.q){ estado.q=''; refs.q.value=''; filtrar(); }
  });
}

async function iniciar(){
  guardarRefs();
  conectarEventos();
  try{
    const r = await fetch(RUTA_DATOS, {headers:{Accept:'application/json'},cache:'no-store',credentials:'same-origin'});
    const respuesta = await r.json().catch(()=>({}));
    if(!r.ok || respuesta.ok!==true) {
      const error=new Error(respuesta.error?.message||'No se ha podido confirmar el acceso.');error.status=r.status;throw error;
    }
    const datos = respuesta.contenido;
    const fichas=datos?.explicaciones,temasMeta=datos?.temas;
    const formatoValido=datos?.version===1&&datos.aula===3&&datos.nivel==='C2'&&Array.isArray(fichas)&&fichas.length>=24&&fichas.length<=350&&fichas.every(e=>typeof e?.id==='string'&&e.id.startsWith('aux-c2-')&&Number.isInteger(e.tema)&&e.tema>=1&&e.tema<=24)&&new Set(fichas.map(e=>e.id)).size===fichas.length&&Array.isArray(temasMeta)&&temasMeta.length===24&&temasMeta.every((t,i)=>t.id===i+1&&t.numExplicaciones>0&&t.numExplicaciones===fichas.filter(e=>e.tema===t.id).length)&&typeof respuesta.usuarioId==='string'&&/^[0-9a-f-]{36}$/i.test(respuesta.usuarioId);
    if(!formatoValido)throw new Error('Catálogo privado incompleto.');
    const scope='aula3_te5_'+respuesta.usuarioId+'_';
    K_REPASO=scope+'repaso';K_DIFICILES=scope+'dificiles';K_ULTIMO=scope+'ultimo';K_COMPROBADAS=scope+'comprobadas';
    estado.repaso=loadSet(K_REPASO);estado.dificiles=loadSet(K_DIFICILES);estado.comprobadas=loadSet(K_COMPROBADAS);
    estado.datos = datos;
    estado.explicaciones = (datos.explicaciones||[]).map(e=>({ ...e, _aguja: aguja(e) }));
    const temas = datos.temas || [];
    poblarChipsTemas(temas);
    renderTemasGrid(temas);
    refs['stat-total'].textContent = String(estado.explicaciones.length);
    refs['stat-temas'].textContent = String(temas.filter(t=>t.numExplicaciones>0).length);
      const ultimo = loadUltimo();
    if(ultimo && estado.explicaciones.some(x=>x.id===ultimo)) refs['btn-continuar'].hidden = false;
    if(datos.aviso) refs['nota-pie'].textContent = datos.aviso;
    const idDeseado = leerUrl();
    aplicarUrlInicial(idDeseado);
    byId('contenido').hidden=false;byId('acceso-ficha').hidden=true;
  }catch(err){
    console.warn('[Lo esencial para aprobar] No se pudo cargar el contenido', err);
    estado.datos=null;estado.explicaciones=[];byId('contenido').hidden=true;byId('acceso-ficha').hidden=false;
    byId('acceso-ficha-estado').textContent=err.status===401?'Inicia sesión con el enlace enviado a tu correo para ver las fichas de estudio.':err.status===403?'Tu cuenta no tiene acceso activo al Auxiliar C2.':'No se ha podido cargar el contenido privado. Vuelve a intentarlo.';
  }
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
    gate.innerHTML='<h1>Acceso al Auxiliar C2</h1><p id="acceso-ficha-estado" role="status">Comprobando tu autorización…</p><a href="../#acceso">Volver a Mi Aula</a>';
    main.before(gate);
    if(!document.querySelector('script[src*="aula3-client.js"]')){
      await new Promise(resolve=>{const script=document.createElement('script');script.src='../aula3-client.js';script.onload=script.onerror=resolve;document.head.append(script);});
    }
  }
  await iniciar();
}
window.addEventListener('storage',e=>{if(['aula3_access_token','aula3_signed_out','aula2_access_token'].includes(e.key))location.reload();});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
prepararAcceso();

