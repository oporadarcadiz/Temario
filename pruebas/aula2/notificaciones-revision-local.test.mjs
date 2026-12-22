/** Ordenaciones de eventos y permisos en PGlite: una sesión local.
 * No acredita dos conexiones físicas simultáneas. Nunca usa Supabase. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const mod=process.env.AULA2_PGLITE_MODULE;
const sql=readFileSync(new URL('../../supabase/revision/20261222_aula2_notificaciones_PROPUESTA.sql',import.meta.url),'utf8');
const guard=readFileSync(new URL('../../supabase/revision/20261222_aula2_guardas_justificantes_admin_PROPUESTA.sql',import.meta.url),'utf8');
const rollback=readFileSync(new URL('../../supabase/revision/20261222_aula2_notificaciones_REVERSION_PROPUESTA.sql',import.meta.url),'utf8');
const admin='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const buyer='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const sol='cccccccc-cccc-4ccc-cccc-cccccccccccc';
const proof=buyer+'/ffffffff-ffff-4fff-ffff-ffffffffffff.png';
const customerMail='buyer@example.invalid';

test('Revisión SQL local: alcances, ordenamientos, acuses y reversión',{skip:!mod,timeout:60000},async t=>{
 const {PGlite}=await import(mod);const db=new PGlite(); t.after(()=>db.close());
 const w1=db,w2=db;
  await db.exec(`
    create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create table auth.users(id uuid primary key,email varchar,email_confirmed_at timestamptz);
    create schema storage;create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table auth.users enable row level security;alter table storage.objects enable row level security;
    create table public.aula2_administrador(user_id uuid primary key references auth.users(id) on delete cascade,creado_en timestamptz not null default now(),creado_por uuid references auth.users(id));
    create table public.aula2_autorizacion(user_id uuid primary key references auth.users(id) on delete cascade,estado text not null check(estado in ('ACTIVA','SUSPENDIDA','PENDIENTE')),origen text not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
    create table public.aula2_solicitud_acceso(id uuid primary key,user_id uuid not null unique references auth.users(id) on delete cascade,email text not null,pedido_amazon text not null,pedido_normalizado text not null unique,estado text not null check(estado in ('PENDIENTE','AUTORIZADA','RECHAZADA')),revisado_por uuid references auth.users(id),revisado_en timestamptz,creado_en timestamptz not null default now(),actualizado_en timestamptz not null default now(),justificante_nombre text,justificante_ruta text,justificante_tipo text,nota_admin text);
    alter table public.aula2_administrador enable row level security;alter table public.aula2_autorizacion enable row level security;alter table public.aula2_solicitud_acceso enable row level security;
    grant usage on schema public to anon,authenticated,service_role;
    grant select on public.aula2_solicitud_acceso to authenticated;
    alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
    insert into auth.users values ('${admin}','admin@example.invalid',now()),('${buyer}','Buyer@Example.Invalid',now());
    insert into public.aula2_administrador(user_id) values ('${admin}');
    insert into public.aula2_solicitud_acceso(id,user_id,email,pedido_amazon,pedido_normalizado,estado,creado_en) values ('${sol}','${buyer}','${customerMail}','123-1234567-1234567','12312345671234567','PENDIENTE',now()-interval '10 days');
  `);
  await db.exec(guard);
  const businessDefs=async()=> (await db.query("select proname,pg_get_functiondef(oid) def,proacl::text acl from pg_proc where proname in ('aula2_admin_resolver_solicitud','aula2_admin_revocar_acceso') order by proname")).rows;
  const original=await businessDefs();
  await db.exec(sql);assert.deepEqual(await businessDefs(),original);
  const q=(c,s,p=[])=>c.query(s,p);
  const claim=async(c=w1)=>(await q(c,'select * from public.aula2_notificacion_reclamar()')).rows;
  const finish=async(e,estado,c=w1)=>(await q(c,'select public.aula2_notificacion_finalizar($1,$2,$3) ok',[e.evento_id,e.lease_id,estado])).rows[0].ok;
  const resolve=(state,c=db)=>q(c,'select public.aula2_admin_resolver_solicitud($1,$2,$3,null)',[sol,admin,state]);
  const revoke=(c=db)=>q(c,'select public.aula2_admin_revocar_acceso($1,$2)',[buyer,admin]);
  const business=async()=> (await q(db,"select s.estado solicitud,a.estado acceso from public.aula2_solicitud_acceso s left join public.aula2_autorizacion a using (user_id) where s.id=$1",[sol])).rows[0];
  const clean=async()=>{await q(db,'delete from public.aula2_notificacion_cola');await q(db,"update public.aula2_solicitud_acceso set estado='PENDIENTE',revisado_en=null,justificante_ruta=$1,email=$2 where id=$3",[proof,customerMail,sol]);await q(db,'delete from public.aula2_autorizacion where user_id=$1',[buyer]);await q(db,"update auth.users set email=$1,email_confirmed_at=now() where id=$2",[customerMail,buyer]);};
  await t.test('RLS y ACL efectivos incluso con grants por defecto',async()=>{
   const r=(await q(db,`select
    has_function_privilege('anon','public.aula2_notificacion_reclamar()','execute') a,
    has_function_privilege('authenticated','public.aula2_notificacion_finalizar(uuid,uuid,text)','execute') b,
    has_function_privilege('service_role','public.aula2_notificacion_reclamar()','execute') c,
    has_function_privilege('service_role','public.aula2_notificacion_finalizar(uuid,uuid,text)','execute') d,
    has_table_privilege('anon','public.aula2_notificacion_cola','select,insert,update,delete') e,
    has_table_privilege('authenticated','public.aula2_notificacion_cola','select,insert,update,delete') f,
    has_table_privilege('service_role','public.aula2_notificacion_cola','select,insert,update,delete') g,
    (select bool_and(relrowsecurity) from pg_class where oid in ('public.aula2_notificacion_cola'::regclass,'public.aula2_notificacion_config'::regclass)) rls,
    (select count(*)::int from pg_policies where schemaname='public' and tablename in ('aula2_notificacion_cola','aula2_notificacion_config')) policies`)).rows[0];
   assert.deepEqual(r,{a:false,b:false,c:true,d:true,e:false,f:false,g:false,rls:true,policies:0});
   for(const role of ['anon','authenticated']){
    await q(w1,'set role '+role);
    try{await assert.rejects(claim(w1),/permission denied/);await assert.rejects(q(w1,'select * from public.aula2_notificacion_cola'),/permission denied/);}
    finally{await q(w1,'reset role');}
   }
   await q(w1,'set role service_role');
   try{assert.deepEqual(await claim(w1),[]);await assert.rejects(q(w1,'select * from public.aula2_notificacion_cola'),/permission denied/);}finally{await q(w1,'reset role');}
  });
  await t.test('pendientes anteriores: sin prueba, ruta ajena, prueba completa y no duplicados',async()=>{
   assert.deepEqual(await claim(),[]);
   await q(db,'update public.aula2_solicitud_acceso set justificante_ruta=$1 where id=$2',[proof,sol]);assert.deepEqual(await claim(),[]);
   await q(db,"insert into storage.objects(bucket_id,name) values('aula2-justificantes',$1)",[proof]);
   const foreign=admin+'/ffffffff-ffff-4fff-ffff-ffffffffffff.png';await q(db,"insert into storage.objects(bucket_id,name) values('aula2-justificantes',$1)",[foreign]);
   await q(db,'update public.aula2_solicitud_acceso set justificante_ruta=$1 where id=$2',[foreign,sol]);assert.deepEqual(await claim(),[]);
   await q(db,'update public.aula2_solicitud_acceso set justificante_ruta=$1 where id=$2',[proof,sol]);
   const [event]=await claim();assert.equal(event.tipo,'SOLICITUD');assert.equal(event.destinatario,null);
   assert.equal(await finish(event,'ENVIADA'),true);assert.deepEqual(await claim(),[]);assert.deepEqual(await business(),{solicitud:'PENDIENTE',acceso:null});
  });
  await t.test('orden serial de dos reclamos: un único evento; acuse doble idempotente',async()=>{
   await clean();
   const both=[await claim(w1),await claim(w2)];const events=both.flat();assert.equal(events.length,1);
   const e=events[0];assert.equal(await finish({...e,lease_id:admin},'ENVIADA'),false);
   assert.deepEqual(await (async()=>[await finish(e,'ENVIADA',w1),await finish(e,'ENVIADA',w2)])(),[true,true]);
   assert.equal(await finish(e,'INCIERTA'),false);assert.deepEqual(await claim(),[]);
  });
  await t.test('aprobación confirmada antes del reclamo: no sale aviso pendiente obsoleto',async()=>{
   await clean();await resolve('AUTORIZADA');
   const events=await claim(w1);assert.ok(events.every(e=>e.tipo==='APROBACION'));if(!events.length)events.push(...await claim());
   assert.equal(events.length,1);assert.equal(events[0].destinatario,customerMail);assert.deepEqual(await business(),{solicitud:'AUTORIZADA',acceso:'ACTIVA'});
   assert.equal(await finish(events[0],'ENVIADA'),true);
  });
  await t.test('aprobación antigua, correo no confirmado o cambiado: no se avisa',async()=>{
   await clean();await resolve('AUTORIZADA');
   await q(db,"update public.aula2_solicitud_acceso set revisado_en='2001-01-01' where id=$1",[sol]);assert.deepEqual(await claim(),[]);
   await q(db,'update public.aula2_solicitud_acceso set revisado_en=now() where id=$1',[sol]);await q(db,'update auth.users set email_confirmed_at=null where id=$1',[buyer]);assert.deepEqual(await claim(),[]);
   await q(db,"update auth.users set email_confirmed_at=now(),email='other@example.invalid' where id=$1",[buyer]);assert.deepEqual(await claim(),[]);
   await q(db,'update auth.users set email=$1 where id=$2',[customerMail,buyer]);assert.equal((await claim()).length,1);
  });
  await t.test('revocación confirmada antes del reclamo evita aviso de aprobación',async()=>{
   await clean();await resolve('AUTORIZADA');await revoke();
   assert.deepEqual(await claim(w1),[]);assert.deepEqual(await claim(),[]);assert.deepEqual(await business(),{solicitud:'RECHAZADA',acceso:'SUSPENDIDA'});
  });
  await t.test('revocación después de reclamar: el acuse nunca restablece derechos',async()=>{
   await clean();await resolve('AUTORIZADA');const [event]=await claim();assert.equal(event.tipo,'APROBACION');
   await revoke();assert.equal(await finish(event,'ENVIADA'),true);assert.deepEqual(await business(),{solicitud:'RECHAZADA',acceso:'SUSPENDIDA'});
   assert.deepEqual(await claim(),[]);
  });
  await t.test('envío incierto no se repite; lease expirada no se reasigna',async()=>{
   await clean();const [e]=await claim();assert.equal(await finish(e,'INCIERTA'),true);assert.equal(await finish(e,'INCIERTA'),true);assert.deepEqual(await claim(),[]);
   await clean();const [other]=await claim();await q(db,"update public.aula2_notificacion_cola set iniciado_en=now()-interval '16 minutes' where id=$1",[other.evento_id]);assert.deepEqual(await claim(),[]);
   assert.equal((await q(db,'select estado from public.aula2_notificacion_cola where id=$1',[other.evento_id])).rows[0].estado,'INCIERTA');
   assert.equal(await finish(other,'ENVIADA'),false);
  });
  await t.test('reversión deshabilita cola sin tocar derechos ni borrar evidencia',async()=>{
   const originalQueue=Number((await q(db,'select count(*) n from public.aula2_notificacion_cola')).rows[0].n);assert.ok(originalQueue>0);
   await db.exec(rollback);assert.deepEqual(await businessDefs(),original);
   assert.equal(Number((await q(db,'select count(*) n from public.aula2_notificacion_cola')).rows[0].n),originalQueue);
   await q(db,"update public.aula2_solicitud_acceso set estado='PENDIENTE',revisado_en=null,justificante_ruta=$1 where id=$2",[proof,sol]);
   await q(w1,'set role service_role');
   try{
    await assert.rejects(claim(w1),/permission denied/);
    await resolve('AUTORIZADA',w1);
   }finally{await q(w1,'reset role');}
   assert.deepEqual(await business(),{solicitud:'AUTORIZADA',acceso:'ACTIVA'});
   await q(w1,'set role service_role');
   try{await revoke(w1);}finally{await q(w1,'reset role');}
   assert.deepEqual(await business(),{solicitud:'RECHAZADA',acceso:'SUSPENDIDA'});
   assert.deepEqual(await businessDefs(),original);
  });
  await t.test('desinstalación total opcional: se niega con historial y funciona en cola vacía',async()=>{
   const opcional=rollback.split('-- Fase 2 OPCIONAL:')[1].split('\n').filter(line=>/^-- (begin;|do |  |end |drop |commit;)/.test(line)).map(line=>line.slice(3)).join('\n');
   assert.match(opcional,/drop table public.aula2_notificacion_cola/);
   await assert.rejects(db.exec(opcional),/COLA_NO_VACIA/); await db.exec('rollback;');
   assert.ok(Number((await q(db,'select count(*) n from public.aula2_notificacion_cola')).rows[0].n)>0);
   // Sólo se vacía la base ficticia para probar una desinstalación sin historial.
   await q(db,'delete from public.aula2_notificacion_cola');
   await db.exec(opcional);
   const absent=(await q(db,"select to_regclass('public.aula2_notificacion_cola') as cola,to_regclass('public.aula2_notificacion_config') as config,to_regprocedure('public.aula2_notificacion_reclamar()') as rpc")).rows[0];
   assert.deepEqual(absent,{cola:null,config:null,rpc:null});assert.deepEqual(await businessDefs(),original);
   assert.deepEqual(await business(),{solicitud:'RECHAZADA',acceso:'SUSPENDIDA'});
  });
});
