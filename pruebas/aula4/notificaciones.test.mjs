import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {makeHandler} from '../../supabase/functions/aula4-notificaciones/handler.mjs';
const a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const s='cccccccc-cccc-4ccc-cccc-cccccccccccc';
const file=b+'/ffffffff-ffff-4fff-ffff-ffffffffffff.png';
const secret='b'.repeat(64);
test('worker exige secreto, rechaza destinatario arbitrario y oculta datos del admin',async()=>{
 const calls=[];const handler=makeHandler({secret,rpc:async (n,p)=>{calls.push([n,p]);return n.endsWith('reclamar')?[{evento_id:a,lease_id:b,tipo:'SOLICITUD',destinatario:'ignorar@ejemplo.invalid',pedido:'no exponer'}]:true;}});
 const req=(body,key=secret)=>new Request('https://example.invalid',{method:'POST',headers:{'x-aula4-worker-secret':key},body:JSON.stringify(body)});
 assert.equal((await handler(req({accion:'reclamar'},'incorrecto'))).status,401);
 assert.equal((await handler(req({accion:'reclamar',para:'otro@example.invalid'}))).status,400);
 assert.equal(calls.length,0);
 const r=await handler(req({accion:'reclamar'}));assert.deepEqual(await r.json(),{evento:{id:a,lease:b,tipo:'SOLICITUD',para:'oporadarcadiz@gmail.com'}});
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal((await handler(req({accion:'finalizar',id:a,lease:b,estado:'ENVIADA'}))).status,200);
 assert.equal((await handler(req({accion:'finalizar',id:a,lease:b,estado:'PENDIENTE'}))).status,400);
 assert.equal(calls.length,2);
});
test('worker no expone errores ni correo manipulable; comprador recibe solo destino confirmado',async()=>{
 const claim=async(dest)=>makeHandler({secret,rpc:async()=>[{evento_id:a,lease_id:b,tipo:'APROBACION',destinatario:dest}]})(new Request('https://example.invalid',{method:'POST',headers:{'x-aula4-worker-secret':secret},body:'{"accion":"reclamar"}'}));
 assert.equal((await claim('a@ejemplo.invalid,b@ejemplo.invalid')).status,503);
 assert.deepEqual(await (await claim('buyer@example.invalid')).json(),{evento:{id:a,lease:b,tipo:'APROBACION',para:'buyer@example.invalid'}});
});
const code=readFileSync(new URL('../../operacion-aula4-privado/notificaciones/Code.gs',import.meta.url),'utf8');
test('Gmail simulado: dos avisos, acuse repetible sin repetir correo, bloqueo concurrente',()=>{
 let index=0,send=[],confirm=[],failedOnce=false,release=0; const events=[{id:a,lease:b,tipo:'SOLICITUD',para:'oporadarcadiz@gmail.com'},{id:b,lease:a,tipo:'APROBACION',para:'buyer@example.invalid'}];
 const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:()=>secret})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>release++})},
 MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>send.push(m)},UrlFetchApp:{fetch:(_url,{payload})=>{
 const d=JSON.parse(payload); if(d.accion==='reclamar')return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({evento:events[index++]??null})};
 confirm.push(d); if(!failedOnce){failedOnce=true;return {getResponseCode:()=>503};}return {getResponseCode:()=>200,getContentText:()=>'{"ok":true}'};
 }}});
 vm.runInContext(code,ctx);vm.runInContext('procesarAvisosAula4()',ctx);
 assert.equal(send.length,2);assert.equal(confirm.length,3); assert.equal(release,1);
 assert.equal(send[0].to,'oporadarcadiz@gmail.com');assert.match(send[0].body,/revision-solicitudes/);
 assert.equal(send[1].to,'buyer@example.invalid');assert.match(send[1].body,/seis fichas/);
});
test('Gmail simulado: fallo ambiguo no reenvía correo, marca INCIERTA',()=>{
 let sent=0,finish=[]; const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:()=>secret})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},MailApp:{getRemainingDailyQuota:()=>100,sendEmail:()=>{sent++;throw Error('timeout');}},UrlFetchApp:{fetch:(_url,{payload})=>{const d=JSON.parse(payload);if(d.accion==='reclamar')return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({evento:{id:a,lease:b,tipo:'SOLICITUD',para:'oporadarcadiz@gmail.com'}})};finish.push(d);return {getResponseCode:()=>200,getContentText:()=>'{"ok":true}'};}}});
 vm.runInContext(code,ctx);assert.throws(()=>vm.runInContext('procesarAvisosAula4()',ctx),/incierto/);assert.equal(sent,1);assert.equal(finish[0].estado,'INCIERTA');
});
const mod=process.env.AULA4_PGLITE_MODULE;

