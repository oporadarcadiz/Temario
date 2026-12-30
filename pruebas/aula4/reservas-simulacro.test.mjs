import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {onRequest} from '../../functions/aulas/tag/api/[[path]].js';

const root=dirname(fileURLToPath(import.meta.url));
const src=await fs.readFile(resolve(root,'../../web/aulas/tag/simulacros/simulacros-ux20261223.js'),'utf8');
assert.equal(src,await fs.readFile(resolve(root,'../../web/aulas/tag/simulacros/simulacros.js'),'utf8'));
const fmt=n=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:2}).format(n);
const fn=vm.runInNewContext(src.slice(src.indexOf('function textoPuntuacionTAG(s){'),src.indexOf('function mostrarResultado(s,nota){'))+'; textoPuntuacionTAG;');
let ncases=0;
for(const n of [20,40,50])for(let a=0;a<=n;a++)for(let f=0;f<=n-a;f++){
 const b=n-a-f, net=a-f/4, score=Math.max(0,net);
 const r=fn({estado:'FINALIZADA',modo:'simulacro',preguntas:Array(n),aciertos:a,fallos:f,blancos:b});
 assert.equal(r.nota,fmt(score)+' / '+n+' puntos');
 if(n===50)assert.equal(r.estado.startsWith('APROBADO'),score>=25);else assert.match(r.estado,/^Práctica parcial/);
 if(net<0)assert.match(r.estado,/Saldo antes del mínimo de 0/);
 else assert.doesNotMatch(r.estado,/Saldo antes del mínimo de 0/);
 ncases++;
}
for(const bad of [{estado:'ABIERTA'},{modo:'test'},{preguntas:Array(60)},{preguntas:Array(10)},{aciertos:'25'},{fallos:-1},{blancos:26},{aciertos:1e20},{aciertos:24.5}]) {
 const r=fn({estado:'FINALIZADA',modo:'simulacro',preguntas:Array(50),aciertos:25,fallos:0,blancos:25,...bad});
 assert.equal(r.nota,'Calificación no disponible');
}
console.log('Calificación exhaustiva:',ncases,'combinaciones válidas + 9 inválidas, OK');
const banco=Array.from({length:1305},(_,i)=>({id:'TAG-Q'+i,ref:i,tema_id:1+(i%35),tema:'Tema '+(1+i%35),estado:'APROBADA',pregunta:'Pregunta sintética '+i,a:'A',b:'B',c:'C',d:'D',correcta:'A',origen:'OFICIAL_DEFINITIVA'}));
const tables={aula4_banco_preguntas:banco,aula4_test_sesion:[],aula4_test_intento:[],aula4_progreso_pregunta:[],aula4_explicaciones_f1:banco.map(q=>({pregunta_uid:q.id,explicacion:'Explicación sintética',referencia_normativa:'Norma sintética',url_oficial:'https://www.boe.es/buscar/act.php?id=BOE-A-2015-10565',estado:'VALIDADA'})),aula4_marcada:[]};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const originalFetch=globalThis.fetch;
let beforeCloseCAS=null;
globalThis.fetch=async (input,init={})=>{
 const u=new URL(input),p=u.searchParams;
 assert.equal(u.host,'mock.invalid','Nunca acceder a servicios reales');
 if(u.pathname==='/auth/v1/user')return json({id:init.headers.Authorization.slice(7),email:'qa@example.invalid'});
 const name=u.pathname.split('/').pop();
 if(name==='aula4_autorizacion')return json([{estado:p.get('user_id')==='eq.qa-usuario'?'ACTIVA':'SUSPENDIDA'}]);
 if(name==='aula4_consumir_limite')return json([{permitido:true,reintentar_en:0}]);
 const rows=tables[name];assert.ok(rows,name);
 const matches=(row,key)=>{const v=p.get(key);if(!v)return true;if(v.startsWith('eq.'))return String(row[key])===v.slice(3);if(v.startsWith('in.'))return v.slice(4,-1).split(',').map(x=>x.replaceAll('"','')).includes(String(row[key]));return true};
 if(name==='aula4_test_sesion'&&init.method==='PATCH'&&JSON.parse(init.body||'{}').estado==='FINALIZADA'&&beforeCloseCAS){
    const cb=beforeCloseCAS;beforeCloseCAS=null;cb(rows.find(r=>matches(r,'id')));
 }
 const filtered=rows.filter(row=>['id','user_id','sesion_id','estado','pregunta_uid','ultimo_resultado','resultado','actualizada_en','version'].every(k=>matches(row,k)));
 if(init.method==='GET'){const off=Number(p.get('offset')||0);const result=filtered.slice(off,off+Number(p.get('limit')||1000));
   if(name==='aula4_test_sesion'&&p.get('select')?.startsWith('id,modo,'))return json(result.map(row=>Object.fromEntries(p.get('select').split(',').map(k=>[k,row[k]]))));
   return json(result)}
 const body=JSON.parse(init.body||'{}');
 if(init.method==='PATCH'){filtered.forEach(r=>Object.assign(r,body));return json(filtered)}
 if(init.method==='POST') {const out=[];for(const row of Array.isArray(body)?body:[body]){
  const keys=name==='aula4_test_intento'?['sesion_id','pregunta_uid']:name==='aula4_progreso_pregunta'?['user_id','pregunta_uid']:[];
  const old=keys.length&&rows.find(r=>keys.every(k=>r[k]===row[k]));
  if(old){if(!init.headers.Prefer?.includes('ignore-duplicates'))Object.assign(old,row);out.push(old)}else {const record={id:name+'-'+rows.length,...row};rows.push(record);out.push(record)}
 }return json(out,201)}
 throw Error('Método no esperado '+init.method);
};
// Harness DOM mínimo: ejecuta el script activo de la página y el backend actual
// por sus rutas reales. No usa un navegador porque no hay binario Chromium instalado.
const html=await fs.readFile(resolve(root,'../../web/aulas/tag/simulacros/index.html'),'utf8');
assert.match(html,/src="\.\/simulacros-ux20261223\.js\?v=reservas-20261230"/);
assert.match(html,/value="50" checked/);
const storage=new Map();
function makeDOM(){
 const nodes=new Map();
 class Element {
  constructor(tag='div',id=''){this.tagName=tag.toUpperCase();this.id=id;this.hidden=false;this.textContent='';this.className='';this.children=[];this.attributes={};this.style={};this.dataset={};this.disabled=false;this.listeners={};this.classList={toggle:()=>{}}}
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=items}
  setAttribute(k,v){this.attributes[k]=v}
  addEventListener(k,f){(this.listeners[k]??=[]).push(f)}
  click(){for(const f of this.listeners.click||[])f({target:this})}
  focus(){}
  closest(){return this}
 }
 for(const m of html.matchAll(/id="([^"]+)"/g))nodes.set(m[1],new Element('div',m[1]));
 nodes.get('empezar').disabled=true;
 nodes.get('examen').hidden=true;nodes.get('resultados').hidden=true;nodes.get('retomarBox').hidden=true;
 const radios=[20,40,50].map(n=>Object.assign(new Element('input'),{value:String(n),checked:n===50}));
 const revs=['todas','fallos','blancos','aciertos'].map(x=>Object.assign(new Element('button'),{dataset:{revision:x}}));
 const document={documentElement:{dataset:{base:'/aulas/tag'}},getElementById:id=>{const el=nodes.get(id);assert.ok(el,'ID ausente: '+id);return el},createElement:t=>new Element(t),querySelector:s=>s==='[name=tamano]:checked'?radios.find(r=>r.checked):null,querySelectorAll:s=>{
 if(s==='[name=tamano]')return radios;
 if(s==='[data-revision]')return revs;
 if(s.startsWith('#opciones button'))return [...nodes.get('opciones').children,...nodes.get('navegacion').children,...['anterior','siguiente','blanco'].map(x=>nodes.get(x))];return [];
 }};
 const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
 let requestCount=0;
 const mockBrowserFetch=async (path,init={})=>{
  requestCount++;
  const u=new URL(path,'https://qa.invalid');
  const req=new Request(u.href,{method:init.method||'GET',headers:{...init.headers,Authorization:'Bearer qa-usuario'},body:(init.method||'GET')==='GET'?undefined:init.body});
  return onRequest({request:req,env:{AULA4_ENABLED:'1',SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake'}});
 };
 const context=vm.createContext({document,window:{scrollTo(){}},localStorage,fetch:mockBrowserFetch,URL,Intl,Date,Map,Set,Number,Array,Object,String,Math,Promise,Error,console,confirm:()=>true,setInterval:()=>1,clearInterval:()=>{}});
 vm.runInContext(src,context);
 return {nodes,radios,requestCount:()=>requestCount}
}
async function waitFor(p,msg){for(let i=0;i<200;i++){if(p())return;await new Promise(r=>setTimeout(r,5))}throw Error(msg)}
try{
 let dom=makeDOM();
 let $=id=>dom.nodes.get(id);
 await waitFor(()=>!$('empezar').disabled,'No autorizado: '+$('estadoAcceso').textContent);
 assert.equal(dom.radios.find(r=>r.checked).value,'50');
 assert.equal($('resumenTiempo').textContent,'60 minutos');
 assert.match($('resumenBaremo').textContent,/25 de 50/);
 function select(n){dom.radios.forEach(r=>r.checked=Number(r.value)===n);for(const cb of dom.radios.find(r=>r.checked).listeners.change||[])cb()}
 async function start(n=50){
  select(n);$('empezar').click();await waitFor(()=>$('examen').hidden===false,'No inició: '+$('estadoAcceso').textContent);
  assert.equal($('posicion').textContent,'Pregunta 1 de '+n);const s=tables.aula4_test_sesion.at(-1);assert.equal(s.preguntas_uid.length,n);
  assert.equal((Date.parse(s.expira_en)-Date.parse(s.creada_en))/60000,n===50?60:n);
  return s
 }
 async function answer(a,f){for(let i=0;i<a+f;i++){const opt=$('opciones').children[i<a?0:1];opt.click();await waitFor(()=>$('estadoGuardado').textContent==='Respuesta guardada.'&&!$('siguiente').disabled,'No guardó: '+$('estadoGuardado').textContent);if(i+1<a+f)$('siguiente').click()}}
 async function finish(expected,status){$('finalizar').click();await waitFor(()=>$('resultados').hidden===false,'No finalizó: '+$('estadoGuardado').textContent);assert.equal($('notaTAG').textContent,expected);assert.match($('estadoTAG').textContent,status);console.log(expected,$('estadoTAG').textContent)}
 const s=await start();await answer(25,0);await finish('25 / 50 puntos',/^APROBADO/);
 const progress=structuredClone(tables.aula4_progreso_pregunta);const intentos=tables.aula4_test_intento.length;
 storage.set('oporadar.aula4.f3.v1.sesion.qa-usuario',s.id);
 dom=makeDOM();await waitFor(()=>!$('retomarBox').hidden,'No pudo recuperar ref');$('retomar').click();await waitFor(()=>$('resultados').hidden===false,'No se recuperó resultado');
 assert.equal($('notaTAG').textContent,'25 / 50 puntos');assert.match($('estadoTAG').textContent,/^APROBADO/);assert.deepEqual(tables.aula4_progreso_pregunta,progress);assert.equal(tables.aula4_test_intento.length,intentos);
 $('nuevo').click();await start();await answer(25,1);await finish('24,75 / 50 puntos',/^NO APROBADO/);
 $('nuevo').click();await start(20);await answer(1,1);await finish('0,75 / 20 puntos',/^Práctica parcial/);
 $('nuevo').click();await start(40);await answer(0,1);await finish('0 / 40 puntos',/Saldo antes del mínimo de 0: -0,25 puntos/);
 console.log('DOM: entrada, inicio, guardado, corrección por backend original, recuperación GET finalizada, 20/40, umbral y negativos, sin cambios de progreso al recuperar: OK');

 // In-memory test fixture: fix the server-generated draw ONLY in QA.
 // No API accepts a list of anuladas or a plan supplied by a student.
 for(const anuladas of [[],[1],[1,7,17,29,50]]){
  $('nuevo').click();select(50);$('reservasTAG').checked=true;$('reservasTAG').listeners.change[0]();
  assert.equal($('resumenCantidad').textContent,'50 + 5 reservas de práctica');
  $('empezar').click();await waitFor(()=>$('examen').hidden===false,'No abrió el entrenamiento');
  const st=tables.aula4_test_sesion.at(-1),uids=st.preguntas_uid;
  assert.equal(st.cantidad_solicitada,50);assert.equal(uids.length,55);assert.equal(new Set(uids).size,55);
  assert.equal((Date.parse(st.expira_en)-Date.parse(st.creada_en))/60000,60);
  assert.equal(st.modo_correccion,'EXAMEN');
  assert.ok(st.resumen.reservasTAG.anuladas.length<=5);
  st.resumen.reservasTAG.anuladas=anuladas.slice();
  assert.equal($('posicion').textContent,'Pregunta 1 de 50');
  assert.equal($('navegacion').children[50].textContent,'R1');
  const endpoint=(action='',method='GET',body={})=>onRequest({request:new Request('https://qa.invalid/aulas/tag/api/aula/test/'+st.id+action,{method,headers:{Authorization:'Bearer qa-usuario','Content-Type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)}),env:{AULA4_ENABLED:'1',SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake'}});
  let resp=await endpoint();let open=(await resp.json()).sesion;
  assert.equal(open.reservasPractica,true);assert.equal(open.total,50);
  assert.ok(!open.resumen&&!open.reservasTAG,'No se filtran anulaciones antes del cierre');
  assert.ok(open.preguntas.every(q=>!('respuesta' in q)&&!('letraCorrecta' in q)));
  assert.equal((await endpoint('/responder','POST',{preguntaId:uids[0],opcion:0})).status,405);
  const alternate=await onRequest({request:new Request('https://qa.invalid/aulas/tag/api/sesion/'+st.id+'/responder',{method:'POST',headers:{Authorization:'Bearer qa-usuario','Content-Type':'application/json'},body:JSON.stringify({preguntaId:uids[0],opcion:'A'})}),env:{AULA4_ENABLED:'1',SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake'}});
  assert.equal(alternate.status,405);
  const old=tables.aula4_test_intento.length;const progressBefore=structuredClone(tables.aula4_progreso_pregunta);
  const guardado=await endpoint('/guardar','POST',{preguntaId:uids[0],opcion:9});
  assert.equal(guardado.status,400);
  const scored=Array.from({length:50},(_,i)=>i).filter(i=>!anuladas.includes(i+1)).concat(Array.from({length:anuladas.length},(_,i)=>i+50));
  const nonScored=Array.from({length:55},(_,i)=>i).filter(i=>!scored.includes(i));
  // 25 aciertos, 1 fallo, 24 blancas => 24,75. Las anuladas
  // y reservas sobrantes se responden CORRECTAMENTE, pero no puntúan.
  // El último acierto/fallo de reemplazo confirma el uso por orden.
  // With one cancellation the first reserve is wrong; for five,
  // reserve 1 is wrong, reserve 2 blank, and reserves 3–5 correct.
  const excludedRight=new Set(anuladas.length===1?[50]:anuladas.length===5?[50,51]:[]);
  const right=new Set(scored.filter(i=>!excludedRight.has(i)).slice(-25));
  const wrong=anuladas.length?50:scored.find(i=>!right.has(i));
  for(let i=0;i<55;i++){
   const o=nonScored.includes(i)||right.has(i)?0:i===wrong?1:null;
   if(o===null)continue;
   const res=await endpoint('/guardar','POST',{preguntaId:uids[i],opcion:o,anuladas:[2,3],reservasTAG:{anuladas:[50]}});
   assert.equal(res.status,200,await res.text().catch(()=>'')); 
  }
  assert.deepEqual(st.resumen.reservasTAG.anuladas,anuladas);
  // Expiry finalization must use only stored answers; malicious body ignored.
  if(anuladas.length===5){
   st.expira_en=new Date(Date.now()-1000).toISOString();
   const late=await endpoint('/guardar','POST',{preguntaId:uids[51],opcion:0});
   assert.equal(late.status,409);
   assert.equal((await late.json()).error.code,'TIEMPO_AGOTADO');
  }
  const [closed,parallel]=await Promise.all([
    endpoint('/finalizar','POST',{respuestas:Object.fromEntries(uids.map(id=>[id,0])),anuladas:[2]}),
    endpoint('/finalizar','POST',{anuladas:[4]})
  ]);
  assert.equal(parallel.status,200);
  const paralelo=await parallel.json();
  assert.equal(closed.status,200);
  const out=await closed.json(),res=out.resultado;
  assert.equal(out.progresoPreguntas,false);assert.equal(paralelo.progresoPreguntas,false);
  assert.deepEqual(paralelo.resultado,res);
  assert.deepEqual(tables.aula4_progreso_pregunta,progressBefore,'El modo didáctico no escribe el progreso por pregunta ni duplica rachas');
  assert.equal(res.total,50);assert.equal(res.preguntas.length,50);
  if(anuladas.length)assert.equal(res.preguntas.find(q=>q.posicionSimulacro===51).resultado,'ERROR');
  if(anuladas.length===5){
   assert.equal(res.preguntas.find(q=>q.posicionSimulacro===52).resultado,'BLANCO');
   assert.equal(res.preguntas.find(q=>q.posicionSimulacro===53).resultado,'ACIERTO');
  }
  assert.equal(res.aciertos,25);assert.equal(res.fallos,1);assert.equal(res.blancos,24);
  assert.equal(res.puntosTAG,24.75);assert.equal(res.aptoTAG,false);
  assert.deepEqual(res.reservasTAG.anuladas,anuladas);
  assert.deepEqual(res.reservasTAG.sustituciones,anuladas.map((ordinaria,i)=>({ordinaria,reserva:51+i})));
  assert.deepEqual(res.reservasTAG.reservasNoUtilizadas,Array.from({length:5-anuladas.length},(_,i)=>51+anuladas.length+i));
  assert.deepEqual(res.preguntas.map(q=>q.posicionSimulacro),scored.map(i=>i+1));
  assert.equal(tables.aula4_test_intento.length-old,0,'No se escriben intentos en tablas comunes');
  assert.equal(st.resumen.intentosTAG.length,50);
  assert.deepEqual(st.resumen.intentosTAG.map(x=>x.pregunta_uid),scored.map(i=>uids[i]));
  assert.ok(st.resumen.intentosTAG.every(x=>Object.keys(x).sort().join(',')==='pregunta_uid,respuesta,resultado'));
  assert.ok(!JSON.stringify(out).includes('intentosTAG'),'Nunca se expone el snapshot privado bruto');
  assert.ok(nonScored.every(i=>!st.resumen.intentosTAG.some(t=>t.pregunta_uid===uids[i])));
  const before=structuredClone(tables.aula4_progreso_pregunta);
  const afterGet=(await (await endpoint()).json()).sesion;
  assert.equal(afterGet.preguntas.length,50);assert.equal(afterGet.total,50);assert.ok(!JSON.stringify(afterGet).includes('intentosTAG'));assert.deepEqual(afterGet.borrador,{});assert.deepEqual(afterGet.reservasTAG,res.reservasTAG);
  const again=(await (await endpoint('/finalizar','POST')).json()).resultado;
  assert.deepEqual(again.reservasTAG,res.reservasTAG);
  assert.deepEqual(tables.aula4_progreso_pregunta,before);
  assert.equal(tables.aula4_test_intento.length-old,0,'No se escriben intentos en tablas comunes');
  // Reopen via the real DOM harness and verify display, not just endpoint.
  storage.set('oporadar.aula4.f3.v1.sesion.qa-usuario',st.id);
  dom=makeDOM();await waitFor(()=>!$('retomarBox').hidden,'No pudo recuperar ref de reservas');
  $('retomar').click();await waitFor(()=>$('resultados').hidden===false,'No se recuperó examen con reservas');
  assert.equal($('notaTAG').textContent,'24,75 / 50 puntos');
  assert.match($('detalleReservasTAG').textContent,/Simulación didáctica/);
  assert.match($('detalleReservasTAG').textContent,new RegExp((5-anuladas.length)+' reservas no puntuaron'));
  if(anuladas.length)assert.match($('detalleReservasTAG').textContent,/Pregunta 1 anulada → reserva 1 puntuable/);
  else assert.match($('detalleReservasTAG').textContent,/ninguna pregunta anulada/);
  console.log('Reservas:',anuladas.length,'anulaciones, 25 aciertos, 1 error, 24 blancas; solo 50 registros en snapshot privado, sin filtración, cierres paralelos, progreso por pregunta intacto, GET/POST repetidos y UI, OK');
 }

 // Server result threshold when the 25th acierto comes from reserve 5.
 const req=(path,body)=>onRequest({request:new Request('https://qa.invalid/aulas/tag/api'+path,{method:'POST',headers:{Authorization:'Bearer qa-usuario','Content-Type':'application/json'},body:JSON.stringify(body)}),env:{AULA4_ENABLED:'1',SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake'}});
 assert.equal((await req('/aula/test',{modo:'simulacro',cantidad:20,reservasPractica:true})).status,400);
 assert.equal((await req('/aula/test',{modo:'test_tema',cantidad:50,reservasPractica:true})).status,400);
 assert.equal((await req('/sesion',{modo:'simulacro',cantidad:50,reservasPractica:true})).status,400);
 const started=await req('/aula/test',{modo:'simulacro',cantidad:50,reservasPractica:true,modoCorreccion:'GUIADO',anuladas:[1],reservasTAG:{anuladas:[99]}});
 assert.equal(started.status,200);
 const z=tables.aula4_test_sesion.at(-1),ord=z.preguntas_uid;
 assert.equal(z.modo_correccion,'EXAMEN');
 z.resumen.reservasTAG.anuladas=[1,2,3,4,5]; // QA fixture only
 for(const i of [...Array.from({length:20},(_,i)=>i+5),50,51,52,53,54])assert.equal((await req('/aula/test/'+z.id+'/guardar',{preguntaId:ord[i],opcion:0})).status,200);
 const score=(await (await req('/aula/test/'+z.id+'/finalizar',{})).json()).resultado;
 assert.equal(score.puntosTAG,25);assert.equal(score.aptoTAG,true);
 assert.equal(score.total,50);
 const orig=structuredClone(z.resumen);
 z.resumen.intentosTAG[0].pregunta_uid=z.resumen.intentosTAG[1].pregunta_uid;
 assert.equal((await req('/aula/test/'+z.id+'/finalizar',{})).status,503);
 z.resumen=structuredClone(orig);z.resumen.aciertos=24;
 assert.equal((await req('/aula/test/'+z.id+'/finalizar',{})).status,503);
 z.resumen=orig;
 assert.equal((await req('/aula/test/'+z.id+'/finalizar',{})).status,200);
 assert.equal(tables.aula4_test_intento.filter(r=>r.sesion_id===z.id).length,0);
 console.log('Validación estricta: UID duplicado y contadores incoherentes rechazados, snapshot restaurado recuperable, OK');
 console.log('Umbral exacto 25 puntos con 5 reservas; modos no válidos rechazados, OK');
 // A saved answer races the first close. The losing stale snapshot must
 // never be persisted; next attempt uses exactly the newly saved answer.
 await req('/aula/test',{modo:'simulacro',cantidad:50,reservasPractica:true});
 const race=tables.aula4_test_sesion.at(-1),ids=race.preguntas_uid;
 race.resumen.reservasTAG.anuladas=[];
 for(let i=0;i<25;i++)assert.equal((await req('/aula/test/'+race.id+'/guardar',{preguntaId:ids[i],opcion:0})).status,200);
 beforeCloseCAS=row=>{assert.equal(row.id,race.id);row.version++;row.borrador[ids[25]]=1};
 const lost=await req('/aula/test/'+race.id+'/finalizar',{});
 assert.equal(lost.status,409);assert.equal(race.estado,'EN_CURSO');assert.ok(!race.resumen.intentosTAG);
 const winner=(await (await req('/aula/test/'+race.id+'/finalizar',{})).json()).resultado;
 assert.equal(winner.puntosTAG,24.75);assert.equal(winner.fallos,1);assert.equal(winner.aciertos,25);
 const history=await onRequest({request:new Request('https://qa.invalid/aulas/tag/api/aula/progreso',{headers:{Authorization:'Bearer qa-usuario'}}),env:{AULA4_ENABLED:'1',SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake'}});
 assert.equal(history.status,200);const hist=(await history.json()).progreso.sesiones;
 assert.equal(hist.find(h=>h.id===race.id).reservasPractica,true);
 assert.equal(hist.find(h=>h.id===race.id).cantidad,50);assert.equal(hist.find(h=>h.id===race.id).puntosTAG,24.75);
 assert.ok(!JSON.stringify(hist).includes('intentosTAG'));
 console.log('CAS con borrador actualizado concurrentemente: pierde el snapshot obsoleto; ganador persistido correcto y etiqueta del historial sin snapshot privado, OK');
 const errorsSrc=await fs.readFile(resolve(root,'../../web/aulas/tag/mis-errores/detalle-pedagogico-ux20261223.js'),'utf8');
 assert.equal(errorsSrc,await fs.readFile(resolve(root,'../../web/aulas/tag/mis-errores/detalle-pedagogico-v1.js'),'utf8'));
 const mockNodes=new Map();
 const normal={modo:'simulacro',cantidad:50,aciertos:30,errores:10,blancos:10,finalizadoAt:'2026-12-29'};
 const reserva={modo:'simulacro',cantidad:50,aciertos:25,errores:1,blancos:24,puntosTAG:24.75,reservasPractica:true,finalizadoAt:'2026-12-30'};
 const ctx=vm.createContext({state:{progreso:{sesiones:[normal,reserva],aciertos:30}},$:id=>{if(!mockNodes.has(id))mockNodes.set(id,{});return mockNodes.get(id)},formatModo:x=>x,formatFecha:x=>x,escapeHtml:x=>String(x),Intl,Number,Math});
 vm.runInContext(errorsSrc.slice(errorsSrc.indexOf('function renderStats(model)'),errorsSrc.indexOf('function fillTemaFilter(model)'))+';renderStats({pendientes:[],superados:[]});'+errorsSrc.slice(errorsSrc.indexOf('function renderHistorial(model)'),errorsSrc.indexOf('function render()'))+';renderHistorial({});',ctx);
 assert.equal(mockNodes.get('stat-intentos').textContent,'50');assert.equal(mockNodes.get('stat-acierto').textContent,'60%');
 assert.match(mockNodes.get('historial').innerHTML,/Reservas \(práctica didáctica\)/);
 assert.match(mockNodes.get('historial').innerHTML,/24,75 \/ 50 puntos/);
 assert.match(mockNodes.get('historial').innerHTML,/60%/);
 console.log('Historial visible: práctica didáctica en puntos, sesión normal conserva su porcentaje, estadísticas de errores excluyen entrenamiento, OK');


}finally{globalThis.fetch=originalFetch}

