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
globalThis.fetch=async (input,init={})=>{
 const u=new URL(input),p=u.searchParams;
 assert.equal(u.host,'mock.invalid','Nunca acceder a servicios reales');
 if(u.pathname==='/auth/v1/user')return json({id:init.headers.Authorization.slice(7),email:'qa@example.invalid'});
 const name=u.pathname.split('/').pop();
 if(name==='aula4_autorizacion')return json([{estado:p.get('user_id')==='eq.qa-usuario'?'ACTIVA':'SUSPENDIDA'}]);
 if(name==='aula4_consumir_limite')return json([{permitido:true,reintentar_en:0}]);
 const rows=tables[name];assert.ok(rows,name);
 const matches=(row,key)=>{const v=p.get(key);if(!v)return true;if(v.startsWith('eq.'))return String(row[key])===v.slice(3);if(v.startsWith('in.'))return v.slice(4,-1).split(',').map(x=>x.replaceAll('"','')).includes(String(row[key]));return true};
 const filtered=rows.filter(row=>['id','user_id','sesion_id','estado','pregunta_uid','ultimo_resultado','resultado'].every(k=>matches(row,k)));
 if(init.method==='GET'){const off=Number(p.get('offset')||0);return json(filtered.slice(off,off+Number(p.get('limit')||1000)))}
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
}finally{globalThis.fetch=originalFetch}

