import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaDiaria} from '../../functions/lib/ruta-diaria.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const stamp=Date.parse('2027-01-01T10:00:00Z');
const counts={2:10,3:24,4:35};
const err=(status,code,message)=>Object.assign(new Error(message),{status,code});
function fixture(name){
 let clock=stamp,fail=false,delay=0;
 const source=new Map(),reads=new Map(),calls=[],writes=[],sessions=[],pending=[],pref=[],events=[];
 function raw(aula,origin){
   const key=aula+'|'+origin;
   if(!source.has(key)){
    const temas=Array.from({length:counts[aula]},(_,i)=>({id:i+1,nombre:'Tema '+aula+'/'+(i+1),numExplicaciones:1}));
    const explicaciones=temas.map(t=>({id:'sim-'+aula+'-'+t.id,tema:t.id,titulo:'Ficha '+origin+' '+t.id,estudio:{version:1,autocomprobacion:{pregunta:'Pregunta '+t.id,respuesta:'MODELO '+origin+' '+t.id}},contenidoCompleto:'texto completo no retenido',ilustracion:'imagen no retenida'}));
    source.set(key,{aula,version:1,nivel:aula===3?'C2':aula===4?'A1':'AP',temas,explicaciones});
   }
   return source.get(key);
 }
 async function call(aula=2,body,options={}){
   const origin=options.origin||('https://'+name+'.synthetic.invalid'),uid=options.uid||a,ctx={env:{SUPABASE_URL:origin}};
   const req=new Request('https://preview.synthetic.invalid/aulas/demo/api/aula/ruta-diaria',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{method:'GET'});
   const sb=async(ctx,method,table,{query='',body}={})=>{
     const p=new URLSearchParams(query),isCat=table.includes('catalogo_estudio')||table.includes('ficha5_contenido');
     calls.push({aula,uid,table,method,origin});
     if(isCat){const k=aula+'|'+origin;reads.set(k,(reads.get(k)||0)+1);if(delay)await new Promise(r=>setTimeout(r,delay));if(fail)throw err(502,'BACKEND_NO_DISPONIBLE','Fallo simulado');return [{contenido:raw(aula,origin)}];}
     const db=table==='opo_ruta_preferencias'?pref:table==='opo_ruta_eventos'?events:table.endsWith('_test_sesion')?sessions:pending;
     if(method==='GET'){assert.equal(p.get('user_id'),'eq.'+uid);return db.filter(x=>x.user_id===uid&&x.aula===aula);}
     if(method==='POST'){for(const x of [].concat(body)){assert.equal(x.user_id,uid);assert.equal(x.aula,aula);writes.push(x);db.push(x)}return [].concat(body);}
     throw Error('Unexpected');
   };
   return rutaDiaria({ctx,req,aula,sb,requireActiva:async()=>{calls.push({auth:uid,aula});if(options.allow===false)throw err(403,'NO_AUTORIZADO','No');return {userId:uid}},consumirLimite:async()=>{calls.push({rate:uid,aula});if(options.rate===false)throw err(429,'LIMITE_TEMPORAL','Limit')},ok:x=>x,err,now:()=>new Date(clock)});
 }
 return {call,raw,reads,calls,writes,sessions,pending,origin:'https://'+name+'.synthetic.invalid',advance:ms=>{clock+=ms},setFail:v=>{fail=v},setDelay:v=>{delay=v}};
}
test('cache caliente: autorización y cuota por solicitud y progreso propio siempre fresco',async()=>{
 const f=fixture('cache-warm');let plan=(await f.call()).plan;assert.equal(plan.fichaContrastada,false);assert.equal(plan.pending,0);assert.equal(f.reads.get('2|'+f.origin),1);
 f.pending.push({aula:2,user_id:a,pregunta_uid:'error-de-a'});f.sessions.push({aula:2,user_id:a,estado:'FINALIZADA',modo:'test_tema',temas:[1],finalizada_en:new Date(stamp).toISOString(),resumen:{aciertos:4,errores:0}});
 plan=(await f.call()).plan;assert.equal(plan.pending,1);assert.equal(plan.testDone,true);
 let other=(await f.call(2,undefined,{uid:b})).plan;assert.equal(other.pending,0);assert.equal(other.testDone,false);assert.equal(other.ficha.id,plan.ficha.id);assert.equal(f.reads.get('2|'+f.origin),1);
 let n=f.calls.length;await assert.rejects(f.call(2,undefined,{allow:false}),e=>e.status===403);assert.deepEqual(f.calls.slice(n),[{auth:a,aula:2}]);
 n=f.calls.length;await assert.rejects(f.call(2,undefined,{rate:false}),e=>e.status===429);assert.deepEqual(f.calls.slice(n),[{auth:a,aula:2},{rate:a,aula:2}]);
 assert.equal(f.reads.get('2|'+f.origin),1);
 const result=await f.call(2,{action:'ficha',ficha:plan.ficha.id,answer:'Mi respuesta no se registra'});
 assert.equal(result.selfAssessment,true);assert.match(result.model,/MODELO/);assert.ok(result.plan.fichaContrastada);assert.equal(f.reads.get('2|'+f.origin),1);
 assert.ok(!JSON.stringify(result.plan).includes('MODELO'));assert.ok(!JSON.stringify(result.plan).includes('imagen no retenida'));assert.ok(!JSON.stringify(f.writes).includes('Mi respuesta no se registra'));
});
test('separa tres aulas y URL de entorno, reutiliza solo el catálogo común',async()=>{
 const f=fixture('cache-separation'),other='https://other-environment.synthetic.invalid';
 for(const aula of [2,3,4]){
   const p=(await f.call(aula)).plan;assert.equal(p.topics,counts[aula]);assert.equal(p.ficha.id,'sim-'+aula+'-1');assert.equal(f.reads.get(aula+'|'+f.origin),1);
   await f.call(aula);assert.equal(f.reads.get(aula+'|'+f.origin),1);
   const p2=(await f.call(aula,undefined,{origin:other})).plan;assert.ok(p2.ficha.title.includes(other));assert.notEqual(p2.ficha.title,p.ficha.title);assert.equal(f.reads.get(aula+'|'+other),1);
 }
});
test('caduca exactamente a cinco minutos, invalida antes del fallo y no devuelve datos viejos',async()=>{
 const f=fixture('cache-ttl');let original=(await f.call()).plan;
 f.raw(2,f.origin).explicaciones[0].titulo='Título actualizado';
 f.advance(299999);let p=(await f.call()).plan;assert.equal(p.ficha.title,original.ficha.title,'Copia normalizada no conserva referencias al catálogo original');
 assert.equal(f.reads.get('2|'+f.origin),1);
 f.advance(1);f.setFail(true);await assert.rejects(f.call(),e=>e.status===502);assert.equal(f.reads.get('2|'+f.origin),2);
 await assert.rejects(f.call(),e=>e.status===502);assert.equal(f.reads.get('2|'+f.origin),3);
 f.setFail(false);p=(await f.call()).plan;assert.equal(p.ficha.title,'Título actualizado');assert.equal(f.reads.get('2|'+f.origin),4);
 f.advance(300000);const removed=f.raw(2,f.origin).explicaciones.pop();await assert.rejects(f.call(),e=>e.status===503);
 f.raw(2,f.origin).explicaciones.push(removed);assert.equal((await f.call()).plan.ficha.title,'Título actualizado');assert.equal(f.reads.get('2|'+f.origin),6);
});
test('peticiones simultáneas rápidas ahorran lectura sin compartir promesas I/O',async()=>{
 const f=fixture('cache-concurrent');f.setDelay(30);
 const results=await Promise.all([f.call(),f.call(2,undefined,{uid:b}),f.call()]);
 assert.ok(results.every(x=>x.plan.ficha.id===results[0].plan.ficha.id));assert.equal(f.reads.get('2|'+f.origin),1);
 assert.equal(f.calls.filter(x=>x.auth).length,3);assert.equal(f.calls.filter(x=>x.rate).length,3);
});
test('en concurrencia lenta hay espera acotada y no se mantiene un fallo cacheado',async()=>{
 const f=fixture('cache-slow');f.setDelay(140);
 const results=await Promise.all([f.call(),f.call(2,undefined,{uid:b})]);
 assert.ok(results.every(x=>x.plan.ficha.id==='sim-2-1'));assert.equal(f.reads.get('2|'+f.origin),2,'si la espera acaba, cada solicitud realiza su propia lectura');
 f.advance(300000);f.setDelay(20);f.setFail(true);
 const failed=await Promise.allSettled([f.call(),f.call(2,undefined,{uid:b})]);
 assert.ok(failed.every(x=>x.status==='rejected'&&x.reason.status===502));
 f.setFail(false);assert.equal((await f.call()).plan.ficha.id,'sim-2-1');
});
