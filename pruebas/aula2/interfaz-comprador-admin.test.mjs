import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const mod=process.env.AULA2_JSDOM_MODULE;
const base=new URL('../../web/aulas/subalterno/',import.meta.url);
const file=n=>readFileSync(new URL(n,base),'utf8');
const waitFor=async(f)=>{for(let i=0;i<80;i++){if(f())return;await new Promise(r=>setTimeout(r,5));}assert.fail('DOM state not reached');};
async function setup(t,html,script,url,fetcher,token='synthetic'){
 const {JSDOM}=await import(mod);const dom=new JSDOM(html,{url,runScripts:'outside-only'});
 const w=dom.window;t.after(()=>w.close());
 Object.assign(w,{fetch:fetcher,Headers,Request,Response,Blob,confirm:()=>true});
 w.localStorage.setItem('aula2_access_token',token);w.URL.createObjectURL=()=> 'blob:synthetic';w.URL.revokeObjectURL=()=>{};
 w.HTMLAnchorElement.prototype.click=function(){};
 w.eval(script);
 return w;
}
test('portada y formulario: camino directo, correo verificado y archivo obligatorio', {skip:!mod},async t=>{
 assert.match(file('index.html'),/href="solicitud-acceso.html"/);
 const html=file('solicitud-acceso.html'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];let posts=0;
 const w=await setup(t,html,script,'https://qa.synthetic.invalid/aulas/subalterno/solicitud-acceso.html',async(url,init={})=>{
   if(init.method==='POST')posts++;
   return Response.json(url.endsWith('/sesion')?{autenticado:true,autorizado:false,usuario:{email:'buyer@example.invalid'}}:{solicitud:{estado:'PENDIENTE',pedido_amazon:'123-1234567-1234567',justificante_confirmado:false}});
 });
 await waitFor(()=>!w.document.getElementById('bloque-form').classList.contains('hidden'));
 await waitFor(()=>w.document.getElementById('pedido').value.length>0);
 assert.equal(w.document.getElementById('email').value,'buyer@example.invalid');assert.equal(w.document.getElementById('email').readOnly,true);
 w.document.getElementById('btn-enviar').click();
 await waitFor(()=>w.document.getElementById('estado-box').textContent.includes('Adjunta'));
 assert.equal(posts,0);assert.equal(w.document.getElementById('btn-enviar').disabled,false);
});
test('panel: usuario no administrador no puede ver datos; descarga fallida no permite aprobar', {skip:!mod},async t=>{
 let allowed=false,down=false,approved=0;
 const fetcher=async(url,init={})=>{
   if(url.endsWith('/admin/resumen'))return allowed?Response.json({ok:true}):Response.json({error:{message:'No autorizado'}},{status:403});
   if(url.includes('/admin/solicitudes?'))return Response.json({solicitudes:[{id:'s1',estado:'PENDIENTE',email:'synthetic@example.invalid',pedido_amazon:'123-1234567-1234567',justificante_ruta:'private-placeholder'}]});
   if(url.includes('/admin/justificante/'))return down?new Response(new Uint8Array(70),{headers:{'Content-Type':'image/png'}}):Response.json({error:{message:'No se pudo descargar'}},{status:404});
   if(url.endsWith('/autorizar')){approved++;return Response.json({ok:true});}
   throw Error('unexpected '+url);
 };
 const u='https://qa.synthetic.invalid/aulas/subalterno/revision-solicitudes.html';
 const w=await setup(t,file('revision-solicitudes.html'),file('revision-solicitudes.js'),u,fetcher);
 await waitFor(()=>w.document.getElementById('estado').textContent==='No autorizado');
 assert.equal(w.document.getElementById('panel').hidden,true);assert.equal(w.document.querySelectorAll('article').length,0);
 allowed=true;
 const wa=await setup(t,file('revision-solicitudes.html'),file('revision-solicitudes.js'),u,fetcher);
 await waitFor(()=>wa.document.querySelectorAll('article').length===1);
 const buttons=()=>Array.from(wa.document.querySelectorAll('article button'));
 let [proof,approve]=buttons();assert.equal(approve.disabled,true);
 proof.click();await waitFor(()=>wa.document.getElementById('estado').textContent.includes('No se pudo descargar'));assert.equal(approve.disabled,true);assert.equal(approved,0);
 down=true;proof.click();await waitFor(()=>!approve.disabled);
 approve.click();await waitFor(()=>approved===1);
});
test('cliente común: no adjunta token a APIs de otro origen', {skip:!mod},async t=>{
 const seen=[];
 const w=await setup(t,'<!doctype html><html><head></head><body></body></html>',file('aula2-client.js'),'https://qa.synthetic.invalid/aulas/subalterno/',async(input,init={})=>{
  const u=String(input);seen.push({u,auth:new Headers(init.headers||{}).get('Authorization')});
  if(u.includes('/sesion'))return Response.json({autenticado:true,autorizado:false});
  return Response.json({});
 });
 await w.fetch('https://outside.invalid/api/collect');await w.fetch('/api/health');
 assert.equal(seen.find(x=>x.u.includes('outside.invalid')).auth,null);
 assert.equal(seen.find(x=>x.u.endsWith('/aulas/subalterno/api/health')).auth,'Bearer synthetic');
});
