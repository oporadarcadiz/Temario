const {chromium}=require('playwright');const {createServer}=require('node:http');const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.resolve('.cloudflare-dist');
const mimes={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
const srv=createServer((req,res)=>{
 let u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname==='/acceso/aula-4'){res.writeHead(302,{Location:'/aulas/tag/'});return res.end();}
 if(u.pathname.startsWith('/aulas/tag/api/')){
   const data=u.pathname.endsWith('/health')?{ok:true,estado:'preparacion',aula:4}:u.pathname.endsWith('/sesion')?{ok:true,autenticado:false,autorizado:false}:{ok:false,error:{message:'Aula en preparación.'}};
   res.writeHead(data.ok?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify(data));
 }
 let f=path.join(root,u.pathname);if(u.pathname.endsWith('/'))f=path.join(f,'index.html');
 if(!f.startsWith(root)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end('not found');}
 res.writeHead(200,{'Content-Type':mimes[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f));
});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port;
 let browser;try{browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});}catch(e){srv.close();throw e;}
 try{
 for(const [w,h] of [[390,844],[1280,900]]){
  const page=await browser.newPage({viewport:{width:w,height:h}});
  const failures=[];const jsErrors=[];
  await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
  page.on('pageerror',e=>jsErrors.push(e.message));page.on('response',r=>{if(r.status()===404&&r.url().startsWith(base))failures.push(r.url())});
  await page.goto(base+'/acceso/aula-4');await page.waitForTimeout(300);
  assert.equal(await page.locator('.grid a.card').count(),6);
  assert.equal(await page.locator('h1').innerText(),'Aula 4 · TAG A1');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow');
  await page.screenshot({path:'../aula4_private/aula4-preview-'+w+'.png',fullPage:true});
  for(const k of ['tests-por-temas','tests-aleatorios','simulacros','mis-errores','te-explicamos','normativa']){
   await page.goto(base+'/aulas/tag/'+k+'/');await page.waitForTimeout(150);
   assert.ok(await page.locator('h1').count(),k);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+k);
  }
  await page.goto(base+'/aulas/tag/solicitud-acceso.html');await page.waitForTimeout(150);
  await page.goto(base+'/aulas/tag/revision-solicitudes.html');await page.waitForTimeout(150);
  console.log(w,'local missing',failures,'errors',jsErrors);
  assert.deepEqual(failures.filter(x=>!x.endsWith('/favicon.ico')),[]);assert.deepEqual(jsErrors,[]);
  await page.close();
 }
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
