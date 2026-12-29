/* Ficha 2 V9 · Adaptación incremental del HTML V8 existente.
 * Solo cliente de las rutas servidor/OTP ya recuperadas. Sin preguntas, claves,
 * autenticación, tablas ni motor corrector adicionales. No publicar sin QA real.
 */
'use strict';
const $ = id => document.getElementById(id);
const letras = ['A','B','C','D'];
const formato = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
const BASE = (document.documentElement.dataset.base || '/aulas/auxiliar').replace(/\/$/, '');
const API = `${BASE}/api`;
const estado = {
  csrf: '', userId:'', bancoTotal:0, codigoBanco:'', active:null, selected:new Map(), pos:0,
  madre:null, progresoLegacy:null, consultaFinal:null, starting:false, saving:false,
  ultimaRespuesta:null, mode:'balanced', avoid:true, draftKey:'', errores:[],
};
function text(el, value){$(el).textContent=String(value ?? '');}
function show(id){for(const x of ['setup','quiz','results'])$(x).hidden=x!==id;window.scrollTo({top:0,behavior:'instant'});}
function msg(message,error=false){text('loadStatus',message);$('loadStatus').className=error?'status error':'status good';}
function safeUrl(s){try{const u=new URL(String(s||''));return u.protocol==='https:'&& !u.username && !u.password ?u.href:null}catch{return null}}
function make(tag,content,cls){const e=document.createElement(tag);if(cls)e.className=cls;if(content!==undefined)e.textContent=String(content);return e;}
function getMode(){return document.querySelector('input[name=mode]:checked')?.value || 'balanced';}
function getQty(){return Number(document.querySelector('input[name=count]:checked')?.value || 20);}
function xs(x){return Number.isInteger(x)&&x>=0&&x<=3?x:null;}
async function request(path,{method='GET',body=null}={}){
  const headers={Accept:'application/json'};
  const token = localStorage.getItem('aula3_access_token') || (localStorage.getItem('aula3_signed_out')?'':localStorage.getItem('aula2_access_token')) || '';
  if(token) headers['Authorization']='Bearer ' + token;
  if(method!=='GET'){
    headers['Content-Type']='application/json';
    if(!estado.csrf) { try { await getCsrf(); } catch(_){} }
    if(estado.csrf) headers['x-aula3-csrf']=estado.csrf;
  }
  let res;
  try{res=await fetch(`${API}${path}`,{method,headers,credentials:'same-origin',cache:'no-store',body:method==='GET'?undefined:JSON.stringify(body??{})});}
  catch{throw Error('No se pudo contactar con el servidor privado del aula.');}
  const raw=await res.json().catch(()=>({}));
  if(!res.ok||raw.ok===false){const e=new Error(raw.error?.message||`Servidor HTTP ${res.status}`);e.code=raw.error?.code||`HTTP_${res.status}`;e.status=res.status;throw e;}
  return raw;
}
async function getCsrf(){const r=await request('/csrf');if(typeof r.csrf!=='string'||!r.csrf)throw Error('La sesión no ha proporcionado el token de seguridad.');estado.csrf=r.csrf;}
function draftKey(){return `oporadar.aula3.ficha2.v9.borrador.${estado.userId}`;}
function localDraft(){try{const x=JSON.parse(localStorage.getItem(estado.draftKey)||'null');if(x&&typeof x.id==='string'&&Number.isInteger(x.position))return x;}catch{}return null;}
function forgetDraft(){try{localStorage.removeItem(estado.draftKey)}catch{}$('resumeBox').hidden=true;}
function saveDraft(){const s=estado.active;if(!s||s.estado==='FINALIZADA')return;const payload={id:s.id,position:estado.pos,count:estado.selected.size};try{localStorage.setItem(estado.draftKey,JSON.stringify(payload));}catch{msg('El navegador no admite borradores: finaliza o mantén esta pestaña abierta.',true);}}
function renderResume(){const d=localDraft();$('resumeBox').hidden=!d;if(d)text('resumeText',`Test sin terminar · ${d.count||0} respuestas guardadas en la cuenta. La sesión pertenece al servidor de tu cuenta.`);}
function update(){text('modeLabel',getMode()==='balanced'?'Mezcla equilibrada':'Azar total');text('countLabel',getQty());text('bankLabel',estado.bancoTotal?`${formato(estado.bancoTotal)} preguntas`:'Sin acceso');$('start').disabled=!estado.userId||estado.bancoTotal<getQty()||estado.starting;}
function errorsCount(){return Array.isArray(estado.madre?.errores_pendientes)?estado.madre.errores_pendientes.length:0;}
async function fetchProgress(){
  try{estado.madre=(await request('/aula/progreso?contrato=madre-f1-f2')).progreso;}
  catch(e){estado.madre=null;estado.errores.push(`Tu progreso no está disponible: ${e.message}`);}
  try{estado.progresoLegacy=(await request('/aula/progreso')).progreso;}
  catch(e){estado.progresoLegacy=null;estado.errores.push(`Historial temporalmente no disponible: ${e.message}`);}
  const own=estado.madre?.por_modalidad?.['tests-aleatorios'];
  const done=own?.sesiones;
  text('cycleStatus', Number.isInteger(done)?`${done} tests aleatorios terminados y guardados en tu cuenta.`:'Aún no se ha podido comprobar el progreso de tu cuenta.');
  text('errorSummary',estado.madre?`${errorsCount()} errores pendientes compartidos con Tests por temas.`:'Aún no se han podido consultar tus errores.');
  text('storageStatus',estado.madre?'Tu progreso y respuestas se guardan en la cuenta; este navegador conserva solo la referencia.':'No se ha podido confirmar la sincronización de tu progreso. Los resultados guardados se conservan.');
  text('explanationCoverage','Consulta las explicaciones disponibles después de corregir.');
  renderHistory();
}
let histPage=0;
function ownHistory(){return (estado.progresoLegacy?.sesiones||[]).filter(s=>s.modo==='test'&&(!s.temaId||Number(s.temaId)===0));}
function renderHistory(){const h=ownHistory();const pages=Math.max(1,Math.ceil(h.length/10));histPage=Math.min(Math.max(0,histPage),pages-1);$('historyList').replaceChildren();$('historyEmpty').hidden=h.length>0;$('historyPages').hidden=pages===1;$('historyPrev').disabled=histPage<=0;$('historyNext').disabled=histPage>=pages-1;text('historyPage',`${histPage+1} de ${pages}`);
for(const session of h.slice(histPage*10,(histPage+1)*10)){
 const div=make('div',null,'history-item');
 const info=make('div');const time=Date.parse(session.finalizadoAt)?new Intl.DateTimeFormat('es-ES',{dateStyle:'short',timeStyle:'short'}).format(new Date(session.finalizadoAt)):'Fecha no disponible';
 info.append(make('strong',`${time} · ${session.cantidad} preguntas`),make('p',`${session.aciertos} aciertos · ${session.fallos} fallos · ${session.blancos} blancas`));
 const button=make('button','Ver corrección','secondary');button.type='button';button.addEventListener('click',()=>openHistory(session.id));div.append(info,button);$('historyList').append(div);
}}
function validateSession(s){return s&&typeof s.id==='string'&&Array.isArray(s.preguntas)&&s.preguntas.length>0&&s.preguntas.every(q=>typeof q.id==='string'&&q.id&&typeof q.enunciado==='string'&&Array.isArray(q.opciones)&&q.opciones.length>=3&&q.opciones.length<=4)}
function renderQuestion(){const s=estado.active;if(!s)return;const q=s.preguntas[estado.pos];const count=estado.selected.size;
 text('qPosition',`Pregunta ${estado.pos+1} de ${s.preguntas.length}`);text('answered',`${count} respondidas`);text('qTheme',q.temaNombre||`Tema ${q.temaId}`);text('qText',q.enunciado);
 const pct=Math.round(100*count/s.preguntas.length);$('progressFill').style.width=`${pct}%`;document.querySelector('.progress')?.setAttribute('aria-valuenow',String(pct));$('options').replaceChildren();
 q.opciones.forEach((value,i)=>{const b=make('button',`${letras[i]}. ${value}`,'option');b.type='button';b.setAttribute('aria-pressed',String(estado.selected.get(q.id)===i));b.disabled=estado.saving;b.addEventListener('click',()=>void saveAnswer(q.id,i));$('options').append(b);});
 $('prev').disabled=estado.pos===0;$('next').textContent=estado.pos>=s.preguntas.length-1?'Finalizar test →':'Siguiente →';$('next').disabled=estado.saving;
}
async function saveAnswer(uid,opcion){
 if(!estado.active||estado.saving)return;estado.saving=true;bloquearCierre(true);
 try{
  const d=await request(`/aula/test/${encodeURIComponent(estado.active.id)}/guardar`,{method:'POST',body:{preguntaId:uid,opcion,cursor:estado.pos}});
  if(d.guardado!==true)throw Error('No se confirmó el guardado.');
  if(opcion===null)estado.selected.delete(uid);else estado.selected.set(uid,opcion);
  saveDraft();estadoCierre('Respuesta guardada en la cuenta.');
 }catch(e){estadoCierre(e.message,true);}
 finally{estado.saving=false;bloquearCierre(false);renderQuestion();}
}
async function startTest(){if(estado.starting)return;estado.starting=true;update();try{
 const old=localDraft();if(old&&!confirm('Hay un test sin terminar en este navegador. ¿Sustituirlo?'))return;
 const modo=getMode(),qty=getQty(),evitar=$('avoid').checked;
 const result=await request('/aula/test',{method:'POST',body:{modo:'test',temaId:0,cantidad:qty,seleccion:modo,evitarRepetidas:evitar,modoCorreccion:'EXAMEN'}});
 if(!validateSession(result.sesion)||result.sesion.modo!=='test')throw Error('El servidor no ha proporcionado un test válido.');
 estado.active=result.sesion;estado.selected=new Map();estado.pos=0;estado.mode=modo;estado.avoid=evitar;saveDraft();show('quiz');estadoCierre('');renderQuestion();
 if(result.aviso)msg(result.aviso);
 }catch(e){msg(`No se puede comenzar: ${e.message}`,true);}
 finally{estado.starting=false;update();}}
