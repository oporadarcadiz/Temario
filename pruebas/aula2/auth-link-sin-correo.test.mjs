import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const api = readFileSync(new URL('../../functions/aulas/subalterno/api/[[path]].js', import.meta.url), 'utf8');
const { onRequest } = await import('data:text/javascript;base64,' + Buffer.from(api).toString('base64'));
const env = { SUPABASE_URL: 'https://auth-only.synthetic.invalid', SUPABASE_ANON_KEY: 'synthetic-anon', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service' };
const request = body => new Request('https://preview.synthetic.invalid/aulas/subalterno/api/auth/verify-link',{method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

test('verify-link admite hash administrativo de prueba sin correo, consume solo una vez y no exige service role del cliente', async t => {
  const original = globalThis.fetch;
  t.after(() => globalThis.fetch = original);
  let used=false, calls=0;
  globalThis.fetch = async (input, config={}) => {
    calls++;
    assert.equal(String(input), 'https://auth-only.synthetic.invalid/auth/v1/verify');
    assert.equal(config.method,'POST');
    assert.deepEqual(JSON.parse(config.body),{token_hash:'hash-sintetico-de-un-solo-uso',type:'magiclink'});
    assert.equal(new Headers(config.headers).get('apikey'),'synthetic-anon');
    if (used) return Response.json({code:'otp_expired'}, {status:403});
    used=true;
    return Response.json({access_token:'jwt-sintetico',expires_in:3600,user:{id:'comprador-prueba',email:'buyer@example.invalid'}});
  };
  const b={token_hash:'hash-sintetico-de-un-solo-uso',type:'magiclink'};
  const ok=await onRequest({env,request:request(b)});
  assert.equal(ok.status,200);
  assert.equal(ok.headers.get('Cache-Control'),'no-store');
  assert.equal((await ok.json()).usuario.id,'comprador-prueba');
  const retry=await onRequest({env,request:request(b)});
  assert.equal(retry.status,400);
  const e=await retry.json();
  assert.equal(e.error.code,'ENLACE_CADUCADO');
  assert.equal(e.access_token,undefined);
  assert.equal(calls,2);
});
test('verify-link rechaza petición sin token sin consultar el proveedor', async t => {
  const original=globalThis.fetch;
  t.after(()=>globalThis.fetch=original);
  globalThis.fetch=async()=>{throw new Error('No debe llamarse al proveedor');};
  const r=await onRequest({env,request:request({type:'magiclink'})});
  assert.equal(r.status,400);
  assert.equal((await r.json()).error.code,'ENLACE_NO_VALIDO');
});
test('OTP no permite redirigir a otro proyecto pages.dev; la solicitud válida usa el propio origen',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);let calls=0;
 globalThis.fetch=async (input,config)=>{if(String(input).endsWith('/rpc/aula2_consumir_limite'))return Response.json([{permitido:true,reintentar_en:0}]);calls++;assert.ok(String(input).includes('redirect_to=https%3A%2F%2Fqa.synthetic.invalid%2Faulas%2Fsubalterno%2F'));assert.equal(JSON.parse(config.body).email,'buyer@example.invalid');return Response.json({});};
 const send=redirect_to=>onRequest({env,request:new Request('https://qa.synthetic.invalid/aulas/subalterno/api/auth/otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'buyer@example.invalid',redirect_to})})});
 const bad=await send('https://other.pages.dev/aulas/subalterno/');assert.equal(bad.status,400);assert.equal(calls,0);
 assert.equal((await send('https://qa.synthetic.invalid/aulas/subalterno/')).status,200);assert.equal(calls,1);
});
