import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {makeHandler} from '../../supabase/functions/aula2-notificaciones/handler.mjs';
const a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const s='cccccccc-cccc-4ccc-cccc-cccccccccccc';
const file=b+'/ffffffff-ffff-4fff-ffff-ffffffffffff.png';
const secret='b'.repeat(64);
test('worker exige secreto, rechaza destinatario arbitrario y oculta datos del admin',async()=>{
 const calls=[];const handler=makeHandler({secret,rpc:async (n,p)=>{calls.push([n,p]);return n.endsWith('reclamar')?[{evento_id:a,lease_id:b,tipo:'SOLICITUD',destinatario:'ignorar@ejemplo.invalid',pedido:'no exponer'}]:true;}});
 const req=(body,key=secret)=>new Request('https://example.invalid',{method:'POST',headers:{'x-aula2-worker-secret':key},body:JSON.stringify(body)});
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
 const claim=async(dest)=>makeHandler({secret,rpc:async()=>[{evento_id:a,lease_id:b,tipo:'APROBACION',destinatario:dest}]})(new Request('https://example.invalid',{method:'POST',headers:{'x-aula2-worker-secret':secret},body:'{"accion":"reclamar"}'}));
 assert.equal((await claim('a@ejemplo.invalid,b@ejemplo.invalid')).status,503);
 assert.deepEqual(await (await claim('buyer@example.invalid')).json(),{evento:{id:a,lease:b,tipo:'APROBACION',para:'buyer@example.invalid'}});
});
const code=readFileSync(new URL('../../operacion-aula2-privado/notificaciones/Code.gs',import.meta.url),'utf8');
test('Gmail simulado: dos avisos, acuse repetible sin repetir correo, bloqueo concurrente',()=>{
 let index=0,send=[],confirm=[],failedOnce=false,release=0; const events=[{id:a,lease:b,tipo:'SOLICITUD',para:'oporadarcadiz@gmail.com'},{id:b,lease:a,tipo:'APROBACION',para:'buyer@example.invalid'}];
 const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:()=>secret})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>release++})},
 MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>send.push(m)},UrlFetchApp:{fetch:(_url,{payload})=>{
 const d=JSON.parse(payload); if(d.accion==='reclamar')return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({evento:events[index++]??null})};
 confirm.push(d); if(!failedOnce){failedOnce=true;return {getResponseCode:()=>503};}return {getResponseCode:()=>200,getContentText:()=>'{"ok":true}'};
 }}});
 vm.runInContext(code,ctx);vm.runInContext('procesarAvisosAula2()',ctx);
 assert.equal(send.length,2);assert.equal(confirm.length,3); assert.equal(release,1);
 assert.equal(send[0].to,'oporadarcadiz@gmail.com');assert.match(send[0].body,/revision-solicitudes/);
 assert.equal(send[1].to,'buyer@example.invalid');assert.match(send[1].body,/seis fichas/);
});
test('Gmail simulado: fallo ambiguo no reenvía correo, marca INCIERTA',()=>{
 let sent=0,finish=[]; const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:()=>secret})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},MailApp:{getRemainingDailyQuota:()=>100,sendEmail:()=>{sent++;throw Error('timeout');}},UrlFetchApp:{fetch:(_url,{payload})=>{const d=JSON.parse(payload);if(d.accion==='reclamar')return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({evento:{id:a,lease:b,tipo:'SOLICITUD',para:'oporadarcadiz@gmail.com'}})};finish.push(d);return {getResponseCode:()=>200,getContentText:()=>'{"ok":true}'};}}});
 vm.runInContext(code,ctx);assert.throws(()=>vm.runInContext('procesarAvisosAula2()',ctx),/incierto/);assert.equal(sent,1);assert.equal(finish[0].estado,'INCIERTA');
});
const mod=process.env.AULA2_PGLITE_MODULE;
test('SQL real en PGlite: sin justificante, duplicados, abril anterior, autorización verificada y revocación',{skip:!mod},async t=>{
 const {PGlite}=await import(mod); const db=new PGlite(); t.after(()=>db.close());
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema storage;create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
 create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table public.aula2_administrador(user_id uuid primary key);
 create table public.aula2_autorizacion(user_id uuid primary key,estado text,origen text);
 create table public.aula2_solicitud_acceso(id uuid primary key,user_id uuid,email text,estado text,revisado_en timestamptz,justificante_ruta text);
 insert into auth.users values ('${b}','Buyer@Example.Invalid',now()),('${a}','admin@example.invalid',now());
 insert into public.aula2_administrador values ('${a}');
 insert into public.aula2_solicitud_acceso values ('${s}','${b}','buyer@example.invalid','PENDIENTE',null,'${file}');
 `);
 await db.exec(readFileSync(new URL('../../supabase/revision/20261222_aula2_notificaciones_PROPUESTA.sql',import.meta.url),'utf8'));
 const claim=async()=> (await db.query('select * from public.aula2_notificacion_reclamar()')).rows;
 const done=async (e,estado)=> (await db.query('select public.aula2_notificacion_finalizar($1,$2,$3) ok',[e.evento_id,e.lease_id,estado])).rows[0].ok;
 assert.deepEqual(await claim(),[]);
 await db.query("insert into storage.objects values ('aula2-justificantes',$1)",[file]);
 let [event]=await claim();assert.equal(event.tipo,'SOLICITUD');assert.equal(event.destinatario,null);
 assert.deepEqual(await claim(),[]);assert.equal(await done({...event,lease_id:a},'ENVIADA'),false);
 assert.equal(await done(event,'ENVIADA'),true);assert.equal(await done(event,'ENVIADA'),true);assert.deepEqual(await claim(),[]);
 await db.query("update public.aula2_solicitud_acceso set estado='AUTORIZADA',revisado_en=now() where id=$1",[s]);
 assert.deepEqual(await claim(),[]); // no autorización activa
 await db.query("insert into public.aula2_autorizacion values ($1,'ACTIVA','LIBRO_TEST')",[b]);
 const [approved]=await claim();assert.equal(approved.tipo,'APROBACION');assert.equal(approved.destinatario,'buyer@example.invalid');
 assert.equal(await done(approved,'ENVIADA'),true);assert.deepEqual(await claim(),[]);
 await db.query("update public.aula2_solicitud_acceso set revisado_en='2001-01-01' where id=$1",[s]);assert.deepEqual(await claim(),[]);
 await db.query("update public.aula2_solicitud_acceso set revisado_en=now() where id=$1",[s]);
 await db.query("update public.aula2_autorizacion set estado='SUSPENDIDA' where user_id=$1",[b]);assert.deepEqual(await claim(),[]);
 await db.query("update public.aula2_autorizacion set estado='ACTIVA' where user_id=$1",[b]);
 const [again]=await claim();assert.ok(again);
 await db.query("update public.aula2_notificacion_cola set iniciado_en=now()-interval '16 minutes' where id=$1",[again.evento_id]);assert.deepEqual(await claim(),[]);
 const statuses=(await db.query('select estado,count(*)::int cantidad from public.aula2_notificacion_cola group by estado order by estado')).rows;
 assert.deepEqual(statuses,[{estado:'ENVIADA',cantidad:2},{estado:'INCIERTA',cantidad:1}]);
 const privs=(await db.query("select has_function_privilege('anon','public.aula2_notificacion_reclamar()','execute') anon,has_function_privilege('authenticated','public.aula2_notificacion_finalizar(uuid,uuid,text)','execute') auth,has_function_privilege('service_role','public.aula2_notificacion_reclamar()','execute') svc,has_table_privilege('authenticated','public.aula2_notificacion_cola','select') tabla")).rows[0];
 assert.deepEqual(privs,{anon:false,auth:false,svc:true,tabla:false});
});