async function resume(){const d=localDraft();try{const r=await request(d?`/aula/test/${encodeURIComponent(d.id)}`:'/aula/test/activa?modo=test_aleatorio');if(!validateSession(r.sesion)||r.sesion.estado!=='ABIERTA')throw Error('La sesión ya no admite reanudación.');estado.active=r.sesion;estado.selected=new Map(Object.entries(r.sesion.borrador||{}).filter(([id,v])=>r.sesion.preguntas.some(q=>q.id===id&&xs(v)!==null&&v<q.opciones.length)));estado.pos=Math.min(Math.max(0,d?.position||0),r.sesion.preguntas.length-1);show('quiz');estadoCierre('');renderQuestion();}catch(e){msg(`No se ha podido reanudar: ${e.message}`,true);forgetDraft();}}
function estadoCierre(message, error=false){
 let el=$('finishStatus');
 if(!el){el=make('p','', 'status');el.id='finishStatus';el.setAttribute('role','status');el.setAttribute('aria-live','polite');$('finish').parentElement.after(el);}
 el.textContent=message;el.className=error?'status error':'status good';el.hidden=!message;
}
function bloquearCierre(bloquear){
 for(const id of ['finish','prev','next','cancel','clear']) $(id).disabled=bloquear;
 for(const b of $('options').querySelectorAll('button')) b.disabled=bloquear;
 $('finish').textContent=bloquear?'Finalizando…':'Finalizar test';
}
async function finish(){if(!estado.active||estado.saving)return;const q=estado.active.preguntas;const blanks=q.length-estado.selected.size;if(blanks&&!confirm(`Quedan ${blanks} preguntas en blanco. ¿Finalizar igualmente?`))return;estado.saving=true;bloquearCierre(true);estadoCierre('Guardando y corrigiendo el test…');try{
 // Las blancas se OMITEN: el servidor debe conservar null, nunca convertirlo en A.
 
 const r=await request(`/aula/test/${encodeURIComponent(estado.active.id)}/finalizar`,{method:'POST',body:{}});
 if(!validateSession(r.resultado)||r.resultado.estado!=='FINALIZADA')throw Error('El servidor no ha confirmado la corrección.');
 estado.ultimaRespuesta=r.resultado;forgetDraft();estadoCierre('');
 renderResult(r.resultado,r.sincronizado===true?'Corrección y progreso guardados en el servidor.':'Corrección confirmada en el servidor.');
 // La carga del historial no debe bloquear ni ocultar la corrección ya confirmada.
 try{await fetchProgress();}catch(e){estado.errores.push(`Historial pendiente: ${e.message}`);}
 }catch(e){const mensaje=`No se ha podido finalizar: ${e.message}. Conservamos el borrador para volver a intentar.`;msg(mensaje,true);estadoCierre(mensaje,true);}
 finally{estado.saving=false;bloquearCierre(false);if(!$('quiz').hidden)renderQuestion();}}
