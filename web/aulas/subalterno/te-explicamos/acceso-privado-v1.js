/* Ficha 5 Temario visual - Aula 2 Subalterno
 * Catálogo editorial original, servido exclusivamente por API privada.
 * Persistencia local (solo este navegador): te5_repaso, te5_dificiles, te5_ultimo, te5_comprobadas.
 */
const RUTA_DATOS = '/aulas/subalterno/api/aula/te-explicamos?catalogo=2';
const K_REPASO = 'te5_repaso';
const K_DIFICILES = 'te5_dificiles';
const K_ULTIMO = 'te5_ultimo';
const K_COMPROBADAS = 'te5_comprobadas';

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
  return normalizar([e.id,e.titulo,e.conceptoPrincipal,e.referenciaCorta,e.explicacionSencilla,(e.terminologiaExacta||[]).join(' '),e.ejemploPractico,e.porQue,e.diferencias,e.errorFrecuente,e.recursoMemorizar,e.referenciaNorma,(e.etiquetas||[]).join(' '),e.temaNombre,e.mapaEstudio?.palabras,'tema '+e.tema].join(' '));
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
    card.append(crear('p','t-meta', t.numExplicaciones>0 ? `${t.numExplicaciones} fichas visuales disponibles` : 'Contenido en preparación'));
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
  refs.resumen.textContent = activo ? `${n} ${n===1?'resultado':'resultados'} de ${total} fichas visuales.` : `${n} fichas visuales disponibles para estudiar.`;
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
      (s.imagen===undefined||(typeof s.imagen==='string'&&Object.hasOwn(ESTUDIO_ARTES,s.imagen)))&&graficoValido(s.grafico)&&
      (s.tabla===undefined||(s.tabla&&Array.isArray(s.tabla.columnas)&&s.tabla.columnas.length>=2&&s.tabla.columnas.length<=5&&s.tabla.columnas.every(texto)&&Array.isArray(s.tabla.filas)&&s.tabla.filas.length>=1&&s.tabla.filas.length<=20&&s.tabla.filas.every(f=>Array.isArray(f)&&f.length===s.tabla.columnas.length&&f.every(texto))))));
}
function renderEstudio(e){
  const box=crear('section','estudio-editorial');box.setAttribute('aria-label','Ficha de estudio ilustrada');
  box.append(crear('p','estudio-referencia',e.referencia));
  if(typeof e.revisado==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.revisado)) box.append(crear('p','estudio-fecha','Revisado: '+e.revisado));
  if(Array.isArray(e.fuentes)){
    const refsNormas=crear('div','estudio-fuentes');
    for(const f of e.fuentes.slice(0,20)){
      if(!f||typeof f.referencia!=='string'||typeof f.url!=='string') continue;
      try{
        const u=new URL(f.url);
        if(u.protocol!=='https:'||u.username||u.password||!['boe.es','www.boe.es','juntadeandalucia.es','www.juntadeandalucia.es','bopcadiz.es','www.bopcadiz.es','eur-lex.europa.eu','institucional.cadiz.es','transparencia.cadiz.es','gobiernoabierto.dipucadiz.es','administracion.gob.es','www.rae.es','rae.es','www.ine.es','ine.es','www.fundeu.es','descargas.intef.es','support.microsoft.com','support.hp.com','www.incibe.es','asm.epson.eu','www.epson.es','press.epson.eu','support.brother.com','help.libreoffice.org','turismo.cadiz.es','constitucion.congreso.es','www.congreso.es','dipucadiz.es','www.dipucadiz.es','sede.agenciatributaria.gob.es','www.sspa.juntadeandalucia.es','www.insst.es','edea.juntadeandalucia.es'].includes(u.hostname))continue;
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

/* Approved private study maps; only this generic renderer is public.
   Treat received markup as inert input: reconstruct exclusively allowlisted elements.
   No scripts, inline events, external images, arbitrary styles, or remote CSS. */
const MAPA_CSS={"municipio": "\n\n:host{--ink:#112b41;--teal:#086968;--gold:#eab14a;--blue:#e8f4fa;--mint:#e8f5ee;--pink:#fff1e9;--muted:#43586a;--line:#c9d8de}\n*{box-sizing:border-box}:host{margin:0;color:var(--ink);font:16px/1.48 system-ui,Arial,sans-serif;background:#eef3f6}main{max-width:1120px;margin:0 auto;background:white;border-radius:20px;overflow:hidden;padding:0 28px 22px}\nheader{background:#102f45;color:#fff;display:flex;align-items:center;gap:12px;padding:12px 24px;margin:0 -28px 20px;min-height:64px}.logo{width:53px;height:53px;border-radius:14px;object-fit:cover}.brand{font:700 19px/1.15 system-ui,sans-serif}.small{font-size:12px;color:#c5d8e2;display:block;margin-top:3px}.edition{margin-left:auto;background:#eab14a;color:#102f45;border-radius:7px;padding:7px 10px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}\n.kicker{font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--teal);margin:0 0 3px}h1{font:700 clamp(26px,4.2vw,46px)/1.08 system-ui,Arial,sans-serif;letter-spacing:-.04em;margin:0 0 6px}.intro{margin:0 0 15px;font-size:17px;color:var(--muted);max-width:75ch}.symbol{display:flex;align-items:center;gap:7px;flex-wrap:wrap;justify-content:center;padding:11px 8px;border:1px solid #d6e4ea;background:#f3f8fa;border-radius:11px;font-weight:700;font-size:16px;color:#123951}.symbol strong{font-size:17px}.plus{color:#987022}.concepts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:15px 0}.card{border-radius:13px;border:1px solid #d8e5e8;overflow:hidden;padding:0 14px 14px;position:relative;background:white}.card h2{font:700 23px/1.1 system-ui,Arial,sans-serif;margin:0 0 4px;letter-spacing:-.02em}.art{width:100%;height:auto;aspect-ratio:1.15;object-fit:contain;display:block;mix-blend-mode:multiply}.card .cue{display:inline-block;font-size:12px;font-weight:700;border-radius:6px;padding:4px 8px;margin:4px 0 8px;background:var(--blue)}.card:nth-child(2) .cue{background:var(--mint)}.card:nth-child(3) .cue{background:var(--pink)}.card p{margin:0;font-size:15px;line-height:1.42}.card .ref{margin:10px 0 0;color:var(--teal);font-size:12px;font-weight:700}.bottom{display:grid;grid-template-columns:1fr 1.12fr;gap:12px}.note{border-radius:12px;padding:14px 16px;background:#fff3d8;border:1px solid #f1d593}.note h2,.quiz h2{font:700 19px/1.2 system-ui,sans-serif;margin:0 0 6px}.note p,.quiz p{margin:0 0 6px}.example{margin-top:9px;padding-top:9px;border-top:1px solid #e4ce99;font-size:14px}.quiz{border:1px solid #bcd7d5;background:#f1faf9;border-radius:12px;padding:14px 16px}.quiz .question{font-weight:700;font-size:15px;margin-bottom:8px}.options{display:grid;gap:5px;grid-template-columns:1fr 1fr}.answer{color:#13384b;background:#fff;border:1px solid #c9dbdf;border-radius:8px;padding:7px 8px;cursor:pointer;text-align:left;font:inherit;font-size:14px;min-height:44px}.answer:focus-visible{outline:3px solid #075a65}.answer.correct{background:#d3f0e2;border-color:#1d6b46}.answer.incorrect{background:#ffe5df;border-color:#ab3825}.result{padding:9px 10px;margin-top:7px;border-radius:8px;background:white;min-height:1em;font-size:14px}.result:empty{display:none}.source{font-size:12px;margin-top:13px;color:var(--muted);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.source a{color:#086968;font-weight:700;text-decoration:underline}\n@container mapa (max-width:680px){main{border-radius:0;padding:0 13px 15px}header{margin:0 -13px 14px;padding:10px 13px;gap:8px}.logo{width:43px;height:43px}.brand{font-size:17px}.edition{font-size:10px;padding:6px 7px}.intro{font-size:15px;line-height:1.44;margin-bottom:10px}.kicker{font-size:11.5px}h1{font-size:30px}.symbol{font-size:13px;padding:8px 7px;gap:6px}.symbol strong{font-size:13px}.concepts{grid-template-columns:1fr;gap:8px;margin:10px 0}.card{display:grid;grid-template-columns:36% minmax(0,1fr);align-items:center;padding:10px;gap:10px;border-radius:11px}.card:nth-child(2){grid-template-columns:minmax(0,1fr) 36%}.card:nth-child(2) .art{grid-column:2;grid-row:1}.card:nth-child(2) .card-text{grid-column:1;grid-row:1}.art{aspect-ratio:1.06;object-fit:contain}.card .cue{font-size:11px;margin:0 0 4px;padding:3px 6px}.card h2{font-size:20px}.card p{font-size:14px;line-height:1.35}.card .ref{font-size:11.5px;margin:5px 0 0}.bottom{grid-template-columns:1fr;gap:8px}.note,.quiz{padding:12px}.note h2,.quiz h2{font-size:18px}.note p{font-size:14px;line-height:1.42}.options{grid-template-columns:1fr}.source{font-size:11.5px}.answer{min-height:44px}.source a{display:inline-block}}\n@media print{:host{background:white}main{max-width:none;padding:0 14px 8px;border-radius:0}header{margin:0 -14px 17px;padding:10px 14px}h1{font-size:33px}.intro{font-size:14px}.symbol strong,.symbol{font-size:14px}.concepts{gap:9px;margin:10px 0}.card{padding:0 10px 9px}.card h2{font-size:20px}.card p{font-size:12px}.art{aspect-ratio:1.15}.card .ref{font-size:10px}.note,.quiz{padding:11px}.note p,.quiz p{font-size:12px}.options{gap:4px}.answer{font-size:11px;min-height:0;padding:5px}.source{font-size:10px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}\n:host{display:block;min-width:0;max-width:100%;container:mapa / inline-size;background:white;border-radius:12px;overflow:hidden} .mapa-contenido{min-width:0;max-width:100%;overflow-wrap:anywhere} button:focus-visible{outline:3px solid #075a65}.result:empty{display:none} main, .sheet{margin:0!important;padding:12px!important;box-shadow:none!important;border:1px solid #d5e4e6!important;border-radius:12px!important} h1{font-size:clamp(23px,3vw,34px)!important} .answer{width:100%;min-width:0} img{max-width:100%} @container mapa (max-width:680px){main,.sheet{padding:9px!important}h1{font-size:25px!important}}", "general": "\n:host{--ink:#123247;--teal:#086968;--gold:#edb44f;--blue:#e8f4fa;--mint:#e8f5ee;--pink:#fff1e9;--line:#cbdde1}\n*{box-sizing:border-box}:host{margin:0;background:#e8eff3;color:var(--ink);font:16px/1.45 system-ui,-apple-system,Arial,sans-serif}.sheet{max-width:980px;background:white;margin:20px auto;border-radius:20px;overflow:hidden;padding:0 24px 20px;box-shadow:0 4px 24px #12324713}.brandbar{display:flex;align-items:center;gap:12px;background:#102f45;color:white;padding:13px 22px;margin:0 -24px 18px}.logo{width:50px;height:50px;border-radius:12px;object-fit:cover}.brand{font-weight:750;font-size:19px;line-height:1.15}.brand small{display:block;color:#cadce4;font-size:12px;font-weight:400;margin-top:3px}.level{margin-left:auto;background:var(--gold);color:var(--ink);font-weight:800;font-size:12px;padding:7px 10px;border-radius:7px}.kicker{color:var(--teal);font-size:13px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;margin:0 0 3px}h1{font-size:clamp(28px,4.2vw,40px);line-height:1.08;letter-spacing:-.04em;margin:0 0 10px}h2{font-size:20px;line-height:1.16;margin:0 0 5px}h3{font-size:17px;margin:0 0 4px;line-height:1.2}p{margin:0 0 8px}.lede{color:#425a6c;font-size:17px;margin:0 0 13px}.source{font-size:12px;margin:12px 0 0;color:#43586a}.source a{color:var(--teal);font-weight:700}.grid{display:grid;gap:10px}.art{width:100%;height:auto;object-fit:contain;display:block}.panel{padding:12px;border:1px solid var(--line);border-radius:11px;background:white}.warn{background:#fff4db;border:1px solid #e8c983;padding:11px 13px;border-radius:11px;margin-top:12px}.warn p:last-child{margin:0}.quiz{margin-top:12px;border:1px solid #b9d8d6;background:#f0faf8;padding:12px;border-radius:12px}.quiz .q{font-weight:700;font-size:15px}.answers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.answer{border:1px solid #c0d3d8;background:white;border-radius:8px;min-height:44px;text-align:left;padding:7px 9px;font:inherit;font-size:14px;color:var(--ink);cursor:pointer}.answer.correct{background:#cdf1dc;border-color:#207748}.answer.wrong{background:#ffe5dc;border-color:#ab3825}.result:empty{display:none}.result{padding:8px;background:white;border-radius:8px;margin-top:7px;font-size:14px}\n.safety-hero{display:grid;grid-template-columns:32% 1fr;gap:15px;align-items:center}.safety-hero .art{max-height:215px}.signs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}.sign{border:1px solid var(--line);border-radius:9px;padding:8px;text-align:center}.sign svg{width:74px;height:64px;display:block;margin:auto auto 5px}.sign b{font-size:14px;display:block;line-height:1.25}.sign small{font-size:12px;color:#425a6c;display:block;line-height:1.28;margin-top:4px}.signnote{font-size:12px;color:#43586a;margin:6px 0 0}\n.scene{display:grid;grid-template-columns:1fr 1.07fr;gap:18px;align-items:center;background:linear-gradient(100deg,#eaf5f3,#fff);border-radius:15px;border:1px solid #cde2df;padding:12px}.scene .art{max-height:325px}.steps{display:grid;gap:8px}.step{display:flex;gap:9px;align-items:start;background:white;border-radius:9px;padding:9px;border:1px solid #d5e5e6}.num{flex:0 0 30px;height:30px;background:var(--teal);color:white;display:grid;place-items:center;border-radius:50%;font-weight:800}.step p{font-size:14px;margin:0}.step h3{margin:0 0 3px}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.two .panel{background:#f8fbfc}.timeline{display:grid;grid-template-columns:35% minmax(0,1fr);align-items:center;gap:16px}.timeline .art{max-height:260px}.flow{border:1px solid #cce0e6;border-radius:13px;padding:12px}.origin{font-size:16px;font-weight:750;border:1px solid #bed8df;background:#e9f4f6;padding:10px;border-radius:9px;text-align:center}.arrow{height:27px;position:relative;text-align:center;font-size:23px;font-weight:bold;color:var(--teal)}.branches{display:grid;grid-template-columns:1fr 1fr;gap:10px}.branch{border-radius:10px;padding:10px;background:#e5f5ec;border:1px solid #b9dfc6}.branch.no{background:#ffefe8;border-color:#e8c7b9}.branch .head{font-size:17px;font-weight:800}.branch p{font-size:14px;margin:6px 0 0}.days{display:flex;flex-wrap:wrap;gap:3px;margin:7px 0}.days span{background:#b94f39;color:#fff;font-weight:800;border-radius:4px;min-width:17px;text-align:center;padding:2px;font-size:12px}\n@container mapa (min-width:681px){.scene .art{grid-column:2;grid-row:1}.scene .steps{grid-column:1;grid-row:1}}\n@container mapa (max-width:680px){:host{background:white}.sheet{margin:0;padding:0 12px 16px;border-radius:0;border-bottom:10px solid #e7eef1;box-shadow:none}.brandbar{margin:0 -12px 14px;padding:10px 12px;gap:8px}.logo{width:42px;height:42px}.brand{font-size:17px}.level{font-size:10px;padding:6px}.kicker{font-size:11px}.lede{font-size:15px}.safety-hero{grid-template-columns:1fr;gap:6px}.safety-hero .art{max-height:145px}.signs{grid-template-columns:repeat(2,minmax(0,1fr))}.sign:last-child{grid-column:span 2}.sign{display:grid;grid-template-columns:50px 1fr;gap:5px;text-align:left;align-items:center;padding:7px}.sign svg{width:48px;height:46px;margin:0}.sign b{font-size:13px}.sign small{font-size:11.5px}.scene{grid-template-columns:1fr;gap:8px}.scene .art{max-height:180px}.two{grid-template-columns:1fr}.timeline{grid-template-columns:1fr;gap:8px}.timeline .art{max-height:165px}.flow{padding:8px}.branches{gap:6px}.branch{padding:8px}.branch .head{font-size:15px}.branch p{font-size:13px}.origin{font-size:14px}.answers{grid-template-columns:1fr}.source{font-size:11.5px}.days span{font-size:11px;min-width:15px}.warn{font-size:14px}}\n:host{display:block;min-width:0;max-width:100%;container:mapa / inline-size;background:white;border-radius:12px;overflow:hidden} .mapa-contenido{min-width:0;max-width:100%;overflow-wrap:anywhere} button:focus-visible{outline:3px solid #075a65}.result:empty{display:none} main, .sheet{margin:0!important;padding:12px!important;box-shadow:none!important;border:1px solid #d5e4e6!important;border-radius:12px!important} h1{font-size:clamp(23px,3vw,34px)!important} .answer{width:100%;min-width:0} img{max-width:100%} @container mapa (max-width:680px){main,.sheet{padding:9px!important}h1{font-size:25px!important}}"};
MAPA_CSS.general_v2="\n:host{--ink:#123247;--teal:#086968;--gold:#edb44f;--blue:#e8f4fa;--mint:#e8f5ee;--pink:#fff1e9;--line:#cbdde1}\n*{box-sizing:border-box}:host{margin:0;background:#e8eff3;color:var(--ink);font:16px/1.45 system-ui,-apple-system,Arial,sans-serif}.sheet{max-width:980px;background:white;margin:20px auto;border-radius:20px;overflow:hidden;padding:0 24px 20px;box-shadow:0 4px 24px #12324713}.brandbar{display:flex;align-items:center;gap:12px;background:#102f45;color:white;padding:13px 22px;margin:0 -24px 18px}.logo{width:50px;height:50px;border-radius:12px;object-fit:cover}.brand{font-weight:750;font-size:19px;line-height:1.15}.brand small{display:block;color:#cadce4;font-size:12px;font-weight:400;margin-top:3px}.level{margin-left:auto;background:var(--gold);color:var(--ink);font-weight:800;font-size:12px;padding:7px 10px;border-radius:7px}.kicker{color:var(--teal);font-size:13px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;margin:0 0 3px}h1{font-size:clamp(28px,4.2vw,40px);line-height:1.08;letter-spacing:-.04em;margin:0 0 10px}h2{font-size:20px;line-height:1.16;margin:0 0 5px}h3{font-size:17px;margin:0 0 4px;line-height:1.2}p{margin:0 0 8px}.lede{color:#425a6c;font-size:17px;margin:0 0 13px}.source{font-size:12px;margin:12px 0 0;color:#43586a}.source a{color:var(--teal);font-weight:700}.grid{display:grid;gap:10px}.art{width:100%;height:auto;object-fit:contain;display:block}.panel{padding:12px;border:1px solid var(--line);border-radius:11px;background:white}.warn{background:#fff4db;border:1px solid #e8c983;padding:11px 13px;border-radius:11px;margin-top:12px}.warn p:last-child{margin:0}.quiz{margin-top:12px;border:1px solid #b9d8d6;background:#f0faf8;padding:12px;border-radius:12px}.quiz .q{font-weight:700;font-size:15px}.answers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.answer{border:1px solid #c0d3d8;background:white;border-radius:8px;min-height:44px;text-align:left;padding:7px 9px;font:inherit;font-size:14px;color:var(--ink);cursor:pointer}.answer.correct{background:#cdf1dc;border-color:#207748}.answer.wrong{background:#ffe5dc;border-color:#ab3825}.result:empty{display:none}.result{padding:8px;background:white;border-radius:8px;margin-top:7px;font-size:14px}\n.safety-hero{display:grid;grid-template-columns:32% 1fr;gap:15px;align-items:center}.safety-hero .art{max-height:215px}.signs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}.sign{border:1px solid var(--line);border-radius:9px;padding:8px;text-align:center}.sign svg{width:74px;height:64px;display:block;margin:auto auto 5px}.sign b{font-size:14px;display:block;line-height:1.25}.sign small{font-size:12px;color:#425a6c;display:block;line-height:1.28;margin-top:4px}.signnote{font-size:12px;color:#43586a;margin:6px 0 0}\n.scene{display:grid;grid-template-columns:1fr 1.07fr;gap:18px;align-items:center;background:linear-gradient(100deg,#eaf5f3,#fff);border-radius:15px;border:1px solid #cde2df;padding:12px}.scene .art{max-height:325px}.steps{display:grid;gap:8px}.step{display:flex;gap:9px;align-items:start;background:white;border-radius:9px;padding:9px;border:1px solid #d5e5e6}.num{flex:0 0 30px;height:30px;background:var(--teal);color:white;display:grid;place-items:center;border-radius:50%;font-weight:800}.step p{font-size:14px;margin:0}.step h3{margin:0 0 3px}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.two .panel{background:#f8fbfc}.timeline{display:grid;grid-template-columns:35% minmax(0,1fr);align-items:center;gap:16px}.timeline .art{max-height:260px}.flow{border:1px solid #cce0e6;border-radius:13px;padding:12px}.origin{font-size:16px;font-weight:750;border:1px solid #bed8df;background:#e9f4f6;padding:10px;border-radius:9px;text-align:center}.arrow{height:27px;position:relative;text-align:center;font-size:23px;font-weight:bold;color:var(--teal)}.branches{display:grid;grid-template-columns:1fr 1fr;gap:10px}.branch{border-radius:10px;padding:10px;background:#e5f5ec;border:1px solid #b9dfc6}.branch.no{background:#ffefe8;border-color:#e8c7b9}.branch .head{font-size:17px;font-weight:800}.branch p{font-size:14px;margin:6px 0 0}.days{display:flex;flex-wrap:wrap;gap:3px;margin:7px 0}.days span{background:#b94f39;color:#fff;font-weight:800;border-radius:4px;min-width:17px;text-align:center;padding:2px;font-size:12px}\n@container mapa (min-width:681px){.scene .art{grid-column:2;grid-row:1}.scene .steps{grid-column:1;grid-row:1}}\n@container mapa (max-width:680px){:host{background:white}.sheet{margin:0;padding:0 12px 16px;border-radius:0;border-bottom:10px solid #e7eef1;box-shadow:none}.brandbar{margin:0 -12px 14px;padding:10px 12px;gap:8px}.logo{width:42px;height:42px}.brand{font-size:17px}.level{font-size:10px;padding:6px}.kicker{font-size:11px}.lede{font-size:15px}.safety-hero{grid-template-columns:1fr;gap:6px}.safety-hero .art{max-height:145px}.signs{grid-template-columns:repeat(2,minmax(0,1fr))}.sign:last-child{grid-column:span 2}.sign{display:grid;grid-template-columns:50px 1fr;gap:5px;text-align:left;align-items:center;padding:7px}.sign svg{width:48px;height:46px;margin:0}.sign b{font-size:13px}.sign small{font-size:11.5px}.scene{grid-template-columns:1fr;gap:8px}.scene .art{max-height:180px}.two{grid-template-columns:1fr}.timeline{grid-template-columns:1fr;gap:8px}.timeline .art{max-height:165px}.flow{padding:8px}.branches{gap:6px}.branch{padding:8px}.branch .head{font-size:15px}.branch p{font-size:13px}.origin{font-size:14px}.answers{grid-template-columns:1fr}.source{font-size:11.5px}.days span{font-size:11px;min-width:15px}.warn{font-size:14px}}\n\n.hero2{display:grid;grid-template-columns:34% minmax(0,1fr);gap:14px;align-items:center;margin:14px 0}.diagram{width:100%;height:auto;display:block;max-height:210px}.clockgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.clockbox{min-width:0;padding:12px;border:1px solid #d5e0e6;border-radius:12px;background:#edf6fb}.clockbox:nth-child(2){background:#e8f5ee}.stamp{font-size:12px;letter-spacing:.04em;font-weight:800;text-transform:uppercase;color:#086968}.bigtime{font-size:25px;font-weight:800;line-height:1.1;margin:4px 0;color:#123247}.clockbox p{font-size:14px;margin:6px 0 0}.clockline{display:flex;align-items:center;gap:9px;justify-content:center;flex-wrap:wrap;text-align:center;background:#fff2d6;padding:8px;border-radius:10px;font-weight:750;margin:8px 0;font-size:15px}.clockline .arrowshort{color:#987022;font-size:20px}.days-note{color:#405a6b;font-size:13px;margin:8px 0 0}.trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0}.unit{border-radius:13px;padding:12px;border:1px solid #d4e4e6;background:#f2f8fb;min-width:0}.unit:nth-child(2){background:#eaf6ed}.unit:nth-child(3){background:#fff3e3}.unit svg{width:100%;height:130px;display:block}.unit .tag{font-size:11px;text-transform:uppercase;letter-spacing:.04em;font-weight:850;color:#086968}.unit h2{margin:5px 0}.unit p{font-size:14px;margin:0}.storystrip{border:1px solid #d2e0e5;border-radius:10px;background:#fff;padding:11px;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:7px}.storystrip b{font-size:14px}.storystrip span{color:#086968;font-size:21px;font-weight:700}.quantity{display:grid;grid-template-columns:1.1fr 1fr;gap:14px;align-items:center;margin:14px 0}.visual-panel{background:#eaf6f3;border:1px solid #c6dfdb;border-radius:14px;padding:14px}.value{font-size:31px;font-weight:850;line-height:1;margin:4px 0 5px;color:#075b60}.math-row{display:flex;align-items:center;gap:8px;padding:9px 10px;border:1px solid #c9dde0;border-radius:10px;margin:7px 0;background:#fff;min-width:0}.math-row .piece{font-weight:850;font-size:27px;color:#086968;white-space:nowrap;min-width:70px;text-align:center}.math-row strong{display:block;color:#123247}.math-row p{font-size:13px;margin:1px 0 0;color:#425a6c}.math-table{width:100%;border-collapse:collapse;font-size:14px;color:#123247;margin-top:8px}.math-table th,.math-table td{padding:7px 5px;border-bottom:1px solid #d6e2e8;text-align:center}.math-table thead th{background:#14394b;color:#fff}.math-table tbody tr:nth-child(even){background:#eef6f7}.equation{font-size:24px;font-weight:850;text-align:center;color:#086968;margin:8px 0}.fraction-grid{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:2px;max-width:180px;margin:7px auto}.fraction-grid span{aspect-ratio:1;background:#e4edf0;border-radius:2px;border:1px solid #becdd3}.fraction-grid span.fill{background:#117b72;border-color:#117b72}.bar{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin:8px 0}.bar span{padding:10px 0;text-align:center;background:#e1e9ed;border-radius:5px;font-weight:800;color:#526b77}.bar span.fill{background:#117b72;color:white}.block-label{font-size:13px;font-weight:700;text-align:center;color:#405a6b;margin:5px 0 0}.compact{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:9px}.compact .panel h2{font-size:17px}.compact .panel p{font-size:14px;margin:0}\n@container mapa (max-width:680px){.hero2{grid-template-columns:1fr;gap:7px;margin:8px 0}.diagram{max-height:150px}.clockgrid{gap:7px}.clockbox{padding:9px}.bigtime{font-size:21px}.clockbox p{font-size:13px}.clockline{font-size:13px;padding:7px}.trio{grid-template-columns:1fr;gap:7px;margin:8px 0}.unit{display:grid;grid-template-columns:29% minmax(0,1fr);gap:8px;align-items:center;padding:8px}.unit:nth-child(2){grid-template-columns:minmax(0,1fr) 29%}.unit:nth-child(2) svg{grid-row:1;grid-column:2}.unit:nth-child(2) div{grid-column:1;grid-row:1}.unit svg{height:auto;max-height:95px}.unit h2{font-size:19px;margin:3px 0}.unit p{font-size:13px}.storystrip{font-size:13px;padding:6px;gap:5px}.storystrip b{font-size:13px}.quantity{grid-template-columns:1fr;gap:8px;margin:8px 0}.visual-panel{padding:9px}.math-row{padding:7px;gap:7px;margin:5px 0}.math-row .piece{font-size:24px;min-width:64px}.math-row p{font-size:13px}.math-table th,.math-table td{padding:5px 3px}.fraction-grid{max-width:145px}.compact{grid-template-columns:1fr;gap:7px}.compact .panel{padding:9px}}\n\n.editorial-art{width:100%;height:auto;object-fit:contain;display:block;border-radius:12px;mix-blend-mode:multiply}\n.art-delivery{max-height:300px;align-self:start}\n.hero2{grid-template-columns:37% minmax(0,1fr);align-items:center}\n.unit .editorial-art{height:185px;object-fit:contain;margin:0 0 8px}\n.unit{padding:10px}\n.art-frac{max-height:125px;margin:5px 0}\n.art-calculo{max-height:150px;margin-bottom:12px}\n.quantity{align-items:center}\n@container mapa (max-width:680px){\n.hero2{grid-template-columns:1fr}\n.art-delivery{max-height:195px}\n.unit{grid-template-columns:38% minmax(0,1fr);gap:8px;align-items:center}\n.unit:nth-child(2){grid-template-columns:minmax(0,1fr) 38%}\n.unit:nth-child(2) .editorial-art{grid-row:1;grid-column:2}\n.unit:nth-child(2)>div{grid-row:1;grid-column:1}\n.unit .editorial-art{height:auto;max-height:145px;margin:0}\n.unit p{font-size:14px}\n.art-frac{max-height:118px}\n.art-calculo{max-height:115px;margin:5px auto 8px}\n}\n:host{display:block;min-width:0;max-width:100%;container:mapa / inline-size;background:white;border-radius:12px;overflow:hidden}.mapa-contenido{min-width:0;max-width:100%;overflow-wrap:anywhere}button:focus-visible{outline:3px solid #075a65}.result:empty{display:none}.sheet{margin:0!important;padding:12px!important;box-shadow:none!important;border:1px solid #d5e4e6!important;border-radius:12px!important}h1{font-size:clamp(23px,3vw,34px)!important}.answer{width:100%;min-width:0}img{max-width:100%}@container mapa (max-width:680px){.sheet{padding:9px!important}h1{font-size:25px!important}}";
MAPA_CSS.mayorias="\n:host{--ink:#122f43;--navy:#132e46;--teal:#086968;--sun:#ffca54;--mint:#e1f4eb;--sky:#e5f1fb;--purple:#645195;--lav:#eee8fa;--coral:#b62d3e;--pink:#fff0ee;--line:#c8dce2}\n*{box-sizing:border-box}:host{margin:0;background:#e6edf2;font:16px/1.35 system-ui,Arial,sans-serif;color:var(--ink)}.sheet{max-width:950px;margin:12px auto;background:#fff;padding:13px 15px 16px;border:1px solid #c5d6e0;border-radius:17px;overflow:hidden}.mast{display:flex;align-items:center;gap:8px;background:var(--navy);color:#fff;margin:-13px -15px 10px;padding:8px 13px}.brand{font-weight:850;font-size:17px;letter-spacing:-.03em}.brand small{display:block;color:#a8d1d8;font-weight:450;font-size:11px;letter-spacing:0}.logo{width:37px;height:37px;object-fit:cover;border-radius:9px}.num{margin-left:auto;background:var(--sun);color:#162e42;padding:5px 8px;font-size:11px;font-weight:800;border-radius:6px;white-space:nowrap}.eyebrow{font-size:12px;color:var(--teal);font-weight:800;letter-spacing:.04em;margin:0}h1{font-size:clamp(29px,4vw,39px);line-height:1.04;letter-spacing:-.04em;margin:3px 0 6px}h2{font-size:19px;line-height:1.15;margin:0 0 5px}h3{font-size:17px;margin:0 0 4px;line-height:1.17}p{margin:0 0 6px}.intro{font-size:16px;margin-bottom:9px;color:#425b6d}.formula{font-size:21px;font-weight:850;line-height:1.08;letter-spacing:-.02em;color:#142f45;margin:4px 0 7px}.split{display:grid;grid-template-columns:1fr 1fr;gap:8px}.rule{border:1px solid #b8d5dd;border-radius:12px;background:var(--sky);overflow:hidden}.rule.abs{background:var(--mint);border-color:#b3dbc8}.label{font-size:12px;font-weight:850;letter-spacing:.04em;background:#28628c;color:#fff;padding:6px 10px}.abs .label{background:#096b59}.rulebody{display:grid;grid-template-columns:28% minmax(0,1fr);align-items:center;gap:6px;padding:8px}.rulebody img{width:100%;height:auto;border-radius:8px;mix-blend-mode:multiply}.rulebody p{font-size:14px}.rulebody .small{font-size:12px;color:#40586b}.tag{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.04em;border-radius:4px;color:#fff;padding:4px 7px;background:var(--purple);margin-bottom:5px}.gridcase{display:grid;grid-template-columns:1.15fr .85fr;gap:8px;margin:8px 0}.case,.error{border:1px solid #d5caed;border-radius:11px;padding:9px;background:var(--lav)}.error{background:var(--pink);border-color:#f0b7b2}.error .tag{background:var(--coral)}.case-head{display:grid;grid-template-columns:25% minmax(0,1fr);align-items:center;gap:7px}.case-head img{width:100%;border-radius:8px;mix-blend-mode:multiply}.case-head p,.error p{font-size:14px}.votegrid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin:8px 0}.votegrid span{display:grid;place-items:center;border-radius:5px;height:24px;background:#d8e0e5;color:#516575;font-size:13px;font-weight:900}.votegrid .yes{background:#147958;color:#fff}.votegrid .no{background:#b64045;color:#fff}.votegrid .absent{background:#e2e4ec;color:#4b546b}.legend{display:flex;gap:8px;flex-wrap:wrap;font-size:12px;font-weight:650}.legend b{display:inline-block;padding:3px 5px;border-radius:4px;background:white}.conclusion{padding:7px 8px;background:white;border-radius:7px;font-size:14px;margin-top:8px;border-left:4px solid var(--teal)}.errorbody{display:grid;grid-template-columns:30% minmax(0,1fr);align-items:center;gap:6px}.errorbody img{width:100%;border-radius:7px;mix-blend-mode:multiply}.errorbody strong{color:var(--coral)}.thresholds{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:9px 0 2px}.threshold{background:white;border:1px solid #e8c2bd;border-radius:6px;padding:6px;text-align:center;font-size:12px}.threshold b{display:block;color:#a62638;font-size:21px;line-height:1.05}.examples{padding:8px 10px;background:#fff7e2;border:1px solid #e8cf8a;border-radius:10px;margin-bottom:8px}.examples p{font-size:14px;margin:0}.exam{border:1px solid #b4d7d0;border-radius:12px;background:#f1faf7;overflow:hidden}.examtop{background:var(--teal);color:white;padding:6px 10px;font-size:12px;font-weight:850;letter-spacing:.05em}.examinner{padding:8px 10px}.question{font-weight:750;margin:0 0 6px;font-size:15px}.answers{display:grid;grid-template-columns:1fr 1fr;gap:5px}.answer{color:#19374b;background:white;border:1px solid #bad5d5;border-radius:7px;min-height:44px;text-align:left;padding:7px;font:inherit;font-size:14px;cursor:pointer}.answer.correct{background:#d3f0e2;border-color:#1d6b46}.answer.wrong{background:#ffe5df;border-color:#ab3825}.result:empty{display:none}.result{padding:7px 9px;border-radius:7px;margin:7px 0 0;background:white;font-size:14px}.source{font-size:12px;margin:8px 0 0;color:#43586a}.source a{color:var(--teal);font-weight:700}.complete{border:1px solid #c8dce2;border-radius:10px;margin-top:9px;padding:10px;background:#f9fbfc}.complete summary{cursor:pointer;font-weight:800;color:var(--teal);min-height:34px}.complete p{font-size:14px}.complete h3{margin-top:8px}.complete .answer-summary{padding:7px;border-radius:6px;background:#e1f4eb}\n@container mapa (max-width:680px){:host{background:white}.sheet{margin:0;border:0;border-radius:0;padding:9px}.mast{margin:-9px -9px 9px;padding:8px 9px}.brand{font-size:16px}.logo{width:32px;height:32px}h1{font-size:29px}.intro{font-size:15px}.split{grid-template-columns:1fr}.rulebody{grid-template-columns:26% minmax(0,1fr)}.abs .rulebody{grid-template-columns:minmax(0,1fr) 26%}.abs .rulebody img{grid-row:1;grid-column:2}.abs .rulebody div{grid-row:1;grid-column:1}.formula{font-size:20px}.rulebody p{font-size:14px}.gridcase{grid-template-columns:1fr;gap:7px}.case-head{grid-template-columns:24% minmax(0,1fr)}.errorbody{grid-template-columns:23% minmax(0,1fr)}.votegrid span{height:25px}.answers{grid-template-columns:1fr}.source{font-size:11px}.complete summary{min-height:44px;display:flex;align-items:center}}\n\n.formula{font-size:25px;line-height:1.04}.yesword{color:#087557}.noword{color:#b22838}.halfword{color:#075e52;font-size:30px}.moreword{font-size:19px;color:#075e52}\n.rulebody{grid-template-columns:31% minmax(0,1fr);align-items:center;gap:8px}.abs .rulebody{grid-template-columns:minmax(0,1fr) 31%}.abs .rulebody img{grid-row:1;grid-column:2}.abs .rulebody div{grid-row:1;grid-column:1}\n.rulebody img,.case-head img,.errorbody img{mix-blend-mode:normal;border:1px solid #d5e0e5}\n.rule{border:2px solid #acd0e6}.rule.abs{border:2px solid #a9d8bd}.case{border:2px solid #d0c0eb}.error{border:2px solid #f0aca5}.exam{border:2px solid #b4d7d0}\n.gridcase{grid-template-columns:1.12fr .88fr;gap:7px;align-items:stretch}\n.case-head{grid-template-columns:26% minmax(0,1fr)}.errorbody{grid-template-columns:27% minmax(0,1fr)}\n.votegrid span{height:28px;border-radius:8px 8px 4px 4px;box-shadow:inset 0 -4px 0 #0002;position:relative}.votegrid span:after{content:\"\";position:absolute;left:25%;right:25%;bottom:-2px;height:4px;background:inherit;border-radius:2px}.votegrid{row-gap:6px}.threshold{padding:8px 5px}\n@container mapa (max-width:680px){.gridcase{grid-template-columns:1fr}.rulebody{grid-template-columns:29% minmax(0,1fr)}.abs .rulebody{grid-template-columns:minmax(0,1fr) 29%}.formula{font-size:24px}.halfword{font-size:26px}.moreword{font-size:17px}.case-head{grid-template-columns:28% minmax(0,1fr)}.errorbody{grid-template-columns:25% minmax(0,1fr)}}\n:host{display:block;min-width:0;max-width:100%;container:mapa / inline-size;background:white;border-radius:12px;overflow:hidden}.mapa-contenido{min-width:0;max-width:100%;overflow-wrap:anywhere}button:focus-visible{outline:3px solid #075a65}.result:empty{display:none}.sheet{margin:0!important;padding:10px!important;box-shadow:none!important;border:1px solid #d5e4e6!important;border-radius:12px!important}h1{font-size:clamp(23px,3vw,34px)!important}.answer{width:100%;min-width:0}img{max-width:100%}@container mapa (max-width:680px){.sheet{padding:9px!important}h1{font-size:25px!important}}";
function renderMapaPrivado(m, actual){
  if(!m || m.version!==1 || !Object.hasOwn(MAPA_CSS,m.kind) || typeof m.html!=='string' || m.html.length>400000) return null;
  const tags=new Set(['MAIN','ARTICLE','SECTION','DIV','P','SPAN','H1','H2','H3','B','STRONG','SMALL','BR','FOOTER','IMG','A','BUTTON','SVG','PATH','CIRCLE','RECT','TABLE','THEAD','TBODY','TR','TH','TD']);
  const svgTags=new Set(['SVG','PATH','CIRCLE','RECT']);
  const svgAttrs=new Set(['viewBox','d','fill','stroke','stroke-width','stroke-linecap','cx','cy','r','x','y','width','height','rx']);
  const tpl=document.createElement('template');tpl.innerHTML=m.html;
  function copy(node){
    if(node.nodeType===3)return document.createTextNode(node.textContent);
    if(node.nodeType!==1)return null;
    const tag=node.tagName.toUpperCase();if(!tags.has(tag))return null;
    const target=svgTags.has(tag)?document.createElementNS('http://www.w3.org/2000/svg',tag.toLowerCase()):document.createElement(tag.toLowerCase());
    for(const a of node.attributes){
      const k=a.name,v=a.value;
      if(k==='class' && /^[a-z0-9 _-]{1,120}$/i.test(v))target.setAttribute(k,v);
      else if(k==='aria-label' || k==='aria-live' || k==='role' || k==='alt')target.setAttribute(k,v.slice(0,300));
      else if(tag==='BUTTON' && k==='data-ok' && /^[01]$/.test(v))target.dataset.ok=v;
      else if(k==='data-feedback' && v.length<=1500)target.dataset.feedback=v;
      else if(svgTags.has(tag) && svgAttrs.has(k) && /^[a-zA-Z0-9#.,+ -]{1,180}$/.test(v) && !/url/i.test(v))target.setAttribute(k,v);
      else if(tag==='IMG' && k==='src' && /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(v) && v.length<180000)target.src=v;
      else if(tag==='A' && k==='href'){try{const u=new URL(v);if(u.protocol==='https:'&&['www.boe.es','boe.es','descargas.intef.es'].includes(u.hostname)&&!u.username&&!u.password){target.href=u.href;target.target='_blank';target.rel='noopener noreferrer'}}catch(_){}}
    }
    if(tag==='IMG'){if(!target.src)return null;target.decoding='async';}
    if(tag==='BUTTON')target.type='button';
    for(const child of node.childNodes){const safe=copy(child);if(safe)target.append(safe);}
    return target;
  }
  const host=crear('div','mapa-privado');const shadow=host.attachShadow({mode:'open'});const style=crear('style');style.textContent=MAPA_CSS[m.kind]+(m.kind==='general'?'@container mapa (min-width:681px) and (max-width:900px){.safety-hero{grid-template-columns:24% minmax(0,1fr)}.signs{grid-template-columns:repeat(3,minmax(0,1fr))}}':'');
  const content=crear('div','mapa-contenido');for(const n of tpl.content.childNodes){const safe=copy(n);if(safe)content.append(safe)}
  const quiz=content.querySelector('.quiz');const answers=quiz?[...quiz.querySelectorAll('button[data-ok]')]:[];const result=quiz?.querySelector('.result');
  if(!quiz||answers.length!==4||answers.filter(b=>b.dataset.ok==='1').length!==1||!result||!quiz.dataset.feedback)return null;
  for(const heading of content.querySelectorAll('h1')){heading.setAttribute('role','heading');heading.setAttribute('aria-level','3')}
  for(const b of answers)b.addEventListener('click',()=>{
    for(const x of answers){x.classList.toggle('correct',x.dataset.ok==='1');x.classList.toggle('wrong',x===b&&b.dataset.ok==='0');x.classList.toggle('incorrect',x===b&&b.dataset.ok==='0');}
    result.textContent=(b.dataset.ok==='1'?'¡Correcto! ':'Revisa tu respuesta. ')+quiz.dataset.feedback;
    estado.comprobadas.add(actual.id);saveSet(K_COMPROBADAS,estado.comprobadas);renderResumen();renderLista();syncAcciones(actual.id);
  });
  shadow.append(style,content);return host;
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
  const mapa=renderMapaPrivado(actual.mapaEstudio,actual);
  if(mapa) refs['detalle-card'].append(mapa);
  if(estudio && mapa){
    const complemento=crear('details','visual-ampliar');
    complemento.append(crear('summary',null,'Leer la explicación completa, ejemplos y más preguntas'),estudio.box);
    refs['detalle-card'].append(complemento);
  }else if(estudio) refs['detalle-card'].append(estudio.box);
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
    const sum = document.createElement('summary'); sum.textContent='Ver texto legal (extracto)';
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
  estado.repaso = loadSet(K_REPASO);
  estado.dificiles = loadSet(K_DIFICILES);
  estado.comprobadas = loadSet(K_COMPROBADAS);
  conectarEventos();
  try{
    const r = await fetch(RUTA_DATOS, {headers:{Accept:'application/json'},cache:'no-store',credentials:'same-origin'});
    const respuesta = await r.json().catch(()=>({}));
    if(!r.ok || respuesta.ok!==true) {
      const error=new Error(respuesta.error?.message||'No se ha podido confirmar el acceso.');error.status=r.status;throw error;
    }
    const datos = respuesta.contenido;
    const fichas=datos?.explicaciones, fusion=datos?.fusionF5V1;
    const formatoValido=Array.isArray(fichas)&&fichas.every(e=>typeof e?.id==='string'&&e.id.trim())&&new Set(fichas.map(e=>e.id)).size===fichas.length&&
      (fusion===undefined?[175,195].includes(fichas.length):fusion&&fusion.version===1&&fusion.total===fichas.length&&fichas.length>=195&&fichas.length<=350&&Array.isArray(fusion.originalIds)&&fusion.originalIds.length===195&&fusion.originalIds.every((id,i)=>fichas[i].id===id));
    if(!formatoValido)throw new Error('Catálogo privado incompleto.');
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
    console.warn('[Temario visual] No se pudo cargar el contenido', err);
    estado.datos=null;estado.explicaciones=[];byId('contenido').hidden=true;byId('acceso-ficha').hidden=false;
    byId('acceso-ficha-estado').textContent=err.status===401?'Inicia sesión con el enlace enviado a tu correo para ver las fichas visuales.':err.status===403?'Tu cuenta no tiene acceso activo al Aula 2.':'No se ha podido cargar el contenido privado. Vuelve a intentarlo.';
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

