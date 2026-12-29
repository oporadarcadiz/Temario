import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const api = readFileSync(new URL('../../functions/aulas/subalterno/api/[[path]].js',import.meta.url),'utf8');
// Permite ejecutar las pruebas también desde una copia aislada de la Function.
const {onRequest} = await import('data:text/javascript;base64,'+Buffer.from(api).toString('base64'));
const env={SUPABASE_URL:'https://synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'server-test-only',SUPABASE_ANON_KEY:'anon-test-only'};
const list=n=>Array.from({length:n},(_,i)=>({id:String(i)}));
const catalogs={'te-explicamos':{explicaciones:list(175)},normativa:{fichas:list(220),tablas:list(32),comparaciones:list(16)}};
test('F5/F6: anonimato, token inválido, usuario sin permiso, acceso activo y catálogo incompleto', async t=>{
  const original=globalThis.fetch;
  let reads=0, incomplete=false;
  globalThis.fetch=async (input, config)=>{
    const u=new URL(input), h=new Headers(config.headers);
    if(u.pathname==='/auth/v1/user'){
      const token=h.get('Authorization');
      if(!['Bearer activa','Bearer inactiva'].includes(token))return new Response('{}',{status:401});
      return Response.json({id:token.split(' ')[1]});
    }
    assert.equal(h.get('Authorization'),'Bearer server-test-only');
    if(u.pathname.endsWith('/rpc/aula2_consumir_limite'))return Response.json([{permitido:true,reintentar_en:0}]);
    if(u.pathname.endsWith('/aula2_autorizacion'))return Response.json([{estado:u.searchParams.get('user_id')==='eq.activa'?'ACTIVA':'SUSPENDIDA'}]);
    const modo=u.pathname.endsWith('/aula2_ficha5_contenido_preview')?'te-explicamos':u.pathname.endsWith('/aula2_ficha6_contenido_preview')?'normativa':null;
    assert.ok(modo,'No consultar el banco ni otra tabla');
    assert.equal(u.searchParams.get('clave'),'eq.catalogo');
    reads++;
    return Response.json([{contenido:incomplete?{}:catalogs[modo]}]);
  };
  t.after(()=>globalThis.fetch=original);
  for(const modo of Object.keys(catalogs)){
    const call=token=>onRequest({env,request:new Request('https://preview.invalid/aulas/subalterno/api/aula/'+modo,{headers:token?{Authorization:'Bearer '+token}:{}})});
    for(const [token,status] of [[null,401],['invalida',401],['inactiva',403]]){
      const before=reads,res=await call(token);
      assert.equal(res.status,status);
      assert.equal((await res.json()).contenido,undefined);
      assert.equal(reads,before,'No consultar contenido antes de autorizar');
    }
    const res=await call('activa');
    assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'no-store');
    assert.deepEqual((await res.json()).contenido,catalogs[modo]);
    incomplete=true;
    const failure=await call('activa');
    assert.equal(failure.status,503);assert.equal((await failure.json()).contenido,undefined);
    incomplete=false;
  }
});
test('Las vistas permanecen ocultas hasta cargar la API y el build solo copia interfaz',()=>{
  for(const modo of Object.keys(catalogs)){
    const dir=new URL('../../web/aulas/subalterno/'+modo+'/',import.meta.url);
    const html=readFileSync(new URL('index.html',dir),'utf8');
    const js=readFileSync(new URL('acceso-privado-v1.js',dir),'utf8');
    assert.match(html,/<main[^>]*\bhidden\b/);assert.match(html,/aula2-client\.js/);
    assert.ok(js.includes('/aulas/subalterno/api/aula/'+modo));
    assert.match(js,/cache:\s*'no-store'/);
    assert.doesNotMatch(js,/['"](?:\.\/)?(?:datos\/normativa|explicaciones)\.json['"]/);
  }
  const build=readFileSync(new URL('../../scripts/build-cloudflare-pages.sh',import.meta.url),'utf8');
  assert.match(build,/for dir in te-explicamos normativa; do[\s\S]*?for name in index\.html styles\.css app\.js acceso-privado-v1\.js/);
  assert.match(build,/catálogo privado en salida pública/);
});