function addLine(parent,textValue,cls){parent.append(make('p',textValue,cls));}
function renderResult(r,message,fromHistory=false){$('review').replaceChildren();text('rightCount',r.aciertos);text('wrongCount',r.fallos);text('blankCount',r.blancos);text('resultSubtitle',`${r.aciertos} de ${r.preguntas.length} correctas (${Math.round(100*r.aciertos/r.preguntas.length)} % del total).`);text('savedStatus',message);$('historyResultLabel').hidden=!fromHistory;$('backHistory').hidden=!fromHistory;
 if(fromHistory)text('historyResultLabel','Resultado ya guardado; la consulta no crea otro intento.');
 for(const q of r.preguntas){const picked=xs(q.opcion);const correct=(xs(q.respuesta)!==null&&q.respuesta<q.opciones.length)?q.respuesta:null;const blank=picked===null;const ok=!blank&&picked===correct;const box=make('details',null,'review');box.dataset.result=blank?'blank':ok?'correct':'wrong';const summary=make('summary',`${blank?'En blanco':ok?'Acierto':'Fallo'} · ${q.temaNombre||`Tema ${q.temaId}`} · Ref. ${q.numero??'—'}`);box.append(summary);addLine(box,q.enunciado);addLine(box,picked===null?'Tu respuesta: sin responder':`Tu respuesta: ${letras[picked]} · ${q.opciones[picked]}`);addLine(box,correct===null?'Respuesta oficial: no disponible':`Respuesta registrada: ${letras[correct]} · ${q.opciones[correct]}`);
 // No inventar explicaciones o verificaciones editoriales.
 if(q.explicacion && ['VALIDADA','APROBADA'].includes(q.explicacionEstado))addLine(box,`Explicación validada: ${q.explicacion}`);
 else addLine(box,'Explicación pendiente de validación; consulta la fuente original si está disponible.');
 for(const [label,url] of [['Fuente',q.fuenteUrl],['Plantilla',q.plantillaUrl]]){const safe=safeUrl(url);if(!safe)continue;const a=make('a',`${label} ↗`);a.href=safe;a.target='_blank';a.rel='noopener noreferrer';box.append(a);}
 $('review').append(box);}
 filterReview('all');show('results');$('resultTitle').focus({preventScroll:true});
}
async function openHistory(id){try{const r=await request(`/aula/test/${encodeURIComponent(id)}`);if(!validateSession(r.sesion)||r.sesion.estado!=='FINALIZADA')throw Error('Este historial no tiene resultado finalizado.');renderResult(r.sesion,'Consulta de una sesión anterior, sin crear un nuevo intento.',true);}catch(e){msg(`Historial no disponible: ${e.message}`,true);}}
function filterReview(value){let shown=0;for(const e of $('review').children){e.hidden=value!=='all'&&e.dataset.result!==value;if(!e.hidden)shown++;}for(const b of document.querySelectorAll('[data-filter]'))b.setAttribute('aria-pressed',String(b.dataset.filter===value));$('reviewEmpty').hidden=shown>0;}
function wire(){for(const x of document.querySelectorAll('input[name=mode],input[name=count]'))x.addEventListener('change',update);$('start').addEventListener('click',startTest);$('resumeTest').addEventListener('click',resume);$('discardDraft').addEventListener('click',()=>{if(confirm('¿Descartar el borrador de este navegador?'))forgetDraft()});$('prev').addEventListener('click',()=>{if(estado.pos>0){estado.pos--;saveDraft();renderQuestion();}});$('next').addEventListener('click',()=>{if(estado.pos>=estado.active.preguntas.length-1)finish();else{estado.pos++;saveDraft();renderQuestion();}});$('clear').addEventListener('click',()=>{void saveAnswer(estado.active.preguntas[estado.pos].id,null);});$('finish').addEventListener('click',finish);$('cancel').addEventListener('click',()=>{saveDraft();estado.active=null;show('setup');renderResume();});$('restart').addEventListener('click',()=>{estado.active=null;estado.selected.clear();show('setup');update();renderResume();});$('backHistory').addEventListener('click',()=>{show('setup');$('historyBox').open=true;});$('historyPrev').addEventListener('click',()=>{histPage--;renderHistory()});$('historyNext').addEventListener('click',()=>{histPage++;renderHistory()});for(const b of document.querySelectorAll('[data-filter]'))b.addEventListener('click',()=>filterReview(b.dataset.filter));$('exportHistory').disabled=true;}
async function init(){wire();update();msg('Comprobando el acceso al aula…');try{const s=await request('/sesion');if(!s.autenticado||!s.autorizado||!s.usuario?.id)throw Error('Inicia sesión con el correo autorizado para empezar.');estado.userId=s.usuario.id;estado.draftKey=draftKey();const a=await request('/aula');estado.bancoTotal=Number(a.banco?.total)||0;estado.codigoBanco=a.banco?.checksum||'';msg(`${formato(estado.bancoTotal)} preguntas disponibles · acceso confirmado.`);$('notice').replaceChildren();$('notice').append(make('strong','Acceso confirmado · '),document.createTextNode('Las respuestas correctas se muestran al finalizar.'));await fetchProgress();if(!localDraft()){const pending=await request('/aula/test/activa?modo=test_aleatorio');if(pending.sesion?.id){try{localStorage.setItem(estado.draftKey,JSON.stringify({id:pending.sesion.id,position:0,count:Object.keys(pending.sesion.borrador||{}).length}));}catch{}}}renderResume();update();}catch(e){msg(e.message,true);text('storageStatus','Confirma el acceso al aula para ver las preguntas y respuestas.');update();}}
init();
