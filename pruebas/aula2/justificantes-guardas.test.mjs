import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const api=readFileSync(new URL('../../functions/aulas/subalterno/api/[[path]].js',import.meta.url),'utf8');
const {onRequest}=await import('data:text/javascript;base64,'+Buffer.from(api).toString('base64'));
const env={SUPABASE_URL:'https://synthetic.invalid',SUPABASE_ANON_KEY:'synthetic-anon',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service'};
const buyer='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', admin='cccccccc-cccc-4ccc-cccc-cccccccccccc';
const png=Buffer.alloc(70); Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).copy(png);
const pd={email:'test@example.invalid',pedido_amazon:'123-1234567-1234567',justificante_nombre:'prueba.png',justificante_tipo:'text/html',justificante_datos:'data:image/png;base64,'+png.toString('base64')};
const call=(path,who=buyer,body,method=body?'POST':'GET')=>onRequest({env,request:new Request('https://preview.synthetic.invalid/aulas/subalterno/api'+path,{method,headers:{Authorization:'Bearer '+who,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})});
const res=(v,status=200)=>Response.json(v,{status});
function fake(t){
 const orig=globalThis.fetch; t.after(()=>globalThis.fetch=orig);
 const state={rows:[],files:new Map(),admins:new Set([admin]),calls:[],dbFail:false,dbLost:false,storageFail:false,storageLost:false,rpcFail:false};
 globalThis.fetch=async (input, config={})=>{
  const u=new URL(String(input)), method=config.method||'GET',h=new Headers(config.headers||{});
  if(u.pathname==='/auth/v1/user') {
   const id=h.get('Authorization')?.slice(7);return [buyer,other,admin].includes(id)?res({id,email:'test@example.invalid'}):res({},401);
  }
  assert.equal(h.get('Authorization'),'Bearer synthetic-service');
  const q=(k)=>u.searchParams.get(k)?.replace(/^eq\./,'')??'';
  if(u.pathname.startsWith('/storage/v1/object/aula2-justificantes/')){
    const ruta=u.pathname.split('/aula2-justificantes/')[1];state.calls.push({method,table:'storage',ruta,mime:h.get('Content-Type')});
    if(method==='GET') return state.files.has(ruta)?new Response(state.files.get(ruta),{headers:{'Content-Type':'text/html'}}):res({statusCode:'404'},400);
    if(method==='POST'){
      assert.ok(state.rows.some(r=>r.justificante_ruta===ruta),'must reserve row before storage');
      if(state.storageFail)return res({},503);
      if(state.files.has(ruta))return res({},409);
      state.files.set(ruta,new Uint8Array(config.body));
      if(state.storageLost)throw Error('response lost');
      return res({},201);
    }
    throw Error('unexpected storage operation: '+method);
  }
  const table=u.pathname.split('/').pop();const b=config.body?JSON.parse(config.body):null;
  state.calls.push({method,table,body:b});
  if(table==='aula2_administrador') return res(state.admins.has(q('user_id'))?[{user_id:q('user_id')}]:[]);
  if(table==='aula2_solicitud_acceso'){
    if(method==='GET')return res(state.rows.filter(r=>(!q('id')||r.id===q('id'))&&(!q('user_id')||r.user_id===q('user_id'))&&(!q('pedido_normalizado')||r.pedido_normalizado===q('pedido_normalizado'))));
    if(method==='POST'){
      if(state.dbFail)return res({code:'23505'},409);
      if(state.rows.some(r=>r.user_id===b.user_id||r.pedido_normalizado===b.pedido_normalizado))return res({code:'23505'},409);
      const row={...b,id:'11111111-1111-4111-8111-111111111111'};state.rows.push(row);
      if(state.dbLost)throw Error('response lost');
      return res([row],201);
    }
    if(method==='PATCH'){
      assert.equal(u.searchParams.get('justificante_ruta'),'is.null');assert.equal(q('estado'),'PENDIENTE');
      const row=state.rows.find(r=>r.id===q('id')&&r.user_id===q('user_id')&&r.estado==='PENDIENTE'&&r.pedido_normalizado===q('pedido_normalizado')&&!r.justificante_ruta);
      if(!row)return res([]);Object.assign(row,b);return res([row]);
    }
    assert.fail('direct mutation disallowed: '+method);
  }
  if(u.pathname.startsWith('/rest/v1/rpc/')) return state.rpcFail?res({},404):res(null);
  assert.fail('Unexpected '+u.pathname);
 };
 return state;
}
const post=(s= pd,who=buyer)=>call('/aula/solicitud',who,s);
const uploads=s=>s.calls.filter(c=>c.table==='storage'&&c.method==='POST');
const inserts=s=>s.calls.filter(c=>c.table==='aula2_solicitud_acceso'&&c.method==='POST');
const rpc=s=>s.calls.filter(c=>c.table.startsWith('aula2_admin_')&&c.method==='POST');
test('rechazo DB definitivo: cero objetos, cero fallback de inserción',async t=>{
 const s=fake(t);s.dbFail=true;assert.equal((await post()).status,502);
 assert.equal(uploads(s).length,0);assert.equal(inserts(s).length,1);assert.equal(s.files.size,0);
});
test('respuesta de INSERT perdida: relee fila exacta y sube con MIME comprobado, no el declarado',async t=>{
 const s=fake(t);s.dbLost=true;const r=await post();assert.equal(r.status,200);assert.equal(inserts(s).length,1);assert.equal(s.rows[0].justificante_tipo,'image/png');
 assert.equal(uploads(s)[0].mime,'image/png');assert.equal(s.files.size,1);assert.equal((await r.json()).yaExistia,true);
});
test('fallo de Storage: reserva duradera, no se puede aprobar y reintento completa misma ruta',async t=>{
 const s=fake(t);s.storageFail=true;const r=await post();assert.equal(r.status,503);assert.equal(s.rows.length,1);assert.equal(s.files.size,0);
 const route=s.rows[0].justificante_ruta, id=s.rows[0].id;
 assert.equal((await call('/admin/solicitudes/'+id+'/autorizar',admin,{})).status,409);assert.equal(rpc(s).length,0);
 s.storageFail=false;assert.equal((await post()).status,200);assert.equal(s.rows.length,1);assert.equal(s.rows[0].justificante_ruta,route);assert.ok(s.files.has(route));
 assert.equal((await call('/admin/solicitudes/'+id+'/autorizar',admin,{})).status,200);
});
test('respuesta perdida de Storage: confirma objeto ya asociado, no borra ni duplica',async t=>{
 const s=fake(t);s.storageLost=true;assert.equal((await post()).status,200);
 assert.equal(s.files.size,1);assert.equal(s.rows.length,1);assert.equal(uploads(s).length,1);
});
test('dos solicitudes concurrentes: una fila y un objeto, sin sobrescritura',async t=>{
 const s=fake(t);const rs=await Promise.all([post(),post()]);
 assert.deepEqual(rs.map(r=>r.status),[200,200]);assert.equal(s.rows.length,1);assert.equal(s.files.size,1);
 assert.ok(s.files.has(s.rows[0].justificante_ruta));
});
test('dos usuarios simultáneos con el mismo pedido: uno gana, otro 409, ningún objeto huérfano',async t=>{
 const s=fake(t);const rs=await Promise.all([post(),post(pd,other)]);
 assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);assert.equal(s.rows.length,1);assert.equal(s.files.size,1);
});
test('firma de datos falsa o data URL (MIME inconsistente), no crea fila ni objeto',async t=>{
 const s=fake(t);const bad={...pd,justificante_datos:'data:application/pdf;base64,'+png.toString('base64')};
 assert.equal((await post(bad)).status,400);assert.equal(s.rows.length,0);assert.equal(s.files.size,0);
});
test('descarga privada: ignora MIME declarado antiguo, detecta bytes y fuerza attachment/nosniff',async t=>{
 const s=fake(t);assert.equal((await post()).status,200);s.rows[0].justificante_tipo='text/html';
 const path='/admin/justificante/'+s.rows[0].id;
 assert.equal((await call(path,buyer)).status,403);
 const r=await call(path,admin);assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'image/png');assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff');assert.match(r.headers.get('Content-Disposition'),/^attachment;/);assert.equal(r.headers.get('Cache-Control'),'no-store');
});
test('admin no revocable por ruta directa o rechazo; RPC no se invoca',async t=>{
 const s=fake(t);s.rows.push({id:'sadmin',user_id:admin,estado:'AUTORIZADA',justificante_ruta:null});
 assert.equal((await call('/admin/autorizaciones/'+admin+'/revocar',admin,{})).status,409);
 assert.equal((await call('/admin/solicitudes/sadmin/rechazar',admin,{})).status,409);
 assert.equal(rpc(s).length,0);
});
test('RPC ausente: no hay PATCH ni POST compensados de autorización',async t=>{
 const s=fake(t);s.rpcFail=true;s.rows.push({id:'sol',user_id:buyer,estado:'AUTORIZADA',justificante_ruta:null});
 assert.equal((await call('/admin/autorizaciones/'+buyer+'/revocar',admin,{})).status,404);
 assert.equal((await call('/admin/solicitudes/sol/rechazar',admin,{})).status,404);
 assert.equal(rpc(s).length,2);
 assert.equal(s.calls.filter(c=>c.method==='PATCH'||c.table==='aula2_autorizacion').length,0);
});
test('solicitud nueva sin prueba es rechazada; una pendiente antigua puede completar su prueba sin duplicar ni quedar huérfana',async t=>{
 const s=fake(t);
 const missing=await post({email:pd.email,pedido_amazon:pd.pedido_amazon});assert.equal(missing.status,400);
 assert.equal((await missing.json()).error.code,'JUSTIFICANTE_OBLIGATORIO');assert.equal(s.rows.length,0);
 s.rows.push({id:'s-old',user_id:buyer,pedido_normalizado:'12312345671234567',estado:'PENDIENTE',justificante_ruta:null});
 assert.equal((await call('/admin/solicitudes/s-old/autorizar',admin,{})).status,409);
 const rs=await Promise.all([post(),post()]);assert.deepEqual(rs.map(r=>r.status),[200,200]);
 assert.equal(s.files.size,1);assert.equal(s.rows.length,1);assert.ok(s.files.has(s.rows[0].justificante_ruta));
});
test('firma incorrecta de objeto antiguo bloquea aprobación aunque exista',async t=>{
 const s=fake(t);await post();s.files.set(s.rows[0].justificante_ruta,new Uint8Array(70));
 assert.equal((await call('/admin/solicitudes/'+s.rows[0].id+'/autorizar',admin,{})).status,415);assert.equal(rpc(s).length,0);
});
test('el correo de solicitud no puede suplantar el correo de la sesión verificada',async t=>{
 const s=fake(t);const r=await post({...pd,email:'otro@example.invalid'});assert.equal(r.status,400);assert.equal((await r.json()).error.code,'EMAIL_NO_COINCIDE');assert.equal(s.rows.length,0);
});
