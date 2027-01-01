import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onRequest as sub} from '../../functions/aulas/subalterno/api/[[path]].js';
import {onRequest as aux} from '../../functions/aulas/auxiliar/api/[[path]].js';
import {onRequest as tag} from '../../functions/aulas/tag/api/[[path]].js';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',c='33333333-3333-4333-8333-333333333333';
const env={SUPABASE_URL:'https://synthetic.invalid',SUPABASE_ANON_KEY:'synthetic-anon',SUPABASE_SERVICE_ROLE_KEY:'server-test-only',AULA3_ENABLED:'1',AULA4_ENABLED:'1'};
const roles={active:a,other:b,disabled:c};
const paths={2:'subalterno',3:'auxiliar',4:'tag'};
const handlers={2:sub,3:aux,4:tag};
const counts={2:10,3:24,4:35};
const request=(aula,token,body,options={})=>({env:{...env,...options.env},request:new Request('https://qa.synthetic.invalid/aulas/'+paths[aula]+'/api/aula/ruta-diaria',{method:options.method||(body===undefined?'GET':'POST'),headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(options.origin?{Origin:options.origin}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})});
const json=(data,status=200)=>Response.json(data,{status});
function makeCatalog(aula){
 const temas=Array.from({length:counts[aula]},(_,i)=>({id:i+1,nombre:'Tema sintético '+aula+'/'+(i+1),numExplicaciones:2}));
 const explicaciones=temas.flatMap(t=>[1,2].map(n=>({id:'sim-'+aula+'-'+t.id+'-'+n,tema:t.id,titulo:'Ficha sintética '+t.id+'.'+n,estudio:{version:1,autocomprobacion:{pregunta:'PREGUNTA SIMULADA '+aula+'-'+t.id, respuesta:'MODELO PRIVADO '+aula+'-'+t.id+'-'+n}},contenidoInterno:'NO REVELAR CATÁLOGO'})));
 return {aula,version:1,nivel:aula===3?'C2':aula===4?'A1':'AP',temas,explicaciones};
}
function fake(t){
 const db={opo_ruta_preferencias:[],opo_ruta_eventos:[]},calls=[],catalogs={2:makeCatalog(2),3:makeCatalog(3),4:makeCatalog(4)};
 let denyRate=false,scope=null;
 for(const n of [2,3,4]){
   db['aula'+n+'_test_sesion']=[];db['aula'+n+'_progreso_pregunta']=[];
 }
 globalThis.fetch=async (input,init={})=>{
   const url=new URL(String(input)),h=new Headers(init.headers),method=init.method||'GET',name=url.pathname.split('/').pop(),body=init.body===undefined?undefined:JSON.parse(init.body);
   assert.equal(url.host,'synthetic.invalid','No se realizan peticiones al servicio real');
   calls.push({name,method,query:url.search,body});
   if(url.pathname==='/auth/v1/user'){
     assert.equal(h.get('apikey'),'synthetic-anon');
     const uid=roles[h.get('Authorization')?.replace(/^Bearer /,'')];scope=uid||null;
     return uid?json({id:uid,email:'test@example.invalid'}):json({},401);
   }
   assert.equal(h.get('Authorization'),'Bearer server-test-only');
   let auth=name.match(/^aula([234])_autorizacion$/);
   if(auth){assert.equal(url.searchParams.get('user_id'),'eq.'+scope);return json([{user_id:scope,estado:scope===c?'SUSPENDIDA':'ACTIVA'}]);}
   let rate=name.match(/^aula([234])_consumir_limite$/);
   if(rate){assert.equal(body.p_clase,'catalogo');assert.match(body.p_sujeto,/^[0-9a-f]{64}$/);assert.equal(body.p_coste,1);return json([{permitido:!denyRate,reintentar_en:denyRate?60:0}]);}
   if(name==='aula2_ficha5_contenido_preview'){assert.equal(url.searchParams.get('clave'),'eq.catalogo');return json([{contenido:catalogs[2]}]);}
   const cat=name.match(/^aula([34])_catalogo_estudio$/);
   if(cat){assert.equal(url.searchParams.get('slug'),'eq.temario-visual');return json([{contenido:catalogs[Number(cat[1])]}]);}
   assert.ok(Object.hasOwn(db,name),'No consultar tablas ajenas ni banco de preguntas: '+name);
   const p=url.searchParams;
   function matches(x){return [...p].every(([k,v])=>{if(v.startsWith('eq.'))return String(x[k])===v.slice(3);if(v.startsWith('gte.'))return String(x[k])>=v.slice(4);if(v.startsWith('in.'))return v.slice(4,-1).split(',').includes(x[k]);return true;})}
   if(method==='GET'){assert.equal(p.get('user_id'),'eq.'+scope);if(name.startsWith('opo_'))assert.match(p.get('aula'),/^eq\.[234]$/);const o=Number(p.get('offset')||0);return json(db[name].filter(matches).slice(o,o+Number(p.get('limit')||500)))}
   assert.ok(['opo_ruta_preferencias','opo_ruta_eventos'].includes(name),'Ninguna tabla existente puede mutarse');
   if(method==='PATCH'){assert.equal(name,'opo_ruta_preferencias');assert.equal(p.get('user_id'),'eq.'+scope);assert.match(p.get('aula'),/^eq\.[234]$/);assert.match(p.get('version'),/^eq\.\d+$/);let rows=db[name].filter(matches);rows.forEach(x=>Object.assign(x,body));return json(rows)}
   if(method==='POST'){
      let out=[];
      for(const row of [].concat(body)){
        assert.equal(row.user_id,scope);assert.ok([2,3,4].includes(row.aula));
        assert.ok(!Object.hasOwn(row,'answer')&&!Object.hasOwn(row,'respuesta'));
        const key=name==='opo_ruta_preferencias'?['user_id','aula']:['user_id','aula','study_day','kind'];
        if(db[name].some(x=>key.every(k=>x[k]===row[k])))continue;
        db[name].push({...row});out.push(row);
      }
      return h.get('Prefer')?.includes('return=minimal')?new Response(null,{status:201}):json(out,201);
   }
   throw Error('Método no esperado '+method);
 };
 const old=t.oldFetch;t.after(()=>{globalThis.fetch=old});
 return {db,calls,catalogs,setRate:v=>{denyRate=v}};
}
for(const aula of [2,3,4]){
 test('ruta diaria real Aula '+aula+': autenticación, denegación, cuota, persistencia, tema e aislamiento',async t=>{
  t.oldFetch=globalThis.fetch;t.mock.timers.enable({apis:['Date'],now:new Date('2027-01-01T10:00:00Z')});const m=fake(t);
  const call=(token,body,options)=>handlers[aula](request(aula,token,body,options));
  let r=await call(null);assert.equal(r.status,401);assert.equal(m.calls.length,0);
  r=await call('invalid');assert.equal(r.status,401);assert.deepEqual(m.calls.map(x=>x.name),['user']);
  m.calls.length=0;r=await call('disabled');assert.equal(r.status,403);assert.deepEqual(m.calls.map(x=>x.name),['user','aula'+aula+'_autorizacion']);
  m.calls.length=0;m.setRate(true);r=await call('active');assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'60');assert.equal(m.calls.length,3);m.setRate(false);
  if(aula!==2){m.calls.length=0;r=await call('active',undefined,{env:{['AULA'+aula+'_ENABLED']:'0'}});assert.equal(r.status,503);assert.equal(m.calls.length,0);}
  r=await call('active');assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');const initial=await r.json();let p=initial.plan;
  assert.equal(p.theme,1);assert.equal(p.topics,counts[aula]);assert.equal(p.ficha.theme,p.theme);assert.equal(p.ficha.themeName,p.themeName);assert.equal(p.fichaContrastada,false);assert.equal(p.testDone,false);
  assert.ok(!JSON.stringify(initial).includes('MODELO PRIVADO'));assert.ok(!JSON.stringify(initial).includes('NO REVELAR CATÁLOGO'));assert.ok(!JSON.stringify(initial).includes(a));
  assert.equal(p.exam,aula===2?'2027-02-21':null);
  const pref={action:'preferences',minutes:30,weekdays:[1,2,3,4,5],horizon_weeks:6,version:0,user_id:b,aula:5};
  r=await call('active',pref,{origin:'https://evil.invalid'});assert.equal(r.status,403);assert.equal(m.db.opo_ruta_preferencias.length,0);
  r=await call('active',pref);assert.equal(r.status,200);p=(await r.json()).plan;assert.equal(p.prefs.minutes,30);assert.equal(m.db.opo_ruta_preferencias[0].user_id,a);assert.equal(m.db.opo_ruta_preferencias[0].aula,aula);
  r=await call('active',pref);assert.equal(r.status,409);
  const ficha=p.ficha.id;
  r=await call('active',{action:'ficha',ficha,answer:' '});assert.equal(r.status,400);
  r=await call('active',{action:'ficha',ficha:'sim-'+aula+'-2-1',answer:'otra ficha'});assert.equal(r.status,400);assert.equal(m.db.opo_ruta_eventos.length,0);
  const sent='RESPUESTA PRIVADA ALUMNO';
  r=await call('active',{action:'ficha',ficha,answer:sent,user_id:b,study_day:'2030-01-01'});assert.equal(r.status,200);let done=await r.json();assert.equal(done.selfAssessment,true);assert.equal(done.correct,undefined);assert.equal(done.plan.fichaContrastada,true);assert.match(done.model,/MODELO PRIVADO/);
  assert.ok(!JSON.stringify(m.db).includes(sent));assert.ok(!JSON.stringify(m.calls).includes(sent),'El texto no se envía al cliente Supabase');
  assert.equal(m.db.opo_ruta_eventos[0].user_id,a);assert.equal(m.db.opo_ruta_eventos[0].aula,aula);assert.equal(m.db.opo_ruta_eventos[0].study_day,done.plan.today);
  r=await call('active',{action:'ficha',ficha,answer:'otra respuesta'});assert.equal(r.status,200);assert.equal(m.db.opo_ruta_eventos.length,1);
  const now=new Date().toISOString(),session=(uid,tema,estado='FINALIZADA',correct=6,modo='test_tema')=>({user_id:uid,modo,estado,temas:tema,finalizada_en:now,resumen:{aciertos:correct,errores:0}});
  m.db['aula'+aula+'_test_sesion'].push(session(b,[1]),session(a,[2]),session(a,[1,2]),session(a,[1],'EN_CURSO'),session(a,[1],'FINALIZADA',0));
  r=await call('active');assert.equal((await r.json()).plan.testDone,false);
  m.db['aula'+aula+'_test_sesion'].push(session(a,[1]));
  m.db['aula'+aula+'_progreso_pregunta'].push({user_id:b,pregunta_uid:'otro',ultimo_resultado:'ERROR'},{user_id:a,pregunta_uid:'propio',ultimo_resultado:'BLANCO'});
  p=(await (await call('active')).json()).plan;assert.equal(p.testDone,true);assert.equal(p.pending,1);assert.equal(p.reviewDone,false);
  m.db['aula'+aula+'_test_sesion'].push(session(a,[],'FINALIZADA',1,'repaso_errores'));p=(await (await call('active')).json()).plan;assert.equal(p.reviewDone,true);
  p=(await (await call('other')).json()).plan;assert.equal(p.fichaContrastada,false);assert.equal(p.prefs.minutes,20);assert.equal(p.pending,1);
  const catName=aula===2?'aula2_ficha5_contenido_preview':'aula'+aula+'_catalogo_estudio';
  assert.equal(m.calls.filter(x=>x.name===catName).length,1,'Solo una lectura de catálogo en caché caliente');
  const before=m.calls.length;r=await call('disabled');assert.equal(r.status,403);assert.deepEqual(m.calls.slice(before).map(x=>x.name),['user','aula'+aula+'_autorizacion']);
  const wrong=m.catalogs[aula].explicaciones.pop();t.mock.timers.tick(5*60*1000);r=await call('active');assert.equal(r.status,503);assert.equal((await r.json()).plan,undefined);m.catalogs[aula].explicaciones.push(wrong);
 });
}
