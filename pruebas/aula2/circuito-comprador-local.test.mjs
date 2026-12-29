import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequest } from '../../functions/aulas/subalterno/api/[[path]].js';
const mod=process.env.AULA2_PGLITE_MODULE;
test('circuito comprador integral: API real del repo, SQL propuesta real en PGlite, Auth/Storage sintéticos, seis fichas, persistencia y revocación',{skip:!mod},async t=>{
 const {PGlite}=await import(mod);const db=new PGlite(); t.after(()=>db.close());
 const A='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',C='cccccccc-cccc-4ccc-cccc-cccccccccccc';
 const users={'admin-token':{id:A,email:'admin@example.invalid'},'buyer-device1':{id:B,email:'buyer@example.invalid'},'buyer-device2':{id:B,email:'buyer@example.invalid'},'other-token':{id:C,email:'other@example.invalid'}};
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema storage;create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
 create table public.aula2_administrador(user_id uuid primary key);
 create table public.aula2_autorizacion(user_id uuid primary key,estado text check(estado in ('ACTIVA','SUSPENDIDA','PENDIENTE')),origen text,updated_at timestamptz);
 create table public.aula2_solicitud_acceso(id uuid primary key default gen_random_uuid(),user_id uuid unique,pedido_normalizado text unique,pedido_amazon text,email text,estado text check(estado in ('PENDIENTE','AUTORIZADA','RECHAZADA')),creado_en timestamptz default now(),revisado_por uuid,revisado_en timestamptz,actualizado_en timestamptz,nota_admin text,justificante_nombre text,justificante_ruta text,justificante_tipo text);
 insert into public.aula2_administrador values ('${A}');
 insert into public.aula2_autorizacion values ('${A}','ACTIVA','MANUAL',now());`);
 await db.exec(readFileSync(new URL('../../supabase/revision/20261222_aula2_guardas_justificantes_admin_PROPUESTA.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../../supabase/revision/20261224_aula2_limites_uso_PROPUESTA.sql',import.meta.url),'utf8'));
 const banco=Array.from({length:1150},(_,i)=>({id:'Q'+i,ref:i,tema_id:1+(i%10),tema:'Tema sintético '+(1+i%10),pregunta:'Pregunta sintética '+i,a:'A',b:'B',c:'C',d:i%2?'D':'',correcta:'A',origen:'OFICIAL'}));
 const tables={aula2_banco_preguntas:banco,aula2_test_sesion:[],aula2_test_intento:[],aula2_progreso_pregunta:[],aula2_explicaciones_f1:[]};
 const files=new Map(),orig=globalThis.fetch;
 const json=(d,status=200)=>Response.json(d,{status});
 const env={SUPABASE_URL:'https://integral.synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'server-test-only',SUPABASE_ANON_KEY:'anon-test-only'};
 const qs=(u,k)=>u.searchParams.get(k)?.replace(/^eq\./,'')||'';
 globalThis.fetch=async (input,init={})=>{
    const u=new URL(String(input)),h=new Headers(init.headers||{}),method=init.method||'GET',name=u.pathname.split('/').pop();
    assert.equal(u.host,'integral.synthetic.invalid','No external traffic');
    if(u.pathname==='/auth/v1/user'){const x=users[h.get('Authorization')?.slice(7)];return x?json(x):json({},401);}
    assert.equal(h.get('Authorization'),'Bearer server-test-only');
    if(u.pathname.startsWith('/storage/v1/object/aula2-justificantes/')){
      const path=u.pathname.split('/aula2-justificantes/')[1];
      if(method==='GET')return files.has(path)?new Response(files.get(path)):json({statusCode:'404'},400);
      if(method==='POST'){
        const rows=(await db.query('select 1 from public.aula2_solicitud_acceso where justificante_ruta=$1',[path])).rows;
        assert.equal(rows.length,1);if(files.has(path))return json({},409);
        files.set(path,new Uint8Array(init.body));await db.query("insert into storage.objects values ('aula2-justificantes',$1)",[path]);return json({},201);
      }
    }
    const body=init.body?JSON.parse(init.body):{};
    if(u.pathname.startsWith('/rest/v1/rpc/')){
      if(name==='aula2_consumir_limite')return json((await db.query('select * from public.aula2_consumir_limite($1,$2,$3)',[body.p_clase,body.p_sujeto,body.p_coste])).rows);
      if(name==='aula2_admin_resolver_solicitud') await db.query('select public.aula2_admin_resolver_solicitud($1::uuid,$2::uuid,$3::text,$4::text)',[body.p_solicitud_id,body.p_admin_id,body.p_estado,body.p_nota]);
      else if(name==='aula2_admin_revocar_acceso') await db.query('select public.aula2_admin_revocar_acceso($1::uuid,$2::uuid)',[body.p_user_id,body.p_admin_id]);
      else assert.fail(name);
      return json(null);
    }
    if(['aula2_administrador','aula2_autorizacion','aula2_solicitud_acceso'].includes(name)){
      if(method==='GET'){
        const fields=['id','user_id','pedido_normalizado'].filter(k=>u.searchParams.has(k));
        const values=fields.map(k=>qs(u,k));
        const query='select * from public.'+name+(fields.length?' where '+fields.map((k,i)=>k+'=$'+(i+1)).join(' AND '):'');
        return json((await db.query(query,values)).rows);
      }
      if(name==='aula2_solicitud_acceso'&&method==='POST'){
        const keys=['user_id','pedido_normalizado','pedido_amazon','email','estado','actualizado_en','justificante_nombre','justificante_ruta','justificante_tipo'];
        try{return json((await db.query('insert into public.aula2_solicitud_acceso ('+keys.join(',')+') values ('+keys.map((_,i)=>'$'+(i+1)).join(',')+') returning *',keys.map(k=>body[k]))).rows,201);}
        catch(e){return json({code:e.code},409);}
      }
      assert.fail('Unexpected '+name+' '+method);
    }
    const list=n=>Array.from({length:n},(_,i)=>({id:String(i)}));
    if(name==='aula2_ficha5_contenido_preview')return json([{contenido:{explicaciones:list(175)}}]);
    if(name==='aula2_ficha6_contenido_preview')return json([{contenido:{fichas:list(220),tablas:list(32),comparaciones:list(16)}}]);
    const rows=tables[name];assert.ok(rows,name);
    const p=u.searchParams,matches=(row,k)=>{const v=p.get(k);return !v || (v.startsWith('eq.')?String(row[k])===v.slice(3):v.startsWith('in.')?v.slice(4,-1).split(',').map(x=>x.replaceAll('"','')).includes(String(row[k])):true);};
    let filtered=rows.filter(r=>['id','user_id','sesion_id','estado','pregunta_uid','ultimo_resultado','resultado'].every(k=>matches(r,k)));
    if(name==='aula2_test_intento'&&p.has('sesion.estado')) filtered=filtered.flatMap(row=>{const s=tables.aula2_test_sesion.find(s=>s.id===row.sesion_id&&s.user_id===row.user_id&&s.estado===qs(u,'sesion.estado'));return s?[{...row,sesion:{estado:s.estado}}]:[];});
    if(method==='GET'){const off=Number(p.get('offset')||0);return json(filtered.slice(off,off+Number(p.get('limit')||1000)));}
    if(method==='PATCH'){filtered.forEach(r=>Object.assign(r,body));return json(filtered);}
    if(method==='POST'){let out=[];for(const row of Array.isArray(body)?body:[body]){
      const keys=name==='aula2_test_intento'?['sesion_id','pregunta_uid']:name==='aula2_progreso_pregunta'?['user_id','pregunta_uid']:[];
      const old=keys.length && rows.find(x=>keys.every(k=>x[k]===row[k]));
      if(old){if(!h.get('Prefer')?.includes('ignore-duplicates'))Object.assign(old,row);out.push(old);}
      else{const record={id:name+'-'+rows.length,...row};rows.push(record);out.push(record);}
    }return json(out,201);}
    assert.fail('Unexpected '+method);
 };
 t.after(()=>globalThis.fetch=orig);
 const call=async(path,body,token='buyer-device1')=>{const r=await onRequest({env,request:new Request('https://qa.synthetic.invalid/aulas/subalterno/api'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)})});return {status:r.status,body:await r.json().catch(()=>({}))};};
 assert.equal((await call('/sesion')).body.autorizado,false);
 assert.equal((await call('/sesion')).body.usuario.email,'buyer@example.invalid');
 const routes=['/catalogo','/aula/progreso','/aula/errores','/aula/te-explicamos','/aula/normativa'];
 for(const r of routes)assert.equal((await call(r)).status,403,r);
 assert.equal((await call('/aula/test',{modo:'test',cantidad:10})).status,403);
 assert.equal((await call('/admin/resumen')).status,403);
 const proof=Buffer.alloc(70);Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).copy(proof);
 const pedido='123-1234567-1234567';
 const created=await call('/aula/solicitud',{email:'buyer@example.invalid',pedido_amazon:pedido,justificante_nombre:'prueba.png',justificante_datos:'data:image/png;base64,'+proof.toString('base64')});
 assert.equal(created.status,200);const id=created.body.solicitud.id;
 assert.equal((await call('/aula/solicitud')).body.solicitud.justificante_confirmado,true);
 assert.equal((await call('/admin/justificante/'+id,undefined,'buyer-device1')).status,403);
 // Admin actually downloads and approves via the same handler. SQL RPC in local DB.
 const download=await onRequest({env,request:new Request('https://qa.synthetic.invalid/aulas/subalterno/api/admin/justificante/'+id,{headers:{Authorization:'Bearer admin-token'}})});
 assert.equal(download.status,200);assert.equal(download.headers.get('Content-Type'),'image/png');assert.equal(download.headers.get('Cache-Control'),'no-store');
 assert.equal((await call('/admin/solicitudes/'+id+'/autorizar',{},'admin-token')).status,200);
 assert.equal((await call('/sesion')).body.autorizado,true);
 assert.equal((await call('/catalogo')).body.total,1150);
 // F1: real session route, save and resume through separate token with same UUID.
 const f1=await call('/sesion',{modo:'test_tema',modoCorreccion:'EXAMEN',cantidad:10,temas:[1]});
 assert.equal(f1.status,200);const f1id=f1.body.sesion.id;
 assert.equal((await call('/sesion/activa',undefined,'buyer-device2')).body.sesion.id,f1id);
 // use existing common test handler to finish and register a deterministic wrong answer
 const pending=await call('/aula/test/'+f1id);const qs1=pending.body.sesion.preguntas;assert.equal(qs1.length,10);
 assert.equal((await call('/aula/test/'+f1id+'/finalizar',{respuestas:{[qs1[0].id]:1}},'buyer-device2')).status,200);
 const progress=await call('/aula/progreso',undefined,'buyer-device2');assert.equal(progress.status,200);assert.ok(progress.body.progreso.totales.preguntas_distintas>0);
 const f2=await call('/aula/test',{modo:'test',cantidad:10});assert.equal(f2.status,200);
 assert.equal((await call('/aula/test/'+f2.body.sesion.id+'/finalizar',{respuestas:{}},'buyer-device2')).status,200);
 const f3=await call('/aula/test',{modo:'simulacro',cantidad:20});assert.equal(f3.status,200);
 assert.equal((await call('/aula/test/'+f3.body.sesion.id+'/guardar',{preguntaId:f3.body.sesion.preguntas[0].id,opcion:0},'buyer-device2')).status,200);
 assert.equal((await call('/aula/test/'+f3.body.sesion.id+'/finalizar',{},'buyer-device2')).status,200);
 const errors=await call('/aula/errores',undefined,'buyer-device2');assert.ok(errors.body.errores.length>0);
 const f4=await call('/aula/test',{modo:'repaso_errores',modoCorreccion:'GUIADO',cantidad:1,ids:[errors.body.errores[0].id]});assert.equal(f4.status,200);
 assert.equal((await call('/aula/test/'+f4.body.sesion.id+'/responder',{idPregunta:f4.body.sesion.preguntas[0].id,opcion:'A'})).status,200);
 assert.equal((await call('/aula/test/'+f4.body.sesion.id+'/finalizar',{})).status,200);
 assert.equal((await call('/aula/te-explicamos')).body.contenido.explicaciones.length,175);
 assert.equal((await call('/aula/normativa')).body.contenido.fichas.length,220);
 assert.equal((await call('/aula/progreso',undefined,'other-token')).status,403);
 assert.equal((await call('/admin/autorizaciones/'+A+'/revocar',{},'admin-token')).status,409);
 assert.equal((await call('/admin/autorizaciones/'+B+'/revocar',{},'admin-token')).status,200);
 assert.equal((await call('/sesion',undefined,'buyer-device2')).body.autorizado,false);
 for(const r of [...routes,'/sesion/activa'])assert.equal((await call(r,undefined,'buyer-device2')).status,403,r);
 assert.equal((await call('/aula/progreso',{},'buyer-device2')).status,403);
 assert.equal((await call('/sesion',undefined,'admin-token')).body.autorizado,true);
 console.log('Circuito local aislado: solicitud/justificante, admin/SQL, F1–F6, sesión 2, persistencia y revocación confirmados.');
});
