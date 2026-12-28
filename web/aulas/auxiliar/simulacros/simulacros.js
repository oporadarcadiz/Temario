/* OpoRadarCádiz Ficha 3 V1 · cliente de examen del servidor servidor.
   No contiene banco, claves ni motor de corrección. No publicar sin backend QA. */
'use strict';
const $ = id => document.getElementById(id);
const BASE = (document.documentElement.dataset.base || '/aulas/auxiliar').replace(/\/$/, '');
const API = `${BASE}/api`;
const letras = ['A','B','C','D'];
const est = {csrf:'',usuario:null,sesion:null,pos:0,selecciones:new Map(),clockOffset:0,timer:null,guardando:false,finalizando:false,expiro:false,progreso:null,modoRevision:'todas',ready:false};
const txt=(id,v)=>{ $(id).textContent=String(v??''); };
const elem=(tag,text,className)=>{ const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(className)x.className=className;return x; };
const tiempo=(s)=>`${String(Math.floor(Math.max(0,s)/60)).padStart(2,'0')}:${String(Math.max(0,s)%60).padStart(2,'0')}`;
function aviso(t,err=false){txt('estadoAcceso',t);$('estadoAcceso').className=`status ${err?'error':'good'}`;}
function mostrar(id){for(const x of ['configuracion','examen','resultados'])$(x).hidden=x!==id;window.scrollTo({top:0,behavior:'instant'});}
function qte(){return Number(document.querySelector('[name=tamano]:checked')?.value ||50);}
function refKey(){return `oporadar.aula3.f3.v1.sesion.${est.usuario?.id||'sinusuario'}`;}
function guardarRef(id){try{localStorage.setItem(refKey(),id);}catch{ txt('estadoGuardado','No se puede guardar una referencia en este navegador; no cierres la página.'); }}
function borrarRef(){try{localStorage.removeItem(refKey());}catch{}$('retomarBox').hidden=true;}
function leerRef(){try{return localStorage.getItem(refKey())||null;}catch{return null;}}
function safeUrl(s){try{const u=new URL(String(s||''));return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}}
async function peticion(url,{method='GET',body}={}){
 const headers={Accept:'application/json'};
 if(method!=='GET') {headers['Content-Type']='application/json';if(!est.csrf) await csrf();headers['x-aula3-csrf']=est.csrf;}
 const r=await fetch(`${API}${url}`,{method,headers,credentials:'same-origin',cache:'no-store',body:method==='GET'?undefined:JSON.stringify(body??{})});
 const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false){const e=new Error(d.error?.message||`Servidor HTTP ${r.status}`);e.codigo=d.error?.code||'HTTP_'+r.status;throw e;}return d;
}
async function csrf(){const x=await peticion('/csrf');if(typeof x.csrf!=='string'||!x.csrf)throw Error('El servidor no ha proporcionado el token CSRF.');est.csrf=x.csrf;}
function validarSesion(s,{finalizada=false}={}){
 if(!s||typeof s.id!=='string'||s.modo!=='simulacro'||!Array.isArray(s.preguntas)||![20,40,60].includes(s.preguntas.length))return false;
 if(s.preguntas.some(q=>!q||typeof q.id!=='string'||!Array.isArray(q.opciones)||q.opciones.length!==4||typeof q.enunciado!=='string'||q.opciones.some(v=>typeof v!=='string')))return false;
 if(new Set(s.preguntas.map(q=>q.id)).size!==s.preguntas.length)return false;
 if(!finalizada){if(s.estado!=='ABIERTA'||!Number.isFinite(Date.parse(s.expiraAt)))return false;
   if(s.preguntas.some(q=>['respuesta','correcta','explicacion','claveEstado'].some(k=>Object.prototype.hasOwnProperty.call(q,k))))return false;
   if(s.borrador&&Object.entries(s.borrador).some(([id,v])=>!s.preguntas.some(q=>q.id===id&&Number.isInteger(v)&&v>=0&&v<q.opciones.length)))return false;
 }else if(s.estado!=='FINALIZADA'||s.preguntas.some(q=>!Object.prototype.hasOwnProperty.call(q,'respuesta')))return false;
 return true;
}
function sincronizarReloj(fechaServidor){const d=Date.parse(fechaServidor);if(Number.isFinite(d))est.clockOffset=d-Date.now();}
function ahoraServidor(){return Date.now()+est.clockOffset;}
function segundosRestantes(){return est.sesion?Math.max(0,Math.ceil((Date.parse(est.sesion.expiraAt)-ahoraServidor())/1000)):0;}
function detenerReloj(){if(est.timer)clearInterval(est.timer);est.timer=null;}
function pintarReloj(){if(!est.sesion)return;const s=segundosRestantes();txt('reloj',tiempo(s));$('relojBox').classList.toggle('alerta',s<=120);$('reloj').setAttribute('aria-label',`Quedan ${s} segundos`);if(s<=0&&!est.expiro){est.expiro=true;txt('estadoGuardado','Tiempo agotado. Corrigiendo las respuestas guardadas…');desactivarMientrasGuarda();void finalizar(true);}}
function iniciarReloj(){detenerReloj();pintarReloj();if(!est.expiro&&est.sesion?.estado==='ABIERTA')est.timer=setInterval(pintarReloj,500);}
function desactivarMientrasGuarda(){for(const b of document.querySelectorAll('#opciones button,#navegacion button,#anterior,#siguiente,#blanco'))b.disabled=est.guardando||est.finalizando||est.expiro; $('anterior').disabled ||= est.pos===0; $('finalizar').disabled=est.guardando||est.finalizando; $('salir').disabled=est.guardando||est.finalizando;}
function bloquearOpciones(){est.finalizando=true;desactivarMientrasGuarda();}
function actualizarContadores(){if(!est.sesion)return;let n=0;for(const q of est.sesion.preguntas){if(est.selecciones.has(q.id))n++;}txt('respondidas',`${n} de ${est.sesion.preguntas.length} respuestas guardadas`);$('barra').setAttribute('aria-valuenow',String(Math.round(n*100/est.sesion.preguntas.length)));$('barraFill').style.width=`${100*n/est.sesion.preguntas.length}%`;}
function pintarNavegacion(){const list=$('navegacion');list.replaceChildren();est.sesion.preguntas.forEach((q,i)=>{const b=elem('button',i+1,est.selecciones.has(q.id)?'answered':'');b.type='button';b.setAttribute('aria-current',i===est.pos?'step':'false');b.setAttribute('aria-label',`Ir a pregunta ${i+1}${est.selecciones.has(q.id)?', guardada':''}`);b.addEventListener('click',()=>{if(est.guardando||est.finalizando||est.expiro)return;est.pos=i;pintarPregunta();});list.append(b);});}
function pintarPregunta(){if(!est.sesion)return;const q=est.sesion.preguntas[est.pos];txt('posicion',q.reserva?`Reserva ${est.pos-49} de 10`:`Pregunta ${est.pos+1} de ${est.sesion.preguntas.length===60?50:est.sesion.preguntas.length}`);txt('temaPregunta',q.temaNombre || `Tema ${q.temaId??'—'}`);txt('enunciado',q.enunciado);$('opciones').replaceChildren();q.opciones.forEach((option,i)=>{const b=elem('button',undefined,'option');b.type='button';b.setAttribute('aria-pressed',String(est.selecciones.get(q.id)===i));b.append(elem('span',letras[i],'letter'),elem('span',option));b.addEventListener('click',()=>{void guardarOpcion(q.id,i);});$('opciones').append(b);});$('anterior').disabled=est.pos===0;$('siguiente').textContent=est.pos===est.sesion.preguntas.length-1?'Revisar →':'Siguiente →';pintarNavegacion();actualizarContadores();desactivarMientrasGuarda();}
async function guardarOpcion(id,opcion){if(!est.sesion||est.guardando||est.finalizando||est.expiro)return;est.guardando=true;desactivarMientrasGuarda();txt('estadoGuardado','Guardando respuesta…');$('estadoGuardado').className='save-message';try{
 const d=await peticion(`/aula/test/${encodeURIComponent(est.sesion.id)}/guardar`,{method:'POST',body:{preguntaId:id,opcion}});
 if(d.guardado!==true)throw Error('El servidor no ha confirmado el guardado.');sincronizarReloj(d.servidorAt);if(opcion===null)est.selecciones.delete(id);else est.selecciones.set(id,opcion);txt('estadoGuardado','Respuesta guardada.');
 }catch(e){txt('estadoGuardado',`No se guardó la respuesta: ${e.message}`);$('estadoGuardado').className='save-message error';if(e.codigo==='TIEMPO_AGOTADO'||segundosRestantes()<=0){est.expiro=true;void finalizar(true);}}
 finally{est.guardando=false;pintarPregunta();if(est.expiro&&!est.finalizando&&est.sesion)void finalizar(true);}
}
function entrar(s,servidorAt){if(!validarSesion(s))throw Error('El servidor no entregó un simulacro seguro.');est.sesion=s;$('finalizar').textContent='Entregar examen y corregir';$('estadoGuardado').className='save-message';est.pos=0;est.expiro=false;est.finalizando=false;est.selecciones=new Map(Object.entries(s.borrador||{}));sincronizarReloj(servidorAt);guardarRef(s.id);mostrar('examen');pintarPregunta();iniciarReloj();}
async function empezar(){if(!est.ready||est.sesion||est.finalizando)return;if(leerRef()&&!confirm('Hay un simulacro pendiente. ¿Iniciar otro y abandonar el anterior?'))return;est.finalizando=true;$('empezar').disabled=true;try{
 const n=qte();const d=await peticion('/aula/test',{method:'POST',body:{modo:'simulacro',cantidad:n,ejercicio:$('ejercicioAux').value,duracionMinutos:n===50?60:n,seleccion:'balanced'}});
 if(d.aviso)aviso(d.aviso);entrar(d.sesion,d.servidorAt);
 }catch(e){aviso(`No se puede comenzar: ${e.message}`,true);}
 finally{est.finalizando=false;$('empezar').disabled=!est.ready;}
}
async function reanudar(){const id=leerRef();try{const d=await peticion(id?`/aula/test/${encodeURIComponent(id)}`:'/aula/test/activa?modo=simulacro');if(d.sesion?.estado==='FINALIZADA'){borrarRef();mostrarResultado(d.sesion,'Simulacro terminado. La corrección procede del servidor.');return;}entrar(d.sesion,d.servidorAt);}catch(e){aviso(`No se pudo reanudar: ${e.message}`,true);if(e.codigo==='SESION_NO_ENCONTRADA')borrarRef();}}
async function finalizar(automatico=false){if(!est.sesion||est.guardando||est.finalizando)return;if(!automatico&&!est.expiro){const faltan=est.sesion.preguntas.length-est.selecciones.size;if(!confirm(`¿Entregar el examen ahora? ${faltan} respuestas siguen en blanco. La entrega no se puede deshacer.`))return;}
 est.finalizando=true;detenerReloj();desactivarMientrasGuarda();txt('estadoGuardado','Terminando y corrigiendo el simulacro…');try{
 // Las respuestas no se envían en el cierre: el servidor puntúa ÚNICAMENTE
 // el borrador autenticado, guardado antes de su propio vencimiento.
 const d=await peticion(`/aula/test/${encodeURIComponent(est.sesion.id)}/finalizar`,{method:'POST',body:{}});
 if(!validarSesion(d.resultado,{finalizada:true}))throw Error('La corrección final no cumple el contrato del servidor.');borrarRef();mostrarResultado(d.resultado,d.sincronizado===true?'Resultados y progreso confirmados por el servidor.':'Resultados confirmados por el servidor.');
 }catch(e){txt('estadoGuardado',`No se confirmó el cierre: ${e.message}. Conservamos el ID para recuperación; no introduzcas más respuestas.`);$('estadoGuardado').className='save-message error';est.finalizando=false;est.expiro=true;desactivarMientrasGuarda();$('finalizar').textContent='Reintentar cierre';}
}
/* Baremo de la oposición Auxiliar, BOP Cádiz 28, 11/02/2026.
   Califica únicamente los contadores de la corrección final del servidor:
   no recalcula respuestas, no altera el progreso y funciona al recuperar
   un examen ya entregado. Los 20/40 son prácticas, no convocatorias. */
