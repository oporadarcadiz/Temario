import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const api=readFileSync(new URL('../../functions/aulas/subalterno/api/[[path]].js',import.meta.url),'utf8');
const env={SUPABASE_URL:'https://synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'server-test-only',SUPABASE_ANON_KEY:'anon-test-only'};
const uid='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const req=(path,body,token='active',ip='')=>({env,request:new Request('https://qa.synthetic.invalid/aulas/subalterno/api'+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(ip?{'CF-Connecting-IP':ip}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})})});
const newApi=async()=>import('data:text/javascript;base64,'+Buffer.from(api+'\n// '+crypto.randomUUID()).toString('base64'));
const json=(d,status=200)=>Response.json(d,{status});
test('OTP aplica límite antes del proveedor, HMAC no revela correo/IP y 429 incluye Retry-After',async t=>{
  const {onRequest}=await newApi(),old=fetch;t.after(()=>globalThis.fetch=old);
  const calls=[];let mails=0,allow=true;
  globalThis.fetch=async (input,init)=>{const u=new URL(String(input)),b=JSON.parse(init.body);assert.equal(u.host,'synthetic.invalid');
    if(u.pathname.endsWith('/rpc/aula2_consumir_limite')){calls.push(b);assert.match(b.p_sujeto,/^[0-9a-f]{64}$/);assert.equal(b.p_coste,1);return json([{permitido:allow,reintentar_en:allow?0:123}]);}
    assert.equal(u.pathname,'/auth/v1/otp');assert.equal(b.email.toLowerCase(),'buyer@example.invalid');mails++;return json({});};
  let r=await onRequest(req('/auth/otp',{email:'Buyer@example.invalid'},null,'192.0.2.1'));
  assert.equal(r.status,200);assert.equal(mails,1);assert.deepEqual(calls.map(x=>x.p_clase),['otp_ip','otp_email']);
  const before=calls[1].p_sujeto;await onRequest(req('/auth/otp',{email:'buyer@example.invalid'},null,'192.0.2.1')).then(r=>assert.equal(r.status,200));
  assert.equal(calls[3].p_sujeto,before,'mismo correo normalizado');
  allow=false;let n=mails;r=await onRequest(req('/auth/otp',{email:'Buyer@example.invalid'},null,'192.0.2.1'));
  assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'123');assert.equal(mails,n);
});
test('Verificación abusiva se detiene antes de Auth y error de limitador no permite enviar códigos',async t=>{
  const {onRequest}=await newApi(),old=fetch;t.after(()=>globalThis.fetch=old);let authCalls=0,fail=false;
  globalThis.fetch=async(input,init)=>{let u=new URL(String(input));if(u.pathname.endsWith('/rpc/aula2_consumir_limite'))return fail?json({},503):json([{permitido:false,reintentar_en:60}]);authCalls++;return json({});};
  const r=await onRequest(req('/auth/verify-link',{token_hash:'ficticio'},null,'192.0.2.2'));assert.equal(r.status,429);assert.equal(authCalls,0);
  fail=true;const e=await onRequest(req('/auth/otp',{email:'fake@example.invalid'},null,'192.0.2.2'));assert.equal(e.status,503);assert.equal(authCalls,0);
});
test('La cuenta sin permiso no carga banco, no abre sesiones y no consume cuota de estudio',async t=>{
  const {onRequest}=await newApi(),old=fetch;t.after(()=>globalThis.fetch=old);let bank=0,rate=0;
  globalThis.fetch=async(input,init)=>{const u=new URL(String(input));if(u.pathname==='/auth/v1/user')return json({id:uid});if(u.pathname.endsWith('/aula2_autorizacion'))return json([{estado:'SUSPENDIDA'}]);if(u.pathname.includes('banco_preguntas'))bank++;if(u.pathname.includes('consumir_limite'))rate++;throw Error('ruta no esperada');};
  assert.equal((await onRequest(req('/catalogo',undefined,null))).status,401);
  assert.equal((await onRequest(req('/aula/test',{cantidad:10}))).status,403);
  assert.equal((await onRequest(req('/aula/progreso'))).status,403);
  assert.equal(bank,0);assert.equal(rate,0);
});
test('Cupo de preguntas agotado no abandona el test abierto; repaso solo permite errores propios',async t=>{
  const {onRequest}=await newApi(),old=fetch;t.after(()=>globalThis.fetch=old);
  const bank=Array.from({length:1150},(_,i)=>({id:'Q'+i,ref:i,tema_id:1,tema:'Tema 1',pregunta:'Sintética '+i,a:'A',b:'B',c:'C',correcta:'A',origen:'OFICIAL'}));
  let mutations=0,limitCalls=[];
  globalThis.fetch=async(input,init)=>{const u=new URL(String(input)),name=u.pathname.split('/').pop();
    if(u.pathname==='/auth/v1/user')return json({id:uid});
    if(name==='aula2_autorizacion')return json([{estado:'ACTIVA'}]);
    if(name==='aula2_banco_preguntas')return json(bank.slice(Number(u.searchParams.get('offset'))||0,(Number(u.searchParams.get('offset'))||0)+1000));
    if(name==='aula2_progreso_pregunta'){assert.equal(u.searchParams.get('user_id'),'eq.'+uid);return json([{pregunta_uid:'Q5'}]);}
    if(name==='aula2_consumir_limite'){const b=JSON.parse(init.body);limitCalls.push(b);return json([{permitido:b.p_clase!=='test_preguntas',reintentar_en:120}]);}
    if(init.method==='PATCH'||init.method==='POST')mutations++;
    throw Error('ruta no esperada '+name);
  };
  let r=await onRequest(req('/aula/test',{modo:'repaso_errores',ids:['Q50'],cantidad:1}));assert.equal(r.status,400);assert.equal((await r.json()).error.code,'SIN_ERRORES');assert.equal(limitCalls.length,0);
  r=await onRequest(req('/aula/test',{modo:'repaso_errores',ids:['Q5'],cantidad:1}));assert.equal(r.status,429);assert.deepEqual(limitCalls.map(b=>b.p_clase),['test_inicio','test_preguntas']);assert.equal(limitCalls[1].p_coste,1);assert.equal(mutations,0);
});
