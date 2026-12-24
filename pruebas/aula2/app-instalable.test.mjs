import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {parseLoginLink,redeemLink}=require('../../web/aulas/subalterno/aula2-app-20261224.js');
const root=new URL('../../',import.meta.url);
const html=readFileSync(new URL('web/aulas/subalterno/index.html',root),'utf8');
const read=f=>readFileSync(new URL(f,root),'utf8');
const manifest=JSON.parse(read('web/aulas/subalterno/aula2-manifest-20261224.webmanifest'));
const prod='https://oporadar-cadiz.pages.dev',aula='/aulas/subalterno/',auth='https://jtyjdrrxmuppulbekfai.supabase.co',fake='a'.repeat(64);
const mail=(extra={})=>auth+'/auth/v1/verify?'+new URLSearchParams({token:fake,type:'magiclink',redirect_to:prod+aula,...extra});
test('Manifiesto app apunta a la misma portada QR y no tiene URL de acceso ni backend alternativos',()=>{
 assert.equal(manifest.id,aula); assert.equal(manifest.start_url,aula);assert.equal(manifest.scope,aula);assert.equal(manifest.display,'standalone');
 assert.ok(manifest.icons.some(i=>i.sizes==='192x192'&&i.purpose==='any'));assert.ok(manifest.icons.some(i=>i.sizes==='512x512'&&i.purpose==='any'));assert.ok(manifest.icons.some(i=>i.purpose==='maskable'));
 for(const icon of manifest.icons){assert.ok(existsSync(new URL('web/aulas/subalterno/'+icon.src,root)));}
 assert.match(html,/rel="manifest" href="aula2-manifest-20261224.webmanifest"/);assert.match(html,/apple-touch-icon/);
});
test('No instala service worker ni añade caché de preguntas; el build incluye únicamente artefactos públicos del aula',()=>{
 const js=read('web/aulas/subalterno/aula2-app-20261224.js'),build=read('scripts/build-cloudflare-pages.sh');
 assert.doesNotMatch(js,/serviceWorker|caches\.|indexedDB/);
 assert.match(build,/for name in aula2-manifest-20261224.webmanifest aula2-app-20261224.js/);
 assert.match(build,/aula2-app-192.png aula2-app-512.png aula2-app-maskable-512.png aula2-app-180.png/);
 assert.match(build,/Las fichas 5 y 6 cargan su material desde rutas autenticadas/);
 assert.ok(html.includes('no se descargan las preguntas privadas para uso sin conexión'));
});
test('La app conserva las seis modalidades y el panel autorizado anteriores',()=>{
 for(const route of ['tests-por-temas','tests-aleatorios','simulacros','mis-errores','te-explicamos','normativa'])assert.ok(html.includes('href="'+route+'/"'));
 assert.ok(html.includes('aula2-client.js'));assert.ok(html.includes('aula2-ux-20261223.js'));assert.ok(html.includes('solicitud-acceso.html'));
});
test('Enlace Supabase original y variante con token_hash de la misma aula válidos',()=>{
 assert.deepEqual(parseLoginLink(mail()),{token:fake,type:'magiclink',redirect_to:prod+aula});
 assert.deepEqual(parseLoginLink(mail({type:'signup'})),{token:fake,type:'signup',redirect_to:prod+aula});
 assert.deepEqual(parseLoginLink(prod+aula+'?token_hash='+fake+'&type=magiclink'),{token_hash:fake,type:'magiclink'});
});
test('Enlaces ajenos, redirecciones externas, tokens repetidos o JWT pegados son rechazados',()=>{
 const rejected=[mail({redirect_to:'https://example.invalid/'}),mail({type:'recovery'}),mail()+'&token='+fake,mail()+'&access_token=invalid',mail().replace(auth,'https://example.invalid'),mail().replace('/auth/v1/verify','/otro'),prod+aula+'?access_token=abc&type=magiclink',prod+aula+'#access_token=abc',prod+'/cuenta.html?token_hash='+fake+'&type=magiclink',mail({token:'123'}),mail()+'&token_hash='+fake,'http://'+mail().slice(8)];
 for(const u of rejected)assert.equal(parseLoginLink(u),null,u.split('?')[0]);
 assert.equal(parseLoginLink(mail(),'https://preview.invalid'),null);
});
test('Canje llama exclusivamente a la API existente, guarda el token original y no concede ningún permiso',async()=>{
 const payload=parseLoginLink(mail());let n=0,stored=[],reload=0;
 await redeemLink(payload,{fetch:async(url,init)=>{n++;assert.equal(url,aula+'api/auth/verify-link');assert.equal(init.method,'POST');assert.equal(init.cache,'no-store');assert.deepEqual(JSON.parse(init.body),payload);return Response.json({ok:true,access_token:'token-sintetico'});},storage:{setItem:(k,v)=>stored.push([k,v])},reload:()=>reload++});
 assert.equal(n,1);assert.deepEqual(stored,[['aula2_access_token','token-sintetico']]);assert.equal(reload,1);
});
test('Canje caducado o limitado nunca escribe sesión ni recarga',async()=>{
 for(const status of [400,429,503]){
  let writes=0,reloads=0;
  await assert.rejects(redeemLink(parseLoginLink(mail()),{fetch:async()=>Response.json({ok:false,error:{message:'Enlace no disponible'}},{status}),storage:{setItem:()=>writes++},reload:()=>reloads++}));
  assert.equal(writes,0);assert.equal(reloads,0);
 }
});