function textoPuntuacionAux(s){const r=s.resumen||s,full=s.preguntas.length===60,fmt=n=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:3}).format(n);if(s.estado!=='FINALIZADA'||![20,40,60].includes(s.preguntas.length)||!Number.isFinite(r.puntosAux)||!Number.isFinite(r.maximoAux)||r.aciertos+r.fallos+r.blancos!==(full?50:s.preguntas.length)||(full?typeof r.aptoAux!=='boolean':r.aptoAux!==null))return {nota:'Calificación no disponible',estado:'No se confirmó la nota del servidor.'};return {nota:fmt(r.puntosAux)+' / '+fmt(r.maximoAux)+' puntos',estado:full?(r.aptoAux?'APROBADO · Mínimo alcanzado':'NO APROBADO · Mínimo 5'):'Práctica parcial · Sin calificación de aptitud.'};}
function mostrarResultado(s,nota){detenerReloj();est.sesion=null;est.finalizando=false;est.expiro=false;
 const calificacion=textoPuntuacionAux(s);txt('notaAux',calificacion.nota);txt('estadoAux',calificacion.estado);
 $('notaAux').className='nota-tag';$('estadoAux').className=`note ${calificacion.estado.startsWith('APROBADO')?'good':calificacion.estado.startsWith('NO APROBADO')?'error':''}`;
 txt('resumenResultado',`Aciertos +0,20 · Fallos −0,075 · Blancos 0. Las reservas no computan salvo sustitución.`);txt('aciertos',s.aciertos);txt('fallos',s.fallos);txt('blancos',s.blancos);txt('avisoResultado',`${nota} Resultado de práctica según bases de Auxiliar, Diputación Cádiz; no constituye una calificación oficial.`);$('revision').replaceChildren();for(const q of s.preguntas){const picked=Number.isInteger(q.opcion)?q.opcion:null;const correct=Number.isInteger(q.respuesta)?q.respuesta:null;const clase=picked===null?'blancos':picked===correct?'aciertos':'fallos';const box=elem('details',undefined,`review-card ${clase}`);box.dataset.clase=clase;const summary=elem('summary',`${q.reserva?'Reserva · ':''}${clase==='blancos'?'En blanco':clase==='aciertos'?'Acierto':'Fallo'} · ${q.temaNombre||'Tema '+q.temaId} · Nº ${q.numero??'—'}`);box.append(summary,elem('p',q.enunciado));box.append(elem('p',picked===null?'Tu respuesta: sin responder':`Tu respuesta: ${letras[picked]||'?'} · ${q.opciones[picked]??''}`));box.append(elem('p',correct===null?'Respuesta registrada: no disponible':`Respuesta registrada: ${letras[correct]||'?'} · ${q.opciones[correct]??''}`));
 if(q.explicacion&&['VALIDADA','APROBADA'].includes(q.explicacionEstado))box.append(elem('p',`Explicación validada: ${q.explicacion}`));else box.append(elem('p','Explicación pendiente de validación; consulta la fuente oficial.'));
 for(const [label,url] of [['Fuente',q.fuenteUrl],['Plantilla',q.plantillaUrl]]){const safe=safeUrl(url);if(!safe)continue;const a=elem('a',`${label} ↗`);a.href=safe;a.target='_blank';a.rel='noopener noreferrer';box.append(a);}$('revision').append(box);}
 filtrarRevision(est.modoRevision);mostrar('resultados');$('resultadoTitulo').focus({preventScroll:true});
}
function filtrarRevision(tipo){est.modoRevision=tipo;let visible=0;for(const x of $('revision').children){x.hidden=tipo!=='todas'&&x.dataset.clase!==tipo;if(!x.hidden)visible++;}$('revisionVacia').hidden=visible!==0;for(const b of document.querySelectorAll('[data-revision]'))b.setAttribute('aria-pressed',String(b.dataset.revision===tipo));}
function configurar(){txt('resumenCantidad',qte()===50?'50 + 10 reserva':qte());txt('resumenTiempo',`${qte()===50?60:qte()} minutos`);txt('resumenBaremo',qte()===50?'5 de 10 puntos para superar':'Práctica parcial · +0,20 / −0,075 / 0');}
async function iniciar(){document.querySelectorAll('[name=tamano]').forEach(x=>x.addEventListener('change',configurar));$('empezar').addEventListener('click',()=>void empezar());$('retomar').addEventListener('click',()=>void reanudar());$('olvidar').addEventListener('click',()=>{if(confirm('¿Olvidar la referencia? El intento ya guardado en el servidor no se elimina.'))borrarRef();});$('anterior').addEventListener('click',()=>{if(est.pos>0&&!est.guardando){est.pos--;pintarPregunta();}});$('siguiente').addEventListener('click',()=>{if(est.pos<est.sesion.preguntas.length-1&&!est.guardando){est.pos++;pintarPregunta();}else if(!est.guardando)$('navegacion').closest('details').open=true;});$('blanco').addEventListener('click',()=>{if(est.sesion)void guardarOpcion(est.sesion.preguntas[est.pos].id,null);});$('finalizar').addEventListener('click',()=>void finalizar());$('salir').addEventListener('click',()=>{if(confirm('¿Salir de este simulacro? El reloj del servidor sigue avanzando, pero podrás reanudarlo.')){detenerReloj();est.sesion=null;mostrar('configuracion');aviso('Sesión conservada: puedes reanudarla mientras quede tiempo.');$('retomarBox').hidden=false;}});$('nuevo').addEventListener('click',()=>{est.sesion=null;mostrar('configuracion');configurar();});document.querySelectorAll('[data-revision]').forEach(b=>b.addEventListener('click',()=>filtrarRevision(b.dataset.revision)));
 try{const s=await peticion('/sesion');if(s.autenticado!==true||s.autorizado!==true||typeof s.usuario?.id!=='string')throw Error('Inicia sesión con tu correo autorizado para empezar el simulacro.');est.usuario=s.usuario;const a=await peticion('/aula');if(Number(a.banco?.totalComercial||0)<60)throw Error('No se ha podido confirmar el acceso a las preguntas.');
 // El servidor QA verifica además los IDs/temas contra el catálogo antes de crear.
 est.ready=true;$('empezar').disabled=false;txt('banco',`Preguntas disponibles: ${a.banco.totalComercial} preguntas del Libro Test.`);aviso('Acceso confirmado. Puedes empezar.');if(!leerRef()){const pending=await peticion('/aula/test/activa?modo=simulacro');if(pending.sesion?.id)guardarRef(pending.sesion.id);}if(leerRef()){$('retomarBox').hidden=false;txt('retomarTexto','Hay una sesión previa en esta cuenta: el reloj sigue contando incluso si cerraste la página.');}
 }catch(e){aviso(`Acceso no disponible: ${e.message}`,true);txt('banco','Sin autenticación y catálogo autorizados no se muestran preguntas.');}
 configurar();}
void iniciar();
